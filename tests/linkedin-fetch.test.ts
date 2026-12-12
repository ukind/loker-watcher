/**
 * Offline suite for the LinkedIn browser walk (browser-walk migration,
 * slice 4). Covers: the byte-exact content-search navigation, the session
 * DOCUMENT the factory receives, the flagship-web response join (attach-
 * before-goto; off-endpoint and non-200 noise ignored; first-wins urn
 * dedupe; the N008 parsed-body OK-line counter), Load-more pagination
 * (click ceiling = scrollRounds, the dry-round exit, the 150-post cap),
 * the fault vocabulary (checkpoint URL -> HaltError at all three detector
 * sites — post-navigation, in the liveness poll, post-settle; no flagship
 * response -> LegDeadError; a plain goto failure -> surface fault), the
 * runPool skeleton (rng=0 shuffle transcript, input-order reassembly,
 * sibling starvation on halt, halt > leg-dead join priority, the
 * all-faulted throw, partial-post discard), pacing riding NAVIGATIONS
 * (floor pin, band sweep, reserve-before-sleep no-burst), teardown on
 * every path, the empty-surface no-launch guard, and the tagged guards.
 *
 * Zero network and zero real sleeps: structural ContextLike doubles carry
 * the tests (the fetch-threads suite idiom). Every response fires from
 * the page double itself — goto fires the initial body, a click's settle
 * fires the round's staged body — the same async shape as a real capture,
 * and every waitForTimeout yields one setImmediate tick so the walk's
 * async body reads drain deterministically before the walk's next
 * observation. Importing the module never loads Playwright.
 */
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { LinkedinSurface } from "../src/config-file.js";
import type { ContextLike, LocatorLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import type { CaptureRecord, CaptureSink } from "../src/linkedin-capture.js";
import {
  allSurfacesFaulted,
  halt,
  isAllSurfacesFaulted,
  isHalt,
  isLegDead,
  legDead,
} from "../src/linkedin-context.js";
import {
  fetchLinkedInPosts,
  LINKEDIN_PROFILE_DIR,
  PACE_MAX_MS,
  PACE_MIN_MS,
  resolveLinkedInProfileDir,
} from "../src/linkedin-fetch.js";
import type { Post } from "../src/types.js";

/** The profile path the walk opens; the suite pins it rides through untouched. */
const PROFILE = "C:/loker-secrets/linkedin-chromium-profile";

/** An instant sleepFn: multi-surface tests pin dispatch order, not pacing. */
const instantSleep = async (): Promise<void> => undefined;

/** Deterministic LCG (Numerical Recipes constants) — no ambient Math.random. */
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/** Drain the walk's async body reads: one setImmediate tick per flush. */
const flush = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));

const surface = (value: string): LinkedinSurface => ({ type: "linkedin", value });

/**
 * Capture-shaped ids: BigInt(epochMs) << 22n — the exact inverse of the
 * parser's BigInt(id) >> 22n clock. One minute of spacing keeps every id
 * distinct and time-ordered by n.
 */
const BASE_MS = Date.UTC(2026, 10, 11, 8, 0, 0);
const idAt = (n: number): string => (BigInt(BASE_MS + n * 60_000) << 22n).toString();
const postText = (n: number): string => `hiring post ${n} — Jakarta`;

/** One flight line. */
const row = (id: string, payload: unknown): string => `${id}:${JSON.stringify(payload)}`;

let cardSeq = 0;

/**
 * One capture-shaped card (the card join reads URN STRINGS, never digit fields):
 * the id row carries the urn string and the marker row $-refs it - the join's
 * forward edge, the live split-card shape.
 */
const cardBody = (id: string, text: string): string => {
  cardSeq += 1;
  const n = cardSeq * 10;
  return [
    row(String(n), { tracking: { activityUrn: { urn: `urn:li:activity:${id}` } } }),
    row(String(n + 1), [
      "$",
      "$Lmark",
      null,
      {
        viewTrackingSpecs: { viewName: "feed-commentary", legacyControlName: "commentary_text" },
        children: ["$", "$Ldiv", null, { textProps: { children: [text] } }],
        interactionTypes: `$${n}`,
      },
    ]),
  ].join("\n");
};

/** Multi-card body: one (id, text) pair per card, cards in pair order. */
const cardBodyMany = (pairs: ReadonlyArray<readonly [string, string]>): string =>
  pairs.map(([id, cardText]) => cardBody(id, cardText)).join("\n");

/** A parseable flight body that mints ZERO posts (an empty-results page). */
const emptyBody = (): string => row("e1", { tracking: { activityUrn: { activityId: idAt(999) } } });

// Flagship-web class (passes the unmatched arm's /flagship-web/i gate), >80 chars, and missing
// LINKEDIN_RESPONSE_RE by URL (the mint regex accepts only search/results/content and
// rsc-action/actions/pagination) — the same miss class as the SSR firehose noise below, so the
// 500-status body routes to the UNMATCHED arm. The 80-char cut is the unmatched LOG LINE's,
// never the record's: fence 4 pins the FULL url against this constant.
const LONG_FLAGSHIP_URL =
  "https://www.linkedin.com/flagship-web/rsc-action/actions/component?keywords=%23hiring%20indonesia&origin=SWITCH_SEARCH_VERTICAL&searchId=flagship-noise-capture";

const _SEARCH_RESULT_URL = "https://www.linkedin.com/search/results/content/";
const FLAGSHIP_SEARCH_URL = "https://www.linkedin.com/flagship-web/search/results/content/";
const PAGINATION_URL = "https://www.linkedin.com/flagship-web/rsc-action/actions/pagination";
const CHECKPOINT_URL = "https://www.linkedin.com/checkpoint/challenge";

/**
 * The search URL the walk must navigate for a raw surface value — the
 * independent byte-exact goto oracle (the parser suite pins the builder;
 * this suite pins that the walk USES it).
 */
const searchUrl = (value: string): string =>
  `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(value)}&origin=FACETED_SEARCH&sortBy=%5B%22date_posted%22%5D&datePosted=%5B%22past-24h%22%5D`;

