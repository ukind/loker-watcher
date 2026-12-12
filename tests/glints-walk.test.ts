/**
 * Offline suite for the Glints surface walk (design 2026-12-05, Slice 6):
 * the explore-URL builder (the keyword query + the reserved "all" shape),
 * the evaluate body/script builders (the same-origin POST payload), the
 * evaluate arm (the candidate parse, empty-is-success, the shape fault,
 * the plain faults, the capture record), the explore-capture fallback arm
 * (the challenge recovery, the liveness window, the challenge-standing
 * outcomes, the graphql-op filter, the page teardown), the tagged errors,
 * and the pacing seam (D7).
 *
 * Zero Playwright: ContextLike rides the fetch-threads.ts seam and every
 * page is a scripted double — the origin page answers the evaluate call,
 * and the fallback page's goto fires the scripted XHRs into the listener
 * the walk attaches BEFORE the navigation (the fetch-threads XHR-capture
 * idiom). Zero repo writes: the capture sink is a recording closure; no
 * sink path ever touches disk.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { GlintsSurface } from "../src/config-file.js";
import type { ContextLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import { CAPTURE_SCHEMA_VERSION, type GlintsCaptureRecord } from "../src/glints-capture.js";
import type { GlintsPacingGate } from "../src/glints-enrich.js";
import {
  AUTHENTICATED_SEARCH_PAGE_SIZE,
  buildSearchJobsVariables,
  GLINTS_GRAPHQL_URL,
  SEARCH_JOBS_QUERY,
} from "../src/glints-parser.js";
import {
  AUTHENTICATED_ALL_MAX_PAGES,
  buildExploreUrl,
  buildSearchEvaluateScript,
  buildSearchRequestBody,
  FALLBACK_LIVENESS_MS,
  GLINTS_ORIGIN_URL,
  type GlintsBlocked,
  glintsAllFaulted,
  glintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
  type WalkGlintsDeps,
  walkGlintsSurface,
} from "../src/glints-walk.js";

const here = dirname(fileURLToPath(import.meta.url));
const searchResponse = readFileSync(join(here, "fixture", "glints-search-response.json"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The fixture's candidate ids (cross-slice consistent with the parser suite). */
const CANDIDATE_IDS = [
  "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
  "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f",
  "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9",
];

const keyword = (value: string): GlintsSurface => ({ type: "glints", value });

/** One synthesized search body around a jobsInPage array (the parser suite's harness). */
const searchBody = (jobs: unknown[]): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore: false } } });

/** NOW minus 72h — the recencyHours=72 cutoff the pagination deps carry. */
const RECENT_CUTOFF = Date.UTC(2026, 11, 3, 3, 10, 0);
const RECENT_AT = "2026-12-06T03:02:17.481345Z";
const OLD_AT = "2026-11-01T03:02:17.000Z";
const jobId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jobRow = (n: number, createdAt: string): Record<string, unknown> => ({
  id: jobId(n),
  title: `Job ${n}`,
  company: { name: "PT Example" },
  city: { name: "Jakarta" },
  salaries: [],
  createdAt,
});
const pagedBody = (jobs: unknown[], hasMore: boolean): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore } } });
const pageAnswer = (jobs: unknown[], hasMore: boolean): EvaluateResult => ({
  status: 200,
  body: pagedBody(jobs, hasMore),
});

/** One evaluate result the origin page answers with: a pair, a throw, or nothing. */
type EvaluateResult = { status: number; body: string } | { error: Error } | null;

/**
 * One scripted PageLike double: the origin page answers the evaluate call
 * with the scripted result; the fallback page's goto fires the scripted
 * XHRs at the listener the walk attached BEFORE the navigation (the
 * page's own request machinery, simulated).
 */
