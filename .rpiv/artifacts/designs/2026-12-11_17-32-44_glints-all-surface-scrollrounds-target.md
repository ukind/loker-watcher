---
date: 2026-12-11T17:32:44+0700
author: Yogiswara Utama
commit: 253f6d51
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints all-surface scrollRounds target via authenticated pagination"
tags: [design, glints, scrollrounds, all-surface, pagination, authenticated]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-11_16-30-08_glints-all-surface-scrollrounds-target.md
last_updated: 2026-12-11T17:32:44+0700
last_updated_by: Yogiswara Utama
---

# Design: Glints all-surface scrollRounds target via authenticated pagination

## Summary

The Glints `all` surface paginates with an authenticated session until a recent-distinct proxy reaches the global `scrollRounds` target. Posts sourced only from `all` mint card-only judge text. The final target, actual, and shortfall are proven after `pendingTasks` and reported in the log and the heartbeat leg line.

## Requirements

- Apply the global `scrollRounds` value (100, `watcher.config.json:202`) as the result target for the Glints `all` surface only.
- Keep Glints keyword surfaces, Threads, and LinkedIn behavior unchanged.
- Count distinct recent posts that carry a pending effective keyword pair at the judge-input stage.
- Credit an overlapping job to `all` when it matches `all`. Judge and email each job once per existing pair/surface rules.
- Report target, actual, and shortfall. Blocked or faulted legs report unknown, never zero.
- Preserve 5-15 second pacing and the 8-minute watch job timeout (`.github/workflows/watch.yml:141-155`).
- Prove authenticated supply on an Actions runner before the production secret is mapped (probe gate).

## Current State Analysis

- `scrollRounds` reaches acquisition but stops before Glints: Threads receives it (`src/watcher-acquisition.ts:96-101`); the Glints call passes context, env, transport, and clock only (`src/watcher-acquisition.ts:137-143`).
- Search supply is fixed at `pageSize: 30, page: 1` (`src/glints-parser.ts:119-142`). The query requests `hasMore` (`src/glints-parser.ts:98`) and the parser discards it (`src/glints-parser.ts:177-179,231`).
- One POST per surface (`src/glints-walk.ts:284-334`). Enrichment dedupes first-wins, sorts newest-first, and slices one global cap of 16 (`src/glints-enrich.ts:64,139-150`). Capped-out candidates mint nothing.
- Merge stamps only the first surface in config order (`src/fetch-glints.ts:337-358`). A keyword+`all` job loses `all` membership before counting.
- Recency runs at `src/index.ts:333`. Pending pairs resolve at `src/index.ts:394-408` (`src/judge-tasks.ts:123-138`). That seam is the only truthful count point.
- Glints leg detail is built at acquisition time (`src/fetch-glints.ts:360-363`) and rendered verbatim by the heartbeat (`src/heartbeat.ts:139-163`). Judge-stage counts cannot ride the acquisition detail unchanged; the index seam appends them.
- No Glints env var exists (`src/config.ts:14-29`). `probe-glints.yml` is secret-free by design (`.github/workflows/probe-glints.yml:62-68`).
- The shared factory hardens with UA, viewport, locale, and the webdriver patch (`src/fetch-threads.ts:163-169`; constants `src/browser-constants.ts:18,25`). It has no timezone, launch args, or channel (`src/fetch-threads.ts:152,163-167`). It already accepts an optional storageState path (`src/fetch-threads.ts:138,164`).

### Key Discoveries

- Anonymous supply cannot reach 100: a local fan-out probe returned 50 distinct jobs and 12 recent (solutions follow-up 2026-12-11T16:57:53+07:00).
- Authenticated pagination reached the target locally: pageSize cap 50, pages 1-12, 600 distinct IDs, 103 recent distinct at page 12, 112.8 s (follow-up 2026-12-11T17:27:19+07:00). Recent density is erratic: pages 2 and 11 added 0 recent.
- The local 403 was a fingerprint gap in a raw probe context, not headless mode. Hardening cleared it (same follow-up).
- 100 detail navigations need at least 515 s of pacing gaps against a 480 s cap (research §6). Detail enrichment for the full target is arithmetically infeasible.
- Threads runs before Glints in the same 480 s job (`src/watcher-acquisition.ts:95-143`). Runner-side total time is unmeasured until the probe gate dispatch.
- No repo precedent exists for a result-target stop. Every historical stop rule is a ceiling or dry rule (`src/fetch-threads.ts:527-542`, `src/linkedin-walk.ts:338`).

## Scope

### Building

- Authenticated paginated walk for the Glints `all` surface with a recent-distinct proxy stop, dry-3 exit, hard page ceiling, and `hasMore=false` exit.
- `GLINTS_SESSION_STATE` env name and storageState resolution through the existing session seam. Absent secret degrades to the current anonymous path.
- Hardened shared-factory variant carrying the probe-proven extras.
- Card-only minting for posts sourced only from `all`; keyword detail path unchanged.
- Pre-stamp `all` membership carried in the fetch result; singleton surface stamp unchanged.
- Target/actual/shortfall at the `pendingTasks` seam: one log line, plus leg-detail append for the heartbeat. Warn only on shortfall.
- Runner probe gate: authenticated probe mode on Actions before `watch.yml` maps the production secret.

### Not Building

- No target for Glints keyword surfaces. No Threads or LinkedIn behavior change.
- No anonymous fan-out, sitemap transport, or managed scraper service.
- No digest rider, alarm email, or shortfall run failure.
- No pacing change, timeout change, config change, or new committed state file.
- No exact pending-predicate injection into fetch; state load stays after acquisition.

## Decisions

### D1 — Authenticated transport overrides the anonymous constraint

Ambiguity: discover required the existing anonymous transport with no secrets. Local evidence proves anonymous supply caps at 12 recent. Authenticated pagination reached 103 recent locally but needs a new secret and has no runner evidence. Explored: anonymous re-scope (abandons the 100 goal); stop-design (delays on ad-hoc probe work); authenticated with probe gate. Decision: authenticated pagination, `GLINTS_SESSION_STATE` secret, Actions probe gate (Slice 3) before production enable (Slice 5).

### D2 — Card-only text for all-sourced posts

Ambiguity: `buildGlintsText(candidate, null)` exists (`src/glints-parser.ts:507-531`) but probe cards lacked city and salary. Detail enrichment for ~100 jobs breaks the runtime envelope. Decision: posts sourced only from `all` mint card-only; a job also matching a keyword surface takes the keyword detail path. Probe slice samples card judge inputs.

### D3 — Recent-distinct proxy stop with dry-3 and a page ceiling

Ambiguity: the fetch loop runs before recency and pending-pair filtering, so exact pending counts are unavailable inside fetch without moving state load. Decision: stop on distinct recent IDs reaching the target, dry-3 on recent-count gain, a hard page-ceiling constant, or `hasMore=false`. Final actual/shortfall are computed after `pendingTasks` and can fall below target when seen pairs absorb rows.

### D4 — Warn-only shortfall, log plus heartbeat reporting

Decision: shortfall logs one line and appends target/actual/shortfall to the Glints leg detail. The run proceeds and exits normally. Blocked or faulted legs log unknown and keep their existing detail.

### D5 — Directional: extend the shared factory seam

Decision (developer-confirmed follow): extend the shared factory in `src/fetch-threads.ts` with the hardened variant. The variant lands in Slice 2 with its first consumer; keyword and anonymous paths keep the current factory instance. Slice 3 proves the `channel: "chromium"` launch under the `--only-shell` runner install before Slice 5 enables production.

### D6 — Directional: adapt the Threads loop idiom

Decision (developer-confirmed follow): dry-round counting follows `src/fetch-threads.ts:51,63,527-542`, measured on the recent-distinct count, with the new target stop and page ceiling added.

### D7 — Directional: singleton stamp plus sidecar membership

Decision (developer-confirmed follow): first-wins stamping (`src/fetch-glints.ts:337-358`) stays byte-identical. `GlintsFetchResult` carries the pre-stamp `all` ID set for the count seam.

### D8 — Absent secret degrades to the current anonymous path

Decision: no `GLINTS_SESSION_STATE` means no session resolution, no pagination, and current behavior. Rollback is secret removal. This follows the degradable session precedent (`src/threads-session.ts`) over fail-visible, because the pre-feature run must stay green before and after secret rotation.

### D9 — Probe gate precedes production enable

Decision: Slice 3 dispatches the authenticated probe on Actions through the production `fetchGlintsPosts` (the same-function probe doctrine, `scripts/probe-glints.ts:135-140`) and records distinct recent count and elapsed time. Slice 5 maps the `watch.yml` secret only after that evidence exists. A red Slice 3 dispatch stops the sequence for re-scoping or revises the Slice 2 factory variant. No script-local paging loop.

## Architecture

### src/config.ts:14-29 — MODIFY

```
export const ENV_NAMES = {
  threadsSession: "THREADS_SESSION_STATE",
  /**
   * Glints authenticated session (base64 storageState document). The
   * probe gate maps it first (probe-glints.yml, Slice 3); the watch.yml
   * mapping lands with production enable (Slice 5). Absent or unusable
   * degrades to the anonymous walk (D8) — except the Actions probe,
   * whose preflight fails before the walk starts when it is unset.
   */
  glintsSession: "GLINTS_SESSION_STATE",
  // ... remaining entries unchanged ...
} as const;
```

### src/fetch-threads.ts:149-232 — MODIFY

```ts
/**
 * The authenticated `all` walk's probe-proven extras (measured
 * 2026-12-11: hardening cleared the local 403 — solutions follow-up
 * 2026-12-11T17:27:19+07:00). Applied only by the hardened variant;
 * the default factory keeps its exact current shape.
 */
const HARDENED_TIMEZONE_ID = "Asia/Jakarta";
const HARDENED_LAUNCH_ARGS = ["--disable-blink-features=AutomationControlled"];

function makeChromiumContextFactory(headless: boolean, hardened: boolean = false): ContextFactory {
  const factory: ContextFactory = async (storageStatePath?: string): Promise<ContextLike> => {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({
      headless,
      ...(hardened ? { channel: "chromium", args: HARDENED_LAUNCH_ARGS } : {}),
    });
    // ... setup guard unchanged ...
      context = await browser.newContext({
        ...(storageStatePath === undefined ? {} : { storageState: storageStatePath }),
        userAgent: BROWSER_USER_AGENT,
        viewport: { width: 1366, height: 768 },
        locale: "en-US",
        ...(hardened ? { timezoneId: HARDENED_TIMEZONE_ID } : {}),
      });

// Added after the chromiumContextFactory export:

/**
 * The hardened production factory: the probe-proven launch/context extras
 * (channel chromium, the AutomationControlled arg, Asia/Jakarta timezone)
 * on the shared factory seam (D5). First consumer: the authenticated
 * Glints `all` walk (src/fetch-glints.ts selects it only when a session
 * path resolves). The Slice 3 runner probe proves the channel launch
 * under the --only-shell install before Slice 5 enables production.
 */
export const hardenedChromiumContextFactory: ContextFactory = makeChromiumContextFactory(true, true);
```

### src/glints-parser.ts:90-221 — MODIFY

