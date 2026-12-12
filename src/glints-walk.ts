import type { GlintsSurface } from "./config-file.js";
import type { ContextLike, PageLike } from "./fetch-threads.js";
import {
  CAPTURE_SCHEMA_VERSION,
  captureOnce,
  type GlintsCaptureSink,
  type GlintsCaptureWarnState,
} from "./glints-capture.js";
import type { GlintsPacingGate } from "./glints-enrich.js";
import {
  AUTHENTICATED_SEARCH_PAGE_SIZE,
  buildSearchJobsVariables,
  GLINTS_GRAPHQL_URL,
  type GlintsCandidate,
  parseSearchJobs,
  SEARCH_JOBS_OPERATION,
  SEARCH_JOBS_QUERY,
} from "./glints-parser.js";

/**
 * The Glints surface walk (design 2026-12-05, Slice 6): one surface's
 * acquisition through the D2 hybrid — the evaluate-primary arm issues the
 * searchJobsV3 POST from inside the SHARED origin page (a same-origin XHR
 * from a real glints.com page: cookies, origin, referer, and the TLS
 * fingerprint ride the call by construction — the career-ops reference
 * had to fake the latter three with explicit headers), and the
 * explore-capture fallback arm (only when the primary was challenged)
 * opens a fresh page, attaches a response listener BEFORE the navigation,
 * and captures the page's OWN searchJobsV3 XHR within a liveness window —
 * the app's request machinery, whatever headers or tokens it adds, and
 * the browser's chance to solve a managed challenge in context. The
 * fallback is the one deliberate robots departure (D2/D3), leg-visible
 * in the capture kind "fallback".
 *
 * PROVENANCE: the explore URL's keyword param is confirmed first-hand
 * 2026-12-06 (a fetch of glints.com/id/opportunities/jobs/explore?keyword=react
 * renders the react board to an anonymous reader — recorded in the Design
 * History; the 2026-12-05 research named the explore surface and the
 * LATEST sort but not the param form). The LATEST sort param rides the
 * research's "keyword+LATEST" surface; the served order is not
 * load-bearing — the enricher sorts client-side by the payload's
 * createdAt (D4, src/glints-enrich.ts's selectEnrichmentCandidates) — so
 * the param is belt-and-braces, marked for the spike's confirmation
 * (lesson 8).
 *
 * The origin page is NEVER navigated or closed here — the orchestration
 * (src/fetch-glints.ts, Slice 7) owns D2's one navigation per walk and
 * passes the page in; only the fallback page is opened (and closed on
 * every path) by the walk.
 *
 * Fault vocabulary (D11):
 * - a 403 on the GraphQL endpoint — the primary arm's POST or the
 *   fallback arm's captured XHR — is the Cloudflare challenge signal:
 *   the fallback engages, and when it cannot recover the tagged
 *   GlintsBlocked throws. The orchestration drains the pool and degrades
 *   the leg (one alarm per episode, D5). A challenge is IP-level, not
 *   surface-level, so the drain is the correct shape — but a RECOVERED
 *   fallback clears it globally (the clearance cookie lands on the
 *   browser session), so the walk returns the recovered candidates and
 *   the next surface's primary POST rides the clearance.
 * - a 200 body whose data.searchJobsV3.jobsInPage is missing entirely is
 *   the schema-break signature — a plain per-surface fault (the defb8af
 *   lesson cuts the other way: an EMPTY jobsInPage array is success).
 * - every other failure (a non-200 that is not the 403 challenge, an
 *   evaluate or navigation throw, a shapeless evaluate result) is a
 *   plain per-surface fault — the orchestration counts them and throws
 *   the tagged GlintsAllFaulted at the join when EVERY surface faults
 *   (the LinkedIn all-faulted precedent, D11).
 *
 * The pacing gate (D7): the walk awaits it before the primary POST and
 * again before the fallback navigation — the fallback is an extra
 * network action and the rate is pacing-bound, not width-bound. The
 * gate is the same shared per-walk closure the orchestration passes to
 * the enricher (src/glints-enrich.ts).
 *
 * The tagged errors live HERE, not in the orchestration, because both
 * halves need them: the walk throws glintsBlocked; the orchestration
 * catches it, joins, and throws glintsAllFaulted. D11 names
 * src/fetch-glints.ts as their home, but the walk must throw
 * glintsBlocked while the orchestration imports the walk — defining
 * them there forces a cycle — so they live in this lower layer and the
 * orchestration re-exports both for the probe (Slice 10): the recorded
 * placement amendment to D11 (the linkedin-context.ts layering — the
 * errors live in a module both halves import, so the cycle is
 * structurally impossible).
 *
 * Testability: importing this module never loads Playwright — ContextLike
 * rides the fetch-threads.ts seam, and the offline suite injects
 * structural doubles (one scripted origin page per surface; fallback
 * pages whose goto fires the scripted XHRs into the listener the walk
 * attached BEFORE the navigation).
 */