class FakePage implements PageLike {
  public closed = false;
  public readonly evaluateScripts: string[] = [];
  public readonly gotoUrls: string[] = [];
  private readonly evaluateResult: EvaluateResult;
  private readonly evaluateQueue: readonly EvaluateResult[];
  private evaluateIndex = 0;
  private readonly xhrs: readonly ResponseLike[];
  private readonly gotoError: Error | undefined;
  private listener: ((response: ResponseLike) => void) | undefined;
  constructor(
    evaluateResult: EvaluateResult,
    xhrs: readonly ResponseLike[] = [],
    gotoError?: Error,
    evaluateQueue: readonly EvaluateResult[] = [],
  ) {
    this.evaluateResult = evaluateResult;
    this.xhrs = xhrs;
    this.gotoError = gotoError;
    this.evaluateQueue = evaluateQueue;
  }
  async goto(
    url: string,
    _options?: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<unknown> {
    this.gotoUrls.push(url);
    if (this.gotoError !== undefined) throw this.gotoError;
    // The page's own XHRs fire during the load — the listener the walk
    // attached BEFORE the navigation receives them here (the fallback arm).
    for (const response of this.xhrs) this.listener?.(response);
    return undefined;
  }
  on(event: "response", listener: (response: ResponseLike) => void): void {
    if (event === "response") this.listener = listener;
  }
  async evaluate(script: string): Promise<unknown> {
    this.evaluateScripts.push(script);
    let result: EvaluateResult = this.evaluateResult;
    if (this.evaluateIndex < this.evaluateQueue.length) {
      result = this.evaluateQueue[this.evaluateIndex] ?? this.evaluateResult;
    }
    this.evaluateIndex += 1;
    if (result === null) return null;
    if ("error" in result) throw result.error;
    return { status: result.status, body: result.body };
  }
  url(): string {
    return GLINTS_ORIGIN_URL;
  }
  async waitForFunction(): Promise<void> {}
  async content(): Promise<string> {
    return "";
  }
  locator(): never {
    throw new Error("locator: the walk never queries the DOM");
  }
  async waitForTimeout(): Promise<void> {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

/** A scripted ContextLike: newPage() hands out the queued fallback pages in order. */
class FakeContext implements ContextLike {
  public readonly pages: FakePage[] = [];
  private readonly queue: FakePage[];
  constructor(pages: readonly FakePage[] = []) {
    this.queue = [...pages];
  }
  async newPage(): Promise<PageLike> {
    const page = this.queue.shift();
    if (page === undefined) throw new Error("fake context: page queue exhausted");
    this.pages.push(page);
    return page;
  }
  async addInitScript(): Promise<void> {}
  async close(): Promise<void> {}
}

/** One page-owned XHR the fallback page fires at its target endpoint. */
const xhr = (status: number, body: string): ResponseLike => ({
  url: () => GLINTS_GRAPHQL_URL,
  status: () => status,
  text: async () => body,
});

/** A counting no-op gate — pins the pacing seam without sleeping. */
const countingGate = (): GlintsPacingGate & { calls: number } => {
  const gate: GlintsPacingGate & { calls: number } = {
    calls: 0,
    wait: async (): Promise<void> => {
      gate.calls += 1;
    },
  };
  return gate;
};

/** The harness: the origin page, the fallback page, the deps, and the doubles' oracles. */
interface WalkHarness {
  context: FakeContext;
  originPage: FakePage;
  deps: WalkGlintsDeps;
  gate: GlintsPacingGate & { calls: number };
  records: GlintsCaptureRecord[];
}

const harness = (
  overrides: {
    originEvaluate?: EvaluateResult | null;
    originEvaluateQueue?: readonly EvaluateResult[];
    fallbackXhrs?: readonly ResponseLike[];
    fallbackGotoError?: Error;
    deps?: Partial<WalkGlintsDeps>;
  } = {},
): WalkHarness => {
  const gate = countingGate();
  const records: GlintsCaptureRecord[] = [];
  // `??` would swallow an explicit null (the "no result" evaluate case) —
  // only an UNSET override takes the default.
  const originEvaluate: EvaluateResult =
    overrides.originEvaluate !== undefined
      ? overrides.originEvaluate
      : { status: 200, body: searchResponse };
  const originPage = new FakePage(
    originEvaluate,
    [],
    undefined,
    overrides.originEvaluateQueue ?? [],
  );
  const fallbackPage =
    overrides.fallbackGotoError !== undefined
      ? new FakePage(null, [], overrides.fallbackGotoError)
      : new FakePage(null, overrides.fallbackXhrs ?? []);
  const context = new FakeContext([fallbackPage]);
  const deps: WalkGlintsDeps = {
    gate,
    captureSink: async (record: GlintsCaptureRecord) => {
      records.push(record);
    },
    captureOrdinal: { value: 0 },
    nowFn: () => NOW,
    ...overrides.deps,
  };
  return { context, originPage, deps, gate, records };
};

describe("buildExploreUrl", () => {
  it("builds the keyword explore URL: the encoded keyword plus the LATEST sort (the robots departure)", () => {
    assert.equal(
      buildExploreUrl(keyword("react jakarta")),
      "https://glints.com/id/opportunities/jobs/explore?keyword=react%20jakarta&sortBy=LATEST",
    );
  });

  it("encodes special characters in the keyword", () => {
    assert.equal(
      buildExploreUrl(keyword("c++ / jakarta")),
      "https://glints.com/id/opportunities/jobs/explore?keyword=c%2B%2B%20%2F%20jakarta&sortBy=LATEST",
    );
  });

  it("drops the keyword for the reserved 'all' value (D6's main-board query)", () => {
    assert.equal(
      buildExploreUrl(keyword("all")),
      "https://glints.com/id/opportunities/jobs/explore?sortBy=LATEST",
    );
  });
});

describe("buildSearchRequestBody + buildSearchEvaluateScript", () => {
  it("builds the POST body: the operationName beside the query and the surface's variables", () => {
    assert.deepEqual(JSON.parse(buildSearchRequestBody(keyword("all"))), {
      operationName: "searchJobsV3",
      query: SEARCH_JOBS_QUERY,
      variables: buildSearchJobsVariables(keyword("all")),
    });
  });

  it("builds a same-origin POST script: the endpoint, the json content-type, the serialized body, the session cookies, the abort timeout", () => {
    const body = buildSearchRequestBody(keyword("react jakarta"));
    const script = buildSearchEvaluateScript(body);
    assert.ok(script.includes(`fetch(${JSON.stringify(GLINTS_GRAPHQL_URL)}`));
    assert.ok(script.includes('method: "POST"'));
    assert.ok(script.includes('"content-type": "application/json"'));
    assert.ok(script.includes(JSON.stringify(body)));
    assert.ok(script.includes('credentials: "include"'));
    assert.ok(script.includes("AbortSignal.timeout"));
  });
});

describe("walkGlintsSurface — the evaluate arm", () => {
  it("parses the search payload's candidates from the origin page's evaluate response", async () => {
    const { context, originPage, deps } = harness();
    const candidates = (
      await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps)
    ).candidates;
    assert.deepEqual(
      candidates.map((candidate) => candidate.id),
      CANDIDATE_IDS,
    );
    assert.equal(originPage.evaluateScripts.length, 1);
    assert.equal(context.pages.length, 0); // no new page — the evaluate arm rides the origin page
  });

  it("treats an empty jobsInPage as success — zero candidates, never a fault (defb8af)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 200, body: searchBody([]) },
    });
    const candidates = (await walkGlintsSurface(context, originPage, keyword("all"), deps))
      .candidates;
    assert.deepEqual(candidates, []);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /OK —/.test(entry));
    assert.match(line ?? "", /fetch: glints\/all OK — 0 candidate\(s\) via evaluate/);
  });

  it("throws a plain fault naming the shape break when jobsInPage is missing (the schema-break signature)", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: {
        status: 200,
        body: JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }),
      },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta shape fault — data\.searchJobsV3\.jobsInPage missing/,
    );
  });

  it("throws a plain fault naming the HTTP status on a non-200 that is not the 403 challenge", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 500, body: "Internal Server Error" },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta evaluate fault — HTTP 500/,
    );
  });

  it("throws a plain fault when the evaluate call throws (the timeout/net-error signature)", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { error: new Error("net::ERR_TIMED_OUT") },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /evaluate fault — the evaluate call threw — net::ERR_TIMED_OUT/,
    );
  });

  it("throws a plain fault when the evaluate call returns no {status, body} pair", async () => {
    const { context, originPage, deps } = harness({ originEvaluate: null });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /evaluate fault — the evaluate call returned no \{status, body\} pair/,
    );
  });

  it("captures the primary body: kind search, the GraphQL URL, the shared ordinal, the label", async () => {
    const { context, originPage, deps, records } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records.length, 1);
    assert.deepEqual(records[0], {
      schemaVersion: CAPTURE_SCHEMA_VERSION,
      capturedAt: new Date(NOW).toISOString(),
      label: "glints/react jakarta",
      ordinal: 1,
      kind: "search",
      url: GLINTS_GRAPHQL_URL,
      status: 200,
      body: searchResponse,
    });
  });

  it("the ordinal rides the SHARED counter — a walk-side base joins the sequence (the D7/D8 rule)", async () => {
    const { context, originPage, deps, records } = harness({
      deps: { captureOrdinal: { value: 41 } },
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records[0]?.ordinal, 42);
  });

  it("no sink captures nothing and the walk still returns the candidates", async () => {
    const { context, originPage, deps, records } = harness({ deps: { captureSink: undefined } });
    const candidates = (
      await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps)
    ).candidates;
    assert.equal(records.length, 0);
    assert.equal(candidates.length, 3);
  });

  it("awaits the gate once for the primary call — the shared pacing seam (D7)", async () => {
    const { context, originPage, deps, gate } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(gate.calls, 1);
  });

  it("the label override rides the capture record", async () => {
    const { context, originPage, deps, records } = harness({ deps: { label: "glints/custom" } });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records[0]?.label, "glints/custom");
  });

  it("logs the OK line naming the candidate count and the arm (the one stable log oracle)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /OK —/.test(entry));
    assert.match(line ?? "", /fetch: glints\/react jakarta OK — 3 candidate\(s\) via evaluate/);
  });
});

