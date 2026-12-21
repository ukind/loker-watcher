---
date: 2026-12-21T11:23:35+0700
author: Yogiswara Utama
commit: 72c0c2e0
branch: ukind/feature/optimize-probe
repository: feature-optimize-probe
topic: "Optimize probe workflow"
tags: [design, probe, account-pool, github-actions, state, watcher]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-21_11-11-56_optimize-probe-workflow.md
last_updated: 2026-12-21T12:01:30+0700
last_updated_by: Yogiswara Utama
---

# Design: Optimize probe workflow

## Summary

A standalone daily probe owns versioned per-account ceiling state. The watcher reads strict admission once, preserves canonical account indexes, and masks disabled accounts through the existing blocked-index mechanism.

## Requirements

- Add `.github/workflows/probe.yml` with a daily 07:00 Jakarta schedule and manual `force` input.
- Remove the embedded probe, `force` input, freshness gate, and probe dependency from `watch.yml`.
- Probe only forced, missing, changed, disabled, or stale accounts.
- Treat records older than 86,400 seconds as stale. Exactly 24 hours remains fresh.
- Make zero LLM calls and zero state writes when all records are fresh, unchanged, and enabled.
- Use a 60-second timeout for each probe call.
- Reuse the whole prior record after a timeout. Do not refresh its timestamp or fingerprint.
- Start warm ramps from the last successful ceiling.
- Let all calls at one ramp level finish after one call fails.
- Save healthy results before a nonzero exit.
- Store a versioned envelope with one record per account.
- Store ceiling, epoch-seconds timestamp, fingerprint, and enabled flag in each record.
- Migrate valid flat state once. Reject damaged state before network calls or writes.
- Keep disabled accounts in the canonical array. Exclude them through the blocked-index mask.
- Remap availability failures from input-local numbers to canonical indexes.
- Fail an all-disabled pool with the existing exhaustion alarm.
- Commit complete probe state after success or failure. Verify the intended blob after commit-back.
- Skip a new probe when another probe holds the atomic lock.

## Current State Analysis

The watcher runs every 10 minutes. A dispatch-only probe job inside `watch.yml` runs under an 8-hour global gate. The watcher depends on that job for manual dispatches.

The probe tests every account on every invocation. Each account runs three preflight calls and a cold 2-to-32 ramp. Probe calls time out after 120 seconds. A timeout becomes a generic failure.

The committed ceilings file is a flat account-id-to-number map plus one global `probedAt`. The watcher floors missing or malformed state to ceiling 1. It reads ceilings after availability and after Gate 1.

### Key Discoveries

- `src/judge-health.ts:53-59` supplies the versioned-envelope precedent.
- `src/state.ts:338-362` supplies the only atomic-write primitive.
- `.github/workflows/probe-glints.yml:1-45` supplies the standalone-workflow precedent.
- `src/judge-rotation.ts:184-217` and `src/judge-exhaustion.ts:29-69` consume canonical blocked indexes.
- `src/judge-availability.ts:77-102` numbers failures relative to its input array.
- `scripts/commit-state-rebase.sh:68-136` can skip a ceilings conflict and still exit 0.
- `tests/commit-state-rebase.test.ts:335-365` pins that accepted skip behavior.
- `tests/package-gates.test.ts:8-52` supplies the static workflow-test pattern.

## Scope

### Building

- Versioned per-account ceilings state and one-time legacy migration.
- Strict watcher admission and disabled-account masking.
- Per-account freshness, fingerprints, selection, timeout reuse, and warm bracketing.
- Standalone probe workflow with remote CAS overlap control.
- Failure-aware state publication and intended-blob verification.
- Offline tests, static workflow tests, guidance updates, and live proof.

### Not Building

- Changes to the production 60-second judge timeout.
- Changes to the 2-to-32 ramp cap or account concurrency rules.
- A new external lock service or secrets manager.
- Changes to Threads, LinkedIn, or Glints acquisition.
- A scheduled `git gc` policy.

## Decisions

### D1: State parsing ignores unknown fields

**Ambiguity**: Existing readers ignore unknown fields. The new watcher must reject malformed known fields.

**Decision**: Ignore unknown fields. Reject malformed known fields, partial records, unsafe integers, wrong versions, and damaged envelopes. Evidence: `src/judge-health.ts:131-174`, `src/state.ts:107-162`.

### D2: One watcher read returns admission metadata

**Ambiguity**: `WatcherDeps.judgeCeilings` returns only a map at `src/index.ts:198-202`.

**Decision**: Return ceilings and disabled indexes from one read. This keeps one consistent state decision. Evidence: `src/index.ts:362-375`, `src/judge.ts:236-253`.

### D3: Health resolves before the all-disabled failure

**Ambiguity**: The all-disabled rule must fail before Gate 1. The health file also supplies alarm state.

**Decision**: Order the run as account resolution, admission read, health read, all-disabled throw, parked return, then Gate 1. Evidence: `src/index.ts:362-401`, `src/index.ts:464-486`, `src/index.ts:724-781`.

### D4: Disabled records use ceiling 0 when unmeasured

**Ambiguity**: A disabled record still needs a ceiling field.

**Decision**: Use `ceiling: 0` when no successful measurement exists. The watcher skips the account through `enabled: false`. The next probe uses cold discovery. Evidence: `src/judge-ramp.ts:136-159`, `src/judge-rotation.ts:184-217`.

### D5: Fresh-skip runs avoid lock writes

**Ambiguity**: The overlap lock uses a temporary Git ref. A fresh-skip run must make zero writes.

**Decision**: Run read-only eligibility before lock creation. If work remains, acquire the remote CAS lock and repeat selection against the latest state. Evidence: Git push lease semantics and `.rpiv/artifacts/solutions/2026-12-21_11-11-56_optimize-probe-workflow.md:74-76`.

### D6: Hard failure overrides timeout at one ramp level

**Ambiguity**: One call can time out while another returns an authentication failure.

**Decision**: After all peers finish, classify hard failure or 401/403 first, timeout second, ordinary refusal third, then success. Evidence: `src/judge-ramp.ts:106-159`, `scripts/probe-judge.ts:110-123`.

### D7: Shared module owns both read policies

**Decision**: Keep one schema owner in `src/judge-ceilings.ts`. Separate pure parsing, probe policy, and watcher policy. Evidence: `src/judge-health.ts:53-59`, `src/judge-ceilings.ts:31-145`.

### D8: Fingerprints use SHA-256 over normalized request identity

**Decision**: Hash normalized endpoint, model, and API key with SHA-256. Store only the digest. Keep duplicate-tuple detection separate. Evidence: `src/judge-shared.ts:23-29`, `scripts/probe-judge.ts:263-281`.

## Architecture

### src/judge-ceilings.ts:31-145 — MODIFY

```ts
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
      throw new Error(
        `judge: ${filePath} has no record for account ${index + 1} [${account.id}]`,
      );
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
      records !== undefined && Object.hasOwn(records, account.id)
        ? records[account.id]
        : undefined;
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

```

### src/config.ts:96-111 — MODIFY

```ts
/**
 * Probe-measured per-account judge ceilings. The probe workflow is the only
 * hosted writer. The probe reads state for selection and migration. The
 * watcher reads strict admission. The file carries a versioned envelope with
 * one record per account id. Each record stores ceiling, epoch-seconds
 * probedAt, SHA-256 fingerprint, and enabled flag. Missing, legacy, malformed,
 * partial, or unsupported state fails the watcher before Gate 1. The probe
 * migrates exact legacy flat state once.
 */
export const JUDGE_CEILINGS_PATH = "state/judge-ceilings.json";
```

### src/judge.ts:61-124 — MODIFY

```ts
/** Reserved ids that make legacy flat state ambiguous during migration. */
const RESERVED_CEILINGS_IDS = new Set(["probedAt", "version", "accounts"]);

/**
 * Parse the LLM_ACCOUNTS pool from an environment record. The value is a
 * JSON array of {id, baseUrl, apiKey, model} objects, tried in order. Throws
 * with an error naming LLM_ACCOUNTS when the variable is missing, blank,
 * unparsable, not an array, empty, or when any item fails a rule. The id is
 * the account's stable identity and keys the versioned ceilings envelope.
 */
export function parseLlmAccounts(env: Record<string, string | undefined>): LlmAccount[] {
  const raw = env[ENV_NAMES.llmAccounts]?.trim();
  if (!raw) {
    throw new Error(`judge: missing required environment variable: ${ENV_NAMES.llmAccounts}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} is not valid JSON: ${message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} must be a JSON array of account objects`);
  }
  if (parsed.length === 0) {
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} must not be empty`);
  }

  const accounts: LlmAccount[] = [];
  const seenIds = new Set<string>();
  for (const [i, item] of parsed.entries()) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}] must be an object with "id", "baseUrl", "apiKey", and "model"`,
      );
    }
    const record = item as Record<string, unknown>;
    const read = (key: string): string => {
      const value = record[key];
      if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error(`judge: ${ENV_NAMES.llmAccounts}[${i}].${key} must be a non-empty string`);
      }
      return value.trim();
    };
    const id = read("id");
    if (RESERVED_CEILINGS_IDS.has(id)) {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}].id must not be the reserved literal "${id}"`,
      );
    }
    if (seenIds.has(id)) {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}].id is duplicated across the pool — ids must be unique after trimming`,
      );
    }
    seenIds.add(id);
    accounts.push({ id, baseUrl: read("baseUrl"), apiKey: read("apiKey"), model: read("model") });
  }
  return accounts;
}
```

### src/judge-account.ts:10-22 — MODIFY

```ts
/** One LLM account from the LLM_ACCOUNTS pool. */
export interface LlmAccount {
  /**
   * Stable operator label and the versioned ceilings-file key. The parser
   * trims the id and requires uniqueness across the pool. During migration,
   * probedAt, version, and accounts are reserved to avoid ambiguous flat state.
   */
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}
```

### tests/judge-ceilings.test.ts:20-370 — MODIFY

```ts
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type AccountCeilingRecord,
  accountFingerprint,
  type CeilingsFile,
  flushCeilingsIfChanged,
  JUDGE_CEILINGS_VERSION,
  type JudgeCeilingsFile,
  loadAccountCeilings,
  loadWatcherAdmission,
  parseCeilingsDocument,
  probeSelectionReason,
  readCeilingsDocument,
  resolveCeilings,
  resolveWatcherAdmission,
  selectProbeAccounts,
  writeCeilingsAtomic,
  writeCeilingsEnvelopeAtomic,
} from "../src/judge-ceilings.js";

const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "key-one", model: "model-one" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "key-two", model: "model-two" },
];
const NOW_SECONDS = 1_700_000_000;
const FINGERPRINT = "a".repeat(64);

function record(overrides: Partial<AccountCeilingRecord> = {}): AccountCeilingRecord {
  return {
    ceiling: 4,
    probedAt: NOW_SECONDS,
    fingerprint: FINGERPRINT,
    enabled: true,
    ...overrides,
  };
}

function envelope(
  accounts: Record<string, AccountCeilingRecord> = { "acct-one": record() },
): JudgeCeilingsFile {
  return { version: JUDGE_CEILINGS_VERSION, accounts };
}

function expectInvalid(raw: unknown): void {
  const document = parseCeilingsDocument(raw);
  assert.equal(document.kind, "invalid");
}

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

async function tempPath(name: string): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-judge-ceilings-"));
  return join(dir, name);
}

describe("parseCeilingsDocument", () => {
  it("reads a versioned envelope and ignores unknown fields", () => {
    const document = parseCeilingsDocument({
      version: 1,
      note: "top-level extra",
      accounts: {
        "acct-one": { ...record(), note: "record extra" },
      },
    });
    assert.equal(document.kind, "versioned");
    if (document.kind !== "versioned") return;
    assert.deepEqual(document.file, envelope());
  });

  it("accepts ceiling 0 only for a disabled, unmeasured record", () => {
    const disabled = record({ ceiling: 0, probedAt: 0, enabled: false });
    assert.equal(parseCeilingsDocument(envelope({ "acct-one": disabled })).kind, "versioned");
    expectInvalid(envelope({ "acct-one": record({ ceiling: 0, enabled: true }) }));
    expectInvalid(envelope({ "acct-one": record({ probedAt: 0, enabled: true }) }));
    expectInvalid(envelope({ "acct-one": disabled, "acct-two": record({ ceiling: 0 }) }));
  });

  it("rejects wrong versions, partial records, and malformed known fields", () => {
    expectInvalid({ version: 2, accounts: {} });
    expectInvalid({ version: 1, accounts: { "acct-one": { ceiling: 4 } } });
    expectInvalid(envelope({ "acct-one": record({ ceiling: 1.5 }) }));
    expectInvalid(
      envelope({ "acct-one": record({ ceiling: Number.MAX_SAFE_INTEGER + 1 }) }),
    );
    expectInvalid(envelope({ "acct-one": record({ probedAt: -1 }) }));
    expectInvalid(envelope({ "acct-one": record({ fingerprint: "ABC" }) }));
    expectInvalid({
      version: 1,
      accounts: { "acct-one": { ...record(), enabled: "yes" } },
    });
  });

  it("recognizes exact legacy flat state", () => {
    assert.deepEqual(
      parseCeilingsDocument({ "acct-one": 4, "acct-two": 2, probedAt: 100 }),
      {
        kind: "legacy",
        entries: { "acct-one": 4, "acct-two": 2 },
        probedAt: 100,
      },
    );
  });

  it("rejects ambiguous legacy ids and damaged versioned envelopes", () => {
    expectInvalid({ version: 1, accounts: { "acct-one": 4 } });
    expectInvalid({ accounts: { "acct-one": 4 } });
    expectInvalid({ version: 1 });
    expectInvalid({ version: 4 });
    expectInvalid({ accounts: 4 });
    expectInvalid({});
    expectInvalid({ probedAt: 100 });
  });
});

describe("readCeilingsDocument", () => {
  it("maps only ENOENT to missing", async () => {
    assert.deepEqual(await readCeilingsDocument(await tempPath("absent.json")), {
      kind: "missing",
    });
  });

  it("reads versioned and legacy files", async () => {
    const versionedPath = await tempPath("versioned.json");
    await writeCeilingsEnvelopeAtomic(envelope(), versionedPath, () => 0);
    assert.equal((await readCeilingsDocument(versionedPath)).kind, "versioned");
    const legacyPath = await tempPath("legacy.json");
    await writeFile(
      legacyPath,
      `${JSON.stringify({ "acct-one": 4, probedAt: 100 })}\n`,
      "utf8",
    );
    assert.equal((await readCeilingsDocument(legacyPath)).kind, "legacy");
  });

  it("returns invalid for malformed JSON", async () => {
    const path = await tempPath("malformed.json");
    await writeFile(path, "{not json", "utf8");
    assert.equal((await readCeilingsDocument(path)).kind, "invalid");
  });
});

describe("watcher admission", () => {
  it("returns enabled ceilings and canonical disabled indexes", () => {
    const document = parseCeilingsDocument(
      envelope({
        "acct-one": record({ ceiling: 8 }),
        "acct-two": record({ ceiling: 0, probedAt: 0, enabled: false }),
      }),
    );
    const admission = resolveWatcherAdmission(ACCOUNTS, document);
    assert.deepEqual([...admission.ceilings.entries()], [[0, 8]]);
    assert.deepEqual([...admission.disabled.entries()], [[1, "disabled by probe"]]);
  });

  it("rejects missing, legacy, malformed, and incomplete state", async () => {
    await assert.rejects(
      () => loadWatcherAdmission(ACCOUNTS, await tempPath("missing.json")),
      /is missing/,
    );
    const legacyPath = await tempPath("legacy-admission.json");
    await writeFile(
      legacyPath,
      `${JSON.stringify({ "acct-one": 4, "acct-two": 2 })}\n`,
      "utf8",
    );
    await assert.rejects(
      () => loadWatcherAdmission(ACCOUNTS, legacyPath),
      /legacy flat state/,
    );
    const malformedPath = await tempPath("malformed-admission.json");
    await writeFile(malformedPath, "{not json", "utf8");
    await assert.rejects(
      () => loadWatcherAdmission(ACCOUNTS, malformedPath),
      /is invalid/,
    );
    const partialPath = await tempPath("partial-admission.json");
    await writeCeilingsEnvelopeAtomic(envelope(), partialPath, () => 0);
    await assert.rejects(
      () => loadWatcherAdmission(ACCOUNTS, partialPath),
      /no record for account 2/,
    );
  });

  it("does not resolve inherited Object.prototype properties as records", () => {
    const hostile: LlmAccount[] = [
      { id: "__proto__", baseUrl: "https://proto.api/v1", apiKey: "k", model: "m" },
      { id: "constructor", baseUrl: "https://ctor.api/v1", apiKey: "k", model: "m" },
    ];
    const document = parseCeilingsDocument(envelope());
    assert.throws(() => resolveWatcherAdmission(hostile, document), /no record for account 1/);
    assert.deepEqual(
      selectProbeAccounts(hostile, {}, NOW_SECONDS, false).map((item) => item.reason),
      ["missing", "missing"],
    );
  });
});

describe("accountFingerprint", () => {
  it("normalizes trailing slashes and full endpoint spellings", () => {
    const base = ACCOUNTS[0];
    assert.ok(base !== undefined);
    const full = { ...base, baseUrl: `${base.baseUrl}/chat/completions/` };
    assert.equal(accountFingerprint(full), accountFingerprint(base));
  });

  it("changes after identity changes and keeps raw secrets out of state", () => {
    const base = ACCOUNTS[0];
    assert.ok(base !== undefined);
    const fingerprint = accountFingerprint(base);
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    assert.notEqual(accountFingerprint({ ...base, apiKey: "rotated" }), fingerprint);
    assert.notEqual(accountFingerprint({ ...base, model: "other" }), fingerprint);
    assert.notEqual(
      accountFingerprint({ ...base, baseUrl: "https://other.api/v1" }),
      fingerprint,
    );
    const serialized = JSON.stringify(
      envelope({ [base.id]: record({ fingerprint }) }),
    );
    for (const secret of [base.apiKey, base.baseUrl, base.model, `Bearer ${base.apiKey}`]) {
      assert.ok(!serialized.includes(secret));
    }
  });
});

describe("probe selection", () => {
  it("uses forced, missing, changed, disabled, then stale precedence", () => {
    const prior = record();
    assert.equal(probeSelectionReason(prior, FINGERPRINT, NOW_SECONDS, true), "forced");
    assert.equal(
      probeSelectionReason(undefined, FINGERPRINT, NOW_SECONDS, false),
      "missing",
    );
    assert.equal(
      probeSelectionReason(prior, "b".repeat(64), NOW_SECONDS, false),
      "changed",
    );
    assert.equal(
      probeSelectionReason(record({ enabled: false }), FINGERPRINT, NOW_SECONDS, false),
      "disabled",
    );
    assert.equal(
      probeSelectionReason(
        record({ probedAt: NOW_SECONDS - 86_401 }),
        FINGERPRINT,
        NOW_SECONDS,
        false,
      ),
      "stale",
    );
  });

  it("keeps exactly 24 hours fresh and treats future timestamps as stale", () => {
    assert.equal(
      probeSelectionReason(
        record({ probedAt: NOW_SECONDS - 86_400 }),
        FINGERPRINT,
        NOW_SECONDS,
        false,
      ),
      undefined,
    );
    assert.equal(
      probeSelectionReason(
        record({ probedAt: NOW_SECONDS + 1 }),
        FINGERPRINT,
        NOW_SECONDS,
        false,
      ),
      "stale",
    );
  });

  it("retains canonical indexes for selected accounts", () => {
    const selections = selectProbeAccounts(
      ACCOUNTS,
      { "acct-one": record() },
      NOW_SECONDS,
      false,
    );
    assert.deepEqual(
      selections.map((selection) => [selection.index, selection.reason]),
      [[1, "missing"]],
    );
  });
});

describe("versioned atomic writer", () => {
  it("round-trips deterministic versioned state", async () => {
    const path = await tempPath("round-trip.json");
    await writeCeilingsEnvelopeAtomic(envelope(), path, () => 0);
    const stored = JSON.parse(await readFile(path, "utf8")) as JudgeCeilingsFile;
    assert.deepEqual(stored, envelope());
  });

  it("leaves the file byte-identical when canonical content is unchanged", async () => {
    const path = await tempPath("no-op.json");
    await writeCeilingsEnvelopeAtomic(envelope(), path, () => 0);
    const before = await readFile(path, "utf8");
    assert.equal(await flushCeilingsIfChanged(envelope(), path, () => 1), false);
    assert.equal(await readFile(path, "utf8"), before);
  });

  it("writes changed content and preserves hostile __proto__ ids", async () => {
    const path = await tempPath("hostile.json");
    const hostile = envelope({ ["__proto__"]: record({ ceiling: 7 }) });
    assert.equal(await flushCeilingsIfChanged(hostile, path, () => 0), true);
    const document = await readCeilingsDocument(path);
    assert.equal(document.kind, "versioned");
    if (document.kind !== "versioned") return;
    assert.ok(Object.hasOwn(document.file.accounts, "__proto__"));
    assert.equal(document.file.accounts["__proto__"]?.ceiling, 7);
  });

  it("names the target when the atomic write fails", async () => {
    const blocker = await tempPath("blocker");
    await writeFile(blocker, "occupied", "utf8");
    await assert.rejects(
      () => writeCeilingsEnvelopeAtomic(envelope(), join(blocker, "state.json"), () => 0),
      /^ceilings: atomic write failed for /,
    );
  });
});

describe("legacy compatibility until later slices", () => {
  it("keeps the current flat resolver and writer working", async () => {
    const flat: CeilingsFile = { "acct-one": 4, "acct-two": 2 };
    assert.deepEqual([...resolveCeilings(ACCOUNTS, flat).ceilings.entries()], [
      [0, 4],
      [1, 2],
    ]);
    const path = await tempPath("flat.json");
    await writeCeilingsAtomic(flat, path, () => 0);
    assert.deepEqual([...(await loadAccountCeilings(ACCOUNTS, path)).entries()], [
      [0, 4],
      [1, 2],
    ]);
  });
});

```

