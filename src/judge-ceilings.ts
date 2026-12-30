/**
 * Versioned per-account probe ceilings. The probe owns writes. The watcher
 * owns strict reads. Legacy flat state remains readable for migration and
 * for the current watcher until Slice 4.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { JUDGE_CEILINGS_PATH } from "./config.js";
import type { LlmAccount } from "./judge-account.js";
import { normalizeEndpoint } from "./judge-shared.js";
import { writeAtomicText } from "./state.js";

export const JUDGE_CEILINGS_VERSION = 1 as const;

/** One account's last successful measurement and admission state. */
export interface AccountCeilingRecord {
  /** Positive when enabled. Zero means no successful measurement exists. */
  readonly ceiling: number;
  /** Epoch seconds of the last successful measurement. Zero means never. */
  readonly probedAt: number;
  /** SHA-256 of normalized endpoint, model, and API key. */
  readonly fingerprint: string;
  /** False removes the account from watcher admission until a successful probe. */
  readonly enabled: boolean;
}

/** The committed versioned state envelope. */
export interface JudgeCeilingsFile {
  readonly version: typeof JUDGE_CEILINGS_VERSION;
  readonly accounts: Readonly<Record<string, AccountCeilingRecord>>;
}

/** Legacy flat state, retained only for the current writer until Slice 3. */
export type CeilingsFile = Record<string, number>;

export interface WatcherAdmission {
  /** Enabled canonical account index -> measured ceiling. */
  readonly ceilings: ReadonlyMap<number, number>;
  /** Disabled canonical account index -> stable alarm reason. */
  readonly disabled: ReadonlyMap<number, string>;
}

export type ProbeSelectionReason = "forced" | "missing" | "changed" | "disabled" | "stale";

export interface ProbeSelection {
  readonly index: number;
  readonly account: LlmAccount;
  readonly reason: ProbeSelectionReason;
  readonly prior: AccountCeilingRecord | undefined;
}

export type CeilingsDocument =
  | { readonly kind: "missing" }
  | { readonly kind: "versioned"; readonly file: JudgeCeilingsFile }
  | {
      readonly kind: "legacy";
      readonly entries: Readonly<Record<string, number>>;
      readonly probedAt: number | undefined;
    }
  | { readonly kind: "invalid"; readonly error: Error };

const DISABLED_REASON = "disabled by probe";
const STALE_AFTER_SECONDS = 86_400;
const FINGERPRINT_RE = /^[0-9a-f]{64}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeIntegerAtLeast(value: unknown, minimum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

function invalid(message: string): CeilingsDocument {
  return { kind: "invalid", error: new Error(message) };
}

function parseAccountRecord(value: unknown, id: string): AccountCeilingRecord | Error {
  if (!isObject(value)) {
    return new Error(`account ${id} must be an object`);
  }
  const enabled = value.enabled;
  if (typeof enabled !== "boolean") {
    return new Error(`account ${id} has invalid enabled`);
  }
  const ceiling = value.ceiling;
  if (!isSafeIntegerAtLeast(ceiling, enabled ? 1 : 0)) {
    return new Error(`account ${id} has invalid ceiling`);
  }
  const probedAt = value.probedAt;
  if (!isSafeIntegerAtLeast(probedAt, 0)) {
    return new Error(`account ${id} has invalid probedAt`);
  }
  if (enabled && probedAt === 0) {
    return new Error(`account ${id} is enabled without a successful timestamp`);
  }
  if (!enabled && ceiling === 0 && probedAt !== 0) {
    return new Error(`account ${id} has an unmeasured ceiling with a timestamp`);
  }
  if (!enabled && ceiling > 0 && probedAt === 0) {
    return new Error(`account ${id} has a measured ceiling without a timestamp`);
  }
  const fingerprint = value.fingerprint;
  if (typeof fingerprint !== "string" || !FINGERPRINT_RE.test(fingerprint)) {
    return new Error(`account ${id} has invalid fingerprint`);
  }
  return { ceiling, probedAt, fingerprint, enabled };
}

/**
 * Parse raw JSON without throwing. Unknown fields are ignored. Known fields
 * must match the versioned contract. Legacy recognition is exact.
 */
export function parseCeilingsDocument(raw: unknown): CeilingsDocument {
  if (!isObject(raw)) {
    return invalid("state must be a JSON object");
  }
  const versioned = Object.hasOwn(raw, "version") || Object.hasOwn(raw, "accounts");
  if (versioned) {
    if (raw.version !== JUDGE_CEILINGS_VERSION) {
      return invalid(`unsupported schema version: ${String(raw.version)}`);
    }
    if (!isObject(raw.accounts)) {
      return invalid("accounts must be an object");
    }
    const entries: Array<[string, AccountCeilingRecord]> = [];
    for (const [id, value] of Object.entries(raw.accounts)) {
      const parsed = parseAccountRecord(value, id);
      if (parsed instanceof Error) return invalid(parsed.message);
      entries.push([id, parsed]);
    }
    return {
      kind: "versioned",
      file: { version: JUDGE_CEILINGS_VERSION, accounts: Object.fromEntries(entries) },
    };
  }

  const entries: Array<[string, number]> = [];
  let probedAt: number | undefined;
  for (const [key, value] of Object.entries(raw)) {
    if (key === "probedAt") {
      if (!isSafeIntegerAtLeast(value, 0)) {
        return invalid("legacy probedAt must be a non-negative safe integer");
      }
      probedAt = value;
      continue;
    }
    if (!isSafeIntegerAtLeast(value, 1)) {
      return invalid(`legacy account ${key} must have a positive safe-integer ceiling`);
    }
    entries.push([key, value]);
  }
  if (entries.length === 0) {
    return invalid("legacy state has no account entries");
  }
  return { kind: "legacy", entries: Object.fromEntries(entries), probedAt };
}

/** Read and parse state. Only ENOENT maps to missing. */
export async function readCeilingsDocument(
  filePath: string = JUDGE_CEILINGS_PATH,
): Promise<CeilingsDocument> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (error) {
    const isEnoent =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT";
    if (isEnoent) return { kind: "missing" };
    const message = error instanceof Error ? error.message : String(error);
    return invalid(`failed to read state: ${message}`);
  }
  try {
    return parseCeilingsDocument(JSON.parse(text) as unknown);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return invalid(`failed to parse JSON: ${message}`);
  }
}