```ts
/** Indonesia-only watch (the repo's scope; the career-ops default). */
const SEARCH_COUNTRY_CODE = "ID";
/** The career-ops measured page size (the anonymous page-1 path). */
const SEARCH_PAGE_SIZE = 30;
/**
 * Anonymous access is page-1-only per query (the research pagination
 * finding: the page variable is ignored past a ~50-150-job cap — a
 * designed product control), so the anonymous walk never paginates. The
 * authenticated `all` walk (Slice 2) passes page/pageSize explicitly.
 */
const SEARCH_PAGE = 1;
/**
 * The authenticated search page size, measured 2026-12-11: the
 * authenticated cap is 50 rows (pageSize=100 returns 50). Slice 2
 * paginated walk requests this size; keyword surfaces keep 30.
 */
export const AUTHENTICATED_SEARCH_PAGE_SIZE = 50;

/**
 * Build the search variables for one configured surface. D6: the reserved
 * "all" value maps to the empty-SearchTerm main-board query; every other
 * value is the keyword verbatim. The page/pageSize defaults keep the
 * anonymous and keyword shapes byte-identical; the authenticated `all`
 * walk passes them explicitly.
 */
export function buildSearchJobsVariables(
  surface: GlintsSurface,
  page: number = SEARCH_PAGE,
  pageSize: number = SEARCH_PAGE_SIZE,
): SearchJobsVariables {
  return {
    data: {
      SearchTerm: surface.value === "all" ? "" : surface.value,
      CountryCode: SEARCH_COUNTRY_CODE,
      includeExternalJobs: true,
      pageSize,
      page,
    },
  };
}

// --- Slice 2 additions below (merge into the same fence) ---

/**
 * The parse verdict for one search body. "rows" holds the candidates (an
 * EMPTY array is success — defb8af) plus the payload's hasMore flag (true
 * only on the literal boolean true — the authenticated pagination stop
 * signal; absent or non-boolean reads false); "shapeFault" is the
 * schema-break signature the walk faults on, with the body excerpt.
 */
export type SearchJobsResult =
  | { kind: "rows"; candidates: GlintsCandidate[]; hasMore: boolean }
  | { kind: "shapeFault"; excerpt: string };

// parseSearchJobs return line (the only change in that function):

  console.log(`glints-parser: ${candidates.length} candidate(s), ${dropped} dropped — ${heads}`);
  return { kind: "rows", candidates, hasMore: readHasMore(parsed) };

// New helper (place after readJobsInPage):

/** Read data.searchJobsV3.hasMore; true only on the literal boolean true. */
function readHasMore(parsed: unknown): boolean {
  if (parsed === null || typeof parsed !== "object") return false;
  const data = (parsed as Record<string, unknown>).data;
  if (data === null || typeof data !== "object") return false;
  const search = (data as Record<string, unknown>).searchJobsV3;
  if (search === null || typeof search !== "object") return false;
  return (search as Record<string, unknown>).hasMore === true;
}
```

### scripts/replay-glints.ts — MODIFY

```ts
  /** The search payload's hasMore flag (search/fallback rows only; false for detail bodies and shape faults). */
  hasMore: boolean;

// analyzeRecord search return adds:

    hasMore: parsed.kind === "rows" ? parsed.hasMore : false,

// printBodyAnalysis search line:

  console.log(`replay: ${analysis.kind} — ${analysis.candidates} candidate(s), hasMore ${analysis.hasMore}`);
```

### scripts/probe-glints.ts:1-173 — MODIFY

```
// Header doc addition (after the exit-contract paragraph):
 *
 * Authenticated mode (Slice 3, D8/D9): when GLINTS_SESSION_STATE
 * resolves to a usable session, the probe forwards the production
 * target pair (scrollRounds + the recency cutoff) so the walk
 * paginates the `all` surface and fetchGlintsPosts selects the
 * hardened factory. A resolved session that ends under target fails
 * the probe (developer gate decision: fail under 100) — green on
 * Actions proves runner supply, not only transport. No secret keeps
 * today's anonymous walk green locally; the workflow preflight fails
 * the absent-secret case on Actions.

// Imports added:
import { ENV_NAMES } from "../src/config.js";
import type { GlintsAllPaginationSummary } from "../src/glints-walk.js";
import { cleanupSessionDir, resolveSession } from "../src/threads-session.js";

// Tagged gates (place after the ProbeNoSurfaces block, same idiom):

const PROBE_SESSION_REQUIRED = "ProbeSessionRequiredError";

/** Thrown when authenticated mode is required but no usable session resolves. */
export interface ProbeSessionRequired extends Error {
  name: string;
}

export function probeSessionRequired(): ProbeSessionRequired {
  const error = new Error(
    `probe: authenticated mode required but ${ENV_NAMES.glintsSession} did not resolve to a usable session — set the repo secret (base64 storageState), or run locally without a secret for the anonymous walk`,
  ) as ProbeSessionRequired;
  error.name = PROBE_SESSION_REQUIRED;
  return error;
}

export function isProbeSessionRequired(error: unknown): error is ProbeSessionRequired {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_SESSION_REQUIRED
  );
}

const PROBE_SHORTFALL = "ProbeShortfallError";

/** Thrown when the authenticated `all` walk ends under target (fail-under-target gate). */
export interface ProbeShortfall extends Error {
  name: string;
}

export function probeShortfall(detail: string): ProbeShortfall {
  const error = new Error(detail) as ProbeShortfall;
  error.name = PROBE_SHORTFALL;
  return error;
}

export function isProbeShortfall(error: unknown): error is ProbeShortfall {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_SHORTFALL
  );
}

// ProbeDeps additions:

  /**
   * Environment the session secret resolves from. Default: {} — the
   * offline suite stays hermetic and anonymous unless it injects a
   * secret. The CLI entry passes process.env explicitly.
   */
  env?: Record<string, string | undefined>;
  /**
   * Fail before any browser launch when no usable session resolves.
   * Default: false. The CLI entry sets it when the secret is present
   * but unusable; the workflow preflight covers the absent-secret
   * case on Actions (an unset secret maps to an empty string).
   */
  requireSession?: boolean;

// ProbeResult addition:

  /** Authenticated `all` pagination evidence; undefined on the anonymous walk. */
  allWalk?: GlintsAllPaginationSummary | undefined;

// runProbe body (from `const started` through the return; the surfaces
// filter, no-surfaces throw, cap/now resolution and banner above are
// unchanged):

export async function runProbe(deps: ProbeDeps = {}): Promise<ProbeResult> {
  // ... unchanged through the banner log ...
  const started = now();
  // Authenticated mode (Slice 3 gate, D8/D9): resolve the session from
  // deps.env only — runProbe never reads process.env itself, so the
  // offline suite stays hermetic. The CLI entry passes process.env and
  // requireSession; a resolved session forwards the production target
  // pair and fetchGlintsPosts selects the hardened factory (Slice 2).
  // The fetch env stays {}: no alarm email can leave the probe.
  const sessionStatePath =
    (await resolveSession(deps.env ?? {}, ENV_NAMES.glintsSession)) ?? undefined;
  if (sessionStatePath === undefined && deps.requireSession === true) {
    throw probeSessionRequired();
  }
  if (sessionStatePath !== undefined) {
    console.log(
      `probe: glints session resolved — authenticated all walk, target ${config.scrollRounds} recent distinct`,
    );
  }
  try {
    const { posts, leg, allWalk } = await fetchGlintsPosts(surfaces, {
      env: {},
      legPath: deps.legPath ?? PROBE_LEG_PATH,
      ...(deps.contextFactory !== undefined ? { contextFactory: deps.contextFactory } : {}),
      ...(deps.captureSink !== undefined ? { captureSink: deps.captureSink } : {}),
      ...(sessionStatePath !== undefined
        ? {
            sessionStatePath,
            allTarget: config.scrollRounds,
            recentCutoffMs: started - config.recencyHours * 3_600_000,
          }
        : {}),
      enrichmentCap: cap,
      now,
      ...(deps.sleepFn !== undefined ? { sleepFn: deps.sleepFn } : {}),
      ...(deps.rng !== undefined ? { rng: deps.rng } : {}),
    });
    // The ok path always carries a leg line (the orchestration's contract:
    // undefined ONLY on the zero-surface guard, which already threw).
    const legDetail = leg?.detail ?? "no leg line";
    console.log(`probe: ${posts.length} post(s) — ${legDetail}`);
    if (sessionStatePath !== undefined) {
      const elapsedMs = now() - started;
      if (allWalk === undefined) {
        throw probeShortfall(
          `probe: glints all SHORTFALL — target ${config.scrollRounds}, recent distinct unknown (no all surface walked)`,
        );
      }
      console.log(
        `probe: glints all — target ${allWalk.target}, recent distinct ${allWalk.recentDistinct}, pages ${allWalk.pages}, stop ${allWalk.stopReason}, elapsed ${elapsedMs}ms`,
      );
      if (allWalk.recentDistinct < allWalk.target) {
        throw probeShortfall(
          `probe: glints all SHORTFALL — target ${allWalk.target}, recent distinct ${allWalk.recentDistinct}, shortfall ${allWalk.target - allWalk.recentDistinct} (pages ${allWalk.pages}, stop ${allWalk.stopReason})`,
        );
      }
    }
    console.log("probe: all checks passed");
    return {
      postCount: posts.length,
      legDetail,
      elapsedMs: now() - started,
      ...(allWalk !== undefined ? { allWalk } : {}),
    };
  } finally {
    if (sessionStatePath !== undefined) {
      await cleanupSessionDir(sessionStatePath);
    }
  }
}

// Entry guard (the CLI is the only ambient-env reader):

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sessionSecret: string | undefined = process.env[ENV_NAMES.glintsSession];
  runProbe({
    env: process.env,
    requireSession: sessionSecret !== undefined && sessionSecret.trim() !== "",
  }).catch((error: unknown) => {
    if (isGlintsBlocked(error)) {
      console.error(`probe: BLOCKED — ${error.reason}`);
      process.exit(1);
    }
    if (isGlintsAllFaulted(error)) {
      console.error(`probe: FAULTED — ${error.message}`);
      process.exit(1);
    }
    if (isProbeNoSurfaces(error) || isProbeSessionRequired(error) || isProbeShortfall(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`probe: FAILED — ${message}`);
    process.exit(1);
  });
}
```

### .github/workflows/probe-glints.yml:1-82 — MODIFY

```
# The Glints transport spike (design 2026-12-05, D9; authenticated gate
# Slice 3): the gate before the first hosted glints run. Dispatch-only —
# no cron, no freshness window: the spike is re-run on any suspected
# schema break (the FAULTED gate) or challenge (the BLOCKED gate), and
# every run is independent because it commits no state. Authenticated
# mode reads ONE step-scoped secret (GLINTS_SESSION_STATE on the probe
# step only); production watch.yml stays untouched until this probe
# proves runner supply (D9).

    # Envelope: the authenticated all walk is up to
    # AUTHENTICATED_ALL_MAX_PAGES (16) paced page POSTs (5-15s band,
    # ~4 min worst case) + one paced POST per keyword surface + up to
    # PROBE_ENRICHMENT_CAP detail navigations (same band) + browser
    # launch. Local evidence: 12 pages in 112.8 s. 15 minutes covers the
    # worst case with headroom. No cron backs this up — a red run is
    # read, not retried.

      - name: Install Playwright browser
        # The walk is headless-only; the runner image carries the chromium
        # shared libraries, so --only-shell is enough (the watch.yml
        # measured evidence: --with-deps costs ~2-4 minutes per run).
        # Slice 3 proves the hardened factory's channel: "chromium"
        # launch under this install before Slice 5 enables production.
        run: npx playwright install --only-shell chromium

      - name: Run glints probe
        # Step-scoped secret (Slice 3): the authenticated all walk. The
        # preflight fails the run when the secret is unset — an unset
        # secret maps to an empty string, which would otherwise degrade
        # this gate to a green anonymous walk. Local runs
        # (npm run probe-glints) keep the anonymous path (D8). The walk
        # still cannot send the blocked alarm: the probe passes env: {}
        # to fetchGlintsPosts, so resolveEmailConfig throws inside the
        # fetch's best-effort catch and degrades to one warn line. The
        # leg file lands in os.tmpdir(), never state/glints-leg.json.
        env:
          GLINTS_SESSION_STATE: ${{ secrets.GLINTS_SESSION_STATE }}
        run: |
          if [ -z "${GLINTS_SESSION_STATE:-}" ]; then
            echo "::error::GLINTS_SESSION_STATE secret is not set — set the repo secret (base64 storageState) before dispatching this gate"
            exit 1
          fi
          npx tsx scripts/probe-glints.ts
```

### src/glints-walk.ts:284-350 — MODIFY

