/**
 * Offline suite for the Glints leg's orchestration (design 2026-12-05,
 * Slice 7): the zero-surface guard (no browser, no leg file), the happy
 * path (the pooled surface walk, the cross-surface merge, the
 * newest-first enrichment, the stamp-at-slot-write, the ok leg line, the
 * shared pacing gate, the capture ordinal across the arms, the
 * under-return end-to-end), the origin navigation (the 403 challenge →
 * the blocked episode; the unanticipated fault's raw propagate), the
 * episode gate (one alarm per episode, the recovery, the
 * absent-until-blocked file policy, the unconditional flush), the join
 * (all-faulted, the partial-fault survivors, blocked-outranks-faulted),
 * the tagged-error re-exports (the D11 placement amendment), and the
 * pacing constants.
 *
 * Zero Playwright: ContextLike rides the fetch-threads.ts seam and every
 * page is a scripted double — the origin page answers the evaluate call
 * (the walk's primary arm), the fallback page's goto fires the scripted
 * XHRs into the listener the walk attached BEFORE the navigation, and
 * the enricher's detail pages answer the fixture document. Zero repo
 * writes: the capture sink is a recording closure, the leg file lives in
 * a mkdtemp dir, and the transport is a fake — no path outside the temp
 * dir is ever touched.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Transporter } from "nodemailer";
import type { GlintsSurface } from "../src/config-file.js";
import {
  type FetchGlintsDeps,
  fetchGlintsPosts,
  GLINTS_PACE_MAX_MS,
  GLINTS_PACE_MIN_MS,
  type GlintsAllFaulted,
  type GlintsBlocked,
  type GlintsFetchResult,
  glintsAllFaulted,
  glintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
} from "../src/fetch-glints.js";
import type { ContextLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import type { GlintsCaptureRecord } from "../src/glints-capture.js";
import type { GlintsLegFile } from "../src/glints-leg.js";
import { GLINTS_GRAPHQL_URL } from "../src/glints-parser.js";
import {
  GLINTS_ORIGIN_URL,
  glintsAllFaulted as walkGlintsAllFaulted,
  glintsBlocked as walkGlintsBlocked,
  isGlintsAllFaulted as walkIsGlintsAllFaulted,
  isGlintsBlocked as walkIsGlintsBlocked,
} from "../src/glints-walk.js";

const here = dirname(fileURLToPath(import.meta.url));
const searchResponse = readFileSync(join(here, "fixture", "glints-search-response.json"), "utf8");
const detailPage = readFileSync(join(here, "fixture", "glints-detail-page.html"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The fixture's candidate ids (cross-slice consistent with the parser suite). */
const ID_SENIOR = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";
const ID_BACKEND = "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f";
const ID_ANALYST = "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9";

const keyword = (value: string): GlintsSurface => ({ type: "glints", value });

/** One synthesized search body around a jobsInPage array (the parser suite's harness). */
const searchBody = (jobs: unknown[]): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore: false } } });

/** One full job row, with per-test overrides (the parser suite's harness). */
const fullRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: ID_SENIOR,
  title: "Senior Frontend Engineer",
  company: { name: "PT Example", brandName: "Example" },
  city: { name: "Jakarta" },
  salaries: [
    {
      salaryType: "SALARY",
      salaryMode: "MONTHLY",
      maxAmount: 7000000,
      minAmount: 5000000,
      CurrencyCode: "IDR",
    },
  ],
  createdAt: "2026-12-06T03:02:17.481345Z",
  ...overrides,
});

const seniorRow = (): Record<string, unknown> => fullRow();
const backendRow = (): Record<string, unknown> =>
  fullRow({
    id: ID_BACKEND,
    title: "Backend Engineer",
    company: { brandName: "Maju Bersama" },
    city: { name: "Bandung" },
    salaries: [],
    createdAt: "2026-12-06T02:45:00.000Z",
  });

/** One evaluate answer: a pair, a throw, or nothing (the "no result" case). */
type EvaluateAnswer = { status: number; body: string } | { error: Error } | null;

/** One scripted page: the origin page (evaluate answers + a goto response),
 *  a fallback page (the XHRs its goto fires), or a detail page (a goto
 *  response document the enricher parses). */
