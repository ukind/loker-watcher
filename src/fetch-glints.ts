/**
 * The Glints leg's ORCHESTRATION (design 2026-12-05, Slice 7): the hosted
 * anonymous walk's one entry — the committed episode read (D5), ONE shared
 * browser context, ONE paced origin navigation (D2 — the allowed main
 * board, GLINTS_ORIGIN_URL; the shared page every surface's evaluate arm
 * POSTs from), the runPool surface walk, the join, the cross-surface
 * merge + the newest-first enrichment (D4), the stamp-at-slot-write, and
 * the committed episode sequence (D5).
 *
 * THE SEAM (the fetchLinkedInPosts shape, src/linkedin-fetch.ts): the
 * surfaces stay the first positional parameter; every knob rides the
 * deps object with "Default: ..." JSDoc, defaults resolved once at the
 * top. The hosted run (src/index.ts, Slice 9) partitions the glints
 * surfaces out of the raw config and calls this; the live spike
 * (scripts/probe-glints.ts, Slice 10) drives the same function read-only.
 *
 * THE JOIN (D11): a 403 anywhere — the origin navigation, a surface's
 * primary POST, the fallback arm's captured XHR — is the Cloudflare
 * challenge signal, and a challenge is IP-level, not surface-level: the
 * first blocked surface DRAINS the pool (the linkedin-fetch deadReason
 * shape — in-flight workers finish, no new claims), and the join throws
 * the tagged GlintsBlocked. When EVERY surface faulted without a
 * challenge (the schema-break signature), the join throws the tagged
 * GlintsAllFaulted. A PARTIAL fault publishes the survivors (the
 * LinkedIn D13 precedent). Both tagged errors re-throw AFTER the episode
 * sequence completes — the probe (Slice 10) catches them through this
 * module's re-exports (the D11 placement amendment), and the hosted arm
 * (Slice 9) catches them into the leg line: FR-8, a dark leg degrades
 * the run, never fails it. Every OTHER fault (a browser-launch failure,
 * an origin navigation timeout, a bug) stays fail-visible — the raw
 * propagate is the hosted arm's belt-catch business (the D12 mirror),
 * not a silent swallow.
 *
 * THE EPISODE SEQUENCE (D5, the judge-health discipline): the PRE-WALK
 * read, the walk, then send-then-flush — notify-before-persist, the
 * repo's convention, a deliberate divergence from the exhaustion path's
 * flush-first (src/index.ts:126-135 — that run is dying and the flush
 * must beat the exit; this leg degrades and continues, so the alarm
 * fires first). The flush stays UNCONDITIONAL across the send's failure
 * (a failed send still opens the bit — the judge-health accepted cost).
 * The file stays ABSENT until the first blocked tick (the watch.yml
 * Commit state guard): blocked always flushes, an ok tick flushes ONLY
 * to close an open episode (the recovery), and a faulted tick never
 * touches it (a different failure is not a recovery — and the
 * change-gated flush is a no-op for a preserved bit anyway).
 *
 * THE STAMP (the stamp-at-slot-write precedent): the enricher mints
 * unstamped posts (D4 — the enrichment merges candidates ACROSS
 * surfaces), so the id→first-surface map built at merge time (config
 * order, first-wins — the same winner the enricher's dedupe picks)
 * supplies the stamp; the stamp never fights the selection.
 *
 * THE GATE (D7): minted here with glints-specific constants — the
 * LinkedIn gate is module-private to a PC-leg module, and the hosted
 * band may differ at the post-launch retune (lesson 8). One shared
 * closure per walk, passed to the surface walk AND the enricher; the
 * rate is pacing-bound, not width-bound (reserve-before-sleep, the
 * linkedin-fetch shape).
 *
 * Testability: importing this module never loads Playwright — the
 * ContextFactory seam rides fetch-threads.ts (the one dynamic import
 * lives inside its default factory, which this module imports as the
 * production default), and the offline suite injects structural
 * ContextLike doubles, a recording capture sink, a temp leg path, and a
 * fake transport. The default capture sink is the PRODUCTION sink
 * (capture ON for the hosted walk — the capture-first precondition,
 * lesson 6; the walk's and the enricher's own defaults are disabled, so
 * npm test never writes captures/ — every suite injects).
 */