```ts
/**
 * Hard ceiling for the authenticated `all` page loop (developer-chosen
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
 * consecutive dry pages stop the loop (src/fetch-threads.ts:51,63 and
 * the dry break at src/fetch-threads.ts:532-537).
 */
const ALL_MIN_RECENT_GAIN = 2;
const ALL_MAX_DRY_PAGES = 3;

// buildSearchRequestBody gains optional page/pageSize forwarding:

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

// New types (place near WalkGlintsDeps):

/** Why an authenticated `all` page loop stopped. */
export type GlintsAllStopReason =
  | "target"
  | "dry"
  | "hasMore-exhausted"
  | "page-ceiling"
  | "fallback";

/**
 * Pagination supply evidence for one authenticated `all` walk: the proxy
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

/** One surface walk's result; pagination rides only the authenticated `all` walk. */
export interface GlintsSurfaceWalkResult {
  candidates: GlintsCandidate[];
  pagination?: GlintsAllPaginationSummary | undefined;
}

// WalkGlintsDeps additions:

  /**
   * Authenticated `all` recent-distinct proxy target. The orchestration
   * passes this only for the authenticated `all` walk (session path
   * present). Default: undefined — the single-page walk.
   */
  allTarget?: number | undefined;
  /**
   * Epoch-ms recency cutoff for the proxy count (the caller computes
   * now - recencyHours * 3_600_000, mirroring filterRecent). Default:
   * undefined — the single-page walk.
   */
  recentCutoffMs?: number | undefined;

// walkGlintsSurface rewrite (single-page body unchanged except return wraps and capture extraction):

export async function walkGlintsSurface(
  context: ContextLike,
  originPage: PageLike,
  surface: GlintsSurface,
  deps: WalkGlintsDeps,
): Promise<GlintsSurfaceWalkResult> {
  const label = deps.label ?? `glints/${surface.value}`;
  const captureWarn: GlintsCaptureWarnState = { warned: false };
  // The authenticated `all` walk: paginate until the recent-distinct
  // proxy target, a dry-3 page run, hasMore exhaustion, or the page
  // ceiling. The orchestration passes the target pair only when a
  // session path resolved; keyword and anonymous surfaces never enter.
  if (
    surface.value === "all" &&
    deps.allTarget !== undefined &&
    deps.allTarget >= 1 &&
    deps.recentCutoffMs !== undefined
  ) {
    return walkPaginatedAll(context, originPage, surface, label, {
      ...deps,
      allTarget: deps.allTarget,
      recentCutoffMs: deps.recentCutoffMs,
    }, captureWarn);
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
    return { candidates: await captureSearchFromExplore(context, surface, label, deps, captureWarn) };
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

// New helpers (place after walkGlintsSurface, before evaluateSearchJobs):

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
 * The paginated authenticated `all` walk: one paced POST per page at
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
    const primary = await evaluateSearchJobs(originPage, surface, pages, AUTHENTICATED_SEARCH_PAGE_SIZE);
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
    if (recentDistinct >= target) { stopReason = "target"; break; }
    if (!parsed.hasMore) { stopReason = "hasMore-exhausted"; break; }
    if (dryPages >= ALL_MAX_DRY_PAGES) { stopReason = "dry"; break; }
  }
  const candidates = [...byId.values()];
  console.log(
    `fetch: ${label} OK — ${candidates.length} candidate(s) via evaluate (${pages} page(s), stop ${stopReason})`,
  );
  return { candidates, pagination: { target, recentDistinct, pages, stopReason } };
}

// evaluateSearchJobs gains optional page forwarding:

async function evaluateSearchJobs(
  page: PageLike,
  surface: GlintsSurface,
  pageNumber?: number,
  pageSize?: number,
): Promise<EvaluateOutcome> {
  const script = buildSearchEvaluateScript(buildSearchRequestBody(surface, pageNumber, pageSize));
```

### src/fetch-glints.ts:149-423 — MODIFY

```ts
  /**
   * Resolved storage-state path for an authenticated Glints session
   * (the caller resolves the secret and owns the session-dir cleanup).
   * Default: undefined — the anonymous walk, current factory, current
   * single-page behavior (D8).
   */
  sessionStatePath?: string | undefined;
  /**
   * Recent-distinct proxy target for the authenticated `all` walk.
   * Forwarded only with sessionStatePath and recentCutoffMs present.
   * Default: undefined — no pagination.
   */
  allTarget?: number | undefined;
  /**
   * Epoch-ms recency cutoff for the proxy count (caller computes
   * now - recencyHours * 3_600_000). Default: undefined — no pagination.
   */
  recentCutoffMs?: number | undefined;

// FetchGlintsDeps additions:

  /**
   * Authenticated `all` pagination evidence (target, recentDistinct,
   * pages, stopReason); undefined on anonymous and keyword-only walks.
   * The Slice 3 probe reads it — the enrichment cap hides supply.
   */
  allWalk?: GlintsAllPaginationSummary | undefined;
  /**
   * Pre-stamp `all` membership (D7, Slice 4): ids the `all` surface
   * returned, collected at merge time before the singleton first-wins
   * stamp. Present only when the authenticated `all` walk produced
   * pagination evidence (`allWalk` present — the same gate as the card
   * cohort); an empty set is a walked `all` with zero rows. Absent on
   * the anonymous path and when the `all` surface faulted (Slice 5
   * reports unknown, never a false zero). The Slice 5 count seam
   * intersects this set with the recent pending-pair posts.
   */
  allSurfaceIds?: ReadonlySet<string> | undefined;

// GlintsFetchResult addition:

  const sessionStatePath = deps.sessionStatePath;
  const allTarget = deps.allTarget;
  const recentCutoffMs = deps.recentCutoffMs;
  // The hardened variant serves only the authenticated walk (D5); the
  // anonymous path keeps the current factory instance byte-identical.
  const contextFactory =
    deps.contextFactory ??
    (sessionStatePath !== undefined ? hardenedChromiumContextFactory : chromiumContextFactory);

// Body changes (defaults block):

  const context = await contextFactory(sessionStatePath);

// Context creation:

  let allWalk: GlintsAllPaginationSummary | undefined;
  let allSurfaceIds: ReadonlySet<string> | undefined;

// Walk worker changes (allWalk declared with the outer lets beside status/legDetail/tagged/posts):

          const walked = await walkGlintsSurface(context, originPage, surface, {
            gate,
            captureSink,
            captureOrdinal,
            nowFn: now,
            label,
            ...(sessionStatePath !== undefined && allTarget !== undefined && recentCutoffMs !== undefined
              ? { allTarget, recentCutoffMs }
              : {}),
          });
          perSurface[index] = walked.candidates;
          allWalk ??= walked.pagination;

// Merge through leg detail (Slice 4; replaces the disk merge/enrich/leg
// segment; the stamp block between enrich and walkedCount is unchanged):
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
      // a walked authenticated `all` (allWalk present, set only by the
      // paginated walk). A faulted `all` surface leaves both absent:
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
      // [stamp block unchanged]
      const walkedCount = perSurface.filter(
        (entry): entry is GlintsCandidate[] => entry !== undefined,
      ).length;
      const cardOnlyCount =
        cardOnlyIds === undefined
          ? 0
          : posts.filter((post) => cardOnlyIds.has(post.id)).length;
      legDetail =
        cardOnlyCount > 0
          ? `${walkedCount} surface(s) walked, ${posts.length - cardOnlyCount} enriched, ${cardOnlyCount} card-only of ${enriched.candidateCount} candidates`
          : `${walkedCount} surface(s) walked, ${posts.length} enriched of ${enriched.candidateCount} candidates`;

// Final return:

  return {
    posts,
    leg: { status, ...(legDetail !== undefined ? { detail: legDetail } : {}) },
    ...(allWalk !== undefined ? { allWalk } : {}),
    ...(allSurfaceIds !== undefined ? { allSurfaceIds } : {}),
  };
```

### src/glints-enrich.ts:60-273 — MODIFY

```ts
// GlintsEnrichmentResult.posts doc — modified lines (interface at src/glints-enrich.ts:81-98):
  /** The minted posts, newest-first: detail-enriched posts (at most the
   *  cap) plus every card-only post (Slice 4), merged in one
   *  newest-first order. Detail capped-out candidates are ABSENT (the
   *  under-return contract); card-only candidates are never capped out.
   *  Unstamped — the orchestration stamps at slot write. */

// EnrichGlintsDeps addition (after the label field):
  /**
   * Ids that mint card-only (Slice 4, D2): members of the authenticated
   * `all` cohort that match no keyword surface. Card candidates skip
   * the detail navigation, the pacing gate, and the detail cap entirely;
   * every other candidate takes the detail path unchanged. Default:
   * undefined — no card cohort (the anonymous path, D8 rollback).
   */
  cardOnlyIds?: ReadonlySet<string> | undefined;

// enrichGlintsCandidates body — selected/candidateCount replacement:
  const cardOnlyIds = deps.cardOnlyIds;
  const detailPool =
    cardOnlyIds === undefined || cardOnlyIds.size === 0
      ? candidates
      : candidates.filter((candidate) => !cardOnlyIds.has(candidate.id));
  const selected = selectEnrichmentCandidates(detailPool, cap);
  const candidateCount = new Set(candidates.map((candidate) => candidate.id)).size;

// After the detail loop, before the summary log:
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
    // candidate createdAt (mintGlintsPost, src/glints-parser.ts:574-583),
    // so the lexical compare is the time compare (the
    // selectEnrichmentCandidates idiom); the sort is stable, so equal
    // timestamps keep detail-before-card input order.
    posts.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
  }

// Summary log — replaces the existing one-line log:
  console.log(
    cardCandidates.length > 0
      ? `fetch: ${label} OK — ${detailCount}/${candidateCount} candidate(s) enriched, ${cardCandidates.length} card-only, ${withFactsCount} with detail facts, ${faultedCount} faulted`
      : `fetch: ${label} OK — ${posts.length}/${candidateCount} candidate(s) enriched, ${withFactsCount} with detail facts, ${faultedCount} faulted`,
  );
```

### src/watcher-acquisition.ts:35-165 — MODIFY

```ts
import { ENV_NAMES, LINKEDIN_PAYLOAD_PATH } from "./config.js";
// ... existing imports unchanged ...
import type { GlintsLegLine } from "./glints-leg.js";
import type { GlintsAllPaginationSummary } from "./glints-walk.js";

// WatcherAcquisitionDeps addition (after scrollRounds):

  /**
   * Epoch-ms recency cutoff for the authenticated Glints `all` proxy
   * count, computed by the caller from the SAME captured instant the
   * recency filter uses (src/index.ts: recencyNowMs - recencyHours),
   * so the proxy boundary and the judge-input boundary are one value
   * (Slice 5). Forwarded only with a resolved Glints session.
   */
  readonly recentCutoffMs: number;

// WatcherAcquisition additions:

  /**
   * True only when a Glints session resolved AND an `all` surface was
   * configured (Slice 5): distinguishes an authenticated attempt with
   * no sidecar (report unknown) from the quiet anonymous walk (D8).
   */
  readonly glintsAllAttempted: boolean;
  /** Authenticated `all` pagination evidence (target, recentDistinct, pages, stopReason); undefined unless the paginated walk produced it. */
  readonly glintsAllWalk: GlintsAllPaginationSummary | undefined;
  /**
   * Pre-stamp `all` membership for the judge-seam count (D7); undefined
   * when unknown — never a false zero (absent on the anonymous path and
   * when the `all` surface faulted).
   */
  readonly glintsAllSurfaceIds: ReadonlySet<string> | undefined;

// acquireWatcherPosts body — destructure + lets:

    scrollRounds,
    recentCutoffMs,
    env,
  // ...
  let glintsLeg: GlintsLegLine | undefined;
  let glintsAllAttempted = false;
  let glintsAllWalk: GlintsAllPaginationSummary | undefined;
  let glintsAllSurfaceIds: ReadonlySet<string> | undefined;
  let glintsSessionPath: string | null = null;

// Glints arm (the D13 comment above stays; resolve + forward inside the try):

      // Slice 5 (D8/D9): resolve the Glints session INSIDE the outer try
      // so the finally below cleans its dir on every path — ok, blocked,
      // faulted, or a raw propagate. A resolved session forwards the
      // production target pair (scrollRounds + the caller's cutoff, one
      // captured instant — see src/index.ts) with the REAL env and
      // transport unchanged: no probe preflight and no env:{} here (the
      // SessionRequired gate is the Slice 3 probe's alone). An absent or
      // unusable secret resolves null and the walk stays anonymous (D8).
      glintsSessionPath = await resolveSession(env, ENV_NAMES.glintsSession);
      glintsAllAttempted =
        glintsSessionPath !== null && glintsSurfaces.some((surface) => surface.value === "all");
      try {
        const read = await glintsFetch(glintsSurfaces, {
          contextFactory,
          env,
          transport,
          now,
          ...(glintsSessionPath !== null
            ? {
                sessionStatePath: glintsSessionPath,
                allTarget: scrollRounds,
                recentCutoffMs,
              }
            : {}),
        });
        glintsPosts = read.posts;
        glintsLeg = read.leg;
        glintsAllWalk = read.allWalk;
        glintsAllSurfaceIds = read.allSurfaceIds;
      } catch (error) {
        if (isGlintsBlocked(error)) {
          glintsLeg = { status: "blocked", detail: error.reason };
        } else if (isGlintsAllFaulted(error)) {
          glintsLeg = { status: "faulted", detail: error.message };
        } else {
          throw error;
        }
      }

// Return:

    return {
      collected: [...threadsPosts, ...linkedinPosts, ...glintsPosts],
      linkedinLeg,
      glintsLeg,
      glintsAllAttempted,
      glintsAllWalk,
      glintsAllSurfaceIds,
    };

// Finally (Threads cleanup unchanged, Glints appended):

    if (threadsSessionPath !== null) await cleanupSessionDir(threadsSessionPath);
    // Slice 5: the Glints session dir dies with the run on every path —
    // ok, blocked/faulted (caught above), or a raw propagate.
    if (glintsSessionPath !== null) await cleanupSessionDir(glintsSessionPath);
```