describe("walkGlintsSurface — the explore-capture fallback arm", () => {
  it("recovers through the page's own XHR: the 403 challenge, then the fallback's 200 searchJobsV3 body", async () => {
    const { context, originPage, deps, gate } = harness({
      originEvaluate: { status: 403, body: "<html><title>Just a moment...</title></html>" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    const candidates = (
      await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps)
    ).candidates;
    assert.deepEqual(
      candidates.map((candidate) => candidate.id),
      CANDIDATE_IDS,
    );
    assert.equal(gate.calls, 2); // the primary POST + the fallback navigation
    assert.equal(context.pages.length, 1); // one fallback page opened
    assert.ok(context.pages[0]?.closed); // ...and closed
    assert.equal(context.pages[0]?.gotoUrls[0], buildExploreUrl(keyword("react jakarta")));
    assert.ok(!originPage.closed); // the origin page is the orchestration's — never closed here
  });

  it("captures both bodies: the challenged primary (kind search) and the recovered fallback (kind fallback — the robots departure, leg-visible)", async () => {
    const { context, originPage, deps, records } = harness({
      originEvaluate: { status: 403, body: "<html>firewall</html>" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records.length, 2);
    assert.equal(records[0]?.kind, "search");
    assert.equal(records[0]?.status, 403);
    assert.equal(records[0]?.ordinal, 1);
    assert.equal(records[1]?.kind, "fallback");
    assert.equal(records[1]?.status, 200);
    assert.equal(records[1]?.body, searchResponse);
    assert.equal(records[1]?.ordinal, 2); // the shared ordinal continues across the arms
  });

  it("throws GlintsBlocked when the page's own XHR answers 403 — the challenge stands", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(403, "<html>firewall</html>")],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          /HTTP 403 on the page's own searchJobsV3 XHR/,
        );
        return true;
      },
    );
  });

  it("throws GlintsBlocked when no searchJobsV3 XHR lands within the liveness window", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          new RegExp(`no searchJobsV3 XHR within the ${FALLBACK_LIVENESS_MS}ms liveness window`),
        );
        return true;
      },
    );
  });

  it("throws GlintsBlocked when the fallback navigation itself faulted — the challenge is the standing diagnosis", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackGotoError: new Error("net::ERR_TIMED_OUT"),
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          /the fallback navigation faulted — net::ERR_TIMED_OUT/,
        );
        return true;
      },
    );
  });

  it("ignores a 200 graphql body from a different operation — the window keeps waiting, the challenge stands", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, JSON.stringify({ data: { trackEvent: { ok: true } } }))],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /no searchJobsV3 XHR within the/,
    );
  });

  it("throws a plain fault when the fallback's 200 body shape-faults — the schema break overrides the challenge", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }))],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta shape fault — data\.searchJobsV3\.jobsInPage missing/,
    );
  });

  it("the fallback page closes on every path — even when the walk throws", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [],
    });
    await assert.rejects(() =>
      walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
    );
    assert.equal(context.pages.length, 1);
    assert.ok(context.pages[0]?.closed);
  });

  it("logs the fallback OK line naming the arm and the robots departure", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /via fallback/.test(entry));
    assert.match(
      line ?? "",
      /fetch: glints\/react jakarta OK — 3 candidate\(s\) via fallback \(the robots departure\)/,
    );
  });
});