/**
 * The allowed main board — the origin page's single navigation target
 * (D2: ONE navigation per walk, shared by every surface's primary arm).
 */
export const GLINTS_ORIGIN_URL = "https://glints.com/id/lowongan-kerja";

/**
 * The fallback arm's explore URL prefix — the robots-disallowed surface
 * (robots.txt disallows the explore URL's query form, the `explore?*`
 * pattern; the recorded departure, D2/D3).
 */
const EXPLORE_URL_PREFIX = "https://glints.com/id/opportunities/jobs/explore";

/**
 * The explore URL's LATEST sort — the research's "keyword+LATEST" surface.
 * The served order is not load-bearing (the enricher sorts client-side by
 * the payload's createdAt, D4, src/glints-enrich.ts), so the param is
 * belt-and-braces until the spike confirms its exact form (lesson 8).
 */
const EXPLORE_SORT_PARAM = "sortBy=LATEST";

/**
 * The in-page fetch abort timeout — a hung fetch must not hang the walk
 * (the NAV_TIMEOUT_MS precedent, src/fetch-threads.ts). The PageLike.evaluate
 * seam carries no timeout of its own, so the bound lives inside the script.
 */
const EVALUATE_FETCH_TIMEOUT_MS = 30_000;

/** The fallback navigation timeout (the NAV_TIMEOUT_MS precedent). */
const FALLBACK_NAV_TIMEOUT_MS = 30_000;

/**
 * The fallback arm's liveness window — the app's own searchJobsV3 XHR must
 * land within it (the LINKEDIN_FIRST_RESPONSE_TIMEOUT_MS precedent,
 * src/linkedin-walk-static.ts). PRE-SPIKE PLANNING VALUE (lesson 8: every
 * precedent needed measured revision after first live runs).
 */
export const FALLBACK_LIVENESS_MS = 30_000;

/**
 * Hard ceiling for the authenticated 'all' page loop (developer-chosen
 * 2026-12-11): the local probe reached the target at page 12 with 103
 * recent distinct jobs in 112.8 s, with pages 2 and 11 adding zero
 * recent — the ceiling sits above the measured bound with headroom for
 * erratic density. The dry and hasMore exits fire first on density
 * collapse or supply exhaustion; this bounds the slow-burn case.
 * PRE-LAUNCH PLANNING VALUE (lesson 8).
 */
export const AUTHENTICATED_ALL_MAX_PAGES = 16;

/**
 * Dry-page counting follows the Threads loop idiom adapted to the
 * recent-distinct count (D6): a page gaining fewer than
 * ALL_MIN_RECENT_GAIN recent-distinct jobs is dry; ALL_MAX_DRY_PAGES
 * consecutive dry pages stop the loop (src/fetch-threads.ts).
 */
const ALL_MIN_RECENT_GAIN = 2;
const ALL_MAX_DRY_PAGES = 3;

/** The liveness poll tick (the LINKEDIN_FIRST_RESPONSE_POLL_MS precedent). */
const FALLBACK_POLL_MS = 500;

// --- GlintsBlocked: the tagged-error idiom (linkedin-context.ts:21-95) ---