### src/index.ts:292-430 — MODIFY

```ts
  // Slice 5 same-clock cutoff: ONE captured instant feeds both the
  // Glints proxy cutoff (forwarded through acquisition) and the
  // recency filter below, so the proxy boundary and the judge-input
  // boundary are one value by construction — no second now() call
  // can drift it (filterRecent keeps timestamp >= cutoff).
  const recencyNowMs = now();
  const recentCutoffMs = recencyNowMs - config.recencyHours * 3_600_000;
  const {
    value: { collected, linkedinLeg, glintsLeg, glintsAllAttempted, glintsAllWalk, glintsAllSurfaceIds },
    durationMs: fetchMs,
  } = await timeStage(() =>
    acquireWatcherPosts({
      surfaces,
      linkedinSurfaces,
      glintsSurfaces,
      scrollRounds: config.scrollRounds,
      recentCutoffMs,
      env,
      // ... remaining deps unchanged ...
    }),
  );

  const recent = filterRecent(posts, recencyHours, recencyNowMs);

  // after `stats.judged = candidatePosts.length;` and BEFORE the Gate 1 branch:

  // Glints `all` target evidence (Slice 5, D3/D4): actual counts DISTINCT
  // pending-task post ids the pre-stamp `all` sidecar carries. pendingTasks
  // already applied recency (the `recent` list) and seen-pair filtering,
  // so this is the judge-input count — never the fetch-stage proxy
  // (glintsAllWalk.recentDistinct). An authenticated attempt with no
  // sidecar (blocked/faulted leg, or a faulted `all` surface under a
  // surviving keyword surface) reports unknown, never zero; the
  // anonymous walk (no resolved session) reports nothing. The copied
  // leg lands on stats BEFORE Gate 1/Gate 2 heartbeat and before every
  // persist, so the heartbeat renders it verbatim.
  if (glintsAllSurfaceIds !== undefined) {
    const target = glintsAllWalk?.target ?? config.scrollRounds;
    const pendingAllIds = new Set<string>();
    for (const task of pendingTasks) {
      if (glintsAllSurfaceIds.has(task.post.id)) pendingAllIds.add(task.post.id);
    }
    const actual = pendingAllIds.size;
    const shortfall = Math.max(0, target - actual);
    const line = `glints all: target ${target}, actual ${actual}, shortfall ${shortfall} (recent distinct, pending pairs)`;
    if (shortfall > 0) {
      logger.warn(line);
    } else {
      logger.log(line);
    }
    if (glintsLeg !== undefined) {
      const evidence = `all target ${target} actual ${actual} shortfall ${shortfall}`;
      stats.glintsLeg = {
        status: glintsLeg.status,
        detail:
          glintsLeg.detail !== undefined && glintsLeg.detail !== ""
            ? `${glintsLeg.detail} — ${evidence}`
            : evidence,
      };
    }
  } else if (glintsAllAttempted) {
    logger.warn(
      `glints all: target ${config.scrollRounds}, actual unknown, shortfall unknown (recent distinct, pending pairs)`,
    );
  }
```

### .github/workflows/watch.yml:141-201 — MODIFY

```yaml
      - name: Run watcher
        env:
          HEARTBEAT_ENABLED: ${{ vars.HEARTBEAT_ENABLED }}   # zero-match status email kill switch; unset = enabled
          THREADS_SESSION_STATE: ${{ secrets.THREADS_SESSION_STATE }}
          # Slice 5 production enable (D9): the authenticated Glints `all`
          # walk. Provision this secret only after a green Slice 3
          # probe-glints dispatch proves runner supply. An unset secret
          # maps to an empty string, resolveSession reads null, and the
          # run falls back to the anonymous walk unchanged (D8) — no
          # fail preflight here (that gate lives in probe-glints.yml).
          GLINTS_SESSION_STATE: ${{ secrets.GLINTS_SESSION_STATE }}
          # The LinkedIn leg needs no secret here: the PC loop pushes
          # state/linkedin-posts.json and this job reads it from the
          # checkout — an absent/stale payload degrades to a threads-only
          # run (src/linkedin-payload.ts, D13).
          LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
          GMAIL_USER: ${{ secrets.GMAIL_USER }}
          GMAIL_APP_PASSWORD: ${{ secrets.GMAIL_APP_PASSWORD }}
        run: npx tsx src/index.ts
```

### tests/glints-parser.test.ts:153-402 — MODIFY

```ts
// Import addition (first entry; the existing import block gains one line):
  AUTHENTICATED_SEARCH_PAGE_SIZE,

describe("buildSearchJobsVariables", () => {
  // The two pre-existing pins above this block stay unchanged
  // (all-to-empty deepEqual; keyword verbatim). Then:

  it("pins the anonymous default shape: page 1, size 30 (no explicit pagination)", () => {
    const { data } = buildSearchJobsVariables(keyword("all"));
    assert.equal(data.page, 1);
    assert.equal(data.pageSize, 30);
    assert.equal(data.CountryCode, "ID");
    assert.equal(data.includeExternalJobs, true);
  });

  it("passes an explicit page and pageSize through for the authenticated all walk", () => {
    const expected: SearchJobsVariables = {
      data: {
        SearchTerm: "",
        CountryCode: "ID",
        includeExternalJobs: true,
        pageSize: 50,
        page: 3,
      },
    };
    assert.deepEqual(
      buildSearchJobsVariables(keyword("all"), 3, AUTHENTICATED_SEARCH_PAGE_SIZE),
      expected,
    );
  });

  it("keeps the keyword SearchTerm verbatim on an explicit later page", () => {
    const { data } = buildSearchJobsVariables(keyword("react jakarta"), 2, 50);
    assert.equal(data.SearchTerm, "react jakarta");
    assert.equal(data.page, 2);
    assert.equal(data.pageSize, 50);
  });

  it("pins the authenticated page size at the measured cap of 50 (2026-12-11 probe)", () => {
    assert.equal(AUTHENTICATED_SEARCH_PAGE_SIZE, 50);
  });
});

// Slice 2 additions (hasMore pins over the locked Slice 1 block):


    assert.deepEqual(parseSearchJobs(searchResponse), {
      kind: "rows",
      candidates: [senior, backend, analyst],
      hasMore: false,
    });

  it("surfaces hasMore true from the payload (the authenticated pagination stop signal)", () => {
    const result = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: true } } }),
    );
    assert.equal(result.kind, "rows");
    if (result.kind !== "rows") throw new Error("expected rows");
    assert.equal(result.hasMore, true);
  });

  it("reads hasMore false when the payload omits it or carries a non-boolean", () => {
    const omitted = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null } } }),
    );
    const wrongType = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: "yes" } } }),
    );
    assert.equal(omitted.kind === "rows" && omitted.hasMore, false);
    assert.equal(wrongType.kind === "rows" && wrongType.hasMore, false);
  });
```

### tests/probe-glints.test.ts — MODIFY

```
// Import additions:
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { ENV_NAMES } from "../src/config.js";
import { AUTHENTICATED_SEARCH_PAGE_SIZE } from "../src/glints-parser.js";
import { buildSearchRequestBody, GLINTS_ORIGIN_URL } from "../src/glints-walk.js";
import {
  isProbeNoSurfaces,
  isProbeSessionRequired,
  isProbeShortfall,
  PROBE_ENRICHMENT_CAP,
  PROBE_LEG_PATH,
  runProbe,
} from "../scripts/probe-glints.js";

// Constants pin (inside describe("constants")):

  it("the glints session env name is GLINTS_SESSION_STATE — the single source of truth (src/config.ts)", () => {
    assert.equal(ENV_NAMES.glintsSession, "GLINTS_SESSION_STATE");
  });

// Authenticated helpers (place after offlinePacing / configWithSurfaces):

/** A usable base64 storageState secret (one cookie — isValidStorageState floor). */
const SESSION_SECRET = Buffer.from(
  JSON.stringify({ cookies: [{ name: "session", value: "x", domain: ".glints.com" }] }),
  "utf8",
).toString("base64");
const authEnv = (): Record<string, string | undefined> => ({ [ENV_NAMES.glintsSession]: SESSION_SECRET });
const RECENT_AT = "2026-12-06T03:02:00.000Z";
const pagedRow = (n: number, createdAt: string): Record<string, unknown> => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  title: `Job ${n}`,
  company: { name: "PT Example" },
  city: { name: "Jakarta" },
  salaries: [],
  createdAt,
});
const pagedBody = (rows: readonly unknown[], hasMore: boolean): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: rows, expInfo: null, hasMore } } });
/** The session temp dir must not survive the probe (cleanupSessionDir in finally). */
const assertSessionCleaned = async (sessionPath: string | undefined): Promise<void> => {
  if (sessionPath === undefined) throw new Error("expected a resolved session path");
  await assert.rejects(() => stat(dirname(sessionPath)), /ENOENT/);
};

// New describe:

describe("runProbe authenticated mode (Slice 3 gate)", () => {
  it("resolves the session, forwards target + cutoff, returns allWalk, and cleans up", async (t) => {
    const log = t.mock.method(console, "log", console.log.bind(console));
    const originPage = new FakePage({
      status: 200,
      body: pagedBody([pagedRow(1, RECENT_AT), pagedRow(2, RECENT_AT), pagedRow(3, RECENT_AT)], false),
    });
    const detailPages = [new FakePage(undefined, detailPage), new FakePage(undefined, detailPage), new FakePage(undefined, detailPage)];
    const context = new FakeContext([originPage, ...detailPages]);
    const seenPaths: (string | undefined)[] = [];
    const result = await runProbe({
      config: { ...configWithSurfaces("all"), scrollRounds: 2 },
      env: authEnv(),
      requireSession: true,
      contextFactory: async (storageStatePath?: string) => {
        seenPaths.push(storageStatePath);
        return context;
      },
      captureSink: async () => {},
      ...offlinePacing(),
    });
    assert.equal(result.postCount, 3);
    assert.deepEqual(result.allWalk, { target: 2, recentDistinct: 3, pages: 1, stopReason: "target" });
    const sessionPath = seenPaths[0];
    assert.ok(sessionPath?.endsWith("storage-state.json"));
    await assertSessionCleaned(sessionPath);
    assert.ok(
      originPage.evaluateScripts[0]?.includes(
        JSON.stringify(buildSearchRequestBody({ type: "glints", value: "all" }, 1, AUTHENTICATED_SEARCH_PAGE_SIZE)),
      ),
    );
    const lines = log.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /probe: glints all — target 2, recent distinct 3, pages 1, stop target, elapsed 0ms/.test(line)));
    assert.ok(lines.some((line) => line === "probe: all checks passed"));
  });

  it("fails under target (ProbeShortfall) and still cleans up — no all-checks line", async (t) => {
    const log = t.mock.method(console, "log", console.log.bind(console));
    const originPage = new FakePage({ status: 200, body: pagedBody([pagedRow(1, RECENT_AT), pagedRow(2, RECENT_AT)], false) });
    const context = new FakeContext([originPage, new FakePage(undefined, detailPage), new FakePage(undefined, detailPage)]);
    const seenPaths: (string | undefined)[] = [];
    await assert.rejects(
      () =>
        runProbe({
          config: { ...configWithSurfaces("all"), scrollRounds: 5 },
          env: authEnv(),
          requireSession: true,
          contextFactory: async (storageStatePath?: string) => {
            seenPaths.push(storageStatePath);
            return context;
          },
          captureSink: async () => {},
          ...offlinePacing(),
        }),
      (error: unknown) => {
        assert.ok(isProbeShortfall(error));
        assert.match((error as Error).message, /glints all SHORTFALL — target 5, recent distinct 2, shortfall 3/);
        return true;
      },
    );
    await assertSessionCleaned(seenPaths[0]);
    const lines = log.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(!lines.some((line) => line === "probe: all checks passed"));
  });

  it("requireSession with no secret throws before any browser launch", async () => {
    const built = { value: 0 };
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("all"),
          env: {},
          requireSession: true,
          contextFactory: async () => {
            built.value += 1;
            throw new Error("the probe must not launch a browser");
          },
          ...offlinePacing(),
        }),
      (error: unknown) => {
        assert.ok(isProbeSessionRequired(error));
        assert.match((error as Error).message, /GLINTS_SESSION_STATE did not resolve/);
        return true;
      },
    );
    assert.equal(built.value, 0);
  });

  it("requireSession with an invalid secret throws and names the variable", async (t) => {
    const warn = t.mock.method(console, "warn", console.warn.bind(console));
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("all"),
          env: { [ENV_NAMES.glintsSession]: "not base64 {{{" },
          requireSession: true,
          contextFactory: async () => {
            throw new Error("the probe must not launch a browser");
          },
          ...offlinePacing(),
        }),
      (error: unknown) => isProbeSessionRequired(error),
    );
    const warned = warn.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.match(warned, /session: GLINTS_SESSION_STATE is not valid base64 JSON/);
  });

  it("cleans up the session dir even when the walk throws", async () => {
    const seenPaths: (string | undefined)[] = [];
    await assert.rejects(
      () =>
        runProbe({
          config: configWithSurfaces("all"),
          env: authEnv(),
          contextFactory: async (storageStatePath?: string) => {
            seenPaths.push(storageStatePath);
            throw new Error("browser launch failed");
          },
          ...offlinePacing(),
        }),
      /browser launch failed/,
    );
    await assertSessionCleaned(seenPaths[0]);
  });

  it("authenticated without an all surface fails as unknown supply, never a silent pass", async () => {
    const originPage = new FakePage({ status: 200, body: pagedBody([pagedRow(1, RECENT_AT)], false) });
    const context = new FakeContext([originPage]);
    await assert.rejects(
      () =>
        runProbe({
          config: { ...configWithSurfaces("react jakarta"), scrollRounds: 2 },
          env: authEnv(),
          requireSession: true,
          contextFactory: async () => context,
          captureSink: async () => {},
          enrichmentCap: 0,
          ...offlinePacing(),
        }),
      (error: unknown) => {
        assert.ok(isProbeShortfall(error));
        assert.match((error as Error).message, /recent distinct unknown \(no all surface walked\)/);
        return true;
      },
    );
  });

  it("anonymous default stays unchanged: undefined factory path, no allWalk", async () => {
    const originPage = new FakePage({ status: 200, body: pagedBody([pagedRow(1, RECENT_AT)], true) });
    const context = new FakeContext([originPage, new FakePage(undefined, detailPage)]);
    const seenPaths: (string | undefined)[] = [];
    const result = await runProbe({
      config: { ...configWithSurfaces("all"), scrollRounds: 2 },
      env: {},
      contextFactory: async (storageStatePath?: string) => {
        seenPaths.push(storageStatePath);
        return context;
      },
      captureSink: async () => {},
      enrichmentCap: 1,
      ...offlinePacing(),
    });
    assert.deepEqual(seenPaths, [undefined]);
    assert.equal(result.allWalk, undefined);
    assert.equal(result.postCount, 1);
  });
});
```