### tests/judge.test.ts:49-126 — MODIFY

```ts
  it("throws naming the id field for reserved ceilings literals", () => {
    for (const id of ["probedAt", "version", "accounts"]) {
      const reserved = JSON.stringify([
        { id, baseUrl: "https://a", apiKey: "k", model: "m" },
      ]);
      assert.throws(
        () => parseLlmAccounts({ LLM_ACCOUNTS: reserved }),
        new RegExp(`LLM_ACCOUNTS\\[0\\]\\.id.*${id}`),
      );
    }
  });

```

### src/judge-ramp.ts:22-159 — MODIFY

```ts
/**
 * The probe's ramp decision machinery (N080): the per-call outcome
 * classifier, the IO probe call, the parallel ramp level, and the ceiling
 * walk. The probe uses a 60-second timeout. A warm walk tests the prior
 * ceiling first, then one adjacent boundary. A cold walk keeps the fixed
 * 2->4->8->16->32 ramp. fetchFn and timing are trailing injected parameters
 * so the offline suite scripts responses and clocks without network or
 * sleeps. Every level drains all peers before classification.
 */
import type { LlmAccount } from "./judge-account.js";
import { normalizeEndpoint, readChoices } from "./judge-shared.js";

/** One probe call's classified outcome. */
export type ProbeOutcome =
  | { kind: "ok" }
  | { kind: "refused"; status: number }
  | { kind: "timeout" }
  | { kind: "failed"; message: string };

/** Clock and timeout-factory seams for deterministic offline tests. */
export interface ProbeTiming {
  readonly now?: (() => number) | undefined;
  readonly timeoutSignal?: ((milliseconds: number) => AbortSignal) | undefined;
}

/** The probe-call timeout. Production judge calls use the same duration. */
export const PROBE_TIMEOUT_MS = 60_000;

/**
 * N065: classify one probe response. A real completion parses as JSON and
 * carries a chat-completions "choices" value. Anything else fails the leg.
 */
export function classifyResponse(status: number, body: string): ProbeOutcome {
  if (status < 200 || status >= 300) return { kind: "refused", status };
  try {
    const parsed: unknown = JSON.parse(body);
    if (readChoices(parsed) === undefined) {
      return { kind: "failed", message: "response carried no chat-completions choices" };
    }
    return { kind: "ok" };
  } catch {
    return { kind: "failed", message: "response was not valid JSON" };
  }
}

function isTimeoutError(error: unknown, signal: AbortSignal | undefined): boolean {
  if (signal?.aborted === true) return true;
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "TimeoutError"
  );
}

/**
 * One probe call: fetch + classify, with the per-call attributable log
 * line. The timeout outcome stays distinct from transport and response
 * failures so Slice 3 can reuse the whole prior account record.
 */
export async function probeFetch(
  label: string,
  payload: unknown,
  account: LlmAccount,
  fetchFn: typeof fetch = fetch,
  timing: ProbeTiming = {},
): Promise<ProbeOutcome> {
  const now = timing.now ?? Date.now;
  const timeoutSignal = timing.timeoutSignal ?? ((ms: number) => AbortSignal.timeout(ms));
  const started = now();
  let signal: AbortSignal | undefined;
  try {
    signal = timeoutSignal(PROBE_TIMEOUT_MS);
    const response = await fetchFn(normalizeEndpoint(account.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${account.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
    const body = await response.text();
    const elapsed = now() - started;
    const outcome = classifyResponse(response.status, body);
    if (outcome.kind === "refused") {
      console.log(`probe: ${label} — ${elapsed}ms — HTTP ${response.status} REFUSED`);
    } else if (outcome.kind === "failed") {
      console.log(`probe: ${label} — ${elapsed}ms — HTTP ${response.status} NO CHOICES`);
    } else {
      console.log(`probe: ${label} — ${elapsed}ms — HTTP ${response.status} OK`);
    }
    return outcome;
  } catch (error) {
    const elapsed = now() - started;
    if (isTimeoutError(error, signal)) {
      console.log(`probe: ${label} — ${elapsed}ms — TIMEOUT`);
      return { kind: "timeout" };
    }
    const message = error instanceof Error ? error.message : String(error);
    console.log(`probe: ${label} — ${elapsed}ms — FAILED: ${message}`);
    return { kind: "failed", message };
  }
}

/**
 * Safety cap for the doubling ramp: the probe never fires more than 32
 * concurrent calls per account, even against an endpoint that never
 * refuses. Worst case is 2+4+8+16+32 = 62 verified calls per cold probe.
 */
export const RAMP_MAX = 32;

interface RampLevelResult {
  readonly count: number;
  readonly ok: number;
  readonly refused: number;
  readonly timeout: number;
  readonly failed: number;
  readonly authRefused: number;
  readonly ms: number;
}

/**
 * Fire `count` bulk calls at once and classify each outcome. Promise.all
 * drains every peer before the caller classifies the level.
 */
export async function rampLevel(
  count: number,
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch = fetch,
  timing: ProbeTiming = {},
): Promise<RampLevelResult> {
  const now = timing.now ?? Date.now;
  const started = now();
  const outcomes = await Promise.all(
    Array.from({ length: count }, () =>
      probeFetch(`${label} ramp L${count}`, payload, account, fetchFn, timing),
    ),
  );
  return {
    count,
    ok: outcomes.filter((outcome) => outcome.kind === "ok").length,
    refused: outcomes.filter((outcome) => outcome.kind === "refused").length,
    timeout: outcomes.filter((outcome) => outcome.kind === "timeout").length,
    failed: outcomes.filter((outcome) => outcome.kind === "failed").length,
    authRefused: outcomes.filter(
      (outcome) =>
        outcome.kind === "refused" && (outcome.status === 401 || outcome.status === 403),
    ).length,
    ms: now() - started,
  };
}

/** Detailed result consumed by Slice 3. Timeout carries no new ceiling. */
export type CeilingProbeResult =
  | { readonly kind: "ok"; readonly ceiling: number }
  | { readonly kind: "timeout" }
  | { readonly kind: "failed"; readonly message: string };

export interface CeilingProbeOptions {
  readonly priorCeiling?: number | undefined;
  readonly timing?: ProbeTiming | undefined;
}

type LevelVerdict =
  | { readonly kind: "clean" }
  | { readonly kind: "refused" }
  | { readonly kind: "timeout" }
  | { readonly kind: "failed"; readonly message: string };

function classifyLevel(result: RampLevelResult): LevelVerdict {
  if (result.failed > 0) {
    return { kind: "failed", message: "one or more ramp calls failed" };
  }
  if (result.authRefused > 0) {
    return { kind: "failed", message: "one or more ramp calls returned HTTP 401/403" };
  }
  if (result.timeout > 0) return { kind: "timeout" };
  if (result.ok < result.count) return { kind: "refused" };
  return { kind: "clean" };
}

async function runLevel(
  count: number,
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch,
  timing: ProbeTiming,
): Promise<RampLevelResult> {
  const result = await rampLevel(count, payload, account, label, fetchFn, timing);
  console.log(
    `probe: ${label} — concurrency ${count} — ${result.ok}/${count} ok, ${result.refused} refused, ${result.timeout} timeout, ${result.failed} failed in ${result.ms}ms`,
  );
  return result;
}

function failedResult(verdict: LevelVerdict): CeilingProbeResult | undefined {
  if (verdict.kind === "failed" || verdict.kind === "timeout") return verdict;
  return undefined;
}

async function coldCeiling(
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch,
  timing: ProbeTiming,
): Promise<CeilingProbeResult> {
  for (let level = 2; level <= RAMP_MAX; level *= 2) {
    const result = await runLevel(level, payload, account, label, fetchFn, timing);
    const verdict = classifyLevel(result);
    const terminal = failedResult(verdict);
    if (terminal !== undefined) return terminal;
    if (verdict.kind === "refused") {
      console.log(`probe: ${label} — concurrency ceiling is below ${level}`);
      return { kind: "ok", ceiling: Math.max(1, level / 2) };
    }
  }
  return { kind: "ok", ceiling: RAMP_MAX };
}

function normalizePriorCeiling(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isSafeInteger(value) || value < 1) return undefined;
  return Math.min(value, RAMP_MAX);
}

async function warmCeiling(
  priorCeiling: number,
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch,
  timing: ProbeTiming,
): Promise<CeilingProbeResult> {
  const start = priorCeiling;
  const first = await runLevel(start, payload, account, label, fetchFn, timing);
  const firstVerdict = classifyLevel(first);
  const firstTerminal = failedResult(firstVerdict);
  if (firstTerminal !== undefined) return firstTerminal;

  if (firstVerdict.kind === "clean") {
    if (start === RAMP_MAX) return { kind: "ok", ceiling: RAMP_MAX };
    const above = Math.min(start * 2, RAMP_MAX);
    const second = await runLevel(above, payload, account, label, fetchFn, timing);
    const secondVerdict = classifyLevel(second);
    const secondTerminal = failedResult(secondVerdict);
    if (secondTerminal !== undefined) return secondTerminal;
    if (secondVerdict.kind === "clean") return { kind: "ok", ceiling: above };
    console.log(`probe: ${label} — concurrency ceiling remains ${start}`);
    return { kind: "ok", ceiling: start };
  }

  if (start === 1) return { kind: "ok", ceiling: 1 };
  const below = Math.max(1, Math.floor(start / 2));
  const second = await runLevel(below, payload, account, label, fetchFn, timing);
  const secondVerdict = classifyLevel(second);
  const secondTerminal = failedResult(secondVerdict);
  if (secondTerminal !== undefined) return secondTerminal;
  if (secondVerdict.kind === "clean") return { kind: "ok", ceiling: below };
  console.log(`probe: ${label} — concurrency ceiling is below ${below}`);
  return { kind: "ok", ceiling: Math.max(1, Math.floor(below / 2)) };
}

/**
 * Four-argument calls keep the current numeric caller contract. Calls with
 * CeilingProbeOptions return the detailed result used by Slice 3.
 */
export function findConcurrencyCeiling(
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn?: typeof fetch,
): Promise<number>;
export function findConcurrencyCeiling(
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch | undefined,
  options: CeilingProbeOptions,
): Promise<CeilingProbeResult>;
export async function findConcurrencyCeiling(
  payload: unknown,
  account: LlmAccount,
  label: string,
  fetchFn: typeof fetch = fetch,
  options?: CeilingProbeOptions,
): Promise<number | CeilingProbeResult> {
  const timing = options?.timing ?? {};
  const priorCeiling = normalizePriorCeiling(options?.priorCeiling);
  const result =
    priorCeiling === undefined
      ? await coldCeiling(payload, account, label, fetchFn, timing)
      : await warmCeiling(priorCeiling, payload, account, label, fetchFn, timing);
  if (options === undefined) return result.kind === "ok" ? result.ceiling : 0;
  return result;
}

```

### tests/judge-ramp.test.ts:30-113 — MODIFY

