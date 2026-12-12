/**
 * The Glints detail-page enrichment walk (design 2026-12-05, Slice 4): the
 * candidates the surface walk collected — merged across surfaces by the
 * orchestration — dedupe first-wins by id, sort newest-first by the
 * payload's createdAt, and the first ENRICHMENT_CAP of them navigate
 * their detail pages under the shared pacing gate so each page's JSON-LD
 * JobPosting facts merge into the judged text (D4). Capped-out candidates
 * are dropped ENTIRELY — never judged, never marked seen — so they retry
 * on the next tick (the under-return contract; no repo precedent exists
 * for a fetcher deliberately under-returning, so the suite pins it).
 *
 * The pacing gate does NOT live here (D7): the orchestration mints one
 * shared gate per walk and passes it to both the surface walk and this
 * enricher — the rate is pacing-bound, not width-bound, so the enricher
 * walks sequentially (no runPool: width would not raise the navigation
 * rate, only the in-flight page peak).
 *
 * Fault vocabulary (D4's degrade-never-drop): a detail navigation that
 * THROWS (timeout, net error) or answers non-200 (a challenged document)
 * counts as FAULTED — the warn line names it — but the post still mints
 * on the card facts the search payload already carried. A 200 page whose
 * JSON-LD block is absent (1 of 3 sampled pages) is NOT faulted: the
 * text degrades to the card facts, never the post's recency membership —
 * the timestamp stays the payload's createdAt, enrichment never overrides
 * it. The challenged body is CAPTURED (kind "detail") so the replay can
 * diagnose it.
 *
 * The stamp: the enricher mints posts WITHOUT the surfaces stamp — the
 * orchestration stamps at slot write (the stamp-at-slot-write precedent)
 * from the id→surface map it built at merge time, and this enricher's
 * first-wins dedupe keeps the same winner (the earliest surface in
 * config order), so the stamp never fights the selection.
 *
 * Testability: importing this module never loads Playwright — ContextLike
 * rides the fetch-threads.ts seam, and the offline suite injects
 * structural doubles (one scripted page per detail navigation).
 */
import type { ContextLike, PageLike, ResponseLike } from "./fetch-threads.js";
import {
  CAPTURE_SCHEMA_VERSION,
  captureOnce,
  type GlintsCaptureSink,
  type GlintsCaptureWarnState,
} from "./glints-capture.js";
import {
  buildDetailUrl,
  buildGlintsText,
  type GlintsCandidate,
  mintGlintsPost,
  parseJobPosting,
} from "./glints-parser.js";
import type { Post } from "./types.js";

/**
 * Detail-page navigations per tick across ALL glints surfaces (D4: a count
 * cap shared per walk — deterministic, offline-testable, the
 * MAX_POSTS_PER_SURFACE precedent, src/fetch-threads.ts:33), applied after
 * the global createdAt sort, newest first. PRE-SPIKE PLANNING VALUE (the
 * design's Performance arithmetic: 6 surfaces + 16 enrichments ≈ 220s of
 * the ~320-360s Actions fetch budget at the repo's measured 5-15s pacing
 * band), marked for the post-launch retune commit (lesson 8: every
 * precedent needed measured revision after first live runs).
 */
export const ENRICHMENT_CAP = 16;

/** Detail-page navigation timeout — the repo's NAV_TIMEOUT_MS precedent (src/fetch-threads.ts). */
const ENRICH_NAV_TIMEOUT_MS = 30_000;

/**
 * The pacing gate the orchestration mints once per walk and passes to the
 * surface walk and this enricher (D7). Structural on purpose: the
 * LinkedIn gate (src/linkedin-fetch.ts) stays module-private, and a
 * hosted-leg module must not reach into the PC leg's orchestration for a
 * type.
 */
export interface GlintsPacingGate {
  readonly wait: () => Promise<void>;
}

/** The enricher's result — the heartbeat leg line's counts ride it. */
export interface GlintsEnrichmentResult {
  /** The minted posts, newest-first: detail-enriched posts (at most the
   *  cap) plus every card-only post (Slice 4), merged in one
   *  newest-first order. Detail capped-out candidates are ABSENT (the
   *  under-return contract); card-only candidates are never capped out.
   *  Unstamped — the orchestration stamps at slot write. */
  posts: Post[];
  /** Unique candidates after the cross-surface dedupe — the leg line's
   *  "of N candidates". */
  candidateCount: number;
  /** Detail navigations that threw or answered non-200 — the health signal
   *  for the log. The post still mints on the card facts. */
  faultedCount: number;
}