### tests/glints-walk.test.ts:258-537 — MODIFY

```ts
  private readonly evaluateQueue: readonly EvaluateResult[];
  private evaluateIndex = 0;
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

// FakePage evaluate queue:

    originEvaluateQueue?: readonly EvaluateResult[];
  const originPage = new FakePage(originEvaluate, [], undefined, overrides.originEvaluateQueue ?? []);

// Harness gains originEvaluateQueue:

    const candidates = (await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps)).candidates;

// Four assignment sites gain .candidates:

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
const pageAnswer = (jobs: unknown[], hasMore: boolean): EvaluateResult => ({ status: 200, body: pagedBody(jobs, hasMore) });

// Pagination helpers (after searchBody):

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
    assert.deepEqual(walked.candidates.map((c) => c.id), [1, 2, 3, 4, 5, 6].map(jobId));
    assert.deepEqual(walked.pagination, { target: 5, recentDistinct: 6, pages: 2, stopReason: "target" });
    assert.equal(originPage.evaluateScripts.length, 2);
    assert.ok(originPage.evaluateScripts[0]?.includes(JSON.stringify(buildSearchRequestBody(keyword("all"), 1, AUTHENTICATED_SEARCH_PAGE_SIZE))));
    assert.ok(originPage.evaluateScripts[1]?.includes(JSON.stringify(buildSearchRequestBody(keyword("all"), 2, AUTHENTICATED_SEARCH_PAGE_SIZE))));
    assert.equal(gate.calls, 2);
    assert.deepEqual(records.map((r) => r.ordinal), [1, 2]);
  });

  it("stops on hasMore false before the target", async () => {
    const { originPage, deps } = harness({
      originEvaluateQueue: [pageAnswer([jobRow(1, RECENT_AT), jobRow(2, RECENT_AT)], false)],
      deps: { allTarget: 100, recentCutoffMs: RECENT_CUTOFF },
    });
    const context = new FakeContext([]);
    const walked = await walkGlintsSurface(context, originPage, keyword("all"), deps);
    assert.equal(walked.candidates.length, 2);
    assert.deepEqual(walked.pagination, { target: 100, recentDistinct: 2, pages: 1, stopReason: "hasMore-exhausted" });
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
    assert.deepEqual(walked.pagination, { target: 100, recentDistinct: 1, pages: 3, stopReason: "dry" });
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
    assert.deepEqual(walked.pagination, { target: 100, recentDistinct: 3, pages: 5, stopReason: "hasMore-exhausted" });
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
    assert.deepEqual(walked.pagination, { target: 3, recentDistinct: 3, pages: 2, stopReason: "target" });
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
    const noCutoffWalked = await walkGlintsSurface(new FakeContext([]), noCutoff.originPage, keyword("all"), noCutoff.deps);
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
    assert.deepEqual(walked.candidates.map((c) => c.id), [...[1, 2, 3].map(jobId), ...CANDIDATE_IDS]);
    assert.deepEqual(walked.pagination, { target: 100, recentDistinct: 6, pages: 2, stopReason: "fallback" });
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
});

// New describe:

  it("pins the authenticated all page ceiling at the developer-chosen 16 (measured bound 12 + headroom)", () => {
    assert.equal(AUTHENTICATED_ALL_MAX_PAGES, 16);
  });
```

### tests/fetch-glints.test.ts:319-597 — MODIFY

```ts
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

// New describe:

describe("the authenticated all walk (Slice 2 deps)", () => {
  const page = (rows: Record<string, unknown>[], hasMore: boolean): EvaluateAnswer => ({
    status: 200,
    body: pagedBody(rows, hasMore),
  });

  it("forwards the session path to the factory and returns pagination evidence", async () => {
    const h = await harness(
      [
        originPage([
          page([fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:01:00.000Z")], true),
          page([fetchRow(3, "2026-12-06T03:00:00.000Z"), fetchRow(4, "2026-12-06T02:59:00.000Z")], false),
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
    assert.deepEqual(result.allWalk, { target: 3, recentDistinct: 4, pages: 2, stopReason: "target" });
    assert.deepEqual(result.posts.map((post) => post.id), [1, 2, 3, 4].map(fetchJobId));
    assert.deepEqual(result.leg, { status: "ok", detail: "1 surface(s) walked, 0 enriched, 4 card-only of 4 candidates" });
    assert.equal(h.context.pages[0]?.evaluateScripts.length, 2);
    assert.equal(h.context.pages.length, 1); // origin only — zero detail navigations (Slice 4)
  });

  it("absent session: target deps alone never paginate and no evidence rides (D8)", async () => {
    const h = await harness(
      [originPage([page([fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:01:00.000Z")], true)]), ...detailPages(2)],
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

// Slice 4 additions (card cohort and sidecar):

describe("the card cohort and sidecar (Slice 4)", () => {
  const ans = (rows: Record<string, unknown>[], hasMore: boolean): EvaluateAnswer => ({
    status: 200,
    body: pagedBody(rows, hasMore),
  });

  it("keyword+all overlap takes the detail path; all-only mints card-only; the sidecar rides pre-stamp membership", async () => {
    const h = await harness([
      originPage([
        ans([fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:00:00.000Z")], false),
        ans([fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(3, "2026-12-06T03:03:00.000Z")], false),
      ]),
      ...detailPages(2),
    ], { deps: { sessionStatePath: SESSION_PATH, allTarget: 2, recentCutoffMs: RECENT_CUTOFF } });
    const result = await fetchGlintsPosts([keyword("react jakarta"), keyword("all")], h.deps);
    assert.deepEqual(result.allWalk, { target: 2, recentDistinct: 2, pages: 1, stopReason: "target" });
    assert.deepEqual(result.allSurfaceIds, new Set([fetchJobId(1), fetchJobId(3)]));
    assert.deepEqual(result.posts.map((post) => post.id), [3, 1, 2].map(fetchJobId));
    const byId = new Map(result.posts.map((post) => [post.id, post]));
    assert.deepEqual(byId.get(fetchJobId(1))?.surfaces, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(byId.get(fetchJobId(3))?.surfaces, [{ type: "glints", value: "all" }]);
    assert.equal(byId.get(fetchJobId(3))?.text, "Job 3 — PT Example\nJakarta · Salary: Not Disclosed");
    assert.match(byId.get(fetchJobId(1))?.text ?? "", /Skills:/);
    assert.equal(h.context.pages.length, 3);
    assert.deepEqual(result.leg, { status: "ok", detail: "2 surface(s) walked, 2 enriched, 1 card-only of 3 candidates" });
  });

  it("absent session: an all-only post still takes the detail path and no sidecar rides (D8)", async () => {
    const h = await harness([
      originPage([ans([fetchRow(1, "2026-12-06T03:02:00.000Z"), fetchRow(2, "2026-12-06T03:00:00.000Z")], true)]),
      ...detailPages(2),
    ], { deps: { allTarget: 1, recentCutoffMs: RECENT_CUTOFF } });
    const result = await fetchGlintsPosts([keyword("all")], h.deps);
    assert.equal(result.allSurfaceIds, undefined);
    assert.equal(result.allWalk, undefined);
    assert.equal(result.posts.length, 2);
    assert.match(result.posts[0]?.text ?? "", /Skills:/);
    assert.equal(h.context.pages.length, 3);
    assert.deepEqual(result.leg, { status: "ok", detail: "1 surface(s) walked, 2 enriched of 2 candidates" });
  });

  it("a faulted all surface with a surviving keyword publishes no sidecar (unknown, never zero)", async () => {
    const h = await harness([
      originPage([{ error: new Error("evaluate exploded") }, { status: 200, body: searchBody([seniorRow()]) }]),
      ...detailPages(1),
    ], { deps: { sessionStatePath: SESSION_PATH, allTarget: 5, recentCutoffMs: RECENT_CUTOFF } });
    const result = await fetchGlintsPosts([keyword("all"), keyword("react jakarta")], h.deps);
    assert.equal(result.allSurfaceIds, undefined);
    assert.equal(result.allWalk, undefined);
    assert.deepEqual(result.posts.map((post) => post.id), [ID_SENIOR]);
    assert.deepEqual(result.posts[0]?.surfaces, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(result.leg, { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" });
  });
});
```


### tests/replay-glints.test.ts — MODIFY

```ts
    assert.equal(analysis.hasMore, false);

// Printed-line pins gain the hasMore suffix:

      "replay: search — 3 candidate(s), hasMore false",
      "replay: fallback — 3 candidate(s), hasMore false",

// New it in the printed-evidence describe:

  it("search: a hasMore true body prints the flag (the pagination diagnostic)", async (t) => {
    const body = JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: true } } });
    const lines = await replayLines(t, [record({ body })]);
    assert.deepEqual(lines, [
      "replay: body 1 — search glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: search — 0 candidate(s), hasMore true",
      "replay: verdict — 1 record(s): 1 search, 0 fallback, 0 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (0 without)",
    ]);
  });
```