```ts
/**
 * The ramp suite (N080): response classification, 60-second timeout
 * outcomes, peer draining, cold compatibility, and warm bracketing. All IO
 * uses scripted fetchFn doubles and injected clocks/signals. No network and
 * no real timeout waits.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyResponse,
  type CeilingProbeOptions,
  type CeilingProbeResult,
  findConcurrencyCeiling,
  PROBE_TIMEOUT_MS,
  probeFetch,
  RAMP_MAX,
  rampLevel,
} from "../src/judge-ramp.js";
import { fakeFetch, ok } from "./judge-helpers.js";

const ACCOUNT = { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k", model: "m" };
const PAYLOAD = { messages: [{ role: "user", content: "probe" }] };
const QUIET_TIMING = { timeoutSignal: () => new AbortController().signal };

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The counting refusal double: ok for the first `refuseFrom - 1` calls, 429 after. */
function refuseFromCall(refuseFrom: number): typeof fetch {
  let n = 0;
  return fakeFetch(() => {
    n += 1;
    if (n >= refuseFrom) return new Response("busy", { status: 429 });
    return ok("{}");
  });
}

function detailed(
  fetchFn: typeof fetch,
  options: CeilingProbeOptions = {},
): Promise<CeilingProbeResult> {
  return findConcurrencyCeiling(PAYLOAD, ACCOUNT, "account 1", fetchFn, options);
}

describe("classifyResponse", () => {
  it("reads a real completion as ok (JSON + choices)", () => {
    const outcome = classifyResponse(200, JSON.stringify({ choices: [{ message: {} }] }));
    assert.deepEqual(outcome, { kind: "ok" });
  });

  it("fails a 2xx without choices — the N065 gate", () => {
    const outcome = classifyResponse(200, "refused: {rate limited}");
    assert.equal(outcome.kind, "failed");
  });

  it("fails a 2xx with non-JSON body", () => {
    const outcome = classifyResponse(200, "<html>busy</html>");
    assert.equal(outcome.kind, "failed");
  });

  it("classifies non-2xx as refused data", () => {
    const outcome = classifyResponse(429, "ratelimited");
    assert.deepEqual(outcome, { kind: "refused", status: 429 });
  });

  it("keeps the weak choices gate for null, empty, and primitive values", () => {
    for (const choices of [null, [], 0]) {
      assert.deepEqual(classifyResponse(200, JSON.stringify({ choices })), { kind: "ok" });
    }
  });

  it("fails a top-level null body as not valid JSON", () => {
    assert.deepEqual(classifyResponse(200, "null"), {
      kind: "failed",
      message: "response was not valid JSON",
    });
  });
});

describe("probeFetch", () => {
  it("requests a 60-second signal and returns a distinct timeout outcome", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const requested: number[] = [];
    const fetchFn = fakeFetch(() => {
      throw new DOMException("timed out", "TimeoutError");
    });
    const outcome = await probeFetch("account 1", PAYLOAD, ACCOUNT, fetchFn, {
      now: () => 0,
      timeoutSignal: (milliseconds) => {
        requested.push(milliseconds);
        return AbortSignal.abort();
      },
    });
    assert.deepEqual(requested, [PROBE_TIMEOUT_MS]);
    assert.deepEqual(outcome, { kind: "timeout" });
  });

  it("keeps non-timeout transport errors as failed outcomes", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const fetchFn = fakeFetch(() => {
      throw new Error("socket dropped");
    });
    const outcome = await probeFetch("account 1", PAYLOAD, ACCOUNT, fetchFn, {
      now: () => 0,
      ...QUIET_TIMING,
    });
    assert.deepEqual(outcome, { kind: "failed", message: "socket dropped" });
  });
});

describe("rampLevel", () => {
  it("tallies each outcome and requests one 60-second signal per call", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const requested: number[] = [];
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 2) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    const result = await rampLevel(3, PAYLOAD, ACCOUNT, "account 1", fetchFn, {
      now: () => 0,
      timeoutSignal: (milliseconds) => {
        requested.push(milliseconds);
        return new AbortController().signal;
      },
    });
    assert.equal(result.ok, 2);
    assert.equal(result.refused, 1);
    assert.equal(result.timeout, 0);
    assert.equal(result.failed, 0);
    assert.equal(result.authRefused, 0);
    assert.equal(result.ms, 0);
    assert.deepEqual(requested, [PROBE_TIMEOUT_MS, PROBE_TIMEOUT_MS, PROBE_TIMEOUT_MS]);
  });

  it("waits for every peer after one call times out", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const parked = deferred<Response>();
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      return parked.promise;
    });
    let settled = false;
    const pending = rampLevel(2, PAYLOAD, ACCOUNT, "account 1", fetchFn, {
      now: () => 0,
      ...QUIET_TIMING,
    }).then((result) => {
      settled = true;
      return result;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(settled, false);
    parked.resolve(ok("{}"));
    const result = await pending;
    assert.equal(result.ok, 1);
    assert.equal(result.timeout, 1);
  });
});

describe("findConcurrencyCeiling cold compatibility", () => {
  it("keeps the numeric wrapper for the current probe caller", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.equal(
      await findConcurrencyCeiling(PAYLOAD, ACCOUNT, "account 1", refuseFromCall(7)),
      4,
    );
  });

  it("returns a detailed ceiling below the first refused cold level", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.deepEqual(await detailed(refuseFromCall(7)), { kind: "ok", ceiling: 4 });
  });

  it("returns failed when any cold call fails", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n >= 2) throw new Error("socket dropped");
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn), {
      kind: "failed",
      message: "one or more ramp calls failed",
    });
  });

  it("returns RAMP_MAX when every cold level is clean", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.deepEqual(await detailed(fakeFetch(() => ok("{}"))), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
  });
});

describe("findConcurrencyCeiling warm bracketing", () => {
  it("tests the prior ceiling first, then returns the clean level above", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 8,
    });
    assert.equal(calls, 12);
  });

  it("keeps the prior ceiling when the level above refuses", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      if (calls >= 5) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 4,
    });
    assert.equal(calls, 12);
  });

  it("tests the level below when the prior ceiling refuses", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      if (calls <= 4) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 2,
    });
    assert.equal(calls, 6);
  });

  it("returns the floor when both the prior and lower levels refuse", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return new Response("busy", { status: 429 });
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 1,
    });
    assert.equal(calls, 6);
  });

  it("brackets a non-power-of-two prior without changing the cap", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 3 }), {
      kind: "ok",
      ceiling: 6,
    });
    assert.equal(calls, 9);
  });

  it("does not fire above RAMP_MAX for a prior ceiling at the cap", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: RAMP_MAX }), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
    assert.equal(calls, RAMP_MAX);
  });

  it("clamps a prior ceiling above RAMP_MAX before bracketing", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: RAMP_MAX * 2 }), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
    assert.equal(calls, RAMP_MAX);
  });
});

describe("findConcurrencyCeiling failure precedence", () => {
  it("returns timeout without a new ceiling and fires no adjacent level", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      throw new DOMException("timed out", "TimeoutError");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), { kind: "timeout" });
    assert.equal(calls, 4);
  });

  it("lets HTTP 401 override timeout after all peers finish", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) return new Response("unauthorized", { status: 401 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), {
      kind: "failed",
      message: "one or more ramp calls returned HTTP 401/403",
    });
  });

  it("lets a hard transport failure override timeout", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) throw new Error("socket dropped");
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), {
      kind: "failed",
      message: "one or more ramp calls failed",
    });
  });

  it("lets timeout override an ordinary refusal", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), { kind: "timeout" });
  });
});

```

### scripts/probe-judge.ts:182-309 — MODIFY

```ts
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
```

### tests/probe-judge.test.ts:68-241 — MODIFY

```ts
/**
 * Offline suite for the optimized probe entry. main(deps) returns its exit
 * code. The suite injects state, accounts, clocks, probe results, and the
 * writer. It performs no network calls and writes no repository files.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  main,
  type ProbeAccountDeps,
  type ProbeJudgeDeps,
  parseProbeArgs,
  probeAccount,
} from "../scripts/probe-judge.js";
import type { WatcherConfig } from "../src/config-file.js";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type AccountCeilingRecord,
  accountFingerprint,
  type CeilingsDocument,
  JUDGE_CEILINGS_VERSION,
  type JudgeCeilingsFile,
  type ProbeSelection,
} from "../src/judge-ceilings.js";
import type { CeilingProbeOptions, CeilingProbeResult } from "../src/judge-ramp.js";

const ACCOUNT: LlmAccount = {
  id: "probe-acct",
  baseUrl: "https://probe.api/v1",
  apiKey: "secret-key",
  model: "model",
};
const SECOND: LlmAccount = {
  id: "second-acct",
  baseUrl: "https://second.api/v1",
  apiKey: "second-key",
  model: "second-model",
};
const NOW_MS = 1_700_000_000_000;
const NOW_SECONDS = 1_700_000_000;

const CONFIG: WatcherConfig = {
  keywords: ["frontend developer"],
  candidateTerms: [],
  negativeKeywords: [],
  surfaces: [],
  platforms: { linkedin: false, threads: true, glints: false },
  recencyHours: 48,
  reasoningEffort: "low",
  scrollRounds: 5,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

function record(
  account: LlmAccount = ACCOUNT,
  overrides: Partial<AccountCeilingRecord> = {},
): AccountCeilingRecord {
  return {
    ceiling: 4,
    probedAt: NOW_SECONDS,
    fingerprint: accountFingerprint(account),
    enabled: true,
    ...overrides,
  };
}

function envelope(accounts: Record<string, AccountCeilingRecord>): JudgeCeilingsFile {
  return { version: JUDGE_CEILINGS_VERSION, accounts };
}

function versioned(accounts: Record<string, AccountCeilingRecord>): CeilingsDocument {
  return { kind: "versioned", file: envelope(accounts) };
}

function returning(result: CeilingProbeResult): NonNullable<ProbeJudgeDeps["probeAccount"]> {
  return async () => result;
}

function capture(written: JudgeCeilingsFile[]): NonNullable<ProbeJudgeDeps["writeCeilings"]> {
  return async (file) => {
    written.push(file);
    return true;
  };
}

function selection(overrides: Partial<ProbeSelection> = {}): ProbeSelection {
  return {
    index: 0,
    account: ACCOUNT,
    reason: "stale",
    prior: record(),
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flushUntil(written: JudgeCeilingsFile[]): Promise<void> {
  for (let attempt = 0; attempt < 50 && written.length === 0; attempt += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe("CLI and eligibility contract", () => {
  it("parses force and check-only flags", () => {
    assert.deepEqual(parseProbeArgs(["--force", "--check-only"]), {
      force: true,
      eligibilityOnly: true,
    });
    assert.deepEqual(parseProbeArgs([]), { force: false, eligibilityOnly: false });
    assert.throws(() => parseProbeArgs(["--forcee"]), /unknown argument: --forcee/);
  });

  it("returns 0 from eligibility-only mode without probing or writing when fresh", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record() }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
  });

  it("returns 2 from eligibility-only mode without probing or writing when work remains", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 2);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
  });

  it("returns 1 from eligibility-only mode for a duplicate pool with work", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => ({ kind: "missing" }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 4 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("duplicate account tuple"),
      ),
    );
  });
});

describe("main — selection and fresh skip", () => {
  it("returns 1 before state reads, probes, or writes when account resolution fails", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let reads = 0;
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => {
        throw new Error("LLM_ACCOUNTS is required");
      },
      readCeilings: async () => {
        reads += 1;
        return { kind: "missing" };
      },
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 1 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(reads, 0);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(errors.mock.calls.some((call) => call.arguments.join(" ").includes("LLM_ACCOUNTS")));
  });

  it("rejects invalid prior state before probing or writing", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "invalid", error: new Error("damaged envelope") }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 1 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) => call.arguments.join(" ").includes("damaged envelope")),
    );
  });

  it("makes zero probe calls and zero writes when every record is fresh", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const prior = record();
    const written: JudgeCeilingsFile[] = [];
    let probes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(probes, 0);
    assert.equal(written.length, 0);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("selected 0 account(s)")));
    assert.ok(lines.some((line) => line.includes("skipped 1 account(s): fresh=1")));
    assert.ok(lines.some((line) => line.includes("no state write")));
  });

  it("selects missing accounts and writes a complete versioned envelope", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason]),
      [[0, "missing"]],
    );
    assert.deepEqual(written, [
      envelope({
        [ACCOUNT.id]: {
          ceiling: 8,
          probedAt: NOW_SECONDS,
          fingerprint: accountFingerprint(ACCOUNT),
          enabled: true,
        },
      }),
    ]);
  });

  it("stamps successful records at measurement completion", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let clock = NOW_MS - 5_000;
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async () => {
        clock = NOW_MS;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => clock,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.probedAt, NOW_SECONDS);
  });

  it("selects every legacy account exactly once and warm-starts from its ceiling", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { "  probe-acct  ": 4, [SECOND.id]: 2 },
        probedAt: NOW_SECONDS - 1_000,
      }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: current.index + 2 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason, item.prior]),
      [
        [
          0,
          "forced",
          {
            ceiling: 4,
            probedAt: NOW_SECONDS - 1_000,
            fingerprint: "0".repeat(64),
            enabled: true,
          },
        ],
        [
          1,
          "forced",
          {
            ceiling: 2,
            probedAt: NOW_SECONDS - 1_000,
            fingerprint: "0".repeat(64),
            enabled: true,
          },
        ],
      ],
    );
    assert.equal(written[0]?.version, JUDGE_CEILINGS_VERSION);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("legacy flat state detected")));
  });

  it("preserves fresh records, selects mixed reasons, and prunes removed accounts", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const changed: LlmAccount = { ...SECOND, id: "changed" };
    const disabled: LlmAccount = { ...SECOND, id: "disabled", apiKey: "disabled-key" };
    const stale: LlmAccount = { ...SECOND, id: "stale", apiKey: "stale-key" };
    const fresh: LlmAccount = { ...SECOND, id: "fresh", apiKey: "fresh-key" };
    const missing: LlmAccount = { ...SECOND, id: "missing", apiKey: "missing-key" };
    const accounts = [ACCOUNT, changed, disabled, stale, fresh, missing];
    const freshRecord = record(ACCOUNT);
    const freshSecondRecord = record(fresh);
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => accounts,
      readCeilings: async () =>
        versioned({
          [ACCOUNT.id]: freshRecord,
          [changed.id]: record(changed, { fingerprint: "b".repeat(64) }),
          [disabled.id]: record(disabled, { ceiling: 0, probedAt: 0, enabled: false }),
          [stale.id]: record(stale, { probedAt: NOW_SECONDS - 86_401 }),
          [fresh.id]: freshSecondRecord,
          removed: record(SECOND, { ceiling: 16 }),
        }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: current.index + 2 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason]),
      [
        [1, "changed"],
        [2, "disabled"],
        [3, "stale"],
        [5, "missing"],
      ],
    );
    assert.equal(written[0]?.accounts[ACCOUNT.id], freshRecord);
    assert.equal(written[0]?.accounts[fresh.id], freshSecondRecord);
    assert.equal(Object.hasOwn(written[0]?.accounts ?? {}, "removed"), false);
    assert.deepEqual(
      Object.keys(written[0]?.accounts ?? {}),
      accounts.map((item) => item.id),
    );
    assert.equal(written[0]?.accounts[changed.id]?.ceiling, 3);
    assert.equal(written[0]?.accounts[disabled.id]?.enabled, true);
    assert.equal(written[0]?.accounts[stale.id]?.probedAt, NOW_SECONDS);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("selected 4 account(s)")));
    assert.ok(lines.some((line) => line.includes("skipped 2 account(s): fresh=2")));
    assert.ok(lines.some((line) => line.includes("reused=0 disabled=0 failed=0")));
  });

  it("force-selects fresh accounts and replaces their records", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record() }),
      force: true,
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(seen[0]?.reason, "forced");
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.ceiling, 8);
  });

  it("fails an all-fresh duplicate pool without probing or writing", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    const written: JudgeCeilingsFile[] = [];
    let probes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record(), [twin.id]: record(twin) }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 4 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(written.length, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("duplicate account tuple"),
      ),
    );
  });
});

describe("main — outcome persistence", () => {
  it("reuses the whole enabled prior record after a timeout without refreshing it", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const prior = record(ACCOUNT, { ceiling: 8, probedAt: NOW_SECONDS - 86_401 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("reused=1")));
  });

  it("reuses a synthesized legacy record after timeout without refreshing it", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const prior: AccountCeilingRecord = {
      ceiling: 4,
      probedAt: NOW_SECONDS - 1_000,
      fingerprint: "0".repeat(64),
      enabled: true,
    };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { [ACCOUNT.id]: 4 },
        probedAt: NOW_SECONDS - 1_000,
      }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("uses migration time for a zero legacy timestamp and keeps a valid envelope", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { [ACCOUNT.id]: 4 },
        probedAt: 0,
      }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 4,
      probedAt: NOW_SECONDS,
      fingerprint: "0".repeat(64),
      enabled: true,
    });
  });

  it("reuses a disabled prior record after timeout but still fails the run", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { ceiling: 0, probedAt: 0, enabled: false });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("reuses a changed-fingerprint prior record after timeout without refreshing it", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const prior = record(ACCOUNT, { fingerprint: "b".repeat(64), ceiling: 8 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("disables an unmeasured account after a timeout without prior success", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("saves healthy results and disables a hard-failed account before exit 1", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) =>
        current.account.id === ACCOUNT.id
          ? { kind: "ok", ceiling: 8 }
          : { kind: "failed", message: "socket dropped" },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.ceiling, 8);
    assert.deepEqual(written[0]?.accounts[SECOND.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(SECOND),
      enabled: false,
    });
  });

  it("redacts account values from failure logs", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [secretAccount],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({
        kind: "failed",
        message: "socket https://secret.api/v1 key secret-key model secret-model Bearer secret-key",
      }),
      writeCeilings: async () => true,
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    const text = [...logs.mock.calls, ...errors.mock.calls]
      .map((call) => call.arguments.join(" "))
      .join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("keeps a same-fingerprint measurement when a hard failure disables the account", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { ceiling: 8, probedAt: NOW_SECONDS - 100 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      force: true,
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 8,
      probedAt: NOW_SECONDS - 100,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("clears a changed-fingerprint measurement when a hard failure disables the account", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { fingerprint: "b".repeat(64), ceiling: 8 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("contains a crashed account and still saves its healthy peer", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) => {
        if (current.account.id === SECOND.id) throw new Error("probe crashed");
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[SECOND.id]?.enabled, false);
  });

  it("awaits the complete write before returning a nonzero account-health result", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const gate = deferred<void>();
    const written: JudgeCeilingsFile[] = [];
    let settled = false;
    const pending = main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: async (file) => {
        written.push(file);
        await gate.promise;
        return true;
      },
      now: () => NOW_MS,
    }).then((code) => {
      settled = true;
      return code;
    });
    await flushUntil(written);
    assert.equal(written.length, 1);
    assert.equal(settled, false);
    gate.resolve();
    assert.equal(await pending, 1);
    assert.equal(settled, true);
  });

  it("fails duplicate tuples after the write without disabling healthy accounts", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 4 }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written.length, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[twin.id]?.enabled, true);
    const lines = errors.mock.calls.map((call) => call.arguments.join(" "));
    const duplicate = lines.find((line) => line.includes("duplicate account tuple"));
    assert.ok(duplicate !== undefined);
    assert.match(duplicate, /account 1 \[probe-acct\]/);
    assert.match(duplicate, /account 2 \[twin\]/);
    assert.ok(!JSON.stringify(lines).includes(ACCOUNT.apiKey));
  });

  it("keeps a hostile __proto__ id as an own key in the written envelope", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const hostile: LlmAccount = { ...ACCOUNT, id: "__proto__", apiKey: "hostile-key" };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [hostile],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 7 }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    const protoKey = "__proto__";
    assert.ok(Object.hasOwn(written[0]?.accounts ?? {}, protoKey));
    assert.equal(written[0]?.accounts[protoKey]?.ceiling, 7);
    const serialized = JSON.stringify(written);
    assert.ok(!serialized.includes(hostile.apiKey));
    assert.ok(!serialized.includes(hostile.baseUrl));
    assert.ok(!serialized.includes(hostile.model));
    const logText = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(logText.includes("account 1 [__proto__]"));
    assert.ok(!logText.includes(hostile.apiKey));
    assert.ok(!logText.includes(hostile.baseUrl));
    assert.ok(!logText.includes(hostile.model));
  });

  it("reports a no-op writer result without claiming a state write", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 4 }),
      writeCeilings: async () => false,
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("no state write; reused=0 disabled=0 failed=0")));
  });
});

describe("probeAccount — preflight and warm handoff", () => {
  it("returns timeout on the first preflight timeout and fires no later leg", async () => {
    let calls = 0;
    let rampCalls = 0;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => {
      calls += 1;
      return { kind: "timeout" };
    };
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "timeout" });
    assert.equal(calls, 1);
    assert.equal(rampCalls, 0);
  });

  it("continues after an ordinary refusal and passes the prior ceiling to the ramp", async () => {
    let calls = 0;
    let captured: CeilingProbeOptions | undefined;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => {
      calls += 1;
      if (calls === 1) return { kind: "refused", status: 429 };
      return { kind: "ok" };
    };
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async (
      _payload,
      _account,
      _label,
      options,
    ) => {
      captured = options;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "ok", ceiling: 8 });
    assert.equal(calls, 3);
    assert.deepEqual(captured, { priorCeiling: 4 });
  });

  it("passes undefined to the ramp when the prior ceiling is missing or zero", async () => {
    for (const prior of [undefined, record(ACCOUNT, { ceiling: 0, probedAt: 0, enabled: false })]) {
      let captured: CeilingProbeOptions | undefined;
      const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => ({ kind: "ok" });
      const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async (
        _payload,
        _account,
        _label,
        options,
      ) => {
        captured = options;
        return { kind: "ok", ceiling: 2 };
      };
      await probeAccount(selection({ prior }), CONFIG, { fetchProbe, findCeiling });
      assert.deepEqual(captured, { priorCeiling: undefined });
    }
  });

  it("sanitizes upstream fetch errors before probeFetch logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const fetchImpl: typeof fetch = async () => {
      throw new Error("socket https://secret.api/v1 key secret-key model secret-model");
    };
    let rampCalls = 0;
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl, findCeiling },
    );
    assert.equal(result.kind, "failed");
    assert.equal(rampCalls, 0);
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("sanitizes default ramp fetch errors before Slice 2 logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      if (calls <= 3) {
        return new Response(JSON.stringify({ choices: [{}] }), { status: 200 });
      }
      throw new Error("ramp https://secret.api/v1 key secret-key model secret-model");
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.equal(result.kind, "failed");
    assert.ok(calls >= 4);
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("sanitizes response-text failures before Slice 2 logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const response = new Response("{}", { status: 200 });
    Object.defineProperty(response, "text", {
      configurable: true,
      value: async () => {
        throw new Error("body https://secret.api/v1 key secret-key model secret-model");
      },
    });
    const fetchImpl: typeof fetch = async () => response;
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.equal(result.kind, "failed");
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("preserves TimeoutError while redacting its message", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const fetchImpl: typeof fetch = async () => {
      throw new DOMException("timed out https://secret.api/v1", "TimeoutError");
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.deepEqual(result, { kind: "timeout" });
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
  });

  it("returns a hard failure for an auth refusal and fires no ramp", async () => {
    let rampCalls = 0;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => ({
      kind: "refused",
      status: 401,
    });
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "failed", message: "minimal call: auth-dead HTTP 401" });
    assert.equal(rampCalls, 0);
  });
});
```