const GLINTS_BLOCKED = "GlintsBlocked";

/**
 * Thrown when the anonymous walk is challenged and the fallback arm could
 * not recover (D11's blocked state — the persistent death): the primary
 * POST answered 403 (the Cloudflare firewall signal) and the page's own
 * XHR never landed, answered non-200, or the fallback navigation itself
 * faulted. The orchestration drains the pool, opens the committed episode
 * bit, and sends one alarm (D5).
 */
export interface GlintsBlocked extends Error {
  name: string;
  reason: string;
}

export function glintsBlocked(reason: string): GlintsBlocked {
  const error = new Error(`glints-walk: blocked — ${reason}`) as GlintsBlocked;
  error.name = GLINTS_BLOCKED;
  error.reason = reason;
  return error;
}

export function isGlintsBlocked(error: unknown): error is GlintsBlocked {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === GLINTS_BLOCKED
  );
}

// --- GlintsAllFaulted: the tagged-error idiom (linkedin-context.ts:21-95) ---

const ALL_SURFACES_FAULTED = "GlintsAllFaulted";

/**
 * Thrown by the ORCHESTRATION at the join (not by this walk) when EVERY
 * configured surface faulted without a challenge — the schema-break
 * signature (D11). Defined here and re-exported by src/fetch-glints.ts so
 * the probe (Slice 10) reaches it through one import (the
 * linkedin-context.ts layering: the lower layer defines, the
 * orchestration throws and re-exports).
 */
export interface GlintsAllFaulted extends Error {
  name: string;
  faulted: number;
}

export function glintsAllFaulted(faulted: number): GlintsAllFaulted {
  const error = new Error(
    `glints-walk: all ${faulted} surface(s) faulted — nothing fetched`,
  ) as GlintsAllFaulted;
  error.name = ALL_SURFACES_FAULTED;
  error.faulted = faulted;
  return error;
}

export function isGlintsAllFaulted(error: unknown): error is GlintsAllFaulted {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === ALL_SURFACES_FAULTED
  );
}

/**
 * The fallback arm's URL for one surface (D2's explore-capture target).
 * The keyword surface carries the confirmed keyword param plus the
 * LATEST sort; the reserved "all" value (D6 — the empty-SearchTerm
 * main-board query) drops the keyword and rides the sort alone. Both
 * shapes carry a query, so both are the robots departure; the capture
 * kind "fallback" keeps the departure leg-visible either way.
 */
export function buildExploreUrl(surface: GlintsSurface): string {
  if (surface.value === "all") return `${EXPLORE_URL_PREFIX}?${EXPLORE_SORT_PARAM}`;
  return `${EXPLORE_URL_PREFIX}?keyword=${encodeURIComponent(surface.value)}&${EXPLORE_SORT_PARAM}`;
}

/**
 * The POST body for one surface's searchJobsV3 call: the operationName
 * rides beside the query and the variables (the career-ops provenance —
 * the reference's `graphqlPage` sends exactly this triple).
 */
export function buildSearchRequestBody(
  surface: GlintsSurface,
  page?: number,
  pageSize?: number,
): string {
  return JSON.stringify({
    operationName: SEARCH_JOBS_OPERATION,
    query: SEARCH_JOBS_QUERY,
    variables: buildSearchJobsVariables(surface, page, pageSize),
  });
}

/**
 * The in-page evaluate script for the primary arm (D2): a same-origin
 * fetch the page itself issues. The URL and the body serialize into the
 * string because the PageLike.evaluate seam takes no arguments
 * (src/fetch-threads.ts) — JSON.stringify embeds both as safe literals.
 * `credentials: "include"` is explicit about riding the session's
 * cookies, and AbortSignal.timeout bounds a hung fetch in-page.
 */
export function buildSearchEvaluateScript(requestBody: string): string {
  return `(async () => {
  const response = await fetch(${JSON.stringify(GLINTS_GRAPHQL_URL)}, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: ${JSON.stringify(requestBody)},
    credentials: "include",
    signal: AbortSignal.timeout(${EVALUATE_FETCH_TIMEOUT_MS}),
  });
  return { status: response.status, body: await response.text() };
})()`;
}