interface PageScript {
  /** The origin page's evaluate answers, in call order (one per surface's primary arm). */
  evaluates?: EvaluateAnswer[];
  /** XHRs the page's own goto fires at the response listener (the fallback arm). */
  xhrs?: ResponseLike[];
  /** The goto's response: the detail pages' document, the origin's status. */
  gotoResponse?: { status: number; body: string };
  /** A thrown navigation (the unanticipated-fault signature). */
  gotoError?: Error;
}

/** One scripted PageLike double (the walk-suite and enrich-suite shapes merged). */
class FakePage implements PageLike {
  public closed = false;
  public readonly gotoUrls: string[] = [];
  public readonly evaluateScripts: string[] = [];
  private evalIndex = 0;
  private listener: ((response: ResponseLike) => void) | undefined;
  private readonly script: PageScript;
  constructor(script: PageScript) {
    this.script = script;
  }
  async goto(
    url: string,
    _options?: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<unknown> {
    this.gotoUrls.push(url);
    if (this.script.gotoError !== undefined) throw this.script.gotoError;
    // The page's own XHRs fire during the load — the listener the walk
    // attached BEFORE the navigation receives them (the fallback arm).
    for (const response of this.script.xhrs ?? []) this.listener?.(response);
    const response = this.script.gotoResponse;
    if (response === undefined) return undefined;
    return {
      url: () => url,
      status: () => response.status,
      text: async () => response.body,
    } satisfies ResponseLike;
  }
  on(event: "response", listener: (response: ResponseLike) => void): void {
    if (event === "response") this.listener = listener;
  }
  async evaluate(script: string): Promise<unknown> {
    this.evaluateScripts.push(script);
    const answer = this.script.evaluates?.[this.evalIndex];
    this.evalIndex += 1;
    if (answer === undefined || answer === null) return null;
    if ("error" in answer) throw answer.error;
    return { status: answer.status, body: answer.body };
  }
  url(): string {
    return GLINTS_ORIGIN_URL;
  }
  async waitForFunction(): Promise<void> {}
  async content(): Promise<string> {
    const response = this.script.gotoResponse;
    return response !== undefined && this.gotoUrls.length > 0 ? response.body : "";
  }
  locator(): never {
    throw new Error("locator: the orchestration never queries the DOM");
  }
  async waitForTimeout(): Promise<void> {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

/** A scripted ContextLike: newPage() hands out the queued pages in order. */
class FakeContext implements ContextLike {
  public closed = false;
  public readonly pages: FakePage[] = [];
  private readonly queue: PageScript[];
  constructor(queue: readonly PageScript[]) {
    this.queue = [...queue];
  }
  async newPage(): Promise<PageLike> {
    const script = this.queue.shift();
    if (script === undefined) throw new Error("fake context: page queue exhausted");
    const page = new FakePage(script);
    this.pages.push(page);
    return page;
  }
  async addInitScript(): Promise<void> {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

/** One page-owned XHR the fallback page fires at the GraphQL endpoint. */
const _xhr = (status: number, body: string): ResponseLike => ({
  url: () => GLINTS_GRAPHQL_URL,
  status: () => status,
  text: async () => body,
});

/** The origin page script: the evaluate answers + a 200 origin navigation. */
const originPage = (evaluates: EvaluateAnswer[]): PageScript => ({
  evaluates,
  gotoResponse: { status: 200, body: "<html>origin</html>" },
});

/** N detail-page scripts answering the fixture document (the enricher's input). */
const detailPages = (count: number): PageScript[] =>
  Array.from({ length: count }, () => ({
    gotoResponse: { status: 200, body: detailPage },
  }));

/** The fixture's search body as an evaluate answer (the primary arm's 200). */
const fixtureAnswer = (): EvaluateAnswer => ({ status: 200, body: searchResponse });

/** A 200 body whose jobsInPage is missing — the schema-break signature. */
const shapeFaultAnswer = (): EvaluateAnswer => ({
  status: 200,
  body: JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }),
});

/** One paginated search body with an explicit hasMore (the authenticated all walk). */
const pagedBody = (jobs: unknown[], hasMore: boolean): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore } } });
const fetchJobId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const fetchRow = (n: number, createdAt: string): Record<string, unknown> => ({
  id: fetchJobId(n),
  title: `Job ${n}`,
  company: { name: "PT Example" },
  city: { name: "Jakarta" },
  salaries: [],
  createdAt,
});
const RECENT_CUTOFF = Date.UTC(2026, 11, 3, 3, 10, 0);
const SESSION_PATH = "session-storage-state.json";