### src/index.ts:179-233,362-554 — MODIFY

```ts
/* Imports: replace the existing judge-ceilings and judge-rotation imports. */
import { loadWatcherAdmission, type WatcherAdmission } from "./judge-ceilings.js";
import { isRotationExhausted, rotationExhausted } from "./judge-rotation.js";

/* WatcherDeps: replace the judgeCeilings field. */
  /** Strict judge admission resolver (D2 seam). Default: loadWatcherAdmission.
   *  Missing, legacy, malformed, partial, or unsupported state fails the run. */
  readonly judgeCeilings?: (accounts: readonly LlmAccount[]) => Promise<WatcherAdmission>;

/* Add after timeStage(). */
function disabledAccountFailures(
  accounts: readonly LlmAccount[],
  disabled: ReadonlyMap<number, string>,
): AccountFailure[] {
  const failures: AccountFailure[] = [];
  for (const [index, reason] of disabled) {
    const account = accounts[index];
    if (account === undefined) {
      throw new Error(`judge: admission returned unknown disabled index ${index}`);
    }
    failures.push({ account: index + 1, baseUrl: account.baseUrl, reason });
  }
  return failures;
}

function remapAvailabilityFailures(
  failures: readonly AccountFailure[],
  enabledIndexes: readonly number[],
): AccountFailure[] {
  return failures.map((failure) => {
    const canonicalIndex = enabledIndexes[failure.account - 1];
    if (canonicalIndex === undefined) {
      throw new Error(`judge: availability returned unknown account ${failure.account}`);
    }
    return {
      account: canonicalIndex + 1,
      baseUrl: failure.baseUrl,
      reason: failure.reason,
    };
  });
}

/* runWatcher: replace the account-resolution and health block. */
  const judgeAccounts = resolveJudgeConfig(env);
  const admission = await (deps.judgeCeilings ?? loadWatcherAdmission)(judgeAccounts);
  const health = await (
    deps.judgeHealth ??
    ((accounts: readonly LlmAccount[]) => loadAccountHealth(accounts, judgeHealthPath))
  )(judgeAccounts);
  const degradedLine = buildDegradedAccountsLine(judgeAccounts, health.marks);
  if (degradedLine !== undefined) {
    logger.warn(degradedLine);
  }
  const disabledFailures = disabledAccountFailures(judgeAccounts, admission.disabled);
  if (admission.ceilings.size === 0 && disabledFailures.length === judgeAccounts.length) {
    throw rotationExhausted(disabledFailures, undefined, judgeAccounts.length);
  }

/* runWatcher: replace the availability-through-judge-stage block. */
  const enabledIndexes: number[] = [];
  const enabledAccounts: LlmAccount[] = [];
  for (const [index, account] of judgeAccounts.entries()) {
    if (admission.ceilings.has(index)) {
      enabledIndexes.push(index);
      enabledAccounts.push(account);
    }
  }
  for (const [index, reason] of admission.disabled) {
    const account = judgeAccounts[index];
    if (account !== undefined) {
      logger.log(`admission: account ${index + 1} (${account.baseUrl}) sits out — ${reason}`);
    }
  }

  const checkAvailability =
    deps.judgeAvailability ??
    ((accounts: readonly LlmAccount[]) => checkJudgeAvailability(accounts, deps.fetchFn));
  const { value: availability, durationMs: availabilityMs } = await timeStage(() =>
    checkAvailability(enabledAccounts),
  );
  const availabilityFailures = remapAvailabilityFailures(availability.failures, enabledIndexes);
  const availableCount = enabledAccounts.length - availabilityFailures.length;
  logger.log(`timing: availability ${availabilityMs}ms`);
  logger.log(`availability: ${availableCount} of ${enabledAccounts.length} account(s) available`);
  for (const failure of availabilityFailures) {
    logger.log(
      `availability: account ${failure.account} (${failure.baseUrl}) sits out — ${failure.reason}`,
    );
  }
  if (
    enabledAccounts.length > 0 &&
    !availability.degraded &&
    availabilityFailures.length === enabledAccounts.length
  ) {
    logger.log(
      `availability: skipping the judge stage — every enabled account refused, ${pendingTasks.length} pending pair(s) stay pending`,
    );
    await flushAndSendExhaustionAlarm({
      accounts: judgeAccounts,
      health,
      outcomes: { ok: [], failed: new Map<number, string>() },
      failures: availabilityFailures,
      env,
      transport: deps.transport,
      judgeHealthPath,
      logger,
    });
    return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
  }

  const blocked = new Map<number, string>(admission.disabled);
  for (const failure of availabilityFailures) {
    blocked.set(failure.account - 1, failure.reason);
  }

  const { value: judgeOutcome, durationMs: judgeMs } = await timeStage(() =>
    judgePosts(
      candidatePosts,
      judgeAccounts,
      config.keywords,
      deps.fetchFn,
      config.reasoningEffort,
      admission.ceilings,
      now,
      sleepFn,
      health.marks,
      blocked,
      config.negativeKeywords,
      pendingTasks,
      logger,
    ),
  );
```

### tests/index-health.test.ts:457-514,658-726 — MODIFY

```ts
/* Imports: replace the index and judge-rotation imports. */
import {
  flushAndSendExhaustionAlarm,
  handleBootstrapFailure,
  type WatcherDeps,
  type WatcherRun,
  runWatcher as runWatcherBase,
} from "../src/index.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";
import { isRotationExhausted, rotationExhausted } from "../src/judge-rotation.js";

/* Add after availabilityPassAll. */
const admissionPassAll = async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
  ceilings: new Map(accounts.map((_, index) => [index, 1] as const)),
  disabled: new Map<number, string>(),
});

const runWatcher = (deps: WatcherDeps = {}): Promise<WatcherRun> =>
  runWatcherBase({ judgeCeilings: admissionPassAll, ...deps });

/* Add a new describe block after the availability pre-check describe. */
describe("strict watcher admission (Slice 4)", () => {
  it("reads admission once before health and rejects damaged state before Gate 1", async () => {
    const posts = [{ id: id19(60), text: "Hiring: crystal developer, remote" }];
    const statePath = await tempStatePath("strict-admission-before-gate1.json", {
      version: 2,
      seenPostIds: { [id19(60)]: iso(NOW - HOUR) },
      judgedPairs: {},
    });
    const before = await readFile(statePath, "utf8");
    const { transport, subjects } = recordingTransport();
    const order: string[] = [];
    let healthReads = 0;

    await assert.rejects(
      () =>
        runWatcher({
          env: BASE_ENV,
          config: CONFIG,
          contextFactory: singlePageContextFactory(graphqlBody(posts)),
          judgeCeilings: async () => {
            order.push("admission");
            throw new Error("judge: state/judge-ceilings.json is missing — run the probe workflow first");
          },
          judgeHealth: async () => {
            healthReads += 1;
            order.push("health");
            return { marks: new Map(), file: undefined };
          },
          judgeAvailability: async () => {
            throw new Error("availability must not run");
          },
          transport,
          statePath,
          now: () => NOW,
        }),
      /is missing/,
    );

    assert.deepEqual(order, ["admission"]);
    assert.equal(healthReads, 0);
    assert.equal(subjects.length, 0);
    assert.equal(await readFile(statePath, "utf8"), before);
  });

  it("skips disabled accounts in availability and remaps local failures to canonical indexes", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [{ id: id19(61), text: "Hiring: fortran developer, remote" }];
    const statePath = await tempStatePath("disabled-remap.json");
    const { transport, subjects } = recordingTransport();
    const judgeHosts: string[] = [];
    const fetchFn = (async (url: unknown): Promise<Response> => {
      judgeHosts.push(new URL(String(url)).host);
      return ok(JSON.stringify({ [id19(61)]: { relevant: true, locationOk: true } }));
    }) as unknown as typeof fetch;
    const order: string[] = [];
    let admissionReads = 0;
    let availabilityAccounts: readonly LlmAccount[] = [];

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      judgeCeilings: async () => {
        admissionReads += 1;
        order.push("admission");
        return {
          ceilings: new Map([[0, 2], [2, 3]]),
          disabled: new Map([[1, "disabled by probe"]]),
        };
      },
      judgeHealth: async () => {
        order.push("health");
        return { marks: new Map(), file: undefined };
      },
      judgeAvailability: async (accounts) => {
        availabilityAccounts = accounts;
        return {
          failures: [{ account: 2, baseUrl: "https://three.api/v1", reason: "HTTP 503" }],
          degraded: false,
        };
      },
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(admissionReads, 1);
    assert.deepEqual(order, ["admission", "health"]);
    assert.deepEqual(
      availabilityAccounts.map((account) => account.id),
      ["acct-one", "acct-three"],
    );
    assert.ok(judgeHosts.length > 0);
    assert.ok(judgeHosts.every((host) => host === "one.api"));
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes("admission: account 2 (https://two.api/v1) sits out — disabled by probe"),
      ),
    );
    assert.ok(
      lines.some((line) =>
        line.includes("availability: account 3 (https://three.api/v1) sits out — HTTP 503"),
      ),
    );
    assert.ok(lines.some((line) => line.includes("availability: 1 of 2 account(s) available")));
    assert.equal(subjects.length, 1);
  });

  it("fails an all-disabled pool before parked return and sends the canonical exhaustion alarm", async () => {
    const statePath = await tempStatePath("all-disabled-state.json");
    const healthPath = await tempHealthPath("all-disabled-health.json");
    const { transport, subjects } = recordingTransport();
    let healthReads = 0;
    let availabilityCalls = 0;
    const deps = {
      env: THREE_ACCOUNT_ENV,
      config: { ...CONFIG, platforms: { linkedin: false, threads: false, glints: false } },
      judgeCeilings: async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
        ceilings: new Map(),
        disabled: new Map(accounts.map((_, index) => [index, "disabled by probe"] as const)),
      }),
      judgeHealth: async (accounts: readonly LlmAccount[]) => {
        healthReads += 1;
        return loadAccountHealth(accounts, healthPath);
      },
      judgeHealthPath: healthPath,
      judgeAvailability: async () => {
        availabilityCalls += 1;
        return { failures: [], degraded: false };
      },
      transport,
      statePath,
      now: () => NOW,
    };

    let caught: unknown;
    try {
      await runWatcher(deps);
    } catch (error) {
      caught = error;
    }

    assert.ok(isRotationExhausted(caught));
    assert.deepEqual(
      (caught as { failures: AccountFailure[] }).failures.map((failure) => failure.account),
      [1, 2, 3],
    );
    assert.equal(healthReads, 1);
    assert.equal(availabilityCalls, 0);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);

    const codes: number[] = [];
    await assert.rejects(
      () =>
        handleBootstrapFailure(caught, {
          env: THREE_ACCOUNT_ENV,
          transport,
          judgeHealthPath: healthPath,
          exit: (code: number): never => {
            codes.push(code);
            throw new Error(`exit ${code}`);
          },
        }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.deepEqual(subjects, ["LLM judge pool exhausted (3 of 3 accounts failed)"]);
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
  });
});
```

### tests/index.test.ts:365-780 — MODIFY

```ts
/* Imports: replace the index import and add the admission type. */
import {
  type WatcherDeps,
  type WatcherRun,
  runWatcher as runWatcherBase,
  timeStage,
} from "../src/index.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";

/* Add after availabilityPassAll. */
const admissionPassAll = async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
  ceilings: new Map(accounts.map((_, index) => [index, 1] as const)),
  disabled: new Map<number, string>(),
});

const runWatcher = (deps: WatcherDeps = {}): Promise<WatcherRun> =>
  runWatcherBase({ judgeCeilings: admissionPassAll, ...deps });
```

### tests/index-notify.test.ts:253-760 — MODIFY

```ts
/* Imports: replace the index import and add the account/admission types. */
import { type WatcherDeps, type WatcherRun, runWatcher as runWatcherBase } from "../src/index.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";

/* Add after availabilityPassAll. */
const admissionPassAll = async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
  ceilings: new Map(accounts.map((_, index) => [index, 1] as const)),
  disabled: new Map<number, string>(),
});

const runWatcher = (deps: WatcherDeps = {}): Promise<WatcherRun> =>
  runWatcherBase({ judgeCeilings: admissionPassAll, ...deps });
```

### tests/index-glints.test.ts:380-820 — MODIFY

```ts
/* Imports: replace the index import and add the account/admission types. */
import { type WatcherDeps, type WatcherRun, runWatcher as runWatcherBase } from "../src/index.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";

/* Add after availabilityPassAll. */
const admissionPassAll = async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
  ceilings: new Map(accounts.map((_, index) => [index, 1] as const)),
  disabled: new Map<number, string>(),
});

const runWatcher = (deps: WatcherDeps = {}): Promise<WatcherRun> =>
  runWatcherBase({ judgeCeilings: admissionPassAll, ...deps });
```

### .github/workflows/probe.yml — NEW

