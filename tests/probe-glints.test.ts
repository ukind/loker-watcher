/**
 * Offline suite for the Glints transport spike (design 2026-12-05,
 * Slice 10): the read-only posture (the leg file lands in os.tmpdir()
 * scratch, the blocked alarm degrades to a warn line, the ok run writes
 * nothing), the no-surfaces gate (no browser launch), the ok path
 * through the production orchestration (the enrichment cap forwarded,
 * the leg detail resolved, the captures shared-ordinal), and the tagged
 * arms (blocked + all-faulted propagate; a raw fault propagates
 * untouched).
 *
 * The doubles mirror the walk harness's FakePage/FakeContext
 * (tests/glints-walk.test.ts): the origin page answers the evaluate
 * call with the scripted result; a DETAIL page answers goto with a 200
 * response whose text is the detail fixture (the enricher's
 * navigateDetail prefers the response body over the DOM
 * serialization).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  PROBE_ENRICHMENT_CAP,
  PROBE_LEG_PATH,
  isProbeNoSurfaces,
  runProbe,
} from "../scripts/probe-glints.js";
import type { WatcherConfig } from "../src/config-file.js";
import {
  type GlintsAllFaulted,
  type GlintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
} from "../src/fetch-glints.js";
import type { ContextLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import type { GlintsCaptureRecord } from "../src/glints-capture.js";
import { GLINTS_ORIGIN_URL } from "../src/glints-walk.js";

const here = dirname(fileURLToPath(import.meta.url));
const searchResponse = readFileSync(join(here, "fixture", "glints-search-response.json"), "utf8");
const detailPage = readFileSync(join(here, "fixture", "glints-detail-page.html"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The offline pacing: a pinned clock, a no-op sleep, a zero jitter draw. */
const offlinePacing = () => ({ now: () => NOW, sleepFn: async () => {}, rng: () => 0 });

/** The minimal valid WatcherConfig around the given glints surfaces. */
const configWithSurfaces = (...values: readonly string[]): WatcherConfig => ({
  keywords: ["react"],
  candidateTerms: [],
  negativeKeywords: [],
  surfaces: values.map((value) => ({ type: "glints", value })),
  platforms: { linkedin: false, threads: false, glints: true },
  recencyHours: 24,
  reasoningEffort: "low",
  scrollRounds: 0,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
});

/** One evaluate result the origin page answers with. */
type EvaluateResult = { status: number; body: string } | { error: Error } | null;

/**
 * One scripted PageLike double. The ORIGIN page answers the evaluate
 * call with the scripted result (the walk's primary arm); a DETAIL page
 * answers goto with a 200 response whose text is the detail fixture.
 */
class FakePage implements PageLike {
  public closed = false;
  public readonly evaluateScripts: string[] = [];
  public readonly gotoUrls: string[] = [];
  private readonly evaluateResult: EvaluateResult;
  private readonly detailHtml: string | undefined;
  private readonly gotoError: Error | undefined;

  constructor(
    evaluateResult: EvaluateResult = null,
    detailHtml: string | undefined = undefined,
    gotoError: Error | undefined = undefined,
  ) {
    this.evaluateResult = evaluateResult;
    this.detailHtml = detailHtml;
    this.gotoError = gotoError;
  }

  async goto(
    url: string,
    _options?: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<unknown> {
    this.gotoUrls.push(url);
    if (this.gotoError !== undefined) throw this.gotoError;
    if (this.detailHtml !== undefined) {
      return {
        url: () => url,
        status: () => 200,
        text: async () => this.detailHtml,
      };
    }
    return undefined;
  }

  on(_event: "response", _listener: (response: ResponseLike) => void): void {
    // The fallback arm's XHR never lands in this suite: the registration
    // is accepted and dropped (no listener is ever invoked).
  }

  async evaluate(script: string): Promise<unknown> {
    this.evaluateScripts.push(script);
    if (this.evaluateResult === null) return null;
    if ("error" in this.evaluateResult) throw this.evaluateResult.error;
    return { status: this.evaluateResult.status, body: this.evaluateResult.body };
  }

  url(): string {
    return GLINTS_ORIGIN_URL;
  }

  async waitForFunction(): Promise<void> {}

  async content(): Promise<string> {
    return this.detailHtml ?? "";
  }

  locator(): never {
    throw new Error("locator: the walk never queries the DOM");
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

  async close(): Promise<void> {
    this.closed = true;
  }
}

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});
async function tempDir(): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-probe-glints-"));
  return dir;
}

describe("constants", () => {
  it("the spike samples 3 detail pages — the hosted cap is 16 (src/glints-enrich.ts)", () => {
    assert.equal(PROBE_ENRICHMENT_CAP, 3);
  });

  it("the default leg file lands in os.tmpdir() scratch — never the committed state file", () => {
    assert.equal(PROBE_LEG_PATH, join(tmpdir(), "probe-glints-leg.json"));
    assert.notEqual(PROBE_LEG_PATH, "state/glints-leg.json");
  });
});

describe("entry guard", () => {
  it("importing the module stays side-effect free (no config load, no browser walk)", async () => {
    // The import above already ran the module top level: reaching this
    // test without a walk IS the pin (the probe-linkedin idiom).
    assert.equal(typeof runProbe, "function");
  });
});