/**
 * The walk's options (the WalkLinkedInDeps idiom, src/linkedin-walk.ts):
 * `context`, `originPage`, and `surface` stay the positional lead; the
 * rest ride the deps object with "Default: ..." JSDoc. `gate` and
 * `captureOrdinal` are REQUIRED deps fields — the orchestration always
 * mints both (D7: a walk-minted ordinal default would break the
 * cross-arm filename uniqueness the capture sink's D8 rule depends on).
 */
export interface WalkGlintsDeps {
  /** The shared pacing gate — awaited before the primary POST and the fallback navigation (D7). Required. */
  gate: GlintsPacingGate;
  /** Capture sink. Default: undefined — capture DISABLED (npm test never writes captures/; the orchestration passes the production sink). */
  captureSink?: GlintsCaptureSink | undefined;
  /** Shared per-walk capture ordinal minted by the orchestration (D7/D8). Required. */
  captureOrdinal: { value: number };
  /** Clock for the capture stamps. Default: Date.now. */
  nowFn?: () => number;
  /** Log + capture label. Default: `glints/${surface.value}`. */
  label?: string;
  /**
   * Authenticated 'all' recent-distinct proxy target. The orchestration
   * passes this only for the authenticated 'all' walk (session path
   * present). Default: undefined — the single-page walk.
   */
  allTarget?: number | undefined;
  /**
   * Epoch-ms recency cutoff for the proxy count (the caller computes
   * now - recencyHours * 3_600_000, mirroring filterRecent). Default:
   * undefined — the single-page walk.
   */
  recentCutoffMs?: number | undefined;
}

/** Why an authenticated 'all' page loop stopped. */
export type GlintsAllStopReason =
  | "target"
  | "dry"
  | "hasMore-exhausted"
  | "page-ceiling"
  | "fallback";

/**
 * Pagination supply evidence for one authenticated 'all' walk: the proxy
 * target, the distinct recent count at stop, the pages attempted, and
 * the stop cause. The Slice 3 probe prints it — the enrichment cap
 * would otherwise hide the supply.
 */
export interface GlintsAllPaginationSummary {
  target: number;
  recentDistinct: number;
  pages: number;
  stopReason: GlintsAllStopReason;
}

/** One surface walk's result; pagination rides only the authenticated 'all' walk. */
interface GlintsSurfaceWalkResult {
  candidates: GlintsCandidate[];
  pagination?: GlintsAllPaginationSummary | undefined;
}

/** One evaluate arm's raw outcome: the {status, body} the page returned, or the fault. */
type EvaluateOutcome =
  | { kind: "responded"; status: number; body: string }
  | { kind: "faulted"; reason: string };

/**
 * Walk one Glints surface in the shared browser context: one paced
 * same-origin searchJobsV3 POST from the shared origin page (the primary
 * arm), and — only on the 403 challenge — the explore-capture fallback
 * (the page's own XHR within the liveness window). Returns the surface's
 * candidates (an EMPTY list is success — defb8af); throws the tagged
 * GlintsBlocked when the challenge stands, and a plain Error for every
 * per-surface fault (the orchestration counts those and throws
 * GlintsAllFaulted at the join when every surface faults).
 */
