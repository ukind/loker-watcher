/**
 * Offline suite for the Glints detail-page enrichment walk (design
 * 2026-12-05, Slice 4): the newest-first selection (the cross-surface
 * dedupe, the global createdAt sort, the count cap), the under-return
 * contract (capped-out candidates mint nothing — no repo precedent
 * exists for a fetcher deliberately under-returning, so the suite pins
 * it), the paced sequential detail navigations (the shared gate seam,
 * D7), the JSON-LD → text merge, the degrade-never-drop fault
 * vocabulary, and the capture wiring (kind "detail", the shared
 * ordinal).
 *
 * Zero Playwright: ContextLike rides the fetch-threads.ts seam and
 * every page is a scripted double. Zero repo writes: the capture sink
 * is a recording closure; no sink path ever touches disk.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { ContextLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import type { GlintsCaptureRecord } from "../src/glints-capture.js";
import {
  ENRICHMENT_CAP,
  type EnrichGlintsDeps,
  enrichGlintsCandidates,
  type GlintsEnrichmentResult,
  type GlintsPacingGate,
  selectEnrichmentCandidates,
} from "../src/glints-enrich.js";
import type { GlintsCandidate } from "../src/glints-parser.js";

const here = dirname(fileURLToPath(import.meta.url));
const detailPage = readFileSync(join(here, "fixture", "glints-detail-page.html"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The fixture's job id (cross-slice consistent with the parser suite). */
const ID_SENIOR = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";
const ID_BACKEND = "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f";
const ID_ANALYST = "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9";
const ID_EXTRA = "e6f7a8b9-0bcd-4e12-b3c4-d5e6f7a8b9c0";
const ID_OLDEST = "f7a8b9c0-1def-4f23-c4d5-e6f7a8b9c0d1";

/** One candidate; the default carries the fixture's senior row facts. */
const candidate = (overrides: Partial<GlintsCandidate> = {}): GlintsCandidate => ({
  id: ID_SENIOR,
  title: "Senior Frontend Engineer",
  company: "PT Example",
  city: "Jakarta",
  salary: {
    minAmount: 5000000,
    maxAmount: 7000000,
    currency: "IDR",
    salaryType: "SALARY",
    salaryMode: "MONTHLY",
  },
  createdAt: "2026-12-06T03:02:17.481Z",
  ...overrides,
});

/** One detail-navigation script entry: a document response, a goto that
 *  returns nothing (the DOM-serialization fallback), or a thrown navigation. */
type NavScript =
  | { kind: "respond"; status: number; body: string }
  | { kind: "content"; body: string }
  | { kind: "throw"; error: Error };