interface FetchHarness {
  deps: FetchGlintsDeps;
  context: FakeContext;
  factoryCalls: number;
  records: GlintsCaptureRecord[];
  sleeps: number[];
  sent: { subject: string; text: string }[];
  legPath: string;
}

let dir: string | undefined;
let counter = 0;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

/** The harness: the scripted page queue, the recording oracles, and the deps. */
const harness = async (
  queue: readonly PageScript[],
  overrides: {
    transport?: Transporter;
    legFile?: string;
    deps?: Partial<FetchGlintsDeps>;
  } = {},
): Promise<FetchHarness> => {
  dir ??= await mkdtemp(join(tmpdir(), "lw-fetch-glints-"));
  counter += 1;
  const legPath = join(dir, `leg-${counter}.json`);
  if (overrides.legFile !== undefined) {
    await writeFile(legPath, overrides.legFile, "utf8");
  }
  const records: GlintsCaptureRecord[] = [];
  const sleeps: number[] = [];
  const sent: { subject: string; text: string }[] = [];
  const context = new FakeContext(queue);
  let factoryCalls = 0;
  const deps: FetchGlintsDeps = {
    contextFactory: async () => {
      factoryCalls += 1;
      return context;
    },
    env: { GMAIL_USER: "watcher@example.com", GMAIL_APP_PASSWORD: "pw" },
    transport:
      overrides.transport ??
      ({
        sendMail: async (o: { subject: string; text: string }) => {
          sent.push(o);
          return { messageId: "m-glints" };
        },
      } as unknown as Transporter),
    legPath,
    captureSink: async (record: GlintsCaptureRecord) => {
      records.push(record);
    },
    now: () => NOW,
    sleepFn: (ms: number) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    rng: () => 0.5,
    ...overrides.deps,
  };
  return { deps, context, factoryCalls, records, sleeps, sent, legPath };
};

const OPEN_LEG_FILE = JSON.stringify({ version: 1, blockedEpisodeOpen: true }, null, 2);

describe("the zero-surface guard", () => {
  it("never launches a browser and returns no leg — the empty-walk invariant (the linkedin-fetch precedent)", async () => {
    const { deps, factoryCalls, legPath } = await harness([]);
    const result = await fetchGlintsPosts([], deps);
    assert.deepEqual(result, { posts: [], leg: undefined });
    assert.equal(factoryCalls, 0);
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
  });
});