export async function walkGlintsSurface(
  context: ContextLike,
  originPage: PageLike,
  surface: GlintsSurface,
  deps: WalkGlintsDeps,
): Promise<GlintsSurfaceWalkResult> {
  const label = deps.label ?? `glints/${surface.value}`;
  const captureWarn: GlintsCaptureWarnState = { warned: false };
  // The authenticated 'all' walk: paginate until the recent-distinct
  // proxy target, a dry-3 page run, hasMore exhaustion, or the page
  // ceiling. The orchestration passes the target pair only when a
  // session path resolved; keyword and anonymous surfaces never enter.
  if (
    surface.value === "all" &&
    deps.allTarget !== undefined &&
    deps.allTarget >= 1 &&
    deps.recentCutoffMs !== undefined
  ) {
    return walkPaginatedAll(
      context,
      originPage,
      surface,
      label,
      {
        ...deps,
        allTarget: deps.allTarget,
        recentCutoffMs: deps.recentCutoffMs,
      },
      captureWarn,
    );
  }
  await deps.gate.wait();
  const primary = await evaluateSearchJobs(originPage, surface);
  captureSearchBody(deps, captureWarn, label, primary);
  if (primary.kind === "faulted") {
    throw new Error(`glints-walk: ${label} evaluate fault — ${primary.reason}`);
  }
  if (primary.status === 403) {
    console.warn(
      `fetch: ${label} CHALLENGED — HTTP 403 from the GraphQL endpoint; engaging the explore-capture fallback (the robots departure)`,
    );
    return {
      candidates: await captureSearchFromExplore(context, surface, label, deps, captureWarn),
    };
  }
  if (primary.status !== 200) {
    throw new Error(`glints-walk: ${label} evaluate fault — HTTP ${primary.status}`);
  }
  const parsed = parseSearchJobs(primary.body);
  if (parsed.kind === "shapeFault") {
    throw shapeFaultError(label, parsed.excerpt);
  }
  console.log(`fetch: ${label} OK — ${parsed.candidates.length} candidate(s) via evaluate`);
  return { candidates: parsed.candidates };
}

/** Capture one responded primary body (kind "search", shared ordinal). */
function captureSearchBody(
  deps: WalkGlintsDeps,
  captureWarn: GlintsCaptureWarnState,
  label: string,
  outcome: EvaluateOutcome,
): void {
  const captureSink = deps.captureSink;
  if (outcome.kind !== "responded" || captureSink === undefined) return;
  const captureOrdinal = deps.captureOrdinal;
  captureOrdinal.value += 1;
  captureOnce(
    captureSink,
    {
      schemaVersion: CAPTURE_SCHEMA_VERSION,
      capturedAt: new Date((deps.nowFn ?? Date.now)()).toISOString(),
      label,
      ordinal: captureOrdinal.value,
      kind: "search",
      url: GLINTS_GRAPHQL_URL,
      status: outcome.status,
      body: outcome.body,
    },
    captureWarn,
  );
}

/** Recent at the proxy cutoff (the filterRecent boundary: >= cutoff). */
function isRecentCandidate(candidate: GlintsCandidate, cutoffMs: number): boolean {
  const postedAt = Date.parse(candidate.createdAt);
  return Number.isFinite(postedAt) && postedAt >= cutoffMs;
}

/**
 * The paginated authenticated 'all' walk: one paced POST per page at
 * pageSize 50, deduped first-wins by id, stopping at the recent-
 * distinct target, hasMore exhaustion, three consecutive dry pages
 * (recent gain < 2), or the page ceiling — in that check order. A 403
 * on any page engages the explore-capture fallback; its candidates
 * merge into the accumulated set and the stop reason reads "fallback".
 */