### tests/glints-enrich.test.ts:184-430 — MODIFY

```ts
// New describe at end of tests/glints-enrich.test.ts (after the enrichGlintsCandidates describe):

describe("the card-only cohort (Slice 4)", () => {
  it("card-only candidates mint exact card text with no extra page or gate wait; the summary names both counts", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps, gate, records } = harness({
      enrichmentCap: 3,
      cardOnlyIds: new Set([ID_BACKEND, ID_ANALYST]),
    });
    const context = new FakeContext(okPages(1));
    const result = await enrichGlintsCandidates(context, [
      candidate({ id: ID_ANALYST, title: "Analyst", createdAt: "2026-12-06T01:30:00.000Z" }),
      candidate({ id: ID_SENIOR }),
      candidate({ id: ID_BACKEND, title: "Backend Engineer", createdAt: "2026-12-06T02:45:00.000Z" }),
      candidate({ id: ID_BACKEND, title: "Backend Engineer duplicate", createdAt: "2026-12-06T02:45:00.000Z" }),
    ], deps);
    assert.deepEqual(result.posts.map((post) => post.id), [ID_SENIOR, ID_BACKEND, ID_ANALYST]);
    assert.equal(result.candidateCount, 3);
    assert.equal(gate.calls, 1);
    assert.equal(context.pages.length, 1);
    assert.equal(records.length, 1);
    assert.equal(records[0]?.kind, "detail");
    const backend = result.posts.find((post) => post.id === ID_BACKEND);
    assert.equal(backend?.text, "Backend Engineer — PT Example\nJakarta · Salary: Rp 5000000-7000000");
    assert.match(result.posts[0]?.text ?? "", /Skills:/);
    const summary = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => /OK —/.test(line));
    assert.match(summary ?? "", /glints\/detail OK — 1\/3 candidate\(s\) enriched, 2 card-only, 1 with detail facts, 0 faulted/);
  });

  it("card-only candidates leave the detail pool before the cap — newest cards do not consume detail slots", async () => {
    const { deps, gate } = harness({
      enrichmentCap: 1,
      cardOnlyIds: new Set([ID_SENIOR, ID_EXTRA]),
    });
    const context = new FakeContext(okPages(1));
    const result = await enrichGlintsCandidates(context, [
      candidate({ id: ID_SENIOR }),
      candidate({ id: ID_EXTRA, createdAt: "2026-12-06T02:50:00.000Z" }),
      candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" }),
    ], deps);
    assert.deepEqual(result.posts.map((post) => post.id), [ID_SENIOR, ID_EXTRA, ID_BACKEND]);
    assert.equal(gate.calls, 1);
    assert.equal(context.pages.length, 1);
    assert.match(result.posts[2]?.text ?? "", /Skills:/);
    assert.doesNotMatch(result.posts[0]?.text ?? "", /Skills:/);
  });

  it("a cardOnlyIds set with no matching candidate changes nothing — the default summary stays byte-identical", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { deps, gate } = harness({ cardOnlyIds: new Set([ID_OLDEST]) });
    const context = new FakeContext(okPages(2));
    const result = await enrichGlintsCandidates(context, [candidate(), candidate({ id: ID_BACKEND, createdAt: "2026-12-06T02:45:00.000Z" })], deps);
    assert.equal(result.posts.length, 2);
    assert.equal(gate.calls, 2);
    const summary = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => /OK —/.test(line));
    assert.match(summary ?? "", /glints\/detail OK — 2\/2 candidate\(s\) enriched, 2 with detail facts, 0 faulted/);
  });
});
```

### tests/index-glints.test.ts:163-432 — MODIFY

```ts
// Import additions:
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ENV_NAMES } from "../src/config.js";
import { type FetchGlintsDeps, type GlintsFetchResult, glintsAllFaulted, glintsBlocked } from "../src/fetch-glints.js";

// Helpers (after GLINTS_CONFIG / glintsPost):

const GLINTS_ALL_ID_A = "cc9fa0b2-3661-4094-bf6c-1a081f2ce125";
const GLINTS_ALL_ID_B = "cc9fa0b2-3661-4094-bf6c-1a081f2ce126";
const GLINTS_ALL_ID_C = "cc9fa0b2-3661-4094-bf6c-1a081f2ce127";
const GLINTS_ALL_ID_INSIDE = "cc9fa0b2-3661-4094-bf6c-1a081f2ce128";
const GLINTS_ALL_ID_OUTSIDE = "cc9fa0b2-3661-4094-bf6c-1a081f2ce129";
const GLINTS_SESSION_ENV: Record<string, string | undefined> = {
  [ENV_NAMES.glintsSession]: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x", domain: ".glints.com" }] }),
  ).toString("base64"),
};
const ALL_ONLY_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "glints", value: "all" },
    { type: "glints", value: "react jakarta" },
  ],
  platforms: { linkedin: false, threads: false, glints: true },
  scrollRounds: 2,
};
const stampedAllPost = (id: string): Post => glintsPost(id, [{ type: "glints", value: "all" }]);
const stampedKeywordPost = (id: string): Post =>
  glintsPost(id, [{ type: "glints", value: "react jakarta" }]);

/** A glintsFetch double that also records the deps it received (Slice 5 forwarding pins). */
function recordingDepsGlintsFetch(
  result: GlintsFetchResult,
  depsSeen: FetchGlintsDeps[] = [],
): (surfaces: readonly GlintsSurface[], deps: FetchGlintsDeps) => Promise<GlintsFetchResult> {
  return async (_surfaces, deps) => {
    depsSeen.push(deps);
    return result;
  };
}

// New describe (after the glints wiring describe):

describe("glints all target reporting (Slice 5)", () => {
  const allWalk = { target: 2, recentDistinct: 3, pages: 1, stopReason: "target" } as const;

  it("counts distinct pending all ids (overlap credited, proxy ignored), logs the met target, and appends the evidence to the Gate-2 heartbeat leg", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("glints-all-target-met.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A), stampedKeywordPost(GLINTS_ALL_ID_B), stampedKeywordPost(GLINTS_ALL_ID_C)],
        leg: { status: "ok", detail: "1 surface(s) walked, 2 enriched of 3 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 3, matches: 0, skipped: 0, saved: true });
    // B is stamped keyword-only (first-wins lost the `all` stamp) yet credited via the sidecar; C never matches `all`; the proxy count 3 (target 2) is ignored — never the actual.
    assert.ok(texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 2 enriched of 3 candidates — all target 2 actual 2 shortfall 0"));
    const logLines = logs.mock.calls.map((call) => call.arguments.join(" "));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(logLines.some((line) => line === "glints all: target 2, actual 2, shortfall 0 (recent distinct, pending pairs)"));
    assert.ok(!warnLines.some((line) => line.includes("glints all:")));
  });

  it("a seen-pair post leaves the actual count (pending pairs only) and the shortfall warns", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const globalPairKey = JSON.stringify([["hiring"], []]);
    const statePath = await tempStatePath("glints-all-seen.json", {
      version: 3,
      seenPostIds: { [GLINTS_ALL_ID_B]: iso(NOW) },
      judgedPairs: { [GLINTS_ALL_ID_B]: { [globalPairKey]: iso(NOW) } },
    });
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A), stampedKeywordPost(GLINTS_ALL_ID_B), stampedKeywordPost(GLINTS_ALL_ID_C)],
        leg: { status: "ok", detail: "1 surface(s) walked, 2 enriched of 3 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    // B already judged under the global pair: pending = A + C, actual = 1 (A only), shortfall 1.
    assert.equal(run.judged, 2);
    assert.ok(texts[0]?.includes("all target 2 actual 1 shortfall 1"));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(warnLines.some((line) => line === "glints all: target 2, actual 1, shortfall 1 (recent distinct, pending pairs)"));
  });

  it("one captured instant feeds both the forwarded cutoff and the recency boundary", async () => {
    let tick = 0;
    const now = (): number => { const value = NOW + tick * 1000; tick += 1; return value; };
    let capturedCutoff: number | undefined;
    const statePath = await tempStatePath("glints-all-same-clock.json");
    const { transport, texts } = recordingTransport();
    const glintsFetch = async (_surfaces: readonly GlintsSurface[], deps: FetchGlintsDeps): Promise<GlintsFetchResult> => {
      capturedCutoff = deps.recentCutoffMs;
      const cutoff = deps.recentCutoffMs ?? NOW;
      return {
        posts: [
          { ...stampedAllPost(GLINTS_ALL_ID_INSIDE), timestamp: iso(cutoff) },
          { ...stampedAllPost(GLINTS_ALL_ID_OUTSIDE), timestamp: iso(cutoff - 1) },
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 2 candidates" },
        allWalk: { target: 1, recentDistinct: 2, pages: 1, stopReason: "target" },
        allSurfaceIds: new Set([GLINTS_ALL_ID_INSIDE, GLINTS_ALL_ID_OUTSIDE]),
      };
    };
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: { ...ALL_ONLY_CONFIG, surfaces: [{ type: "glints", value: "all" }], scrollRounds: 1 },
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch,
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now,
    });
    assert.ok(capturedCutoff !== undefined);
    // The post exactly AT the forwarded cutoff is recent; 1ms before it is not — one boundary value.
    assert.equal(run.judged, 1);
    assert.ok(texts[0]?.includes("all target 1 actual 1 shortfall 0"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_INSIDE]);
  });

  it("authenticated blocked leg reports unknown (never zero), keeps its detail, and cleans the session dir", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-blocked.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async (_surfaces: readonly GlintsSurface[], deps: FetchGlintsDeps) => {
        depsSeen.push(deps);
        throw glintsBlocked("HTTP 403 — the firewall page");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(warnLines.some((line) => line === "glints all: target 2, actual unknown, shortfall unknown (recent distinct, pending pairs)"));
    assert.ok(texts[0]?.includes("Glints leg: BLOCKED — HTTP 403 — the firewall page"));
    assert.ok(!texts[0]?.includes("all target"));
    const sessionPath = depsSeen[0]?.sessionStatePath;
    assert.ok(sessionPath?.endsWith("storage-state.json"));
    await assert.rejects(() => stat(dirname(sessionPath ?? "")), /ENOENT/);
  });

  it("a faulted all surface under a surviving keyword surface reports unknown and keeps the ok leg detail", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-partial-fault.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      // Locked Slice 4 partial-fault shape: the keyword survivor publishes under an ok leg; the faulted `all` carries NO allWalk and NO sidecar.
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedKeywordPost(GLINTS_ALL_ID_C)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }, depsSeen),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.equal(run.judged, 1);
    assert.ok(depsSeen[0]?.sessionStatePath?.endsWith("storage-state.json"));
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(warnLines.some((line) => line === "glints all: target 2, actual unknown, shortfall unknown (recent distinct, pending pairs)"));
    assert.ok(texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 1 enriched of 1 candidates"));
    assert.ok(!texts[0]?.includes("all target"));
  });

  it("sidecar present but every post already seen: actual 0, shortfall warns, and the append lands before Gate 1", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const globalPairKey = JSON.stringify([["hiring"], []]);
    const statePath = await tempStatePath("glints-all-gate1.json", {
      version: 3,
      seenPostIds: { [GLINTS_ALL_ID_A]: iso(NOW), [GLINTS_ALL_ID_B]: iso(NOW) },
      judgedPairs: {
        [GLINTS_ALL_ID_A]: { [globalPairKey]: iso(NOW) },
        [GLINTS_ALL_ID_B]: { [globalPairKey]: iso(NOW) },
      },
    });
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: { ...BASE_ENV, ...GLINTS_SESSION_ENV },
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A), stampedKeywordPost(GLINTS_ALL_ID_B)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 2 candidates" },
        allWalk: { ...allWalk },
        allSurfaceIds: new Set([GLINTS_ALL_ID_A, GLINTS_ALL_ID_B]),
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    const warnLines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(warnLines.some((line) => line === "glints all: target 2, actual 0, shortfall 2 (recent distinct, pending pairs)"));
    assert.ok(texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 1 enriched of 2 candidates — all target 2 actual 0 shortfall 2"));
  });

  it("anonymous ok walk (no secret) reports nothing and forwards no target deps", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const statePath = await tempStatePath("glints-all-anonymous.json");
    const { transport, texts } = recordingTransport();
    const run = await runWatcher({
      env: BASE_ENV,
      config: ALL_ONLY_CONFIG,
      contextFactory: async () => { throw new Error("no browser walk runs in this test"); },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingDepsGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }, depsSeen),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });
    assert.equal(run.judged, 1);
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(depsSeen[0]?.allTarget, undefined);
    assert.equal(depsSeen[0]?.recentCutoffMs, undefined);
    assert.ok(texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 1 enriched of 1 candidates"));
    assert.ok(!texts[0]?.includes("all target"));
    const allLines = [...logs.mock.calls, ...warns.mock.calls].map((call) => call.arguments.join(" "));
    assert.ok(!allLines.some((line) => line.includes("glints all:")));
  });
});
```