describe("the happy path", () => {
  it("walks the surfaces, enriches the newest candidates, and stamps at slot write (newest-first)", async () => {
    const { deps, context } = await harness([
      originPage([fixtureAnswer(), fixtureAnswer()]),
      ...detailPages(3),
    ]);
    const result: GlintsFetchResult = await fetchGlintsPosts(
      [keyword("react jakarta"), keyword("developer indonesia")],
      deps,
    );
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR, ID_BACKEND, ID_ANALYST],
    );
    // Both surfaces returned the same candidates: first-wins stamps the
    // FIRST surface (config order) — the stamp never fights the selection.
    for (const post of result.posts) {
      assert.deepEqual(post.surfaces, [{ type: "glints", value: "react jakarta" }]);
      assert.equal(post.platform, "glints");
    }
    assert.match(result.posts[0]?.text ?? "", /Senior Frontend Engineer — PT Example/);
    assert.match(result.posts[0]?.text ?? "", /Skills: React, TypeScript, Next.js/);
    assert.equal(context.pages.length, 4); // the origin page + 3 detail pages
    assert.ok(context.pages[0]?.closed); // the origin page closes with the walk
    assert.ok(context.closed); // ...and the context closes with the leg
  });

  it("the ok leg line names the walked surfaces, the enriched count, and the candidate count", async () => {
    const { deps } = await harness([
      originPage([fixtureAnswer(), fixtureAnswer()]),
      ...detailPages(3),
    ]);
    const result = await fetchGlintsPosts(
      [keyword("react jakarta"), keyword("developer indonesia")],
      deps,
    );
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "2 surface(s) walked, 3 enriched of 3 candidates",
    });
  });

  it("a zero-candidate surface is success — the leg line renders the zero counts (defb8af)", async () => {
    const { deps } = await harness([originPage([{ status: 200, body: searchBody([]) }])]);
    const result = await fetchGlintsPosts([keyword("all")], deps);
    assert.deepEqual(result.posts, []);
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "1 surface(s) walked, 0 enriched of 0 candidates",
    });
  });

  it("stamps a cross-surface candidate with the FIRST surface in config order (the first-wins winner)", async () => {
    const { deps } = await harness([
      originPage([
        { status: 200, body: searchBody([seniorRow()]) },
        { status: 200, body: searchBody([seniorRow(), backendRow()]) },
      ]),
      ...detailPages(2),
    ]);
    const result = await fetchGlintsPosts(
      [keyword("react jakarta"), keyword("developer indonesia")],
      deps,
    );
    const stamps = new Map(result.posts.map((post) => [post.id, post.surfaces?.[0]?.value]));
    assert.equal(stamps.get(ID_SENIOR), "react jakarta");
    assert.equal(stamps.get(ID_BACKEND), "developer indonesia");
  });

  it("the shared pacing gate spaces every network action: the origin, each surface's POST, each detail navigation", async () => {
    const { deps, sleeps } = await harness([
      originPage([fixtureAnswer(), fixtureAnswer()]),
      ...detailPages(3),
    ]);
    await fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps);
    // rng pinned at 0.5 → every draw is 10000ms; the cold gate's first call
    // (the origin) reserves at NOW and sleeps 0, so the recorded waits are
    // the cumulative 10000ms spacings (the reserve-before-sleep shape).
    assert.deepEqual(sleeps, [10000, 20000, 30000, 40000, 50000]);
  });

  it("the shared capture ordinal sequences the search bodies before the detail bodies", async () => {
    const { deps, records } = await harness([
      originPage([fixtureAnswer(), fixtureAnswer()]),
      ...detailPages(3),
    ]);
    await fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps);
    assert.deepEqual(
      records.map((record) => record.kind),
      ["search", "search", "detail", "detail", "detail"],
    );
    assert.deepEqual(
      records.map((record) => record.ordinal),
      [1, 2, 3, 4, 5],
    );
  });

  it("the under-return end-to-end: capped-out candidates mint nothing — never judged, never stamped", async () => {
    const { deps } = await harness([originPage([fixtureAnswer()]), ...detailPages(2)], {
      deps: { enrichmentCap: 2 },
    });
    const result = await fetchGlintsPosts([keyword("react jakarta")], deps);
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR, ID_BACKEND],
    );
    assert.ok(result.posts.every((post) => post.id !== ID_ANALYST));
  });
});

describe("the origin navigation (D2's one navigation per walk)", () => {
  it("a 403 origin blocks the leg: the alarm fires, the episode bit opens, the tagged GlintsBlocked rethrows, and no surface walks", async () => {
    const { deps, context, sent, legPath } = await harness([
      { gotoResponse: { status: 403, body: "<html><title>Just a moment...</title></html>" } },
    ]);
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match((error as GlintsBlocked).reason, /the origin navigation answered HTTP 403/);
        return true;
      },
    );
    assert.equal(context.pages.length, 1); // the origin page only — no surface walked
    assert.equal(context.pages[0]?.evaluateScripts.length, 0);
    assert.equal(sent.length, 1);
    assert.match(
      sent[0]?.subject ?? "",
      /Glints fetch leg blocked — run degrades to threads\+linkedin/,
    );
    assert.match(sent[0]?.text ?? "", /origin navigation answered HTTP 403/);
    const file = JSON.parse(await readFile(legPath, "utf8")) as GlintsLegFile;
    assert.deepEqual(file, { version: 1, blockedEpisodeOpen: true });
  });

  it("an unanticipated origin fault propagates raw — no alarm, no leg file (the caller's belt owns the degrade)", async () => {
    const { deps, sent, legPath } = await harness([{ gotoError: new Error("net::ERR_TIMED_OUT") }]);
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta")], deps),
      (error: unknown) => {
        assert.ok(!isGlintsBlocked(error));
        assert.ok(!isGlintsAllFaulted(error));
        assert.match((error as Error).message, /net::ERR_TIMED_OUT/);
        return true;
      },
    );
    assert.equal(sent.length, 0);
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
  });
});

