/**
 * Provider-health and availability entry-wiring suites, moved verbatim
 * out of tests/index.test.ts in F014: the describe bodies are
 * byte-identical; only the header, imports, pruned preamble, and
 * temp-dir prefix differ. Covers the health flush lifecycle (hard-fail
 * streak, second-tick cap, probe-success clear; the degraded-accounts
 * line on the Gate 1 heartbeat; no flush on Gate 1, FR7) and the
 * availability pre-check (the default checker over deps.fetchFn, FR4;
 * some-pass refusals; the all-down skip alarm; two consecutive skips
 * preserving marks; the degraded-checker pass-through; the alarm
 * helper pool size, D8/D9). Every I/O boundary is an injection — env
 * literal, fetch double, transport double, temp state and health
 * files, pinned clock — so the runs execute with zero network, zero
 * browser, and zero writes inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { WatcherConfig } from "../src/config-file.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import {
  flushAndSendExhaustionAlarm,
  handleBootstrapFailure,
  runWatcher as runWatcherBase,
  type WatcherDeps,
  type WatcherRun,
} from "../src/index.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";
import { type HealthFile, loadAccountHealth } from "../src/judge-health.js";
import { isRotationExhausted, rotationExhausted } from "../src/judge-rotation.js";
import type { AppState } from "../src/state.js";
import type { AccountFailure, JudgeVerdict } from "../src/types.js";

// Pinned clock (UTC): 2026-10-26T09:14:00.000Z — every stage reads it
// through deps.now; the tests never touch the system clock.
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const CONFIG: WatcherConfig = {
  keywords: ["hiring"],
  candidateTerms: ["hiring", "loker"],
  negativeKeywords: [],
  surfaces: [{ type: "tag", value: "hiring" }],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
  reasoningEffort: "medium",
  scrollRounds: 8,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

const BASE_ENV: Record<string, string | undefined> = {
  THREADS_SESSION_STATE: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x" }] }),
  ).toString("base64"),
  LLM_ACCOUNTS: JSON.stringify([
    { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
  GMAIL_USER: "alerts@example.com",
  GMAIL_APP_PASSWORD: "app-password",
};

/** 19-digit post id, mirroring the judge tests' helper. */
const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

/** Minimal graphql capture body: one thread_item per post, 1h old. */
const graphqlBody = (entries: ReadonlyArray<{ id: string; text: string }>): string =>
  JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: `author-${entry.id.slice(-2)}` },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  });

/** Response double the walk's graphql filter accepts. */
const graphqlResponse = (body: string): ResponseLike => ({
  url: () => "https://www.threads.com/api/graphql",
  status: () => 200,
  text: async () => body,
});

/** Recent-tab locator that never becomes visible (both walks tolerate it). */
const missingTab = (): LocatorLike => {
  const tab: LocatorLike = {
    first: () => tab,
    waitFor: async () => {
      throw new Error("locator not found");
    },
    click: async () => undefined,
  };
  return tab;
};

/**
 * Context factory double for the authenticated walk: one page whose goto
 * fires the response listener with the given graphql capture.
 */
function singlePageContextFactory(capture: string): ContextFactory {
  return async () => {
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async () => {
            const response = graphqlResponse(capture);
            for (const listener of listeners) listener(response);
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/** Chat-completions 200 response carrying one message. */
const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

/**
 * Chat-completions double: bulk calls answer every listed id with the given
 * verdict; single-post fallbacks answer the plain verdict object.
 */
function judgeFetch(verdict: JudgeVerdict): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = verdict;
      return ok(JSON.stringify(answer));
    }
    return ok(JSON.stringify(verdict));
  }) as unknown as typeof fetch;
}

/** Transport double recording subject lines and plain-text bodies. */
function recordingTransport() {
  const subjects: string[] = [];
  const texts: string[] = [];
  const transport = {
    sendMail: async (options: { subject: string; text: string }) => {
      subjects.push(options.subject);
      texts.push(options.text);
      return { messageId: "msg-1" };
    },
  } as unknown as Transporter;
  return { transport, subjects, texts };
}

/**
 * Pass-all availability double (D10): every judge-stage test injects it.
 * The DEFAULT checker would probe the judge fetch doubles — a 429/500
 * answer would mis-mark accounts unavailable, and the all-down skip
 * branch would flip mid-run exhaustion tests into green skip runs.
 */