import type { Transporter } from "nodemailer";
import { GLINTS_LEG_PATH } from "./config.js";
import type { GlintsSurface } from "./config-file.js";
import { resolveEmailConfig, sendGlintsBlockedAlarm } from "./email.js";
import {
  type ContextFactory,
  chromiumContextFactory,
  hardenedChromiumContextFactory,
  type PageLike,
  type ResponseLike,
} from "./fetch-threads.js";
import { type GlintsCaptureSink, makeGlintsCaptureSink } from "./glints-capture.js";
import { enrichGlintsCandidates, type GlintsPacingGate } from "./glints-enrich.js";
import {
  flushGlintsLeg,
  type GlintsLegLine,
  type GlintsLegStatus,
  glintsEpisodeAlarmDue,
  loadGlintsLeg,
  nextGlintsLegFile,
} from "./glints-leg.js";
import type { GlintsCandidate } from "./glints-parser.js";
import {
  GLINTS_ORIGIN_URL,
  type GlintsAllFaulted,
  type GlintsAllPaginationSummary,
  type GlintsBlocked,
  glintsAllFaulted,
  glintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
  walkGlintsSurface,
} from "./glints-walk.js";
import { runPool } from "./pool.js";
import { type SleepFn, sleep } from "./sleep.js";
import type { Post } from "./types.js";

// The D11 placement amendment: the tagged errors are DEFINED in
// glints-walk.ts (the walk throws glintsBlocked while this module imports
// the walk — defining them here forces a cycle) and re-exported here so
// the probe (Slice 10) reaches the vocabulary through ONE import.
export {
  type GlintsAllFaulted,
  type GlintsBlocked,
  glintsAllFaulted,
  glintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
};

/**
 * Pace floor: minimum spacing between the walk's network actions (the
 * origin navigation, each surface's primary POST, each fallback
 * navigation, each detail navigation), shared across surfaces (D7 — one
 * gate per walk, minted here and passed to the walk and the enricher).
 * The repo's only measured band (the LinkedIn profile); a pre-spike
 * planning value marked for the post-launch retune (lesson 8).
 */
export const GLINTS_PACE_MIN_MS = 5_000;

/**
 * Pace ceiling: EXCLUSIVE upper bound of the spacing draw (the
 * reserve-before-sleep shape — floor() keeps a draw at most MAX - 1 ms,
 * the linkedin-fetch idiom).
 */
export const GLINTS_PACE_MAX_MS = 15_000;

/** Walk width. The pacing gate, not this number, bounds the request rate (the LinkedIn precedent). */
const GLINTS_FETCH_CONCURRENCY = 2;

/** The origin navigation timeout (the NAV_TIMEOUT_MS precedent, src/fetch-threads.ts). */
const GLINTS_NAV_TIMEOUT_MS = 30_000;

/** Injectable jitter for the pacing gate (the linkedin-behavior shape, kept local — no PC-leg import). */
type RandomFn = () => number;

/**
 * The walk's options (the FetchTickDeps idiom, src/linkedin-fetch.ts):
 * `surfaces` stays the first positional parameter; every knob rides here
 * with "Default: ..." JSDoc, defaults resolved once at the top.
 */