/** One surface's script: what its page does at goto, click, and settle time. */
interface PageScript {
  /** The URL the page reports after goto (defaults to the navigated URL). */
  readonly url?: string;
  /** Goto throws this message (the surface fault arm, never leg-dead). */
  readonly gotoError?: string;
  /** The initial flagship-web body fired during goto; absent = silence. */
  readonly initialBody?: string;
  /** Fires only once this promise resolves (the parked no-burst fixture). */
  readonly initialGate?: Promise<void>;
  /** The initial response's status (default 200; non-200 never satisfies liveness). */
  readonly initialStatus?: number;
  /** True when round N's Load-more waitFor resolves (default always). */
  readonly loadMoreVisible?: (round: number) => boolean;
  /** The pagination body fired by round N's click settle (index 0 = round 1). */
  readonly clickBodies?: readonly string[];
  /**
   * Called with the 1-based waitForTimeout call count and the page's URL
   * setter — the mid-walk checkpoint fixtures.
   */
  readonly onWait?: (call: number, setUrl: (url: string) => void) => void;
  /** Extra responses fired on the first settle (the noise fixtures). */
  readonly noiseOnFirstSettle?: readonly ResponseLike[];
  /**
   * Deferred body completion (the N046 race fixture): called with the
   * 1-based body fire index when a response's `text()` is invoked. Return a
   * promise to make the body resolve when the test releases it, or
   * undefined to resolve immediately.
   */
  readonly bodyGate?: (fireIndex: number) => Promise<string> | undefined;
}

/** One created page, with the handles a test needs to steer and observe it. */
interface FakePage {
  readonly page: PageLike;
  readonly gotos: string[];
  readonly clicks: number[];
  readonly waits: number[];
  /** Every page.evaluate script, in call order — the scroll pin. */
  readonly evaluates: string[];
  setUrl(url: string): void;
}

/** The factory double: one page per newPage call, scripts matched by goto-URL fragment. */
function fakeContextFactory(options: {
  closed?: { value: boolean };
  profileDirs?: unknown[];
  built?: { value: number };
  scripts: ReadonlyArray<{ fragment: string; script: PageScript }>;
}): ((profileDir: string) => Promise<ContextLike>) & { pages: FakePage[] } {
  const pages: FakePage[] = [];
  const factory = async (profileDir: string): Promise<ContextLike> => {
    if (options.built !== undefined) options.built.value += 1;
    options.profileDirs?.push(profileDir);
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        let open = true;
        const listeners: Array<(response: ResponseLike) => void> = [];
        const fire = (response: ResponseLike): void => {
          for (const listener of listeners) listener(response);
        };
        const gotos: string[] = [];
        const clicks: number[] = [];
        const waits: number[] = [];
        const evaluates: string[] = [];
        let clickCount = 0;
        let waitCalls = 0;
        let bodyFire = 0;
        /** Fire-order body delivery: the N046 fixture parks a body here. */
        const deliverBody = (body: string): Promise<string> => {
          bodyFire += 1;
          return matched?.bodyGate?.(bodyFire) ?? Promise.resolve(body);
        };
        let settleArmed = false;
        let currentUrl = "";
        let matched: PageScript | undefined;
        const setUrl = (url: string): void => {
          currentUrl = url;
        };
        const page: PageLike = {
          url: () => (currentUrl === "" ? "about:blank" : currentUrl),
          goto: async (url) => {
            gotos.push(url);
            matched = options.scripts.find((candidate) => url.includes(candidate.fragment))?.script;
            if (matched?.gotoError !== undefined) throw new Error(matched.gotoError);
            currentUrl = matched?.url ?? url;
            const initial = matched?.initialBody;
            if (initial !== undefined) {
              const deliver = (): void => {
                fire({
                  url: () => FLAGSHIP_SEARCH_URL,
                  status: () => matched?.initialStatus ?? 200,
                  text: () => deliverBody(initial),
                });
              };
              if (matched?.initialGate === undefined) deliver();
              else void matched.initialGate.then(deliver);
            }
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => {
            const handle: LocatorLike = {
              first: () => handle,
              waitFor: async () => {
                const visible = matched?.loadMoreVisible?.(clickCount + 1) ?? true;
                if (!visible) throw new Error("locator wait timeout");
              },
              click: async () => {
                clickCount += 1;
                clicks.push(clickCount);
                settleArmed = true;
              },
            };
            return handle;
          },
          evaluate: async (script: string) => {
            evaluates.push(script);
            // The liveness gate reads the rendered post count: the initial
            // results are server-rendered, not a flagship body. A script
            // with an initial body simulates a healthy page; a silent
            // script simulates a dead session.
            return script.includes("lazy-column") && matched?.initialBody !== undefined ? 8 : 0;
          },
          waitForTimeout: async (ms: number) => {
            waits.push(ms);
            waitCalls += 1;
            matched?.onWait?.(waitCalls, setUrl);
            if (settleArmed) {
              settleArmed = false;
              const body = matched?.clickBodies?.[clickCount - 1];
              if (body !== undefined) {
                fire({
                  url: () => PAGINATION_URL,
                  status: () => 200,
                  text: () => deliverBody(body),
                });
              }
              if (clickCount === 1) {
                for (const noise of matched?.noiseOnFirstSettle ?? []) fire(noise);
              }
            }
            // One macrotask tick: the walk's async body reads drain before
            // its next observation (the deterministic handoff).
            await new Promise<void>((resolve) => setImmediate(resolve));
          },
          close: async () => {
            if (!open) return;
            open = false;
          },
        };
        pages.push({ page, gotos, clicks, waits, evaluates, setUrl });
        return page;
      },
      addInitScript: async () => undefined,
      close: async () => {
        if (options.closed !== undefined) options.closed.value = true;
      },
    };
    return context;
  };
  return Object.assign(factory, { pages });
}

/** The page a fragment matched (by its first goto). */
const pageFor = (factory: { pages: FakePage[] }, fragment: string): FakePage => {
  const found = factory.pages.find((page) => page.gotos.some((url) => url.includes(fragment)));
  if (found === undefined) throw new Error(`no page navigated ${fragment}`);
  return found;
};

/** The keywords-token transcript across every created page, in navigation order. */
const dispatchTranscript = (factory: { pages: FakePage[] }): string[] =>
  factory.pages.flatMap((page) => page.gotos).map((url) => /keywords=([^&]+)/.exec(url)?.[1] ?? "");