describe("runProbe gates", () => {
  it("throws the local no-surfaces gate when the config lists zero glints surfaces — no browser launch", async () => {
    const built = { value: 0 };
    const config: WatcherConfig = {
      ...configWithSurfaces(),
      surfaces: [{ type: "tag", value: "hiring" }],
      platforms: { linkedin: false, threads: true, glints: false },
    };
    await assert.rejects(
      () =>
        runProbe({
          config,
          contextFactory: async () => {
            built.value += 1;
            throw new Error("the probe must not launch a browser");
          },
        }),
      (error: unknown) => {
        assert.ok(isProbeNoSurfaces(error));
        assert.match((error as Error).message, /no glints surface in watcher\.config\.json/);
        return true;
      },
    );
    assert.equal(built.value, 0);
  });
});

describe("runProbe pass path", () => {
  it("walks the configured glints surfaces through the production orchestration, forwards the enrichment cap, and resolves the leg detail", async (t) => {
    const log = t.mock.method(console, "log", console.log.bind(console));
    const records: GlintsCaptureRecord[] = [];
    const legPath = join(await tempDir(), "leg-ok.json");
    const originPage = new FakePage({ status: 200, body: searchResponse });
    const detailPages = [new FakePage(undefined, detailPage), new FakePage(undefined, detailPage)];
    const context = new FakeContext([originPage, ...detailPages]);
    const result = await runProbe({
      config: configWithSurfaces("react jakarta"),
      legPath,
      contextFactory: async () => context,
      captureSink: async (record: GlintsCaptureRecord) => {
        records.push(record);
      },
      enrichmentCap: 2,
      ...offlinePacing(),
    });
    // The cap forwarded: 3 candidates walked, the newest 2 enriched.
    assert.deepEqual(result, {
      postCount: 2,
      legDetail: "1 surface(s) walked, 2 enriched of 3 candidates",
      elapsedMs: 0,
    });
    // The verdict lines: the banner, the count + leg detail, the terminal.
    const lines = log.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /probe: glints walk — 1 surface\(s\), enrichment cap 2/.test(line)),
    );
    assert.ok(
      lines.some((line) =>
        /probe: 2 post\(s\) — 1 surface\(s\) walked, 2 enriched of 3 candidates/.test(line),
      ),
    );
    assert.ok(lines.some((line) => line === "probe: all checks passed"));
    // The read-only posture: an ok run writes NO leg file at all (the
    // file stays absent until the first blocked tick — the fetch's
    // change-gated flush).
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
    // The captures: 1 search body + 2 detail bodies, shared ordinals 1-3.
    assert.equal(records.length, 3);
    assert.equal(records[0]?.kind, "search");
    assert.equal(records[1]?.kind, "detail");
    assert.equal(records[2]?.kind, "detail");
    assert.deepEqual(
      records.map((record) => record.ordinal),
      [1, 2, 3],
    );
    // The walk closed every page and the context (the orchestration's
    // finally blocks).
    assert.ok(originPage.closed);
    assert.ok(detailPages.every((page) => page.closed));
    assert.ok(context.closed);
  });
});

describe("runProbe tagged arms", () => {
  it("propagates the blocked challenge and opens the episode bit in the scratch leg file — the alarm degrades to a warn line", async (t) => {
    const warn = t.mock.method(console, "warn", console.warn.bind(console));
    const legPath = join(await tempDir(), "leg-blocked.json");
    // The origin evaluate answers 403 (the challenge); the fallback
    // page's XHR never lands (the liveness window expires) — the walk's
    // blocked signature, through the orchestration's join.
    const originPage = new FakePage({
      status: 403,
      body: "<html><title>Just a moment...</title></html>",
    });
    const fallbackPage = new FakePage();
    const context = new FakeContext([originPage, fallbackPage]);
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("react jakarta"),
          legPath,
          contextFactory: async () => context,
          captureSink: async () => {},
          ...offlinePacing(),
        }),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match((error as GlintsBlocked).message, /no searchJobsV3 XHR within the/);
        return true;
      },
    );
    // The episode bit opened in the SCRATCH file (the read-only posture:
    // state/glints-leg.json is never the probe's target).
    const leg = JSON.parse(await readFile(legPath, "utf8")) as {
      version: number;
      blockedEpisodeOpen: boolean;
    };
    assert.equal(leg.version, 1);
    assert.equal(leg.blockedEpisodeOpen, true);
    // The alarm degraded to a warn line: the probe passes env: {}, so
    // resolveEmailConfig threw inside the best-effort catch — no email
    // can ever leave the probe.
    const warned = warn.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.match(warned, /email: glints blocked alarm not sent — /);
    assert.match(warned, /email: missing required environment variables/);
  });

  it("propagates the all-faulted gate and never touches the leg file — a faulted tick is not a recovery", async () => {
    const legPath = join(await tempDir(), "leg-faulted.json");
    // A 200 body with no embedded JSON — the shape-fault tripwire fires
    // per surface, the walk faults, the join throws the all-faulted gate
    // (1 of 1 surfaces).
    const originPage = new FakePage({ status: 200, body: "<html>not json</html>" });
    const context = new FakeContext([originPage]);
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("react jakarta"),
          legPath,
          contextFactory: async () => context,
          captureSink: async () => {},
          ...offlinePacing(),
        }),
      (error: unknown) => {
        assert.ok(isGlintsAllFaulted(error));
        assert.match((error as GlintsAllFaulted).message, /all 1 surface\(s\) faulted/);
        return true;
      },
    );
    // The leg file was NOT created: a faulted tick never flushes (a
    // different failure is not a recovery — the change-gated flush is a
    // no-op for a preserved bit).
    await assert.rejects(() => readFile(legPath, "utf8"), /ENOENT/);
  });

  it("propagates a raw fault untouched — the probe adds no floor terminal", async () => {
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("react jakarta"),
          contextFactory: async () => {
            throw new Error("browser launch failed");
          },
          ...offlinePacing(),
        }),
      /browser launch failed/,
    );
  });
});
