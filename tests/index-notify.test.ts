/**
 * Per-surface notify loop suite, moved verbatim out of
 * tests/index.test.ts in F014: the describe body is byte-identical; only
 * the header, imports, pruned preamble, and temp-dir prefix differ.
 * Covers email-per-surface: FR2 cross-surface rides, FR5 once per body,
 * FR7 all-or-nothing before persist, FR8 one timing pair, FR9 riders on
 * every surface email, D3 orphan skips, and the D7 duplicate-surface
 * collapse. Every I/O boundary is an injection — env literal,
 * context-factory double, fetch double, transport double, temp state
 * file, pinned clock — so the runs execute with zero network, zero
 * browser, and zero writes inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { Surface, WatcherConfig } from "../src/config-file.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import { runWatcher as runWatcherBase, type WatcherDeps, type WatcherRun } from "../src/index.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import type { WatcherAdmission } from "../src/judge-ceilings.js";
import { pairKey } from "../src/judge-tasks.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import type { AppState } from "../src/state.js";
import type { JudgeVerdict, Post } from "../src/types.js";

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

/** Mixed-platform config: the tag surface plus one linkedin surface. */
const MIXED_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
  ],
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

/** LinkedIn activity id whose embedded epoch ms equals the pinned NOW. */
const linkedinIdNow = (BigInt(NOW) << 22n).toString();

/**
 * One normalized LinkedIn post for the injected payload-reader double. The
 * optional stamps mirror a v2 payload row: the PC leg stamps rows with its
 * configured linkedin surface (Slice 2), so a payload post joins a surface
 * email only when its stamps name a configured surface (D3) — unstamped
 * legacy-shaped rows come back as orphans.
 */
const linkedinPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "linkedin",
  id: `urn:li:activity:${id}`,
  text: `LinkedIn hiring post ${id}`,
  author: "linkedin-member",
  permalink: `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The MIXED_CONFIG linkedin surface, stamped as the PC leg stamps rows. */
const stampedLinkedinPost = (id: string): Post =>
  linkedinPost(id, [{ type: "linkedin", value: "#hiring" }]);

/** Build a PayloadRead for the re-keyed linkedinFetch double (D6). */
const payloadRead = (posts: Post[], leg: PayloadRead["leg"], detail?: string): PayloadRead =>
  detail !== undefined ? { posts, leg, detail } : { posts, leg };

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

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-notify-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

describe("per-surface notify loop (email-per-surface)", () => {
  it("a post collected by two surfaces rides both surface emails, once per body (FR2, FR5, FR8)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [
      { id: id19(42), text: "Hiring: senior backend engineer, remote in Indonesia" },
      { id: id19(43), text: "Hiring: frontend developer in Jakarta" },
    ];
    const statePath = await tempStatePath("fr2-ride.json");
    const { transport, subjects, texts } = recordingTransport();

    // Both tag walks capture the same two posts: the dedupe union merge
    // (D5) keeps first-seen order and unions the stamps, so each post
    // carries both surface stamps and joins both groups.
    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [
          { type: "tag", value: "hiring" },
          { type: "tag", value: "loker" },
        ],
      },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    // One email per surface, config order (D6) — two surfaces, two emails.
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `2 new job posts — tag: "hiring"`);
    assert.equal(subjects[1], `2 new job posts — tag: "loker"`);
    // FR2: the shared post rides both bodies...
    for (const text of texts) {
      assert.ok(text?.includes("Hiring: senior backend engineer, remote in Indonesia"));
      assert.ok(text?.includes("Hiring: frontend developer in Jakarta"));
    }
    // ...FR5: exactly once per body — no duplicate render inside one email.
    const shared = texts[0] ?? "";
    assert.equal(
      shared.indexOf("Hiring: senior backend engineer"),
      shared.lastIndexOf("Hiring: senior backend engineer"),
    );
    // FR8: one timing pair for the whole loop, one sent-line per email.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.filter((line) => line.startsWith("timing: notify")).length, 1);
    assert.equal(lines.filter((line) => line.includes("email: sent digest for")).length, 2);
    // The state write still landed (notify-before-persist held for both).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [id19(42), id19(43)]);
  });

  it("collapses duplicate configured surfaces to one email (D7)", async () => {
    const posts = [{ id: id19(44), text: "Hiring: embedded c developer, bandung" }];
    const statePath = await tempStatePath("d7-collapse.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [
          { type: "tag", value: "hiring" },
          { type: "tag", value: "hiring" },
        ],
      },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The load-time warn lives in readSurfaces (config-file suite); the run
    // itself groups on the type|value key, so the duplicate collapses to
    // one group and one email.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.ok(texts[0]?.includes("Hiring: embedded c developer, bandung"));
  });

  it("skips matches whose stamps name no configured surface, with one loud warn each (D3)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("d3-orphans.json");
    const { transport, subjects } = recordingTransport();
    const retiredId = (BigInt(NOW - HOUR) << 22n).toString();

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(45), text: "Hiring: react developer, remote" }]),
      ),
      linkedinFetch: async () =>
        payloadRead(
          [
            // A row stamped by a surface that left the config...
            linkedinPost(linkedinIdNow, [{ type: "linkedin", value: "retired-query" }]),
            // ...and a legacy-shaped row with no stamps at all.
            linkedinPost(retiredId),
          ],
          "ok",
        ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Three matches judged; only the threads post joins an email.
    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    // One loud warn per orphan, naming id + stamps or no-stamps + its remedy.
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match urn:li:activity:${linkedinIdNow} carries no configured surface (linkedin/retired-query)`,
        ),
      ),
    );
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match urn:li:activity:${retiredId} carries no surface stamp — the payload row predates stamping; update the PC loop's clone of main (git pull) and restart watch-linkedin so rows carry stamps`,
        ),
      ),
    );
    // The orphans were still JUDGED — persistJudged marks every judged id,
    // so the next run never re-judges them (the loss is loud, not silent).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(45), `urn:li:activity:${linkedinIdNow}`, `urn:li:activity:${retiredId}`].sort(),
    );
  });

  it("a failed surface email rejects the run before persist; the earlier email is already out (FR7)", async () => {
    const posts = [
      { id: id19(46), text: "Hiring: rails developer, remote" },
      { id: id19(47), text: "Hiring: django developer, jakarta" },
    ];
    const statePath = await tempStatePath("fr7-mid-loop.json");
    const subjects: string[] = [];
    let sendCount = 0;
    const transport = {
      sendMail: async (options: { subject: string }) => {
        sendCount += 1;
        if (sendCount === 1) {
          subjects.push(options.subject);
          return { messageId: "msg-1" };
        }
        throw new Error("smtp died mid-loop");
      },
    } as unknown as Transporter;

    // Two tag surfaces, same capture: both match, the SECOND surface's
    // email is the one that fails.
    let caught: unknown;
    try {
      await runWatcher({
        env: BASE_ENV,
        config: {
          ...CONFIG,
          surfaces: [
            { type: "tag", value: "hiring" },
            { type: "tag", value: "loker" },
          ],
        },
        contextFactory: singlePageContextFactory(graphqlBody(posts)),
        fetchFn: judgeFetch({ relevant: true, locationOk: true }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
    } catch (error) {
      caught = error;
    }

    // sendText wraps the transport error fail-visibly; the run rejects...
    assert.match((caught as Error).message, /email: failed to send: smtp died mid-loop/);
    // ...the FIRST surface email was already out and the second never
    // rendered...
    assert.deepEqual(subjects, [`2 new job posts — tag: "hiring"`]);
    assert.equal(sendCount, 2);
    // ...and state was never reached: the next run re-judges and re-sends
    // both surfaces whole (F021's accepted duplicate is the failure
    // currency).
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("the leg and degraded riders ride EVERY surface email when present (FR9)", async () => {
    const statePath = await tempStatePath("fr9-riders.json");
    const { transport, subjects, texts } = recordingTransport();
    const DEGRADED = "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick";

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(48), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () =>
        payloadRead([stampedLinkedinPost(linkedinIdNow)], "stale", "payload 3h old"),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
    });

    // Two matches, two emails; the not-ok leg AND the degraded line ride
    // both (FR9 — riders are per-email, not per-run).
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    for (const text of texts) {
      assert.ok(text?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
      assert.ok(text?.includes(DEGRADED));
    }
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(48), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
  });
});

describe("per-surface keyword tasks (Slice 4)", () => {
  const DESIGN_KEYWORDS = [
    "graphic designer",
    "graphic design",
    "desainer grafis",
    "ui designer",
    "ux designer",
    "product designer",
    "visual designer",
  ];
  const DESIGN_CONFIG: WatcherConfig = {
    ...CONFIG,
    surfaces: [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
    ],
  };
  // Both-pairs LinkedIn config: the post carries both stamps, so it is
  // judged once under the design list and once under the global pair.
  const BOTH_PAIRS_CONFIG: WatcherConfig = {
    ...CONFIG,
    surfaces: [
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
      { type: "linkedin", value: "#hiring" },
    ],
  };
  const GLOBAL_KEY = pairKey({
    keywords: CONFIG.keywords,
    negativeKeywords: CONFIG.negativeKeywords,
  });
  const DESIGN_KEY = pairKey({
    keywords: DESIGN_KEYWORDS,
    negativeKeywords: CONFIG.negativeKeywords,
  });
  const bothStampedPost = (): Post =>
    linkedinPost(linkedinIdNow, [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "#hiring" },
    ]);

  /** Bulk double answering by the system message's keyword pair. */
  function verdictByPair(relevantForDesign: boolean, relevantForGlobal: boolean): typeof fetch {
    return (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      const content = body.messages[1]?.content ?? "";
      const relevant = system.includes("graphic designer") ? relevantForDesign : relevantForGlobal;
      if (content.includes("Judge each post below")) {
        const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
        const answer: Record<string, JudgeVerdict> = {};
        for (const id of ids) answer[id] = { relevant, locationOk: true };
        return ok(JSON.stringify(answer));
      }
      return ok(JSON.stringify({ relevant, locationOk: true }));
    }) as unknown as typeof fetch;
  }

  it("emails a design-only relevant post only to the design surface digest", async () => {
    const statePath = await tempStatePath("per-surface-design-digest.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: DESIGN_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(70), text: "Hiring: frontend developer in Jakarta" }]),
      ),
      linkedinFetch: async () =>
        payloadRead(
          [linkedinPost(linkedinIdNow, [{ type: "linkedin", value: "design jakarta" }])],
          "ok",
        ),
      fetchFn: verdictByPair(true, false),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The design post is relevant only under the design list; the threads
    // post is irrelevant under the global pair. Matches count distinct
    // posts (D6): one.
    assert.deepEqual(run, { judged: 2, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, [`1 new job post — linkedin: "design jakarta"`]);
    assert.ok(texts[0]?.includes("[linkedin]"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(70), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
    assert.deepEqual(stored.judgedPairs[id19(70)], { [GLOBAL_KEY]: iso(NOW) });
    assert.deepEqual(stored.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [DESIGN_KEY]: iso(NOW),
    });
  });

  it("re-judges only the missing pair on the next run and does not re-email the landed pair", async () => {
    const statePath = await tempStatePath("per-surface-partial-retry.json");
    const first = recordingTransport();
    // Run 1: the design-pair bulk call defers whole (403, non-retryable);
    // the global-pair bulk answers relevant.
    const deferDesignFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      if (system.includes("graphic designer")) {
        return new Response("Forbidden", { status: 403 });
      }
      const content = body.messages[1]?.content ?? "";
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = { relevant: true, locationOk: true };
      return ok(JSON.stringify(answer));
    }) as unknown as typeof fetch;
    const baseDeps = {
      env: BASE_ENV,
      config: BOTH_PAIRS_CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: no threads surfaces
      linkedinFetch: async () => payloadRead([bothStampedPost()], "ok"),
      judgeAvailability: availabilityPassAll,
      statePath,
    };

    const run1 = await runWatcher({
      ...baseDeps,
      fetchFn: deferDesignFetch,
      transport: first.transport,
      now: () => NOW,
    });
    assert.deepEqual(run1, { judged: 1, matches: 1, skipped: 1, saved: true });
    assert.deepEqual(first.subjects, [`1 new job post — linkedin: "#hiring"`]);
    const stored1 = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(stored1.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
    });

    // Run 2 (+1h): only the design pair is pending, so only it is judged.
    const systems2: string[] = [];
    const second = recordingTransport();
    const designOnlyFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      systems2.push(body.messages[0]?.content ?? "");
      const content = body.messages[1]?.content ?? "";
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = { relevant: true, locationOk: true };
      return ok(JSON.stringify(answer));
    }) as unknown as typeof fetch;
    const run2 = await runWatcher({
      ...baseDeps,
      fetchFn: designOnlyFetch,
      transport: second.transport,
      now: () => NOW + HOUR,
    });
    assert.deepEqual(run2, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(systems2.length, 1); // exactly one bulk call: the missing pair
    assert.match(systems2[0] ?? "", /"graphic designer"/);
    assert.doesNotMatch(systems2[0] ?? "", /"hiring"/);
    // The landed global pair is not re-emailed; only the design digest goes out.
    assert.deepEqual(second.subjects, [`1 new job post — linkedin: "design jakarta"`]);
    const stored2 = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    // Seen stamp never moves; the landing pair stamps at run 2's clock.
    assert.equal(stored2.seenPostIds[`urn:li:activity:${linkedinIdNow}`], iso(NOW));
    assert.deepEqual(stored2.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
      [DESIGN_KEY]: iso(NOW + HOUR),
    });
  });

  it("counts distinct matching posts when both pairs are relevant, and emails both digests", async () => {
    const statePath = await tempStatePath("per-surface-both-relevant.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: BOTH_PAIRS_CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: no threads surfaces
      linkedinFetch: async () => payloadRead([bothStampedPost()], "ok"),
      fetchFn: verdictByPair(true, true),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Two relevant verdicts, one post: matches counts the post once (D6).
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, [
      `1 new job post — linkedin: "design jakarta"`,
      `1 new job post — linkedin: "#hiring"`,
    ]);
    for (const text of texts) {
      assert.equal(
        text?.indexOf("LinkedIn hiring post"),
        text?.lastIndexOf("LinkedIn hiring post"),
      );
    }
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(stored.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
      [DESIGN_KEY]: iso(NOW),
    });
  });
});