const availabilityPassAll = async (): Promise<AvailabilityResult> => ({
  failures: [],
  degraded: false,
});

const admissionPassAll = async (accounts: readonly LlmAccount[]): Promise<WatcherAdmission> => ({
  ceilings: new Map(accounts.map((_, index) => [index, 1] as const)),
  disabled: new Map<number, string>(),
});

const runWatcher = (deps: WatcherDeps = {}): Promise<WatcherRun> =>
  runWatcherBase({ judgeCeilings: admissionPassAll, ...deps });

/** Three-account pool for the some-pass, all-down, and degrade scenarios. */
const THREE_ACCOUNT_ENV: Record<string, string | undefined> = {
  ...BASE_ENV,
  LLM_ACCOUNTS: JSON.stringify([
    { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
    { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
    { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  ]),
};

const threeAccounts: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
];

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-health-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

/** Temp health-file path for the flush assertions (same lazy dir). */
async function tempHealthPath(name: string): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-health-"));
  return join(dir, name);
}

// Provider health (the entry wiring): the resolve above Gate 1, the marks
// arg into judgePosts, the success-path flush, and the Gate-1 no-flush pin.
describe("provider health (the entry wiring)", () => {
  it("acceptance: hard-fail builds a streak, the second tick caps, and a probe success clears and rejoins", async () => {
    const posts = [
      { id: id19(20), text: "Hiring: elixir developer, remote" },
      { id: id19(21), text: "Hiring: react native developer, jakarta" },
    ];
    const statePath = await tempStatePath("acceptance-state.json");
    const healthPath = await tempHealthPath("acceptance-health.json");
    const { transport, subjects, texts } = recordingTransport();
    let accountOneOk = false;
    const auths: string[] = [];
    const fetchFn = (async (url: unknown): Promise<Response> => {
      auths.push(new URL(String(url)).host);
      if (!accountOneOk) {
        return new Response("Service Unavailable", { status: 503 });
      }
      // The recovered endpoint answers the whole batch in one call.
      return ok(
        JSON.stringify({
          [id19(20)]: { relevant: true, locationOk: true },
          [id19(21)]: { relevant: true, locationOk: true },
        }),
      );
    }) as unknown as typeof fetch;
    const runOnce = async (): Promise<{
      judged: number;
      matches: number;
      skipped: number;
      saved: boolean;
    }> =>
      runWatcher({
        env: BASE_ENV,
        config: CONFIG,
        contextFactory: singlePageContextFactory(graphqlBody(posts)),
        fetchFn,
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
        sleepFn: () => Promise.resolve(), // inert: the 503 backoffs never wait
        judgeHealth: (accounts) => loadAccountHealth(accounts, healthPath),
        judgeHealthPath: healthPath,
      });

    // Tick 1: the 503 stamps a hard failure — the streak builds to 1 (not yet capped).
    assert.deepEqual(await runOnce(), { judged: 2, matches: 0, skipped: 2, saved: false });
    assert.equal(auths.length, 4); // the terminal attempt + the three same-account backoffs
    let stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.marks["https://mock.api/v1"], 1);

    // Tick 2: the second hard-failed tick — the streak reaches the cap threshold.
    assert.deepEqual(await runOnce(), { judged: 2, matches: 0, skipped: 2, saved: false });
    stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.marks["https://mock.api/v1"], 2);

    // Tick 3: capped at 1 request/tick — the probe. The endpoint recovered:
    // the success clears the mark in-run and the batch answers in that call.
    auths.length = 0;
    accountOneOk = true;
    assert.deepEqual(await runOnce(), { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(auths.length, 1); // exactly the probe dispatch — half-open
    // Three emails: two Gate-2 heartbeats, then the match digest — which
    // still renders the degraded line (the load-time marks were capped).
    assert.equal(subjects.length, 3);
    assert.equal(subjects[2], `2 new job posts — tag: "hiring"`);
    assert.ok(
      texts[2]?.includes(
        "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick",
      ),
    );
    // The flush cleared the mark (the success reset the streak).
    stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.deepEqual(stored.marks, {});
    assert.equal(stored.outageOpen, false);
  });

  it("renders the degraded-accounts line on the Gate 1 heartbeat — marks load above the gate", async () => {
    const posts = [{ id: id19(22), text: "Hiring: pragma developer, remote" }];
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(22)]: iso(NOW - HOUR) },
      judgedPairs: {},
    };
    const statePath = await tempStatePath("gate1-degraded.json", seed);
    const before = await readFile(statePath, "utf8");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
    });

    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(await readFile(statePath, "utf8"), before); // Gate 1: state untouched
    assert.equal(subjects.length, 1); // the Gate 1 heartbeat still fires
    assert.ok(
      texts[0]?.includes(
        "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick",
      ),
    );
  });

  it("never flushes health on Gate 1 — zero dispatches cannot clear marks (FR7)", async () => {
    const posts = [{ id: id19(23), text: "Hiring: elm developer, remote" }];
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(23)]: iso(NOW - HOUR) },
      judgedPairs: {},
    };
    const statePath = await tempStatePath("gate1-no-flush.json", seed);
    const healthPath = await tempHealthPath("gate1-no-flush-health.json");
    const { transport } = recordingTransport();

    await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
      judgeHealthPath: healthPath,
    });

    await assert.rejects(() => readFile(healthPath, "utf8"), /ENOENT/);
  });
});