### tests/watcher-acquisition.test.ts — NEW

```ts
/**
 * Watcher acquisition suite (Slice 5): the Glints authenticated `all`
 * forwarding and session-cleanup contracts of acquireWatcherPosts.
 * Every boundary is an injected double — env literal, pinned clock,
 * glintsFetch stub — so the runs execute offline with zero browser
 * and zero writes inside the repo (session dirs land in OS temp).
 */
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { dirname } from "node:path";
import { describe, it } from "node:test";
import { ENV_NAMES } from "../src/config.js";
import { type FetchGlintsDeps, type GlintsFetchResult, glintsAllFaulted, glintsBlocked } from "../src/fetch-glints.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import { acquireWatcherPosts } from "../src/watcher-acquisition.js";

const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const CUTOFF = NOW - 72 * 3_600_000;
const SESSION_SECRET = Buffer.from(
  JSON.stringify({ cookies: [{ name: "session", value: "x", domain: ".glints.com" }] }),
  "utf8",
).toString("base64");
const authEnv = (): Record<string, string | undefined> => ({ [ENV_NAMES.glintsSession]: SESSION_SECRET });
type AcquisitionDeps = Parameters<typeof acquireWatcherPosts>[0];
type GlintsFetch = AcquisitionDeps["glintsFetch"];

const okResult = (): GlintsFetchResult => ({
  posts: [],
  leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 4 candidates" },
  allWalk: { target: 5, recentDistinct: 0, pages: 1, stopReason: "hasMore-exhausted" },
  allSurfaceIds: new Set<string>(),
});

/** The locked anonymous shape: bare {posts, leg} — no allWalk, no sidecar (Slice 2/4 contract). */
const anonymousResult = (): GlintsFetchResult => ({
  posts: [],
  leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 1 candidates" },
});

function depsFor(glintsFetch: GlintsFetch, env: Record<string, string | undefined> = authEnv()): AcquisitionDeps {
  return {
    surfaces: [],
    linkedinSurfaces: [],
    glintsSurfaces: [{ type: "glints", value: "all" }],
    scrollRounds: 5,
    recentCutoffMs: CUTOFF,
    env,
    now: () => NOW,
    contextFactory: undefined,
    linkedinFetch: async (): Promise<PayloadRead> => ({ posts: [], leg: "absent" }),
    glintsFetch,
    transport: undefined,
  };
}

const assertSessionCleaned = async (path: string | undefined): Promise<void> => {
  assert.ok(path?.endsWith("storage-state.json"));
  await assert.rejects(() => stat(dirname(path ?? "")), /ENOENT/);
};

describe("acquireWatcherPosts — the authenticated glints all forwarding (Slice 5)", () => {
  it("the glints session env name is GLINTS_SESSION_STATE — the single source of truth (src/config.ts)", () => {
    assert.equal(ENV_NAMES.glintsSession, "GLINTS_SESSION_STATE");
  });

  it("forwards session path, scrollRounds target, and the caller cutoff; returns the evidence; cleans the dir", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); return okResult(); }));
    assert.equal(depsSeen[0]?.allTarget, 5);
    assert.equal(depsSeen[0]?.recentCutoffMs, CUTOFF);
    assert.ok(depsSeen[0]?.sessionStatePath?.endsWith("storage-state.json"));
    assert.equal(result.glintsAllAttempted, true);
    assert.deepEqual(result.glintsAllWalk, { target: 5, recentDistinct: 0, pages: 1, stopReason: "hasMore-exhausted" });
    assert.deepEqual(result.glintsAllSurfaceIds, new Set<string>());
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("absent secret never forwards target deps and never attempts (anonymous D8)", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); return anonymousResult(); }, {}));
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(depsSeen[0]?.allTarget, undefined);
    assert.equal(depsSeen[0]?.recentCutoffMs, undefined);
    assert.equal(result.glintsAllAttempted, false);
    assert.equal(result.glintsAllWalk, undefined);
    assert.equal(result.glintsAllSurfaceIds, undefined);
  });

  it("an invalid secret warns naming the variable and stays anonymous", async (t) => {
    const warn = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); return anonymousResult(); }, { [ENV_NAMES.glintsSession]: "not base64 {{{" }));
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(result.glintsAllAttempted, false);
    assert.equal(result.glintsAllWalk, undefined);
    assert.equal(result.glintsAllSurfaceIds, undefined);
    const warned = warn.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.match(warned, /session: GLINTS_SESSION_STATE is not valid base64 JSON/);
  });

  it("blocked cleanup: attempted stays true, the leg degrades, and the session dir is gone", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); throw glintsBlocked("HTTP 403 — the firewall page"); }));
    assert.deepEqual(result.glintsLeg, { status: "blocked", detail: "HTTP 403 — the firewall page" });
    assert.equal(result.glintsAllAttempted, true);
    assert.equal(result.glintsAllSurfaceIds, undefined);
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("faulted cleanup: attempted stays true, the leg degrades, and the session dir is gone", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); throw glintsAllFaulted(1); }));
    assert.deepEqual(result.glintsLeg, { status: "faulted", detail: "glints-walk: all 1 surface(s) faulted — nothing fetched" });
    assert.equal(result.glintsAllAttempted, true);
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("an anonymous blocked leg is NOT an authenticated attempt (no unknown report upstream)", async () => {
    const result = await acquireWatcherPosts(depsFor(async () => { throw glintsBlocked("HTTP 403 — the firewall page"); }, {}));
    assert.deepEqual(result.glintsLeg, { status: "blocked", detail: "HTTP 403 — the firewall page" });
    assert.equal(result.glintsAllAttempted, false);
  });

  it("a raw fault propagates and the session dir is still cleaned", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    await assert.rejects(
      () => acquireWatcherPosts(depsFor(async (_surfaces, deps) => { depsSeen.push(deps); throw new Error("browser launch exploded"); })),
      /browser launch exploded/,
    );
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });
});
```

## Slices

### Slice 1: Foundations

**Files**: `src/glints-parser.ts`, `tests/glints-parser.test.ts`

#### Automated Verification:
- [ ] Parser tests pass: `npx tsx --test tests/glints-parser.test.ts`
- [ ] Slice diff stays in scope: `git diff --name-only` lists exactly `src/glints-parser.ts` and `tests/glints-parser.test.ts` for this slice

#### Manual Verification:
- [ ] Existing default pins pass unchanged: page 1, pageSize 30, all-to-empty SearchTerm mapping (buildSearchJobsVariables describe)
- [ ] No hasMore, factory, or ENV_NAMES change rides this slice (deferred to the walk/probe slices by developer correction)

### Slice 2: Paginated all walk (production path)

**Files**: `src/glints-parser.ts`, `src/fetch-threads.ts`, `src/glints-walk.ts`, `src/fetch-glints.ts`, `scripts/replay-glints.ts`, `tests/glints-parser.test.ts`, `tests/glints-walk.test.ts`, `tests/fetch-glints.test.ts`, `tests/replay-glints.test.ts`

#### Automated Verification:
- [ ] Parser tests pass: `npx tsx --test tests/glints-parser.test.ts`
- [ ] Walk tests pass: `npx tsx --test tests/glints-walk.test.ts`
- [ ] Fetch tests pass: `npx tsx --test tests/fetch-glints.test.ts`
- [ ] Replay tests pass: `npx tsx --test tests/replay-glints.test.ts`
- [ ] Slice diff stays in scope: `git diff --name-only` lists exactly the nine Slice 2 files

#### Manual Verification:
- [ ] Keyword and anonymous walks consume exactly one evaluate answer per surface (walk/fetch pins) and the existing OK log lines stay byte-identical
- [ ] Hardened extras (channel chromium, Asia/Jakarta timezone, AutomationControlled arg) appear only in the hardened branch of `src/fetch-threads.ts`; `chromiumContextFactory` launch and context options are unchanged
- [ ] No ENV_NAMES, config, workflow, card-only, or judge-seam change rides this slice (Slice 3 probe gate, Slice 4 card cohort, Slice 5 wiring)

### Slice 3: Runner probe gate

**Files**: `src/config.ts`, `scripts/probe-glints.ts`, `.github/workflows/probe-glints.yml`, `tests/probe-glints.test.ts`

#### Automated Verification:
- [ ] Probe tests pass: `npx tsx --test tests/probe-glints.test.ts`
- [ ] Session secret name has one source: `grep -rn "GLINTS_SESSION_STATE" src/config.ts scripts/probe-glints.ts .github/workflows/probe-glints.yml` lists a hit in each file
- [ ] Slice diff stays in scope: `git diff --name-only` lists exactly `src/config.ts`, `scripts/probe-glints.ts`, `.github/workflows/probe-glints.yml`, and `tests/probe-glints.test.ts` for this slice

#### Manual Verification:
- [ ] Authenticated pass case: factory receives the resolved storage-state path, `result.allWalk` equals the printed target/recentDistinct/pages/stopReason line, and the session temp dir no longer exists after the run
- [ ] Shortfall case (recentDistinct < target): tagged ProbeShortfall, no "all checks passed" line, session temp dir cleaned up
- [ ] requireSession with an absent or invalid secret throws ProbeSessionRequired before any contextFactory call; anonymous default (no env injected) records an undefined factory path and no allWalk
- [ ] Cleanup runs on failure too: a throwing contextFactory still leaves no session temp dir
- [ ] Workflow: empty GLINTS_SESSION_STATE fails the probe step before `tsx` starts; the secret appears only in that step's env; permissions stay `contents: read` and timeout stays 15
- [ ] The fetch env stays `{}` (the blocked-alarm warn pin in the existing tagged-arms test still passes)

### Slice 4: Card-only cohort and sidecar membership

**Files**: `src/fetch-glints.ts`, `src/glints-enrich.ts`, `tests/glints-enrich.test.ts`, `tests/fetch-glints.test.ts`

#### Automated Verification:
- [ ] Enrich tests pass: `npx tsx --test tests/glints-enrich.test.ts`
- [ ] Fetch tests pass: `npx tsx --test tests/fetch-glints.test.ts`
- [ ] Slice diff stays in scope: `git diff --name-only` lists exactly `src/fetch-glints.ts`, `src/glints-enrich.ts`, `tests/glints-enrich.test.ts`, and `tests/fetch-glints.test.ts`

#### Manual Verification:
- [ ] Authenticated all-only posts mint exact card text (title/company line plus city and salary line, no Skills or Requirements lines) with zero detail pages and zero extra gate waits (enrich and fetch pins)
- [ ] Card-only candidates exit the detail pool before the cap slice: two newest card candidates do not consume the single detail slot (enrich pin)
- [ ] A keyword+all overlap job takes the detail path, keeps the first-surface singleton stamp, and rides `allSurfaceIds` beside the all-only id; keyword-only ids stay out of the sidecar (fetch pin)
- [ ] Absent session or a faulted `all` surface returns no `allSurfaceIds` and no card cohort: the all-only post detail-enriches as before (D8 rollback pin; partial-fault pin)
- [ ] The default-path enricher summary line and leg detail stay byte-identical when no card post mints (existing pins); with card posts the summary and leg name both counts
- [ ] Sample card-only judge text reviewed: title and salary facts present, no detail facts invented

### Slice 5: Production wiring and judge-seam counting

**Files**: `src/watcher-acquisition.ts`, `src/index.ts`, `.github/workflows/watch.yml`, `tests/index-glints.test.ts`, `tests/watcher-acquisition.test.ts`

#### Automated Verification:
- [ ] Acquisition tests pass: `npx tsx --test tests/watcher-acquisition.test.ts`
- [ ] Index-Glints tests pass: `npx tsx --test tests/index-glints.test.ts`
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Tests pass: `npm test`
- [ ] Unused-export check passes: `npm run knip`
- [ ] Circular-import check passes: `npm run check-circular`
- [ ] Dependency check passes: `npm run check-deps`
- [ ] Slice diff stays in scope: `git diff --name-only` lists exactly `src/watcher-acquisition.ts`, `src/index.ts`, `.github/workflows/watch.yml`, `tests/index-glints.test.ts`, and `tests/watcher-acquisition.test.ts`