/**
 * The enricher's options (the FetchTickDeps idiom, src/linkedin-fetch.ts).
 * `gate` and `captureOrdinal` are REQUIRED: the orchestration always mints
 * both, and a walk-minted ordinal default would break the cross-arm
 * filename uniqueness the capture sink's D8 rule depends on.
 */
export interface EnrichGlintsDeps {
  /** The shared pacing gate — awaited before EVERY detail navigation. Required. */
  gate: GlintsPacingGate;
  /** Capture sink. Default: undefined — capture DISABLED (npm test never
   *  writes captures/; the orchestration passes the production sink). */
  captureSink?: GlintsCaptureSink | undefined;
  /** Shared per-walk capture ordinal minted by the orchestration (D7). Required. */
  captureOrdinal: { value: number };
  /** The detail-page cap (D4). Default: ENRICHMENT_CAP — injectable for the
   *  probe and this suite; NOT a watcher.config.json key (the design's
   *  no-config-knob rule). */
  enrichmentCap?: number;
  /** Clock for the capture stamps. Default: Date.now. */
  nowFn?: () => number;
  /** Log + capture label for the detail bodies. Default: "glints/detail" —
   *  the candidates merge across surfaces, so no single surface's value
   *  names them (the parser's GlintsCandidate carries no surface field). */
  label?: string;
  /**
   * Ids that mint card-only (Slice 4, D2): members of the authenticated
   * 'all' cohort that match no keyword surface. Card candidates skip
   * the detail navigation, the pacing gate, and the detail cap entirely;
   * every other candidate takes the detail path unchanged. Default:
   * undefined — no card cohort (the anonymous path, D8 rollback).
   */
  cardOnlyIds?: ReadonlySet<string> | undefined;
}

/** One detail navigation's outcome: the document that answered, or the fault. */
interface DetailNavigation {
  /** HTTP status of the document response; 0 when the navigation threw. */
  status: number;
  /** The verbatim response body — the capture contract's body; undefined when
   *  the navigation threw or the context answered no response. */
  html: string | undefined;
  /** The navigation fault message; undefined when the navigation landed. */
  fault: string | undefined;
}

/**
 * The pure selection (D4): dedupe first-wins by id (the same job can match
 * two keywords — the cap must not count it twice), sort newest-first by
 * the payload's createdAt (canonical ms-precision ISO, so the lexical
 * compare IS the time compare), and keep the first `cap`. Exported for
 * this suite's boundary pins; the enricher runs it over the merged list
 * the orchestration hands it.
 */
export function selectEnrichmentCandidates(
  candidates: readonly GlintsCandidate[],
  cap: number,
): GlintsCandidate[] {
  const unique = new Map<string, GlintsCandidate>();
  for (const candidate of candidates) {
    if (!unique.has(candidate.id)) unique.set(candidate.id, candidate);
  }
  return [...unique.values()]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .slice(0, Math.max(cap, 0));
}

/**
 * Enrich the merged candidate list into judgeable Posts: dedupe, sort
 * newest-first, cap, then walk the selected detail pages one paced
 * navigation at a time. Every selected candidate mints a Post — enriched
 * when the page carried a JobPosting block, degraded to the card facts
 * when it did not or the navigation faulted (D4's degrade-never-drop).
 * Capped-out candidates mint nothing (the under-return contract).
 */