/**
 * Recording capture sink (the capture-arm oracle): stores every record in
 * arrival order; `failAfter` makes every call from that point REJECT —
 * the trigger for the warn-once policy pin.
 */
function recordingSink(options: { failAfter?: number } = {}): {
  sink: CaptureSink;
  records: CaptureRecord[];
} {
  const records: CaptureRecord[] = [];
  const sink: CaptureSink = async (record) => {
    if (options.failAfter !== undefined && records.length >= options.failAfter) {
      throw new Error("disk full");
    }
    records.push(record);
  };
  return { sink, records };
}

describe("fetchLinkedInPosts (browser walk)", () => {
  it("navigates the byte-exact content-search URL and returns parsed posts in input order", async () => {
    const closed = { value: false };
    const factory = fakeContextFactory({
      closed,
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        { fragment: "%23b", script: { initialBody: cardBody(idAt(2), postText(2)) } },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#a"), surface("#b")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0.999999999,
    });
    assert.deepEqual(pageFor(factory, "%23a").gotos, [searchUrl("#a")]);
    assert.deepEqual(pageFor(factory, "%23b").gotos, [searchUrl("#b")]);
    assert.deepEqual(
      posts.map((post) => [post.id, post.text]),
      [
        [`urn:li:activity:${idAt(1)}`, postText(1)],
        [`urn:li:activity:${idAt(2)}`, postText(2)],
      ],
    );
    assert.equal(closed.value, true); // teardown on the happy path
  });

  it("hands the factory the persistent profile path, not a cookie document", async () => {
    // REVISED 2026-11-11T18:40+0700: the browser rides the profile. A fresh
    // context with the synthesized cookie document gets a page with no
    // Load-more button (measured), so the walk must never build one.
    const profileDirs: unknown[] = [];
    const factory = fakeContextFactory({
      profileDirs,
      scripts: [{ fragment: "%23s", script: { initialBody: cardBody(idAt(1), postText(1)) } }],
    });
    await fetchLinkedInPosts([surface("#s")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.deepEqual(profileDirs, [PROFILE]);
  });

  it("resolves every deps default the way the positional signature did (N054)", async () => {
    // The defaults are the contract: the literal profile dir, the module
    // scroll-rounds default, and capture OFF. Eight click bodies each gain
    // two posts, so the dry exit never fires and the click transcript
    // proves the ceiling rode.
    const profileDirs: unknown[] = [];
    const clickBodies = Array.from({ length: 8 }, (_, i) =>
      cardBodyMany([
        [idAt(100 + i * 2), postText(100 + i * 2)],
        [idAt(101 + i * 2), postText(101 + i * 2)],
      ]),
    );
    const factory = fakeContextFactory({
      profileDirs,
      scripts: [
        {
          fragment: "%23defaults",
          script: { initialBody: cardBody(idAt(1), postText(1)), clickBodies },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#defaults")], { contextFactory: factory });
    assert.equal(posts.length, 17); // 1 initial + 8 rounds x 2
    assert.deepEqual(profileDirs, [LINKEDIN_PROFILE_DIR]);
    assert.deepEqual(pageFor(factory, "%23defaults").clicks, [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("resolves the profile dir from LINKEDIN_PROFILE_DIR, else the literal (N053)", () => {
    assert.equal(
      resolveLinkedInProfileDir({ LINKEDIN_PROFILE_DIR: "D:/other/profile" }),
      "D:/other/profile",
    );
    assert.equal(resolveLinkedInProfileDir({ LINKEDIN_PROFILE_DIR: "   " }), LINKEDIN_PROFILE_DIR);
    assert.equal(resolveLinkedInProfileDir({}), LINKEDIN_PROFILE_DIR);
  });

  it("clicks Load more up to the scrollRounds ceiling while every round gains", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23ceil",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [
              cardBodyMany([
                [idAt(2), postText(2)],
                [idAt(3), postText(3)],
              ]),
              cardBodyMany([
                [idAt(4), postText(4)],
                [idAt(5), postText(5)],
              ]),
              cardBodyMany([
                [idAt(6), postText(6)],
                [idAt(7), postText(7)],
              ]),
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#ceil")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 2,
      sleepFn: instantSleep,
    });
    assert.deepEqual(pageFor(factory, "%23ceil").clicks, [1, 2]); // the knob, not the staged third body
    assert.equal(posts.length, 5); // 1 initial + 2 rounds x 2 posts
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /linkedin\/#ceil OK — 5 post\(s\) from 3 response\(s\)/.test(line)),
    );
  });

  it("exits on the third dry round when the Load-more button stops being visible", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23dry",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            loadMoreVisible: (round) => round === 1,
            clickBodies: [
              cardBodyMany([
                [idAt(2), postText(2)],
                [idAt(3), postText(3)],
                [idAt(4), postText(4)],
              ]),
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#dry")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.deepEqual(pageFor(factory, "%23dry").clicks, [1]);
    assert.deepEqual(
      posts.map((post) => post.id),
      [1, 2, 3, 4].map((n) => `urn:li:activity:${idAt(n)}`),
    );
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /\(dry 3\/3, total 4\)/.test(line)));
  });

  it("scrolls the lazy column before waiting for Load more (the Threads loop's shape)", async () => {
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23scroll",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [cardBody(idAt(2), postText(2))],
          },
        },
      ],
    });
    await fetchLinkedInPosts([surface("#scroll")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
    });
    const page = pageFor(factory, "%23scroll");
    // Round 1: DOM probe, column scroll, then a re-probe after the settle.
    assert.equal(page.evaluates.length, 3);
    assert.match(page.evaluates[0] ?? "", /loadMore/); // probe before the scroll
    assert.match(page.evaluates[1] ?? "", /lazy-column/); // the column scroll
    assert.match(page.evaluates[1] ?? "", /scrollIntoView/); // brings the button into view
    assert.match(page.evaluates[2] ?? "", /colScrollH/); // probe after the scroll
    // The scroll precedes the click, not the other way round.
    assert.equal(page.clicks.length, 1);
  });

  it("defers the dry exit until minClicks clicks have landed", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    // Every round is dry (no click body ever fires), so the dry counter
    // reaches 3 at round 3 — but the floor keeps the loop clicking.
    const factory = fakeContextFactory({
      scripts: [{ fragment: "%23floor", script: { initialBody: cardBody(idAt(1), postText(1)) } }],
    });
    const posts = await fetchLinkedInPosts([surface("#floor")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 5,
    });
    assert.deepEqual(pageFor(factory, "%23floor").clicks, [1, 2, 3, 4, 5]);
    assert.equal(posts.length, 1); // only the initial body ever minted
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /\(dry 3\/3, total 1\)/.test(line))); // dry 3 did NOT break
  });

  it("does not apply the minClicks floor when no click ever fired (absent button)", async (t) => {
    // An absent button must not burn every round on a waitFor timeout: the
    // floor exists to sample bodies, and there are none without a click.
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23absent",
          script: { initialBody: cardBody(idAt(1), postText(1)), loadMoreVisible: () => false },
        },
      ],
    });
    await fetchLinkedInPosts([surface("#absent")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 5, // must NOT force 8 rounds
    });
    assert.equal(pageFor(factory, "%23absent").clicks.length, 0);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    // Three dry rounds end it, exactly as with minClicks 0 — round 4 never runs.
    assert.ok(lines.some((line) => /click 3: no button/.test(line)));
    assert.equal(
      lines.some((line) => /click 4:/.test(line)),
      false,
    );
  });

  it("ends at dry 3/3 when clicks landed then the button vanished (floor unmet)", async (t) => {
    // The probe leg's shape (minClicks 5): rounds 1-2 click and gain,
    // then the button is gone. The floor must not hold the loop once no
    // click can land — dry 3/3 at round 5 ends it; rounds 6-8 never run.
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23vanish",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            loadMoreVisible: (round) => round <= 2,
            clickBodies: [
              cardBodyMany([
                [idAt(2), postText(2)],
                [idAt(3), postText(3)],
              ]),
              cardBodyMany([
                [idAt(4), postText(4)],
                [idAt(5), postText(5)],
              ]),
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#vanish")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 5,
    });
    assert.deepEqual(pageFor(factory, "%23vanish").clicks, [1, 2]); // vanished after two
    assert.equal(posts.length, 5); // 1 initial + 2 rounds x 2
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    // Dry accrues 3-5: the last round line is dry 3/3 and round 6 never runs.
    assert.ok(lines.some((line) => /click 5: no button.*dry 3\/3/.test(line)));
    assert.equal(
      lines.some((line) => /click 6:/.test(line)),
      false,
    );
  });

  it("names the click failure in the log — no button is never mistaken for a dry click", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23nobtn",
          script: { initialBody: cardBody(idAt(1), postText(1)), loadMoreVisible: () => false },
        },
      ],
    });
    await fetchLinkedInPosts([surface("#nobtn")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /click 1: no button \(locator wait timeout\)/.test(line)));
    assert.equal(
      lines.some((line) => /click 1: fired/.test(line)),
      false,
    );
  });

  it("never clicks past the 150-post cap", async () => {
    const all = Array.from({ length: 150 }, (_, i) => [idAt(i + 1), postText(i + 1)] as const);
    const factory = fakeContextFactory({
      scripts: [{ fragment: "%23cap", script: { initialBody: cardBodyMany(all) } }],
    });
    const posts = await fetchLinkedInPosts([surface("#cap")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.equal(posts.length, 150); // one body may carry all 150 (the cap bounds clicks, not a body)
    assert.deepEqual(pageFor(factory, "%23cap").clicks, []);
  });

  it("dedupes a repeated urn across bodies — the first mint wins", async () => {
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23dup",
          script: {
            initialBody: cardBody(idAt(1), "first mint"),
            clickBodies: [
              cardBodyMany([
                [idAt(1), "second mint"],
                [idAt(2), postText(2)],
              ]),
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#dup")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
    });
    assert.deepEqual(
      posts.map((post) => [post.id, post.text]),
      [
        [`urn:li:activity:${idAt(1)}`, "first mint"],
        [`urn:li:activity:${idAt(2)}`, postText(2)],
      ],
    );
  });

  it("ignores off-endpoint and non-200 responses — the join never leaves the flagship filter", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23noise",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            noiseOnFirstSettle: [
              {
                url: () => "https://www.threads.com/api/graphql",
                status: () => 200,
                text: async () => cardBody(idAt(50), "noise threads body"),
              },
              {
                url: () => "https://www.linkedin.com/flagship-web/search/results/content/",
                status: () => 500,
                text: async () => cardBody(idAt(51), "noise 500 body"),
              },
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#noise")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
    });
    assert.deepEqual(
      posts.map((post) => post.id),
      [`urn:li:activity:${idAt(1)}`],
    );
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /linkedin\/#noise OK — 1 post\(s\) from 1 response\(s\)/.test(line)),
    );
  });

  it("treats a zero-post page as success — the OK line counts parsed bodies (N008), not received", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23empty",
          script: { initialBody: emptyBody(), loadMoreVisible: () => false },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#empty")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.deepEqual(posts, []);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /linkedin\/#empty OK — 0 post\(s\) from 0 response\(s\)/.test(line)),
    );
  });

  it("throws the tagged LegDeadError when no flagship response arrives in the liveness window", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const closed = { value: false };
    const factory = fakeContextFactory({
      closed,
      scripts: [{ fragment: "%23silent", script: {} }],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#silent")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isLegDead(caught));
    assert.equal(isHalt(caught), false);
    assert.match(
      (caught as Error).message,
      /no flagship-web response and no rendered post within 30000ms/,
    );
    assert.equal(pageFor(factory, "%23silent").waits.length, 120); // the full poll budget, 250ms x 120
    assert.equal(closed.value, true); // teardown on the leg-dead path
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin\/#silent LEG DEAD/.test(line)));
  });

  it("ignores a non-200 flagship body — the rendered DOM satisfies liveness, the body mints nothing", async () => {
    // REVISED 2026-11-11T20:00+0700: liveness is the rendered post count,
    // not a flagship body (the initial results are server-rendered). A 503
    // body is still never parsed, so it mints nothing — but it no longer
    // decides whether the walk is alive.
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23slow5",
          script: { initialBody: cardBody(idAt(1), postText(1)), initialStatus: 503 },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#slow5")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.deepEqual(posts, []);
  });

  it("halts on a checkpoint URL right after the navigation (never leg-dead, never a fault)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const closed = { value: false };
    const factory = fakeContextFactory({
      closed,
      scripts: [{ fragment: "%23cp", script: { url: CHECKPOINT_URL } }],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#cp")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isHalt(caught));
    assert.equal(isLegDead(caught), false);
    assert.match((caught as Error).message, /re-harvest/);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin\/#cp HALT/.test(line)));
    assert.equal(closed.value, true); // teardown on the halt path
  });

  it("halts when a checkpoint lands during the liveness poll — the halt class wins the race", async () => {
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23slow",
          script: {
            onWait: (call, setUrl) => {
              if (call === 3) setUrl(CHECKPOINT_URL);
            },
          },
        },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#slow")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isHalt(caught));
    assert.equal(isLegDead(caught), false);
  });

  it("halts when a checkpoint lands after a click settle", async () => {
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23mid",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [cardBody(idAt(2), postText(2))],
            onWait: (call, setUrl) => {
              if (call === 1) setUrl(CHECKPOINT_URL);
            },
          },
        },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#mid")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isHalt(caught));
    assert.match((caught as Error).message, /re-harvest/);
  });

  it("starves the remaining surface once a sibling halts and discards partial posts", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        { fragment: "%23b", script: { url: CHECKPOINT_URL } },
        { fragment: "%23c", script: { initialBody: cardBody(idAt(3), postText(3)) } },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#a"), surface("#b"), surface("#c")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
        now: () => 0,
        rng: () => 0,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isHalt(caught));
    // rng=0 dispatches [B, C, A]: B halts, C completes, A never claims.
    assert.deepEqual(dispatchTranscript(factory), ["%23b", "%23c"]);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin\/#b HALT/.test(line)));
  });

  it("aborts the whole tick when a surface goes dead — the sibling's posts are discarded", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23dead", script: {} },
        { fragment: "%23ok", script: { initialBody: cardBody(idAt(2), postText(2)) } },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#dead"), surface("#ok")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
        now: () => 0,
        rng: () => 0,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isLegDead(caught));
    assert.match(
      (caught as Error).message,
      /no flagship-web response and no rendered post within 30000ms/,
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin\/#dead LEG DEAD/.test(line)));
  });

  it("skips a faulted navigation (warn) and keeps the sibling's posts", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23bad", script: { gotoError: "navigation failed" } },
        { fragment: "%23good", script: { initialBody: cardBody(idAt(2), postText(2)) } },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#bad"), surface("#good")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
    });
    assert.deepEqual(
      posts.map((post) => post.id),
      [`urn:li:activity:${idAt(2)}`],
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin\/#bad FAILED — navigation failed/.test(line)));
  });

  it("throws AllSurfacesFaulted with faulted === 2 when every navigation fails", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23x", script: { gotoError: "navigation failed" } },
        { fragment: "%23y", script: { gotoError: "navigation failed" } },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#x"), surface("#y")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
        now: () => 0,
        rng: () => 0,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isAllSurfacesFaulted(caught));
    assert.equal((caught as { faulted?: number }).faulted, 2);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.filter((line) => /FAILED/.test(line)).length, 2);
  });

  it("never launches a browser for an empty surface list", async () => {
    const built = { value: 0 };
    const profileDirs: unknown[] = [];
    const factory = fakeContextFactory({ built, profileDirs, scripts: [] });
    const posts = await fetchLinkedInPosts([], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.deepEqual(posts, []);
    assert.equal(built.value, 0);
    assert.deepEqual(profileDirs, []);
  });

  it("halts outrank leg-dead at the join when both flags set in one walk", async () => {
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23cp", script: { url: CHECKPOINT_URL } },
        { fragment: "%23dead", script: {} },
      ],
    });
    let caught: unknown;
    try {
      await fetchLinkedInPosts([surface("#cp"), surface("#dead")], {
        profileDir: PROFILE,
        contextFactory: factory,
        scrollRounds: 8,
        sleepFn: instantSleep,
        now: () => 0,
        rng: () => 0,
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(isHalt(caught));
    assert.equal(isLegDead(caught), false);
    assert.equal(isAllSurfacesFaulted(caught), false);
  });
});

