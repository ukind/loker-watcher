import type { LinkedinSurface } from "./config-file.js";
/**
 * The LinkedIn surface walk (N042b): one paced navigation plus up to
 * scrollRounds "Load more" clicks, parsing every intercepted flagship-web
 * response — moved verbatim out of linkedin-fetch.ts, with its 14 tuning
 * constants and its two JS snippets.
 *
 * The pacing gate does NOT live here: the walk never calls it.
 * fetchLinkedInPosts awaits gate.wait() and only then calls this function,
 * and the walk's signature has no gate parameter. The gate, defaultSleep,
 * PACE_MIN_MS, PACE_MAX_MS, LINKEDIN_FETCH_CONCURRENCY, and
 * LINKEDIN_DEFAULT_SCROLL_ROUNDS stay orchestration-side in
 * linkedin-fetch.ts. The walk's trailing options live in WalkLinkedInDeps
 * (N069); scrollRounds stays a REQUIRED deps field — the caller passes its
 * resolved value, so the default constant never moves here.
 */
import type { ContextLike } from "./fetch-threads.js";
import { HALT_CHECKPOINT_REASON } from "./linkedin-behavior.js";
import {
  CAPTURE_SCHEMA_VERSION,
  type CaptureSink,
  type CaptureWarnState,
  captureOnce,
} from "./linkedin-capture.js";
import { halt, legDead } from "./linkedin-context.js";
import {
  buildContentSearchUrl,
  collectLinkedInPosts,
  LINKEDIN_RESPONSE_RE,
} from "./linkedin-parser.js";
import {
  ACTIVITY_ID_RE,
  DOM_PROBE_JS,
  isPageCloseRace,
  LINKEDIN_CHECKPOINT_URL_RE,
  LINKEDIN_FIRST_RESPONSE_POLL_MS,
  LINKEDIN_FIRST_RESPONSE_TIMEOUT_MS,
  LINKEDIN_LOAD_MORE_WAIT_MS,
  LINKEDIN_MAX_DRY_ROUNDS,
  LINKEDIN_MAX_POSTS,
  LINKEDIN_MIN_GAIN,
  LINKEDIN_NAV_TIMEOUT_MS,
  LINKEDIN_SETTLE_MS,
  LINKEDIN_XHR_DRAIN_MS,
  LOAD_MORE_SELECTOR,
  SCROLL_JS,
  SEEN_STOP_CONSECUTIVE,
} from "./linkedin-walk-static.js";
import type { Post } from "./types.js";

/**
 * Walk one LinkedIn surface in the shared browser context: navigate the
 * content-search URL, wait for the first flagship-web response, then
 * click "Load more" until dry rounds, the click ceiling (scrollRounds,
 * the config knob shared with the Threads walk) or the post cap stops
 * the loop.
 *
 * Fault vocabulary (design decision "Fault vocabulary re-mapped"):
 * - a checkpoint/login/authwall page URL — checked after the navigation,
 *   on every liveness poll tick, and after every click settle — throws
 *   the tagged HaltError carrying HALT_CHECKPOINT_REASON (FR-7: the
 *   operator-cleared latch, one alarm; never leg-dead);
 * - no flagship-web response inside the liveness window throws the
 *   tagged LegDeadError (a dead session is routine — the b1/b2 plain-
 *   Error class never reaches the join);
 * - a page still on the search URL with zero posts is a success — the
 *   OK — 0 post(s) log, defb8af.
 *
 * The response join attaches BEFORE the navigation: the initial results
 * ride the page's first /flagship-web/ response, and each Load-more
 * click rides a pagination response (the only pagination trigger —
 * scrolling fires nothing, verified live 2026-11-11). Bodies parse
 * through the pure parser; minted posts dedupe first-wins by urn, and
 * the OK line counts bodies that CARRIED posts (N008: parsed, not
 * received).
 *
 * Capture (design 2026-11-13, capture-first): when a sink rides the walk,
 * BOTH listener arms record the raw body as one CaptureRecord — the
 * matched arm adds minted/fresh, the unmatched diagnostic arm omits them.
 * captureOrdinal is the SHARED per-tick counter minted by
 * fetchLinkedInPosts (D7), incremented synchronously after each body read
 * so filenames stay unique and arrival-ordered across surfaces within the
 * session stamp. captureOnce is fire-and-forget: a sink rejection never
 * rejects the walk and warns once per surface walk (D4). A sink-less walk
 * captures nothing.
 */