export interface FetchGlintsDeps {
  /** Browser-context factory — the ANONYMOUS zero-arg call (the logged-out Threads precedent, src/fetch-threads.ts:232). Default: the shared chromium factory. */
  contextFactory?: ContextFactory | undefined;
  /** Environment for the blocked alarm's email config. Default: process.env. */
  env?: Record<string, string | undefined>;
  /** SMTP transport for the blocked alarm. Default: undefined — sendText's nodemailer production default. */
  transport?: Transporter | undefined;
  /** The committed leg file (D5). Default: GLINTS_LEG_PATH. */
  legPath?: string;
  /** Capture sink. Default: makeGlintsCaptureSink() — the PRODUCTION sink (capture ON for the hosted walk; the offline suite injects a recording closure). */
  captureSink?: GlintsCaptureSink | undefined;
  /** Detail-page cap (D4). Default: ENRICHMENT_CAP (src/glints-enrich.ts) — injectable for the probe and this suite; NOT a watcher.config.json key. */
  enrichmentCap?: number;
  /** Clock for the pacing gate and the capture stamps. Default: Date.now. */
  now?: () => number;
  /** Injectable sleep for the pacing gate. Default: the shared sleep seam (src/sleep.ts). */
  sleepFn?: SleepFn;
  /** Jitter draw for the pacing gate. Default: Math.random. */
  rng?: RandomFn;
  /**
   * Resolved storage-state path for an authenticated Glints session
   * (the caller resolves the secret and owns the session-dir cleanup).
   * Default: undefined — the anonymous walk, current factory, current
   * single-page behavior (D8).
   */
  sessionStatePath?: string | undefined;
  /**
   * Recent-distinct proxy target for the authenticated 'all' walk.
   * Forwarded only with sessionStatePath and recentCutoffMs present.
   * Default: undefined — no pagination.
   */
  allTarget?: number | undefined;
  /**
   * Epoch-ms recency cutoff for the proxy count (caller computes
   * now - recencyHours * 3_600_000). Default: undefined — no pagination.
   */
  recentCutoffMs?: number | undefined;
}

/** The hosted glints leg's outcome (the PayloadRead shape, src/linkedin-payload.ts). */
export interface GlintsFetchResult {
  /** The stamped, enriched posts — newest-first, at most the cap (D4). Empty on blocked/faulted. */
  posts: Post[];
  /** The leg line (D11) for the heartbeat/digest riders; undefined ONLY on the zero-surface guard (no leg, no line — the linkedin arm precedent). */
  leg: GlintsLegLine | undefined;
  /**
   * Authenticated 'all' pagination evidence (target, recentDistinct,
   * pages, stopReason); undefined on anonymous and keyword-only walks.
   * The Slice 3 probe reads it — the enrichment cap hides supply.
   */
  allWalk?: GlintsAllPaginationSummary | undefined;
  /**
   * Pre-stamp 'all' membership (D7, Slice 4): ids the 'all' surface
   * returned, collected at merge time before the singleton first-wins
   * stamp. Present only when the authenticated 'all' walk produced
   * pagination evidence ('allWalk' present — the same gate as the card
   * cohort); an empty set is a walked 'all' with zero rows. Absent on
   * the anonymous path and when the 'all' surface faulted (Slice 5
   * reports unknown, never a false zero). The Slice 5 count seam
   * intersects this set with the recent pending-pair posts.
   */
  allSurfaceIds?: ReadonlySet<string> | undefined;
}

/**
 * The glints pacing gate (D7 — minted here, glints-specific constants,
 * NOT the LinkedIn gate: that one is module-private to a PC-leg module,
 * and the hosted band may differ at the post-launch retune).
 * Reserve-before-sleep (the linkedin-fetch shape): the stamp advances
 * synchronously on entry, so concurrent workers never compute the same
 * wake time — the rate is pacing-bound, not width-bound.
 */
function makeGlintsPacingGate(
  now: () => number,
  sleepFn: SleepFn,
  rng: RandomFn = Math.random,
): GlintsPacingGate {
  let nextFreeAt = Number.NEGATIVE_INFINITY;
  return {
    wait: async () => {
      const slotAt = Math.max(now(), nextFreeAt);
      nextFreeAt =
        slotAt + Math.floor(GLINTS_PACE_MIN_MS + rng() * (GLINTS_PACE_MAX_MS - GLINTS_PACE_MIN_MS));
      const waitMs = slotAt - now();
      if (waitMs > 0) {
        await sleepFn(waitMs);
      }
    },
  };
}