describe("fetchLinkedInPosts surface shuffle (FR-5)", () => {
  it("dispatches [B, C, A] under rng=0 while output stays input order", async () => {
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        { fragment: "%23b", script: { initialBody: cardBody(idAt(2), postText(2)) } },
        { fragment: "%23c", script: { initialBody: cardBody(idAt(3), postText(3)) } },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#a"), surface("#b"), surface("#c")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
    });
    // The goto transcript proves the shuffle happened; reassembly is
    // structural (input order), independent of dispatch.
    assert.deepEqual(dispatchTranscript(factory), ["%23b", "%23c", "%23a"]);
    assert.deepEqual(
      posts.map((post) => post.id),
      [`urn:li:activity:${idAt(1)}`, `urn:li:activity:${idAt(2)}`, `urn:li:activity:${idAt(3)}`],
    );
  });
});

describe("pacing rides navigations", () => {
  it("pins the floor: the second navigation sleeps exactly PACE_MIN_MS under rng=0", async () => {
    const sleeps: number[] = [];
    let tick = 0;
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        { fragment: "%23b", script: { initialBody: cardBody(idAt(2), postText(2)) } },
      ],
    });
    await fetchLinkedInPosts([surface("#a"), surface("#b")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: (ms) => {
        sleeps.push(ms);
        tick += ms;
        return Promise.resolve();
      },
      now: () => tick,
      rng: () => 0,
    });
    assert.deepEqual(sleeps, [PACE_MIN_MS]); // B free; A waits the floor
    assert.deepEqual(dispatchTranscript(factory), ["%23b", "%23a"]);
  });

  it("keeps every navigation spacing inside [5s, 15s) under a seeded rng", async () => {
    const sleeps: number[] = [];
    let tick = 0;
    const five = ["#a", "#b", "#c", "#d", "#e"].map(surface);
    const factory = fakeContextFactory({
      scripts: five.map((s) => ({
        fragment: encodeURIComponent(s.value),
        script: { initialBody: cardBody(idAt(1), postText(1)) },
      })),
    });
    await fetchLinkedInPosts(five, {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: (ms) => {
        sleeps.push(ms);
        tick += ms;
        return Promise.resolve();
      },
      now: () => tick,
      rng: seededRng(2026_11_09),
    });
    assert.equal(sleeps.length, 4); // first navigation free; four reservations
    for (const ms of sleeps) {
      assert.ok(ms >= PACE_MIN_MS && ms < PACE_MAX_MS, `out of band: ${ms}`);
    }
  });

  it("reserves the pacing slot before sleeping, so a width-2 sibling never bursts", async () => {
    let releaseB!: () => void;
    const gateB = new Promise<void>((resolve) => {
      releaseB = resolve;
    });
    const sleeps: number[] = [];
    const heldSleeps: Array<() => void> = [];
    const sleepFn = (ms: number): Promise<void> => {
      sleeps.push(ms);
      return new Promise<void>((resolve) => {
        heldSleeps.push(resolve);
      });
    };
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        {
          fragment: "%23b",
          script: {
            initialBody: cardBody(idAt(2), postText(2)),
            initialGate: gateB, // B's response parks until released
          },
        },
      ],
    });
    const walk = fetchLinkedInPosts([surface("#a"), surface("#b")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: sleepFn,
      now: () => 0,
      rng: () => 0,
    });
    await flush();
    // rng=0 dispatches [B, A]: B takes the free slot (no sleep recorded),
    // A reserves the NEXT slot synchronously — its floor sleep is recorded
    // while B's response is still parked (reserve-before-sleep).
    assert.deepEqual(sleeps, [PACE_MIN_MS]);
    releaseB();
    await flush();
    heldSleeps[0]?.();
    const posts = await walk;
    // A never recorded a second sleep — its reservation was made while B
    // was in flight, not after B completed.
    assert.deepEqual(sleeps, [PACE_MIN_MS]);
    // Output order stays structural despite the [B, A] dispatch.
    assert.deepEqual(
      posts.map((post) => post.id),
      [`urn:li:activity:${idAt(1)}`, `urn:li:activity:${idAt(2)}`],
    );
  });
});