/** One scripted PageLike double: one navigation per script entry, in order. */
class FakePage implements PageLike {
  public closed = false;
  private nav = 0;
  private readonly script: readonly NavScript[];
  constructor(script: readonly NavScript[]) {
    this.script = script;
  }
  async goto(
    url: string,
    _options?: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<unknown> {
    const entry = this.script[this.nav];
    this.nav += 1;
    if (entry === undefined) throw new Error("fake page: script exhausted");
    if (entry.kind === "throw") throw entry.error;
    if (entry.kind === "content") return undefined;
    const response: ResponseLike = {
      url: () => url,
      status: () => entry.status,
      text: async () => entry.body,
    };
    return response;
  }
  url(): string {
    return "https://glints.com/id/opportunities/jobs/fake";
  }
  async waitForFunction(): Promise<void> {}
  async content(): Promise<string> {
    const entry = this.script[0];
    return entry !== undefined && entry.kind === "content" ? entry.body : "";
  }
  on(): void {}
  locator(): never {
    throw new Error("locator: the enricher never queries the DOM");
  }
  async evaluate(): Promise<unknown> {
    return null;
  }
  async waitForTimeout(): Promise<void> {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

/** A scripted ContextLike: newPage() hands out the scripted pages in order. */
class FakeContext implements ContextLike {
  public readonly pages: FakePage[] = [];
  private readonly scripts: readonly (readonly NavScript[])[];
  constructor(scripts: readonly (readonly NavScript[])[]) {
    this.scripts = scripts;
  }
  async newPage(): Promise<PageLike> {
    const script = this.scripts[this.pages.length];
    if (script === undefined) throw new Error("fake context: script exhausted");
    const page = new FakePage(script);
    this.pages.push(page);
    return page;
  }
  async addInitScript(): Promise<void> {}
  async close(): Promise<void> {}
}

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

/** The harness: the default deps (a counting gate, a recording sink, a
 *  shared ordinal, a pinned clock, a small cap) plus the doubles' oracles. */
interface EnrichHarness {
  deps: EnrichGlintsDeps;
  gate: GlintsPacingGate & { calls: number };
  records: GlintsCaptureRecord[];
}

const harness = (overrides: Partial<EnrichGlintsDeps> = {}): EnrichHarness => {
  const gate = countingGate();
  const records: GlintsCaptureRecord[] = [];
  const deps: EnrichGlintsDeps = {
    gate,
    captureSink: async (record: GlintsCaptureRecord) => {
      records.push(record);
    },
    captureOrdinal: { value: 0 },
    enrichmentCap: 3,
    nowFn: () => NOW,
    ...overrides,
  };
  return { deps, gate, records };
};

/** Five candidates at pinned epochs — the under-return fixture. */
const fiveCandidates = (): GlintsCandidate[] => [
  candidate({ id: ID_OLDEST, createdAt: "2026-12-06T01:00:00.000Z" }),
  candidate({ id: ID_ANALYST, createdAt: "2026-12-06T01:30:00.000Z" }),
  candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" }),
  candidate({ id: ID_EXTRA, createdAt: "2026-12-06T02:50:00.000Z" }),
  candidate({ id: ID_SENIOR, createdAt: "2026-12-06T03:02:17.481Z" }),
];

/** N scripted pages each answering the fixture's detail document. */
const okPages = (count: number): (readonly NavScript[])[] =>
  Array.from(
    { length: count },
    () => [{ kind: "respond", status: 200, body: detailPage }] as const,
  );

describe("selectEnrichmentCandidates", () => {
  it("sorts newest-first by the payload createdAt (the global D4 sort)", () => {
    const selected = selectEnrichmentCandidates(
      [
        candidate({ id: ID_ANALYST, createdAt: "2026-12-06T01:30:00.000Z" }),
        candidate({ id: ID_SENIOR, createdAt: "2026-12-06T03:02:17.481Z" }),
        candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" }),
      ],
      10,
    );
    assert.deepEqual(
      selected.map((c) => c.id),
      [ID_SENIOR, ID_BACKEND, ID_ANALYST],
    );
  });

  it("dedupes first-wins by id — the same job from two surfaces counts once (the cap must not count it twice)", () => {
    const selected = selectEnrichmentCandidates(
      [
        candidate({ title: "Senior Frontend Engineer" }),
        candidate({ id: ID_SENIOR, title: "a later duplicate surface's title" }),
      ],
      10,
    );
    assert.deepEqual(
      selected.map((c) => c.id),
      [ID_SENIOR],
    );
    assert.equal(selected[0]?.title, "Senior Frontend Engineer");
  });

  it("slices at the cap — the newest cap survive, the rest do not", () => {
    const selected = selectEnrichmentCandidates(fiveCandidates(), 2);
    assert.deepEqual(
      selected.map((c) => c.id),
      [ID_SENIOR, ID_EXTRA],
    );
  });

  it("a cap of 0 selects nothing (the degenerate boundary)", () => {
    assert.deepEqual(selectEnrichmentCandidates([candidate()], 0), []);
  });

  it("a negative cap reads as 0, not as a from-the-end slice", () => {
    assert.deepEqual(
      selectEnrichmentCandidates([candidate({ id: ID_BACKEND }), candidate({ id: ID_SENIOR })], -2),
      [],
    );
  });

  it("an empty candidate list selects nothing", () => {
    assert.deepEqual(selectEnrichmentCandidates([], 10), []);
  });

  it("equal timestamps keep the input order (a stable newest-first sort)", () => {
    const selected = selectEnrichmentCandidates(
      [
        candidate({ id: ID_BACKEND, createdAt: "2026-12-06T03:00:00.000Z" }),
        candidate({ id: ID_SENIOR, createdAt: "2026-12-06T03:00:00.000Z" }),
      ],
      10,
    );
    assert.deepEqual(
      selected.map((c) => c.id),
      [ID_BACKEND, ID_SENIOR],
    );
  });
});

describe("enrichGlintsCandidates", () => {
  it("enriches only the newest cap candidates — the capped-out ids mint nothing (the under-return contract)", async () => {
    const { deps } = harness({ enrichmentCap: 3 });
    const context = new FakeContext(okPages(3));
    const result: GlintsEnrichmentResult = await enrichGlintsCandidates(
      context,
      fiveCandidates(),
      deps,
    );
    assert.equal(result.posts.length, 3);
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR, ID_EXTRA, ID_BACKEND],
    );
    assert.equal(result.candidateCount, 5);
    // The capped-out ids appear NOWHERE — never judged, never marked seen.
    const cappedOut = [ID_ANALYST, ID_OLDEST];
    assert.ok(result.posts.every((post) => !cappedOut.includes(post.id)));
  });

  it("the gate is awaited once per selected candidate — the shared pacing seam (D7)", async () => {
    const { deps, gate } = harness({ enrichmentCap: 3 });
    const context = new FakeContext(okPages(3));
    await enrichGlintsCandidates(context, fiveCandidates().slice(2), deps);
    assert.equal(gate.calls, 3);
  });

  it("zero candidates open no page (the empty-walk invariant)", async () => {
    const { deps } = harness();
    const context = new FakeContext([]);
    const result = await enrichGlintsCandidates(context, [], deps);
    assert.deepEqual(result, {
      posts: [],
      candidateCount: 0,
      faultedCount: 0,
    });
    assert.equal(context.pages.length, 0);
  });

  it("merges the detail-page JSON-LD facts into the judged text (D4)", async () => {
    const { deps } = harness();
    const context = new FakeContext(okPages(1));
    const [post] = (await enrichGlintsCandidates(context, [candidate()], deps)).posts;
    assert.ok(post !== undefined);
    assert.match(post.text, /Senior Frontend Engineer — PT Example/);
    assert.match(post.text, /Employment: Full-time · Experience: 36 months/);
    assert.match(post.text, /Skills: React, TypeScript, Next.js/);
    // The Requirements head is the description's first line; the "3+ years"
    // bullet rides further down (the fixture's p/ul mix).
    assert.match(post.text, /Requirements: Senior Frontend Engineer untuk tim produk\./);
    assert.match(post.text, /3\+ years building production React apps/);
  });

  it("the timestamp stays the payload createdAt — enrichment never overrides it (D4)", async () => {
    const { deps } = harness();
    const context = new FakeContext(okPages(1));
    const created = "2026-12-06T02:00:00.000Z"; // differs from the page's datePosted
    const [post] = (
      await enrichGlintsCandidates(context, [candidate({ createdAt: created })], deps)
    ).posts;
    assert.ok(post !== undefined);
    assert.equal(post.timestamp, created);
  });

  it("the permalink is the slugless detail URL and the author is the company", async () => {
    const { deps } = harness();
    const context = new FakeContext(okPages(1));
    const [post] = (await enrichGlintsCandidates(context, [candidate()], deps)).posts;
    assert.ok(post !== undefined);
    assert.equal(post.permalink, `https://glints.com/id/opportunities/jobs/${ID_SENIOR}`);
    assert.equal(post.author, "PT Example");
    assert.equal(post.platform, "glints");
  });

  it("a 200 page without a JobPosting block degrades to the card facts — NOT faulted", async () => {
    const { deps } = harness();
    const context = new FakeContext([
      [{ kind: "respond", status: 200, body: "<html><body>no structured data here</body></html>" }],
    ]);
    const result = await enrichGlintsCandidates(context, [candidate()], deps);
    assert.equal(result.faultedCount, 0);
    const [post] = result.posts;
    assert.ok(post !== undefined);
    assert.match(post.text, /Senior Frontend Engineer — PT Example/);
    assert.match(post.text, /Salary: Rp 5000000-7000000/);
  });

  it("a navigation that throws (the timeout signature) degrades to the card facts and counts faulted — no capture", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const { deps, records } = harness();
    const context = new FakeContext([[{ kind: "throw", error: new Error("net::ERR_TIMED_OUT") }]]);
    const result = await enrichGlintsCandidates(context, [candidate()], deps);
    assert.equal(result.faultedCount, 1);
    assert.equal(records.length, 0); // no body answered — nothing to capture
    const [post] = result.posts;
    assert.ok(post !== undefined);
    assert.match(post.text, /Salary: Rp 5000000-7000000/);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /FAULTED — net::ERR_TIMED_OUT/);
  });

