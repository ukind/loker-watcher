/**
 * Offline suite for scripts/replay-glints.ts (design 2026-12-05,
 * Slice 11; D8's mirrored pair): the entry-guard import pin, the
 * zero-argv gate, the envelope gates (an unreadable session directory,
 * a file where a session directory belongs, a non-record JSON, an
 * unsupported schemaVersion), the pure per-kind analysis, the printed
 * evidence lines (the search candidates, the fallback kind, the detail
 * JobPosting facts, the no-block degradation, the shape fault, the
 * challenge-recovery pair), the session layout the sink writes
 * (filename-lexical order, the empty-session no-op, the production-sink
 * round-trip), the verdict tallies, and the multi-session order —
 * against synthetic captures built from the parser fixtures
 * (cross-slice consistent with the glints suites). One round-trip
 * case drives the PRODUCTION sink: the replay reads the exact session
 * layout makeGlintsCaptureSink writes. Files live in OS temp only
 * (mkdtemp + one after) — the repo tree is never touched.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import {
  analyzeRecord,
  type BodyAnalysis,
  isReplayNoInput,
  REPLAY_NO_INPUT,
  runReplay,
} from "../scripts/replay-glints.js";
import {
  CAPTURE_SCHEMA_VERSION,
  type GlintsCaptureRecord,
  makeGlintsCaptureSink,
} from "../src/glints-capture.js";

const here = dirname(fileURLToPath(import.meta.url));
const searchResponse = readFileSync(join(here, "fixture", "glints-search-response.json"), "utf8");
const detailPage = readFileSync(join(here, "fixture", "glints-detail-page.html"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The GraphQL endpoint (the search/fallback records' URL). */
const GRAPHQL_URL = "https://glints.com/api/v2-alc/graphql";

/** The fixture's senior job id (cross-suite consistent). */
const ID_SENIOR = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";

/** The detail-page URL (the detail records' URL). */
const DETAIL_URL = `https://glints.com/id/opportunities/jobs/${ID_SENIOR}`;

/** One capture record; the default is the evaluate arm's search body. */
const record = (overrides: Partial<GlintsCaptureRecord> = {}): GlintsCaptureRecord => ({
  schemaVersion: CAPTURE_SCHEMA_VERSION,
  capturedAt: new Date(NOW).toISOString(),
  label: "glints/react jakarta",
  ordinal: 1,
  kind: "search",
  url: GRAPHQL_URL,
  status: 200,
  body: searchResponse,
  ...overrides,
});

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

let seq = 0;

/** Write one session directory of capture files (padded-ordinal names); returns the session path. */
async function writeSession(records: readonly GlintsCaptureRecord[]): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
  seq += 1;
  const session = join(dir, `session-${seq}`);
  await mkdir(session);
  for (const rec of records) {
    await writeFile(
      join(session, `${String(rec.ordinal).padStart(3, "0")}.json`),
      `${JSON.stringify(rec)}\n`,
      "utf8",
    );
  }
  return session;
}

/** Write + replay one session; returns the analyses in arrival order. */
async function replaySession(records: readonly GlintsCaptureRecord[]): Promise<BodyAnalysis[]> {
  const { reports } = await runReplay({ argv: [await writeSession(records)] });
  return reports;
}

/**
 * Replay one session under a call-through log spy; returns the stable
 * oracle lines only — the session header carries the temp path, the
 * body/outcome/verdict lines do not.
 */
async function replayLines(
  t: TestContext,
  records: readonly GlintsCaptureRecord[],
): Promise<string[]> {
  const logs = t.mock.method(console, "log", console.log.bind(console));
  await replaySession(records);
  return logs.mock.calls
    .map((call) => String(call.arguments[0]))
    .filter((line) => line.startsWith("replay:") && !line.startsWith("replay: session"));
}

describe("entry guard", () => {
  it("importing the module stays side-effect free (no reads, no replay)", () => {
    assert.equal(typeof runReplay, "function");
  });
});

