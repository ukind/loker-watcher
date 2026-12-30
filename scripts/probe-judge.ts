/**
 * Daily LLM account probe. The standalone probe workflow is the only hosted
 * writer of state/judge-ceilings.json. This script selects only forced,
 * missing, changed, disabled, or stale accounts. It migrates valid legacy
 * flat state once. It writes one complete versioned envelope before it
 * returns a nonzero account-health or pool-configuration result.
 *
 * A timeout reuses the whole prior account record. A timeout without prior
 * success disables an unmeasured account. Hard failures disable the account.
 * Duplicate account tuples fail the pool gate without disabling healthy
 * accounts. A write-required run saves complete state before that gate.
 *
 * Usage:
 *   LLM_ACCOUNTS='[{"id":"acct-1","baseUrl":"https://api.example.com/v1","apiKey":"key","model":"model"}]' npx tsx scripts/probe-judge.ts
 */
import { pathToFileURL } from "node:url";
import { JUDGE_CEILINGS_PATH } from "../src/config.js";
import { loadWatcherConfig, type WatcherConfig } from "../src/config-file.js";
import { resolveJudgeConfig } from "../src/judge.js";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type AccountCeilingRecord,
  accountFingerprint,
  type CeilingsDocument,
  flushCeilingsIfChanged,
  JUDGE_CEILINGS_VERSION,
  type JudgeCeilingsFile,
  type ProbeSelection,
  type ProbeSelectionReason,
  readCeilingsDocument,
  selectProbeAccounts,
} from "../src/judge-ceilings.js";
import { buildBulkMessages } from "../src/judge-prompts.js";
import {
  type CeilingProbeOptions,
  type CeilingProbeResult,
  findConcurrencyCeiling,
  type ProbeOutcome,
  probeFetch,
} from "../src/judge-ramp.js";
import type { Post } from "../src/types.js";

/**
 * Real captured Threads captions, kept verbatim so token counts match
 * production. The long hashtagged one matters most: it is the shape that
 * made the synthetic fixture under-measure by 5.2x.
 */
const FIXTURE_TEXTS: readonly string[] = [
  "We're growing our team!\n\nRolling Glory is looking for new talents to join our team in these positions:\n• Program Manager\n• Backend Developer\n• Frontend Developer\n\n📍 Bandung-based\n💻 Remote / Hybrid\n\nIf you're ready to build, create, and grow with us, we'd love to hear from you.\n\n📩 Detail posisi & cara melamar tersedia di poster.",
  "NGH Property is hiring!\n\nWe're hiring: Full-Stack Developer — on-site in Uluwatu, Bali 🌴\n\nReady to build with us? 👉 Check the poster for application details.\n\n𝘋𝘳𝘪𝘷𝘦𝘯 𝘣𝘺 𝘋𝘶𝘵𝘤𝘩 𝘌𝘹𝘱𝘦𝘳𝘪𝘴𝘦. 𝘐𝘯𝘴𝘱𝘪𝘳𝘦𝘥 𝘣𝘺 𝘉𝘢𝘭𝘪.\n\n━━━━━━━━\n📌 Job opportunities shared here are for talents in Indonesia.\n\nLooking for your next opportunity?\n🔔 Join our WhatsApp Channel - link in bio.\n\n#hiresflow #lokerbali #lowongankerjabali #lokerIT #lokerprogrammer #FullStackDeveloper #SoftwareDeveloper #WebDeveloper #BaliJobs",
  "Lowongan kerja probe post 3. We are hiring a frontend developer with React and TypeScript experience. Jakarta or remote. Kirim lamaran ke DM kami. Fresh graduate welcome, minimal 1 tahun pengalaman.",
  "Hiring backend engineer, remote friendly. DM for details.",
  "Butuh admin pajak di kantor Jakarta. Kirim CV ke HR.",
  "Open recruitment: UI/UX Designer & Product Manager. Hybrid Bandung.",
  "Magang mahasiswa semester akhir, bagian marketing. Tidak dibayar.",
  "We are looking for a DevOps engineer with Kubernetes experience, on-site in Surabaya.",
  "Jual kaos distro custom, harga murah. Order via WA.",
  "Fullstack dev wanted — Next.js, Postgres, AWS. Remote within Indonesia.",
];