```yaml
name: probe

on:
  schedule:
    - cron: "0 0 * * *" # 07:00 Asia/Jakarta
  workflow_dispatch:
    inputs:
      force:
        description: "Probe every account even when records are fresh"
        type: boolean
        default: false

permissions:
  contents: write

jobs:
  probe:
    runs-on: ubuntu-latest
    # Cold network time can reach 480 seconds. Setup, commit-back, and blob
    # verification fit inside 15 minutes with headroom.
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
        with:
          # Commit-back rebases onto the checkout branch's remote head.
          fetch-depth: 0

      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: package-lock.json

      - run: npm ci

      - name: Check eligibility before lock
        id: eligibility
        env:
          LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
          FORCE: ${{ inputs.force }}
        run: |
          args=(--check-only)
          if [ "$FORCE" = "true" ]; then
            args+=(--force)
          fi
          set +e
          npx tsx scripts/probe-judge.ts "${args[@]}"
          code=$?
          set -e
          case "$code" in
            0)
              echo "work=false" >> "$GITHUB_OUTPUT"
              ;;
            2)
              echo "work=true" >> "$GITHUB_OUTPUT"
              ;;
            *)
              exit "$code"
              ;;
          esac

      - name: Acquire probe lock
        id: lock
        if: steps.eligibility.outputs.work == 'true'
        run: |
          set -euo pipefail
          LOCK_REF=refs/loker-watcher/probe-lock
          LOCK_STALE_SECONDS=1200
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

          skip_locked() {
            echo "probe: another run holds $LOCK_REF — skipping"
            echo "acquired=false" >> "$GITHUB_OUTPUT"
            exit 0
          }

          if git ls-remote --exit-code --refs origin "$LOCK_REF" > "$RUNNER_TEMP/probe-lock-ref"; then
            old=$(cut -f1 "$RUNNER_TEMP/probe-lock-ref")
            if git fetch --no-tags origin "$LOCK_REF:$LOCK_REF"; then
              lock_epoch=$(git log -1 --format=%ct "$LOCK_REF")
              now=$(date +%s)
              if [ "$((now - lock_epoch))" -le "$LOCK_STALE_SECONDS" ]; then
                skip_locked
              fi
              echo "probe: removing stale lock $old"
              if ! git push --force-with-lease="$LOCK_REF:$old" origin ":$LOCK_REF"; then
                if git ls-remote --exit-code --refs origin "$LOCK_REF" >/dev/null; then
                  skip_locked
                fi
              fi
            elif git ls-remote --exit-code --refs origin "$LOCK_REF" >/dev/null; then
              skip_locked
            fi
          fi

          message="probe lock run=$GITHUB_RUN_ID attempt=$GITHUB_RUN_ATTEMPT at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
          lock_commit=$(printf '%s\n' "$message" | git commit-tree 'HEAD^{tree}' -p HEAD)
          if git push --force-with-lease="$LOCK_REF:" origin "$lock_commit:$LOCK_REF"; then
            echo "acquired=true" >> "$GITHUB_OUTPUT"
            echo "lock_commit=$lock_commit" >> "$GITHUB_OUTPUT"
          elif git ls-remote --exit-code --refs origin "$LOCK_REF" >/dev/null; then
            skip_locked
          else
            echo "::error::failed to acquire the probe lock"
            exit 1
          fi

      - name: Recheck eligibility under lock
        id: locked_eligibility
        if: steps.lock.outputs.acquired == 'true'
        env:
          LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
          FORCE: ${{ inputs.force }}
        run: |
          set -euo pipefail
          branch=$(git branch --show-current)
          git fetch --no-tags origin "$branch"
          git reset --hard FETCH_HEAD

          args=(--check-only)
          if [ "$FORCE" = "true" ]; then
            args+=(--force)
          fi
          set +e
          npx tsx scripts/probe-judge.ts "${args[@]}"
          code=$?
          set -e
          case "$code" in
            0)
              echo "work=false" >> "$GITHUB_OUTPUT"
              ;;
            2)
              echo "work=true" >> "$GITHUB_OUTPUT"
              ;;
            *)
              exit "$code"
              ;;
          esac

      - name: Probe selected accounts
        id: probe
        if: steps.locked_eligibility.outputs.work == 'true'
        # The script writes complete state before it returns a nonzero health
        # result. Let the publication steps run, then fail the job below.
        continue-on-error: true
        env:
          LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
          FORCE: ${{ inputs.force }}
        run: |
          args=()
          if [ "$FORCE" = "true" ]; then
            args+=(--force)
          fi
          npx tsx scripts/probe-judge.ts "${args[@]}"

      - name: Commit complete probe state
        id: commit
        if: always() && steps.probe.outcome != 'skipped'
        run: |
          set -euo pipefail
          intended=""
          if [ -f state/judge-ceilings.json ]; then
            intended=$(git hash-object state/judge-ceilings.json)
          fi
          echo "intended=$intended" >> "$GITHUB_OUTPUT"
          if [ -z "$intended" ]; then
            echo "probe: no state blob to commit"
            exit 0
          fi

          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add state/judge-ceilings.json
          if git diff --cached --quiet; then
            echo "ceilings unchanged; nothing to commit"
            exit 0
          fi
          git commit -m "judge: probe-measured ceilings"
          bash scripts/commit-state-rebase.sh

      - name: Verify intended ceilings blob
        id: verify
        if: always() && steps.commit.outcome == 'success' && steps.commit.outputs.intended != ''
        env:
          INTENDED: ${{ steps.commit.outputs.intended }}
        run: |
          set -euo pipefail
          intended="$INTENDED"
          branch=$(git branch --show-current)
          local_blob=$(git rev-parse HEAD:state/judge-ceilings.json)
          if [ "$local_blob" != "$intended" ]; then
            echo "::error::local ceilings blob $local_blob does not match intended blob $intended"
            exit 1
          fi
          git fetch --no-tags origin "$branch"
          remote_blob=$(git rev-parse FETCH_HEAD:state/judge-ceilings.json)
          if [ "$remote_blob" != "$intended" ]; then
            echo "::error::remote ceilings blob $remote_blob does not match intended blob $intended"
            exit 1
          fi
          echo "probe: verified intended blob $intended"

      - name: Release probe lock
        if: always() && steps.lock.outputs.acquired == 'true'
        env:
          LOCK_COMMIT: ${{ steps.lock.outputs.lock_commit }}
        run: |
          set -euo pipefail
          LOCK_REF=refs/loker-watcher/probe-lock
          if git ls-remote --exit-code --refs origin "$LOCK_REF" >/dev/null; then
            git push --force-with-lease="$LOCK_REF:$LOCK_COMMIT" origin ":$LOCK_REF"
          fi

      - name: Enforce probe result
        if: always() && steps.probe.outcome == 'failure'
        run: |
          echo "::error::probe reported failure; inspect the probe and state publication steps"
          exit 1
```

### .github/workflows/watch.yml:3-120 — MODIFY

```diff
@@
   workflow_dispatch:
-    inputs:
-      force:
-        description: "Re-probe now, ignoring the 8-hour freshness window"
-        type: boolean
-        default: false
@@
 jobs:
-  probe:
-    if: github.event_name == 'workflow_dispatch'
-    # The probe walks EVERY LLM_ACCOUNTS account (doubling ramp 2→32, ~62
-    # calls worst case each): an auth-dead key or a failed leg fails this
-    # job, so a rotten key in the pool reddens the dispatch run instead of
-    # passing unseen. 429-refused legs are reported as busy, not dead —
-    # throttling is data. The measured per-account ceilings commit to
-    # state/judge-ceilings.json (live-only, before the dead gate) and the
-    # Commit ceilings step pushes them. The watch job NEEDS this job green
-    # on dispatch runs — a fresh maximal reading flows into the same run's
-    # watch; a red gate blocks that dispatch's watch (fail-fast). Scheduled
-    # ticks never gate on it (this job is dispatch-only).
-    # Freshness gate (2026-11-07): the probe runs at most once per 8 hours
-    # from the last successful reading (probedAt in the committed ceilings
-    # file). Inside a fresh window the gate skips the probe steps and the
-    # job stays GREEN, so the watch job's needs.probe.result == 'success'
-    # holds and the dispatch proceeds on committed ceilings - exactly the
-    # schedule-tick path. A red probe commits nothing (Commit ceilings is
-    # skipped on failure), so the next dispatch re-probes. inputs.force
-    # re-probes immediately (rotated keys).
-    permissions:
-      contents: write
-    runs-on: ubuntu-latest
-    timeout-minutes: 10
-    steps:
-      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
-        # The Commit ceilings step rebases onto the checkout branch's remote
-        # head (the same
-        # commit-state-rebase.sh body as the watch job): a shallow clone
-        # cannot find the merge base and add/add-conflicts the whole tree.
-        with:
-          fetch-depth: 0
-
-      - name: Freshness gate (8h)
-        id: freshness
-        # The 8-hour window (28800 s) is a hard-coded workflow literal, not
-        # an env knob (the tuning-values doctrine). The clock is the
-        # probedAt entry the probe script stamps on SUCCESS - a failed
-        # probe commits nothing, so the next dispatch re-probes. The gate
-        # only ever widens the skip: scheduled ticks never run this job.
-        run: |
-          LAST=$(jq -r '.probedAt // 0' state/judge-ceilings.json 2>/dev/null || echo 0)
-          if [ "${{ inputs.force }}" = "true" ]; then
-            echo "probe: force re-probe requested - ignoring the freshness window"
-            LAST=0
-          fi
-          NOW=$(date +%s)
-          if [ "$LAST" != "0" ] && [ $((NOW - LAST)) -lt 28800 ]; then
-            echo "probe: ceilings are $(( (NOW - LAST) / 3600 ))h old (< 8h) - skipping the probe; watch proceeds on committed ceilings"
-            echo "fresh=true" >> "$GITHUB_OUTPUT"
-          else
-            echo "probe: ceilings stale or unmeasured - running the probe"
-            echo "fresh=false" >> "$GITHUB_OUTPUT"
-          fi
-
-      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
-        if: steps.freshness.outputs.fresh != 'true'
-        with:
-          node-version: 22
-          cache: npm
-
-      - run: npm ci
-        if: steps.freshness.outputs.fresh != 'true'
-
-      - name: Probe judge latency
-        if: steps.freshness.outputs.fresh != 'true'
-        env:
-          LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
-        run: npx tsx scripts/probe-judge.ts
-
-      - name: Commit ceilings
-        # The F021 head shape from the watch job's Commit state step,
-        # minus the jq delta (the ceilings write is whole-file): bot
-        # identity, the ceilings-file-only add, the no-op guard, then the
-        # tested script — rebase, committed-state conflict skips, lease
-        # push, single retry. The [-f] guard covers a probe that died
-        # before its write (the probe step already failed the job; this
-        # step cannot normally run on a red gate).
-        if: steps.freshness.outputs.fresh != 'true'
-        run: |
-          git config user.name "github-actions[bot]"
-          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
-          if [ -f state/judge-ceilings.json ]; then
-            git add state/judge-ceilings.json
-          fi
-          if git diff --cached --quiet; then
-            echo "ceilings unchanged; nothing to commit"
-            exit 0
-          fi
-          git commit -m "judge: probe-measured ceilings"
-          bash scripts/commit-state-rebase.sh
-
   watch:
-    needs: [probe]
-    if: ${{ !cancelled() && (github.event_name == 'schedule' || needs.probe.result == 'success') }}
     permissions:
       contents: write
@@
-    # single concurrency knob anymore. The dispatch spread keeps each
-    # account at its own cap, the 429 rotation stays the correctness net,
-    # and an absent ceilings file floors every account at 1 — correct but
-    # slow until the next probe dispatch commits readings. The 8-minute
+    # single concurrency knob anymore. The dispatch spread keeps each
+    # account at its own cap, and the 429 rotation stays the correctness
+    # net. Strict admission fails before Gate 1 when ceilings state is
+    # missing, legacy, malformed, partial, or unsupported. The 8-minute
@@
-    # Serialization (2026-11-07): on dispatch runs this job WAITS for a
-    # green probe and starts on the ceilings it just committed — the
-    # fresh maximal reading reaches the same run. On schedule ticks the
-    # probe is skipped (dispatch-only), and this if keeps the tick alive:
-    # the run reads the committed state/judge-ceilings.json as before. A
-    # red probe blocks only the dispatch's watch — the digest for that
-    # dispatch is suppressed (accepted cost); scheduled ticks never gate
-    # on the probe.
+    # Watch runs independently of the probe workflow. It reads strict
+    # per-account admission from state/judge-ceilings.json. Missing, legacy,
+    # malformed, partial, or unsupported state fails before Gate 1.
```

### tests/probe-workflow.test.ts — NEW

```ts
/**
 * Static contract tests for the standalone probe workflow. These tests read
 * workflow text by URL-relative path. They perform no network calls and no
 * repository writes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const PROBE_PATH = fileURLToPath(new URL("../.github/workflows/probe.yml", import.meta.url));
const WATCH_PATH = fileURLToPath(new URL("../.github/workflows/watch.yml", import.meta.url));
const README_PATH = fileURLToPath(new URL("../README.md", import.meta.url));
const ROOT_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/architecture.md", import.meta.url),
);
const SRC_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/src/architecture.md", import.meta.url),
);
const SCRIPTS_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/scripts/architecture.md", import.meta.url),
);
const WORKFLOW_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/.github/workflows/architecture.md", import.meta.url),
);
const TESTS_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/tests/architecture.md", import.meta.url),
);

const probe = readFileSync(PROBE_PATH, "utf8");
const watch = readFileSync(WATCH_PATH, "utf8");
const readme = readFileSync(README_PATH, "utf8");
const rootGuidance = readFileSync(ROOT_GUIDANCE_PATH, "utf8");
const srcGuidance = readFileSync(SRC_GUIDANCE_PATH, "utf8");
const scriptsGuidance = readFileSync(SCRIPTS_GUIDANCE_PATH, "utf8");
const workflowGuidance = readFileSync(WORKFLOW_GUIDANCE_PATH, "utf8");
const testsGuidance = readFileSync(TESTS_GUIDANCE_PATH, "utf8");

function assertOrdered(text: string, needles: readonly string[], message: string): void {
  let previous = -1;
  for (const needle of needles) {
    const index = text.indexOf(needle, previous + 1);
    assert.ok(index > previous, `${message}: missing or out-of-order ${needle}`);
    previous = index;
  }
}

function stepBlock(name: string): string {
  const start = probe.indexOf(`- name: ${name}`);
  assert.ok(start >= 0, `step exists: ${name}`);
  const next = probe.indexOf("\n      - name:", start + 1);
  return probe.slice(start, next >= 0 ? next : probe.length);
}

describe("standalone probe workflow", () => {
  it("owns the daily 07:00 Jakarta schedule and the force input", () => {
    assert.match(probe, /^name: probe$/m);
    assert.match(probe, /cron: "0 0 \* \* \*"/);
    assert.match(probe, /workflow_dispatch:[\s\S]*?force:[\s\S]*?type: boolean/);
    assert.doesNotMatch(watch, /workflow_dispatch:[\s\S]*?force:/);
  });

  it("uses write permission, Node 22, a full clone, and a bounded job", () => {
    assert.match(probe, /permissions:\s*\n\s*contents: write/);
    assert.match(probe, /fetch-depth: 0/);
    assert.match(probe, /node-version: 22/);
    assert.match(probe, /timeout-minutes: 15/);
    assert.doesNotMatch(probe, /^\s*concurrency:/m);
  });

  it("maps LLM_ACCOUNTS into eligibility and probe steps", () => {
    for (const name of [
      "Check eligibility before lock",
      "Recheck eligibility under lock",
      "Probe selected accounts",
    ]) {
      const block = stepBlock(name);
      assert.match(block, /LLM_ACCOUNTS: \$\{\{ secrets\.LLM_ACCOUNTS \}\}/);
    }
    assert.match(stepBlock("Check eligibility before lock"), /--check-only/);
    assert.match(stepBlock("Recheck eligibility under lock"), /--check-only/);
    assert.doesNotMatch(stepBlock("Probe selected accounts"), /--check-only/);
  });

  it("checks freshness before any lock write and repeats the check under lock", () => {
    assertOrdered(
      probe,
      [
        "name: Check eligibility before lock",
        "--check-only",
        "name: Acquire probe lock",
        'git push --force-with-lease="$LOCK_REF:"',
        "name: Recheck eligibility under lock",
        'git fetch --no-tags origin "$branch"',
        "git reset --hard FETCH_HEAD",
        "--check-only",
      ],
      "eligibility and lock order",
    );
    assert.match(probe, /if: steps\.eligibility\.outputs\.work == 'true'/);
  });

  it("uses a strict compare-and-swap lock and releases the exact lock commit", () => {
    assert.match(probe, /LOCK_REF=refs\/loker-watcher\/probe-lock/);
    assert.match(probe, /skip_locked\(\) \{[\s\S]*?acquired=false/);
    assert.match(probe, /skip_locked\(\) \{[^}]*exit 0/);
    assert.ok((probe.match(/\bskip_locked\b/g)?.length ?? 0) >= 4);
    assert.match(
      probe,
      /if ! git push --force-with-lease="\$LOCK_REF:\$old" origin ":\$LOCK_REF"; then[\s\S]*?skip_locked/,
    );
    assert.match(probe, /git commit-tree 'HEAD\^\{tree\}' -p HEAD/);
    assert.match(probe, /git push --force-with-lease="\$LOCK_REF:" origin "\$lock_commit:\$LOCK_REF"/);
    assert.match(probe, /if: always\(\) && steps\.lock\.outputs\.acquired == 'true'/);
    assert.match(
      probe,
      /git push --force-with-lease="\$LOCK_REF:\$LOCK_COMMIT" origin ":\$LOCK_REF"/,
    );
  });

  it("keeps failure-aware publication after a nonzero probe result", () => {
    assert.match(probe, /id: probe[\s\S]*?continue-on-error: true/);
    assert.match(probe, /if: always\(\) && steps\.probe\.outcome != 'skipped'/);
    assert.match(probe, /if: always\(\) && steps\.probe\.outcome == 'failure'/);
    assert.match(probe, /exit 1/);
  });

  it("stages only ceilings through the shared script exactly once", () => {
    const commit = stepBlock("Commit complete probe state");
    assert.deepEqual(
      commit.match(/^\s*git add .*$/gm)?.map((line) => line.trim()),
      ["git add state/judge-ceilings.json"],
    );
    assert.equal(probe.match(/bash scripts\/commit-state-rebase\.sh/g)?.length, 1);
    assert.match(commit, /git commit -m "judge: probe-measured ceilings"/);
  });

  it("captures and verifies the intended local and remote blob", () => {
    assert.match(probe, /intended=\$\(git hash-object state\/judge-ceilings\.json\)/);
    assert.match(probe, /local_blob=\$\(git rev-parse HEAD:state\/judge-ceilings\.json\)/);
    assert.match(probe, /remote_blob=\$\(git rev-parse FETCH_HEAD:state\/judge-ceilings\.json\)/);
    assert.match(probe, /local_blob" != "\$intended/);
    assert.match(probe, /remote_blob" != "\$intended/);
  });

  it("removes the embedded probe and watcher dependency from watch.yml", () => {
    assert.doesNotMatch(watch, /^  probe:/m);
    assert.doesNotMatch(watch, /needs: \[probe\]/);
    assert.doesNotMatch(watch, /needs\.probe/);
    assert.doesNotMatch(watch, /28800/);
    assert.doesNotMatch(watch, /Freshness gate \(8h\)/);
    assert.match(watch, /^  watch:/m);
  });

  it("documents the standalone probe and strict watcher admission everywhere", () => {
    assert.match(readme, /Actions → probe → Run workflow/);
    assert.match(readme, /07:00 Jakarta/);
    assert.match(readme, /Run the probe once: `npx tsx scripts\/probe-judge\.ts`/);
    assert.match(rootGuidance, /standalone daily probe/i);
    assert.match(srcGuidance, /strict admission reader/i);
    assert.match(scriptsGuidance, /--check-only/);
    assert.match(scriptsGuidance, /JSON-plus-`choices`/);
    assert.match(workflowGuidance, /probe\.yml/);
    assert.match(workflowGuidance, /intended blob/i);
    assert.match(testsGuidance, /probe-workflow\.test\.ts/);
  });
});
```

### README.md:21-22,71-72,148 — MODIFY