describe("runReplay gates", () => {
  it("throws the tagged zero-argv gate carrying the usage line", async () => {
    await assert.rejects(
      () => runReplay({ argv: [] }),
      (error: unknown) => {
        assert.equal(isReplayNoInput(error), true);
        assert.equal((error as { name?: unknown }).name, REPLAY_NO_INPUT);
        assert.match(
          (error as Error).message,
          /^replay: usage — npx tsx scripts\/replay-glints\.ts/,
        );
        return true;
      },
    );
  });

  it("rejects an unreadable session directory with the raw fs error (the wrapper wraps it as FAILED)", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const path = join(dir, "absent-session");
    await assert.rejects(() => runReplay({ argv: [path] }), /ENOENT/);
  });

  it("rejects a file where a session directory belongs (ENOTDIR — not a silent empty session)", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const file = join(dir, "a-file.json");
    await writeFile(file, "{}\n", "utf8");
    await assert.rejects(() => runReplay({ argv: [file] }), /ENOTDIR/);
  });

  it("rejects a JSON file that is not a GlintsCaptureRecord envelope, naming the path", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const session = join(dir, "bad-envelope");
    await mkdir(session);
    await writeFile(join(session, "001.json"), '{"hello": 1}\n', "utf8");
    await assert.rejects(
      () => runReplay({ argv: [session] }),
      /not a GlintsCaptureRecord envelope/,
    );
  });

  it("rejects an unsupported capture schemaVersion, naming both versions", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const session = join(dir, "old-schema");
    await mkdir(session);
    await writeFile(
      join(session, "001.json"),
      `${JSON.stringify(record({ schemaVersion: 99 }))}\n`,
      "utf8",
    );
    await assert.rejects(
      () => runReplay({ argv: [session] }),
      /capture schemaVersion 99, this replay reads version 1/,
    );
  });
});

describe("analyzeRecord (pure)", () => {
  it("search: the fixture parses to 3 candidates, no shape fault", () => {
    const analysis = analyzeRecord(record());
    assert.equal(analysis.kind, "search");
    assert.equal(analysis.candidates, 3);
    assert.equal(analysis.hasMore, false);
    assert.equal(analysis.shapeFault, undefined);
    assert.equal(analysis.jobPosting, false);
    assert.equal(analysis.facts, null);
  });

  it("detail: the fixture's JobPosting facts land", () => {
    const analysis = analyzeRecord(
      record({ kind: "detail", label: "glints/detail", url: DETAIL_URL, body: detailPage }),
    );
    assert.equal(analysis.kind, "detail");
    assert.equal(analysis.candidates, 0);
    assert.equal(analysis.shapeFault, undefined);
    assert.equal(analysis.jobPosting, true);
    assert.equal(analysis.facts?.employmentType, "Full-time");
    assert.equal(analysis.facts?.experienceMonths, 36);
    assert.equal(analysis.facts?.skills.length, 3);
  });

  it("detail without a block: jobPosting false, facts null — never a fault", () => {
    const analysis = analyzeRecord(
      record({
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: "<html>none</html>",
      }),
    );
    assert.equal(analysis.jobPosting, false);
    assert.equal(analysis.facts, null);
    assert.equal(analysis.shapeFault, undefined);
  });

  it("a shape-fault body: the excerpt lands, candidates stay 0", () => {
    const analysis = analyzeRecord(record({ status: 403, body: "<html>firewall</html>" }));
    assert.equal(analysis.candidates, 0);
    assert.equal(analysis.shapeFault, "<html>firewall</html>");
  });
});