/** Resolve strict watcher admission from a versioned document. */
export function resolveWatcherAdmission(
  accounts: readonly LlmAccount[],
  document: CeilingsDocument,
  filePath: string = JUDGE_CEILINGS_PATH,
): WatcherAdmission {
  if (document.kind === "missing") {
    throw new Error(`judge: ${filePath} is missing — run the probe workflow first`);
  }
  if (document.kind === "legacy") {
    throw new Error(`judge: ${filePath} uses legacy flat state — run the probe workflow first`);
  }
  if (document.kind === "invalid") {
    throw new Error(`judge: ${filePath} is invalid — ${document.error.message}`);
  }
  const ceilings = new Map<number, number>();
  const disabled = new Map<number, string>();
  for (const [index, account] of accounts.entries()) {
    const record = Object.hasOwn(document.file.accounts, account.id)
      ? document.file.accounts[account.id]
      : undefined;
    if (record === undefined) {
      throw new Error(`judge: ${filePath} has no record for account ${index + 1} [${account.id}]`);
    }
    if (record.enabled) {
      ceilings.set(index, record.ceiling);
    } else {
      disabled.set(index, DISABLED_REASON);
    }
  }
  return { ceilings, disabled };
}

/** Read strict watcher admission in one file read. */
export async function loadWatcherAdmission(
  accounts: readonly LlmAccount[],
  filePath: string = JUDGE_CEILINGS_PATH,
): Promise<WatcherAdmission> {
  return resolveWatcherAdmission(accounts, await readCeilingsDocument(filePath), filePath);
}

/** SHA-256 over normalized endpoint, model, and API key. */
export function accountFingerprint(account: LlmAccount): string {
  const endpoint = normalizeEndpoint(account.baseUrl.replace(/\/+$/, ""));
  return createHash("sha256")
    .update(JSON.stringify([endpoint, account.model, account.apiKey]))
    .digest("hex");
}

/** Return the first selection reason, or undefined for a fresh record. */
export function probeSelectionReason(
  prior: AccountCeilingRecord | undefined,
  fingerprint: string,
  nowSeconds: number,
  force: boolean,
): ProbeSelectionReason | undefined {
  if (force) return "forced";
  if (prior === undefined) return "missing";
  if (prior.fingerprint !== fingerprint) return "changed";
  if (!prior.enabled) return "disabled";
  if (prior.probedAt > nowSeconds || nowSeconds - prior.probedAt > STALE_AFTER_SECONDS) {
    return "stale";
  }
  return undefined;
}

