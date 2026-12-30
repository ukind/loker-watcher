/**
 * Shared pure helpers for the judge suites (D3, F015; REVISED D7 2026-11-19):
 * the pure fixtures every judge suite would otherwise duplicate, the
 * canonical freshState (N079 — the rotation suite's copy moved here, the
 * judge.test.ts mirror deleted), and the ONE shared typed fetch-double
 * factory + sleep recorder (N078 — the former per-suite doctrine was
 * overridden by the full-ledger pass; 64 as-unknown-as casts consolidated;
 * this factory holds the repo's single fetch double-cast). Type-only
 * imports (D5): erased at runtime, and the tests/*.test.ts glob never
 * executes this file.
 */
import type { LlmAccount } from "../src/judge-account.js";
import type { RotationState } from "../src/judge-rotation.js";
import type { Post } from "../src/types.js";

// The keyword list is a required judge parameter (D3): every case below passes
// an explicit list, mirroring how index.ts feeds config.keywords to the judge.
export const KEYWORDS = ["frontend", "fullstack", "react", "next.js"];

/** A healthy one-account pool for tests that never touch rotation. */
export const singleAccount: LlmAccount[] = [
  { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
];

/** Five-account pool with distinct hosts — the spread acceptance test's
 *  "first N calls hit N distinct accounts" needs five rungs. */
export const fiveAccounts: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
  { id: "acct-three", baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
  { id: "acct-four", baseUrl: "https://account-four.api/v1", apiKey: "key-4", model: "model-4" },
  { id: "acct-five", baseUrl: "https://account-five.api/v1", apiKey: "key-5", model: "model-5" },
];

/** Chat-completions success body carrying one message content string. */
export function ok(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** Post ids are 19-digit numeric strings — never Number-coerced. */
export const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

export function bulkPost(id: string): Post {
  return {
    platform: "threads",
    id,
    text: `Hiring a frontend developer — post ${id}`,
    author: "techco",
    permalink: `https://www.threads.com/@techco/post/${id}`,
    timestamp: "2026-10-24T00:00:00.000Z",
  };
}

/** Bulk verdict body covering exactly the given ids. */
export function bulkContent(ids: readonly string[]): string {
  return JSON.stringify(
    Object.fromEntries(ids.map((id) => [id, { relevant: true, locationOk: true }])),
  );
}

/**
 * Canonical freshState (N079): the richer three-param signature moved
 * byte-verbatim from tests/judge-rotation.test.ts:56-74 (its mirror in
 * tests/judge.test.ts:18-39 is deleted this phase). The
 * waitBudgetRemainingMs literal mirrors the module-private WAIT_BUDGET_MS.
 * ceilings default: an empty map reads as ceiling 1 per account (the
 * pick's ?? 1 floor) — the same degrade as an absent ceilings file.
 */
export function freshState(
  accounts: LlmAccount[],
  ceilings: ReadonlyMap<number, number> = new Map(),
  blocked: ReadonlyMap<number, string> = new Map(),
): RotationState {
  return {
    accounts,
    cooldownUntil: new Map(),
    ceilings,
    blocked,
    inFlight: new Map(),
    dispatchCounter: 0,
    ceilingWaiters: [],
    waitBudgetRemainingMs: 180_000,
    healthMarks: new Map(),
    probedThisTick: new Set(),
    outcomeLedger: new Map(),
  };
}

/**
 * One normalized fetch call the handler inspects (N078). Module-private:
 * handlers receive it structurally; naming it is the factory's job.
 */
interface FetchCall {
  url: string;
  headers: Record<string, string>;
  bodyText: string;
  /** Parsed request body; undefined when the body is not JSON. */
  json: unknown;
}

/**
 * The shared typed fetch double (N078): the repo's ONE fetch double-cast
 * lives here (guidance Idiom A — exactly one double-cast, at construction).
 * The handler receives the normalized call and returns a Response, a
 * still-pending Promise<Response> (the parked-gate doubles), or throws (the
 * transport-error doubles — the judge's catch sees the throw).
 */
export function fakeFetch(
  respond: (call: FetchCall) => Response | Promise<Response>,
): typeof fetch {
  const handler = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const headers: Record<string, string> = {};
    const raw = (init?.headers ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(raw)) headers[key] = String(value);
    const bodyText = typeof init?.body === "string" ? init.body : "";
    let json: unknown;
    try {
      json = JSON.parse(bodyText);
    } catch {
      json = undefined;
    }
    return await respond({ url: String(_url), headers, bodyText, json });
  };
  return handler as unknown as typeof fetch;
}

/**
 * The shared recording sleep (N077/N078): returns the no-op seam AND the
 * recorded durations, so a test asserts the transcript instead of a
 * wall-clock proxy.
 */
export function recordingSleep(): {
  sleeps: number[];
  sleep: (ms: number) => Promise<void>;
} {
  const sleeps: number[] = [];
  return {
    sleeps,
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
  };
}