describe("the printed evidence (the per-kind lines)", () => {
  it("search: the header names the ordinal, the kind, the label, and the URL; the outcome names the candidate count", async (t) => {
    const lines = await replayLines(t, [record()]);
    assert.deepEqual(lines, [
      "replay: body 1 — search glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: search — 3 candidate(s), hasMore false",
      "replay: verdict — 1 record(s): 1 search, 0 fallback, 0 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (0 without)",
    ]);
  });

  it("search: a hasMore true body prints the flag (the pagination diagnostic)", async (t) => {
    const body = JSON.stringify({
      data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: true } },
    });
    const lines = await replayLines(t, [record({ body })]);
    assert.deepEqual(lines, [
      "replay: body 1 — search glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: search — 0 candidate(s), hasMore true",
      "replay: verdict — 1 record(s): 1 search, 0 fallback, 0 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (0 without)",
    ]);
  });

  it("fallback: the kind line carries the departure arm's body (leg-visible in the record's own discriminator)", async (t) => {
    const lines = await replayLines(t, [record({ ordinal: 2, kind: "fallback" })]);
    assert.deepEqual(lines, [
      "replay: body 2 — fallback glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: fallback — 3 candidate(s), hasMore false",
      "replay: verdict — 1 record(s): 0 search, 1 fallback, 0 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (0 without) — the fallback record(s) are the robots departure",
    ]);
  });

  it("detail: the JobPosting facts line renders the enrichment tuple (the parser fixture's values)", async (t) => {
    const lines = await replayLines(t, [
      record({
        ordinal: 3,
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: detailPage,
      }),
    ]);
    assert.deepEqual(lines, [
      `replay: body 3 — detail glints/detail — HTTP 200 ${DETAIL_URL}`,
      "replay: detail — JobPosting parsed",
      "replay: detail facts — employment: Full-time · experience: 36 months · education: Bachelor's degree · skills: 3 · description: 123 chars · salary: IDR 5000000-7000000/MONTH",
      "replay: verdict — 1 record(s): 0 search, 0 fallback, 1 detail — 0 shape fault(s), 1 detail page(s) with JobPosting (0 without)",
    ]);
  });

  it("detail without a JobPosting block: the degradation line, never a fault (the 1-of-3 page)", async (t) => {
    const lines = await replayLines(t, [
      record({
        ordinal: 4,
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: "<html><body>no structured data here</body></html>",
      }),
    ]);
    assert.deepEqual(lines, [
      `replay: body 4 — detail glints/detail — HTTP 200 ${DETAIL_URL}`,
      "replay: detail — no JobPosting block (the text degrades to the card facts)",
      "replay: verdict — 1 record(s): 0 search, 0 fallback, 1 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (1 without)",
    ]);
  });

  it("search: a challenged body (the firewall HTML) reads SHAPE FAULT with the excerpt", async (t) => {
    const lines = await replayLines(t, [
      record({ ordinal: 5, status: 403, body: "<html><title>Just a moment...</title></html>" }),
    ]);
    assert.deepEqual(lines, [
      "replay: body 5 — search glints/react jakarta — HTTP 403 https://glints.com/api/v2-alc/graphql",
      "replay: search — SHAPE FAULT — <html><title>Just a moment...</title></html>",
      "replay: verdict — 1 record(s): 1 search, 0 fallback, 0 detail — 1 shape fault(s), 0 detail page(s) with JobPosting (0 without)",
    ]);
  });

  it("the challenge-recovery pair reads as it happened: the 403 search body faults, the fallback body recovers", async (t) => {
    const lines = await replayLines(t, [
      record({ ordinal: 1, status: 403, body: "<html>firewall</html>" }),
      record({ ordinal: 2, kind: "fallback" }),
    ]);
    assert.deepEqual(lines, [
      "replay: body 1 — search glints/react jakarta — HTTP 403 https://glints.com/api/v2-alc/graphql",
      "replay: search — SHAPE FAULT — <html>firewall</html>",
      "replay: body 2 — fallback glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: fallback — 3 candidate(s), hasMore false",
      "replay: verdict — 2 record(s): 1 search, 1 fallback, 0 detail — 1 shape fault(s), 0 detail page(s) with JobPosting (0 without) — the fallback record(s) are the robots departure",
    ]);
  });
});