```diff
@@
 - [Watcher config](./watcher.config.json)
 - [Watch workflow](./.github/workflows/watch.yml)
+- [Probe workflow](./.github/workflows/probe.yml)
 - [Probe Glints workflow](./.github/workflows/probe-glints.yml)
@@
-4. Start watcher: `npm start`. Expected: log shows per-surface counts. Match sends digest email. Zero match sends status digest.
+4. Run the probe once: `npx tsx scripts/probe-judge.ts`. Expected: `state/judge-ceilings.json` has the versioned envelope.
+5. Start watcher: `npm start`. Expected: log shows per-surface counts. Match sends digest email. Zero match sends status digest.
@@
 ### Judge pool: no tuning
 
-- Dispatch watch once: **Actions → watch → Run workflow**. Probe job measures every account. Probe writes and commits `state/judge-ceilings.json`. Account with no reading stays capped at 1 request.
-- Probe runs at most once per 8 hours from last success. Fresh window: probe skips. Dispatch proceeds on committed ceilings. Dispatch form force checkbox re-probes now. Use force after key rotation.
+- Run **Actions → probe → Run workflow** once. The probe writes and commits `state/judge-ceilings.json`.
+- The probe runs daily at 07:00 Jakarta. It selects only forced, missing, changed, disabled, or stale accounts.
+- Fresh, unchanged, enabled records cause zero LLM calls and zero state writes. Use `force` after key rotation.
+- The watcher rejects missing, legacy, malformed, partial, or unsupported ceilings state. Run the probe before the watcher.
 - `HTTP 429` cools account for 60 seconds. All accounts cool: calls wait up to shared 3-minute budget. Pool exhausted: one alarm email. Run fails.
 - Hard failure marks account in `state/judge-health.json`. Hard failure means HTTP 5xx after retries, HTTP 401/403, or network error. Never HTTP 429. Two consecutive bad runs cap account at 1 request per run. Digest shows `Degraded LLM account(s):` line while account is capped.
@@
 ### Smoke run
 
-1. Dispatch **Actions → watch → Run workflow**.
+1. Dispatch **Actions → probe → Run workflow** once. Wait for the ceilings commit and blob verification.
+2. Dispatch **Actions → watch → Run workflow**.
-2. Check log. Expected line per surface: `extract: tag/hiring: N post(s)`
-3. Match run: digest email arrives. Bot commits `state: N new seen post ids` as `github-actions[bot]`.
-4. Run again now. Expected: log shows `no new matches`. Status digest email arrives.
+3. Check log. Expected line per surface: `extract: tag/hiring: N post(s)`
+4. Match run: digest email arrives. Bot commits `state: N new seen post ids` as `github-actions[bot]`.
+5. Run again now. Expected: log shows `no new matches`. Status digest email arrives.
@@
-| `state/judge-ceilings.json` | Probe job | Probe job | Degrades: every account floors at ceiling 1. One warning. |
+| `state/judge-ceilings.json` | Standalone probe workflow | Probe workflow | Missing, legacy, malformed, partial, or unsupported state fails the watcher before Gate 1. |
@@
-3. Rotate on time. Rotate cron PAT at expiry. Refresh Threads session at about 1 year. Rotate judge keys, then dispatch watch with force checkbox.
+3. Rotate on time. Rotate cron PAT at expiry. Refresh Threads session at about 1 year. Rotate judge keys, then dispatch probe with `force`.
```

### .rpiv/guidance/architecture.md:10,18,53,125-127 — MODIFY

```diff
@@
-| `state/judge-ceilings.json` | probe job | probe job | degrade: every account floors at ceiling 1, one warning per account |
+| `state/judge-ceilings.json` | standalone probe workflow | probe workflow | missing, legacy, malformed, partial, or unsupported state fails the watcher before Gate 1 |
@@
-.github/workflows/  # ci.yml gate + watch.yml: cron */10 → npx tsx src/index.ts → state commit-back via scripts/commit-state-rebase.sh (+ dispatch-only probe job behind an 8h freshness gate) + probe-glints.yml (dispatch-only transport spike: no cron, no state write, requires the GLINTS_SESSION_STATE secret — the authenticated gate; captures uploaded as an artifact)
+.github/workflows/  # ci.yml gate + watch.yml: cron */10 → npx tsx src/index.ts → state commit-back via scripts/commit-state-rebase.sh + probe.yml (standalone daily probe at 07:00 Jakarta, manual force, CAS lock, failure-aware commit, intended-blob proof) + probe-glints.yml (dispatch-only transport spike: no cron, no state write, requires the GLINTS_SESSION_STATE secret — the authenticated gate; captures uploaded as an artifact)
@@
-| `npx tsx scripts/probe-judge.ts` | gate every LLM_ACCOUNTS entry: latency, bulk shape, per-account `ceiling=N`; exit 1 on a dead account (needs LLM_ACCOUNTS) |
+| `npx tsx scripts/probe-judge.ts` | select forced, missing, changed, disabled, or stale accounts; write complete versioned state; exit 1 on a dead account (needs LLM_ACCOUNTS) |
+| `npx tsx scripts/probe-judge.ts --check-only` | read-only eligibility gate: exit 0 for no work, 2 for work, 1 for an error |
@@
-A scheduled GitHub Actions run is the only hosted runtime. Zero-match runs email a status digest (the heartbeat) instead — `HEARTBEAT_ENABLED` unset means enabled. A dark LinkedIn leg (absent or stale `state/linkedin-posts.json` — the PC loop is off) degrades to a threads-only run with one log line; the heartbeat still fires and renders the leg state. A blocked Glints leg (the Cloudflare challenge — the walk is challenged and the explore-capture fallback cannot recover) degrades the run the same way and sends ONE alarm per episode (the committed `state/glints-leg.json` bit; the heartbeat renders the leg line). The first hosted run that turns `platforms.glints` on waits for a green probe-glints dispatch (the live spike, now the AUTHENTICATED gate — it requires the `GLINTS_SESSION_STATE` secret; the hosted run maps the same secret and falls back to the anonymous walk while it is unset); until then the flag stays false and the arm stays empty. Operator configuration lives in `watcher.config.json`; a typo stops the run with an error that names the problem. Repo doctrine: probe-measured values are committed data, not env knobs (per-account judge ceilings in `state/judge-ceilings.json`, freshness stamped with `probedAt`); the operator-configurable keys live in `watcher.config.json` (`keywords`, `surfaces`, `platforms`, `recencyHours`, `reasoningEffort`, `scrollRounds`, `linkedinWakeMinMinutes` / `linkedinWakeMaxMinutes`); the remaining tuning values are hard-coded module constants (`ENRICHMENT_CAP`, `AUTHENTICATED_ALL_MAX_PAGES`, `WAIT_BUDGET_MS`, the 8h freshness window).
+A scheduled GitHub Actions run is the only hosted runtime. Zero-match runs email a status digest (the heartbeat) instead — `HEARTBEAT_ENABLED` unset means enabled. A dark LinkedIn leg (absent or stale `state/linkedin-posts.json` — the PC loop is off) degrades to a threads-only run with one log line; the heartbeat still fires and renders the leg state. A blocked Glints leg (the Cloudflare challenge — the walk is challenged and the explore-capture fallback cannot recover) degrades the run the same way and sends ONE alarm per episode (the committed `state/glints-leg.json` bit; the heartbeat renders the leg line). The first hosted run that turns `platforms.glints` on waits for a green probe-glints dispatch (the live spike, now the AUTHENTICATED gate — it requires the `GLINTS_SESSION_STATE` secret; the hosted run maps the same secret and falls back to the anonymous walk while it is unset); until then the flag stays false and the arm stays empty. Operator configuration lives in `watcher.config.json`; a typo stops the run with an error that names the problem. Repo doctrine: probe-measured values are committed data, not env knobs (per-account judge ceilings in `state/judge-ceilings.json`, per-account freshness stamped with `probedAt`); the operator-configurable keys live in `watcher.config.json` (`keywords`, `surfaces`, `platforms`, `recencyHours`, `reasoningEffort`, `scrollRounds`, `linkedinWakeMinMinutes` / `linkedinWakeMaxMinutes`); the remaining tuning values are hard-coded module constants (`ENRICHMENT_CAP`, `AUTHENTICATED_ALL_MAX_PAGES`, `WAIT_BUDGET_MS`, the 86400-second per-account stale window).
@@
-1. Run the probe — the probe job commits the readings itself — see `.rpiv/guidance/scripts/architecture.md` ("Running the Judge Probe and Applying the Reading")
-2. Where the ceilings commit lands, the freshness gate, and the measured-evidence convention — see `.rpiv/guidance/.github/workflows/architecture.md` ("The probe job: a freshness-gated walk of every account")
+1. Run the probe — the standalone probe workflow commits the readings itself — see `.rpiv/guidance/scripts/architecture.md` ("Running the Judge Probe and Applying the Reading")
+2. Where the ceilings commit lands, the CAS lock, and the intended-blob proof — see `.rpiv/guidance/.github/workflows/architecture.md` ("The probe workflow: selection, lock, publication, and proof")
@@
-- `.rpiv/guidance/.github/workflows/architecture.md` — triggers, permissions, secret mapping, freshness gate, state commit-back (script invocation)
+- `.rpiv/guidance/.github/workflows/architecture.md` — triggers, permissions, secret mapping, standalone probe topology, CAS lock, intended-blob proof, state commit-back (script invocation)
```

### .rpiv/guidance/src/architecture.md:76-77,105-108,306-308 — MODIFY

```diff
@@
-// a Gate-1 tick. Candidate selection is TASK-AWARE (src/judge-tasks.ts): resolveJudgeTasks joins each
+// a Gate-1 tick. Strict ceilings admission now runs immediately after account resolution and before
+// health, parked return, or Gate 1. Missing, legacy, malformed, partial, or unsupported state fails the
+// run. Candidate selection is TASK-AWARE (src/judge-tasks.ts): resolveJudgeTasks joins each
@@
-// The ceilings come from state/judge-ceilings.json — the committed, degrade-everything reader (src/judge-ceilings.ts
-// loadAccountCeilings: absent/malformed floors every account at ceiling 1 with one warning naming the account
-// id, its 1-based index, baseUrl, and model; it never fails a run, and it skips the probedAt freshness key).
+// The ceilings come from state/judge-ceilings.json — the strict admission reader (src/judge-ceilings.ts
+// loadWatcherAdmission). It returns enabled canonical indexes and disabled canonical indexes from one
+// read. Missing, legacy, malformed, partial, or unsupported state fails before Gate 1. Disabled accounts
+// stay in the canonical array and enter the blocked-index mask.
@@
-// judge-ceilings, judge-health, linkedin-payload) delegate to it. saveState gate: no new ids and no new
+// judge-ceilings, judge-health, linkedin-payload) delegate to it. The probe writes a complete versioned
+// ceilings envelope and flushes only on a content change. saveState gate: no new ids and no new
@@
-if (!platforms.threads && !platforms.linkedin && !platforms.glints) {   // parked run: all three platform flags false — sits AFTER the
-  return { judged: 0, matches: 0, skipped: 0, saved: false };   // secret + health resolve, BEFORE any state read/heartbeat/write
-}
-if (candidatePosts.length === 0) {   // Gate 1: no pending pair — heartbeat(stats, riders…) fires (best-effort), NO disk write
-  return { judged: 0, matches: 0, skipped: 0, saved: false };   // state stays byte-identical
-}
-if (judgeAccounts.length > 0 && !availability.degraded && failures.length === judgeAccounts.length) {
-  // all-down skip: EVERY account refused the availability pre-check — ONE exhaustion alarm, still a
-  await flushAndSendExhaustionAlarm(judgeAccounts, health, []);   // GREEN exit 0, nothing persisted
-  return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
-}
+if (admission.ceilings.size === 0 && disabledFailures.length === judgeAccounts.length) {
+  throw rotationExhausted(disabledFailures, undefined, judgeAccounts.length);
+}
+if (!platforms.threads && !platforms.linkedin && !platforms.glints) {   // parked run: all three platform flags false
+  return { judged: 0, matches: 0, skipped: 0, saved: false };   // AFTER admission + health, BEFORE Gate 1
+}
+if (candidatePosts.length === 0) {   // Gate 1: no pending pair — heartbeat(stats, riders…) fires (best-effort), NO disk write
+  return { judged: 0, matches: 0, skipped: 0, saved: false };   // state stays byte-identical
+}
+if (enabledAccounts.length > 0 && !availability.degraded && availabilityFailures.length === enabledAccounts.length) {
+  // all-down skip: EVERY enabled account refused availability — ONE exhaustion alarm, still a
+  await flushAndSendExhaustionAlarm({
+    accounts: judgeAccounts,
+    health,
+    outcomes: { ok: [], failed: new Map<number, string>() },
+    failures: availabilityFailures,
+    env,
+    transport: deps.transport,
+    judgeHealthPath,
+    logger,
+  });   // GREEN exit 0, nothing persisted
+  return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
+}
@@
-judgeHealthPath?: string;  // PC-leg payload read | ceilings/health/availability readers (degrade, never fail) |
-                           //   the health flush target — default dirname(statePath)/judge-health.json
+judgeHealthPath?: string;  // PC-leg payload read | strict ceilings admission; health/availability degrade |
+                           //   the health flush target — default dirname(statePath)/judge-health.json
@@
-1. Edit the `LLM_ACCOUNTS` GitHub secret: JSON array of `{id, baseUrl, apiKey, model}` — `id` is the account's stable label and the committed ceilings-file key (non-empty, unique after trimming, never the reserved literal `probedAt`); the dispatch dial starts each call at the next account, so pool order is a starting seat, not a trial order
-2. No code change: `parseLlmAccounts` validates shape fail-visibly (`LLM_ACCOUNTS[i].<field>` in the error, including the id rules); rotation picks the pool up automatically; a new account without a committed reading is capped at ceiling 1 until the next probe
-3. Optionally re-measure: dispatch the probe — it writes `state/judge-ceilings.json` and the probe job commits it (see `.rpiv/guidance/scripts/architecture.md`, "Running the Judge Probe and Applying the Reading")
+1. Edit the `LLM_ACCOUNTS` GitHub secret: JSON array of `{id, baseUrl, apiKey, model}` — `id` is the account's stable label and the committed ceilings-file key (non-empty, unique after trimming, never `probedAt`, `version`, or `accounts`); the dispatch dial starts each call at the next account, so pool order is a starting seat, not a trial order
+2. No code change: `parseLlmAccounts` validates shape fail-visibly (`LLM_ACCOUNTS[i].<field>` in the error, including the id rules); rotation picks the pool up automatically
+3. Run the standalone probe before the watcher. The strict watcher rejects a pool with no committed record for an account (see `.rpiv/guidance/scripts/architecture.md`, "Running the Judge Probe and Applying the Reading")
```

### .rpiv/guidance/scripts/architecture.md:4-8,25-32,97-139,185-196 — MODIFY