describe("availability pre-check (the entry wiring)", () => {
  it("runs the default checker over deps.fetchFn — an all-pass pool behaves exactly as today (FR4)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [{ id: id19(30), text: "Hiring: ruby developer, remote" }];
    const statePath = await tempStatePath("availability-all-pass.json");
    const { transport, subjects } = recordingTransport();
    const bodies: string[] = [];
    const judgeDouble = judgeFetch({ relevant: true, locationOk: true }) as (
      url: unknown,
      options?: unknown,
    ) => Promise<Response>;
    const probingFetch = (async (url: unknown, options?: unknown): Promise<Response> => {
      bodies.push((options as { body: string }).body);
      return judgeDouble(url, options);
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: probingFetch,
      transport,
      statePath,
      now: () => NOW,
    });

    // FR4: same digest, same persistence — the only additions are the
    // availability log lines.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    // One tiny probe per account rode the same production fetch default,
    // then the judged batch.
    const probeBodies = bodies.filter((body) => body.includes("Reply with the single word"));
    assert.equal(probeBodies.length, 3);
    assert.equal(bodies.length - probeBodies.length, 1);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /availability: 3 of 3 account\(s\) available/.test(line)));
  });

  it("some-pass: refused accounts sit out with their reason and only survivors dispatch", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [{ id: id19(31), text: "Hiring: swift developer, remote" }];
    const statePath = await tempStatePath("availability-some-pass.json");
    const { transport, subjects } = recordingTransport();
    const judgeHosts: string[] = [];
    const fetchFn = (async (url: unknown): Promise<Response> => {
      judgeHosts.push(new URL(String(url)).host);
      return ok(JSON.stringify({ [id19(31)]: { relevant: true, locationOk: true } }));
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [
          { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
          { account: 3, baseUrl: "https://three.api/v1", reason: "HTTP 503" },
        ],
        degraded: false,
      }),
    });

    // The run completed on the survivors and the digest went out.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    // The refused seats never dispatched: only the survivor's host called.
    assert.ok(judgeHosts.length > 0);
    assert.ok(judgeHosts.every((host) => host === "two.api"));
    // The sit-out lines name each refused account with its real reason.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /account 1 \(https:\/\/one\.api\/v1\) sits out — HTTP 429/.test(line)),
    );
    assert.ok(
      lines.some((line) => /account 3 \(https:\/\/three\.api\/v1\) sits out — HTTP 503/.test(line)),
    );
    assert.ok(lines.some((line) => /availability: 1 of 3 account\(s\) available/.test(line)));
  });

  it("all-down: no judge call, ids stay unseen, one alarm reads 3 of 3, exit-0 run shape", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [
      { id: id19(32), text: "Hiring: php developer, remote" },
      { id: id19(33), text: "Hiring: laravel developer, bandung" },
    ];
    const statePath = await tempStatePath("availability-all-down.json");
    const healthPath = await tempHealthPath("availability-all-down-health.json");
    const { transport, subjects, texts } = recordingTransport();
    let judgeCalls = 0;
    const fetchFn = (async (): Promise<Response> => {
      judgeCalls += 1;
      return ok("{}");
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [
          { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
          { account: 2, baseUrl: "https://two.api/v1", reason: "network error: socket hang up" },
          {
            account: 3,
            baseUrl: "https://three.api/v1",
            reason: "unusable answer: missing message content",
          },
        ],
        degraded: false,
      }),
      judgeHealth: (accounts) => loadAccountHealth(accounts, healthPath),
      judgeHealthPath: healthPath,
    });

    // FR5: the honest skip run — exit 0 by resolution, nothing judged,
    // nothing persisted, the alarm the only mail (no heartbeat on skip).
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 2, saved: false });
    assert.equal(judgeCalls, 0); // no judge call reached the dead pool
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // ids stay unseen
    assert.equal(subjects.length, 1); // the alarm, not the heartbeat
    assert.match(subjects[0] ?? "", /LLM judge pool exhausted \(3 of 3 accounts failed\)/);
    assert.ok(texts[0]?.includes("1. account 1 (https://one.api/v1) — HTTP 429"));
    assert.ok(!texts[0]?.includes("Still working")); // no survivors line
    // The run log names 0 of N: the counts line and the skip line.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /availability: 0 of 3 account\(s\) available/.test(line)));
    assert.ok(lines.some((line) => /skipping the judge stage/.test(line)));
    // The skip flush flipped the episode bit and preserved every mark
    // (empty outcomes — pre-check 429s never reach the marks merge).
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
    assert.deepEqual(stored.marks, {});
  });

  it("two consecutive skips alarm once and preserve marks: the skip flush passes empty outcomes", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const posts = [{ id: id19(34), text: "Hiring: go developer, remote" }];
    const statePath = await tempStatePath("availability-dedup-state.json");
    const healthPath = await tempHealthPath("availability-dedup-health.json");
    // Seed: one account mid-streak, no open episode — the skip flushes
    // must not touch the mark (a pre-check refusal is NOT a provider
    // health failure) and the second tick must not re-alarm.
    await writeFile(
      healthPath,
      `${JSON.stringify(
        { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
        null,
        2,
      )}\n`,
      "utf8",
    );
    const { transport, subjects } = recordingTransport();
    const deps = {
      env: BASE_ENV, // the single-account pool
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: (async (): Promise<Response> => {
        throw new Error("judge must never dispatch on a skip run");
      }) as unknown as typeof fetch,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [{ account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 429" }],
        degraded: false,
      }),
      judgeHealth: (accounts: readonly LlmAccount[]) => loadAccountHealth(accounts, healthPath),
      judgeHealthPath: healthPath,
    };

    // Tick 1: the episode opens and the alarm fires.
    assert.deepEqual(await runWatcher(deps), { judged: 0, matches: 0, skipped: 1, saved: false });
    assert.equal(subjects.length, 1);
    // Tick 2: same pool, same refusal — the open bit suppresses.
    assert.deepEqual(await runWatcher(deps), { judged: 0, matches: 0, skipped: 1, saved: false });
    assert.equal(subjects.length, 1); // one alarm per episode
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /outage episode already open/.test(line)));
    // The seeded mark survived both skip flushes verbatim; the bit is open.
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.deepEqual(stored.marks, { "https://mock.api/v1": 2 });
    assert.equal(stored.outageOpen, true);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("a degraded checker result runs the stage unfiltered — the tick never crashes on the pre-check", async () => {
    const posts = [{ id: id19(35), text: "Hiring: kotlin developer, remote" }];
    const statePath = await tempStatePath("availability-degraded.json");
    const { transport, subjects } = recordingTransport();
    let judgeCalls = 0;
    const fetchFn = (async (): Promise<Response> => {
      judgeCalls += 1;
      return ok(JSON.stringify({ [id19(35)]: { relevant: true, locationOk: true } }));
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({ failures: [], degraded: true }),
    });

    // Degraded = all-available: the judge dispatched, the run completed.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(judgeCalls >= 1);
  });

  it("the extracted alarm helper passes the pool size: a mid-run record reads 2 of 3 (D8/D9)", async () => {
    const healthPath = await tempHealthPath("availability-wording-health.json");
    const { transport, subjects, texts } = recordingTransport();
    const alarmDeps = {
      accounts: threeAccounts,
      health: { marks: new Map<number, number>(), file: undefined },
      outcomes: { ok: [] as number[], failed: new Map<number, string>() },
      failures: [
        { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
        { account: 2, baseUrl: "https://two.api/v1", reason: "network error: socket hang up" },
      ] as AccountFailure[],
      env: BASE_ENV,
      transport,
      judgeHealthPath: healthPath,
    };

    await flushAndSendExhaustionAlarm(alarmDeps);

    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], "LLM judge pool exhausted (2 of 3 accounts failed)");
    assert.ok(
      texts[0]?.includes("The LLM judge pool is exhausted — 2 of 3 LLM_ACCOUNTS accounts failed."),
    );
    assert.ok(texts[0]?.includes("Still working this run: account 3."));
    // The flush ran through the injected path and opened the episode bit.
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
    // A second episode call on the same file suppresses (one per episode):
    // the helper reads its PRE-FLUSH snapshot, so the caller re-resolves
    // the read from disk exactly like the entry catch does per invocation.
    const reloaded = await loadAccountHealth(threeAccounts, healthPath);
    await flushAndSendExhaustionAlarm({ ...alarmDeps, health: reloaded });
    assert.equal(subjects.length, 1);
  });
});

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
            throw new Error(
              "judge: state/judge-ceilings.json is missing — run the probe workflow first",
            );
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
          ceilings: new Map([
            [0, 2],
            [2, 3],
          ]),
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

