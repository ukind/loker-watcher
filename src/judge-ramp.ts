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
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? (error as { name?: unknown }).name
      : undefined;
  return name === "TimeoutError" || (signal?.aborted === true && name === "AbortError");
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
      (outcome) => outcome.kind === "refused" && (outcome.status === 401 || outcome.status === 403),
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