async function walkPaginatedAll(
  context: ContextLike,
  originPage: PageLike,
  surface: GlintsSurface,
  label: string,
  deps: WalkGlintsDeps & { allTarget: number; recentCutoffMs: number },
  captureWarn: GlintsCaptureWarnState,
): Promise<GlintsSurfaceWalkResult> {
  const target = deps.allTarget;
  const cutoffMs = deps.recentCutoffMs;
  const byId = new Map<string, GlintsCandidate>();
  let recentDistinct = 0;
  let dryPages = 0;
  let pages = 0;
  let stopReason: GlintsAllStopReason = "page-ceiling";
  while (pages < AUTHENTICATED_ALL_MAX_PAGES) {
    pages += 1;
    await deps.gate.wait();
    const primary = await evaluateSearchJobs(
      originPage,
      surface,
      pages,
      AUTHENTICATED_SEARCH_PAGE_SIZE,
    );
    captureSearchBody(deps, captureWarn, label, primary);
    if (primary.kind === "faulted") {
      throw new Error(`glints-walk: ${label} evaluate fault — ${primary.reason}`);
    }
    if (primary.status === 403) {
      console.warn(
        `fetch: ${label} CHALLENGED — HTTP 403 from the GraphQL endpoint; engaging the explore-capture fallback (the robots departure)`,
      );
      const recovered = await captureSearchFromExplore(context, surface, label, deps, captureWarn);
      for (const candidate of recovered) {
        if (byId.has(candidate.id)) continue;
        byId.set(candidate.id, candidate);
        if (isRecentCandidate(candidate, cutoffMs)) recentDistinct += 1;
      }
      return {
        candidates: [...byId.values()],
        pagination: { target, recentDistinct, pages, stopReason: "fallback" },
      };
    }
    if (primary.status !== 200) {
      throw new Error(`glints-walk: ${label} evaluate fault — HTTP ${primary.status}`);
    }
    const parsed = parseSearchJobs(primary.body);
    if (parsed.kind === "shapeFault") {
      throw shapeFaultError(label, parsed.excerpt);
    }
    let gainedRecent = 0;
    for (const candidate of parsed.candidates) {
      if (byId.has(candidate.id)) continue;
      byId.set(candidate.id, candidate);
      if (isRecentCandidate(candidate, cutoffMs)) gainedRecent += 1;
    }
    recentDistinct += gainedRecent;
    dryPages = gainedRecent < ALL_MIN_RECENT_GAIN ? dryPages + 1 : 0;
    console.log(
      `fetch: ${label} page ${pages}: +${gainedRecent} recent (${recentDistinct}/${target}, dry ${dryPages}/${ALL_MAX_DRY_PAGES})`,
    );
    if (recentDistinct >= target) {
      stopReason = "target";
      break;
    }
    if (!parsed.hasMore) {
      stopReason = "hasMore-exhausted";
      break;
    }
    if (dryPages >= ALL_MAX_DRY_PAGES) {
      stopReason = "dry";
      break;
    }
  }
  const candidates = [...byId.values()];
  console.log(
    `fetch: ${label} OK — ${candidates.length} candidate(s) via evaluate (${pages} page(s), stop ${stopReason})`,
  );
  return { candidates, pagination: { target, recentDistinct, pages, stopReason } };
}

/**
 * Issue the surface's searchJobsV3 POST from inside the origin page (D2's
 * primary arm). A thrown or shapeless result is a plain fault — never a
 * throw past this helper.
 */
async function evaluateSearchJobs(
  page: PageLike,
  surface: GlintsSurface,
  pageNumber?: number,
  pageSize?: number,
): Promise<EvaluateOutcome> {
  const script = buildSearchEvaluateScript(buildSearchRequestBody(surface, pageNumber, pageSize));
  try {
    const result = await page.evaluate(script);
    const responded = asEvaluateResult(result);
    if (responded === null) {
      return { kind: "faulted", reason: "the evaluate call returned no {status, body} pair" };
    }
    return { kind: "responded", status: responded.status, body: responded.body };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "faulted", reason: `the evaluate call threw — ${message}` };
  }
}

/**
 * Narrow the evaluate result (the asResponseLike precedent,
 * src/glints-enrich.ts): a structural double may return anything, so the
 * {status, body} pair is confirmed by shape, never assumed.
 */
function asEvaluateResult(value: unknown): { status: number; body: string } | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.status !== "number") return null;
  if (typeof record.body !== "string") return null;
  return { status: record.status, body: record.body };
}

/** One captured page-owned XHR: the status and the verbatim body. */
interface FallbackCapture {
  status: number;
  body: string;
}