/**
 * The walk's single navigation (D2): the allowed main board. The page is
 * shared by every surface's primary arm — the evaluate POSTs ride it — so
 * only this module navigates or closes it. A 403 answer is the challenged
 * navigation (D11's blocked signal — the challenge is IP-level, so the
 * walk would fail everywhere); every other fault stays a plain error for
 * the caller's belt catch (the D12 mirror, Slice 9).
 */
async function navigateOrigin(page: PageLike): Promise<number> {
  const landed = await page.goto(GLINTS_ORIGIN_URL, {
    waitUntil: "domcontentloaded",
    timeout: GLINTS_NAV_TIMEOUT_MS,
  });
  const response = asResponseLike(landed);
  if (response === null) return 200; // a double whose goto returns no response — assume landed
  return response.status();
}

/** Narrow PageLike.goto's `unknown` return (the glints-enrich precedent — the verbatim body is the capture contract). */
function asResponseLike(value: unknown): ResponseLike | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.url !== "function") return null;
  if (typeof record.status !== "function") return null;
  if (typeof record.text !== "function") return null;
  return value as ResponseLike;
}

/**
 * Walk every configured glints surface through the hosted anonymous
 * browser: the pre-walk episode read, one paced origin navigation, the
 * pooled surface walk (the evaluate-primary arm + the explore-capture
 * fallback), the join (blocked > all-faulted), the merge + the
 * newest-first enrichment under the shared gate, the stamp, and the
 * episode sequence (send-then-flush). Returns the stamped posts and the
 * leg line on the ok path; throws the tagged GlintsBlocked /
 * GlintsAllFaulted AFTER the episode sequence on the dark-leg paths (the
 * caller degrades, FR-8). An empty surface list never launches a browser.
 */