describe("handleBootstrapFailure (F030)", () => {
  const failingExit =
    (codes: number[]) =>
    (code: number): never => {
      codes.push(code);
      throw new Error(`exit ${code}`);
    };
  function recordingLogger() {
    const lines: string[] = [];
    const warns: string[] = [];
    const errors: string[] = [];
    return {
      lines,
      warns,
      errors,
      logger: {
        log: (m: string) => {
          lines.push(m);
        },
        warn: (m: string) => {
          warns.push(m);
        },
        error: (m: string) => {
          errors.push(m);
        },
      },
    };
  }
  it("logs the failure once and exits 1 for a plain error, with no alarm sent", async () => {
    const codes: number[] = [];
    const { logger, warns, errors } = recordingLogger();
    const { transport, subjects } = recordingTransport();
    await assert.rejects(
      () =>
        handleBootstrapFailure(new Error("config: watcher.config.json missing"), {
          env: BASE_ENV,
          logger,
          transport,
          exit: failingExit(codes),
        }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.deepEqual(errors, ["watch: FAILED — config: watcher.config.json missing"]);
    assert.deepEqual(warns, []);
    assert.deepEqual(subjects, []);
  });
  it("flushes health, sends one exhaustion alarm through the injected transport, and exits 1", async () => {
    const codes: number[] = [];
    const { logger, errors } = recordingLogger();
    const transportSubjects = recordingTransport();
    const { transport, subjects } = transportSubjects;
    const healthPath = await tempHealthPath("bootstrap-exhaustion-health.json");
    const failure = rotationExhausted(
      [{ account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 401" }],
      { ok: [], failed: new Map([[0, "HTTP 401"]]) },
    );
    await assert.rejects(
      () =>
        handleBootstrapFailure(failure, {
          env: BASE_ENV,
          logger,
          transport,
          judgeHealthPath: healthPath,
          exit: failingExit(codes),
        }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.equal(errors.length, 1);
    assert.ok(
      errors[0]?.startsWith("watch: FAILED — judge: all 1 LLM_ACCOUNTS account(s) exhausted"),
    );
    assert.deepEqual(subjects, ["LLM judge pool exhausted (1 of 1 accounts failed)"]);
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
  });
  it("falls back to the unsuppressed legacy alarm when the bootstrap resolve fails, and still exits 1", async () => {
    const codes: number[] = [];
    const { logger, warns, errors } = recordingLogger();
    const { transport, subjects } = recordingTransport();
    const healthPath = await tempHealthPath("bootstrap-fallback-health.json");
    const failure = rotationExhausted([
      { account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 401" },
    ]);
    await assert.rejects(
      () =>
        handleBootstrapFailure(failure, {
          env: { ...BASE_ENV, LLM_ACCOUNTS: undefined },
          logger,
          transport,
          judgeHealthPath: healthPath,
          exit: failingExit(codes),
        }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.equal(errors.length, 1);
    assert.ok(warns.some((line) => line.startsWith("judge: health flush failed — ")));
    assert.deepEqual(subjects, ["LLM judge pool exhausted (1 account failed)"]);
  });
});