/**
 * The fallback arm (D2): only when the primary POST was challenged. Open a
 * fresh page, attach the response listener BEFORE the explore navigation
 * (the fetch-threads XHR-capture idiom, src/fetch-threads.ts:406-409), and
 * capture the page's OWN searchJobsV3 XHR within the liveness window. The
 * explore page issues other graphql operations on the same endpoint — only
 * a body carrying searchJobsV3 is ours; any other 200 keeps the window
 * waiting. Every failure of this arm leaves the challenge standing: the
 * tagged GlintsBlocked throws (the primary's 403 is the standing
 * diagnosis — a fallback fault is neither a recovery nor a plain fault),
 * EXCEPT a 200 body that shape-faults, which is the schema break and stays
 * a plain fault. The fallback page closes on every path.
 */
async function captureSearchFromExplore(
  context: ContextLike,
  surface: GlintsSurface,
  label: string,
  deps: WalkGlintsDeps,
  captureWarn: GlintsCaptureWarnState,
): Promise<GlintsCandidate[]> {
  const captureSink = deps.captureSink;
  const captureOrdinal = deps.captureOrdinal;
  const nowFn = deps.nowFn ?? Date.now;
  const page = await context.newPage();
  let capture: FallbackCapture | undefined;
  // Attach before navigation: the app's own XHR can fire during the load.
  const attachGlintsFallbackListener = (): void => {
    page.on("response", (response) => {
      if (capture !== undefined) return;
      if (!isGlintsGraphqlUrl(response.url())) return;
      const status = response.status();
      if (status === 200) {
        void (async () => {
          const body = await response.text();
          if (!body.includes("searchJobsV3")) return;
          capture = { status, body };
        })();
        return;
      }
      // A non-200 on the page's own graphql request is the firewall signal.
      void (async () => {
        const body = await response.text();
        capture = { status, body };
      })();
    });
  };
  attachGlintsFallbackListener();
  try {
    const url = buildExploreUrl(surface);
    // The fallback navigation is an extra network action — paced too (D7).
    await deps.gate.wait();
    try {
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: FALLBACK_NAV_TIMEOUT_MS,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw glintsBlocked(`the fallback navigation faulted — ${message}`);
    }
    // The liveness window: the app's own XHR must land within it (the
    // LinkedIn first-response poll shape — an instant waitForTimeout in
    // the offline double, a real tick in production).
    const maxPolls = Math.ceil(FALLBACK_LIVENESS_MS / FALLBACK_POLL_MS);
    for (let poll = 0; poll < maxPolls && capture === undefined; poll += 1) {
      await page.waitForTimeout(FALLBACK_POLL_MS);
    }
    if (capture === undefined) {
      throw glintsBlocked(
        `no searchJobsV3 XHR within the ${FALLBACK_LIVENESS_MS}ms liveness window — the challenge stands`,
      );
    }
    if (captureSink !== undefined) {
      captureOrdinal.value += 1;
      captureOnce(
        captureSink,
        {
          schemaVersion: CAPTURE_SCHEMA_VERSION,
          capturedAt: new Date(nowFn()).toISOString(),
          label,
          ordinal: captureOrdinal.value,
          kind: "fallback",
          url: GLINTS_GRAPHQL_URL,
          status: capture.status,
          body: capture.body,
        },
        captureWarn,
      );
    }
    if (capture.status !== 200) {
      throw glintsBlocked(`HTTP ${capture.status} on the page's own searchJobsV3 XHR`);
    }
    const parsed = parseSearchJobs(capture.body);
    if (parsed.kind === "shapeFault") {
      throw shapeFaultError(label, parsed.excerpt);
    }
    console.log(
      `fetch: ${label} OK — ${parsed.candidates.length} candidate(s) via fallback (the robots departure)`,
    );
    return parsed.candidates;
  } finally {
    await page.close();
  }
}

/** The page's own XHRs to the GraphQL endpoint — the fallback's capture target. */
function isGlintsGraphqlUrl(url: string): boolean {
  return url === GLINTS_GRAPHQL_URL || url.startsWith(`${GLINTS_GRAPHQL_URL}?`);
}

/** The schema-break fault (the shapeFault → a plain per-surface fault, D11). */
function shapeFaultError(label: string, excerpt: string): Error {
  return new Error(
    `glints-walk: ${label} shape fault — data.searchJobsV3.jobsInPage missing — ${excerpt}`,
  );
}