describe("the episode gate (D5 — one alarm per episode)", () => {
  it("an open bit suppresses the alarm and the flush keeps it open", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const { deps, sent, legPath } = await harness(
      [{ gotoResponse: { status: 403, body: "<html>firewall</html>" } }],
      { legFile: OPEN_LEG_FILE },
    );
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta")], deps),
      (error: unknown) => isGlintsBlocked(error),
    );
    assert.equal(sent.length, 0);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /episode already open — alarm suppressed/.test(line)));
    const file = JSON.parse(await readFile(legPath, "utf8")) as GlintsLegFile;
    assert.deepEqual(file, { version: 1, blockedEpisodeOpen: true });
  });

  it("an ok tick closes an open episode (the recovery) and sends no alarm", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps, sent, legPath } = await harness(
      [originPage([fixtureAnswer()]), ...detailPages(3)],
      { legFile: OPEN_LEG_FILE },
    );
    const result = await fetchGlintsPosts([keyword("react jakarta")], deps);
    assert.equal(result.leg?.status, "ok");
    assert.equal(sent.length, 0);
    const file = JSON.parse(await readFile(legPath, "utf8")) as GlintsLegFile;
    assert.deepEqual(file, { version: 1, blockedEpisodeOpen: false });
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /glints leg recovered/.test(line)));
  });

  it("an ok tick with no leg file writes NOTHING — the file stays absent until the first blocked tick (the watch.yml guard)", async () => {
    const { deps, legPath } = await harness([originPage([fixtureAnswer()]), ...detailPages(3)]);
    await fetchGlintsPosts([keyword("react jakarta")], deps);
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
  });

  it("a faulted tick never opens the episode — no alarm, no file", async () => {
    const { deps, sent, legPath } = await harness([
      originPage([shapeFaultAnswer(), shapeFaultAnswer()]),
    ]);
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps),
      (error: unknown) => isGlintsAllFaulted(error),
    );
    assert.equal(sent.length, 0);
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
  });

  it("a failed alarm send still opens the bit — the unconditional flush (the judge-health accepted cost)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const { deps, legPath } = await harness(
      [{ gotoResponse: { status: 403, body: "<html>firewall</html>" } }],
      {
        transport: {
          sendMail: async () => {
            throw new Error("SMTP connection timeout");
          },
        } as unknown as Transporter,
      },
    );
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta")], deps),
      (error: unknown) => isGlintsBlocked(error),
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        /glints blocked alarm not sent — email: failed to send: SMTP connection timeout/.test(line),
      ),
    );
    const file = JSON.parse(await readFile(legPath, "utf8")) as GlintsLegFile;
    assert.deepEqual(file, { version: 1, blockedEpisodeOpen: true });
  });
});