describe("the tagged errors (the linkedin-context.ts idiom)", () => {
  it("glintsBlocked carries the name and the reason; the guard tells it from a plain Error", () => {
    const error = glintsBlocked("HTTP 403 — the firewall page");
    assert.equal(error.name, "GlintsBlocked");
    assert.equal(error.reason, "HTTP 403 — the firewall page");
    assert.match(error.message, /glints-walk: blocked — HTTP 403/);
    assert.ok(isGlintsBlocked(error));
    assert.ok(!isGlintsBlocked(new Error("plain")));
  });

  it("glintsAllFaulted carries the name and the faulted count; the guard tells it from GlintsBlocked", () => {
    const error = glintsAllFaulted(6);
    assert.equal(error.name, "GlintsAllFaulted");
    assert.equal(error.faulted, 6);
    assert.match(error.message, /all 6 surface\(s\) faulted — nothing fetched/);
    assert.ok(isGlintsAllFaulted(error));
    assert.ok(!isGlintsAllFaulted(glintsBlocked("x")));
  });
});

describe("module constants (the pre-spike planning values, lesson 8)", () => {
  it("pins the origin URL on the allowed main board (D2's one navigation per walk)", () => {
    assert.equal(GLINTS_ORIGIN_URL, "https://glints.com/id/lowongan-kerja");
  });

  it("pins the fallback liveness window", () => {
    assert.equal(FALLBACK_LIVENESS_MS, 30_000);
  });
});