/** Select accounts in canonical order and retain their original indexes. */
export function selectProbeAccounts(
  accounts: readonly LlmAccount[],
  records: Readonly<Record<string, AccountCeilingRecord>> | undefined,
  nowSeconds: number,
  force: boolean,
): ProbeSelection[] {
  const selections: ProbeSelection[] = [];
  for (const [index, account] of accounts.entries()) {
    const prior =
      records !== undefined && Object.hasOwn(records, account.id) ? records[account.id] : undefined;
    const reason = probeSelectionReason(prior, accountFingerprint(account), nowSeconds, force);
    if (reason !== undefined) selections.push({ index, account, reason, prior });
  }
  return selections;
}

function orderedCeilings(file: JudgeCeilingsFile): JudgeCeilingsFile {
  const accounts = Object.fromEntries(
    Object.entries(file.accounts)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([id, record]) => [
        id,
        {
          ceiling: record.ceiling,
          probedAt: record.probedAt,
          fingerprint: record.fingerprint,
          enabled: record.enabled,
        },
      ]),
  );
  return { version: file.version, accounts };
}

function canonicalCeilingsJson(file: JudgeCeilingsFile): string {
  return JSON.stringify(orderedCeilings(file));
}

/** Write a versioned envelope atomically with deterministic field order. */
export async function writeCeilingsEnvelopeAtomic(
  file: JudgeCeilingsFile,
  filePath: string = JUDGE_CEILINGS_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(orderedCeilings(file), null, 2)}\n`;
  await writeAtomicText(
    filePath,
    jsonContent,
    { errorPrefix: "ceilings: atomic write failed" },
    now(),
  );
}

/** Write only when the canonical versioned content changes. */
export async function flushCeilingsIfChanged(
  next: JudgeCeilingsFile,
  filePath: string = JUDGE_CEILINGS_PATH,
  now: () => number = Date.now,
): Promise<boolean> {
  const current = await readCeilingsDocument(filePath);
  if (current.kind === "invalid") {
    throw new Error(`judge: ${filePath} is invalid — ${current.error.message}`);
  }
  if (
    current.kind === "versioned" &&
    canonicalCeilingsJson(current.file) === canonicalCeilingsJson(next)
  ) {
    return false;
  }
  await writeCeilingsEnvelopeAtomic(next, filePath, now);
  return true;
}

/** Legacy resolver retained for the current watcher until Slice 4. */
interface ResolvedCeilings {
  ceilings: Map<number, number>;
  warnings: readonly string[];
}

function usableCeiling(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return undefined;
  }
  return value;
}

export function resolveCeilings(
  accounts: readonly LlmAccount[],
  parsed: CeilingsFile | undefined,
): ResolvedCeilings {
  const byKey = new Map<string, number>();
  if (parsed !== undefined) {
    for (const [key, value] of Object.entries(parsed)) {
      if (key === "probedAt") continue;
      const usable = usableCeiling(value);
      if (usable !== undefined) byKey.set(key.trim(), usable);
    }
  }
  const ceilings = new Map<number, number>();
  const warnings: string[] = [];
  for (const [index, account] of accounts.entries()) {
    const key = account.id.trim();
    const ceiling = byKey.get(key);
    if (ceiling === undefined) {
      ceilings.set(index, 1);
      warnings.push(
        `judge: no usable ceiling for account ${index + 1} [${key}] (${account.baseUrl}, model ${account.model}) — capping at 1 (slow waves until the probe commits ${JUDGE_CEILINGS_PATH})`,
      );
    } else {
      ceilings.set(index, ceiling);
    }
  }
  return { ceilings, warnings };
}

/** Legacy degrading reader retained for the current watcher until Slice 4. */
export async function loadAccountCeilings(
  accounts: readonly LlmAccount[],
  filePath: string = JUDGE_CEILINGS_PATH,
): Promise<Map<number, number>> {
  let parsed: CeilingsFile | undefined;
  try {
    const json: unknown = JSON.parse(await readFile(filePath, "utf8"));
    if (json === null || typeof json !== "object" || Array.isArray(json)) {
      console.warn(`judge: ${filePath} is not a JSON object — treating as absent`);
    } else {
      parsed = json as CeilingsFile;
    }
  } catch (error) {
    const isEnoent =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT";
    if (!isEnoent) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`judge: ${filePath} unreadable (${message}) — treating as absent`);
    }
    parsed = undefined;
  }
  const { ceilings, warnings } = resolveCeilings(accounts, parsed);
  for (const warning of warnings) console.warn(warning);
  return ceilings;
}

/** Legacy flat writer retained for the current probe until Slice 3. */
export async function writeCeilingsAtomic(
  entries: CeilingsFile,
  filePath: string = JUDGE_CEILINGS_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(entries, null, 2)}\n`;
  await writeAtomicText(
    filePath,
    jsonContent,
    { errorPrefix: "ceilings: atomic write failed" },
    now(),
  );
}