/**
 * The walk's options (N069): the seven trailing positional parameters of
 * walkLinkedInSurface collapsed into one object — the FetchLinkedInDeps
 * idiom (optional fields with "Default: ..." JSDoc, defaults resolved at
 * the top of the function). `context` and `surface` stay positional (the
 * required lead pair, the "`surfaces` stays first positional" doctrine).
 * `scrollRounds` and `captureOrdinal` are REQUIRED deps fields: the walk
 * header keeps the scroll-rounds default orchestration-side (the caller
 * always passes its resolved value) and the ordinal is the shared
 * per-tick counter minted by fetchLinkedInPosts (D7 — a walk-minted
 * default would break cross-surface filename uniqueness). `captureSink`
 * is the one `| undefined` field: exactOptionalPropertyTypes forbids
 * assigning undefined to a plain optional field (the contextFactory
 * rule, src/linkedin-fetch.ts:124-127).
 */
interface WalkLinkedInDeps {
  /** Load-more click ceiling (the config knob). Required: the caller resolves it. */
  scrollRounds: number;
  /** The probe's Load-more click floor. Default: 0 (no floor — the tick's shape). */
  minClicks?: number;
  /** Seen ids feeding the consecutive-seen stop. Default: a FRESH empty set per call. */
  seenIds?: ReadonlySet<string>;
  /** Capture sink. Default: undefined — capture DISABLED. */
  captureSink?: CaptureSink | undefined;
  /** Shared per-tick capture ordinal minted by fetchLinkedInPosts (D7). Required. */
  captureOrdinal: { value: number };
  /** Clock for the capture stamps. Default: Date.now. */
  nowFn?: () => number;
  /** Log label. Default: `linkedin/${surface.value}`. */
  label?: string;
}