describe("walkGlintsSurface — the authenticated all pagination", () => {
  const paginated = { allTarget: 5, recentCutoffMs: RECENT_CUTOFF };

  it("paginates at pageSize 50 until the recent-distinct target, per-page gate and capture", async () => {
    const { context, originPage, deps, gate, records } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT), jobRow(2, RECENT_AT), jobRow(3, RECENT_AT)], true),
        pageAnswer([jobRow(4, RECENT_AT), jobRow(5, RECENT_AT), jobRow(6, RECENT_AT)], true),
      ],
      deps: paginated,
    });
    const walked = await walkGlintsSurface(context, originPage, keyword("all"), deps);
    assert.deepEqual(
      walked.candidates.map((c) => c.id),
      [1, 2, 3, 4, 5, 6].map(jobId),
    );
    assert.deepEqual(walked.pagination, {
      target: 5,
      recentDistinct: 6,
      pages: 2,
      stopReason: "target",
    });
    assert.equal(originPage.evaluateScripts.length, 2);
    assert.ok(
      originPage.evaluateScripts[0]?.includes(
        JSON.stringify(buildSearchRequestBody(keyword("all"), 1, AUTHENTICATED_SEARCH_PAGE_SIZE)),
      ),
    );
    assert.ok(
      originPage.evaluateScripts[1]?.includes(
        JSON.stringify(buildSearchRequestBody(keyword("all"), 2, AUTHENTICATED_SEARCH_PAGE_SIZE)),
      ),
    );
    assert.equal(gate.calls, 2);
    assert.deepEqual(
      records.map((r) => r.ordinal),
      [1, 2],
    );
  });

  it("stops on hasMore false before the target", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [pageAnswer([jobRow(1, RECENT_AT), jobRow(2, RECENT_AT)], false)],
      deps: { allTarget: 100, recentCutoffMs: RECENT_CUTOFF },
    });
    const context = new FakeContext([]);
    const walked = await walkGlintsSurface(context, originPage, keyword("all"), deps);
    assert.equal(walked.candidates.length, 2);
    assert.deepEqual(walked.pagination, {
      target: 100,
      recentDistinct: 2,
      pages: 1,
      stopReason: "hasMore-exhausted",
    });
    assert.equal(originPage.evaluateScripts.length, 1);
  });

  it("stops after 3 consecutive dry pages (recent gain < 2)", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT)], true),
        pageAnswer([jobRow(2, OLD_AT)], true),
        pageAnswer([jobRow(3, OLD_AT)], true),
        pageAnswer([jobRow(4, OLD_AT)], true),
      ],
      deps: { allTarget: 100, recentCutoffMs: RECENT_CUTOFF },
    });
    const walked = await walkGlintsSurface(new FakeContext([]), originPage, keyword("all"), deps);
    assert.deepEqual(walked.pagination, {
      target: 100,
      recentDistinct: 1,
      pages: 3,
      stopReason: "dry",
    });
    assert.equal(originPage.evaluateScripts.length, 3);
  });

  it("a page gaining >= 2 recent resets the dry counter", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT)], true),
        pageAnswer([jobRow(2, RECENT_AT), jobRow(3, RECENT_AT)], true),
        pageAnswer([jobRow(4, OLD_AT)], true),
        pageAnswer([jobRow(5, OLD_AT)], true),
        pageAnswer([jobRow(6, OLD_AT)], false),
      ],
      deps: { allTarget: 100, recentCutoffMs: RECENT_CUTOFF },
    });
    const walked = await walkGlintsSurface(new FakeContext([]), originPage, keyword("all"), deps);
    assert.deepEqual(walked.pagination, {
      target: 100,
      recentDistinct: 3,
      pages: 5,
      stopReason: "hasMore-exhausted",
    });
  });

  it("stops at the page ceiling while pages keep gaining", async () => {
    const queue = Array.from({ length: AUTHENTICATED_ALL_MAX_PAGES }, (_, p) =>
      pageAnswer([jobRow(2 * p + 1, RECENT_AT), jobRow(2 * p + 2, RECENT_AT)], true),
    );
    const { originPage, deps } = harness({
      originEvaluateQueue: queue,
      deps: { allTarget: 10_000, recentCutoffMs: RECENT_CUTOFF },
    });
    const walked = await walkGlintsSurface(new FakeContext([]), originPage, keyword("all"), deps);
    assert.equal(walked.candidates.length, AUTHENTICATED_ALL_MAX_PAGES * 2);
    assert.equal(walked.pagination?.stopReason, "page-ceiling");
    assert.equal(walked.pagination?.pages, AUTHENTICATED_ALL_MAX_PAGES);
    assert.equal(originPage.evaluateScripts.length, AUTHENTICATED_ALL_MAX_PAGES);
  });

  it("duplicate ids across pages count once toward the recent-distinct proxy", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT), jobRow(2, RECENT_AT)], true),
        pageAnswer([jobRow(2, RECENT_AT), jobRow(3, RECENT_AT)], true),
      ],
      deps: { allTarget: 3, recentCutoffMs: RECENT_CUTOFF },
    });
    const walked = await walkGlintsSurface(new FakeContext([]), originPage, keyword("all"), deps);
    assert.equal(walked.candidates.length, 3);
    assert.deepEqual(walked.pagination, {
      target: 3,
      recentDistinct: 3,
      pages: 2,
      stopReason: "target",
    });
  });

  it("keyword surfaces and incomplete dep pairs never paginate", async () => {
    const keywordHarness = harness({
      originEvaluateQueue: [pageAnswer([jobRow(1, RECENT_AT)], true)],
      deps: paginated,
    });
    const keywordWalked = await walkGlintsSurface(
      new FakeContext([]),
      keywordHarness.originPage,
      keyword("react jakarta"),
      keywordHarness.deps,
    );
    assert.equal(keywordWalked.pagination, undefined);
    assert.equal(keywordHarness.originPage.evaluateScripts.length, 1);
    const noCutoff = harness({
      originEvaluateQueue: [pageAnswer([jobRow(1, RECENT_AT)], true)],
      deps: { allTarget: 5 },
    });
    const noCutoffWalked = await walkGlintsSurface(
      new FakeContext([]),
      noCutoff.originPage,
      keyword("all"),
      noCutoff.deps,
    );
    assert.equal(noCutoffWalked.pagination, undefined);
    assert.equal(noCutoff.originPage.evaluateScripts.length, 1);
  });

  it("a 403 mid-pagination merges the fallback recovery into the accumulated set", async () => {
    const { context, originPage, deps } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT), jobRow(2, RECENT_AT), jobRow(3, RECENT_AT)], true),
        { status: 403, body: "challenge" },
      ],
      fallbackXhrs: [xhr(200, searchResponse)],
      deps: { allTarget: 100, recentCutoffMs: RECENT_CUTOFF },
    });
    const walked = await walkGlintsSurface(context, originPage, keyword("all"), deps);
    assert.deepEqual(
      walked.candidates.map((c) => c.id),
      [...[1, 2, 3].map(jobId), ...CANDIDATE_IDS],
    );
    assert.deepEqual(walked.pagination, {
      target: 100,
      recentDistinct: 6,
      pages: 2,
      stopReason: "fallback",
    });
  });

  it("a shape fault on a later page throws the plain schema-break fault", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [
        pageAnswer([jobRow(1, RECENT_AT)], true),
        { status: 200, body: JSON.stringify({ data: { searchJobsV3: { hasMore: true } } }) },
      ],
      deps: paginated,
    });
    await assert.rejects(
      () => walkGlintsSurface(new FakeContext([]), originPage, keyword("all"), deps),
      /shape fault — data\.searchJobsV3\.jobsInPage missing/,
    );
  });

  it("pins the authenticated all page ceiling at the developer-chosen 16 (measured bound 12 + headroom)", () => {
    assert.equal(AUTHENTICATED_ALL_MAX_PAGES, 16);
  });
});