describe("the join (D11)", () => {
  it("every surface faulted without a challenge throws the tagged GlintsAllFaulted — the schema-break signature", async () => {
    const { deps } = await harness([originPage([shapeFaultAnswer(), shapeFaultAnswer()])]);
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps),
      (error: unknown) => {
        assert.ok(isGlintsAllFaulted(error));
        assert.match((error as GlintsAllFaulted).message, /all 2 surface\(s\) faulted/);
        return true;
      },
    );
  });

  it("a partial fault publishes the survivors (the LinkedIn D13 precedent)", async () => {
    const { deps } = await harness([
      originPage([fixtureAnswer(), shapeFaultAnswer()]),
      ...detailPages(3),
    ]);
    const result = await fetchGlintsPosts(
      [keyword("react jakarta"), keyword("developer indonesia")],
      deps,
    );
    assert.equal(result.posts.length, 3);
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "1 surface(s) walked, 3 enriched of 3 candidates",
    });
  });

  it("blocked outranks faulted at the join — the challenge is the standing diagnosis", async () => {
    const { deps, context } = await harness([
      originPage([
        { status: 403, body: "<html>firewall</html>" },
        { error: new Error("evaluate boom") },
      ]),
      { xhrs: [] }, // the fallback page: no XHR lands — the challenge stands
    ]);
    await assert.rejects(
      () => fetchGlintsPosts([keyword("react jakarta"), keyword("developer indonesia")], deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match((error as GlintsBlocked).message, /no searchJobsV3 XHR within the/);
        return true;
      },
    );
    assert.equal(context.pages.length, 2); // the origin + the one fallback page
  });
});

describe("the tagged-error re-exports (the D11 placement amendment)", () => {
  it("the four symbols re-exported from fetch-glints are glints-walk's objects — one import for the probe", () => {
    assert.equal(isGlintsBlocked, walkIsGlintsBlocked);
    assert.equal(isGlintsAllFaulted, walkIsGlintsAllFaulted);
    assert.equal(glintsBlocked, walkGlintsBlocked);
    assert.equal(glintsAllFaulted, walkGlintsAllFaulted);
  });
});

