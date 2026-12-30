/**
 * Glints wiring suite, moved verbatim out of tests/index.test.ts in
 * F014: the describe body is byte-identical; only the header, imports,
 * pruned preamble, and temp-dir prefix differ. Covers the third
 * acquisition arm: the partition regression, the three-platform walk
 * with one email per surface, the notify loop three-way filter (FR9),
 * glints off, the all-off parked run, the blocked and all-faulted leg
 * degrades (FR-8), the raw unanticipated-fault propagate (the D12
 * mirror), and the ok leg line on the Gate-2 heartbeat. Every I/O
 * boundary is an injection — env literal, context-factory double,
 * fetch double, transport double, temp state file, pinned clock — so
 * the runs execute with zero network, zero browser, and zero writes
 * inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import { ENV_NAMES } from "../src/config.js";
import type { GlintsSurface, Surface, WatcherConfig } from "../src/config-file.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  glintsAllFaulted,
  glintsBlocked,
} from "../src/fetch-glints.js";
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

/** The three-platform shape: the tag surface, one linkedin surface, one glints surface. */
const GLINTS_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
    { type: "glints", value: "react jakarta" },
  ],
  platforms: { linkedin: true, threads: true, glints: true },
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

/** A UUID-shaped glints job id (cross-slice consistent with the glints suites' fixture ids). */
const GLINTS_ID = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";

/** One glints post (the hosted walk's minted shape): UUID id, company
 *  author, slugless detail permalink. The optional stamps mirror the
 *  walk's stamp-at-slot-write — a glints post joins a surface email only
 *  when its stamp names a configured surface (D3). */
const glintsPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "glints",
  id,
  text: `Glints hiring post ${id}`,
  author: "PT Example",
  permalink: `https://glints.com/id/opportunities/jobs/${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The glints test surface, stamped as the walk stamps at slot write. */
const stampedGlintsPost = (id: string): Post =>
  glintsPost(id, [{ type: "glints", value: "react jakarta" }]);

const GLINTS_ALL_ID_A = "cc9fa0b2-3661-4094-bf6c-1a081f2ce125";
const GLINTS_ALL_ID_B = "cc9fa0b2-3661-4094-bf6c-1a081f2ce126";
const GLINTS_ALL_ID_C = "cc9fa0b2-3661-4094-bf6c-1a081f2ce127";
const GLINTS_ALL_ID_INSIDE = "cc9fa0b2-3661-4094-bf6c-1a081f2ce128";
const GLINTS_ALL_ID_OUTSIDE = "cc9fa0b2-3661-4094-bf6c-1a081f2ce129";
const GLINTS_SESSION_ENV: Record<string, string | undefined> = {
  [ENV_NAMES.glintsSession]: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x", domain: ".glints.com" }] }),
  ).toString("base64"),
};
const ALL_ONLY_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "glints", value: "all" },
    { type: "glints", value: "react jakarta" },
  ],
  platforms: { linkedin: false, threads: false, glints: true },
  scrollRounds: 2,
};
const stampedAllPost = (id: string): Post => glintsPost(id, [{ type: "glints", value: "all" }]);
const stampedKeywordPost = (id: string): Post =>
  glintsPost(id, [{ type: "glints", value: "react jakarta" }]);

/** A glintsFetch double that also records the deps it received (Slice 5 forwarding pins). */
function recordingDepsGlintsFetch(
  result: GlintsFetchResult,
  depsSeen: FetchGlintsDeps[] = [],
): (surfaces: readonly GlintsSurface[], deps: FetchGlintsDeps) => Promise<GlintsFetchResult> {
  return async (_surfaces, deps) => {
    depsSeen.push(deps);
    return result;
  };
}

/** A glintsFetch double (the linkedinFetch seam shape): records the
 *  surfaces it received so a test can pin the partition. */
function recordingGlintsFetch(
  result: GlintsFetchResult,
  calls: GlintsSurface[] = [],
): (surfaces: readonly GlintsSurface[]) => Promise<GlintsFetchResult> {
  return async (surfaces) => {
    calls.push(...surfaces);
    return result;
  };
}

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

/**
 * Context-factory double for the platform-split acquisition (Phase 4):
 * each page dispatches on its goto URL — threads URLs fire the graphql
 * capture (authenticated walk) or deliver threadsHtml via content()
 * (logged-out walk). Records every requested URL and every storage-state
 * path so a test can pin which surfaces were walked and that the session
 * temp dir was cleaned. (The LinkedIn leg rides the pushed payload since
 * slice 5 — no linkedin URL is ever walked.)
 */
function dualPlatformContextFactory(options: {
  threadsCapture: string;
  /** Page HTML for the logged-out Threads walk; absent = bare hydrated page. */
  threadsHtml?: string;
  urls?: string[];
  sessionPaths?: string[];
}): ContextFactory {
  return async (storageStatePath?: string) => {
    options.sessionPaths?.push(storageStatePath ?? "");
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async (url: string) => {
            options.urls?.push(url);
            for (const listener of listeners) listener(graphqlResponse(options.threadsCapture));
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => options.threadsHtml ?? "<html><body>hydrated</body></html>",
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
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-glints-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

describe("glints wiring (the third acquisition arm)", () => {
  it("routes glints surfaces to the hosted walk, never to resolveSurfaces (the partition regression)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const urls: string[] = [];
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-partition.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([{ id: id19(50), text: "Hiring: react developer, remote" }]),
        urls,
      }),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The glints surface reached the hosted walk (never resolveSurfaces —
    // the negative partition once let it fall into the threads bucket and
    // mis-resolve through the url fall-through; the guard is the backstop,
    // the partition is the fix).
    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.ok(urls.every((url) => !url.includes("glints.com")));
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // The startup lines render the three-way platform state and the raw
    // D14 surface mirror (glints included, flag on).
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /watch: platforms: linkedin=on, threads=on, glints=on/.test(line)),
    );
    assert.ok(
      lines.some((line) => /watch: surfaces: tag\/hiring, glints\/react jakarta/.test(line)),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(50)].sort());
  });

  it("walks all three platforms: threads + the linkedin payload + the hosted glints walk, one email per surface in config order", async () => {
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-third-arm.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(51), text: "Hiring: python developer, jakarta remote" }]),
      ),
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    // One email per surface, config order (D6): tag, linkedin, glints.
    assert.equal(subjects.length, 3);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    assert.equal(subjects[2], `1 new job post — glints: "react jakarta"`);
    // The glints email carries the [glints] token (D10) and the slugless
    // detail permalink...
    assert.ok(texts[2]?.includes("1. [glints] Glints hiring post"));
    assert.ok(texts[2]?.includes(`https://glints.com/id/opportunities/jobs/${GLINTS_ID}`));
    // ...and an ok linkedin leg renders no rider on any email (D13).
    assert.ok(!texts[2]?.includes("LinkedIn leg:"));
    // All three platform id forms reached the state file (the id-collision
    // contract's three disjoint sets in one commit).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [GLINTS_ID, id19(51), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
  });

  it("the notify loop's three-way filter: a glints match joins the glints email, and the not-ok linkedin leg rider rides it (FR9)", async () => {
    const statePath = await tempStatePath("glints-notify-three-way.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(53), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "stale", "payload 3h old"),
      glintsFetch: recordingGlintsFetch({
        posts: [stampedGlintsPost(GLINTS_ID)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The stale linkedin leg contributed no posts; the tag and glints
    // matches each join their own surface email...
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // ...and the not-ok leg rider rides EVERY surface email, the glints
    // one included (FR9 — riders are per-email, not per-run).
    for (const text of texts) {
      assert.ok(text?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
    }
    assert.ok(texts[1]?.includes("1. [glints] Glints hiring post"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(53)].sort());
  });

  it("glints off: the hosted walk never runs and the glints surface stays out of the notify loop", async () => {
    const statePath = await tempStatePath("glints-off.json");
    const { transport, subjects } = recordingTransport();
    let glintsCalls = 0;

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: false },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(54), text: "Hiring: vue developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        glintsCalls += 1;
        return { posts: [], leg: undefined };
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The flag emptied the arm (the parked-arm precedent): the walk never
    // ran, no glints email exists, and the threads match flowed through.
    assert.equal(glintsCalls, 0);
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(54)]);
  });

  it("all three platforms off: the parked run fetches nothing, emails nothing, and never touches state", async () => {
    const statePath = await tempStatePath("glints-parked.json");
    const { transport, subjects } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...MIXED_CONFIG,
        surfaces: [...MIXED_CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: false, threads: false, glints: false },
      },
      contextFactory: async () => {
        throw new Error("no fetch stage work may run while every platform is off");
      },
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([], "absent");
      },
      glintsFetch: async () => {
        throw new Error("the glints walk must not run while every platform is off");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 0);
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(subjects.length, 0); // no heartbeat, no digest
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // never read, never written
  });

  it("degrades a blocked glints leg: no glints posts, the run stays green, and the leg line rides the heartbeat (FR-8)", async () => {
    const statePath = await tempStatePath("glints-blocked-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(55), text: "Hiring: golang developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsBlocked("HTTP 403 — the firewall page");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The tagged error degraded to a leg line (the episode sequence — the
    // alarm and the committed bit — fired inside the walk before the
    // throw): the threads post judged, the run completed green, and the
    // Gate-2 heartbeat carries the blocked glints leg.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(texts[0]?.includes("Glints leg: BLOCKED — HTTP 403 — the firewall page"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(55)]);
  });

  it("degrades an all-faulted glints leg the same way — the schema-break signature stays alarm-free", async () => {
    const statePath = await tempStatePath("glints-faulted-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(56), text: "Hiring: rust developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsAllFaulted(1);
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Faulted is alarm-free (D11): the leg line renders, the run stays
    // green, and no episode bit opens (a different failure is not a
    // recovery — the walk's own sequence owns that distinction).
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes(
        "Glints leg: faulted — glints-walk: all 1 surface(s) faulted — nothing fetched",
      ),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(56)]);
  });

  it("propagates an unanticipated glints fault raw — no silent swallow, no state write (the D12 mirror)", async () => {
    const statePath = await tempStatePath("glints-raw-propagate.json");
    const { transport } = recordingTransport();
    let caught: unknown;

    try {
      await runWatcher({
        env: BASE_ENV,
        config: {
          ...CONFIG,
          surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
          platforms: { linkedin: true, threads: true, glints: true },
        },
        // AMENDMENT (Slice 11's merged-tree verification): a non-empty
        // graphql body — the threads all-fail gate (src/fetch-threads.ts,
        // results.length === 0) throws before the glints arm runs, so the
        // empty body never let the glints fault surface.
        contextFactory: singlePageContextFactory(
          graphqlBody([{ id: id19(58), text: "Hiring: ruby developer, remote" }]),
        ),
        linkedinFetch: async () => payloadRead([], "absent"),
        glintsFetch: async () => {
          throw new Error("browser launch exploded");
        },
        fetchFn: judgeFetch({ relevant: true, locationOk: true }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
    } catch (error) {
      caught = error;
    }

    // Only the tagged vocabulary is the designated cross-module signal:
    // every other fault stays fail-visible (the raw propagate is the
    // hosted arm's belt business).
    assert.match((caught as Error).message, /browser launch exploded/);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("renders the ok glints leg line on the Gate-2 heartbeat (the walk's counts ride the funnel block)", async () => {
    const statePath = await tempStatePath("glints-ok-heartbeat.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(57), text: "Hiring: elm developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [],
        leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 0 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // A zero-candidate glints surface is success (defb8af): the leg line
    // renders ok with the walk's counts on the Gate-2 heartbeat.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 0 enriched of 0 candidates"),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(57)]);
  });
});
describe("glints relevant-only email eligibility", () => {
  const GLINTS_ALL_ONLY: WatcherConfig = {
    ...ALL_ONLY_CONFIG,
    surfaces: [{ type: "glints", value: "all" }],
  };

  it("a sole Glints relevant-only post sends one digest with `[glints]` body token, matches 1, judge log still 0 relevant+located, state saved", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const statePath = await tempStatePath("glints-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_ALL_ONLY,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, ['1 new job post — glints: "all"']);
    assert.ok(texts[0]?.includes("1. [glints] Glints hiring post"));
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some(
        (line) =>
          line ===
          "judge: 1 candidate(s) judged, 1 task(s), 0 relevant+located, skipped: 0 pending pair(s)",
      ),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_A]);
  });

  it("a Threads relevant-only post still takes the Gate 2 heartbeat (FR3)", async () => {
    const statePath = await tempStatePath("threads-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(60), text: "Hiring: react developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({ posts: [], leg: undefined }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    assert.ok(texts[0]?.includes("0 relevant + located"));
  });

  it("a LinkedIn relevant-only post still takes the Gate 2 heartbeat (FR3)", async () => {
    const statePath = await tempStatePath("linkedin-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [{ type: "linkedin", value: "#hiring" }],
        platforms: { linkedin: true, threads: false, glints: false },
      },
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      glintsFetch: recordingGlintsFetch({ posts: [], leg: undefined }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    assert.ok(texts[0]?.includes("0 relevant + located"));
  });

  it("a Glints record with relevant=false sends no digest at either location verdict", async () => {
    for (const locationOk of [true, false]) {
      const statePath = await tempStatePath(`glints-irrelevant-${locationOk}.json`);
      const { transport, subjects } = recordingTransport();
      const run = await runWatcher({
        env: BASE_ENV,
        config: GLINTS_ALL_ONLY,
        contextFactory: async () => {
          throw new Error("no browser walk runs in this test");
        },
        linkedinFetch: async () => payloadRead([], "absent"),
        glintsFetch: recordingGlintsFetch({
          posts: [stampedAllPost(GLINTS_ALL_ID_A)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        }),
        fetchFn: judgeFetch({ relevant: false, locationOk }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
      assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
      assert.equal(subjects.length, 1);
      assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    }
  });

  it("a Glints relevant-only orphan (retired stamp) warns once, matches 1, no heartbeat, state saved", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("glints-relevant-only-orphan.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_ALL_ONLY,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [glintsPost(GLINTS_ALL_ID_A, [{ type: "glints", value: "retired-surface" }])],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 0);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match ${GLINTS_ALL_ID_A} carries no configured surface (glints/retired-surface)`,
        ),
      ),
    );
    assert.equal(
      lines.filter((line) =>
        line.includes(`notify: match ${GLINTS_ALL_ID_A} carries no configured surface`),
      ).length,
      1,
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_A]);
  });

  it("the same Glints post under two pairs counts once and routes only via the eligible pair record", async () => {
    // System-keyword discrimination (the verdictByPair shape,
    // tests/index-notify.test.ts:522-540): the design pair answers
    // relevant+unlocated (eligible for Glints), the global pair answers
    // irrelevant. If grouping received deduped posts, the dual-stamped
    // Post.surfaces would wrongly place the post in BOTH digests.
    const pairFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      const design = system.includes("graphic designer");
      const verdict: JudgeVerdict = design
        ? { relevant: true, locationOk: false }
        : { relevant: false, locationOk: false };
      const content = body.messages[1]?.content ?? "";
      if (content.includes("Judge each post below")) {
        return ok(JSON.stringify({}));
      }
      return ok(JSON.stringify(verdict));
    }) as unknown as typeof fetch;
    const statePath = await tempStatePath("glints-two-pair.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...ALL_ONLY_CONFIG,
        surfaces: [
          { type: "glints", value: "all", keywords: ["graphic designer"] },
          { type: "glints", value: "design jakarta" },
        ],
      },
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [
          glintsPost(GLINTS_ALL_ID_A, [
            { type: "glints", value: "all" },
            { type: "glints", value: "design jakarta" },
          ]),
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: pairFetch,
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, ['1 new job post — glints: "all"']);
    assert.ok(texts[0]?.includes("1. [glints] Glints hiring post"));
  });

  it("a failed Glints relevant-only digest rejects before persist (FR8)", async () => {
    const statePath = await tempStatePath("glints-relevant-only-send-fails.json");
    const transport = {
      sendMail: async () => {
        throw new Error("smtp died");
      },
    } as unknown as Transporter;

    await assert.rejects(
      () =>
        runWatcher({
          env: BASE_ENV,
          config: GLINTS_ALL_ONLY,
          contextFactory: async () => {
            throw new Error("no browser walk runs in this test");
          },
          linkedinFetch: async () => payloadRead([], "absent"),
          glintsFetch: recordingGlintsFetch({
            posts: [stampedAllPost(GLINTS_ALL_ID_A)],
            leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
          }),
          fetchFn: judgeFetch({ relevant: true, locationOk: false }),
          judgeAvailability: availabilityPassAll,
          transport,
          statePath,
          now: () => NOW,
        }),
      /email: failed to send: smtp died/,
    );
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });
});

describe("glints all target reporting (Slice 5)", () => {
  const allWalk = { target: 2, recentDistinct: 3, pages: 1, stopReason: "target" } as const;

  it("counts distinct pending all ids (overlap credited, proxy ignored), logs the met target, and appends the evidence to the Gate-2 heartbeat leg", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("glints-all-target-met.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [
          stampedAllPost(GLINTS_ALL_ID_A),
          stampedKeywordPost(GLINTS_ALL_ID_B),
          stampedKeywordPost(GLINTS_ALL_ID_C),
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 2 enriched of 3 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 3, matches: 0, skipped: 0, saved: true });
    assert.ok(
      texts[0]?.includes(
        "Glints leg: ok — 1 surface(s) walked, 2 enriched of 3 candidates — all target 2 actual 2 shortfall 0",
      ),
    );
    const logLines = logs.mock.calls.map((call) => call.arguments.join(" "));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      logLines.some(
        (line) =>
          line === "glints all: target 2, actual 2, shortfall 0 (recent distinct, pending pairs)",
      ),
    );
    assert.ok(!warnLines.some((line) => line.includes("glints all:")));
  });

  it("a seen-pair post leaves the actual count (pending pairs only) and the shortfall warns", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const globalPairKey = JSON.stringify([["hiring"], []]);
    const statePath = await tempStatePath("glints-all-seen.json", {
      version: 3,
      seenPostIds: { [GLINTS_ALL_ID_B]: iso(NOW) },
      judgedPairs: { [GLINTS_ALL_ID_B]: { [globalPairKey]: iso(NOW) } },
    });
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [
          stampedAllPost(GLINTS_ALL_ID_A),
          stampedKeywordPost(GLINTS_ALL_ID_B),
          stampedKeywordPost(GLINTS_ALL_ID_C),
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 2 enriched of 3 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.equal(run.judged, 2);
    assert.ok(texts[0]?.includes("all target 2 actual 1 shortfall 1"));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      warnLines.some(
        (line) =>
          line === "glints all: target 2, actual 1, shortfall 1 (recent distinct, pending pairs)",
      ),
    );
  });

  it("one captured instant feeds both the forwarded cutoff and the recency boundary", async () => {
    let tick = 0;
    const now = (): number => {
      const value = NOW + tick * 1000;
      tick += 1;
      return value;
    };
    let capturedCutoff: number | undefined;
    const statePath = await tempStatePath("glints-all-same-clock.json");
    const { transport, texts } = recordingTransport();
    const glintsFetch = async (
      _surfaces: readonly GlintsSurface[],
      deps: FetchGlintsDeps,
    ): Promise<GlintsFetchResult> => {
      capturedCutoff = deps.recentCutoffMs;
      const cutoff = deps.recentCutoffMs ?? NOW;
      return {
        posts: [
          { ...stampedAllPost(GLINTS_ALL_ID_INSIDE), timestamp: iso(cutoff) },
          { ...stampedAllPost(GLINTS_ALL_ID_OUTSIDE), timestamp: iso(cutoff - 1) },
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 2 candidates" },
        allWalk: { target: 1, recentDistinct: 2, pages: 1, stopReason: "target" },
        allSurfaceIds: new Set([GLINTS_ALL_ID_INSIDE, GLINTS_ALL_ID_OUTSIDE]),
      };
    };
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: { ...ALL_ONLY_CONFIG, surfaces: [{ type: "glints", value: "all" }], scrollRounds: 1 },
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch,
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now,
    });
    assert.ok(capturedCutoff !== undefined);
    assert.equal(run.judged, 1);
    assert.ok(texts[0]?.includes("all target 1 actual 1 shortfall 0"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_INSIDE]);
  });

  it("authenticated blocked leg reports unknown (never zero), keeps its detail, and cleans the session dir", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-blocked.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async (_surfaces: readonly GlintsSurface[], deps: FetchGlintsDeps) => {
        depsSeen.push(deps);
        throw glintsBlocked("HTTP 403 — the firewall page");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      warnLines.some(
        (line) =>
          line ===
          "glints all: target 2, actual unknown, shortfall unknown (recent distinct, pending pairs)",
      ),
    );
    assert.ok(texts[0]?.includes("Glints leg: BLOCKED — HTTP 403 — the firewall page"));
    assert.ok(!texts[0]?.includes("all target"));
    const sessionPath = depsSeen[0]?.sessionStatePath;
    assert.ok(sessionPath?.endsWith("storage-state.json"));
    await assert.rejects(() => stat(dirname(sessionPath ?? "")), /ENOENT/);
  });

  it("a faulted all surface under a surviving keyword surface reports unknown and keeps the ok leg detail", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-partial-fault.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch(
        {
          posts: [stampedKeywordPost(GLINTS_ALL_ID_C)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        depsSeen,
      ),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.equal(run.judged, 1);
    assert.ok(depsSeen[0]?.sessionStatePath?.endsWith("storage-state.json"));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      warnLines.some(
        (line) =>
          line ===
          "glints all: target 2, actual unknown, shortfall unknown (recent distinct, pending pairs)",
      ),
    );
    assert.ok(
      texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 1 enriched of 1 candidates"),
    );
    assert.ok(!texts[0]?.includes("all target"));
  });

  it("sidecar present but every post already seen: actual 0, shortfall warns, and the append lands before Gate 1", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const globalPairKey = JSON.stringify([["hiring"], []]);
    const statePath = await tempStatePath("glints-all-gate1.json", {
      version: 3,
      seenPostIds: { [GLINTS_ALL_ID_A]: iso(NOW), [GLINTS_ALL_ID_B]: iso(NOW) },
      judgedPairs: {
        [GLINTS_ALL_ID_A]: { [globalPairKey]: iso(NOW) },
        [GLINTS_ALL_ID_B]: { [globalPairKey]: iso(NOW) },
      },
    });
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A), stampedKeywordPost(GLINTS_ALL_ID_B)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 2 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      warnLines.some(
        (line) =>
          line === "glints all: target 2, actual 0, shortfall 2 (recent distinct, pending pairs)",
      ),
    );
    assert.ok(
      texts[0]?.includes(
        "Glints leg: ok — 1 surface(s) walked, 1 enriched of 2 candidates — all target 2 actual 0 shortfall 2",
      ),
    );
  });

  it("anonymous ok walk (no secret) reports nothing and forwards no target deps", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-anonymous.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: BASE_ENV,
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch(
        {
          posts: [stampedAllPost(GLINTS_ALL_ID_A)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        depsSeen,
      ),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.equal(run.judged, 1);
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(depsSeen[0]?.allTarget, undefined);
    assert.equal(depsSeen[0]?.recentCutoffMs, undefined);
    assert.ok(
      texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 1 enriched of 1 candidates"),
    );
    assert.ok(!texts[0]?.includes("all target"));
    const allLines = [...logs.mock.calls, ...warns.mock.calls].map((call) =>
      call.arguments.join(" "),
    );
    assert.ok(!allLines.some((line) => line.includes("glints all:")));
  });
});