describe("the session layout (the sink's directory)", () => {
  it("the session header names the directory and the capture count", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const session = await writeSession([record(), record({ ordinal: 2, kind: "fallback" })]);
    await runReplay({ argv: [session] });
    const header = logs.mock.calls
      .map((call) => String(call.arguments[0]))
      .find((line) => line.startsWith("replay: session"));
    assert.ok(header !== undefined);
    assert.ok(header.startsWith(`replay: session ${session} — `));
    assert.ok(header.endsWith("2 capture file(s)"));
  });

  it("reads the bodies in filename-lexical order — the sink's padded ordinals make it arrival order", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const session = join(dir, "order-session");
    await mkdir(session);
    // Written deliberately out of arrival order: the replay's lexical
    // sort (the sink's <padded ordinal>-<slug>.json naming) must order
    // them 001 → 010 → 100, i.e. ordinals 1 → 2 → 3.
    await writeFile(
      join(session, "100-third.json"),
      `${JSON.stringify(record({ ordinal: 3 }))}\n`,
      "utf8",
    );
    await writeFile(
      join(session, "001-first.json"),
      `${JSON.stringify(record({ ordinal: 1 }))}\n`,
      "utf8",
    );
    await writeFile(
      join(session, "010-second.json"),
      `${JSON.stringify(record({ ordinal: 2 }))}\n`,
      "utf8",
    );
    const { reports } = await runReplay({ argv: [session] });
    assert.deepEqual(
      reports.map((report) => report.ordinal),
      [1, 2, 3],
    );
  });

  it("an empty session directory is a reported no-op, never a failure (defb8af — the walk died before any body)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const session = join(dir, "empty-session");
    await mkdir(session);
    const { reports } = await runReplay({ argv: [session] });
    assert.deepEqual(reports, []);
    const lines = logs.mock.calls
      .map((call) => String(call.arguments[0]))
      .filter((line) => line.startsWith("replay:"));
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /^replay: session .* — 0 capture file\(s\)$/);
  });

  it("reads the exact session layout the production sink writes (the round-trip pin)", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const root = join(dir, "sink-root");
    await mkdir(root);
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await sink(record({ ordinal: 1 }));
    await sink(
      record({
        ordinal: 2,
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: detailPage,
      }),
    );
    const stamp = (await readdir(root))[0];
    assert.ok(stamp !== undefined);
    const { reports } = await runReplay({ argv: [join(root, stamp)] });
    assert.deepEqual(
      reports.map((report) => [report.kind, report.ordinal]),
      [
        ["search", 1],
        ["detail", 2],
      ],
    );
    assert.equal(reports[1]?.jobPosting, true);
  });
});

describe("the session verdict", () => {
  it("tallies the kinds, the shape faults, and the JobPosting fraction", async (t) => {
    const lines = await replayLines(t, [
      record({ ordinal: 1 }),
      record({ ordinal: 2, kind: "fallback" }),
      record({
        ordinal: 3,
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: detailPage,
      }),
      record({
        ordinal: 4,
        kind: "detail",
        label: "glints/detail",
        url: DETAIL_URL,
        body: "<html>no block</html>",
      }),
      record({ ordinal: 5, status: 403, body: "<html>firewall</html>" }),
    ]);
    const verdict = lines.find((line) => line.startsWith("replay: verdict"));
    assert.equal(
      verdict,
      "replay: verdict — 5 record(s): 2 search, 1 fallback, 2 detail — 1 shape fault(s), 1 detail page(s) with JobPosting (1 without) — the fallback record(s) are the robots departure",
    );
  });

  it("no fallback records — no robots-departure annotation", async (t) => {
    const lines = await replayLines(t, [record()]);
    const verdict = lines.find((line) => line.startsWith("replay: verdict"));
    assert.ok(verdict !== undefined);
    assert.ok(!verdict.includes("robots departure"));
  });
});

describe("multi-session", () => {
  it("replays session directories in argv order, one analysis per body across them all", async () => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-replay-glints-"));
    const first = join(dir, "session-a");
    const second = join(dir, "session-b");
    await mkdir(first);
    await mkdir(second);
    await writeFile(join(first, "001.json"), `${JSON.stringify(record({ ordinal: 1 }))}\n`, "utf8");
    await writeFile(
      join(second, "001.json"),
      `${JSON.stringify(
        record({
          ordinal: 7,
          kind: "detail",
          label: "glints/detail",
          url: DETAIL_URL,
          body: detailPage,
        }),
      )}\n`,
      "utf8",
    );
    const { reports } = await runReplay({ argv: [first, second] });
    assert.deepEqual(
      reports.map((report) => [report.kind, report.ordinal]),
      [
        ["search", 1],
        ["detail", 7],
      ],
    );
  });
});