describe("walk guards and post shape", () => {
  it("exposes the tagged error guards", () => {
    assert.ok(isLegDead(legDead("because")));
    assert.equal(isLegDead(new Error("plain")), false);
    assert.ok(isHalt(halt("because")));
    assert.equal(isHalt(legDead("because")), false);
    const error = allSurfacesFaulted(2);
    assert.ok(isAllSurfacesFaulted(error));
    assert.equal(error.faulted, 2);
    assert.equal(isAllSurfacesFaulted(legDead("because")), false);
  });

  it("stamps every minted post with the surface pair and keeps the parser's fields whole", async () => {
    const factory = fakeContextFactory({
      scripts: [{ fragment: "%23x", script: { initialBody: cardBody(idAt(1), postText(1)) } }],
    });
    const posts = await fetchLinkedInPosts([surface("#x")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    const first = posts[0] as Post;
    assert.equal(first.platform, "linkedin");
    assert.equal(first.author, "linkedin-member");
    assert.equal(first.id, `urn:li:activity:${idAt(1)}`);
    assert.equal(
      first.permalink,
      `https://www.linkedin.com/feed/update/urn:li:activity:${idAt(1)}`,
    );
    assert.equal(first.timestamp, new Date(BASE_MS + 60_000).toISOString());
    assert.deepEqual(first.surfaces, [{ type: "linkedin", value: "#x" }]);
  });
});

describe("fetchLinkedInPosts capture bolt-in (capture-first, design 2026-11-13)", () => {
  it("captures BOTH arms when a sink rides — matched carries minted/fresh, unmatched omits them", async () => {
    const { sink, records } = recordingSink();
    const NOW_MS = Date.UTC(2026, 10, 13, 4, 24, 35);
    const ssrNoiseBody = row("n1", { tracking: { activityUrn: { activityId: idAt(51) } } });
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23cap",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [cardBody(idAt(2), postText(2))],
            noiseOnFirstSettle: [
              {
                url: () => LONG_FLAGSHIP_URL,
                status: () => 500,
                text: async () => cardBody(idAt(50), "noise 500 body"),
              },
              {
                // Misses LINKEDIN_RESPONSE_RE by URL — the SSR firehose class.
                url: () => "https://www.linkedin.com/flagship-web/rsc-action/actions/component",
                status: () => 200,
                text: async () => ssrNoiseBody,
              },
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#cap")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
      now: () => NOW_MS,
      rng: () => 0,
      minClicks: 0,
      captureSink: sink,
    });
    assert.equal(posts.length, 2);
    assert.equal(records.length, 4); // initial + click + two diagnostic bodies
    assert.deepEqual(
      records.map((rec) => rec.ordinal),
      [1, 2, 3, 4],
    ); // arrival order
    const [initial, click, noise500, ssr] = records;
    // Matched arm: minted/fresh present; received counts the body itself;
    // capturedAt rides the injected walk clock.
    assert.equal(initial?.matched, true);
    assert.equal(initial?.minted, 1);
    assert.equal(initial?.fresh, 1);
    assert.equal(initial?.received, 1);
    assert.equal(initial?.capturedAt, new Date(NOW_MS).toISOString());
    assert.equal(click?.matched, true);
    assert.equal(click?.minted, 1);
    assert.equal(click?.fresh, 1);
    assert.equal(click?.received, 2);
    // Unmatched arm: FULL url (the 80-char cut is the log line's, never the
    // record's), verbatim status, and NO minted/fresh keys at all.
    assert.equal(noise500?.matched, false);
    assert.equal(noise500?.status, 500);
    assert.equal(noise500?.url, LONG_FLAGSHIP_URL); // FULL — past any 80-char cut
    assert.equal("minted" in (noise500 ?? {}), false);
    assert.equal("fresh" in (noise500 ?? {}), false);
    assert.equal(ssr?.matched, false);
    assert.equal("minted" in (ssr ?? {}), false);
  });

  it("shares one ordinal counter across surfaces — ordinals stay unique within the walk", async () => {
    const { sink, records } = recordingSink();
    const factory = fakeContextFactory({
      scripts: [
        { fragment: "%23a", script: { initialBody: cardBody(idAt(1), postText(1)) } },
        { fragment: "%23b", script: { initialBody: cardBody(idAt(2), postText(2)) } },
      ],
    });
    await fetchLinkedInPosts([surface("#a"), surface("#b")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      captureSink: sink,
    });
    assert.deepEqual(
      records.map((rec) => rec.ordinal).sort((a, b) => a - b),
      [1, 2],
    );
    assert.deepEqual(records.map((rec) => rec.label).sort(), ["linkedin/#a", "linkedin/#b"]);
  });

  it("captures an SSR-shaped matched body with minted 0 / fresh 0", async () => {
    const { sink, records } = recordingSink();
    const factory = fakeContextFactory({
      scripts: [{ fragment: "%23ssr", script: { initialBody: emptyBody() } }],
    });
    await fetchLinkedInPosts([surface("#ssr")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      captureSink: sink,
    });
    assert.equal(records.length, 1);
    assert.equal(records[0]?.matched, true);
    assert.equal(records[0]?.minted, 0);
    assert.equal(records[0]?.fresh, 0);
  });

  it("never rejects on a failing sink and warns exactly once across repeated failures", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const { sink, records } = recordingSink({ failAfter: 0 });
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23failing",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [cardBody(idAt(2), postText(2))],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#failing")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      captureSink: sink,
    });
    await flush(); // drain the void'd sink rejections
    assert.deepEqual(records, []); // every write failed
    assert.deepEqual(
      posts.map((post) => post.id),
      [`urn:li:activity:${idAt(1)}`, `urn:li:activity:${idAt(2)}`],
    ); // the walk never noticed
    assert.equal(warns.mock.callCount(), 1); // one warn per walk, not per failure
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /linkedin-capture: sink failed/);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /disk full/);
  });
});