export async function fetchGlintsPosts(
  surfaces: readonly GlintsSurface[],
  deps: FetchGlintsDeps = {},
): Promise<GlintsFetchResult> {
  // An empty surface list must never launch a browser (the linkedin-fetch
  // invariant) and never touches the leg file ("absent" is not a file
  // state — zero configured surfaces means no leg at all, D11).
  if (surfaces.length === 0) return { posts: [], leg: undefined };
  const sessionStatePath = deps.sessionStatePath;
  const allTarget = deps.allTarget;
  const recentCutoffMs = deps.recentCutoffMs;
  // The hardened variant serves only the authenticated walk (D5); the
  // anonymous path keeps the current factory instance byte-identical.
  const contextFactory =
    deps.contextFactory ??
    (sessionStatePath !== undefined ? hardenedChromiumContextFactory : chromiumContextFactory);
  const env = deps.env ?? process.env;
  const transport = deps.transport;
  const legPath = deps.legPath ?? GLINTS_LEG_PATH;
  const captureSink = deps.captureSink ?? makeGlintsCaptureSink();
  const enrichmentCap = deps.enrichmentCap;
  const now = deps.now ?? Date.now;
  const sleepFn = deps.sleepFn ?? sleep;
  const rng = deps.rng ?? Math.random;

  // D5: the PRE-WALK read — the snapshot the alarm gate consults. The
  // flush (which opens the bit) runs only after the walk, so an open bit
  // read here means a previous tick already alarmed.
  const base = await loadGlintsLeg(legPath);
  const gate = makeGlintsPacingGate(now, sleepFn, rng);
  // The shared per-walk capture ordinal (D7/D8): one counter across the
  // walk's arms and the enricher's detail bodies — filenames stay unique
  // and arrival-ordered within the session stamp.
  const captureOrdinal = { value: 0 };

  let status: GlintsLegStatus = "ok";
  let legDetail: string | undefined;
  let tagged: GlintsBlocked | GlintsAllFaulted | undefined;
  let posts: Post[] = [];
  let allWalk: GlintsAllPaginationSummary | undefined;
  let allSurfaceIds: ReadonlySet<string> | undefined;

  const context = await contextFactory(sessionStatePath);
  try {
    const originPage = await context.newPage();
    try {
      // D2's one navigation per walk, paced (the origin page stays open
      // through the walk — every surface's primary arm POSTs from it).
      await gate.wait();
      const originStatus = await navigateOrigin(originPage);
      if (originStatus === 403) {
        throw glintsBlocked(
          `the origin navigation answered HTTP 403 — ${GLINTS_ORIGIN_URL} served the challenge`,
        );
      }
      if (originStatus !== 200) {
        throw new Error(`glints: origin navigation answered HTTP ${originStatus}`);
      }
      console.log(`fetch: glints origin OK — ${GLINTS_ORIGIN_URL}`);

      // The surface walk (the linkedin-fetch join shape): side arrays by
      // claim index — runPool returns void (src/pool.ts), the worker
      // stays total for surface faults, and the blocked challenge drains
      // the pool (a challenge is IP-level, not surface-level).
      const perSurface: Array<GlintsCandidate[] | undefined> = Array.from({
        length: surfaces.length,
      });
      let faultedCount = 0;
      let blockedReason: string | undefined;
      await runPool(surfaces, GLINTS_FETCH_CONCURRENCY, async (surface, index) => {
        if (blockedReason !== undefined) return; // the drain: stop claiming
        const label = `glints/${surface.value}`;
        try {
          const walked = await walkGlintsSurface(context, originPage, surface, {
            gate,
            captureSink,
            captureOrdinal,
            nowFn: now,
            label,
            ...(sessionStatePath !== undefined &&
            allTarget !== undefined &&
            recentCutoffMs !== undefined
              ? { allTarget, recentCutoffMs }
              : {}),
          });
          perSurface[index] = walked.candidates;
          allWalk ??= walked.pagination;
        } catch (error) {
          if (isGlintsBlocked(error)) {
            blockedReason ??= error.reason;
            console.warn(`fetch: ${label} BLOCKED — ${error.reason}`);
            return;
          }
          faultedCount += 1;
          const message = error instanceof Error ? error.message : String(error);
          console.warn(`fetch: ${label} FAILED — ${message}`);
        }
      });

      // The join (D11): blocked outranks all-faulted (the challenge is
      // the standing diagnosis); a PARTIAL fault publishes the survivors
      // (the LinkedIn D13 precedent).
      if (blockedReason !== undefined) throw glintsBlocked(blockedReason);
      if (faultedCount === surfaces.length) throw glintsAllFaulted(faultedCount);

      // The merge (config order, first-wins) + the enrichment (D4: the
      // global createdAt sort, the count cap, the under-return) + the
      // stamp (the id→first-surface map — the enricher's own first-wins
      // dedupe picks the same winner, so the stamp never fights it).
      const firstSurfaceById = new Map<string, GlintsSurface>();
      const merged: GlintsCandidate[] = [];
      const allIds = new Set<string>();
      const keywordIds = new Set<string>();
      for (const [index, surface] of surfaces.entries()) {
        const candidates = perSurface[index];
        if (candidates === undefined) continue;
        for (const candidate of candidates) {
          if (!firstSurfaceById.has(candidate.id)) firstSurfaceById.set(candidate.id, surface);
          if (surface.value === "all") {
            allIds.add(candidate.id);
          } else {
            keywordIds.add(candidate.id);
          }
          merged.push(candidate);
        }
      }
      // Slice 4 (D2/D7): the card cohort and the sidecar share one gate —
      // a walked authenticated 'all' (allWalk present, set only by the
      // paginated walk). A faulted 'all' surface leaves both absent:
      // its membership is unknown, never zero (Slice 5 reports unknown).
      const cardOnlyIds =
        allWalk === undefined
          ? undefined
          : new Set([...allIds].filter((id) => !keywordIds.has(id)));
      if (allWalk !== undefined) allSurfaceIds = allIds;
      const enriched = await enrichGlintsCandidates(context, merged, {
        gate,
        captureSink,
        captureOrdinal,
        ...(enrichmentCap !== undefined ? { enrichmentCap } : {}),
        ...(cardOnlyIds !== undefined ? { cardOnlyIds } : {}),
        nowFn: now,
      });
      posts = enriched.posts.map((post) => ({
        ...post,
        // Every enriched id rode `merged` (the enricher selects from it),
        // so the stamp always lands — the assertion is the type system's.
        surfaces: [firstSurfaceById.get(post.id) as GlintsSurface],
      }));
      const walkedCount = perSurface.filter(
        (entry): entry is GlintsCandidate[] => entry !== undefined,
      ).length;
      const cardOnlyCount =
        cardOnlyIds === undefined ? 0 : posts.filter((post) => cardOnlyIds.has(post.id)).length;
      legDetail =
        cardOnlyCount > 0
          ? `${walkedCount} surface(s) walked, ${posts.length - cardOnlyCount} enriched, ${cardOnlyCount} card-only of ${enriched.candidateCount} candidates`
          : `${walkedCount} surface(s) walked, ${posts.length} enriched of ${enriched.candidateCount} candidates`;
    } finally {
      await originPage.close();
    }
  } catch (error) {
    if (isGlintsBlocked(error)) {
      status = "blocked";
      legDetail = error.reason;
      tagged = error;
    } else if (isGlintsAllFaulted(error)) {
      status = "faulted";
      legDetail = error.message;
      tagged = error;
    } else {
      // An unanticipated fault (a browser-launch failure, an origin
      // navigation timeout, a bug) stays fail-visible: the hosted arm's
      // belt catch (Slice 9, the D12 mirror) owns the degrade policy —
      // the tagged vocabulary is the only designated cross-module signal.
      throw error;
    }
  } finally {
    await context.close();
  }

  // The episode sequence (D5): send-then-flush, composed here (the
  // judge-health discipline — glints-leg.ts never imports email).
  if (status === "blocked") {
    if (glintsEpisodeAlarmDue(base)) {
      try {
        await sendGlintsBlockedAlarm(
          legDetail ?? "the anonymous walk was challenged",
          resolveEmailConfig(env),
          transport,
        );
      } catch (error) {
        // Best-effort (the exhaustion-alarm shape): the flush still opens
        // the bit — a failed send loses this episode's alarm, the
        // judge-health accepted cost.
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`email: glints blocked alarm not sent — ${message}`);
      }
    } else {
      console.warn(
        "fetch: glints blocked episode already open — alarm suppressed (one per episode)",
      );
    }
  }
  // The file stays ABSENT until the first blocked tick (the watch.yml
  // Commit state guard): blocked always flushes (opens the bit), an ok
  // tick flushes ONLY to close an open episode (the recovery), and a
  // faulted tick never touches it (a different failure is not a
  // recovery — the change-gated flush is a no-op for a preserved bit).
  if (status === "blocked" || (status === "ok" && base?.blockedEpisodeOpen === true)) {
    const flushed = await flushGlintsLeg(nextGlintsLegFile(base, status), legPath);
    if (status === "ok" && flushed) {
      console.log("fetch: glints leg recovered — the blocked episode closed");
    }
  }
  if (tagged !== undefined) throw tagged;
  return {
    posts,
    leg: { status, ...(legDetail !== undefined ? { detail: legDetail } : {}) },
    ...(allWalk !== undefined ? { allWalk } : {}),
    ...(allSurfaceIds !== undefined ? { allSurfaceIds } : {}),
  };
}