#### Manual Verification:
- [ ] Same-clock cutoff: the forwarded `recentCutoffMs` and the recency filter share ONE captured `recencyNowMs` in `src/index.ts` (sequence-clock pin: the post exactly at the cutoff is kept and judged, 1ms before it is dropped)
- [ ] Actual counts distinct pending-task ids intersected with `allSurfaceIds`: an overlap job stamped keyword-only is credited, a seen-pair job is excluded, and a proxy `recentDistinct` of 3 (target 2) never becomes the actual
- [ ] Authenticated unknown vs anonymous: a blocked leg with a resolved session logs `actual unknown` and keeps its detail unchanged, as does a faulted `all` surface under a surviving keyword surface (ok leg, no sidecar); an ok anonymous walk (no secret) logs no `glints all:` line and forwards no target deps
- [ ] Leg append lands before heartbeat: the Gate-1 and Gate-2 heartbeat leg lines carry `all target T actual A shortfall S` (the Gate-1 pin covers every-post-seen actual 0); a shortfall warns once, a met target logs
- [ ] Session-dir cleanup runs on ok, blocked, faulted, and raw-throw paths (acquisition pins); production `env` and `transport` are forwarded unchanged (no `env: {}`)
- [ ] `watch.yml` maps `GLINTS_SESSION_STATE` only in the Run watcher step env, with no fail preflight, and timeout/permissions unchanged; the operator provisions the secret only after a green Slice 3 probe-glints dispatch

## Desired End State

```
# Operator provisions the secret once (storageState JSON, base64):
#   GitHub repo secret GLINTS_SESSION_STATE
# Probe evidence first:
#   Actions -> probe-glints -> Run workflow   (Slice 3 gate)
# Watch run log after Slice 5:
#   glints all: target 100, actual 87, shortfall 13 (recent distinct, pending pairs)
# Heartbeat Glints leg line:
#   Glints leg: ok — ... all target 100 actual 87 shortfall 13
# Absent secret: today's anonymous page-1 run, unchanged.
```

## File Map

- `src/config.ts` # MODIFY — ENV_NAMES gains the Glints session entry
- `src/fetch-threads.ts` # MODIFY — hardened shared-factory variant
- `src/glints-parser.ts` # MODIFY — page/pageSize variables, hasMore result
- `scripts/probe-glints.ts` # MODIFY — authenticated paginated probe mode
- `.github/workflows/probe-glints.yml` # MODIFY — step-scoped Glints secret
- `src/glints-walk.ts` # MODIFY — paginated all loop with proxy stop
- `src/fetch-glints.ts` # MODIFY — target/session deps, card cohort, sidecar IDs
- `scripts/replay-glints.ts` # MODIFY — hasMore surfacing in replay analysis
- `tests/replay-glints.test.ts` # MODIFY — replay hasMore pins
- `src/glints-enrich.ts` # MODIFY — detail selection excludes all-only candidates
- `src/watcher-acquisition.ts` # MODIFY — forwards target, cutoff, session
- `src/index.ts` # MODIFY — judge-seam count, log line, leg-detail append
- `.github/workflows/watch.yml` # MODIFY — production secret mapping (last slice)
- `tests/glints-parser.test.ts` # MODIFY — Slice 1 contracts
- `tests/probe-glints.test.ts` # MODIFY — probe mode contracts
- `tests/glints-walk.test.ts` # MODIFY — paging loop contracts
- `tests/fetch-glints.test.ts` # MODIFY — deps, cohort, sidecar contracts
- `tests/glints-enrich.test.ts` # MODIFY — selection split contracts
- `tests/index-glints.test.ts` # MODIFY — end-to-end count/report contracts
- `tests/watcher-acquisition.test.ts` # NEW — forwarding contracts

## Ordering Constraints

- Slice 1 before Slice 2: the production walk needs parser page variables.
- Slice 3 dispatch evidence before Slice 5: `watch.yml` secret mapping is the production enable. The probe drives production `fetchGlintsPosts`, so it follows the walk slice.
- Slice 2 before Slice 4: the card cohort splits candidates the paginated walk returns.
- Slice 4 before Slice 5: the count seam needs the sidecar ID set.
- Inside one run, Threads still completes before Glints. No phase parallelizes them.

## Verification Notes

- `npm run typecheck`, `npm run lint`, `npm test` exit 0 (terminal slice; project baseline).
- `npm run knip`, `npm run check-circular`, `npm run check-deps` exit 0 (terminal slice).
- Grep proof: `scrollRounds` reaches the Glints dependency seam only for `all` (`src/watcher-acquisition.ts` Glints call).
- Grep proof: keyword walk still issues exactly one POST at pageSize 30 page 1 (tests/glints-walk.test.ts pins).
- Local probe numbers to re-measure on runner: 103 recent distinct at page 12, 112.8 s Glints-only (solutions follow-up 2026-12-11T17:27:19+07:00).
- Precedent lesson (934455fa, 2026-12-09): local probe success did not close the Actions gate. Slice 3 exists for this reason.
- Slice 3 dispatch must prove the hardened `channel: "chromium"` launch under the `--only-shell` install (`.github/workflows/probe-glints.yml:57-61`). Failure revises the Slice 2 factory variant before Slice 5.
- Precedent lesson (02719c60): duplicated hardening copies diverge. One factory seam carries the extras.
- Sample card-only judge inputs during Slice 4 card-cohort review; record accept/reject in the dispatch run notes.

## Performance Considerations

- Pacing cost is one gate wait per page POST. Twelve pages cost about 113 s locally; the envelope after setup is about 320-360 s for all stages.
- Card-only minting adds zero detail navigations for `all`. Keyword detail paginations keep the cap of 16.
- The page ceiling is a hard constant with a measured-evidence comment. The ceiling bounds worst-case Glints time before judge dispatch.
- Threads-first ordering is unchanged. Total envelope risk is measured in Slice 3, not assumed.

## Migration Notes

- No config, state, or schema migration. `scrollRounds: 100` and the `all` surface already exist.
- Operator action: harvest a Glints storageState from a manual headed login, base64-encode it, and set repo secret `GLINTS_SESSION_STATE`.
- Rollback: remove the secret. The run returns to the current anonymous behavior with no code change.
- Session expiry surfaces as the existing blocked episode (one alarm per episode), never a silent zero count.

## Pattern References

- `src/fetch-threads.ts:149-232` — shared chromium factory seam to extend (D5).
- `src/fetch-threads.ts:527-542` — dry-round loop idiom to adapt (D6).
- `src/threads-session.ts:35-69` — session decode/cleanup pattern for the Glints secret.
- `src/glints-enrich.ts:139-150` — first-wins dedupe and newest-first selection split point.
- `src/index.ts:394-408` — pendingTasks count seam (D3).
- `src/linkedin-walk.ts:108,128` — injected-predicate precedent considered and not taken for state.

## Developer Context

- Direction 1 (shared factory vs new Glints factory): developer chose "Follow shared factory". Evidence shown: `src/fetch-threads.ts:152,163-169,232`; `src/linkedin-context.ts:7-12`.
- Direction 2 (Threads loop vs novel loop): developer chose "Follow Threads loop adapted". Evidence shown: `src/fetch-threads.ts:51,63,527-542`.
- Direction 3 (singleton stamp vs full list): developer chose "Follow singleton stamp". Evidence shown: `src/fetch-glints.ts:337-358`; `tests/fetch-glints.test.ts:319-372`.
- Transport: developer chose "Authenticated + secret + runner probe gate (Recommended)". This overrides the discover NFR "existing anonymous transport, add no secrets".
- Enrichment: developer chose "Card-only for all (Recommended)".
- Stop rule: developer chose "Recent-distinct proxy stop (Recommended)".
- Shortfall: developer chose "Warn only, run proceeds (Recommended)".
- Reporting: developer chose "Log + heartbeat leg-line (Recommended)".
- Design summary checkpoint: developer chose "Proceed (Recommended)".
- Decomposition checkpoint: developer approved 5 slices.
- Pre-lock corrections (developer, before Slice 1 lock): read `src/glints-parser.ts` and `src/fetch-threads.ts` in full (Slice 1 modifies the parser; the walk slice modifies the factory). `hasMore` surfacing moves out of Slice 1 into the walk slice with its walk/replay consumers. The hardened channel launch is proved by the probe slice before production enable. The probe drives production `fetchGlintsPosts`; no script-local loop. `ENV_NAMES` lands with resolver and workflow mapping in the probe slice, never alone. Slice order revised to: 1 parser foundations, 2 production paginated walk, 3 runner probe gate, 4 card cohort plus sidecar, 5 production wiring plus counting.

- Slice 1 micro-checkpoint: developer approved Slice 1 as generated (the question tool stalled twice; approval was given in plain text).
- Page-ceiling checkpoint (Slice 2): developer chose 16 pages over 12/20. Evidence shown: local probe reached 103 recent distinct at page 12 in 112.8 s, pages 2 and 11 dry (`.rpiv/artifacts/solutions/2026-12-11_16-30-08_glints-all-surface-scrollrounds-target.md:510-518`).
- Slice 2 micro-checkpoint: developer approved Slice 2 as generated, including parser and replay files added per the pre-lock correction, the `walkGlintsSurface` return-type change, and the `allWalk` pagination-evidence seam for the Slice 3 probe. Verifier after fixes: Decisions OK, Cross-slice OK, Research OK.
- Probe-gate checkpoint (Slice 3): developer chose "Fail under 100" — the Actions probe fails when authenticated recentDistinct < scrollRounds; a local run with no secret stays anonymous.
- Slice 3 micro-checkpoint: developer approved Slice 3 as generated. Verifier pass 1 flagged two Cross-slice violations (target-before-hasMore stop order; JSON-escaped evaluate script); both fixed in the locked draft, plus the parser-module import for `AUTHENTICATED_SEARCH_PAGE_SIZE`. Pass-2 verification was unavailable (provider 429), so the fixes were ratified at this checkpoint.
- Slice 4 micro-checkpoint: developer approved Slice 4 as generated. Verifier pass 1: Decisions OK, Cross-slice OK, Research OK. Advisor correction adopted: the card cohort and sidecar gate on `allWalk` presence, not the dep triple (a faulted `all` surface yields no sidecar, so Slice 5 reports unknown). The locked Slice 2 fetch test leg expectation updates to the card-only counts in the merged fence.
- Slice 5 micro-checkpoint: developer approved Slice 5 as generated. Verifier pass 1 flagged Research WARNING (biome noSelfAssign self-assignment in the watcher-acquisition fence); the dead line was deleted. Pass 2: Decisions OK, Cross-slice OK, Research OK. Advisor test-quality corrections adopted before pass 3 (realistic okResult hasMore-exhausted, proxy fixture 99 to 3, partial-fault unknown pin, Gate-1 actual-0 pin; corrupted SESSION_SECRET and truncated test tail in the pass-3 payload were corrected via steer to the verifier). Pass 3: Decisions OK, Cross-slice OK, Research OK, all four pass-3 changes present and sound. Same-clock cutoff via one captured recencyNowMs shared by the forwarded cutoff and filterRecent; glintsAllAttempted distinguishes authenticated-unknown from the anonymous walk.

## Design History

- Slice 1: Foundations — approved as generated
- Slice 2: Paginated all walk (production path) — approved as generated
- Slice 3: Runner probe gate — approved as generated
- Slice 4: Card-only cohort and sidecar membership — approved as generated
- Slice 5: Production wiring and judge-seam counting — approved as generated

## References

- `.rpiv/artifacts/solutions/2026-12-11_16-30-08_glints-all-surface-scrollrounds-target.md` — parent analysis with probe follow-ups.
- `.rpiv/artifacts/research/2026-12-11_15-47-19_glints-all-surface-scrollrounds-target.md` — seam and runtime evidence.
- `.rpiv/artifacts/discover/2026-12-11_15-31-32_glints-scrollrounds-minimum.md` — FRD; anonymous NFR overridden by D1.
- Commits: 934455fa (Glints surface), 02719c60 (hardening constants), 68c1e2d7 (scrollRounds precedent).