function syntheticPost(index: number): Post {
  const text = FIXTURE_TEXTS[index % FIXTURE_TEXTS.length] ?? "";
  return {
    platform: "threads",
    id: `90000000000000000${index}`,
    author: `probe${index}`,
    permalink: `https://www.threads.com/@probe${index}/post/90000000000000000${index}`,
    timestamp: "2026-10-26T00:00:00.000Z",
    text,
  };
}

function accountLabel(index: number, account: LlmAccount): string {
  return `account ${index + 1} [${account.id}]`;
}

function sanitizeLogText(text: string, accounts: readonly LlmAccount[] = []): string {
  let safe = text;
  for (const account of accounts) {
    for (const value of [account.baseUrl, account.apiKey, account.model]) {
      if (value.length > 0) safe = safe.replaceAll(value, "[REDACTED]");
    }
  }
  return safe
    .replace(/Bearer\s+[^\s"']+/gi, "Bearer [REDACTED]")
    .replace(/https?:\/\/[^\s"']+/gi, "[REDACTED_URL]")
    .replace(/("(?:apiKey|baseUrl|model)"\s*:\s*")[^"]*"/gi, '$1[REDACTED]"');
}

function isAuthRefusal(outcome: ProbeOutcome): outcome is { kind: "refused"; status: number } {
  return outcome.kind === "refused" && (outcome.status === 401 || outcome.status === 403);
}

function preflightFailure(outcome: ProbeOutcome, leg: string): CeilingProbeResult | undefined {
  if (outcome.kind === "timeout") return { kind: "timeout" };
  if (outcome.kind === "failed") {
    return { kind: "failed", message: `${leg}: ${outcome.message}` };
  }
  if (isAuthRefusal(outcome)) {
    return { kind: "failed", message: `${leg}: auth-dead HTTP ${outcome.status}` };
  }
  return undefined;
}

/** IO seams for deterministic offline tests of one account's probe path. */
export interface ProbeAccountDeps {
  readonly fetchProbe?: typeof probeFetch;
  readonly fetchImpl?: typeof fetch;
  readonly findCeiling?: (
    payload: unknown,
    account: LlmAccount,
    label: string,
    options: CeilingProbeOptions,
  ) => Promise<CeilingProbeResult>;
}

/**
 * Probe one selected account. Ordinary refusals remain concurrency data.
 * Timeout and hard failure return distinct results. A warm probe passes the
 * last successful ceiling to the ramp. A missing or zero ceiling stays cold.
 */
export async function probeAccount(
  selection: ProbeSelection,
  config: WatcherConfig,
  deps: ProbeAccountDeps = {},
): Promise<CeilingProbeResult> {
  const { index, account, prior } = selection;
  const label = accountLabel(index, account);
  console.log(`probe: === ${label} ===`);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const safeFetch: typeof fetch = async (input, init) => {
    const redact = (error: unknown): Error => {
      const raw = error instanceof Error ? error.message : String(error);
      const safeError = new Error(sanitizeLogText(raw, [account]));
      if (typeof error === "object" && error !== null && "name" in error) {
        const name = (error as { name?: unknown }).name;
        if (typeof name === "string" && name.length > 0) safeError.name = name;
      }
      return safeError;
    };
    let response: Response;
    try {
      response = await fetchImpl(input, init);
    } catch (error) {
      throw redact(error);
    }
    return new Proxy(response, {
      get(target, property) {
        if (property === "text") {
          return async () => {
            try {
              return await target.text();
            } catch (error) {
              throw redact(error);
            }
          };
        }
        return Reflect.get(target, property, target);
      },
    });
  };
  const defaultFetchProbe: (
    currentLabel: string,
    payload: unknown,
    current: LlmAccount,
  ) => Promise<ProbeOutcome> = (currentLabel, payload, current) =>
    probeFetch(currentLabel, payload, current, safeFetch);
  const fetchProbe = deps.fetchProbe ?? defaultFetchProbe;

  const minimal = await fetchProbe(
    `${label} minimal call`,
    {
      model: account.model,
      messages: [{ role: "user", content: "Reply with the single word: ok" }],
      temperature: 0,
    },
    account,
  );
  const minimalFailure = preflightFailure(minimal, "minimal call");
  if (minimalFailure !== undefined) return minimalFailure;

  const ten = Array.from({ length: 10 }, (_, i) => syntheticPost(i + 1));
  const bulkPayload = {
    model: account.model,
    messages: buildBulkMessages(ten, config.keywords),
    temperature: 0,
    reasoning_effort: config.reasoningEffort,
    response_format: { type: "json_object" },
  };
  const bulk = await fetchProbe(
    `${label} bulk call (10 posts, production prompt shape)`,
    bulkPayload,
    account,
  );
  const bulkFailure = preflightFailure(bulk, "bulk call");
  if (bulkFailure !== undefined) return bulkFailure;

  const again = await fetchProbe(`${label} bulk call again (variance check)`, bulkPayload, account);
  const againFailure = preflightFailure(again, "bulk call again");
  if (againFailure !== undefined) return againFailure;

  const findCeiling =
    deps.findCeiling ??
    ((payload: unknown, current: LlmAccount, currentLabel: string, options: CeilingProbeOptions) =>
      findConcurrencyCeiling(payload, current, currentLabel, safeFetch, options));
  const priorCeiling = prior !== undefined && prior.ceiling > 0 ? prior.ceiling : undefined;
  return findCeiling(bulkPayload, account, label, { priorCeiling });
}

export interface ProbeJudgeDeps {
  /** Pre-resolved config. Default: loadWatcherConfig() — fail-visible. */
  config?: WatcherConfig;
  /** Env record for the default account resolver. Default: process.env. */
  env?: Record<string, string | undefined>;
  /** Account-pool resolution. Default: resolveJudgeConfig. */
  resolveAccounts?: typeof resolveJudgeConfig;
  /** Prior-state reader. Default: readCeilingsDocument. */
  readCeilings?: typeof readCeilingsDocument;
  /** Force every account even when its record is fresh. Default: false. */
  force?: boolean;
  /** Read eligibility and return without probing or writing. Default: false. */
  eligibilityOnly?: boolean;
  /** One selected account's probe. Default: probeAccount above. */
  probeAccount?: typeof probeAccount;
  /** Atomic change-gated writer. Default: flushCeilingsIfChanged. */
  writeCeilings?: typeof flushCeilingsIfChanged;
  /** State path. Default: JUDGE_CEILINGS_PATH. */
  ceilingsPath?: string;
  /** Millisecond clock for epoch-second record timestamps. Default: Date.now. */
  now?: () => number;
}

export interface ProbeCliOptions {
  readonly force: boolean;
  readonly eligibilityOnly: boolean;
}

/** Parse the two supported CLI flags and reject unknown arguments. */
export function parseProbeArgs(args: readonly string[]): ProbeCliOptions {
  const known = new Set(["--force", "--check-only"]);
  for (const arg of args) {
    if (!known.has(arg)) throw new Error(`probe: unknown argument: ${arg}`);
  }
  return {
    force: args.includes("--force"),
    eligibilityOnly: args.includes("--check-only"),
  };
}

function reasonCounts(selections: readonly ProbeSelection[]): Record<ProbeSelectionReason, number> {
  const counts: Record<ProbeSelectionReason, number> = {
    forced: 0,
    missing: 0,
    changed: 0,
    disabled: 0,
    stale: 0,
  };
  for (const selection of selections) counts[selection.reason] += 1;
  return counts;
}

function ownRecord(
  records: Readonly<Record<string, AccountCeilingRecord>> | undefined,
  id: string,
): AccountCeilingRecord | undefined {
  return records !== undefined && Object.hasOwn(records, id) ? records[id] : undefined;
}

function successfulRecord(
  ceiling: number,
  probedAt: number,
  fingerprint: string,
): AccountCeilingRecord {
  return { ceiling, probedAt, fingerprint, enabled: true };
}

function disabledRecord(
  prior: AccountCeilingRecord | undefined,
  fingerprint: string,
): AccountCeilingRecord {
  const keepMeasurement =
    prior !== undefined &&
    prior.fingerprint === fingerprint &&
    prior.ceiling > 0 &&
    prior.probedAt > 0;
  return {
    ceiling: keepMeasurement ? prior.ceiling : 0,
    probedAt: keepMeasurement ? prior.probedAt : 0,
    fingerprint,
    enabled: false,
  };
}

function duplicateTupleFailures(
  accounts: readonly LlmAccount[],
  labels: ReadonlyMap<number, string>,
): string[] {
  const failures: string[] = [];
  const tupleSeen = new Map<string, number>();
  for (const [index, account] of accounts.entries()) {
    const tuple = JSON.stringify([account.baseUrl, account.apiKey, account.model]);
    const first = tupleSeen.get(tuple);
    if (first !== undefined) {
      failures.push(
        `duplicate account tuple — ${labels.get(first) ?? "account ?"} and ${labels.get(index) ?? "account ?"} share baseUrl, apiKey, and model; remove the duplicate entry or correct its credentials/model`,
      );
    } else {
      tupleSeen.set(tuple, index);
    }
  }
  return failures;
}

function validCeiling(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

/**
 * Legacy state has no fingerprint. A sentinel digest keeps a reused legacy
 * record selected as changed until a successful probe writes the current
 * account fingerprint. The ceiling still supplies the warm-start boundary.
 */
const LEGACY_FINGERPRINT = "0".repeat(64);

/**
 * The probe entry, importable for the offline suite. Every IO leg is
 * injectable through ProbeJudgeDeps. The function returns its exit code.
 * Exit 2 means eligibility-only mode found work. Exit 1 means an error.
 */
export async function main(deps: ProbeJudgeDeps = {}): Promise<number> {
  const config = deps.config ?? (await loadWatcherConfig());
  const resolveAccounts = deps.resolveAccounts ?? resolveJudgeConfig;
  const readCeilings = deps.readCeilings ?? readCeilingsDocument;
  const runProbeAccount = deps.probeAccount ?? probeAccount;
  const writeCeilings = deps.writeCeilings ?? flushCeilingsIfChanged;
  const now = deps.now ?? Date.now;
  const ceilingsPath = deps.ceilingsPath ?? JUDGE_CEILINGS_PATH;

  let accounts: LlmAccount[];
  try {
    accounts = [...resolveAccounts(deps.env ?? process.env)];
  } catch {
    console.error("probe: account resolution failed — check LLM_ACCOUNTS format and credentials");
    return 1;
  }

  const labels = new Map<number, string>();
  for (const [index, account] of accounts.entries()) {
    labels.set(index, accountLabel(index, account));
  }
  const poolFailures = duplicateTupleFailures(accounts, labels);

  let document: CeilingsDocument;
  try {
    document = await readCeilings(ceilingsPath);
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    console.error(`probe: failed to read ${ceilingsPath}: ${sanitizeLogText(raw, accounts)}`);
    return 1;
  }
  if (document.kind === "invalid") {
    console.error(
      `probe: ${ceilingsPath} is invalid — ${sanitizeLogText(document.error.message, accounts)}`,
    );
    return 1;
  }

  const nowSeconds = Math.floor(now() / 1000);
  const migration = document.kind === "legacy";
  let records: Readonly<Record<string, AccountCeilingRecord>> | undefined;
  if (document.kind === "versioned") {
    records = document.file.accounts;
  } else if (document.kind === "legacy") {
    const legacyCeilings = new Map<string, number>();
    for (const [key, ceiling] of Object.entries(document.entries)) {
      legacyCeilings.set(key.trim(), ceiling);
    }
    const legacyRecords: Array<[string, AccountCeilingRecord]> = [];
    for (const account of accounts) {
      const ceiling = legacyCeilings.get(account.id.trim());
      if (ceiling !== undefined) {
        legacyRecords.push([
          account.id,
          {
            ceiling,
            probedAt:
              document.probedAt !== undefined && document.probedAt > 0
                ? document.probedAt
                : nowSeconds,
            fingerprint: LEGACY_FINGERPRINT,
            enabled: true,
          },
        ]);
      }
    }
    records = Object.fromEntries(legacyRecords);
  }
  const selections = selectProbeAccounts(
    accounts,
    records,
    nowSeconds,
    (deps.force ?? false) || migration,
  );
  const counts = reasonCounts(selections);
  const skipped = accounts.length - selections.length;
  console.log(
    `probe: selected ${selections.length} account(s): forced=${counts.forced} missing=${counts.missing} changed=${counts.changed} disabled=${counts.disabled} stale=${counts.stale}`,
  );
  console.log(`probe: skipped ${skipped} account(s): fresh=${skipped}`);
  if (migration) {
    console.log("probe: legacy flat state detected — selecting every account for migration");
  }

  if (deps.eligibilityOnly === true) {
    if (poolFailures.length > 0) {
      console.error("probe: DEAD account(s) — failing the gating probe:");
      for (const line of poolFailures) console.error(`probe:   ${line}`);
      return 1;
    }
    if (selections.length > 0) {
      console.log("probe: eligibility check — work required");
      return 2;
    }
    console.log("probe: eligibility check — no work");
    return 0;
  }

  if (selections.length === 0) {
    if (poolFailures.length > 0) {
      console.error("probe: DEAD account(s) — failing the gating probe:");
      for (const line of poolFailures) console.error(`probe:   ${line}`);
      return 1;
    }
    console.log("probe: no state write");
    console.log("probe: all accounts fresh");
    return 0;
  }

  const settled = await Promise.allSettled(
    selections.map(async (selection) => ({
      result: await runProbeAccount(selection, config),
      completedAtSeconds: Math.floor(now() / 1000),
    })),
  );
  const byIndex = new Map<
    number,
    PromiseSettledResult<{ result: CeilingProbeResult; completedAtSeconds: number }>
  >();
  for (const [selectionIndex, selection] of selections.entries()) {
    const outcome = settled[selectionIndex];
    if (outcome !== undefined) byIndex.set(selection.index, outcome);
  }
  const selectionByIndex = new Map(selections.map((selection) => [selection.index, selection]));

  const pairs: Array<[string, AccountCeilingRecord]> = [];
  const accountFailures: string[] = [];
  let reused = 0;
  for (const [index, account] of accounts.entries()) {
    const label = labels.get(index) ?? accountLabel(index, account);
    const selection = selectionByIndex.get(index);
    if (selection === undefined) {
      const prior = ownRecord(records, account.id);
      if (prior === undefined) {
        const record = disabledRecord(undefined, accountFingerprint(account));
        pairs.push([account.id, record]);
        accountFailures.push(`${label} — fresh record disappeared during assembly`);
      } else {
        pairs.push([account.id, prior]);
      }
      continue;
    }

    const outcome = byIndex.get(index);
    if (outcome?.status === "fulfilled") {
      const { result, completedAtSeconds } = outcome.value;
      if (result.kind === "ok" && validCeiling(result.ceiling)) {
        pairs.push([
          account.id,
          successfulRecord(result.ceiling, completedAtSeconds, accountFingerprint(account)),
        ]);
        console.log(`probe: ${label} — ok ceiling=${result.ceiling}`);
        continue;
      }
      if (result.kind === "timeout") {
        if (selection.prior !== undefined) {
          pairs.push([account.id, selection.prior]);
          reused += 1;
          console.log(`probe: ${label} — timeout, reused prior record`);
          if (!selection.prior.enabled) {
            accountFailures.push(`${label} — timeout while account remains disabled`);
          }
        } else {
          pairs.push([account.id, disabledRecord(undefined, accountFingerprint(account))]);
          console.log(`probe: ${label} — timeout, disabled unmeasured account`);
          accountFailures.push(`${label} — timeout without prior success`);
        }
        continue;
      }
      const rawMessage =
        result.kind === "failed"
          ? result.message
          : `broken concurrency ramp (ceiling ${result.ceiling})`;
      const message = sanitizeLogText(rawMessage, accounts);
      pairs.push([account.id, disabledRecord(selection.prior, accountFingerprint(account))]);
      console.log(`probe: ${label} — failed: ${message}`);
      accountFailures.push(`${label} — ${message}`);
      continue;
    }

    const rawReason = outcome?.status === "rejected" ? String(outcome.reason) : "missing result";
    const reason = sanitizeLogText(rawReason, accounts);
    pairs.push([account.id, disabledRecord(selection.prior, accountFingerprint(account))]);
    console.log(`probe: ${label} — crashed: ${reason}`);
    accountFailures.push(`${label} — probe crashed: ${reason}`);
  }

  const next: JudgeCeilingsFile = {
    version: JUDGE_CEILINGS_VERSION,
    accounts: Object.fromEntries(pairs),
  };
  let changed = false;
  try {
    changed = await writeCeilings(next, ceilingsPath, now);
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    console.error(`probe: failed to write ${ceilingsPath}: ${sanitizeLogText(raw, accounts)}`);
    return 1;
  }
  const disabled = pairs.filter(([, record]) => !record.enabled).length;
  console.log(
    `probe: ${changed ? `wrote ${pairs.length} account record(s)` : "no state write"}; reused=${reused} disabled=${disabled} failed=${accountFailures.length}`,
  );

  const dead = [...accountFailures, ...poolFailures];
  if (dead.length > 0) {
    console.error("probe: DEAD account(s) — failing the gating probe:");
    for (const line of dead) console.error(`probe:   ${line}`);
    return 1;
  }
  console.log("probe: all accounts verified — gating probe passed");
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cliOptions = parseProbeArgs(process.argv.slice(2));
    process.exit(await main(cliOptions));
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    console.error(`probe: ${sanitizeLogText(raw)}`);
    process.exit(1);
  }
}