export async function walkLinkedInSurface(
  context: ContextLike,
  surface: LinkedinSurface,
  deps: WalkLinkedInDeps,
): Promise<Post[]> {
  // Defaults resolved once, at the top (the FetchLinkedInDeps idiom).
  const label = deps.label ?? `linkedin/${surface.value}`;
  const scrollRounds = deps.scrollRounds;
  const minClicks = deps.minClicks ?? 0;
  const seenIds = deps.seenIds ?? new Set<string>();
  const captureSink = deps.captureSink;
  const captureOrdinal = deps.captureOrdinal;
  const nowFn = deps.nowFn ?? Date.now;
  const page = await context.newPage();
  const posts = new Map<string, Post>();
  let received = 0; // matched flagship-web bodies fully read — the liveness signal
  let parsed = 0; // bodies that carried at least one post — the OK-line counter (N008)
  const captureWarn: CaptureWarnState = { warned: false };
  let seenStreak = 0; // consecutive first-wins inserts of seen ids — the seen-stop signal
  let lastSeenId = ""; // the id that tipped the streak — named by the seen-stop line
  // Stream-order fold (N046): the listener arms are microtask continuations
  // after `await response.text()`, so two bodies can complete out of fire
  // order. The sequence number is minted SYNCHRONOUSLY when the arm starts —
  // before the try, before the await — and every (id, seen) entry carries
  // it. The fold recomputes the streak from scratch in seq order, so a body
  // that fires early but completes late cannot reset a streak that stream
  // order says should stand. Bounded by the post cap plus drain inserts.
  let seenSeq = 0;
  const seenEntries: Array<{ seq: number; id: string; seen: boolean }> = [];
  const foldSeenStreak = (): void => {
    let streak = 0;
    let last = lastSeenId;
    for (const entry of [...seenEntries].sort((a, b) => a.seq - b.seq)) {
      if (entry.seen) {
        streak += 1;
        last = entry.id;
      } else {
        streak = 0;
      }
    }
    seenStreak = streak;
    lastSeenId = last;
  };
  // Body-fault warn-once (N048): the two listener arms swallow the known
  // page-close race, but a parser RangeError or a capture-path RangeError
  // must not look identical to it. First real fault per walk warns; later
  // ones stay quiet (the captureOnce policy).
  const bodyFaultWarn: CaptureWarnState = { warned: false };
  const warnBodyFault = (arm: string, error: unknown): void => {
    if (bodyFaultWarn.warned) return;
    bodyFaultWarn.warned = true;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `fetch: ${label} ${arm} body fault (first this walk; further faults stay quiet) — ${message}`,
    );
  };
  const assertNoCheckpoint = (): void => {
    // url() is the optional Slice 3 seam; absence (a pre-Slice-3 double)
    // reads as no checkpoint. The production adapters always supply it.
    if (LINKEDIN_CHECKPOINT_URL_RE.test(page.url?.() ?? "")) throw halt(HALT_CHECKPOINT_REASON);
  };

  // Attach before navigation: the initial results stream through the
  // page's first flagship-web response. The parser never throws, so the
  // one catch guards only the body read racing the page close.
  const attachLinkedInResponseListener = (): void => {
    page.on("response", (response) => {
      const url = response.url();
      const matched = LINKEDIN_RESPONSE_RE.test(url) && response.status() === 200;
      // Diagnostic (live rehearsal 2026-11-11): an UNMATCHED flagship-web body
      // is read once and named with what it carries. A headed run failed LEG
      // DEAD while the page fired five flagship responses — the results were
      // arriving on an endpoint LINKEDIN_RESPONSE_RE does not match, and
      // nothing said so. This line makes that visible instead of silent.
      if (!matched && /flagship-web/i.test(url)) {
        void (async () => {
          try {
            const body = await response.text();
            // Capture-first (design 2026-11-13): the diagnostic arm records
            // the body too — the SSR firehose (ids=0, markers=0) is a REAL
            // response, and the replay needs it (commit 9fa2a7e).
            if (captureSink !== undefined) {
              captureOrdinal.value += 1;
              captureOnce(
                captureSink,
                {
                  schemaVersion: CAPTURE_SCHEMA_VERSION,
                  capturedAt: new Date(nowFn()).toISOString(),
                  label,
                  ordinal: captureOrdinal.value,
                  received,
                  url,
                  status: response.status(),
                  matched: false,
                  body,
                },
                captureWarn,
              );
            }
            const ids = new Set([...body.matchAll(ACTIVITY_ID_RE)].map((m) => m[1])).size;
            const markers = (body.match(/legacyControlName":"commentary_text/g) || []).length;
            console.log(
              `fetch: ${label} flagship (unmatched): ${response.status()} ids=${ids} markers=${markers} ${url.slice(0, 80)}`,
            );
          } catch (error) {
            // The body read can race the page close — that class stays
            // silent. Anything else is a real fault: warn once per walk.
            if (!isPageCloseRace(error)) warnBodyFault("unmatched", error);
          }
        })();
        return;
      }
      if (!matched) return;
      // Mint the stream-order sequence SYNCHRONOUSLY, before the try and
      // before the await: this is the body's FIRE order, not its completion
      // order (N046).
      seenSeq += 1;
      const seq = seenSeq;
      void (async () => {
        try {
          const body = await response.text();
          received += 1;
          const minted = collectLinkedInPosts(body);
          let fresh = 0;
          for (const post of minted) {
            if (posts.has(post.id)) continue; // first-wins by urn
            posts.set(post.id, post);
            // The entry carries the PRE-AWAIT seq: id and seen only exist
            // after the parse, but the order is the fire order.
            seenEntries.push({ seq, id: post.id, seen: seenIds.has(post.id) });
            fresh += 1;
          }
          // Fold in seq order, not completion order (N046).
          if (fresh > 0) foldSeenStreak();
          if (minted.length > 0) parsed += 1;
          // Extensive logging (live rehearsal 2026-11-11): every body names
          // its size, its mint count, and how many were NEW. Without this,
          // "no body arrived" and "body arrived, all duplicates" look alike.
          console.log(
            `fetch: ${label} body ${received}: ${body.length}B — ${minted.length} minted, ${fresh} new, ${minted.length - fresh} dup (total ${posts.size})`,
          );
          // Capture-first (design 2026-11-13): the matched arm adds minted/
          // fresh to the envelope — the replay names the mint decision per
          // row against these facts.
          if (captureSink !== undefined) {
            captureOrdinal.value += 1;
            captureOnce(
              captureSink,
              {
                schemaVersion: CAPTURE_SCHEMA_VERSION,
                capturedAt: new Date(nowFn()).toISOString(),
                label,
                ordinal: captureOrdinal.value,
                received,
                url,
                status: response.status(),
                matched: true,
                body,
                minted: minted.length,
                fresh,
              },
              captureWarn,
            );
          }
        } catch (error) {
          // The body read can race the page close — that class stays silent.
          if (!isPageCloseRace(error)) warnBodyFault("matched", error);
        }
      })();
    });
  };
  attachLinkedInResponseListener();

  try {
    await page.goto(buildContentSearchUrl(surface.value), {
      waitUntil: "domcontentloaded",
      timeout: LINKEDIN_NAV_TIMEOUT_MS,
    });
    // Log the landing URL BEFORE the checkpoint check: a halt that fires
    // first leaves the operator without the URL that tripped it.
    console.log(`fetch: ${label} landed: ${page.url?.() ?? "?"}`);
    assertNoCheckpoint();
    // The DOM carries no ids, so there is no hydration probe: the initial
    // results ride the first flagship-web response instead. A checkpoint
    // redirect can land on any poll tick — the per-tick URL re-check keeps
    // the halt class ahead of the dead-session timeout.
    // Liveness (REVISED 2026-11-11T20:00+0700, measured): the initial
    // results are SERVER-RENDERED. The page fires actions/component,
    // server-request and app-config — all with ids=0 markers=0 — and no
    // flagship-web body carrying posts. Waiting for one therefore times
    // out on a perfectly healthy page (the LEG DEAD this replaces). The
    // real signal is the DOM: the lazy column renders post cards. A
    // flagship body still counts, so either satisfies liveness.
    const maxPolls = Math.ceil(
      LINKEDIN_FIRST_RESPONSE_TIMEOUT_MS / LINKEDIN_FIRST_RESPONSE_POLL_MS,
    );
    let polls = 0;
    let domPosts = 0;
    while (received === 0 && domPosts === 0 && polls < maxPolls) {
      await page.waitForTimeout(LINKEDIN_FIRST_RESPONSE_POLL_MS);
      assertNoCheckpoint();
      domPosts = Number(
        await page.evaluate(
          `document.querySelectorAll('[data-testid="lazy-column"] > div').length`,
        ),
      );
      polls += 1;
    }
    if (received === 0 && domPosts === 0) {
      throw legDead(
        `no flagship-web response and no rendered post within ${LINKEDIN_FIRST_RESPONSE_TIMEOUT_MS}ms — the session may be dead`,
      );
    }
    console.log(`fetch: ${label} liveness: ${received} body(ies), ${domPosts} rendered post(s)`);
    // The adapter's locator is already the first text match; a transient
    // 0-match is a harmless dry round (the artifact's dry-round exit).
    const loadMore = page.locator(LOAD_MORE_SELECTOR);
    let dryRounds = 0;
    let clicks = 0;
    for (let round = 1; round <= scrollRounds && posts.size < LINKEDIN_MAX_POSTS; round += 1) {
      // Seen-stop, pre-round (design 2026-11-13): a streak accrued by the
      // initial body stops before ANY round work — no DOM probe, no click.
      // The pre-stop mints ride the payload; the hosted chain dedupes them.
      if (seenStreak >= SEEN_STOP_CONSECUTIVE) {
        console.log(`fetch: ${label} seen-stop: ${lastSeenId}`);
        break;
      }
      const before = posts.size;
      let clicked = false;
      let clickError = "";
      if (round === 1) {
        // One-shot DOM probe (live rehearsal 2026-11-11): a waitFor timeout
        // cannot distinguish "no button in the DOM" from "button present but
        // off-screen". Measured 18:15: loadMore 0 with 54 buttons present and
        // docH === viewportH — the button is absent and the document does not
        // scroll. The column metrics separate "column is scrollable and we
        // scrolled the wrong node" from "the page variant has no pagination".
        const domProbe = await page.evaluate(DOM_PROBE_JS);
        console.log(`fetch: ${label} dom probe (before scroll): ${String(domProbe)}`);
      }
      try {
        // Scroll the LAZY COLUMN, not the window (live rehearsal
        // 2026-11-11): the results live in [data-testid="lazy-column"],
        // which has its own scroll container — window.scrollTo moves
        // nothing ("no movement - page already at the top"). Scroll the
        // column to its end, then bring the button into view if it has
        // rendered. The return value names which case we are in.
        const scrollResult = await page.evaluate(SCROLL_JS);
        if (round === 1) {
          console.log(`fetch: ${label} scroll: ${String(scrollResult)}`);
          // Re-probe AFTER the scroll settles: the button may render
          // asynchronously once the column moves.
          await page.waitForTimeout(1_500);
          const after = await page.evaluate(DOM_PROBE_JS);
          console.log(`fetch: ${label} dom probe (after scroll): ${String(after)}`);
        }
        await loadMore.waitFor({ state: "visible", timeout: LINKEDIN_LOAD_MORE_WAIT_MS });
        await loadMore.click();
        clicked = true;
      } catch (error) {
        // No clickable button this round: the feed ended, or the next
        // batch is slow — a harmless dry round, no settle owed. The
        // message rides the log so "no button" and "clicked, no posts"
        // never look alike (live rehearsal 2026-11-11).
        clickError = error instanceof Error ? error.message : String(error);
      }
      if (clicked) {
        clicks += 1;
        // The settle window is the deleted walk's constant, unchanged: a
        // body that lands later costs ONE dry round and recovers on the
        // next good round (dryRounds resets below) — the same recovery the
        // Threads loop relies on (src/fetch-threads.ts:437-438).
        await page.waitForTimeout(LINKEDIN_SETTLE_MS);
        assertNoCheckpoint();
      }
      // Gain is the deduped map's growth: NEW posts only, never a re-served
      // urn — the same rule as the Threads loop (src/fetch-threads.ts:445).
      const gained = posts.size - before;
      const outcome = clicked ? "fired" : `no button (${clickError})`;
      if (gained < LINKEDIN_MIN_GAIN) {
        dryRounds += 1;
        console.log(
          `fetch: ${label} click ${round}: ${outcome} +${gained} new (dry ${dryRounds}/${LINKEDIN_MAX_DRY_ROUNDS}, total ${posts.size})`,
        );
      } else {
        dryRounds = 0;
        console.log(
          `fetch: ${label} click ${round}: ${outcome} +${gained} new (total ${posts.size})`,
        );
      }
      // Seen-stop, post-log (design 2026-11-13, "print both lines"): on a
      // tie round the dry line above prints with its increment, THEN this
      // line breaks — ahead of the relocated dry exit below.
      if (seenStreak >= SEEN_STOP_CONSECUTIVE) {
        console.log(`fetch: ${label} seen-stop: ${lastSeenId}`);
        break;
      }
      // The probe's floor: the dry exit may not fire before minClicks
      // clicks have landed, so one probe run samples several bodies
      // (live rehearsal 2026-11-11: 3 posts per body). The floor governs
      // only rounds that actually clicked: `clicks` increments inside
      // `if (clicked)`, so once the button is gone the floor is
      // unreachable and must not hold the loop — an absent button would
      // otherwise burn every remaining round on a 5s waitFor timeout
      // (measured: 8 rounds x 5s = 40s; live 2026-11-17: dry 8/3 with
      // minClicks 5 unmet). `clicks === 0` is subsumed by `!clicked`.
      // REVISED 2026-11-17 (FRD 2026-11-17_07-34-52): the old
      // `(clicks === 0 || clicks >= minClicks)` let the floor block the
      // exit forever once clicks stopped landing (0 < clicks < minClicks).
      if (
        gained < LINKEDIN_MIN_GAIN &&
        dryRounds >= LINKEDIN_MAX_DRY_ROUNDS &&
        (clicks >= minClicks || !clicked)
      ) {
        break;
      }
    }
    // Let in-flight response bodies settle before the page goes away.
    await page.waitForTimeout(LINKEDIN_XHR_DRAIN_MS);
    console.log(
      `fetch: ${label} OK — ${posts.size} post(s) from ${parsed} response(s), ${received} body(ies) received, ${clicks} click(s) fired`,
    );
    // The cap is a real bound (N047): the listener keeps inserting during
    // the drain, so the map can exceed LINKEDIN_MAX_POSTS. Map order is
    // ARRIVAL order, not recency — each body mints ascending, but a later
    // page carries older posts — so a plain slice would keep the wrong 150.
    // Sort by derived timestamp and keep the newest.
    const collected = [...posts.values()];
    if (collected.length <= LINKEDIN_MAX_POSTS) return collected;
    return collected
      .sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0))
      .slice(-LINKEDIN_MAX_POSTS);
  } finally {
    await page.close();
  }
}