describe("module constants (the pre-spike planning values, lesson 8)", () => {
  it("pins the pacing band on the repo's only measured profile (the LinkedIn 5-15s band)", () => {
    assert.equal(GLINTS_PACE_MIN_MS, 5_000);
    assert.equal(GLINTS_PACE_MAX_MS, 15_000);
  });
});
describe("the authenticated all walk (Slice 2 deps)", () => {
  const page = (rows: Record<string, unknown>[], hasMore: boolean): EvaluateAnswer => ({
    status: 200,
    body: pagedBody(rows, hasMore),
  });

  it("forwards the session path to the factory and returns pagination evidence", async () => {
    const h = await harness(
      [
        originPage([
          page(
            [fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:01:00.000Z")],
            true,
          ),
          page(
            [fetchRow(3, "2026-12-06T03:00:00.000Z"), fetchRow(4, "2026-12-06T02:59:00.000Z")],
            false,
          ),
        ]),
      ],
      { deps: { sessionStatePath: SESSION_PATH, allTarget: 3, recentCutoffMs: RECENT_CUTOFF } },
    );
    const seenPaths: (string | undefined)[] = [];
    h.deps.contextFactory = async (storageStatePath?: string) => {
      seenPaths.push(storageStatePath);
      return h.context;
    };
    const result = await fetchGlintsPosts([keyword("all")], h.deps);
    assert.deepEqual(seenPaths, [SESSION_PATH]);
    assert.deepEqual(result.allWalk, {
      target: 3,
      recentDistinct: 4,
      pages: 2,
      stopReason: "target",
    });
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [1, 2, 3, 4].map(fetchJobId),
    );
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "1 surface(s) walked, 0 enriched, 4 card-only of 4 candidates",
    });
    assert.equal(h.context.pages[0]?.evaluateScripts.length, 2);
    assert.equal(h.context.pages.length, 1);
  });

  it("absent session: target deps alone never paginate and no evidence rides (D8)", async () => {
    const h = await harness(
      [
        originPage([
          page(
            [fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:01:00.000Z")],
            true,
          ),
        ]),
        ...detailPages(2),
      ],
      { deps: { allTarget: 1, recentCutoffMs: RECENT_CUTOFF } },
    );
    const seenPaths: (string | undefined)[] = [];
    h.deps.contextFactory = async (storageStatePath?: string) => {
      seenPaths.push(storageStatePath);
      return h.context;
    };
    const result = await fetchGlintsPosts([keyword("all")], h.deps);
    assert.deepEqual(seenPaths, [undefined]);
    assert.equal(result.allWalk, undefined);
    assert.equal(h.context.pages[0]?.evaluateScripts.length, 1);
    assert.equal(result.posts.length, 2);
  });

  it("session without target/cutoff stays the single-page anonymous shape", async () => {
    const h = await harness(
      [originPage([page([fetchRow(1, "2026-12-06T03:02:00.000Z")], true)]), ...detailPages(1)],
      { deps: { sessionStatePath: SESSION_PATH } },
    );
    const result = await fetchGlintsPosts([keyword("all")], h.deps);
    assert.equal(result.allWalk, undefined);
    assert.equal(h.context.pages[0]?.evaluateScripts.length, 1);
  });
});
describe("the card cohort and sidecar (Slice 4)", () => {
  const ans = (rows: Record<string, unknown>[], hasMore: boolean): EvaluateAnswer => ({
    status: 200,
    body: pagedBody(rows, hasMore),
  });

  it("keyword+all overlap takes the detail path; all-only mints card-only; the sidecar rides pre-stamp membership", async () => {
    const h = await harness(
      [
        originPage([
          ans(
            [fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:00:00.000Z")],
            false,
          ),
          ans(
            [fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(3, "2026-12-06T03:03:00.000Z")],
            false,
          ),
        ]),
        ...detailPages(2),
      ],
      { deps: { sessionStatePath: SESSION_PATH, allTarget: 2, recentCutoffMs: RECENT_CUTOFF } },
    );
    const result = await fetchGlintsPosts([keyword("react jakarta"), keyword("all")], h.deps);
    assert.deepEqual(result.allWalk, {
      target: 2,
      recentDistinct: 2,
      pages: 1,
      stopReason: "target",
    });
    assert.deepEqual(result.allSurfaceIds, new Set([fetchJobId(1), fetchJobId(3)]));
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [3, 1, 2].map(fetchJobId),
    );
    const byId = new Map(result.posts.map((post) => [post.id, post]));
    assert.deepEqual(byId.get(fetchJobId(1))?.surfaces, [
      { type: "glints", value: "react jakarta" },
    ]);
    assert.deepEqual(byId.get(fetchJobId(3))?.surfaces, [{ type: "glints", value: "all" }]);
    assert.equal(
      byId.get(fetchJobId(3))?.text,
      "Job 3 — PT Example\nJakarta · Salary: Not Disclosed",
    );
    assert.match(byId.get(fetchJobId(1))?.text ?? "", /Skills:/);
    assert.equal(h.context.pages.length, 3);
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "2 surface(s) walked, 2 enriched, 1 card-only of 3 candidates",
    });
  });

  it("absent session: an all-only post still takes the detail path and no sidecar rides (D8)", async () => {
    const h = await harness(
      [
        originPage([
          ans(
            [fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:00:00.000Z")],
            true,
          ),
        ]),
        ...detailPages(2),
      ],
      { deps: { allTarget: 1, recentCutoffMs: RECENT_CUTOFF } },
    );
    const result = await fetchGlintsPosts([keyword("all")], h.deps);
    assert.equal(result.allSurfaceIds, undefined);
    assert.equal(result.allWalk, undefined);
    assert.equal(result.posts.length, 2);
    assert.match(result.posts[0]?.text ?? "", /Skills:/);
    assert.equal(h.context.pages.length, 3);
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "1 surface(s) walked, 2 enriched of 2 candidates",
    });
  });

  it("a faulted all surface with a surviving keyword publishes no sidecar (unknown, never zero)", async () => {
    const h = await harness(
      [
        originPage([
          { error: new Error("evaluate exploded") },
          { status: 200, body: searchBody([seniorRow()]) },
        ]),
        ...detailPages(1),
      ],
      { deps: { sessionStatePath: SESSION_PATH, allTarget: 5, recentCutoffMs: RECENT_CUTOFF } },
    );
    const result = await fetchGlintsPosts([keyword("all"), keyword("react jakarta")], h.deps);
    assert.equal(result.allSurfaceIds, undefined);
    assert.equal(result.allWalk, undefined);
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR],
    );
    assert.deepEqual(result.posts[0]?.surfaces, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(result.leg, {
      status: "ok",
      detail: "1 surface(s) walked, 1 enriched of 1 candidates",
    });
  });
});