export async function enrichGlintsCandidates(
  context: ContextLike,
  candidates: readonly GlintsCandidate[],
  deps: EnrichGlintsDeps,
): Promise<GlintsEnrichmentResult> {
  const label = deps.label ?? "glints/detail";
  const cap = deps.enrichmentCap ?? ENRICHMENT_CAP;
  const captureSink = deps.captureSink;
  const captureOrdinal = deps.captureOrdinal;
  const nowFn = deps.nowFn ?? Date.now;
  // Zero candidates open no page (the empty-surface-guard invariant: a
  // zero-candidate walk opens no page and closes nothing).
  if (candidates.length === 0) {
    return { posts: [], candidateCount: 0, faultedCount: 0 };
  }
  const cardOnlyIds = deps.cardOnlyIds;
  const detailPool =
    cardOnlyIds === undefined || cardOnlyIds.size === 0
      ? candidates
      : candidates.filter((candidate) => !cardOnlyIds.has(candidate.id));
  const selected = selectEnrichmentCandidates(detailPool, cap);
  const candidateCount = new Set(candidates.map((candidate) => candidate.id)).size;
  const posts: Post[] = [];
  const captureWarn: GlintsCaptureWarnState = { warned: false };
  let faultedCount = 0;
  let withFactsCount = 0;

  for (const candidate of selected) {
    await deps.gate.wait();
    const page = await context.newPage();
    try {
      const url = buildDetailUrl(candidate.id);
      const nav = await navigateDetail(page, url);
      const faulted = nav.fault !== undefined || nav.status !== 200;
      if (faulted) {
        faultedCount += 1;
        console.warn(
          `fetch: ${label} ${candidate.id.slice(0, 8)} FAULTED — ${nav.fault ?? `HTTP ${nav.status}`}`,
        );
      }
      // Capture the body that answered — a challenged document is exactly
      // the diagnostic the replay needs, and kind "detail" carries it
      // verbatim (the capture-first precondition, lesson 6).
      if (captureSink !== undefined && nav.html !== undefined) {
        captureOrdinal.value += 1;
        captureOnce(
          captureSink,
          {
            schemaVersion: CAPTURE_SCHEMA_VERSION,
            capturedAt: new Date(nowFn()).toISOString(),
            label,
            ordinal: captureOrdinal.value,
            kind: "detail",
            url,
            status: nav.status,
            body: nav.html,
          },
          captureWarn,
        );
      }
      const facts = nav.html === undefined ? null : parseJobPosting(nav.html);
      if (facts !== null) withFactsCount += 1;
      if (!faulted) {
        console.log(
          `fetch: ${label} ${candidate.id.slice(0, 8)} ${facts !== null ? "enriched" : "degraded (no JobPosting block)"} — ${nav.html?.length ?? 0}B`,
        );
      }
      posts.push(mintGlintsPost(candidate, buildGlintsText(candidate, facts)));
    } finally {
      await page.close();
    }
  }
  const detailCount = posts.length;
  const cardPool =
    cardOnlyIds === undefined || cardOnlyIds.size === 0
      ? []
      : candidates.filter((candidate) => cardOnlyIds.has(candidate.id));
  // Cap at the pool size keeps every unique card candidate (select
  // dedupes first-wins by id, then sorts newest-first).
  const cardCandidates = selectEnrichmentCandidates(cardPool, cardPool.length);
  for (const candidate of cardCandidates) {
    posts.push(mintGlintsPost(candidate, buildGlintsText(candidate, null)));
  }
  if (cardCandidates.length > 0) {
    // One newest-first order across both cohorts. Post.timestamp is the
    // candidate createdAt (mintGlintsPost, src/glints-parser.ts),
    // so the lexical compare is the time compare (the
    // selectEnrichmentCandidates idiom); the sort is stable, so equal
    // timestamps keep detail-before-card input order.
    posts.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
  }
  console.log(
    cardCandidates.length > 0
      ? `fetch: ${label} OK — ${detailCount}/${candidateCount} candidate(s) enriched, ${cardCandidates.length} card-only, ${withFactsCount} with detail facts, ${faultedCount} faulted`
      : `fetch: ${label} OK — ${posts.length}/${candidateCount} candidate(s) enriched, ${withFactsCount} with detail facts, ${faultedCount} faulted`,
  );
  return { posts, candidateCount, faultedCount };
}

/**
 * One paced detail navigation: goto the slugless detail URL and read the
 * document response's verbatim body. A context double whose goto returns
 * no response falls back to the DOM serialization (the offline suite's
 * shape); a thrown navigation (timeout, net error) reports the fault and
 * no body — the caller degrades to the card facts.
 */
async function navigateDetail(page: PageLike, url: string): Promise<DetailNavigation> {
  try {
    const landed = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: ENRICH_NAV_TIMEOUT_MS,
    });
    const response = asResponseLike(landed);
    if (response === null) {
      return { status: 200, html: await page.content(), fault: undefined };
    }
    return { status: response.status(), html: await response.text(), fault: undefined };
  } catch (error) {
    return {
      status: 0,
      html: undefined,
      fault: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Narrow PageLike.goto's `unknown` return (the fetch-threads adapter passes
 * Playwright's Response through; a structural double may return anything)
 * — the verbatim body is the capture contract, so the response is always
 * preferred over the DOM serialization.
 */
function asResponseLike(value: unknown): ResponseLike | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.url !== "function") return null;
  if (typeof record.status !== "function") return null;
  if (typeof record.text !== "function") return null;
  return value as ResponseLike;
}