  it("a non-200 challenged document degrades, counts faulted, and captures the body for replay", async () => {
    const { deps, records } = harness();
    const challenge = "<html><title>Just a moment...</title></html>";
    const context = new FakeContext([[{ kind: "respond", status: 403, body: challenge }]]);
    const result = await enrichGlintsCandidates(context, [candidate()], deps);
    assert.equal(result.faultedCount, 1);
    const [post] = result.posts;
    assert.ok(post !== undefined);
    assert.match(post.text, /Salary: Rp 5000000-7000000/); // degraded to the card facts
    assert.equal(records.length, 1);
    assert.equal(records[0]?.status, 403);
    assert.equal(records[0]?.body, challenge);
    assert.equal(records[0]?.kind, "detail");
  });

  it("each detail body lands as one capture record: kind detail, the detail URL, the shared ordinal", async () => {
    const { deps, records } = harness();
    const context = new FakeContext(okPages(2));
    await enrichGlintsCandidates(
      context,
      [
        candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" }),
        candidate({ id: ID_SENIOR, createdAt: "2026-12-06T03:02:17.481Z" }),
      ],
      deps,
    );
    assert.equal(records.length, 2);
    assert.equal(records[0]?.kind, "detail");
    assert.equal(records[0]?.url, `https://glints.com/id/opportunities/jobs/${ID_SENIOR}`);
    assert.equal(records[0]?.ordinal, 1);
    assert.equal(records[0]?.label, "glints/detail");
    assert.equal(records[0]?.capturedAt, new Date(NOW).toISOString());
    assert.equal(records[1]?.url, `https://glints.com/id/opportunities/jobs/${ID_BACKEND}`);
    assert.equal(records[1]?.ordinal, 2);
  });