```diff
@@
-- **commit-state-rebase.sh**: THREE invokers, one call each — watch.yml's Commit state step, the probe job's Commit ceilings step, and watch.yml's Commit health step (`bash scripts/commit-state-rebase.sh`, the bare last line; bot identity + the no-op guard stay in YAML). The single retry lives inside the script
-- **probe-judge.ts**: the dispatch-only `probe` GATE job in watch.yml, or locally `npx tsx scripts/probe-judge.ts` (needs `LLM_ACCOUNTS`; loads `watcher.config.json` at startup, so run from the repo root)
+- **commit-state-rebase.sh**: THREE invokers, one call each — watch.yml's Commit state step, probe.yml's Commit complete probe state step, and watch.yml's Commit health step (`bash scripts/commit-state-rebase.sh`, the bare last line; bot identity + the no-op guard stay in YAML). The single retry lives inside the script
+- **probe-judge.ts**: the standalone `probe` workflow in probe.yml, or locally `npx tsx scripts/probe-judge.ts` (needs `LLM_ACCOUNTS`; loads `watcher.config.json` at startup, so run from the repo root). `--check-only` is the read-only eligibility gate.
@@
-probe-judge.ts               # .ts, top-level await; imports loadWatcherConfig (keywords + reasoningEffort for the
-                             #   real payload), buildBulkMessages + resolveJudgeConfig (+ Post type) from src;
-                             #   Promise.allSettled walks ALL ACCOUNTS CONCURRENTLY (ramp levels sequential
-                             #   within an account; ramp lines carry the account label); writes
-                             #   state/judge-ceilings.json (writeCeilingsAtomic + JUDGE_CEILINGS_PATH) with a
-                             #   probedAt stamp — live-only, BEFORE the dead gate, bytes always change; exports
-                             #   main + ProbeJudgeDeps (the entry RETURNS its exit code — probeAccount and the
-                             #   ceilings writer inject; tests/probe-judge.test.ts pins the order offline);
-                             #   per-account identity (2026-12-16): entries key by the account id; an exact
-                             #   duplicate (baseUrl, apiKey, model) tuple writes its readings, then fails the gate
-                             #   naming both seats — never the tuple values; INSIDE typecheck + lint + lint-staged + format
+probe-judge.ts               # .ts, top-level await; imports loadWatcherConfig, buildBulkMessages,
+                             #   resolveJudgeConfig, and the shared judge-ceilings policy. Selects forced,
+                             #   missing, changed, disabled, or stale accounts in canonical order. Probes
+                             #   selected accounts concurrently and writes one complete versioned envelope.
+                             #   Timeout reuses the whole prior record. Hard failure disables the account.
+                             #   Healthy results persist before a nonzero health result. --check-only returns
+                             #   0 for no work, 2 for work, and 1 for an error without probing or writing.
+                             #   exports main + ProbeJudgeDeps; tests/probe-judge.test.ts pins the order offline.
+                             #   INSIDE typecheck + lint + lint-staged + format
@@
-## Probe: refused ≠ failed; the ramp reads the ceiling
-```typescript
-type ProbeOutcome = { kind: "ok" } | { kind: "refused"; status: number } | { kind: "failed"; message: string };
-// refused (HTTP 429 etc.) is a concurrency SIGNAL; failed (network error, 2xx without JSON) is a BROKEN endpoint.
-// ALL ACCOUNTS run concurrently — wall time is the slowest account, not the sum; ramp LEVELS stay sequential
-// within one account (each level's verdict gates the next), and `timed()` converts throws to {kind:"failed"},
-// so a level's parallel bulk calls ride Promise.all.
-const settled = await Promise.allSettled(accounts.map((a, i) => probeAccount(i, a)));  // pool-order collector:
-for (const [i, account] of accounts.entries()) {                                       //   settled[index] matches
-  /* per account: a `probe: === ${label} ===` header, the ramp lines `${label} ramp L${level}`, then
-     probe: account N [id] (<baseUrl>, model <model>) — minimal=ok bulk=ok bulkAgain=ok ceiling=8     (probe-judge.ts) */
-  /* rampLevel: `level` parallel bulk calls — the exact production prompt (buildBulkMessages), REAL captured captions */
-  if (result.failed > 0) return 0;            // broken endpoint → ceiling 0 → probe exits 1
-  if (result.ok < level) return level / 2;    // ceiling = last fully-clean level — no floor, no Math.max
-}
-return RAMP_MAX;                             // only a fully clean 2→32 ramp reads 32
-// per account, INSIDE the settled-results loop above: collect one pair per seat —
-//   ceilingPairs.push([account.id, ceiling]);
-// after the loop, BEFORE the freshness stamp: build the whole record —
-//   const ceilings: Record<string, number> = Object.fromEntries(ceilingPairs);
-// the file key is the account id (the parser trims + de-duplicates ids; resolveCeilings trims both sides);
-// an exotic id like "__proto__" still lands as a real own key (a plain-object assignment would drop it)
-// Freshness clock: bytes change even when ceilings are identical, so the Commit ceilings no-op guard
-// cannot strand the gate on a stale window. The COMMIT only lands on a green gate (the step is skipped
-// on failure), so a red probe never starts a window.
-ceilings.probedAt = Math.floor(Date.now() / 1000);
-await writeCeilingsAtomic(ceilings, JUDGE_CEILINGS_PATH);   // live-only, whole file (no merge, no staleness)
-console.log(`probe: committed ${n} ceiling(s) + probedAt to ${JUDGE_CEILINGS_PATH}`);
-if (dead.length > 0) {                        // a red gate skips the Commit ceilings step
-  console.error("probe: DEAD account(s) — failing the gating probe:");   // + one indented cause per account
-  process.exit(1);
-}
-console.log("probe: all accounts verified — gating probe passed");
-```
+## Probe: per-account selection and complete-state publication
+```typescript
+type ProbeSelectionReason = "forced" | "missing" | "changed" | "disabled" | "stale";
+// Selection precedence is forced, missing, changed, disabled, then stale. Exactly 86,400 seconds is
+// fresh. A future timestamp is stale. Canonical account indexes never change.
+const selections = selectProbeAccounts(accounts, records, nowSeconds, force);
+// Selected accounts run concurrently. Ramp levels stay sequential within one account. A warm ramp starts
+// at the last successful ceiling and tests one adjacent boundary. A cold ramp keeps 2→4→8→16→32.
+const settled = await Promise.allSettled(selections.map((selection) => probeAccount(selection, config)));
+// Timeout reuses the whole prior record without refreshing timestamp or fingerprint. Hard failure disables
+// the account and keeps a prior measurement only when the fingerprint still matches. Healthy peers persist.
+const next: JudgeCeilingsFile = { version: JUDGE_CEILINGS_VERSION, accounts: Object.fromEntries(pairs) };
+await flushCeilingsIfChanged(next, JUDGE_CEILINGS_PATH);
+// The writer completes before main returns a nonzero account-health result. The workflow commits the
+// complete file after success or failure, then proves the intended blob at local and remote HEAD.
+```
@@
-probe-judge.ts              exit 1 on any failed leg, auth-dead 401/403, or ceiling < 1 — the probe job is a gate, so this reddens the dispatch run; the ceilings write (+ the probedAt stamp) happens BEFORE the gate, so even a red run recorded its readings
+probe-judge.ts              exit 1 on any failed leg, auth-dead 401/403, or invalid ceiling — the complete state write happens BEFORE the gate; --check-only exits 0 for no work, 2 for work, and 1 for an error without probing or writing
@@
-## Running the Judge Probe and Applying the Reading
-1. Env: `LLM_ACCOUNTS` = JSON array of `{id, baseUrl, apiKey, model}` (every account is walked; each must pass)
-2. Run: Actions → watch → Run workflow (dispatch runs the probe job; check `force` to re-probe inside the 8-hour window), or locally `npx tsx scripts/probe-judge.ts` from the repo root (it loads `watcher.config.json` at startup)
-3. It measures per account: a minimal call, a 10-post bulk call twice (variance; production `buildBulkMessages` + real keywords + reasoningEffort), then the doubling ramp 2→32 (~6–62 calls, stopping at the first refused level) — all accounts are probed concurrently, so wall time is the slowest account, and every ramp line carries the account label
-4. Read each account's output: a `probe: === account N [id] (<baseUrl>, model <model>) ===` header, the ramp lines, then the summary `probe: account N [id] (<baseUrl>, model <model>) — minimal=ok bulk=ok bulkAgain=ok ceiling=N` — no floor; a failed, auth-dead (401/403), or broken-ramp (ceiling 0) account exits 1 under `probe: DEAD account(s) — failing the gating probe:`; 429-refused legs are busy, not dead; exit 0 ends with `probe: all accounts verified — gating probe passed`
-5. Apply: nothing to paste — the probe writes `state/judge-ceilings.json` (whole file + `probedAt`, before the gate; it logs `probe: committed N ceiling(s) + probedAt to …`) and the Commit ceilings step pushes it; a missing entry floors that account at ceiling 1 with one warning naming its id, 1-based index, baseUrl, and model
-6. Semantics downstream: `resolveCeilings` trims both sides when matching keys; a red-gate probe skips the commit, so the file keeps the last green reading; the file never fails a run
+## Running the Judge Probe and Applying the Reading
+1. Env: `LLM_ACCOUNTS` = JSON array of `{id, baseUrl, apiKey, model}`. The probe selects only accounts that need work.
+2. Run: **Actions → probe → Run workflow**. The schedule runs daily at 07:00 Jakarta. Check `force` to probe every account. Local eligibility: `npx tsx scripts/probe-judge.ts --check-only`. Local probe: `npx tsx scripts/probe-judge.ts`.
+3. The workflow checks eligibility before it creates the lock. A fresh result makes zero LLM calls and zero writes. If work remains, the workflow acquires the CAS lock and checks eligibility again against the latest state.
+4. The probe measures each selected account with a minimal call, two production-shape bulk calls, and a warm or cold ramp. A timeout reuses the complete prior record. A hard failure disables the account. Healthy results persist before exit 1.
+5. The workflow commits `state/judge-ceilings.json` after success or failure. It captures the intended blob with `git hash-object`, calls `scripts/commit-state-rebase.sh` once, and compares the intended blob with local and remote HEAD.
+6. The watcher uses strict admission. Missing, legacy, malformed, partial, or unsupported state fails before Gate 1. Deploy the probe first and verify the remote versioned blob. Roll back the watcher before the probe.
@@
-- The probe walks EVERY `LLM_ACCOUNTS` entry (the doubling ramp fires ~62 calls worst case each) — a rotten key in the pool fails the gating probe job loudly
+- The probe walks only selected `LLM_ACCOUNTS` entries. A forced or cold run can fire ~62 calls per account.
@@
-- Weak success check: a 2xx body counts as ok if it merely `includes("{")` — no verdict parsing
+- Response gate: a 2xx body must parse as JSON and carry chat-completions choices (JSON-plus-`choices`).
```

### .rpiv/guidance/.github/workflows/architecture.md:4,10-13,23-28,79,108-124,155-192 — MODIFY

```diff
@@
-Three workflows: `ci.yml` verifies changes (typecheck, lint, test — read-only, no secrets); `watch.yml` runs the pipeline every 10 minutes with secrets, then commits `state/seen-posts.json` (+ the health file + the glints leg file) back as `github-actions[bot]`. A dispatch-only `probe` job inside watch.yml measures the LLM endpoint and commits `state/judge-ceilings.json`. `probe-glints.yml` is the dispatch-only Glints transport spike, now the AUTHENTICATED gate (Slice 3): no cron, no state write — it REQUIRES the `GLINTS_SESSION_STATE` secret (a preflight step exits 1 when it is unset; local `npm run probe-glints` keeps the anonymous path, D8), runs the authenticated 'all' walk the hosted leg will use, and uploads `captures/` as an artifact.
+Four workflows: `ci.yml` verifies changes (typecheck, lint, test — read-only, no secrets); `watch.yml` runs the pipeline every 10 minutes with secrets, then commits `state/seen-posts.json` (+ the health file + the glints leg file) back as `github-actions[bot]`; `probe.yml` runs the standalone daily LLM account probe at 07:00 Jakarta, accepts manual `force`, owns the CAS lock, commits complete ceilings state after success or failure, and verifies the intended blob; `probe-glints.yml` is the dispatch-only Glints transport spike, now the AUTHENTICATED gate (Slice 3): no cron, no state write — it REQUIRES the `GLINTS_SESSION_STATE` secret (a preflight step exits 1 when it is unset; local `npm run probe-glints` keeps the anonymous path, D8), runs the authenticated 'all' walk the hosted leg will use, and uploads `captures/` as an artifact.
@@
-- `state/judge-ceilings.json` keys ↔ the pool's account `id`s (`parseLlmAccounts` trims and de-duplicates ids; `resolveCeilings` trims both sides; twins on one baseUrl no longer share a reading)
-- `state/judge-ceilings.json`'s `probedAt` ↔ BOTH its writer and its reader-gate: scripts/probe-judge.ts stamps it on every successful probe, the Freshness gate reads `jq -r '.probedAt // 0'`, and `src/judge-ceilings.ts` skips the key when resolving — renaming either side silently kills the clock
-- `inputs.force` ↔ the typed `workflow_dispatch` input name — the gate reads the literal string
-- `fetch-depth: 0` sits in BOTH commit-back jobs (Commit state, Commit ceilings) — a shallow clone cannot find the merge base and add/add-conflicts the whole tree
+- `state/judge-ceilings.json` keys ↔ the pool's account `id`s (`parseLlmAccounts` trims and de-duplicates ids; the strict watcher requires one record per canonical account; twins on one baseUrl no longer share a reading)
+- `state/judge-ceilings.json`'s per-account `probedAt` ↔ the probe selector: exactly 86,400 seconds is fresh, older or future timestamps are stale, and a timeout reuses the record without refreshing it
+- `inputs.force` ↔ the typed `workflow_dispatch` input name in probe.yml — the eligibility and probe steps read the literal through an env var
+- `fetch-depth: 0` sits in BOTH commit-back workflows (watch.yml and probe.yml) — a shallow clone cannot find the merge base and add/add-conflicts the whole tree
@@
-watch.yml   # cron */10 + dispatch (typed input: force — re-probe ignoring the freshness window)
+watch.yml   # cron */10 + dispatch (no probe input, no probe job, no probe dependency)
             # | permissions: contents: write | concurrency: watch (cancel)
-            # job probe: dispatch-only GATE, timeout 10, behind the Freshness gate (8h)
-            #   → Commit ceilings (state/judge-ceilings.json via scripts/commit-state-rebase.sh; checkout fetch-depth: 0)
-            # job watch: needs probe (serialization) — schedule ticks skip the probe and
-            #   watch's if keeps them alive on the committed ceilings; timeout 8 (< the 10-min cron)
+            # job watch: independent of probe.yml; timeout 8 (< the 10-min cron)
             #   → npm ci (checkout fetch-depth: 0)
@@
             #   → Run watcher (step-scoped secrets) → Commit health (failure path) → Commit state
+probe.yml   # cron 0 0 * * * (07:00 Jakarta) + dispatch (typed force input)
+            # | permissions: contents: write | no workflow concurrency; CAS lock is the overlap gate
+            # job probe: timeout 15 → checkout fetch-depth 0 → setup-node 22 → npm ci
+            #   → read-only eligibility → CAS lock → fetch/reset → eligibility under lock
+            #   → probe (continue-on-error) → commit complete state (always after probe)
+            #   → verify intended local/remote blob → release lock (always) → re-fail on probe failure
@@
-## Commit-back: three invokers (Commit state, Commit ceilings, Commit health); bot identity, no-op guard, deltas, state-set rebase skips, lease push
+## Commit-back: three invokers (Commit state, Commit complete probe state, Commit health); bot identity, no-op guard, deltas, state-set rebase skips, lease push
@@
-A red gate skips this step (fail-fast): the ceilings file lands only from a green probe run.
+The standalone probe uses the same head shape in probe.yml. Its step runs after success or failure because the probe step has `continue-on-error: true`. A final step re-fails the job when the probe failed.
@@
-## The probe job: a freshness-gated walk of every account
-```yaml
-probe:
-  if: github.event_name == 'workflow_dispatch'   # never on the cron tick
-  # Walks EVERY LLM_ACCOUNTS account (doubling ramp 2→32; accounts probed CONCURRENTLY — wall time is the
-  # slowest account — while ramp levels stay sequential within one account, and ramp lines carry the
-  # account label): an auth-dead key or a failed leg fails this job, so a rotten key reddens the dispatch
-  # run instead of passing unseen. 429-refused legs are busy, not dead — throttling is data; the watch
-  # job is the real gate for it. The measured ceilings + a probedAt stamp commit to
-  # state/judge-ceilings.json (live-only, BEFORE the dead gate) and Commit ceilings pushes them — the
-  # watch job's spread and THIS freshness gate consume that file.
-  timeout-minutes: 10
-  steps:
-    - uses: actions/checkout@v4
-      with:
-        fetch-depth: 0   # Commit ceilings rebases — the checkout branch's own remote head (the same rule as Commit state)
-    - name: Freshness gate (8h)          # the probe runs at most once per 8h from its last success
-      id: freshness
-      run: |
-        LAST=$(jq -r '.probedAt // 0' state/judge-ceilings.json 2>/dev/null || echo 0)
-        if [ "${{ inputs.force }}" = "true" ]; then LAST=0; fi
-        NOW=$(date +%s)
-        if [ "$LAST" != "0" ] && [ $((NOW - LAST)) -lt 28800 ]; then
-          echo "fresh=true" >> "$GITHUB_OUTPUT"
-        else
-          echo "fresh=false" >> "$GITHUB_OUTPUT"
-        fi
-    # setup-node, npm ci, Probe judge latency, Commit ceilings — ALL FOUR carry
-    #   if: steps.freshness.outputs.fresh != 'true'
-    # Inside a fresh window the job stays GREEN on checkout + gate alone, so needs.probe.result ==
-    # 'success' holds and the dispatch proceeds on committed ceilings (the schedule-tick path applied
-    # to dispatches). The probe stamps probedAt (epoch seconds) on every successful write, so bytes
-    # change even when ceilings match and the Commit no-op guard cannot strand the clock; a red probe
-    # commits nothing, the window never starts, and the next dispatch re-probes. inputs.force zeroes
-    # LAST to force a re-probe.
-    - name: Commit ceilings   # the F021 head shape shown in Commit-back above (bot identity, the
-      run: |                  # [-f]-guarded add of ONLY state/judge-ceilings.json, the no-op guard,
-        ...                   # "judge: probe-measured ceilings") + ONE call to commit-state-rebase.sh
-```
+## The probe workflow: selection, lock, publication, and proof
+```yaml
+on:
+  schedule:
+    - cron: "0 0 * * *"   # 07:00 Asia/Jakarta
+  workflow_dispatch:
+    inputs:
+      force:
+        type: boolean
+        default: false
+
+# 1. Read-only eligibility before the lock. Exit 0 means no work. Exit 2 means work.
+# 2. Acquire refs/loker-watcher/probe-lock with an empty-value lease:
+#      git push --force-with-lease="$LOCK_REF:" origin "$lock_commit:$LOCK_REF"
+# 3. Fetch/reset to the latest branch head and repeat eligibility under the lock.
+# 4. Run the probe with continue-on-error so complete state can publish after exit 1.
+# 5. Capture the intended blob, commit only ceilings, and call commit-state-rebase.sh once.
+# 6. Compare the intended blob with local HEAD and fetched remote HEAD.
+# 7. Release the exact lock commit with always() and an explicit lease.
+# 8. Re-fail the job when the probe step failed.
+```
@@
   workflow_dispatch:
     inputs:
-      force:                   # re-probe now, ignoring the 8-hour freshness window
-        type: boolean
-        default: false
+      # No probe input. The probe workflow owns force.
@@
-4. Shared state or a rate-limited API ⇒ a `concurrency` group with a unique hardcoded name, `cancel-in-progress: false`
+4. Shared state or a rate-limited API with strict-skip semantics ⇒ use a CAS lock without queueing concurrency. Use concurrency only when queueing is the intended behavior.
@@
-5b. Job reads committed measured data (a producer-stamped `probedAt`-style clock)? Add a boolean `workflow_dispatch` input (`force`), a first-step freshness gate (jq read + `GITHUB_OUTPUT`), and `if: steps.<id>.outputs.fresh != 'true'` on every producer-side step — a skipped window must leave the job GREEN for its dependents
+5b. Job reads committed measured data? Add a boolean `workflow_dispatch` input (`force`), a first-step `--check-only` eligibility gate, a CAS lock, and a second eligibility check under the lock. A skipped window must leave the job GREEN.
```

### .rpiv/guidance/tests/architecture.md:66,81,99-100 — MODIFY

```diff
@@
-judge-ceilings.ts  → judge-ceilings.test.ts  # committed ceilings: resolver matrix, never-throw reader
-#                                              #   degrade lattice, atomic writer round-trip
+judge-ceilings.ts  → judge-ceilings.test.ts  # versioned envelope, exact legacy recognition, strict watcher
+#                                              #   admission, fingerprints, selection, atomic no-op writer
@@
 scripts/probe-judge.ts → probe-judge.test.ts  # the entry-seam suite: main(deps) RETURNS its exit code (ProbeJudgeDeps
-#                                              #   injects probeAccount + the ceilings writer), so the write-before-gate
-#                                              #   order and the entry-guard import pin run offline; the ramp decision
-#                                              #   engine stays in src/judge-ramp.ts (suite above)
+#                                              #   injects probeAccount + the ceilings writer), so selection, timeout
+#                                              #   reuse, complete-state saves, and write-before-gate run offline; the ramp
+#                                              #   decision engine stays in src/judge-ramp.ts (suite above)
+probe.yml / watch.yml → probe-workflow.test.ts # static topology, CAS lock, failure-aware commit, intended-blob
+#                                              #   proof, lock release, and removal of the embedded probe
```

## Slices

### Slice 1: Ceilings state contract