// --- the offline-capture doctrine oracle (follow-up 2026-11-13): this
// suite drives fetchLinkedInPosts DIRECTLY, so a future case handing the
// walk a production-default sink fails HERE instead of writing captures/
// into the repo. The imports gain access (node:fs/promises), dirname/join
// (node:path), fileURLToPath (node:url), and after joins the node:test
// import; the block sits before PROFILE at module top level.
const repoCaptures = join(dirname(fileURLToPath(import.meta.url)), "..", "captures");
const repoCapturesBefore = await access(repoCaptures).then(
  () => true,
  () => false,
);

after(async () => {
  if (!repoCapturesBefore) {
    await assert.rejects(() => access(repoCaptures), /ENOENT/);
  }
});

describe("seen-stop (design 2026-11-13)", () => {
  it("stops before round 1 when the initial body is fully seen — the pre-stop mints ride", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const seen = new Set([1, 2, 3].map((n) => `urn:li:activity:${idAt(n)}`));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23seenfull",
          script: {
            initialBody: cardBodyMany([
              [idAt(1), postText(1)],
              [idAt(2), postText(2)],
              [idAt(3), postText(3)],
            ]),
            clickBodies: [cardBody(idAt(4), postText(4))], // must never be reached
          },
        },
      ],
    });
    // The full 9-arg call — slot 9 carries the tick's seen set, so this
    // test doubles as the :722 threading pin (a dropped pass-through
    // leaves the walk the empty default, no stop fires, the rounds run).
    const posts = await fetchLinkedInPosts([surface("#seenfull")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      seenIds: seen,
    });
    const page = pageFor(factory, "%23seenfull");
    assert.deepEqual(page.clicks, []); // zero clicks — no round ever ran
    assert.equal(
      page.evaluates.some((script) => script.includes("loadMore")),
      false,
    ); // not even the round-1 DOM probe ran
    assert.equal(posts.length, 3); // the pre-stop mints ride the payload
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: urn:li:activity:${idAt(3)}`)));
    assert.ok(
      lines.some((line) => /OK — 3 post\(s\) from 1 response\(s\).*0 click\(s\) fired/.test(line)),
    );
  });

  it("a fresh unseen insert resets the streak — only consecutive seen ids stop the walk", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const seen = new Set([1, 2, 4, 5, 6].map((n) => `urn:li:activity:${idAt(n)}`));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23reset",
          script: {
            // Mints emerge in TIMESTAMP order (the parser's zip), so the
            // fresh id sits BETWEEN the seen ids: s1, s2, FRESH(3), s4 —
            // a naive seen-count reads 3 and stops before round 1; the
            // reset makes the true streak 1.
            initialBody: cardBodyMany([
              [idAt(1), postText(1)],
              [idAt(2), postText(2)],
              [idAt(3), postText(3)],
              [idAt(4), postText(4)],
            ]),
            clickBodies: [cardBody(idAt(5), postText(5)), cardBody(idAt(6), postText(6))],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#reset")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      seenIds: seen,
    });
    const page = pageFor(factory, "%23reset");
    assert.deepEqual(page.clicks, [1, 2]); // round 1 ran; the stop fires after round 2
    assert.equal(posts.length, 6); // 4 initial + 1 + 1
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: urn:li:activity:${idAt(6)}`)));
  });

  it("a re-served id never re-counts — the walk-local skip cannot tip the streak", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const seen = new Set([1, 2, 3].map((n) => `urn:li:activity:${idAt(n)}`));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23reserve",
          script: {
            initialBody: cardBodyMany([
              [idAt(1), postText(1)], // seen — streak 1
              [idAt(2), postText(2)], // seen — streak 2
            ]),
            clickBodies: [
              // Re-serves the walk-local idAt(1): the first-wins skip must
              // NOT accrue (a re-count would tip 2 → 3 and stop at this
              // round), and the fresh unseen id resets the streak to 0.
              cardBodyMany([
                [idAt(1), "second mint"],
                [idAt(33), postText(33)],
              ]),
              cardBody(idAt(31), postText(31)), // fresh unseen — stays reset
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#reserve")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 3,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      seenIds: seen,
    });
    const page = pageFor(factory, "%23reserve");
    assert.deepEqual(page.clicks, [1, 2, 3]); // all three rounds ran
    assert.equal(posts.length, 4); // 2 initial + 1 + 1 (the re-served id minted once)
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(
      lines.some((line) => line.includes("seen-stop:")),
      false,
    ); // the re-served id never re-counted; the fresh resets kept the streak low
  });

  it("tie round: the dry line prints with its increment, then the seen-stop line breaks", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const seen = new Set([1, 2, 3, 4].map((n) => `urn:li:activity:${idAt(n)}`));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23tie",
          script: {
            initialBody: cardBodyMany([
              [idAt(9), postText(9)], // fresh — streak stays 0
              [idAt(8), postText(8)],
            ]),
            clickBodies: [
              cardBody(idAt(1), postText(1)), // seen — streak 1, +1 new → dry 1/3
              cardBody(idAt(2), postText(2)), // seen — streak 2, +1 new → dry 2/3
              cardBody(idAt(3), postText(3)), // seen — streak 3 AND dry 3/3: the tie
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#tie")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 0,
      seenIds: seen,
    });
    const page = pageFor(factory, "%23tie");
    assert.deepEqual(page.clicks, [1, 2, 3]); // the tie breaks after round 3; round 4 never runs
    assert.equal(posts.length, 5); // 2 fresh + 3 seen, all minted pre-stop
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /\(dry 3\/3, total 5\)/.test(line)));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: urn:li:activity:${idAt(3)}`)));
  });
});

describe("walk fixes (N046, N047, N048)", () => {
  it("folds the seen streak in stream order, not body-completion order (N046)", async (t) => {
    // Four bodies fire in order: 1 fresh, 2-4 seen. Stream order says the
    // streak is 3 at body 4, so the stop names body 4's id. The bodies
    // complete in REVERSE (4, 3, 2), so a completion-order fold would name
    // body 2's id instead.
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const seen = new Set([2, 3, 4].map((n) => `urn:li:activity:${idAt(n)}`));
    const firstBody = cardBody(idAt(1), postText(1)); // fresh — resets the streak
    const secondBody = cardBody(idAt(2), postText(2)); // seen
    const thirdBody = cardBody(idAt(3), postText(3)); // seen
    const fourthBody = cardBody(idAt(4), postText(4)); // seen — the stream-order tip
    const bodies = [firstBody, secondBody, thirdBody, fourthBody];
    const gates: Array<{ promise: Promise<string>; resolve: (body: string) => void }> = [];
    const park = (): Promise<string> => {
      let resolve!: (body: string) => void;
      const promise = new Promise<string>((r) => {
        resolve = r;
      });
      gates.push({ promise, resolve });
      return promise;
    };
    // Release schedule, keyed by the 1-based waitForTimeout call count.
    // Call 1 is the liveness poll, 2 is round 1's after-scroll wait, and
    // 3.. are the round settles. A body fires at the settle BEFORE the next
    // call's onWait, so each release lands one call after its fire.
    const releaseAt: Record<number, number> = { 2: 1, 6: 4, 7: 3, 8: 2 };
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23race",
          script: {
            initialBody: firstBody,
            clickBodies: [secondBody, thirdBody, fourthBody],
            bodyGate: () => park(),
            onWait: (call) => {
              const fire = releaseAt[call];
              if (fire !== undefined) {
                const target = bodies[fire - 1];
                if (target !== undefined) gates[fire - 1]?.resolve(target);
              }
            },
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#race")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
      now: () => 0,
      rng: () => 0,
      minClicks: 8, // suppress the dry exit so every round runs
      seenIds: seen,
    });
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: urn:li:activity:${idAt(4)}`)));
    assert.equal(
      lines.some((line) => line.endsWith(`seen-stop: urn:li:activity:${idAt(2)}`)),
      false,
    );
    assert.equal(posts.length, 4);
  });

  it("slices the return to the cap when the drain overshoots it (N047)", async () => {
    // 100 posts in the initial body, 100 more in one click body: the loop's
    // cap check stops the rounds, but the listener keeps inserting during
    // the drain, so the map reaches 200. The return must be exactly 150,
    // and the 150 must be the NEWEST.
    const first = Array.from({ length: 100 }, (_, i) => [idAt(i + 1), postText(i + 1)] as const);
    const second = Array.from(
      { length: 100 },
      (_, i) => [idAt(i + 101), postText(i + 101)] as const,
    );
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23overcap",
          script: { initialBody: cardBodyMany(first), clickBodies: [cardBodyMany(second)] },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#overcap")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 8,
      sleepFn: instantSleep,
    });
    assert.equal(posts.length, 150);
    assert.equal(posts[0]?.id, `urn:li:activity:${idAt(51)}`);
    assert.equal(posts.at(-1)?.id, `urn:li:activity:${idAt(200)}`);
  });

  it("warns once when a listener arm throws a real fault (N048)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const { sink } = recordingSink();
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23fault",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            clickBodies: [cardBody(idAt(2), postText(2))],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#fault")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
      now: () => Number.NaN, // the capture stamp throws RangeError: Invalid time value
      rng: () => 0,
      minClicks: 0,
      captureSink: sink,
    });
    await flush();
    assert.equal(posts.length, 2); // the insert ran before the stamp threw
    const faults = warns.mock.calls
      .map((call) => String(call.arguments[0] ?? ""))
      .filter((line) => line.includes("body fault"));
    assert.equal(faults.length, 1); // warn once per walk, not per body
    assert.match(faults[0] ?? "", /Invalid time value/);
  });

  it("stays silent on the known page-close race (N048)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const factory = fakeContextFactory({
      scripts: [
        {
          fragment: "%23raceclose",
          script: {
            initialBody: cardBody(idAt(1), postText(1)),
            noiseOnFirstSettle: [
              {
                url: () => PAGINATION_URL,
                status: () => 200,
                text: async () => {
                  throw new Error("Response body is unavailable");
                },
              },
            ],
          },
        },
      ],
    });
    const posts = await fetchLinkedInPosts([surface("#raceclose")], {
      profileDir: PROFILE,
      contextFactory: factory,
      scrollRounds: 1,
      sleepFn: instantSleep,
    });
    await flush();
    assert.equal(posts.length, 1);
    assert.equal(
      warns.mock.calls.some((call) => String(call.arguments[0] ?? "").includes("body fault")),
      false,
    );
  });
});