  it("the ordinal rides the SHARED counter — a walk-side base joins the sequence (the D7 rule)", async () => {
    const { deps, records } = harness({ captureOrdinal: { value: 41 } });
    const context = new FakeContext(okPages(1));
    await enrichGlintsCandidates(context, [candidate()], deps);
    assert.equal(records[0]?.ordinal, 42);
  });

  it("no sink captures nothing and the walk still enriches", async () => {
    const { deps, records } = harness({ captureSink: undefined });
    const context = new FakeContext(okPages(1));
    const result = await enrichGlintsCandidates(context, [candidate()], deps);
    assert.equal(records.length, 0);
    assert.equal(result.posts.length, 1);
  });

  it("the DOM-serialization fallback: a context whose goto returns no response still enriches", async () => {
    const { deps } = harness();
    const context = new FakeContext([[{ kind: "content", body: detailPage }]]);
    const [post] = (await enrichGlintsCandidates(context, [candidate()], deps)).posts;
    assert.ok(post !== undefined);
    assert.match(post.text, /Requirements: Senior Frontend Engineer untuk tim produk\./);
    assert.match(post.text, /3\+ years building production React apps/);
  });

  it("the summary line names the counts (the one stable log oracle)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps } = harness({ enrichmentCap: 2 });
    const context = new FakeContext(okPages(2));
    await enrichGlintsCandidates(context, fiveCandidates(), deps);
    const summary = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => /OK —/.test(line));
    assert.match(
      summary ?? "",
      /glints\/detail OK — 2\/5 candidate\(s\) enriched, 2 with detail facts, 0 faulted/,
    );
  });

  it("pins the module-top default cap (the pre-spike planning value, lesson 8)", () => {
    assert.equal(ENRICHMENT_CAP, 16);
  });
});
describe("the card-only cohort (Slice 4)", () => {
  it("card-only candidates mint exact card text with no extra page or gate wait; the summary names both counts", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps, gate, records } = harness({
      enrichmentCap: 3,
      cardOnlyIds: new Set([ID_BACKEND, ID_ANALYST]),
    });
    const context = new FakeContext(okPages(1));
    const result = await enrichGlintsCandidates(
      context,
      [
        candidate({ id: ID_ANALYST, title: "Analyst", createdAt: "2026-12-06T01:30:00.000Z" }),
        candidate({ id: ID_SENIOR }),
        candidate({
          id: ID_BACKEND,
          title: "Backend Engineer",
          createdAt: "2026-12-06T02:45:00.000Z",
        }),
        candidate({
          id: ID_BACKEND,
          title: "Backend Engineer duplicate",
          createdAt: "2026-12-06T02:45:00.000Z",
        }),
      ],
      deps,
    );
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR, ID_BACKEND, ID_ANALYST],
    );
    assert.equal(result.candidateCount, 3);
    assert.equal(gate.calls, 1);
    assert.equal(context.pages.length, 1);
    assert.equal(records.length, 1);
    assert.equal(records[0]?.kind, "detail");
    const backend = result.posts.find((post) => post.id === ID_BACKEND);
    assert.equal(
      backend?.text,
      "Backend Engineer — PT Example\nJakarta · Salary: Rp 5000000-7000000",
    );
    assert.match(result.posts[0]?.text ?? "", /Skills:/);
    const summary = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => /OK —/.test(line));
    assert.match(
      summary ?? "",
      /glints\/detail OK — 1\/3 candidate\(s\) enriched, 2 card-only, 1 with detail facts, 0 faulted/,
    );
  });

  it("card-only candidates leave the detail pool before the cap — newest cards do not consume detail slots", async () => {
    const { deps, gate } = harness({
      enrichmentCap: 1,
      cardOnlyIds: new Set([ID_SENIOR, ID_EXTRA]),
    });
    const context = new FakeContext(okPages(1));
    const result = await enrichGlintsCandidates(
      context,
      [
        candidate({ id: ID_SENIOR }),
        candidate({ id: ID_EXTRA, createdAt: "2026-12-06T02:50:00.000Z" }),
        candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" }),
      ],
      deps,
    );
    assert.deepEqual(
      result.posts.map((post) => post.id),
      [ID_SENIOR, ID_EXTRA, ID_BACKEND],
    );
    assert.equal(gate.calls, 1);
    assert.equal(context.pages.length, 1);
    assert.match(result.posts[2]?.text ?? "", /Skills:/);
    assert.doesNotMatch(result.posts[0]?.text ?? "", /Skills:/);
  });

  it("a cardOnlyIds set with no matching candidate changes nothing — the default summary stays byte-identical", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps, gate } = harness({ cardOnlyIds: new Set([ID_OLDEST]) });
    const context = new FakeContext(okPages(2));
    const result = await enrichGlintsCandidates(
      context,
      [candidate(), candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" })],
      deps,
    );
    assert.equal(result.posts.length, 2);
    assert.equal(gate.calls, 2);
    const summary = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => /OK —/.test(line));
    assert.match(
      summary ?? "",
      /glints\/detail OK — 2\/2 candidate\(s\) enriched, 2 with detail facts, 0 faulted/,
    );
  });
});