**Files**: `src/judge-ceilings.ts`, `src/config.ts`, `src/judge.ts`, `src/judge-account.ts`, `tests/judge-ceilings.test.ts`, `tests/judge.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Targeted tests pass: `npx tsx --test tests/judge-ceilings.test.ts tests/judge.test.ts`
- [ ] Scoped lint passes: `npx biome check src/judge-ceilings.ts src/config.ts src/judge.ts src/judge-account.ts tests/judge-ceilings.test.ts tests/judge.test.ts`
- [ ] Unknown fields are ignored. Malformed known fields are rejected.
- [ ] Legacy recognition is exact. Damaged versioned state never falls back to legacy.
- [ ] Watcher admission rejects missing, legacy, malformed, incomplete, and inherited-key state.
- [ ] Fingerprints change after key, model, or normalized endpoint changes. Raw secrets never appear in serialized state.
- [ ] Selection precedence and the exact 24-hour boundary are pinned.
- [ ] Hostile `__proto__` ids round-trip as own keys.
- [ ] Atomic no-op flushing leaves the file byte-identical.

#### Manual Verification:
- [ ] Review the versioned JSON shape against D1, D2, and D4.
- [ ] Confirm account ids sort deterministically and record fields keep a fixed order.

### Slice 2: Ramp timeout and warm bracketing

**Files**: `src/judge-ramp.ts`, `tests/judge-ramp.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Targeted tests pass: `npx tsx --test tests/judge-ramp.test.ts`
- [ ] Scoped lint passes: `npx biome check src/judge-ramp.ts tests/judge-ramp.test.ts`
- [ ] Every probe call requests a 60,000 ms timeout signal.
- [ ] Timeout is a distinct outcome from failed and refused.
- [ ] The four-argument numeric wrapper preserves the current `scripts/probe-judge.ts` caller contract.
- [ ] Cold detailed probes keep the 2->4->8->16->32 ramp and cap.
- [ ] Warm probes test the prior ceiling first, then one adjacent boundary.
- [ ] A warm probe at `RAMP_MAX` fires no level above the cap.
- [ ] Every ramp level drains all peers before classification.
- [ ] Hard failure and HTTP 401/403 override timeout. Timeout overrides ordinary refusal.
- [ ] Timeout returns no new ceiling and fires no adjacent level.
- [ ] No test waits for a real 60-second timeout.

#### Manual Verification:
- [ ] Review the warm sequence for prior ceiling 4: L4, then L8 if clean, or L2 if L4 refuses.
- [ ] Confirm ramp logs attribute each level and never expose API keys.

### Slice 3: Probe selection and complete-state saves

**Files**: `scripts/probe-judge.ts`, `tests/probe-judge.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Targeted tests pass: `npx tsx --test tests/probe-judge.test.ts`
- [ ] Scoped lint passes: `npx biome check scripts/probe-judge.ts tests/probe-judge.test.ts`
- [ ] Fresh, unchanged, enabled records cause zero probe calls and zero writer calls.
- [ ] Missing state selects every account. Legacy state selects every current account exactly once for migration and warm-starts from each legacy ceiling.
- [ ] Legacy timeout reuse keeps the legacy ceiling and timestamp with a sentinel fingerprint until a successful probe writes the current fingerprint.
- [ ] Legacy keys use the same trimming rule as the Slice 1 resolver. A zero legacy timestamp falls back to migration time so the versioned envelope stays valid.
- [ ] Mixed selection preserves canonical indexes and uses forced, missing, changed, disabled, then stale precedence.
- [ ] Timeout with a prior record reuses the whole record without changing timestamp, fingerprint, or enabled state.
- [ ] Timeout with a disabled prior record still returns nonzero. Timeout without prior success writes a disabled, unmeasured record.
- [ ] Hard failure and probe crash disable the failed account while healthy peer results persist.
- [ ] Hard failure keeps a prior measurement only when the account fingerprint still matches.
- [ ] Duplicate tuples in write-required runs fail after the complete write and do not disable healthy accounts. All-fresh duplicate pools fail without a write.
- [ ] Warm probes pass the prior ceiling to the ramp. Missing or zero ceilings stay cold.
- [ ] Complete state contains one record per canonical account and omits removed accounts.
- [ ] Successful records use the per-account measurement completion time as `probedAt`.
- [ ] Hostile `__proto__` ids remain own keys. Raw keys, endpoints, models, and bearer values never enter state or Slice 3 logs.
- [ ] The writer is awaited before a nonzero account-health result.
- [ ] Eligibility-only mode returns 0 for no work and 2 for work, with zero probe calls and zero writes.
- [ ] `--force` and `--check-only` map to the production CLI contract. Unknown flags fail before probing.
- [ ] Log counts keep `probed + skipped = account count` and report reused, disabled, and failed counts.

#### Manual Verification:
- [ ] Review mixed selection order and canonical index preservation.
- [ ] Confirm timeout reuse does not refresh timestamp or fingerprint.
- [ ] Confirm a disabled prior record remains a failure after timeout reuse.
- [ ] Confirm hard failure keeps a prior ceiling only when the account fingerprint still matches.
- [ ] Confirm logs name account labels without API keys, endpoints, or models.

### Slice 4: Watcher admission and disabled masking

**Files**: `src/index.ts`, `tests/index-health.test.ts`, `tests/index.test.ts`, `tests/index-notify.test.ts`, `tests/index-glints.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Targeted tests pass: `npx tsx --test tests/index-health.test.ts tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts`
- [ ] Scoped lint passes: `npx biome check src/index.ts tests/index-health.test.ts tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts`
- [ ] Strict admission is read once after account resolution and before health, parked return, and Gate 1.
- [ ] Missing, legacy, malformed, partial, or unsupported admission state fails before health and Gate 1.
- [ ] An all-disabled pool throws the tagged exhaustion error after health read and before parked return or Gate 1.
- [ ] The all-disabled bootstrap path sends the canonical exhaustion alarm and opens the health episode.
- [ ] Disabled accounts are absent from the availability input and receive zero availability calls.
- [ ] Availability failures remap from input-local numbers to canonical account numbers.
- [ ] The blocked mask contains disabled indexes and remapped availability failures.
- [ ] The judge receives the admission ceilings map without a second state read.
- [ ] All-disabled runs make no availability calls and write no seen state.
- [ ] Existing watcher suites keep their behavior through the default admission double.

#### Manual Verification:
- [ ] Review the order: account resolution, admission read, health read, all-disabled throw, parked return, then Gate 1.
- [ ] Confirm a disabled middle account shifts local availability account 2 to canonical account 3.
- [ ] Confirm the all-disabled alarm reads `3 of 3 accounts failed` and lists every disabled account.

### Slice 5: Workflow, lock, publication, and docs

**Files**: `.github/workflows/probe.yml`, `.github/workflows/watch.yml`, `tests/probe-workflow.test.ts`, `README.md`, `.rpiv/guidance/architecture.md`, `.rpiv/guidance/src/architecture.md`, `.rpiv/guidance/scripts/architecture.md`, `.rpiv/guidance/.github/workflows/architecture.md`, `.rpiv/guidance/tests/architecture.md`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Tests pass: `npm test`
- [ ] Unused-export check passes: `npm run knip`
- [ ] Circular-dependency check passes: `npm run check-circular`
- [ ] Dependency check passes: `npm run check-deps`
- [ ] Targeted workflow tests pass: `npx tsx --test tests/probe-workflow.test.ts`
- [ ] `probe.yml` has the daily 00:00 UTC cron and the manual `force` input.
- [ ] `watch.yml` has no `force` input, no `probe` job, no `needs: [probe]`, and no 8-hour freshness gate.
- [ ] Read-only eligibility runs before the lock. A fresh result creates no lock ref.
- [ ] Both eligibility steps map `LLM_ACCOUNTS` from the GitHub secret.
- [ ] The workflow has no queueing concurrency group. The CAS lock is the only overlap gate.
- [ ] The lock uses `git push --force-with-lease="$LOCK_REF:"` and skips when another lock exists.
- [ ] The workflow fetches the latest branch head and repeats eligibility under the lock.
- [ ] The probe step uses `continue-on-error: true` so complete state publishes after a nonzero result.
- [ ] The commit step runs after probe success or failure, adds only `state/judge-ceilings.json`, and calls `scripts/commit-state-rebase.sh` exactly once.
- [ ] The workflow captures the intended blob with `git hash-object` and verifies local and remote `HEAD:state/judge-ceilings.json`.
- [ ] The lock release uses `always()` and leases the exact lock commit.
- [ ] A final step re-fails the job when the probe failed.
- [ ] README and all five guidance files document the standalone probe, strict watcher admission, rollout order, and blob proof.
- [ ] No new runtime dependency is added.

#### Manual Verification:
- [ ] Review the workflow order: eligibility, lock, recheck, probe, commit, verify, release, enforce.
- [ ] Run one live fresh-skip probe. Require zero LLM calls, zero state writes, and duration below 3 minutes.
- [ ] Run one live forced probe. Require every account to run and the intended blob at remote HEAD. Require duration below 4 minutes, or record the overrun.
- [ ] Inject one account failure. Require healthy results to persist, the failed account to be disabled, and the complete blob to reach remote HEAD before exit 1.
- [ ] Start a second probe during a live probe. Require strict skip and no state mutation.
- [ ] Deploy the probe first. Verify the remote versioned blob. Deploy the strict watcher reader last.

## Desired End State

```text
Actions -> probe -> Run workflow
force: true

probe: selected 7 account(s): forced=7 missing=0 changed=0 disabled=0 stale=0
probe: skipped 0 account(s)
probe: wrote 7 account record(s)
probe: all accounts verified
```

```text
Actions -> probe -> Run workflow
force: false

probe: selected 0 account(s)
probe: skipped 7 account(s): fresh=7
probe: no state write
probe: all accounts fresh
```

```text
watch: FAILED — judge: all 3 LLM_ACCOUNTS account(s) exhausted
email: sent exhaustion alarm for 3 account(s)
```

## File Map

- `.github/workflows/probe.yml  # NEW — daily probe, force input, CAS lock, failure-aware commit, blob proof`
- `.github/workflows/watch.yml  # MODIFY — remove embedded probe and watcher dependency`
- `README.md  # MODIFY — operator run order and probe workflow`
- `.rpiv/guidance/architecture.md  # MODIFY — root state and command reference`
- `.rpiv/guidance/src/architecture.md  # MODIFY — strict admission and disabled masking`
- `.rpiv/guidance/scripts/architecture.md  # MODIFY — probe selection and publication contract`
- `.rpiv/guidance/.github/workflows/architecture.md  # MODIFY — standalone probe topology`
- `.rpiv/guidance/tests/architecture.md  # MODIFY — new coverage map`
- `scripts/probe-judge.ts  # MODIFY — selection, timeout reuse, complete-state assembly`
- `src/config.ts  # MODIFY — ceilings path doctrine`
- `src/index.ts  # MODIFY — admission order, canonical masking, availability remap`
- `src/judge-account.ts  # MODIFY — account-id doctrine`
- `src/judge-ceilings.ts  # MODIFY — versioned schema, parser, policies, writer`
- `src/judge-ramp.ts  # MODIFY — timeout outcome and warm bracketing`
- `src/judge.ts  # MODIFY — reserve migration-ambiguous ids until Slice 3`
- `tests/index-glints.test.ts  # MODIFY — strict admission double`
- `tests/index-health.test.ts  # MODIFY — all-disabled and strict admission coverage`
- `tests/index-notify.test.ts  # MODIFY — strict admission double`
- `tests/index.test.ts  # MODIFY — strict admission double`
- `tests/judge-ceilings.test.ts  # MODIFY — envelope, migration, selection, admission`
- `tests/judge-ramp.test.ts  # MODIFY — timeout and warm bracketing`
- `tests/judge.test.ts  # MODIFY — reserved-id parser coverage`
- `tests/probe-judge.test.ts  # MODIFY — selection and complete-state saves`
- `tests/probe-workflow.test.ts  # NEW — static workflow and publication pins`

## Ordering Constraints

- Slice 1 owns the state schema and public types. Later slices import these types.
- Slice 2 consumes the prior-ceiling contract from Slice 1.
- Slice 3 consumes state policy from Slice 1 and ramp results from Slice 2.
- Slice 4 consumes admission metadata from Slice 1.
- Slice 5 consumes the final probe CLI contract from Slice 3 and rollout order from Slice 4.
- Deploy the probe before the strict watcher reader. Verify the remote versioned blob first.
- Roll back the watcher before the probe. An old flat writer must not run under the strict reader.

## Verification Notes

- Run `npm run typecheck` after each code slice.
- Run `npm test -- tests/judge-ceilings.test.ts tests/judge.test.ts` for Slice 1.
- Prove exact legacy recognition and rejection of damaged versioned envelopes.
- Prove unknown fields are ignored and malformed known fields are rejected.
- Prove hostile ids such as `__proto__` remain own keys.
- Prove fingerprints change after key, model, or normalized endpoint changes.
- Prove no raw key, endpoint, model, or bearer header appears in state or logs.
- Prove exactly 24 hours remains fresh and future timestamps are stale.
- Prove fresh-skip performs zero LLM calls and zero state writes.
- Prove timeout reuse preserves the complete prior record.
- Prove hard/auth failure overrides timeout after all peers drain.
- Prove all-disabled failure occurs before parked return and Gate 1.
- Prove disabled accounts receive zero availability calls.
- Prove availability failures remap to canonical indexes.
- Prove the existing exhaustion alarm includes disabled accounts.
- Prove the standalone workflow has no watcher dependency.
- Prove commit-on-failure and intended-blob verification exist.
- Run one live fresh-skip probe. Require duration below 3 minutes.
- Run one live forced probe. Require duration below 4 minutes, or record the overrun.
- Start a second probe during a live probe. Require strict skip and no state mutation.

## Performance Considerations

- Fresh-skip performs one state read and no LLM calls.
- Fresh-skip performs no lock write. It runs read-only eligibility before lock creation.
- Warm bracketing tests the prior ceiling first, then one adjacent boundary.
- Account probes remain concurrent. Ramp levels remain sequential within one account.
- Each ramp level drains all peers before classification.
- The four-minute target is empirical. Cold network time can reach 480 seconds.

## Migration Notes

- The current file is flat. The probe recognizes it only when every non-`probedAt` value is a positive safe integer.
- The first optimized probe selects every account for migration. Legacy freshness does not skip migration.
- The watcher rejects legacy state. Deploy the probe first and verify the remote versioned blob.
- Rollback reverses the order. Revert the watcher before the probe.
- Removed accounts drop from the next complete state write.

## Pattern References

- `src/judge-health.ts:53-59` — versioned state envelope.
- `src/judge-health.ts:131-174` — exact-version reader structure.
- `src/state.ts:107-162` — strict version dispatch and nested validation.
- `src/state.ts:338-362` — atomic write primitive.
- `src/judge-health.ts:294-301,346-364` — canonical no-op comparison.
- `src/judge-rotation.ts:184-217` — canonical blocked-index admission.
- `src/judge-exhaustion.ts:29-69` — all-blocked terminal policy.
- `.github/workflows/probe-glints.yml:1-45` — standalone probe workflow.
- `tests/package-gates.test.ts:8-52` — static workflow assertions.
- `tests/commit-state-rebase.test.ts:335-365` — accepted ceilings-conflict skip.

## Developer Context

**Q: The probe file has the normal `version` and `accounts` fields, plus `"note": "test"`. Should the watcher stop on that extra `"note"` field?**  
A: Ignore it.

**Q: The watcher needs two things from the same probe file: each account's request limit and the disabled account list. Should it read the file once or twice?**  
A: Read once.

**Q: When every account is disabled, the watcher must fail and send the alarm. Should it read the health file before that failure, or let the alarm handler read it?**  
A: Read health first.

**Q: A disabled account stays in the file so the next probe can retry it. Its record still needs a request-limit number. What should that number be when the account has never passed?**  
A: 0 means never measured.

**Q: A fresh-skip run must make zero writes. The overlap lock uses a temporary Git ref. Should the probe check freshness before it creates that lock?**  
A: Follow best practice. Decision: check freshness first, then recheck under the lock.

**Q: At one test level, one request times out and another says the key is invalid. All requests finish. Should the probe disable the account or reuse its old result?**  
A: Follow best practice. Decision: disable the account.

**Q: Design summary confirmation.**  
A: Proceed.

**Q: Five-slice decomposition confirmation.**  
A: Approve.

**Q: Slice 1/5 approval.**  
A: Approve.

**Q: Slice 2/5 — `src/judge-ramp.ts:56-90` uses a 120-second generic failure, and `scripts/probe-judge.ts:167` expects a numeric cold-ramp result. Approve the 60-second timeout result, warm bracketing, and compatibility overload?**  
A: Approve.

**Q: Slice 4/5 — strict admission once before health and Gate 1; disabled accounts skip availability; failures remap to canonical indexes; all-disabled runs throw the existing exhaustion error. Approve?**  
A: Approve.

**Q: Slice 5/5 — standalone probe workflow, CAS lock, failure-aware commit, intended-blob proof, watcher decoupling, tests, and guidance. Approve?**  
A: Approve.
## Design History

- Slice 1: Ceilings state contract — approved as generated
- Slice 2: Ramp timeout and warm bracketing — approved as generated
- Slice 3: Probe selection and complete-state saves — approved as generated
- Slice 4: Watcher admission and disabled masking — approved as generated
- Slice 5: Workflow, lock, publication, and docs — approved as generated

## References

- `.rpiv/artifacts/solutions/2026-12-21_11-11-56_optimize-probe-workflow.md`
- `.rpiv/artifacts/research/2026-12-21_10-32-28_optimize-probe-workflow.md`
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md`
- `.rpiv/artifacts/research/2026-11-07_07-26-22_provider-health-circuit.md`
- `.rpiv/artifacts/research/2026-11-08_12-45-40_account-availability-check.md`
- [Git update-ref](https://git-scm.com/docs/git-update-ref)
- [Git push --force-with-lease](https://git-scm.com/docs/git-push)
- [Git ref format](https://git-scm.com/docs/git-check-ref-format)
- [GitHub workflow concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
- [GitHub workflow cancellation](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-cancellation)
- [GitHub Git references API](https://docs.github.com/en/rest/git/refs)
