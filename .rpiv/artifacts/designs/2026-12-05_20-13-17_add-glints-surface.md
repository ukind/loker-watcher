---
date: 2026-12-05T20:13:17+0700
author: Yogiswara Utama
commit: d0f5496
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: add-glints-surface
tags: [design, glints, fetcher, graphql, enrichment, capture, hosted-walk, cloudflare]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-05_18-54-42_add-glints-surface.md
last_updated: 2026-12-05T20:13:17+0700
last_updated_by: Yogiswara Utama
---

# Design: Glints as a third watched platform surface

## Summary

The watcher gains a third acquisition leg: a hosted anonymous walk (`src/fetch-glints.ts` on the `ContextLike` seam, no session secret) that queries the no-auth `searchJobsV3` GraphQL endpoint from inside a real browser page, sorts candidates client-side by the payload's `createdAt`, enriches the newest from their detail-page JSON-LD under a per-tick count cap, and rides the platform-blind funnel (dedupe, recency, seen, judge) unchanged. A dark leg degrades the run to threads+linkedin with one log line, and a persistent death sends one alarm per episode, gated by a committed `state/glints-leg.json` episode bit. A live Actions-runner spike (`scripts/probe-glints.ts` behind a dispatch-only workflow) is the gate before the first hosted run.

## Requirements

- Glints postings reach the digest, judged against the same configured keywords (FR-1/FR-5); the judge and the prompts stay unchanged (the discover decision).
- Each candidate is enriched from its detail page (salary, requirements, location) BEFORE judging — the discover decision, with the research checkpoint's per-tick budget cap: newest first, overflow retries next tick.
- Both keyword search surfaces AND the main board are watched (the discover decision "Both").
- A dark Glints leg degrades the run, never fails it, one alarm per episode (FR-8).
- The walk stays inside the 8-minute Actions envelope (`.github/workflows/watch.yml` — ~320-360s of fetch budget after the setup prologue).
- Hosted anonymous walk on the `ContextLike` seam — the research checkpoint; no session secret unless the live spike forces the documented escalation.
- Parsers never throw (drop+count); state writes atomic, one writer per file; no new runtime dependency.
- The id-collision contract holds: `dedupePosts` (`src/pipeline-helpers.ts:29-37`) keys by `post.id` alone, so a Glints id must provably not collide (UUIDv4 satisfies by construction).

## Current State Analysis

The pipeline is two platform legs joined in one acquisition stage. The `Surface` union (`src/config-file.ts:16-19`) is the hinge contract: its literal set is duplicated in two closed guards with no shared constant — `readSurfaces`' discriminator (`src/config-file.ts:197-201`) and the payload stamp validator `isValidStamp` (`src/linkedin-payload.ts:77-81`). The acquisition stage (`src/index.ts:271-317`) is two arms joined in one concatenation return; the threads partition at `src/index.ts:258-264` is a NEGATIVE filter (`surface.type !== "linkedin"`), so a glints surface today silently falls into the threads bucket and mis-resolves through `resolveSurfaces`' url fall-through (`src/config-file.ts:386-407`) as a threads URL whose value is a raw keyword — the wiring bug the type system will not catch. Four binary platform-flag consumers must become three-way: the startup log (`src/index.ts:243-245`), the partition (`:258-264`), the parked-run gate (`:354-362`), the notify filter (`:506-508`); plus the binary `platformToken` render (`src/email.ts:136`) and `Post.platform` (`src/types.ts:15`).

The hosted seam is decided: `ContextLike`/`ContextFactory` (`src/fetch-threads.ts:124-136`) with the single dynamic `await import("playwright")` quarantine at `:149`; the anonymous zero-arg `contextFactory()` call shape exists in production (`src/fetch-threads.ts:228`). The XHR-capture precedent (`src/fetch-threads.ts:295-315`) parses GraphQL response bodies captured from the page. The pacing gate (`src/linkedin-fetch.ts:143-171`, module-private, 5-15s band) is a PC-leg invention; the hosted Threads walk has none. The funnel tail is platform-blind and rides unchanged: `filterRecent` (`src/recency.ts:13-22` — silently drops unparseable timestamps), `diffNew` (`src/state.ts:207-213`), the judge (`src/judge.ts:157`, prompts serialize only `id`/`author`/`text` per `src/judge-prompts.ts:71-91`).

### Key Discoveries

- The ≥1-linkedin rule (`src/config-file.ts:221-233`) is flag-blind (`readSurfaces` runs before `readPlatforms` and receives no flags) — a threads+glints config with zero linkedin surfaces dies there today. The checkpoint decision re-shapes it into the flag-aware relational check, moved into `validateConfig` where both are in scope.
- `readPlatforms` (`src/config-file.ts:265-294`) requires a boolean member per platform and ignores extra members — a `platforms.glints: true` today loads fine but is silently inert.
- Glints job ids are UUIDv4 strings carried in the URL (`/opportunities/jobs/<slug>/<uuid>`); the slugless form also resolves. The LinkedIn `BigInt(id) >> 22n` clock does not transfer — the timestamp comes from the served `createdAt` (search payload) / `datePosted` (detail JSON-LD, not universal: 1 of 3 sampled pages had no `JobPosting` block).
- The anonymous GraphQL API is page-1-only per query (the `page` variable is ignored past a ~50-150-job cap, query-dependent — a designed product control). At the 10-minute cadence with a keyword matrix this is a coverage bound, not a correctness failure.
- robots.txt disallows only `*/opportunities/jobs/explore?*` and the tracking API paths — NOT `/api/v2-alc/graphql`; detail pages and the main board are allowed. The keyword+LATEST web surface exists only on the disallowed URL.
- The repo's #1 precedent lesson: bot defense forced 4 LinkedIn transport rewrites in 2 weeks (`7558747`, `8e8f22b`) — the browser-walk seam is the standing choice, and the GitHub datacenter-IP/Cloudflare behavior is the one untested risk.
- The precedent-locator's ground truth: the LinkedIn second-surface commit `68c1e2d` touched 27 files/+1707 lines (12 of them tests); the capture harness `14ccec5` touched 13 files and had to add its script to package.json's EXPLICIT lint/format lists. No hosted leg has ever carried an episode marker in committed state — the only committed episode bit is judge-health's `outageOpen`.

## Scope

### Building

- A third platform leg end-to-end: the glints surface type + the `platforms.glints` flag + the flag-aware ≥1-surface rule; the pure parser (search payload + detail JSON-LD); the capture/replay harness; the hosted walk (evaluate-primary GraphQL acquisition with an explore-capture fallback arm) and the detail-page enrichment under a shared per-tick count cap; the committed leg state + episode bit + one-alarm-per-episode; the `[glints]` token, the `glints/<value>` label, the heartbeat leg line; the pipeline wiring (the third acquisition arm, the three-way flag sites, the partition guard); the live Actions-runner spike behind a dispatch-only workflow; the docs lockstep.

### Not Building

- No PC leg, no `state/glints-posts.json`, no `GLINTS_SESSION_STATE` secret (unless the live spike forces the documented escalation to the optional-session hybrid).
- No judge or prompt changes; no separate dedupe/recency/seen-state treatment; no sitemap transport (recorded as the fallback if the GraphQL surface breaks); no write actions on Glints.
- No config knob for the pacing band or the enrichment cap — module-top measured constants, retuned by a commit after the first live runs (lesson 8).

## Decisions

### D1 — Walk host: hosted anonymous walk on the ContextLike seam

Inherited from the research checkpoint (the discover FRD's deferred question, resolved): `src/fetch-glints.ts` in the GitHub Actions cron, no session secret. The first-hand probe falsified the "Glints requires login" premise — search and detail pages render fully to anonymous browsers.

### D2 — Acquisition: anonymous GraphQL, hybrid call mechanism

**Ambiguity**: where the candidate list comes from each tick. The solutions analysis selected the anonymous GraphQL client (browser-context variant) over the SSR walk (robots/sort split), the sitemap delta (fatal envelope arithmetic at cold start), and the hybrid-transport option (both blockers + volume escalation). The remaining open question was the call mechanism.

**Explored**: (A) issue the POST from inside the page via `page.evaluate` — a same-origin XHR from a real glints.com page: fingerprint, cookies, origin and referer automatic, the documented UA filtering satisfied by construction, one navigation per walk, no disallowed URL; (B) capture the page's own XHRs (the `src/fetch-threads.ts:295-315` idiom) — but the search results are server-rendered into the SSR HTML, so the page may issue nothing to capture, and the keyword surface lives on the robots-disallowed explore URL; (C) hybrid.

**Decision**: **hybrid — evaluate primary, explore-capture fallback**. The primary arm navigates once to the allowed main board (`https://glints.com/id/lowongan-kerja`) and issues the `searchJobsV3` POST per surface through `page.evaluate`. The fallback arm (only when the primary is challenged for a surface) attaches a response listener, navigates the explore URL for that keyword, and captures the page's own `searchJobsV3` XHR within a liveness window — the app's own request machinery, whatever headers or tokens it adds, and the browser's chance to solve a managed challenge in context. The fallback is the one deliberate robots departure, recorded here and surfaced in the leg state.

### D3 — Robots posture: hard constraint on the steady-state path

The solutions analysis treats robots.txt as a constraint (the decisive argument against the SSR keyword walk). Confirmed at the checkpoint. The steady-state path never touches a disallowed URL; the D2 fallback arm is the recorded, leg-visible departure.

### D4 — Enrichment: detail-page JSON-LD into post.text, newest first, count cap, under-return

**Ambiguity**: the enrichment cap's unit and sharing.

**Explored**: (A) a count cap shared per walk (the `MAX_POSTS_PER_SURFACE = 150` precedent, `src/fetch-threads.ts:33`); (B) a wall-clock seconds budget (envelope-honest but nondeterministic); (C) both.

**Decision**: **a count cap shared per walk** — `ENRICHMENT_CAP` detail pages per tick across all glints surfaces, applied after a global `createdAt` sort (newest first). Capped-out candidates are dropped ENTIRELY by the fetcher — never judged, never marked seen — so they retry on the next tick (the research checkpoint's decision; there is no precedent for a fetcher deliberately under-returning, so a regression test pins it). The detail-page facts merge into `post.text` — the only path to the judge (`src/judge-prompts.ts:71-91` serializes `id`/`author`/`text` only). The timestamp stays the payload's `createdAt` — enrichment never overrides it, so a missing JSON-LD block degrades the text, not the post's recency membership.

### D5 — Episode alarm: committed state/glints-leg.json

**Ambiguity**: where the one-alarm-per-episode marker lives for a hosted leg.

**Explored**: (A) a committed state file (the judge-health `outageOpen` precedent); (B) heartbeat leg line only (no alarm email); (C) alarm every dark tick.

**Decision**: **a committed `state/glints-leg.json` with an episode bit**. The hosted run is a fresh VM every 10 minutes, so the LinkedIn leg-dead marker precedent (a gitignored repo-local flag, `state/linkedin-leg-dead.flag`) cannot survive between ticks — committed state is the only cross-run memory. One writer (the watch run's fetch stage), atomic via the `state.ts` idiom, committed back by the watch.yml Commit state step beside `state/judge-health.json`; the alarm gates on the pre-write episode read (the judge-health discipline). This is a 7th state writer — new ground in the repo (the precedent-locator found no hosted-leg episode marker in git history) — so the doctrine sites and the `scripts/commit-state-rebase.sh` conflict-skip set move in lockstep.

### D6 — Main board: a reserved config value

**Ambiguity**: how the main board is configured (the career-ops reference expresses it as an empty SearchTerm; `readSurfaces` requires a non-empty value).

**Decision**: **`{ "type": "glints", "value": "all" }` maps to the empty-SearchTerm query**. Explicit in the config, satisfies the flag-aware ≥1-surface rule on its own, renders `glints/all` in labels and subjects, and the surfaces list keeps mirroring what the walk queries (the D14 raw-mirror log line stays truthful).

### D7 — Pacing: a glints-minted gate

Confirmed at the checkpoint (the duplication-over-widening precedent, `src/linkedin-context.ts:90-96`): `fetch-glints.ts` mints its own gate with glints-specific constants rather than exporting `makePacingGate`. One shared gate per walk (created in the orchestration, passed to the walk and the enricher) — the rate is pacing-bound, not width-bound (`src/linkedin-fetch.ts:143-171`'s reserve-before-sleep design). Band: the repo's only measured 5-15s profile, no invention before a live capture (lesson 8).

### D8 — Capture/replay: a mirrored pair

Confirmed at the checkpoint: new `src/glints-capture.ts` + `scripts/replay-glints.ts` copying the LinkedIn shape (atomic sink, session stamps, warn-once, retention, 8MB bound), built with the fetcher (lesson 6). The `captures/` root is already gitignored (`.gitignore:8`). The hosted walk's captures are ephemeral on the runner; the probe workflow uploads them as an artifact for offline replay, and the parser-shape tripwire logs a body excerpt so the signal is visible in the Actions log.

### D9 — Spike: a dispatch-only workflow

**Ambiguity**: where the live Actions-runner spike lives.

**Decision**: **a new `.github/workflows/probe-glints.yml`** — workflow_dispatch only, no cron, no state write; runs `scripts/probe-glints.ts` (the `probe-linkedin` shape: a read-only walk over the configured glints surfaces, exit 1 naming the gate) and uploads `captures/` as an artifact. The production `watch.yml` stays untouched — no gating interaction with the watch job. Re-runnable on any suspected schema break (the tripwire protocol).

### D10 — Rendering: explicit branches, "Not Disclosed" rendered

Confirmed at the checkpoint: the `[glints] ` token (`src/email.ts:136`), the `glints/<value>` label (`src/pipeline-helpers.ts:16-20`), and a `glintsLegLine` (`src/heartbeat.ts:121-129` precedent) follow the explicit-branch pattern the LinkedIn second-surface commit used. When an employer hides the salary, the enriched text renders "Salary: Not Disclosed" — the judge sees the employer chose to hide it, matching what a human reader sees on the card.

### D11 — Leg-state vocabulary: ok | blocked | faulted

The hosted leg has no payload, so the LinkedIn payload vocabulary (ok/stale/absent/malformed) does not transfer. Three states: **ok** (the walk returned, including the zero-post defb8af case), **blocked** (a Cloudflare challenge signal — the API 403-with-challenge or a challenged navigation), **faulted** (every surface faulted without a challenge — the schema-break signature: a 200 body whose `jobsInPage` is missing entirely). "absent" renders as NO line (the linkedin arm precedent: zero configured surfaces → no leg line). Tagged errors: `glintsBlocked` and `glintsAllFaulted` (the `linkedin-context.ts` idiom). **PLACEMENT AMENDMENT (Slice 6, ratified at the checkpoint)**: they are defined in `src/glints-walk.ts`, not `fetch-glints.ts` — the walk throws `glintsBlocked` while the orchestration imports the walk, so defining them in the orchestration forces an import cycle; the orchestration (Slice 7) imports both from the walk and re-exports them for the probe (D11's "exported for the probe" outcome holds, the defining module moves one layer down — the linkedin-context.ts layering: the errors live in a module both halves import).

## Architecture

### src/glints-parser.ts — NEW

```typescript
/**
 * The Glints pure parser core (design 2026-12-05, Slice 2): the
 * searchJobsV3 GraphQL query + variables builder, the search-payload
 * parser, the detail-page JSON-LD JobPosting parser, and the judged-text
 * builder. Pure string-in/string-out — importing this module never loads
 * Playwright and touches no I/O (the one log line per body rides
 * console.log, the sanctioned offline oracle, the linkedin-parser
 * precedent).
 *
 * PROVENANCE: the query and the payload field set are modeled on the
 * working no-auth implementation at career-ops-hq/career-ops
 * (providers/glints.mjs, 5 months stable at research time) and the
 * first-hand probe of 2026-12-05. The query keeps that field set
 * verbatim — every added field is a new schema-break surface, and the
 * detail page carries the enrichment tuple. Fixtures under
 * tests/fixture/ are schema-shaped SYNTHS until the live Actions-runner
 * spike lands a real capture; the replay harness pins them after (lesson
 * 6, 14ccec5).
 *
 * parseSearchJobs returns structured GlintsCandidate rows, NOT Posts: the
 * enrichment walk sorts by createdAt, caps, and merges the detail-page
 * facts into the text BEFORE mintGlintsPost runs (D4). The Post.timestamp
 * stays the payload's createdAt — enrichment never overrides it, so a
 * missing JSON-LD block degrades the text, not the post's recency
 * membership.
 *
 * The id-collision contract (dedupePosts keys by post.id alone): Glints
 * ids are UUID strings, disjoint by construction from Threads pure-digit
 * ids and LinkedIn urn:li:activity: prefixes. A row whose id is not
 * UUID-shaped drops with a count — the contract is enforced at the parse
 * edge, not assumed (the types.ts doc comment).
 *
 * The shape-break tripwire: a 200 body whose data.searchJobsV3.jobsInPage
 * is missing entirely is the schema-break signature — a FAULT, not an
 * empty result (the defb8af lesson cuts the other way: an empty
 * jobsInPage array is success). parseSearchJobs returns the
 * discriminated SearchJobsResult so the walk can fault per-surface
 * without the parser ever throwing, and the excerpt rides the result so
 * the Actions log shows the signal.
 *
 * Timestamps: the served createdAt carries microsecond precision
 * (2026-12-05T11:12:12.475345Z, first-hand probe); Date.parse truncates
 * to milliseconds and the parser emits the canonical ms-precision ISO
 * string. The LinkedIn BigInt(id) >> 22n clock does not transfer —
 * UUIDv4 encodes no time. A row without a parseable createdAt drops with
 * a count: filterRecent silently drops unparseable timestamps, so such a
 * post can never survive the funnel anyway (the linkedin-parser dead-id
 * guard's logic).
 */

import type { GlintsSurface } from "./config-file.js";
import type { Post } from "./types.js";

/**
 * The GraphQL endpoint the walk POSTs to from inside the page (D2's
 * evaluate arm). NOT robots-disallowed (the robots audit, research
 * 2026-12-05) — the steady-state path never touches the disallowed
 * explore URL.
 */
export const GLINTS_GRAPHQL_URL = "https://glints.com/api/v2-alc/graphql";

/**
 * The detail-page prefix. The slugless form resolves (first-hand probe),
 * and the search payload carries no slug — only the id — so the permalink
 * is id-built.
 */
const DETAIL_URL_PREFIX = "https://glints.com/id/opportunities/jobs";

/**
 * The search query, verbatim from the career-ops reference: the verified
 * 5-month-stable field set. Do NOT extend it — the detail page carries
 * the enrichment tuple, and every added field is a new schema-break
 * surface. Note the odd "CurrencyCode" casing: it is the payload's, kept
 * verbatim.
 */
export const SEARCH_JOBS_QUERY = `query searchJobsV3($data: JobSearchConditionInput!) {
  searchJobsV3(data: $data) {
    jobsInPage {
      id
      title
      company {
        name
        brandName
      }
      city {
        name
      }
      salaries {
        salaryType
        salaryMode
        maxAmount
        minAmount
        CurrencyCode
      }
      createdAt
    }
    expInfo
    hasMore
  }
}`;

/** The operation name rides the POST body beside the query (career-ops). */
export const SEARCH_JOBS_OPERATION = "searchJobsV3";

/** The variables envelope for one surface's search call. */
export interface SearchJobsVariables {
  data: {
    SearchTerm: string;
    CountryCode: string;
    includeExternalJobs: boolean;
    pageSize: number;
    page: number;
  };
}

/** Indonesia-only watch (the repo's scope; the career-ops default). */
const SEARCH_COUNTRY_CODE = "ID";
/** The career-ops measured page size. */
const SEARCH_PAGE_SIZE = 30;
/**
 * Anonymous access is page-1-only per query (the research's pagination
 * finding: the page variable is ignored past a ~50-150-job cap — a
 * designed product control), so the walk never paginates.
 */
const SEARCH_PAGE = 1;

/**
 * Build the search variables for one configured surface. D6: the reserved
 * "all" value maps to the empty-SearchTerm main-board query; every other
 * value is the keyword verbatim.
 */
export function buildSearchJobsVariables(surface: GlintsSurface): SearchJobsVariables {
  return {
    data: {
      SearchTerm: surface.value === "all" ? "" : surface.value,
      CountryCode: SEARCH_COUNTRY_CODE,
      includeExternalJobs: true,
      pageSize: SEARCH_PAGE_SIZE,
      page: SEARCH_PAGE,
    },
  };
}

/** One salary range as the payload carries it (salaries[0]). */
export interface GlintsSalary {
  minAmount: number | null;
  maxAmount: number | null;
  currency: string | null;
  salaryType: string | null;
  salaryMode: string | null;
}

/**
 * One search-result row, structured for the enrichment walk: the sort key
 * (createdAt), the detail-page id, and the card facts that render into the
 * judged text when the detail page carries no JSON-LD.
 */
export interface GlintsCandidate {
  /** UUID-shaped job id — the dedupe key and the detail-URL path. */
  id: string;
  title: string;
  /** company.name, falling back to brandName (the career-ops fallback order). */
  company: string;
  /** city.name; null when the payload omits the city. */
  city: string | null;
  /** salaries[0] parsed; null when the employer hides the salary. */
  salary: GlintsSalary | null;
  /** Canonical ms-precision ISO 8601 UTC — the payload's createdAt. */
  createdAt: string;
}

/**
 * The parse verdict for one search body. "rows" holds the candidates (an
 * EMPTY array is success — defb8af); "shapeFault" is the schema-break
 * signature the walk faults on, with the body excerpt for the Actions log.
 */
export type SearchJobsResult =
  | { kind: "rows"; candidates: GlintsCandidate[] }
  | { kind: "shapeFault"; excerpt: string };

/**
 * UUID shape (any version — v4 today; the SHAPE, not the version, is the
 * id-collision contract: hex-hyphen groups are disjoint from Threads
 * pure-digit ids and LinkedIn urn: prefixes).
 */
const UUID_SHAPE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The body excerpt length carried on a shape fault (the Actions-log signal). */
const EXCERPT_CHARS = 200;

/**
 * Parse one searchJobsV3 response body into candidates, or the shape
 * fault. Drop+count on unusable rows; ONE log line per body names the
 * counts and each candidate id<->title head (the linkedin-parser req-9
 * oracle idiom). Never throws.
 */
export function parseSearchJobs(body: string): SearchJobsResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return shapeFault(body);
  }
  const jobs = readJobsInPage(parsed);
  if (jobs === null) return shapeFault(body);
  const candidates: GlintsCandidate[] = [];
  let dropped = 0;
  for (const job of jobs) {
    const candidate = normalizeCandidate(job);
    if (candidate === null) {
      dropped += 1;
      continue;
    }
    candidates.push(candidate);
  }
  const heads = candidates
    .map((candidate) => `${candidate.id.slice(0, 8)}↔"${candidate.title.slice(0, 25)}"`)
    .join(", ");
  console.log(`glints-parser: ${candidates.length} candidate(s), ${dropped} dropped — ${heads}`);
  return { kind: "rows", candidates };
}

/** The shape-fault verdict + its Actions-log line. */
function shapeFault(body: string): SearchJobsResult {
  const excerpt = body.trim().slice(0, EXCERPT_CHARS).replace(/\s+/g, " ");
  console.log(`glints-parser: shape fault — data.searchJobsV3.jobsInPage missing — ${excerpt}`);
  return { kind: "shapeFault", excerpt };
}

/** Read data.searchJobsV3.jobsInPage; null unless the whole path holds an array. */
function readJobsInPage(parsed: unknown): unknown[] | null {
  if (parsed === null || typeof parsed !== "object") return null;
  const data = (parsed as Record<string, unknown>).data;
  if (data === null || typeof data !== "object") return null;
  const search = (data as Record<string, unknown>).searchJobsV3;
  if (search === null || typeof search !== "object") return null;
  const jobs = (search as Record<string, unknown>).jobsInPage;
  return Array.isArray(jobs) ? jobs : null;
}

/** Map one raw job row to a candidate, or null (drop+count) when unusable. */
function normalizeCandidate(job: unknown): GlintsCandidate | null {
  if (job === null || typeof job !== "object") return null;
  const record = job as Record<string, unknown>;
  const id = readUuid(record.id);
  const title = readNonEmpty(record.title);
  const company = readCompany(record.company);
  const createdAt = normalizeTimestamp(record.createdAt);
  if (id === null || title === null || company === null || createdAt === null) return null;
  return {
    id,
    title,
    company,
    city: readCity(record.city),
    salary: readSalary(record.salaries),
    createdAt,
  };
}

function readCompany(company: unknown): string | null {
  if (company === null || typeof company !== "object") return null;
  const record = company as Record<string, unknown>;
  const name = readNonEmpty(record.name);
  if (name !== null) return name;
  return readNonEmpty(record.brandName);
}

function readCity(city: unknown): string | null {
  if (city === null || typeof city !== "object") return null;
  return readNonEmpty((city as Record<string, unknown>).name);
}

function readSalary(salaries: unknown): GlintsSalary | null {
  if (!Array.isArray(salaries) || salaries.length === 0) return null;
  const first = salaries[0];
  if (first === null || typeof first !== "object") return null;
  const record = first as Record<string, unknown>;
  return {
    minAmount: readNumber(record.minAmount),
    maxAmount: readNumber(record.maxAmount),
    currency: readNonEmpty(record.CurrencyCode),
    salaryType: readNonEmpty(record.salaryType),
    salaryMode: readNonEmpty(record.salaryMode),
  };
}

function readUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return UUID_SHAPE_RE.test(value) ? value.toLowerCase() : null;
}

function readNonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * The served createdAt (microsecond precision) truncated to the canonical
 * ms-precision ISO string; null when absent or unparseable (a post that
 * cannot pass filterRecent is dropped at the source, never downstream).
 */
function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * The detail-page JSON-LD facts (D4's enrichment tuple: salary,
 * requirements, and the card's city). jobBenefits, industry, and
 * occupationalCategory stay unparsed — the judge's decision drivers, not
 * data for its own sake.
 */
export interface JobPostingFacts {
  /** The job description, HTML-stripped to text (the "Requirements" body). */
  description: string;
  /** schema.org MonetaryAmount: currency + value.{minValue,maxValue,unitText}. */
  baseSalary: {
    min: number | null;
    max: number | null;
    currency: string | null;
    unitText: string | null;
  } | null;
  /** "Full-time" (JSON-LD allows an array — joined with ", "). */
  employmentType: string | null;
  skills: string[];
  /** credentialCategory, or a plain string. */
  educationRequirements: string | null;
  /** monthsOfExperience from experienceRequirements. */
  experienceMonths: number | null;
}

/** Matches ld+json script blocks in either attribute order (the extract.ts idiom). */
const LD_JSON_RE = /<script[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i;

/**
 * Parse the detail page's server HTML for the JobPosting JSON-LD block.
 * A BreadcrumbList block rides alongside (the coexistence edge) — the
 * parser picks the JobPosting, never the first block. A malformed block
 * is skipped; a page with no JobPosting block yields null (the 1-of-3
 * degradation — the text degrades, never the throw). Never throws.
 */
export function parseJobPosting(html: string): JobPostingFacts | null {
  const blockRe = new RegExp(LD_JSON_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(html)) !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1] ?? "");
    } catch {
      continue; // a malformed block is skipped, never thrown
    }
    const facts = factsFromGraph(parsed);
    if (facts !== null) return facts;
  }
  return null;
}

/** Scan one ld+json block (an object, an array, or a @graph) for the JobPosting. */
function factsFromGraph(parsed: unknown): JobPostingFacts | null {
  const blocks: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  for (const block of blocks) {
    if (block === null || typeof block !== "object") continue;
    const record = block as Record<string, unknown>;
    if (record["@type"] === "JobPosting") return factsFromJobPosting(record);
    const graph: unknown = record["@graph"];
    if (Array.isArray(graph)) {
      for (const node of graph) {
        if (
          node !== null &&
          typeof node === "object" &&
          (node as Record<string, unknown>)["@type"] === "JobPosting"
        ) {
          return factsFromJobPosting(node as Record<string, unknown>);
        }
      }
    }
  }
  return null;
}

function factsFromJobPosting(record: Record<string, unknown>): JobPostingFacts {
  return {
    description: htmlToText(readString(record.description)),
    baseSalary: readBaseSalary(record.baseSalary),
    employmentType: readEmploymentType(record.employmentType),
    skills: readStringArray(record.skills),
    educationRequirements: readEducation(record.educationRequirements),
    experienceMonths: readExperienceMonths(record.experienceRequirements),
  };
}

/**
 * schema.org: { currency, value: { minValue, maxValue, unitText } }; a flat
 * { currency, minValue, maxValue } shape rides too (both appear in the
 * wild). The spike's capture pins the real one (lesson 6).
 */
function readBaseSalary(value: unknown): JobPostingFacts["baseSalary"] {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const nestedValue: unknown = record.value;
  const nested: Record<string, unknown> | null =
    nestedValue !== null && typeof nestedValue === "object" && !Array.isArray(nestedValue)
      ? (nestedValue as Record<string, unknown>)
      : null;
  const field = (key: string): unknown =>
    record[key] ?? (nested !== null ? nested[key] : undefined);
  const min = readNumber(field("minValue"));
  const max = readNumber(field("maxValue"));
  const currency = readNonEmpty(field("currency"));
  const unitText = readNonEmpty(field("unitText"));
  if (min === null && max === null && currency === null && unitText === null) return null;
  return { min, max, currency, unitText };
}

function readEmploymentType(value: unknown): string | null {
  if (typeof value === "string") return readNonEmpty(value);
  if (Array.isArray(value)) {
    const parts = value
      .map((part) => readNonEmpty(part))
      .filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(", ") : null;
  }
  return null;
}

function readStringArray(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = readNonEmpty(value);
    return trimmed === null ? [] : [trimmed];
  }
  if (Array.isArray(value)) {
    return value.map((part) => readNonEmpty(part)).filter((part): part is string => part !== null);
  }
  return [];
}

function readEducation(value: unknown): string | null {
  if (typeof value === "string") return readNonEmpty(value);
  if (value !== null && typeof value === "object") {
    return readNonEmpty((value as Record<string, unknown>).credentialCategory);
  }
  return null;
}

function readExperienceMonths(value: unknown): number | null {
  if (value === null || typeof value !== "object") return null;
  return readNumber((value as Record<string, unknown>).monthsOfExperience);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const HTML_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "—",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&ldquo;": "“",
  "&rdquo;": "”",
};

/**
 * Minimal HTML-to-text for the JSON-LD description: block-closing tags
 * break lines, tags strip, the common entities decode. Not a general HTML
 * parser — the JobPosting description is rich text and the judge needs
 * the words.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<\s*(br|\/p|\/li|\/div|\/h[1-6]|\/tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/gi, (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] ?? entity)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The description head length: the judge's context is bounded and the full
 * description can run thousands of words. A first-pass value, marked for
 * the post-launch retune (lesson 8: every precedent needed measured
 * revision after first live runs).
 */
export const DESCRIPTION_MAX_CHARS = 800;

/**
 * Build the text the judge reads: the card facts always, the detail-page
 * facts when the enrichment parsed them. The JSON-LD baseSalary wins over
 * the card salary (the detail page is the fresher structured source); a
 * missing JSON-LD block degrades the text to the card facts, never the
 * post's recency membership (D4).
 */
export function buildGlintsText(candidate: GlintsCandidate, facts: JobPostingFacts | null): string {
  const lines: string[] = [`${candidate.title} — ${candidate.company}`];
  const salary = renderSalary(facts, candidate.salary);
  lines.push(
    candidate.city === null ? `Salary: ${salary}` : `${candidate.city} · Salary: ${salary}`,
  );
  if (facts !== null) {
    const meta: string[] = [];
    if (facts.employmentType !== null) meta.push(`Employment: ${facts.employmentType}`);
    if (facts.experienceMonths !== null) meta.push(`Experience: ${facts.experienceMonths} months`);
    if (facts.educationRequirements !== null)
      meta.push(`Education: ${facts.educationRequirements}`);
    if (meta.length > 0) lines.push(meta.join(" · "));
    if (facts.skills.length > 0) lines.push(`Skills: ${facts.skills.join(", ")}`);
    const head = facts.description.slice(0, DESCRIPTION_MAX_CHARS).trim();
    if (head.length > 0) {
      lines.push(
        facts.description.length > DESCRIPTION_MAX_CHARS
          ? `Requirements: ${head}…`
          : `Requirements: ${head}`,
      );
    }
  }
  return lines.join("\n");
}

/** "Rp 5000000-7000000/bulan" — raw amounts as served; the compact "juta"
 *  rendering waits for the spike's verified unit (lesson 8). */
function renderSalary(facts: JobPostingFacts | null, card: GlintsSalary | null): string {
  const amount = facts?.baseSalary ?? null;
  if (amount !== null) {
    const range = renderRange(amount.min, amount.max);
    if (range !== null)
      return `${renderCurrency(amount.currency)}${range}${renderUnit(amount.unitText)}`;
  }
  if (card !== null) {
    const range = renderRange(card.minAmount, card.maxAmount);
    if (range !== null) return `${renderCurrency(card.currency)}${range}`;
  }
  return "Not Disclosed";
}

function renderRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${min}-${max}`;
  if (min !== null) return `${min}`;
  if (max !== null) return `${max}`;
  return null;
}

function renderCurrency(currency: string | null): string {
  if (currency === "IDR") return "Rp ";
  return currency === null ? "" : `${currency} `;
}

/** The JSON-LD unitText is the verified unit field (MONTH/YEAR); the card's
 *  salaryMode values are unverified pre-spike and render without a suffix. */
function renderUnit(unitText: string | null): string {
  if (unitText === "MONTH") return "/bulan";
  if (unitText === "YEAR") return "/tahun";
  return "";
}

/**
 * Mint one Post from an enriched candidate. The surface stamp is NOT set
 * here — the orchestration stamps at slot write (the stamp-at-slot-write
 * precedent), so the parser stays pure.
 */
export function mintGlintsPost(candidate: GlintsCandidate, text: string): Post {
  return {
    platform: "glints",
    id: candidate.id,
    text,
    author: candidate.company,
    permalink: buildDetailUrl(candidate.id),
    timestamp: candidate.createdAt,
  };
}

/** The slugless detail URL — the search payload carries no slug, only the id. */
export function buildDetailUrl(id: string): string {
  return `${DETAIL_URL_PREFIX}/${id}`;
}

```

### src/glints-capture.ts — NEW

```typescript
/**
 * The Glints raw-body capture sink (design 2026-12-05, Slice 3; the
 * capture-first precondition, lesson 6 — the harness ships WITH the
 * fetcher): every body the hosted walk acquires — one searchJobsV3
 * response per surface (the evaluate arm OR the explore-capture
 * fallback arm) and each enriched detail-page document — lands as ONE
 * atomic JSON file under
 * captures/<UTC session stamp>/<padded ordinal>-<keyword-slug>.json so
 * scripts/replay-glints.ts can re-run the parsers offline.
 *
 * Mirrors src/linkedin-capture.ts (D8: the mirrored pair — the repo
 * duplicates rather than generalizes; the LinkedIn sink is
 * LinkedIn-shaped, this one is Glints-shaped). The deliberate
 * divergences from the LinkedIn envelope, all forced by the hosted
 * walk's own call shape:
 * - `kind` replaces `matched`. The LinkedIn listener flags
 *   regex-matched bodies amid the SSR firehose; the glints walk ISSUES
 *   its own calls, so there is no matched-vs-diagnostic arm to flag —
 *   and the replay must pick between the two parsers (parseSearchJobs
 *   over "search"/"fallback", parseJobPosting over "detail"), so the
 *   parser discriminator belongs on the record itself. The matched-
 *   arm-only fields (received, minted, fresh) have no analog for the
 *   same reason and are simply absent.
 * - "fallback" is its own kind, not a boolean: a body the
 *   explore-capture arm captured is the one deliberate robots
 *   departure (D2), leg-visible in the capture too, so an offline
 *   replay of a challenge event can tell the departure arm's bodies
 *   from the steady state's.
 *
 * Contract, in order (the LinkedIn shape):
 * - The sink WRITES; it never decides policy. A failed write rejects
 *   with the target named (the writeStateAtomic shape) — the walk's
 *   captureOnce call owns the failure policy.
 * - captureOnce is the fire-and-forget seam the walk arms use: a sink
 *   rejection NEVER rejects the walk. The first failure per walk warns
 *   once (the one-alarm-per-episode discipline, scaled down to a log
 *   line); later failures stay quiet.
 * - The session stamp mints LAZILY on the first capture, so a walk
 *   whose calls fire no bodies creates no directory at all.
 *
 * Root: the captures tree is shared with the LinkedIn sink (the
 * .gitignore line covers both) and the one-writing-leg-per-checkout
 * invariant holds by construction — the PC leg runs from its dedicated
 * clone, the hosted glints walk runs on the Actions runner (fresh tree
 * every tick; the probe workflow uploads the session as an artifact)
 * or a local npm start — so the two sinks' session stamps never share
 * a directory.
 *
 * Testability: the sink is a plain injectable closure — the offline
 * suite passes a tmp root (mkdtemp); production builds it once per
 * walk. A sink-less walk captures nothing, so npm test never writes
 * into the repo.
 */
import { mkdir, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stateTempPath } from "./state.js";

/**
 * The captures root, shared with the LinkedIn sink (both write
 * captures/<stamp>/; see the module header's
 * one-writing-leg-per-checkout invariant). Gitignored scratch, NOT
 * committed state: the one-writer-per-file doctrine does not apply —
 * the hosted run's captures are ephemeral on the runner, and the probe
 * workflow uploads the session as an artifact for offline replay.
 */
const GLINTS_CAPTURES_ROOT = "captures";

/** Envelope schema for one captured body. Bumped on a shape change. */
export const CAPTURE_SCHEMA_VERSION = 1;

/**
 * Retention for the captures root: after each write the sink prunes
 * session-stamp directories beyond the newest N. PRE-SPIKE ESTIMATE
 * (design 2026-12-05, marked for the post-launch retune — lesson 8):
 * a hosted tick writes one small body per surface (a 30-job GraphQL
 * page is a few KB) plus up to ENRICHMENT_CAP detail pages (~850 KB
 * each, the design's Performance note) — roughly 14 MB per tick at the
 * 6-surface, 16-enrichment planning shape. The hosted runner's tree is
 * fresh every tick, so retention only binds local npm start runs
 * (keep-20 is about 280 MB steady state); GLINTS_CAPTURE=off is the
 * disk-pressure escape.
 */
export const CAPTURE_KEEP_SESSIONS = 20;

/**
 * Outlier bound for one captured body (the N051 mirror). A detail page
 * is ~850 KB and a GraphQL search page a few KB, so 8 MB skips only the
 * rare outlier — a body that would dominate the session's bytes on its
 * own. Measured in UTF-8 BYTES, not String.length: length counts UTF-16
 * code units, so a body of multi-byte characters under-reports by up
 * to 4x. The guard SKIPS the write; it never truncates — the replay
 * reads verbatim bodies, and the round-trip pin deep-equals the parsed
 * record, so a truncated body would fail it.
 */
export const CAPTURE_MAX_BODY_BYTES = 8 * 1024 * 1024;

/** Session-stamp directory shape (sessionStamp's output). */
const SESSION_DIR_RE = /^\d{8}T\d{6}Z$/;

/**
 * The metadata envelope INSIDE each capture file: the walk's facts at
 * the moment the body landed. `url` is FULL — the GraphQL endpoint for
 * search/fallback bodies, the detail-page URL for detail bodies.
 */
export interface GlintsCaptureRecord {
  /** Envelope version (CAPTURE_SCHEMA_VERSION). */
  schemaVersion: number;
  /** ISO instant of the capture (the injected walk clock). */
  capturedAt: string;
  /** The walk label, "glints/<value>" — the value is the slug material. */
  label: string;
  /** 1-based per-walk ordinal, incremented synchronously at the call site. */
  ordinal: number;
  /** Which parser the replay runs over the body (see the module header). */
  kind: "search" | "fallback" | "detail";
  /** FULL response URL: the GraphQL endpoint (search/fallback) or the detail page (detail). */
  url: string;
  /** HTTP status the call returned (the detail pages ride a 200 or fail the walk). */
  status: number;
  /** The verbatim response body (JSON for search/fallback, HTML for detail). */
  body: string;
}

/**
 * The sink seam the walk receives. A sink MAY reject — captureOnce
 * turns that into the warn-once policy; it must never be awaited by
 * the walk.
 */
export type GlintsCaptureSink = (record: GlintsCaptureRecord) => Promise<void>;

/**
 * Warn-once state for one walk arm: the page-local unit that owns the
 * call. Created per walk/enricher invocation.
 */
export interface GlintsCaptureWarnState {
  warned: boolean;
}

/**
 * UTC session stamp for the captures directory: 2026-12-06T03:10:00.000Z
 * reads 20261206T031000Z — Windows-safe (no colon), sorts lexically.
 */
export function sessionStamp(now: () => number = Date.now): string {
  return new Date(now())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * Filename slug from a walk label's VALUE: the "glints/" prefix is
 * stripped first, then lowercase, non-alphanumeric runs fold to one
 * hyphen, trimmed, capped at 40 chars (re-trimmed), empty -> "surface".
 * A value like "react jakarta" reads "react-jakarta"; the reserved
 * main-board value "all" (D6) reads "all"; a degenerate value (pure
 * emoji sanitizes to nothing) reads "surface" — reachable and
 * collision-safe, because the padded ordinal keeps names unique within
 * the session stamp.
 */
export function surfaceSlug(label: string): string {
  const keyword = label.startsWith("glints/") ? label.slice("glints/".length) : label;
  const slug = keyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug.length > 0 ? slug : "surface";
}

/**
 * The production sink: atomic whole-file writes (sibling temp via
 * stateTempPath + rename, the writeStateAtomic shape) under
 * <root>/<session stamp>/<padded ordinal>-<slug>.json. The ordinal
 * pads to 3 digits so lexical order IS arrival order past 10 files.
 * The session stamp mints on the FIRST capture — a body-less walk
 * creates no directory. After every successful write the sink prunes
 * session-stamp directories beyond the newest CAPTURE_KEEP_SESSIONS —
 * best-effort; a failed prune never fails the capture that just
 * landed. A failed write cleans the temp file and rejects naming the
 * target; captureOnce owns the warn policy.
 */
export function makeGlintsCaptureSink(
  root: string = GLINTS_CAPTURES_ROOT,
  now: () => number = Date.now,
  // Testability (the best-effort-prune pin): inject a throwing readdir
  // to prove a failed prune never fails the capture that just landed —
  // the ESM namespace cannot be monkey-patched (non-configurable
  // properties).
  readdirFn: (path: string) => Promise<string[]> = readdir,
  // The N088 mirror: GLINTS_CAPTURE=off disables capture writing (the
  // operator's disk-pressure escape). Bare opt-in env read —
  // deliberately NOT an ENV_NAMES member (the sink is an injectable
  // closure; the documented default is capture ON).
  env: Record<string, string | undefined> = process.env,
): GlintsCaptureSink {
  if (env.GLINTS_CAPTURE === "off") {
    return async () => {};
  }
  let session: string | undefined;
  let skippedWarned = false;
  return async (record: GlintsCaptureRecord): Promise<void> => {
    // The bound runs BEFORE the lazy session stamp and before mkdir: a
    // fully-skipped walk creates no directory at all, and an over-bound
    // body costs one byteLength call. One warn per sink (the
    // captureOnce policy): a walk whose every body is an outlier must
    // not spam the log.
    const bodyBytes = Buffer.byteLength(record.body, "utf8");
    if (bodyBytes > CAPTURE_MAX_BODY_BYTES) {
      if (!skippedWarned) {
        skippedWarned = true;
        console.warn(
          `glints-capture: skipped ${record.label} body ${record.ordinal} — ${bodyBytes} bytes exceeds the ${CAPTURE_MAX_BODY_BYTES}-byte bound (further skips stay quiet)`,
        );
      }
      return;
    }
    session ??= sessionStamp(now);
    const dir = join(root, session);
    const target = join(
      dir,
      `${String(record.ordinal).padStart(3, "0")}-${surfaceSlug(record.label)}.json`,
    );
    const tempPath = stateTempPath(dir, now());
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(tempPath, `${JSON.stringify(record)}\n`, "utf8");
      await rename(tempPath, target);
    } catch (error) {
      try {
        await unlink(tempPath);
      } catch {
        // Best-effort temp cleanup (the writeStateAtomic arm)
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`glints-capture: atomic write failed for ${target}: ${message}`);
    }
    // Retention: keep only the newest CAPTURE_KEEP_SESSIONS session
    // stamps. A failed prune NEVER fails the capture — the write
    // already landed (the best-effort temp-cleanup idiom); the next
    // successful prune cleans up.
    try {
      const stale = (await readdirFn(root))
        .filter((name) => SESSION_DIR_RE.test(name))
        .sort()
        .slice(0, -CAPTURE_KEEP_SESSIONS);
      for (const name of stale) {
        await rm(join(root, name), { recursive: true, force: true });
      }
    } catch {
      // best-effort: never converts a landed capture into a sink failure
    }
  };
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy:
 * the sink's rejection NEVER propagates (the walk arms' catches stay
 * the only swallows in the walk). The first rejection warns once
 * naming the error; later rejections stay quiet — a persistently
 * broken sink must not spam every body, and a fully silent sink would
 * void the capture precondition invisibly (the replay would find
 * nothing).
 */
export function captureOnce(
  sink: GlintsCaptureSink,
  record: GlintsCaptureRecord,
  state: GlintsCaptureWarnState,
): void {
  void sink(record).catch((error: unknown) => {
    if (state.warned) return;
    state.warned = true;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `glints-capture: sink failed (first this walk; further failures stay quiet) — ${message}`,
    );
  });
}
```

### src/glints-enrich.ts — NEW

```typescript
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
  type GlintsCaptureSink,
  type GlintsCaptureWarnState,
  captureOnce,
} from "./glints-capture.js";
import {
  type GlintsCandidate,
  buildDetailUrl,
  buildGlintsText,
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
  /** The minted posts, newest-first, at most the cap. Capped-out candidates
   *  are ABSENT (the under-return contract). Unstamped — the orchestration
   *  stamps at slot write. */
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
  const selected = selectEnrichmentCandidates(candidates, cap);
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
  console.log(
    `fetch: ${label} OK — ${posts.length}/${candidateCount} candidate(s) enriched, ${withFactsCount} with detail facts, ${faultedCount} faulted`,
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
```

### src/glints-leg.ts — NEW

```typescript
/**
 * The Glints leg's committed episode state (design 2026-12-05, Slice 5;
 * D5): state/glints-leg.json is the one cross-run memory a hosted leg can
 * carry. The hosted runner is a fresh VM every 10 minutes, so the PC leg's
 * leg-dead marker precedent — a gitignored repo-local flag — cannot
 * survive between ticks; committed state is the only memory that does.
 *
 * The envelope is minimal and byte-stable (the judge-health doctrine):
 * { version, blockedEpisodeOpen } with NO timestamp and NO staleness
 * bound. The bit opens when the anonymous walk is BLOCKED (a Cloudflare
 * challenge — the persistent death, D11) and closes on the first ok walk;
 * a faulted walk (every surface faulted without a challenge — the
 * schema-break signature) leaves the bit untouched: faulted is alarm-free
 * (the LinkedIn all-faulted precedent — a tagged no-op), and an episode
 * ends only on a recovery, never on a different failure. The change-gated
 * flush keeps the file byte-identical across no-op ticks, so a healthy
 * leg mints no commit.
 *
 * The alarm gate (the judge-health discipline): the caller reads the
 * PRE-WRITE snapshot, walks, and only then flushes — so an open bit read
 * BEFORE the flush means a previous tick already alarmed. One alarm per
 * episode. The alarm itself lives in src/email.ts
 * (sendGlintsBlockedAlarm); this module never imports it — the
 * orchestration (src/fetch-glints.ts, Slice 7) composes the read, the
 * gate, the send, and the flush, in that order: send-then-flush
 * (notify-before-persist, the repo's convention). That order is a
 * deliberate divergence from the exhaustion path, which flushes BEFORE
 * sending (src/index.ts:126-135 — that run is dying and the flush must
 * beat the exit; this leg degrades and continues, so the alarm fires
 * first). The flush stays UNCONDITIONAL: a failed send still opens the
 * bit and the episode's alarm is lost — the judge-health accepted cost
 * (the N063 mark-on-success discipline would push send policy into this
 * state module; D5 names the judge-health discipline, so the
 * unconditional flush stands).
 *
 * One writer (the watch run's fetch stage), atomic via the state.ts idiom
 * (stateTempPath + temp/rename); the watch.yml Commit state step commits
 * the file back beside state/judge-health.json, and
 * scripts/commit-state-rebase.sh's conflict-skip set carries it. This is
 * the repo's 7th state writer — the first hosted leg to carry an episode
 * marker in committed state.
 *
 * D11's vocabulary rides GlintsLegStatus (ok | blocked | faulted);
 * "absent" is NOT a file state — zero configured glints surfaces means
 * the orchestration never reads or writes this file at all (no leg line,
 * the linkedin arm precedent).
 */
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { GLINTS_LEG_PATH } from "./config.js";
import { stateTempPath } from "./state.js";

/** Envelope version; bump on a shape change, keep the reader tolerant. */
const LEG_VERSION = 1;

/**
 * The hosted Glints leg's status for one tick (D11): ok (the walk
 * returned, including the zero-post case), blocked (a Cloudflare
 * challenge signal — the API 403-with-challenge or a challenged
 * navigation), faulted (every surface faulted without a challenge — the
 * schema-break signature).
 */
export type GlintsLegStatus = "ok" | "blocked" | "faulted";

/**
 * The leg state for the heartbeat/digest lines (D11, the LegLine shape):
 * rides HeartbeatStats.glintsLeg (Slice 8) and the digest riders.
 * "absent" renders as NO line — zero configured surfaces means the
 * orchestration never builds one.
 */
export interface GlintsLegLine {
  status: GlintsLegStatus;
  /** Count/reason detail for the log and email lines. */
  detail?: string;
}

/**
 * The committed file shape: byte-stable (no timestamps), one bit. The
 * hosted run is a fresh VM every tick, so the bit is the only cross-run
 * memory the alarm gate has.
 */
export interface GlintsLegFile {
  version: number;
  /** True while a blocked-episode alarm has fired and no ok walk cleared it. */
  blockedEpisodeOpen: boolean;
}

/**
 * Read the leg file. Never throws (the degrade doctrine, the
 * loadAccountHealth shape): an absent file is the normal healthy state
 * and reads QUIET; an unreadable, non-object, unknown-version, or
 * malformed-envelope file warns ONCE naming the file and reads as
 * absent — missing data IS the good state.
 */
export async function loadGlintsLeg(
  filePath: string = GLINTS_LEG_PATH,
): Promise<GlintsLegFile | undefined> {
  let parsed: GlintsLegFile | undefined;
  try {
    const json: unknown = JSON.parse(await readFile(filePath, "utf8"));
    if (json === null || typeof json !== "object" || Array.isArray(json)) {
      console.warn(`glints: ${filePath} is not a JSON object — treating as absent`);
    } else {
      const envelope = json as Record<string, unknown>;
      if (envelope.version !== LEG_VERSION) {
        console.warn(
          `glints: ${filePath} unknown version ${String(envelope.version)} (expected ${LEG_VERSION}) — treating as absent`,
        );
      } else if (typeof envelope.blockedEpisodeOpen !== "boolean") {
        console.warn(
          `glints: ${filePath} carries a malformed blockedEpisodeOpen — treating as absent`,
        );
      } else {
        parsed = { version: LEG_VERSION, blockedEpisodeOpen: envelope.blockedEpisodeOpen };
      }
    }
  } catch (error) {
    const isEnoent =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "ENOENT";
    if (!isEnoent) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`glints: ${filePath} unreadable (${message}) — treating as absent`);
    }
  }
  return parsed;
}

/**
 * Write the leg envelope atomically (sibling unique temp + rename, the
 * writeStateAtomic shape): a crashed run never leaves a partial file.
 * Throws fail-visible — the flush wrapper owns the best-effort policy.
 */
export async function writeGlintsLegAtomic(
  file: GlintsLegFile,
  filePath: string = GLINTS_LEG_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const dir = dirname(filePath);
  const tempPath = stateTempPath(dir, now());
  const jsonContent = `${JSON.stringify(file, null, 2)}\n`;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tempPath, jsonContent, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch {
      // Best-effort cleanup of temp file
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`glints: atomic write failed for ${filePath}: ${message}`);
  }
}

/**
 * The pure next-state (the nextHealthFile shape): ok closes the episode
 * (the only recovery), blocked opens it, faulted keeps whatever stood —
 * a different failure is not a recovery (the LinkedIn all-faulted
 * precedent: alarm-free, episode-preserving). Nothing touches disk.
 */
export function nextGlintsLegFile(
  base: GlintsLegFile | undefined,
  status: GlintsLegStatus,
): GlintsLegFile {
  const blockedEpisodeOpen =
    status === "blocked" ? true : status === "ok" ? false : (base?.blockedEpisodeOpen ?? false);
  return { version: LEG_VERSION, blockedEpisodeOpen };
}

/** Canonical serialization: the semantic-change comparison key. */
function canonicalLegJson(file: GlintsLegFile): string {
  return JSON.stringify({ version: file.version, blockedEpisodeOpen: file.blockedEpisodeOpen });
}

/** A parsed value the flush can canonicalize: right version, boolean bit. */
function isUsableEnvelope(
  value: unknown,
): value is { version: unknown; blockedEpisodeOpen: unknown } {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.version === LEG_VERSION && typeof record.blockedEpisodeOpen === "boolean";
}

/**
 * Flush the next envelope ONLY on semantic change (the flushHealthIfChanged
 * shape): the committed file must stay byte-identical on no-op ticks or
 * every 10-minute run mints a commit. The current file is canonicalized
 * tolerantly — an absent, unreadable, or unusable current file compares as
 * "different" so the write repairs it. Best-effort BY CONTRACT: never
 * throws — any fault warns once and returns false, so a broken state dir
 * cannot fail an otherwise green run (the degrade doctrine for a hosted
 * leg). Returns true when a write happened.
 */
export async function flushGlintsLeg(
  next: GlintsLegFile,
  filePath: string = GLINTS_LEG_PATH,
): Promise<boolean> {
  try {
    let current: string | undefined;
    try {
      const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
      if (isUsableEnvelope(parsed)) {
        current = canonicalLegJson({
          version: LEG_VERSION,
          blockedEpisodeOpen: parsed.blockedEpisodeOpen === true,
        });
      }
    } catch {
      // absent or unreadable: nothing comparable — the write proceeds and repairs
    }
    if (current !== undefined && current === canonicalLegJson(next)) {
      return false;
    }
    await writeGlintsLegAtomic(next, filePath);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`glints: ${filePath} flush failed — ${message}`);
    return false;
  }
}

/**
 * True when this blocked leg deserves an alarm: the episode bit was NOT
 * already open. Reads the PRE-WALK/PRE-FLUSH snapshot — the caller flushes
 * (which opens the bit) after alarming, so a post-flush read would
 * suppress every alarm. An undefined file (absent, unreadable, first-ever
 * run) reads as alarm-due: fail-visible — a duplicate alarm costs one
 * email, a suppressed alarm costs the outage (the episodeAlarmDue
 * discipline).
 */
export function glintsEpisodeAlarmDue(file: GlintsLegFile | undefined): boolean {
  return file?.blockedEpisodeOpen !== true;
}
```
### src/glints-walk.ts — NEW

```typescript
import type { GlintsSurface } from "./config-file.js";
import type { ContextLike, PageLike } from "./fetch-threads.js";
import {
  CAPTURE_SCHEMA_VERSION,
  type GlintsCaptureSink,
  type GlintsCaptureWarnState,
  captureOnce,
} from "./glints-capture.js";
import type { GlintsPacingGate } from "./glints-enrich.js";
import {
  GLINTS_GRAPHQL_URL,
  type GlintsCandidate,
  SEARCH_JOBS_OPERATION,
  SEARCH_JOBS_QUERY,
  buildSearchJobsVariables,
  parseSearchJobs,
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
export function buildSearchRequestBody(surface: GlintsSurface): string {
  return JSON.stringify({
    operationName: SEARCH_JOBS_OPERATION,
    query: SEARCH_JOBS_QUERY,
    variables: buildSearchJobsVariables(surface),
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
): Promise<GlintsCandidate[]> {
  const label = deps.label ?? `glints/${surface.value}`;
  const captureSink = deps.captureSink;
  const captureOrdinal = deps.captureOrdinal;
  const nowFn = deps.nowFn ?? Date.now;
  const captureWarn: GlintsCaptureWarnState = { warned: false };

  // The primary arm: one paced same-origin POST from the origin page.
  await deps.gate.wait();
  const primary = await evaluateSearchJobs(originPage, surface);
  if (primary.kind === "responded" && captureSink !== undefined) {
    captureOrdinal.value += 1;
    captureOnce(
      captureSink,
      {
        schemaVersion: CAPTURE_SCHEMA_VERSION,
        capturedAt: new Date(nowFn()).toISOString(),
        label,
        ordinal: captureOrdinal.value,
        kind: "search",
        url: GLINTS_GRAPHQL_URL,
        status: primary.status,
        body: primary.body,
      },
      captureWarn,
    );
  }
  if (primary.kind === "faulted") {
    throw new Error(`glints-walk: ${label} evaluate fault — ${primary.reason}`);
  }
  if (primary.status === 403) {
    console.warn(
      `fetch: ${label} CHALLENGED — HTTP 403 from the GraphQL endpoint; engaging the explore-capture fallback (the robots departure)`,
    );
    return captureSearchFromExplore(context, surface, label, deps, captureWarn);
  }
  if (primary.status !== 200) {
    throw new Error(`glints-walk: ${label} evaluate fault — HTTP ${primary.status}`);
  }
  const parsed = parseSearchJobs(primary.body);
  if (parsed.kind === "shapeFault") {
    throw shapeFaultError(label, parsed.excerpt);
  }
  console.log(`fetch: ${label} OK — ${parsed.candidates.length} candidate(s) via evaluate`);
  return parsed.candidates;
}

/**
 * Issue the surface's searchJobsV3 POST from inside the origin page (D2's
 * primary arm). A thrown or shapeless result is a plain fault — never a
 * throw past this helper.
 */
async function evaluateSearchJobs(
  page: PageLike,
  surface: GlintsSurface,
): Promise<EvaluateOutcome> {
  const script = buildSearchEvaluateScript(buildSearchRequestBody(surface));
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
```

### tests/glints-walk.test.ts — NEW

```typescript
/**
 * Offline suite for the Glints surface walk (design 2026-12-05, Slice 6):
 * the explore-URL builder (the keyword query + the reserved "all" shape),
 * the evaluate body/script builders (the same-origin POST payload), the
 * evaluate arm (the candidate parse, empty-is-success, the shape fault,
 * the plain faults, the capture record), the explore-capture fallback arm
 * (the challenge recovery, the liveness window, the challenge-standing
 * outcomes, the graphql-op filter, the page teardown), the tagged errors,
 * and the pacing seam (D7).
 *
 * Zero Playwright: ContextLike rides the fetch-threads.ts seam and every
 * page is a scripted double — the origin page answers the evaluate call,
 * and the fallback page's goto fires the scripted XHRs into the listener
 * the walk attaches BEFORE the navigation (the fetch-threads XHR-capture
 * idiom). Zero repo writes: the capture sink is a recording closure; no
 * sink path ever touches disk.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { GlintsSurface } from "../src/config-file.js";
import type { ContextLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import { CAPTURE_SCHEMA_VERSION, type GlintsCaptureRecord } from "../src/glints-capture.js";
import type { GlintsPacingGate } from "../src/glints-enrich.js";
import {
  GLINTS_GRAPHQL_URL,
  SEARCH_JOBS_QUERY,
  buildSearchJobsVariables,
} from "../src/glints-parser.js";
import {
  FALLBACK_LIVENESS_MS,
  GLINTS_ORIGIN_URL,
  type GlintsAllFaulted,
  type GlintsBlocked,
  type WalkGlintsDeps,
  buildExploreUrl,
  buildSearchEvaluateScript,
  buildSearchRequestBody,
  glintsAllFaulted,
  glintsBlocked,
  isGlintsAllFaulted,
  isGlintsBlocked,
  walkGlintsSurface,
} from "../src/glints-walk.js";

const here = dirname(fileURLToPath(import.meta.url));
const searchResponse = readFileSync(join(here, "fixture", "glints-search-response.json"), "utf8");

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The fixture's candidate ids (cross-slice consistent with the parser suite). */
const CANDIDATE_IDS = [
  "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
  "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f",
  "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9",
];

const keyword = (value: string): GlintsSurface => ({ type: "glints", value });

/** One synthesized search body around a jobsInPage array (the parser suite's harness). */
const searchBody = (jobs: unknown[]): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore: false } } });

/** One evaluate result the origin page answers with: a pair, a throw, or nothing. */
type EvaluateResult = { status: number; body: string } | { error: Error } | null;

/**
 * One scripted PageLike double: the origin page answers the evaluate call
 * with the scripted result; the fallback page's goto fires the scripted
 * XHRs at the listener the walk attached BEFORE the navigation (the
 * page's own request machinery, simulated).
 */
class FakePage implements PageLike {
  public closed = false;
  public readonly evaluateScripts: string[] = [];
  public readonly gotoUrls: string[] = [];
  private readonly evaluateResult: EvaluateResult;
  private readonly xhrs: readonly ResponseLike[];
  private readonly gotoError: Error | undefined;
  private listener: ((response: ResponseLike) => void) | undefined;
  constructor(
    evaluateResult: EvaluateResult,
    xhrs: readonly ResponseLike[] = [],
    gotoError?: Error,
  ) {
    this.evaluateResult = evaluateResult;
    this.xhrs = xhrs;
    this.gotoError = gotoError;
  }
  async goto(
    url: string,
    _options?: { waitUntil: "domcontentloaded"; timeout: number },
  ): Promise<unknown> {
    this.gotoUrls.push(url);
    if (this.gotoError !== undefined) throw this.gotoError;
    // The page's own XHRs fire during the load — the listener the walk
    // attached BEFORE the navigation receives them here (the fallback arm).
    for (const response of this.xhrs) this.listener?.(response);
    return undefined;
  }
  on(event: "response", listener: (response: ResponseLike) => void): void {
    if (event === "response") this.listener = listener;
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
    return "";
  }
  locator(): never {
    throw new Error("locator: the walk never queries the DOM");
  }
  async waitForTimeout(): Promise<void> {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

/** A scripted ContextLike: newPage() hands out the queued fallback pages in order. */
class FakeContext implements ContextLike {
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
  async close(): Promise<void> {}
}

/** One page-owned XHR the fallback page fires at its target endpoint. */
const xhr = (status: number, body: string): ResponseLike => ({
  url: () => GLINTS_GRAPHQL_URL,
  status: () => status,
  text: async () => body,
});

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

/** The harness: the origin page, the fallback page, the deps, and the doubles' oracles. */
interface WalkHarness {
  context: FakeContext;
  originPage: FakePage;
  deps: WalkGlintsDeps;
  gate: GlintsPacingGate & { calls: number };
  records: GlintsCaptureRecord[];
}

const harness = (
  overrides: {
    originEvaluate?: EvaluateResult | null;
    fallbackXhrs?: readonly ResponseLike[];
    fallbackGotoError?: Error;
    deps?: Partial<WalkGlintsDeps>;
  } = {},
): WalkHarness => {
  const gate = countingGate();
  const records: GlintsCaptureRecord[] = [];
  // `??` would swallow an explicit null (the "no result" evaluate case) —
  // only an UNSET override takes the default.
  const originEvaluate: EvaluateResult =
    overrides.originEvaluate !== undefined
      ? overrides.originEvaluate
      : { status: 200, body: searchResponse };
  const originPage = new FakePage(originEvaluate);
  const fallbackPage =
    overrides.fallbackGotoError !== undefined
      ? new FakePage(null, [], overrides.fallbackGotoError)
      : new FakePage(null, overrides.fallbackXhrs ?? []);
  const context = new FakeContext([fallbackPage]);
  const deps: WalkGlintsDeps = {
    gate,
    captureSink: async (record: GlintsCaptureRecord) => {
      records.push(record);
    },
    captureOrdinal: { value: 0 },
    nowFn: () => NOW,
    ...overrides.deps,
  };
  return { context, originPage, deps, gate, records };
};

describe("buildExploreUrl", () => {
  it("builds the keyword explore URL: the encoded keyword plus the LATEST sort (the robots departure)", () => {
    assert.equal(
      buildExploreUrl(keyword("react jakarta")),
      "https://glints.com/id/opportunities/jobs/explore?keyword=react%20jakarta&sortBy=LATEST",
    );
  });

  it("encodes special characters in the keyword", () => {
    assert.equal(
      buildExploreUrl(keyword("c++ / jakarta")),
      "https://glints.com/id/opportunities/jobs/explore?keyword=c%2B%2B%20%2F%20jakarta&sortBy=LATEST",
    );
  });

  it("drops the keyword for the reserved 'all' value (D6's main-board query)", () => {
    assert.equal(
      buildExploreUrl(keyword("all")),
      "https://glints.com/id/opportunities/jobs/explore?sortBy=LATEST",
    );
  });
});

describe("buildSearchRequestBody + buildSearchEvaluateScript", () => {
  it("builds the POST body: the operationName beside the query and the surface's variables", () => {
    assert.deepEqual(JSON.parse(buildSearchRequestBody(keyword("all"))), {
      operationName: "searchJobsV3",
      query: SEARCH_JOBS_QUERY,
      variables: buildSearchJobsVariables(keyword("all")),
    });
  });

  it("builds a same-origin POST script: the endpoint, the json content-type, the serialized body, the session cookies, the abort timeout", () => {
    const body = buildSearchRequestBody(keyword("react jakarta"));
    const script = buildSearchEvaluateScript(body);
    assert.ok(script.includes(`fetch(${JSON.stringify(GLINTS_GRAPHQL_URL)}`));
    assert.ok(script.includes('method: "POST"'));
    assert.ok(script.includes('"content-type": "application/json"'));
    assert.ok(script.includes(JSON.stringify(body)));
    assert.ok(script.includes('credentials: "include"'));
    assert.ok(script.includes("AbortSignal.timeout"));
  });
});

describe("walkGlintsSurface — the evaluate arm", () => {
  it("parses the search payload's candidates from the origin page's evaluate response", async () => {
    const { context, originPage, deps } = harness();
    const candidates = await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.deepEqual(
      candidates.map((candidate) => candidate.id),
      CANDIDATE_IDS,
    );
    assert.equal(originPage.evaluateScripts.length, 1);
    assert.equal(context.pages.length, 0); // no new page — the evaluate arm rides the origin page
  });

  it("treats an empty jobsInPage as success — zero candidates, never a fault (defb8af)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 200, body: searchBody([]) },
    });
    const candidates = await walkGlintsSurface(context, originPage, keyword("all"), deps);
    assert.deepEqual(candidates, []);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /OK —/.test(entry));
    assert.match(line ?? "", /fetch: glints\/all OK — 0 candidate\(s\) via evaluate/);
  });

  it("throws a plain fault naming the shape break when jobsInPage is missing (the schema-break signature)", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: {
        status: 200,
        body: JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }),
      },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta shape fault — data\.searchJobsV3\.jobsInPage missing/,
    );
  });

  it("throws a plain fault naming the HTTP status on a non-200 that is not the 403 challenge", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 500, body: "Internal Server Error" },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta evaluate fault — HTTP 500/,
    );
  });

  it("throws a plain fault when the evaluate call throws (the timeout/net-error signature)", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { error: new Error("net::ERR_TIMED_OUT") },
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /evaluate fault — the evaluate call threw — net::ERR_TIMED_OUT/,
    );
  });

  it("throws a plain fault when the evaluate call returns no {status, body} pair", async () => {
    const { context, originPage, deps } = harness({ originEvaluate: null });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /evaluate fault — the evaluate call returned no \{status, body\} pair/,
    );
  });

  it("captures the primary body: kind search, the GraphQL URL, the shared ordinal, the label", async () => {
    const { context, originPage, deps, records } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records.length, 1);
    assert.deepEqual(records[0], {
      schemaVersion: CAPTURE_SCHEMA_VERSION,
      capturedAt: new Date(NOW).toISOString(),
      label: "glints/react jakarta",
      ordinal: 1,
      kind: "search",
      url: GLINTS_GRAPHQL_URL,
      status: 200,
      body: searchResponse,
    });
  });

  it("the ordinal rides the SHARED counter — a walk-side base joins the sequence (the D7/D8 rule)", async () => {
    const { context, originPage, deps, records } = harness({
      deps: { captureOrdinal: { value: 41 } },
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records[0]?.ordinal, 42);
  });

  it("no sink captures nothing and the walk still returns the candidates", async () => {
    const { context, originPage, deps, records } = harness({ deps: { captureSink: undefined } });
    const candidates = await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records.length, 0);
    assert.equal(candidates.length, 3);
  });

  it("awaits the gate once for the primary call — the shared pacing seam (D7)", async () => {
    const { context, originPage, deps, gate } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(gate.calls, 1);
  });

  it("the label override rides the capture record", async () => {
    const { context, originPage, deps, records } = harness({ deps: { label: "glints/custom" } });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records[0]?.label, "glints/custom");
  });

  it("logs the OK line naming the candidate count and the arm (the one stable log oracle)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness();
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /OK —/.test(entry));
    assert.match(line ?? "", /fetch: glints\/react jakarta OK — 3 candidate\(s\) via evaluate/);
  });
});

describe("walkGlintsSurface — the explore-capture fallback arm", () => {
  it("recovers through the page's own XHR: the 403 challenge, then the fallback's 200 searchJobsV3 body", async () => {
    const { context, originPage, deps, gate } = harness({
      originEvaluate: { status: 403, body: "<html><title>Just a moment...</title></html>" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    const candidates = await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.deepEqual(
      candidates.map((candidate) => candidate.id),
      CANDIDATE_IDS,
    );
    assert.equal(gate.calls, 2); // the primary POST + the fallback navigation
    assert.equal(context.pages.length, 1); // one fallback page opened
    assert.ok(context.pages[0]?.closed); // ...and closed
    assert.equal(context.pages[0]?.gotoUrls[0], buildExploreUrl(keyword("react jakarta")));
    assert.ok(!originPage.closed); // the origin page is the orchestration's — never closed here
  });

  it("captures both bodies: the challenged primary (kind search) and the recovered fallback (kind fallback — the robots departure, leg-visible)", async () => {
    const { context, originPage, deps, records } = harness({
      originEvaluate: { status: 403, body: "<html>firewall</html>" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    assert.equal(records.length, 2);
    assert.equal(records[0]?.kind, "search");
    assert.equal(records[0]?.status, 403);
    assert.equal(records[0]?.ordinal, 1);
    assert.equal(records[1]?.kind, "fallback");
    assert.equal(records[1]?.status, 200);
    assert.equal(records[1]?.body, searchResponse);
    assert.equal(records[1]?.ordinal, 2); // the shared ordinal continues across the arms
  });

  it("throws GlintsBlocked when the page's own XHR answers 403 — the challenge stands", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(403, "<html>firewall</html>")],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          /HTTP 403 on the page's own searchJobsV3 XHR/,
        );
        return true;
      },
    );
  });

  it("throws GlintsBlocked when no searchJobsV3 XHR lands within the liveness window", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          new RegExp(`no searchJobsV3 XHR within the ${FALLBACK_LIVENESS_MS}ms liveness window`),
        );
        return true;
      },
    );
  });

  it("throws GlintsBlocked when the fallback navigation itself faulted — the challenge is the standing diagnosis", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackGotoError: new Error("net::ERR_TIMED_OUT"),
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      (error: unknown) => {
        assert.ok(isGlintsBlocked(error));
        assert.match(
          (error as GlintsBlocked).message,
          /the fallback navigation faulted — net::ERR_TIMED_OUT/,
        );
        return true;
      },
    );
  });

  it("ignores a 200 graphql body from a different operation — the window keeps waiting, the challenge stands", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, JSON.stringify({ data: { trackEvent: { ok: true } } }))],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /no searchJobsV3 XHR within the/,
    );
  });

  it("throws a plain fault when the fallback's 200 body shape-faults — the schema break overrides the challenge", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }))],
    });
    await assert.rejects(
      () => walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
      /glints-walk: glints\/react jakarta shape fault — data\.searchJobsV3\.jobsInPage missing/,
    );
  });

  it("the fallback page closes on every path — even when the walk throws", async () => {
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [],
    });
    await assert.rejects(() =>
      walkGlintsSurface(context, originPage, keyword("react jakarta"), deps),
    );
    assert.equal(context.pages.length, 1);
    assert.ok(context.pages[0]?.closed);
  });

  it("logs the fallback OK line naming the arm and the robots departure", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const { context, originPage, deps } = harness({
      originEvaluate: { status: 403, body: "challenge" },
      fallbackXhrs: [xhr(200, searchResponse)],
    });
    await walkGlintsSurface(context, originPage, keyword("react jakarta"), deps);
    const line = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((entry) => /via fallback/.test(entry));
    assert.match(
      line ?? "",
      /fetch: glints\/react jakarta OK — 3 candidate\(s\) via fallback \(the robots departure\)/,
    );
  });
});

describe("the tagged errors (the linkedin-context.ts idiom)", () => {
  it("glintsBlocked carries the name and the reason; the guard tells it from a plain Error", () => {
    const error = glintsBlocked("HTTP 403 — the firewall page");
    assert.equal(error.name, "GlintsBlocked");
    assert.equal(error.reason, "HTTP 403 — the firewall page");
    assert.match(error.message, /glints-walk: blocked — HTTP 403/);
    assert.ok(isGlintsBlocked(error));
    assert.ok(!isGlintsBlocked(new Error("plain")));
  });

  it("glintsAllFaulted carries the name and the faulted count; the guard tells it from GlintsBlocked", () => {
    const error = glintsAllFaulted(6);
    assert.equal(error.name, "GlintsAllFaulted");
    assert.equal(error.faulted, 6);
    assert.match(error.message, /all 6 surface\(s\) faulted — nothing fetched/);
    assert.ok(isGlintsAllFaulted(error));
    assert.ok(!isGlintsAllFaulted(glintsBlocked("x")));
  });
});

describe("module constants (the pre-spike planning values, lesson 8)", () => {
  it("pins the origin URL on the allowed main board (D2's one navigation per walk)", () => {
    assert.equal(GLINTS_ORIGIN_URL, "https://glints.com/id/lowongan-kerja");
  });

  it("pins the fallback liveness window", () => {
    assert.equal(FALLBACK_LIVENESS_MS, 30_000);
  });
});
```

### src/fetch-glints.ts — NEW

```typescript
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
import type { GlintsSurface } from "./config-file.js";
import { GLINTS_LEG_PATH } from "./config.js";
import { resolveEmailConfig, sendGlintsBlockedAlarm } from "./email.js";
import {
  type ContextFactory,
  type PageLike,
  type ResponseLike,
  chromiumContextFactory,
} from "./fetch-threads.js";
import { type GlintsCaptureSink, makeGlintsCaptureSink } from "./glints-capture.js";
import { type GlintsPacingGate, enrichGlintsCandidates } from "./glints-enrich.js";
import {
  type GlintsLegLine,
  type GlintsLegStatus,
  flushGlintsLeg,
  glintsEpisodeAlarmDue,
  loadGlintsLeg,
  nextGlintsLegFile,
} from "./glints-leg.js";
import type { GlintsCandidate } from "./glints-parser.js";
import {
  GLINTS_ORIGIN_URL,
  type GlintsAllFaulted,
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
}

/** The hosted glints leg's outcome (the PayloadRead shape, src/linkedin-payload.ts). */
export interface GlintsFetchResult {
  /** The stamped, enriched posts — newest-first, at most the cap (D4). Empty on blocked/faulted. */
  posts: Post[];
  /** The leg line (D11) for the heartbeat/digest riders; undefined ONLY on the zero-surface guard (no leg, no line — the linkedin arm precedent). */
  leg: GlintsLegLine | undefined;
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
  const contextFactory = deps.contextFactory ?? chromiumContextFactory;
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

  const context = await contextFactory();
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
          perSurface[index] = await walkGlintsSurface(context, originPage, surface, {
            gate,
            captureSink,
            captureOrdinal,
            nowFn: now,
            label,
          });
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
      for (const [index, surface] of surfaces.entries()) {
        const candidates = perSurface[index];
        if (candidates === undefined) continue;
        for (const candidate of candidates) {
          if (!firstSurfaceById.has(candidate.id)) firstSurfaceById.set(candidate.id, surface);
          merged.push(candidate);
        }
      }
      const enriched = await enrichGlintsCandidates(context, merged, {
        gate,
        captureSink,
        captureOrdinal,
        ...(enrichmentCap !== undefined ? { enrichmentCap } : {}),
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
      legDetail = `${walkedCount} surface(s) walked, ${posts.length} enriched of ${enriched.candidateCount} candidates`;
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
  return { posts, leg: { status, ...(legDetail !== undefined ? { detail: legDetail } : {}) } };
}
```

### scripts/probe-glints.ts — NEW

```typescript
/**
 * The Glints transport spike (design 2026-12-05, Slice 10; D9 — the
 * probe-linkedin shape).
 *
 * The gate before the first hosted glints run: one read-only walk over
 * the configured glints surfaces through the SAME function the pipeline
 * calls (src/fetch-glints.ts fetchGlintsPosts), so the spike proves the
 * exact transport the hosted leg will use — the anonymous browser
 * context, the origin navigation, the GraphQL POST past Cloudflare, the
 * detail-page JSON-LD, the parser.
 *
 * Read-only for TRACKED state (D9):
 * - the leg file lands in os.tmpdir() scratch — never
 *   state/glints-leg.json;
 * - the blocked alarm cannot send: the probe passes an empty env, so
 *   resolveEmailConfig throws inside the fetch's best-effort catch and
 *   degrades to one warn line (the episode bit still opens — in
 *   scratch);
 * - the captures DO land on disk (captures/<UTC stamp>/, gitignored
 *   scratch): they are the evidence the probe-glints workflow uploads,
 *   and scripts/replay-glints.ts reads them offline.
 *
 * Exit contract (the probe-linkedin idiom): 0 = the walk returned ok —
 * any post count, because an empty board is a working transport (the
 * defb8af rule); 1 = a named gate: BLOCKED (the Cloudflare challenge),
 * FAULTED (every surface faulted — the schema-break signature), FAILED
 * (anything else), or the local no-surfaces gate.
 *
 * The enrichment cap defaults to PROBE_ENRICHMENT_CAP (3): the spike
 * samples detail pages without burning the hosted walk's 16-page budget
 * (src/glints-enrich.ts ENRICHMENT_CAP).
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type GlintsSurface, type WatcherConfig, loadWatcherConfig } from "../src/config-file.js";
import { fetchGlintsPosts, isGlintsAllFaulted, isGlintsBlocked } from "../src/fetch-glints.js";
import type { ContextFactory } from "../src/fetch-threads.js";
import type { GlintsCaptureSink } from "../src/glints-capture.js";
import type { SleepFn } from "../src/sleep.js";

// --- ProbeNoSurfaces: the tagged-error idiom (probe-linkedin.ts:85-105) ---

const PROBE_NO_SURFACES = "ProbeNoSurfacesError";

/** Thrown when the config lists zero glints surfaces — nothing to spike. */
export interface ProbeNoSurfaces extends Error {
  name: string;
}

export function probeNoSurfaces(): ProbeNoSurfaces {
  const error = new Error(
    'probe: no glints surface in watcher.config.json — add one under "surfaces" with "type": "glints"',
  ) as ProbeNoSurfaces;
  error.name = PROBE_NO_SURFACES;
  return error;
}

export function isProbeNoSurfaces(error: unknown): error is ProbeNoSurfaces {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_NO_SURFACES
  );
}

/** The spike's detail-page sample size (the hosted cap is 16 — src/glints-enrich.ts). */
export const PROBE_ENRICHMENT_CAP = 3;

/** The leg file's scratch target: the probe never writes state/glints-leg.json (D9). */
export const PROBE_LEG_PATH = join(tmpdir(), "probe-glints-leg.json");

/**
 * The spike's options (the probe-linkedin ProbeDeps idiom): every knob
 * rides here with "Default: ..." JSDoc, defaults resolved once at the
 * top of runProbe.
 */
export interface ProbeDeps {
  /** Pre-resolved config. Default: loadWatcherConfig() — fail-visible. */
  config?: WatcherConfig;
  /** The leg file target. Default: PROBE_LEG_PATH — os.tmpdir() scratch, never the committed state file. */
  legPath?: string;
  /** Browser-context factory. Default: the shared anonymous chromium factory (src/fetch-threads.ts). */
  contextFactory?: ContextFactory;
  /**
   * Capture sink. Default: the PRODUCTION fs sink under captures/<UTC
   * session stamp>/ — the spike's evidence, uploaded by the probe-glints
   * workflow and replayed offline by scripts/replay-glints.ts. The
   * offline suite injects a recording closure in its walk-driving cases.
   */
  captureSink?: GlintsCaptureSink;
  /** The detail-page sample size. Default: PROBE_ENRICHMENT_CAP. */
  enrichmentCap?: number;
  /** Clock for the pacing gate, the capture stamps, and the elapsed report. Default: Date.now. */
  now?: () => number;
  /** Injectable sleep for the pacing gate. Default: the shared sleep seam (src/sleep.ts). */
  sleepFn?: SleepFn;
  /** Jitter draw for the pacing gate. Default: Math.random. */
  rng?: () => number;
}

/** What a passed spike reports to its caller (the offline suite). */
export interface ProbeResult {
  postCount: number;
  /** The leg line's detail — the walked/enriched/candidate counts. */
  legDetail: string;
  elapsedMs: number;
}

/**
 * One read-only spike: load the config, filter the glints surfaces, and
 * drive the production orchestration ONCE (it walks every surface and
 * enriches under the cap in a single call). The tagged arms PROPAGATE —
 * the CLI wrapper below owns the exit mapping; the probe never swallows
 * them into a floor terminal (the orchestration's join already ranks
 * blocked > all-faulted, and a partial fault publishes survivors).
 */
export async function runProbe(deps: ProbeDeps = {}): Promise<ProbeResult> {
  const config = deps.config ?? (await loadWatcherConfig());
  const surfaces = config.surfaces.filter(
    (surface): surface is GlintsSurface => surface.type === "glints",
  );
  if (surfaces.length === 0) {
    throw probeNoSurfaces();
  }
  const cap = deps.enrichmentCap ?? PROBE_ENRICHMENT_CAP;
  const now = deps.now ?? Date.now;
  console.log(
    `probe: glints walk — ${surfaces.length} surface(s), enrichment cap ${cap} (read-only: the leg file lands in scratch, the alarm cannot send)`,
  );
  const started = now();
  // env: {} is the read-only posture: resolveEmailConfig({}) throws
  // inside the fetch's best-effort catch, so the blocked alarm degrades
  // to one warn line and no email can ever leave the probe.
  const { posts, leg } = await fetchGlintsPosts(surfaces, {
    env: {},
    legPath: deps.legPath ?? PROBE_LEG_PATH,
    ...(deps.contextFactory !== undefined ? { contextFactory: deps.contextFactory } : {}),
    ...(deps.captureSink !== undefined ? { captureSink: deps.captureSink } : {}),
    enrichmentCap: cap,
    now,
    ...(deps.sleepFn !== undefined ? { sleepFn: deps.sleepFn } : {}),
    ...(deps.rng !== undefined ? { rng: deps.rng } : {}),
  });
  // The ok path always carries a leg line (the orchestration's contract:
  // undefined ONLY on the zero-surface guard, which already threw).
  const legDetail = leg?.detail ?? "no leg line";
  console.log(`probe: ${posts.length} post(s) — ${legDetail}`);
  console.log("probe: all checks passed");
  return { postCount: posts.length, legDetail, elapsedMs: now() - started };
}

/* Entry guard: importing this module starts no walk (the scripts/ idiom —
 * the offline suite imports runProbe directly). */
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runProbe().catch((error: unknown) => {
    if (isGlintsBlocked(error)) {
      console.error(`probe: BLOCKED — ${error.reason}`);
      process.exit(1);
    }
    if (isGlintsAllFaulted(error)) {
      console.error(`probe: FAULTED — ${error.message}`);
      process.exit(1);
    }
    if (isProbeNoSurfaces(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`probe: FAILED — ${message}`);
    process.exit(1);
  });
}
```

### scripts/replay-glints.ts — NEW

```typescript
/**
 * Offline replay for the Glints raw-body captures (design 2026-12-05,
 * Slice 11; D8's mirrored pair): read one or more capture SESSION
 * directories (captures/<UTC session stamp>/ — the sink's layout: one
 * atomic JSON file per body, named <padded ordinal>-<slug>.json, so
 * lexical order IS arrival order), re-run the parsers over every
 * recorded body, and print the evidence the walk produced. This script
 * decides nothing — it is the offline half of the capture-first
 * precondition (lesson 6): a red probe-glints run's bodies land as the
 * glints-captures artifact, and the operator replays them here to
 * debug the parser against the real payload.
 *
 * The parser discriminator rides the record itself (kind: search |
 * fallback | detail — the capture envelope's field): parseSearchJobs
 * over the search/fallback bodies (the evaluate arm's POST and the
 * explore-capture arm's captured XHR), parseJobPosting over the detail
 * bodies (the enrichment pages). A fallback body is the one deliberate
 * robots departure (D2/D3) — leg-visible in the kind, so an offline
 * replay of a challenge event tells the departure arm's bodies from
 * the steady state's. The parsers never throw: the shape fault and the
 * no-JobPosting degradation land in the analysis, never as an
 * exception (the parser's own one-line oracle fires per body beside
 * this script's lines — the dropped rows and the candidate heads ride
 * it, not the replay's own lines).
 *
 * Shape: the replay-linkedin idiom — exported runReplay + ReplayDeps
 * (gate failures THROW, the caller owns the exit), one tagged local
 * gate (zero argv), entry-guarded main whose wrapper prints the usage
 * line bare and wraps every other failure as `replay: FAILED —
 * <message>` + exit 1.
 *
 * An EMPTY session directory is a reported no-op, never a failure
 * (defb8af): a walk that died before any body landed — blocked at the
 * origin navigation — writes nothing, and the probe workflow's
 * if-no-files-found: ignore covers the artifact side. The replay names
 * the empty session in its header line and moves on.
 *
 * Usage: npx tsx scripts/replay-glints.ts <captures/<session-stamp>/> [more-sessions...]
 *   (the hosted run's captures are ephemeral on the runner — dispatch
 *   probe-glints and download the glints-captures artifact first;
 *   local npm start sessions roll off after CAPTURE_KEEP_SESSIONS = 20,
 *   src/glints-capture.ts)
 */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CAPTURE_SCHEMA_VERSION, type GlintsCaptureRecord } from "../src/glints-capture.js";
import { type JobPostingFacts, parseJobPosting, parseSearchJobs } from "../src/glints-parser.js";

/**
 * The usage line — the zero-argv gate's message, printed bare by the
 * CLI wrapper. Carries the evidence lifecycle: the hosted runner's
 * captures are ephemeral (the probe-glints workflow uploads them as
 * the glints-captures artifact), and local sessions roll off after
 * CAPTURE_KEEP_SESSIONS = 20 — replay promptly or copy captures/ out
 * first (the operator-visible half of D8).
 */
const USAGE =
  "replay: usage — npx tsx scripts/replay-glints.ts <captures/<session-stamp>/> [more-sessions...]" +
  " — the hosted run's captures are ephemeral on the runner (dispatch probe-glints, download the" +
  " glints-captures artifact); local sessions roll off after ~20 (CAPTURE_KEEP_SESSIONS)";

// --- the tagged zero-argv gate (the replay-linkedin idiom: name
//     constant + factory + guard), local to this file because only the
//     replay defines this failure mode ---

export const REPLAY_NO_INPUT = "ReplayNoInputError";

/** Thrown when runReplay receives no session directory. */
export interface ReplayNoInput extends Error {
  name: string;
}

export function replayNoInput(): ReplayNoInput {
  const error = new Error(USAGE) as ReplayNoInput;
  error.name = REPLAY_NO_INPUT;
  return error;
}

export function isReplayNoInput(error: unknown): error is ReplayNoInput {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REPLAY_NO_INPUT
  );
}

/** The replay's analysis of one captured body (the evidence behind the printed lines). */
export interface BodyAnalysis {
  /** The capture record's ordinal (arrival order within the session). */
  ordinal: number;
  /** Which parser the replay ran — the record's own discriminator. */
  kind: GlintsCaptureRecord["kind"];
  /** The walk label the record carried ("glints/<value>" / "glints/detail"). */
  label: string;
  /** The full response URL the record carried. */
  url: string;
  /** The HTTP status the call returned. */
  status: number;
  /** Parsed candidates (search/fallback only; 0 for detail). */
  candidates: number;
  /** The shape-fault excerpt when the search body shape-faulted; undefined otherwise. */
  shapeFault: string | undefined;
  /** True when a detail body carried a parseable JobPosting block. */
  jobPosting: boolean;
  /** The parsed detail-page facts (detail only); null when no block parsed or the body is not a detail body. */
  facts: JobPostingFacts | null;
}

/**
 * Analyze one capture record: dispatch on the record's kind and re-run
 * the parser over the verbatim body. The parsers never throw — the
 * shape fault and the no-block degradation land in the analysis, never
 * as an exception. Pure over the record.
 */
export function analyzeRecord(record: GlintsCaptureRecord): BodyAnalysis {
  if (record.kind === "detail") {
    const facts = parseJobPosting(record.body);
    return {
      ordinal: record.ordinal,
      kind: record.kind,
      label: record.label,
      url: record.url,
      status: record.status,
      candidates: 0,
      shapeFault: undefined,
      jobPosting: facts !== null,
      facts,
    };
  }
  const parsed = parseSearchJobs(record.body);
  return {
    ordinal: record.ordinal,
    kind: record.kind,
    label: record.label,
    url: record.url,
    status: record.status,
    candidates: parsed.kind === "rows" ? parsed.candidates.length : 0,
    shapeFault: parsed.kind === "shapeFault" ? parsed.excerpt : undefined,
    jobPosting: false,
    facts: null,
  };
}

/** Print one body's evidence block — every line under the `replay:` prefix (the oracle-channel doctrine). */
export function printBodyAnalysis(analysis: BodyAnalysis): void {
  console.log(
    `replay: body ${analysis.ordinal} — ${analysis.kind} ${analysis.label} — HTTP ${analysis.status} ${analysis.url}`,
  );
  if (analysis.kind === "detail") {
    console.log(
      analysis.jobPosting
        ? "replay: detail — JobPosting parsed"
        : "replay: detail — no JobPosting block (the text degrades to the card facts)",
    );
    if (analysis.facts !== null) console.log(factsLine(analysis.facts));
    return;
  }
  if (analysis.shapeFault !== undefined) {
    console.log(`replay: ${analysis.kind} — SHAPE FAULT — ${analysis.shapeFault}`);
    return;
  }
  console.log(`replay: ${analysis.kind} — ${analysis.candidates} candidate(s)`);
}

/** The detail facts summary line: the enrichment tuple the page carried, one field per part. */
function factsLine(facts: JobPostingFacts): string {
  const parts: string[] = [
    `employment: ${facts.employmentType ?? "-"}`,
    `experience: ${facts.experienceMonths !== null ? `${facts.experienceMonths} months` : "-"}`,
    `education: ${facts.educationRequirements ?? "-"}`,
    `skills: ${String(facts.skills.length)}`,
    `description: ${String(facts.description.length)} chars`,
    `salary: ${salarySummary(facts.baseSalary)}`,
  ];
  return `replay: detail facts — ${parts.join(" · ")}`;
}

/** The JSON-LD baseSalary as the diagnostic sees it (structured, not the judged-text render). */
function salarySummary(salary: JobPostingFacts["baseSalary"]): string {
  if (salary === null) return "-";
  return `${salary.currency ?? "-"} ${salaryRange(salary.min, salary.max)}/${salary.unitText ?? "-"}`;
}

function salaryRange(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${min}-${max}`;
  if (min !== null) return `${min}`;
  if (max !== null) return `${max}`;
  return "-";
}

function isGlintsCaptureRecord(value: unknown): value is GlintsCaptureRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<GlintsCaptureRecord>;
  return (
    typeof record.schemaVersion === "number" &&
    typeof record.capturedAt === "string" &&
    typeof record.label === "string" &&
    typeof record.ordinal === "number" &&
    (record.kind === "search" || record.kind === "fallback" || record.kind === "detail") &&
    typeof record.url === "string" &&
    typeof record.status === "number" &&
    typeof record.body === "string"
  );
}

/** Read + validate one capture file. Every failure THROWS — the wrapper wraps it as FAILED. */
async function readCapture(
  path: string,
  readText: (path: string) => Promise<string>,
): Promise<GlintsCaptureRecord> {
  const parsed: unknown = JSON.parse(await readText(path));
  if (!isGlintsCaptureRecord(parsed)) {
    throw new Error(
      `replay: ${path} — not a GlintsCaptureRecord envelope (schemaVersion/capturedAt/label/ordinal/kind/url/status/body)`,
    );
  }
  if (parsed.schemaVersion !== CAPTURE_SCHEMA_VERSION) {
    throw new Error(
      `replay: ${path} — capture schemaVersion ${String(parsed.schemaVersion)}, this replay reads version ${CAPTURE_SCHEMA_VERSION}`,
    );
  }
  return parsed;
}

export interface ReplayDeps {
  /** Session directories to replay, in input order. Default: process.argv.slice(2). */
  argv?: readonly string[];
  /** Lists one session directory. Default: readdir(path). */
  readdir?: (path: string) => Promise<string[]>;
  /** Reads one capture file. Default: readFile(path, "utf8"). */
  readText?: (path: string) => Promise<string>;
}

export interface ReplayResult {
  /** One analysis per captured body, across all session directories, in input order. */
  reports: BodyAnalysis[];
}

/**
 * Run the replay over one or more capture session directories: read
 * each session's capture files in filename-lexical order (the sink's
 * padded ordinals make it arrival order), validate each envelope,
 * re-run the parser per the record's kind, print the evidence block,
 * and resolve with the per-body analyses. Gate failures THROW (the
 * replay-linkedin model): the zero-argv gate is tagged, every
 * read/parse/shape failure keeps its own message for the FAILED
 * wrapper. An empty session directory is a reported no-op.
 */
export async function runReplay(deps: ReplayDeps = {}): Promise<ReplayResult> {
  const argv = deps.argv ?? process.argv.slice(2);
  if (argv.length === 0) throw replayNoInput();
  const listDir = deps.readdir ?? readdir;
  const readText = deps.readText ?? (async (path: string) => readFile(path, "utf8"));
  const reports: BodyAnalysis[] = [];
  for (const sessionDir of argv) {
    // The sink names files <padded ordinal>-<slug>.json, so lexical
    // order IS arrival order; anything not .json is operator noise and
    // stays unread.
    const names = (await listDir(sessionDir)).filter((name) => name.endsWith(".json")).sort();
    console.log(`replay: session ${sessionDir} — ${names.length} capture file(s)`);
    if (names.length === 0) continue; // the reported no-op (defb8af)
    const session: BodyAnalysis[] = [];
    for (const name of names) {
      const analysis = analyzeRecord(await readCapture(join(sessionDir, name), readText));
      printBodyAnalysis(analysis);
      session.push(analysis);
    }
    printSessionVerdict(session);
    reports.push(...session);
  }
  return { reports };
}

/** The session's tallies — the kind counts, the shape faults, the JobPosting fraction, and the robots-departure flag. */
function printSessionVerdict(analyses: readonly BodyAnalysis[]): void {
  const search = analyses.filter((analysis) => analysis.kind === "search").length;
  const fallback = analyses.filter((analysis) => analysis.kind === "fallback").length;
  const detail = analyses.filter((analysis) => analysis.kind === "detail").length;
  const faults = analyses.filter((analysis) => analysis.shapeFault !== undefined).length;
  const withJobPosting = analyses.filter(
    (analysis) => analysis.kind === "detail" && analysis.jobPosting,
  ).length;
  const departure = fallback > 0 ? " — the fallback record(s) are the robots departure" : "";
  console.log(
    `replay: verdict — ${analyses.length} record(s): ${search} search, ${fallback} fallback, ${detail} detail — ${faults} shape fault(s), ${withJobPosting} detail page(s) with JobPosting (${detail - withJobPosting} without)${departure}`,
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The CLI contract: the usage line bare on zero argv, every other
  // failure wrapped as `replay: FAILED — <message>`, exit 1 either way.
  runReplay().catch((error: unknown) => {
    if (isReplayNoInput(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`replay: FAILED — ${message}`);
    process.exit(1);
  });
}
```

### .github/workflows/probe-glints.yml — NEW

```yaml
name: probe-glints

# The Glints transport spike (design 2026-12-05, D9): the gate before the
# first hosted glints run. Dispatch-only — no cron, no freshness window:
# the spike is re-run on any suspected schema break (the FAULTED gate) or
# challenge (the BLOCKED gate), and every run is independent because it
# commits no state. The production watch.yml stays untouched until the
# flag flip (platforms.glints: true) is earned.
on:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: probe-glints
  # Two spikes would double the request rate against the anonymous
  # endpoint the walk's pacing gate is being gentle with. Queue instead
  # of cancel: a spike is a diagnostic, not a schedule — the next one
  # waits its turn.
  cancel-in-progress: false

jobs:
  spike:
    runs-on: ubuntu-latest
    # Envelope: one origin navigation (30s timeout) + one paced POST per
    # surface (the 5-15s band) + up to PROBE_ENRICHMENT_CAP detail
    # navigations (same band) + browser launch. The committed config's
    # 3 surfaces + cap 3 = 7 paced actions ~= 2-3 min worst case; 15
    # minutes covers a much larger surface list. No cron backs this up —
    # a red run is read, not retried.
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
        # The spike commits no state (D9) and uploads no repo file: a
        # shallow clone is enough — the watch job's fetch-depth: 0 exists
        # for the rebase+push this workflow never does.
        with:
          fetch-depth: 1

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: package-lock.json
      - run: npm ci
      - name: Cache Playwright browser
        # Same shape as watch.yml: the lockfile pins the browser build, so
        # the key misses only on a playwright bump. The spike drives the
        # same anonymous headless shell the hosted walk will use.
        uses: actions/cache@v4
        with:
          path: ~/.cache/ms-playwright
          key: ms-playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}

      - name: Install Playwright browser
        # The walk is headless-only; the runner image carries the chromium
        # shared libraries, so --only-shell is enough (the watch.yml
        # measured evidence: --with-deps costs ~2-4 minutes per run).
        run: npx playwright install --only-shell chromium

      - name: Run glints probe
        # No secrets: the walk is anonymous (no cookies, no session) and
        # the blocked alarm cannot send — the probe passes an empty env,
        # so resolveEmailConfig throws inside the fetch's best-effort
        # catch and degrades to one warn line. The leg file lands in
        # os.tmpdir(), never state/glints-leg.json.
        run: npx tsx scripts/probe-glints.ts

      - name: Upload captures
        # The captures are the spike's evidence: a red run's bodies are
        # what the operator replays offline (npm run replay-glints) to
        # debug the parser. if: always() uploads them from red runs too;
        # if-no-files-found: ignore covers a walk that died before any
        # body landed (e.g. blocked at the origin navigation).
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: glints-captures
          path: captures/
          if-no-files-found: ignore
```

### tests/glints-parser.test.ts — NEW

```typescript
/**
 * Offline suite for the Glints pure parser core (design 2026-12-05,
 * Slice 2): the searchJobsV3 variables builder (the reserved "all"
 * main-board mapping, the anonymous page-1-only shape), the payload
 * parser (the fixture's field matrix, drop+count, the shape-fault
 * tripwire, the one oracle log line), the JSON-LD JobPosting parser (the
 * BreadcrumbList coexistence, the no-block degradation, the malformed
 * block), the judged-text builder (the enriched shape, the degraded
 * shape, "Not Disclosed", the description head), and the Post mint (the
 * UUID id-collision contract, the slugless permalink).
 *
 * FIXTURE PROVENANCE (the repo's rule: JSON cannot carry comments, so it
 * rides here): glints-search-response.json is a schema-shaped synth of
 * the searchJobsV3 payload — row 1 the full matrix with the microsecond
 * createdAt (edge: truncates to ms), row 2 the brandName-only company
 * with salaries: [] (edge: the Not-Disclosed card), row 3 the missing
 * city (edge: the location-less render). glints-detail-page.html carries
 * its own header with its numbered edge set. Drop-case and truncation
 * variants are synthesized bodies, not fixture mutations. Importing the
 * module under test never loads Playwright.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { GlintsSurface } from "../src/config-file.js";
import {
  DESCRIPTION_MAX_CHARS,
  GLINTS_GRAPHQL_URL,
  type GlintsCandidate,
  type GlintsSalary,
  type JobPostingFacts,
  SEARCH_JOBS_OPERATION,
  SEARCH_JOBS_QUERY,
  type SearchJobsResult,
  type SearchJobsVariables,
  buildDetailUrl,
  buildGlintsText,
  buildSearchJobsVariables,
  mintGlintsPost,
  parseJobPosting,
  parseSearchJobs,
} from "../src/glints-parser.js";

const here = dirname(fileURLToPath(import.meta.url));
const loadFixture = (name: string): string => readFileSync(join(here, "fixture", name), "utf8");

const searchResponse = loadFixture("glints-search-response.json");
const detailPage = loadFixture("glints-detail-page.html");

/** The fixture's pinned epochs: the microsecond createdAt truncates to ms. */
const SENIOR_POSTED = "2026-12-06T03:02:17.481Z";
const BACKEND_POSTED = "2026-12-06T02:45:00.000Z";
const ANALYST_POSTED = "2026-12-06T01:30:00.000Z";

const keyword = (value: string): GlintsSurface => ({ type: "glints", value });

const seniorSalary: GlintsSalary = {
  minAmount: 5000000,
  maxAmount: 7000000,
  currency: "IDR",
  salaryType: "SALARY",
  salaryMode: "MONTHLY",
};

const senior: GlintsCandidate = {
  id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
  title: "Senior Frontend Engineer",
  company: "PT Example",
  city: "Jakarta",
  salary: seniorSalary,
  createdAt: SENIOR_POSTED,
};

const backend: GlintsCandidate = {
  id: "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f",
  title: "Backend Engineer",
  company: "Maju Bersama",
  city: "Bandung",
  salary: null,
  createdAt: BACKEND_POSTED,
};

const analyst: GlintsCandidate = {
  id: "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9",
  title: "Data Analyst",
  company: "PT Sinar Tech",
  city: null,
  salary: {
    minAmount: 7000000,
    maxAmount: 8500000,
    currency: "IDR",
    salaryType: "SALARY",
    salaryMode: "MONTHLY",
  },
  createdAt: ANALYST_POSTED,
};

/** One synthesized search body around a jobsInPage array (the drop-case harness). */
const searchBody = (jobs: unknown[]): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore: false } } });

/** One full job row, with per-test overrides. */
const fullRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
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

/** Remove the JobPosting ld+json block, leaving the BreadcrumbList (the 1-of-3 no-block page). */
const withoutJobPosting = (html: string): string => {
  const typeAt = html.indexOf('"@type": "JobPosting"');
  const start = html.lastIndexOf("<script", typeAt);
  const end = html.indexOf("</script>", typeAt);
  return `${html.slice(0, start)}${html.slice(end + "</script>".length)}`;
};

/** Break the JobPosting block's JSON (a malformed block is skipped, never thrown). */
const withBrokenJobPosting = (html: string): string =>
  html.replace('"@type": "JobPosting",', '"@type": "JobPosting", "broken":');

/** The no-facts shape for the text builder's negative cases. */
const bareFacts = (): JobPostingFacts => ({
  description: "",
  baseSalary: null,
  employmentType: null,
  skills: [],
  educationRequirements: null,
  experienceMonths: null,
});

/** Narrow the parse verdict to its rows (the assert pins the kind for the reader). */
const rowsOf = (result: SearchJobsResult): GlintsCandidate[] => {
  assert.equal(result.kind, "rows");
  if (result.kind !== "rows") throw new Error("expected rows");
  return result.candidates;
};

describe("buildSearchJobsVariables", () => {
  it('maps the reserved "all" value to the empty SearchTerm (D6: the main-board query)', () => {
    const expected: SearchJobsVariables = {
      data: {
        SearchTerm: "",
        CountryCode: "ID",
        includeExternalJobs: true,
        pageSize: 30,
        page: 1,
      },
    };
    assert.deepEqual(buildSearchJobsVariables(keyword("all")), expected);
  });

  it("passes a keyword surface's value verbatim as the SearchTerm", () => {
    assert.equal(
      buildSearchJobsVariables(keyword("react jakarta")).data.SearchTerm,
      "react jakarta",
    );
  });

  it("pins the anonymous page-1-only shape: page 1, no pagination loop (the research finding)", () => {
    const { data } = buildSearchJobsVariables(keyword("all"));
    assert.equal(data.page, 1);
    assert.equal(data.pageSize, 30);
    assert.equal(data.CountryCode, "ID");
    assert.equal(data.includeExternalJobs, true);
  });
});

describe("SEARCH_JOBS_QUERY + GLINTS_GRAPHQL_URL", () => {
  it("names the searchJobsV3 operation and reads the jobsInPage field set", () => {
    assert.equal(SEARCH_JOBS_OPERATION, "searchJobsV3");
    assert.match(SEARCH_JOBS_QUERY, /searchJobsV3\(data: \$data\)/);
    assert.match(SEARCH_JOBS_QUERY, /jobsInPage/);
    assert.match(SEARCH_JOBS_QUERY, /createdAt/);
  });

  it("keeps the payload's odd CurrencyCode casing verbatim (the schema is not ours to fix)", () => {
    assert.match(SEARCH_JOBS_QUERY, /CurrencyCode/);
  });

  it("pins the endpoint on the robots-allowed API path (D2's steady-state arm)", () => {
    assert.equal(GLINTS_GRAPHQL_URL, "https://glints.com/api/v2-alc/graphql");
  });
});

describe("parseSearchJobs", () => {
  it("parses the fixture's rows in page order with the full field matrix", () => {
    assert.deepEqual(parseSearchJobs(searchResponse), {
      kind: "rows",
      candidates: [senior, backend, analyst],
    });
  });

  it("normalizes the microsecond createdAt to ms-precision ISO (the .481345Z truncation)", () => {
    assert.equal(rowsOf(parseSearchJobs(searchResponse))[0]?.createdAt, SENIOR_POSTED);
  });

  it("falls back to brandName when the company name is absent (the career-ops order)", () => {
    assert.equal(rowsOf(parseSearchJobs(searchResponse))[1]?.company, "Maju Bersama");
  });

  it("drops a row whose id is not UUID-shaped — the id-collision contract at the parse edge", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "3388928313420694692" })])),
    );
    assert.deepEqual(candidates, []);
    assert.equal(logs.mock.callCount(), 1);
    assert.match(String(logs.mock.calls[0]?.arguments[0]), /1 dropped/);
  });

  it("drops a LinkedIn urn-prefixed id just the same (the collision contract's second half)", () => {
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "urn:li:activity:1234567890123456789" })])),
    );
    assert.deepEqual(candidates, []);
  });

  it("drops a row without a parseable createdAt (filterRecent drops an unparseable timestamp anyway)", () => {
    assert.deepEqual(
      rowsOf(parseSearchJobs(searchBody([fullRow({ createdAt: "not-a-date" })]))),
      [],
    );
  });

  it("drops a row without a title, and one without any company name or brandName", () => {
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([fullRow({ title: "" })]))), []);
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([fullRow({ company: null })]))), []);
    assert.deepEqual(
      rowsOf(parseSearchJobs(searchBody([fullRow({ company: { brandName: " " } })]))),
      [],
    );
  });

  it("normalizes an uppercase id to lowercase (the dedupe key joins case-insensitively)", () => {
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "CC9FA0B2-3661-4094-BF6C-1A081F2CE124" })])),
    );
    assert.equal(candidates[0]?.id, "cc9fa0b2-3661-4094-bf6c-1a081f2ce124");
  });

  it("treats an empty jobsInPage as success (defb8af: empty is not failure)", () => {
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([]))), []);
  });

  it("returns shapeFault — never throwing — when jobsInPage is missing entirely (the schema-break signature)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const result = parseSearchJobs(JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }));
    assert.equal(result.kind, "shapeFault");
    assert.ok((result as { excerpt: string }).excerpt.length > 0);
    assert.match(String(logs.mock.calls[0]?.arguments[0]), /shape fault/);
  });

  it("returns shapeFault on a malformed JSON body (the challenged-body signature)", () => {
    assert.equal(
      (parseSearchJobs("<html><title>Just a moment...</title></html>") as { kind: string }).kind,
      "shapeFault",
    );
  });

  it("returns shapeFault on a GraphQL errors envelope (data absent)", () => {
    const result = parseSearchJobs(
      JSON.stringify({ errors: [{ message: "Cannot query field 'searchJobsV3'" }] }),
    );
    assert.equal((result as { kind: string }).kind, "shapeFault");
  });

  it("logs the one oracle line per body naming each candidate id head and title head", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    rowsOf(parseSearchJobs(searchResponse));
    assert.equal(logs.mock.callCount(), 1);
    assert.match(
      String(logs.mock.calls[0]?.arguments[0]),
      /glints-parser: 3 candidate\(s\), 0 dropped — cc9fa0b2↔"Senior Frontend Eng/,
    );
  });
});

describe("parseJobPosting", () => {
  it("parses the fixture's JobPosting facts (description HTML, nested baseSalary, months, credential, skills)", () => {
    assert.deepEqual(parseJobPosting(detailPage), {
      description:
        "Senior Frontend Engineer untuk tim produk.\nPersyaratan:\n3+ years building production React apps\nStrong TypeScript & Next.js",
      baseSalary: { min: 5000000, max: 7000000, currency: "IDR", unitText: "MONTH" },
      employmentType: "Full-time",
      skills: ["React", "TypeScript", "Next.js"],
      educationRequirements: "Bachelor's degree",
      experienceMonths: 36,
    } satisfies JobPostingFacts);
  });

  it("returns null on the no-block mutation — the BreadcrumbList stays, the JobPosting is gone (the 1-of-3 page)", () => {
    assert.equal(parseJobPosting(withoutJobPosting(detailPage)), null);
  });

  it("returns null on the malformed-block mutation (a broken block is skipped, never thrown)", () => {
    assert.equal(parseJobPosting(withBrokenJobPosting(detailPage)), null);
  });

  it("returns null on a page with no ld+json block at all", () => {
    assert.equal(parseJobPosting("<html><body>no structured data here</body></html>"), null);
  });
});

describe("buildGlintsText", () => {
  it("renders the enriched shape: the card facts plus the JSON-LD tuple", () => {
    assert.equal(
      buildGlintsText(senior, parseJobPosting(detailPage)),
      [
        "Senior Frontend Engineer — PT Example",
        "Jakarta · Salary: Rp 5000000-7000000/bulan",
        "Employment: Full-time · Experience: 36 months · Education: Bachelor's degree",
        "Skills: React, TypeScript, Next.js",
        "Requirements: Senior Frontend Engineer untuk tim produk.",
        "Persyaratan:",
        "3+ years building production React apps",
        "Strong TypeScript & Next.js",
      ].join("\n"),
    );
  });

  it("renders the degraded shape (no JSON-LD): the card facts only", () => {
    assert.equal(
      buildGlintsText(backend, null),
      ["Backend Engineer — Maju Bersama", "Bandung · Salary: Not Disclosed"].join("\n"),
    );
  });

  it('renders "Salary: Not Disclosed" when neither the JSON-LD nor the card carries a range (D10)', () => {
    assert.match(buildGlintsText(backend, null), /Salary: Not Disclosed/);
  });

  it("prefers the JSON-LD baseSalary over the card salary (the detail page is the fresher source)", () => {
    const facts: JobPostingFacts = {
      ...bareFacts(),
      baseSalary: { min: 9000000, max: 11000000, currency: "IDR", unitText: "MONTH" },
    };
    assert.match(buildGlintsText(senior, facts), /Salary: Rp 9000000-11000000\/bulan/);
  });

  it("falls back to the card salary when the JSON-LD carries no baseSalary (no unit suffix)", () => {
    assert.match(buildGlintsText(senior, bareFacts()), /Salary: Rp 5000000-7000000$/);
  });

  it("drops the location prefix when the card carries no city", () => {
    assert.equal(
      buildGlintsText(analyst, null),
      ["Data Analyst — PT Sinar Tech", "Salary: Rp 7000000-8500000"].join("\n"),
    );
  });

  it("truncates the description head past DESCRIPTION_MAX_CHARS with the … marker", () => {
    const facts: JobPostingFacts = {
      ...bareFacts(),
      description: "a".repeat(DESCRIPTION_MAX_CHARS + 100),
    };
    assert.match(
      buildGlintsText(senior, facts),
      new RegExp(`Requirements: ${"a".repeat(DESCRIPTION_MAX_CHARS)}…`),
    );
  });

  it("omits the Requirements line when the description is empty, and the meta line when no employment facts ride", () => {
    assert.equal(
      buildGlintsText(senior, bareFacts()),
      ["Senior Frontend Engineer — PT Example", "Jakarta · Salary: Rp 5000000-7000000"].join("\n"),
    );
  });
});

describe("mintGlintsPost + buildDetailUrl", () => {
  it("mints a glints Post: UUID id, company author, slugless detail permalink, the payload createdAt", () => {
    assert.deepEqual(mintGlintsPost(senior, "the judged text"), {
      platform: "glints",
      id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
      text: "the judged text",
      author: "PT Example",
      permalink: "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
      timestamp: SENIOR_POSTED,
    });
  });

  it("builds the slugless detail URL (the search payload carries no slug, only the id)", () => {
    assert.equal(
      buildDetailUrl("cc9fa0b2-3661-4094-bf6c-1a081f2ce124"),
      "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
    );
  });
});

```

### tests/glints-capture.test.ts — NEW

```typescript
/**
 * Offline suite for the Glints capture sink (design 2026-12-05,
 * Slice 3): atomic envelope writes, the lazy session stamp, slug
 * minting, the kind discriminator (search/fallback/detail), and the
 * first-failure-warns-once policy. Zero repo writes — every suite
 * touches mkdtemp dirs only; the production root constant never lands
 * on disk here.
 */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  CAPTURE_KEEP_SESSIONS,
  CAPTURE_MAX_BODY_BYTES,
  CAPTURE_SCHEMA_VERSION,
  type GlintsCaptureRecord,
  type GlintsCaptureSink,
  type GlintsCaptureWarnState,
  captureOnce,
  makeGlintsCaptureSink,
  sessionStamp,
  surfaceSlug,
} from "../src/glints-capture.js";

/** Pinned clock: 2026-12-06T03:10:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 6, 3, 10, 0);

/** The GraphQL endpoint the walk POSTs to from inside the page (D2). */
const GRAPHQL_URL = "https://glints.com/api/v2-alc/graphql";

/** One detail-page URL (the Slice-2 fixture's job id — cross-slice consistent). */
const DETAIL_URL = "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124";

/**
 * One record; the DEFAULT shape is the evaluate arm's search response
 * (kind "search" — the steady-state body the walk captures most).
 */
const record = (overrides: Partial<GlintsCaptureRecord> = {}): GlintsCaptureRecord => ({
  schemaVersion: CAPTURE_SCHEMA_VERSION,
  capturedAt: new Date(NOW).toISOString(),
  label: "glints/react jakarta",
  ordinal: 1,
  kind: "search",
  url: GRAPHQL_URL,
  status: 200,
  body: '{"data":{"searchJobsV3":{"jobsInPage":[],"hasMore":false}}}',
  ...overrides,
});

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

/** A fresh sub-root per test inside the one lazy suite dir. */
async function tempRoot(): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-glints-capture-"));
  const root = join(dir, `root-${Math.random().toString(36).slice(2)}`);
  await mkdir(root);
  return root;
}

describe("sessionStamp", () => {
  it("formats the pinned clock Windows-safe: no colons, lexical order, Z suffix", () => {
    assert.equal(
      sessionStamp(() => NOW),
      "20261206T031000Z",
    );
  });
});

describe("surfaceSlug", () => {
  it("strips the glints/ prefix and folds a keyword phrase to one slug", () => {
    assert.equal(surfaceSlug("glints/react jakarta"), "react-jakarta");
  });

  it("keeps the reserved main-board value as its own slug (D6)", () => {
    assert.equal(surfaceSlug("glints/all"), "all");
  });

  it("caps at 40 chars and re-trims a hyphen cut by the cap", () => {
    const slug = surfaceSlug(`${"a".repeat(39)}-b`);
    assert.equal(slug, "a".repeat(39));
  });

  it("falls back to surface for a DEGENERATE value (emoji-only sanitizes empty)", () => {
    assert.equal(surfaceSlug("glints/\u{1F525}\u{1F525}"), "surface");
  });
});

describe("makeGlintsCaptureSink", () => {
  it("atomic write round-trips the envelope deep-equal with a trailing newline", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    const rec = record();
    await sink(rec);
    const file = join(
      root,
      sessionStamp(() => NOW),
      "001-react-jakarta.json",
    );
    const text = await readFile(file, "utf8");
    assert.deepEqual(JSON.parse(text) as GlintsCaptureRecord, rec);
    assert.ok(text.endsWith("\n"));
  });

  it("writes single-line JSON — no interior newline, trailing newline kept", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW, readdir, {});
    await sink(record());
    const file = join(
      root,
      sessionStamp(() => NOW),
      "001-react-jakarta.json",
    );
    const text = await readFile(file, "utf8");
    assert.ok(text.endsWith("\n"));
    assert.ok(!text.slice(0, -1).includes("\n"));
  });

  it("GLINTS_CAPTURE=off returns a no-op sink — no directory, no file (the N088 mirror)", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW, readdir, { GLINTS_CAPTURE: "off" });
    await sink(record());
    await assert.rejects(
      () =>
        readdir(
          join(
            root,
            sessionStamp(() => NOW),
          ),
        ),
      /ENOENT/,
    );
  });

  it("mints the session stamp lazily: no directory until the first capture", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await assert.rejects(
      () =>
        readdir(
          join(
            root,
            sessionStamp(() => NOW),
          ),
        ),
      /ENOENT/,
    );
    await sink(record());
    const entries = await readdir(
      join(
        root,
        sessionStamp(() => NOW),
      ),
    );
    assert.deepEqual(entries, ["001-react-jakarta.json"]);
  });

  it("skips a body over the bound, warns once, and creates no directory", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    // 8 MB of ASCII is 8,388,608 bytes — one byte over the bound. Built by
    // repeat, not by a literal, so the test carries no 8 MB string in source.
    const over = "x".repeat(CAPTURE_MAX_BODY_BYTES + 1);
    await sink(record({ body: over, ordinal: 1 }));
    await sink(record({ body: over, ordinal: 2 }));
    // No directory: the guard ran before the lazy stamp and before mkdir.
    await assert.rejects(
      () =>
        readdir(
          join(
            root,
            sessionStamp(() => NOW),
          ),
        ),
      /ENOENT/,
    );
    assert.equal(warns.mock.callCount(), 1); // one warn per sink, not per body
    const line = String(warns.mock.calls[0]?.arguments[0] ?? "");
    assert.match(line, /glints-capture: skipped/);
    assert.match(line, /8388609 bytes exceeds the 8388608-byte bound/);
  });

  it("measures UTF-8 bytes, not UTF-16 code units", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    // 4,194,305 two-byte characters: 4,194,305 UTF-16 code units (well
    // under the bound) but 8,388,610 UTF-8 bytes (over it). A
    // String.length guard would write this body; the byte guard skips it.
    const multi = record({ body: "\u00e9".repeat(4_194_305) });
    await sink(multi);
    await assert.rejects(
      () =>
        readdir(
          join(
            root,
            sessionStamp(() => NOW),
          ),
        ),
      /ENOENT/,
    );
    assert.equal(warns.mock.callCount(), 1);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /8388610 bytes/);
  });

  it("a skipped body does not disturb the session stamp of a later write", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await sink(record({ body: "x".repeat(CAPTURE_MAX_BODY_BYTES + 1) }));
    await sink(record({ ordinal: 2, body: "small" }));
    const entries = await readdir(
      join(
        root,
        sessionStamp(() => NOW),
      ),
    );
    assert.deepEqual(entries, ["002-react-jakarta.json"]);
  });

  it("keeps two records in one session dir named <padded ordinal>-<slug>.json", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await sink(record({ ordinal: 1, body: "first" }));
    await sink(record({ ordinal: 2, label: "glints/developer indonesia", body: "second" }));
    const entries = await readdir(
      join(
        root,
        sessionStamp(() => NOW),
      ),
    );
    assert.deepEqual(entries, ["001-react-jakarta.json", "002-developer-indonesia.json"]);
  });

  it("zero-pads the ordinal so lexical order is arrival order past 10 files", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await sink(record({ ordinal: 12, body: "twelfth" }));
    const entries = await readdir(
      join(
        root,
        sessionStamp(() => NOW),
      ),
    );
    assert.deepEqual(entries, ["012-react-jakarta.json"]);
  });

  it("round-trips a fallback-arm body with its kind intact (the robots departure, leg-visible)", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    const rec = record({ ordinal: 3, kind: "fallback" });
    await sink(rec);
    const file = join(
      root,
      sessionStamp(() => NOW),
      "003-react-jakarta.json",
    );
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")) as GlintsCaptureRecord, rec);
  });

  it("round-trips a detail-page body: kind detail, the detail URL, HTML body (the replay's parseJobPosting input)", async () => {
    const root = await tempRoot();
    const sink = makeGlintsCaptureSink(root, () => NOW);
    const rec = record({
      ordinal: 4,
      kind: "detail",
      url: DETAIL_URL,
      body: '<html><script type="application/ld+json">{"@type":"JobPosting"}</script></html>',
    });
    await sink(rec);
    const file = join(
      root,
      sessionStamp(() => NOW),
      "004-react-jakarta.json",
    );
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")) as GlintsCaptureRecord, rec);
  });

  it("rejects naming the target when the write fails (session path is a file)", async () => {
    const root = await tempRoot();
    const blocker = join(
      root,
      sessionStamp(() => NOW),
    );
    await writeFile(blocker, "not a dir", "utf8");
    const sink = makeGlintsCaptureSink(root, () => NOW);
    await assert.rejects(
      () => sink(record()),
      (error: unknown) => {
        assert.match((error as Error).message, /^glints-capture: atomic write failed for /);
        assert.match((error as Error).message, /001-react-jakarta\.json/);
        return true;
      },
    );
  });

  it("prunes session stamps beyond the newest 20 — best-effort retention", async () => {
    const root = await tempRoot();
    // 21 sessions one minute apart: every sink closure mints its own stamp.
    for (let i = 0; i <= CAPTURE_KEEP_SESSIONS; i += 1) {
      await makeGlintsCaptureSink(root, () => NOW + i * 60_000)(record({ body: `session ${i}` }));
    }
    const entries = (await readdir(root)).sort();
    assert.equal(entries.length, CAPTURE_KEEP_SESSIONS); // the oldest stamp is gone
    assert.equal(
      entries[0],
      sessionStamp(() => NOW + 60_000),
    );
    assert.ok(entries.includes(sessionStamp(() => NOW + CAPTURE_KEEP_SESSIONS * 60_000)));
  });

  it("a failed prune never fails the capture that just landed (best-effort)", async (t) => {
    const root = await tempRoot();
    // The prune's readdir seam takes a throwing double: the sink call must
    // RESOLVE (the write already landed), the envelope must be on disk, and
    // no warn may fire (a failed prune is swallowed, not a sink failure).
    const warnSpy = t.mock.method(console, "warn", console.warn.bind(console));
    const sink = makeGlintsCaptureSink(
      root,
      () => NOW,
      async (): Promise<string[]> => {
        throw new Error("prune exploded");
      },
    );
    await sink(record({ ordinal: 5 })); // resolves — the write already landed
    const file = join(
      root,
      sessionStamp(() => NOW),
      "005-react-jakarta.json",
    );
    const text = await readFile(file, "utf8"); // the capture is on disk
    assert.deepEqual(JSON.parse(text) as GlintsCaptureRecord, record({ ordinal: 5 }));
    assert.equal(warnSpy.mock.callCount(), 0); // a failed prune is silent, not warn-once
  });
});

describe("captureOnce", () => {
  it("never rejects on a failing sink and warns ONCE across repeated failures", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const state: GlintsCaptureWarnState = { warned: false };
    const failing: GlintsCaptureSink = async () => {
      throw new Error("disk full");
    };
    captureOnce(failing, record(), state);
    captureOnce(failing, record(), state);
    captureOnce(failing, record(), state);
    await new Promise((resolve) => setImmediate(resolve)); // drain the void'd rejections
    assert.equal(warns.mock.callCount(), 1);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /disk full/);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /first this walk/);
    assert.equal(state.warned, true);
  });

  it("delivers the record on success and leaves the warn state untouched", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const state: GlintsCaptureWarnState = { warned: false };
    const written: GlintsCaptureRecord[] = [];
    const sink: GlintsCaptureSink = async (rec) => {
      written.push(rec);
    };
    captureOnce(sink, record({ ordinal: 3 }), state);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(
      written.map((rec) => rec.ordinal),
      [3],
    );
    assert.equal(warns.mock.callCount(), 0);
    assert.equal(state.warned, false);
  });
});
```

### tests/glints-enrich.test.ts — NEW

```typescript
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
  type GlintsEnrichmentResult,
  type GlintsPacingGate,
  enrichGlintsCandidates,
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
```

### tests/glints-leg.test.ts — NEW

```typescript
/**
 * Offline suite for the Glints leg's committed episode state (design
 * 2026-12-05, Slice 5; D5): the never-throw reader (absent = the healthy
 * default, quiet; unreadable/malformed/unknown-version/non-boolean = warn
 * once + healthy), the atomic writer round-trip, the pure next-state (ok
 * closes the bit, blocked opens it, faulted preserves it — a different
 * failure is not a recovery), the change-gated flush (byte-identical
 * across no-op ticks, repairs an unusable file, never throws), and the
 * one-alarm-per-episode gate (the pre-write read).
 *
 * Zero repo writes: every suite touches mkdtemp dirs only; the production
 * path constant never lands on disk here.
 */
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  type GlintsLegFile,
  type GlintsLegLine,
  type GlintsLegStatus,
  flushGlintsLeg,
  glintsEpisodeAlarmDue,
  loadGlintsLeg,
  nextGlintsLegFile,
  writeGlintsLegAtomic,
} from "../src/glints-leg.js";

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

/** A fresh leg-file path inside the one lazy suite dir. */
async function path(name = "glints-leg.json"): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-glints-leg-"));
  return join(dir, name);
}

const CLOSED: GlintsLegFile = { version: 1, blockedEpisodeOpen: false };
const OPEN: GlintsLegFile = { version: 1, blockedEpisodeOpen: true };

describe("loadGlintsLeg", () => {
  it("resolves a valid closed envelope (the healthy default)", async () => {
    const target = await path();
    await writeFile(target, JSON.stringify(CLOSED, null, 2), "utf8");
    assert.deepEqual(await loadGlintsLeg(target), CLOSED);
  });

  it("resolves a valid open envelope (an episode in progress)", async () => {
    const target = await path();
    await writeFile(target, JSON.stringify(OPEN, null, 2), "utf8");
    assert.deepEqual(await loadGlintsLeg(target), OPEN);
  });

  it("an absent file reads as undefined, QUIET (the normal healthy state)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    assert.equal(await loadGlintsLeg(await path("absent.json")), undefined);
    assert.equal(warns.mock.calls.length, 0);
  });

  it("an unreadable (malformed JSON) file warns once naming the file and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("malformed.json");
    await writeFile(target, "{not json", "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /glints: .*malformed\.json unreadable/);
  });

  it("a non-object body (an array) warns and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("array.json");
    await writeFile(target, "[1, 2]", "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /is not a JSON object/);
  });

  it("an unknown version warns naming the file and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("version.json");
    await writeFile(target, JSON.stringify({ version: 7, blockedEpisodeOpen: false }), "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(
      String(warns.mock.calls[0]?.arguments[0] ?? ""),
      /unknown version 7 \(expected 1\)/,
    );
  });

  it("a non-boolean blockedEpisodeOpen warns and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("bad-bit.json");
    await writeFile(target, JSON.stringify({ version: 1, blockedEpisodeOpen: "yes" }), "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /malformed blockedEpisodeOpen/);
  });
});

describe("writeGlintsLegAtomic", () => {
  it("round-trips the envelope deep-equal with a trailing newline", async () => {
    const target = await path("roundtrip.json");
    await writeGlintsLegAtomic(OPEN, target, () => 1);
    const text = await readFile(target, "utf8");
    assert.deepEqual(JSON.parse(text) as GlintsLegFile, OPEN);
    assert.ok(text.endsWith("\n"));
  });

  it("rejects naming the target when the write fails (the parent path is a file)", async () => {
    const blocker = await path("blocker");
    await writeFile(blocker, "not a dir", "utf8");
    await assert.rejects(
      () => writeGlintsLegAtomic(OPEN, join(blocker, "glints-leg.json"), () => 1),
      (error: unknown) => {
        assert.match((error as Error).message, /^glints: atomic write failed for /);
        assert.match((error as Error).message, /glints-leg\.json/);
        return true;
      },
    );
  });
});

describe("nextGlintsLegFile", () => {
  it("ok closes an open episode — the only recovery", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "ok"), CLOSED);
  });

  it("blocked opens a closed episode", () => {
    assert.deepEqual(nextGlintsLegFile(CLOSED, "blocked"), OPEN);
  });

  it("blocked keeps an open episode open", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "blocked"), OPEN);
  });

  it("faulted preserves an open episode (a different failure is not a recovery)", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "faulted"), OPEN);
  });

  it("faulted preserves a closed episode (faulted never opens one — the alarm-free state)", () => {
    assert.deepEqual(nextGlintsLegFile(CLOSED, "faulted"), CLOSED);
  });

  it("an undefined base reads as closed", () => {
    assert.deepEqual(nextGlintsLegFile(undefined, "faulted"), CLOSED);
  });

  it("stamps the current version on every status", () => {
    for (const status of ["ok", "blocked", "faulted"] as const) {
      assert.equal(nextGlintsLegFile(undefined, status).version, 1);
    }
  });
});

describe("flushGlintsLeg", () => {
  it("writes on semantic change and returns true", async () => {
    const target = await path("change.json");
    assert.equal(await flushGlintsLeg(OPEN, target), true);
    assert.deepEqual(await loadGlintsLeg(target), OPEN);
  });

  it("keeps the file byte-identical when nothing changed and returns false", async () => {
    const target = await path("noop.json");
    await flushGlintsLeg(OPEN, target);
    const before = await readFile(target, "utf8");
    assert.equal(await flushGlintsLeg(OPEN, target), false);
    assert.equal(await readFile(target, "utf8"), before);
  });

  it("repairs an unusable current file (malformed compares as different)", async () => {
    const target = await path("repair.json");
    await writeFile(target, "{garbage", "utf8");
    assert.equal(await flushGlintsLeg(CLOSED, target), true);
    assert.deepEqual(await loadGlintsLeg(target), CLOSED);
  });

  it("a failed write warns once and never throws (best-effort — the run stays green)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const blocker = await path("flush-blocker");
    await writeFile(blocker, "not a dir", "utf8");
    const target = join(blocker, "glints-leg.json");
    assert.equal(await flushGlintsLeg(OPEN, target), false);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /glints: .* flush failed — /);
  });
});

describe("GlintsLegLine", () => {
  it("carries the status and the optional detail (the LegLine shape, Slice 8's rendering input)", () => {
    const ok: GlintsLegLine = {
      status: "ok",
      detail: "6 surface(s) walked, 16 enriched of 41 candidates",
    };
    const blocked: GlintsLegLine = { status: "blocked" };
    assert.equal(ok.status, "ok");
    assert.equal(ok.detail, "6 surface(s) walked, 16 enriched of 41 candidates");
    assert.equal(blocked.detail, undefined);
  });
});

describe("glintsEpisodeAlarmDue", () => {
  it("an undefined file reads as alarm-due (the first-ever run — fail-visible)", () => {
    assert.equal(glintsEpisodeAlarmDue(undefined), true);
  });

  it("an open bit reads as not due — one alarm per episode", () => {
    assert.equal(glintsEpisodeAlarmDue(OPEN), false);
  });

  it("a closed bit reads as due", () => {
    assert.equal(glintsEpisodeAlarmDue(CLOSED), true);
  });
});

describe("the episode lifecycle (the composed contract)", () => {
  it("a blocked tick after a closed file is due; the same tick after an open one is not", async () => {
    const target = await path("lifecycle.json");
    // Tick 1: the file is absent — the pre-write read is due, the flush opens the bit.
    const tick1Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick1Base), true);
    await flushGlintsLeg(nextGlintsLegFile(tick1Base, "blocked"), target);
    // Tick 2: still blocked — the pre-write read finds the open bit, the alarm is suppressed.
    const tick2Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick2Base), false);
    await flushGlintsLeg(nextGlintsLegFile(tick2Base, "blocked"), target);
    // Tick 3: recovered — the bit closes, and a later blocked tick alarms again.
    const tick3Base = await loadGlintsLeg(target);
    await flushGlintsLeg(nextGlintsLegFile(tick3Base, "ok"), target);
    const tick4Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick4Base), true);
  });

  it("a faulted tick never opens the episode and never clears one", async () => {
    const target = await path("faulted.json");
    await flushGlintsLeg(nextGlintsLegFile(undefined, "faulted"), target);
    assert.equal(glintsEpisodeAlarmDue(await loadGlintsLeg(target)), true);
    await flushGlintsLeg(nextGlintsLegFile(await loadGlintsLeg(target), "blocked"), target);
    await flushGlintsLeg(nextGlintsLegFile(await loadGlintsLeg(target), "faulted"), target);
    assert.equal(glintsEpisodeAlarmDue(await loadGlintsLeg(target)), false);
  });
});
```


### tests/fetch-glints.test.ts — NEW

```typescript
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
import { join } from "node:path";
import { dirname } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Transporter } from "nodemailer";
import type { GlintsSurface } from "../src/config-file.js";
import {
  type FetchGlintsDeps,
  GLINTS_PACE_MAX_MS,
  GLINTS_PACE_MIN_MS,
  type GlintsAllFaulted,
  type GlintsBlocked,
  type GlintsFetchResult,
  fetchGlintsPosts,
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
const xhr = (status: number, body: string): ResponseLike => ({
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
  const legPath = join(dir, `leg-${(counter += 1)}.json`);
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
```

### tests/probe-glints.test.ts — NEW

```typescript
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
```

### tests/replay-glints.test.ts — NEW

```typescript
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
import { type TestContext, after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  type BodyAnalysis,
  REPLAY_NO_INPUT,
  analyzeRecord,
  isReplayNoInput,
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
      "replay: search — 3 candidate(s)",
      "replay: verdict — 1 record(s): 1 search, 0 fallback, 0 detail — 0 shape fault(s), 0 detail page(s) with JobPosting (0 without)",
    ]);
  });

  it("fallback: the kind line carries the departure arm's body (leg-visible in the record's own discriminator)", async (t) => {
    const lines = await replayLines(t, [record({ ordinal: 2, kind: "fallback" })]);
    assert.deepEqual(lines, [
      "replay: body 2 — fallback glints/react jakarta — HTTP 200 https://glints.com/api/v2-alc/graphql",
      "replay: fallback — 3 candidate(s)",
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
      "replay: fallback — 3 candidate(s)",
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
```

### tests/fixture/glints-search-response.json — NEW

```json
{
  "data": {
    "searchJobsV3": {
      "jobsInPage": [
        {
          "id": "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
          "title": "Senior Frontend Engineer",
          "company": {
            "name": "PT Example",
            "brandName": "Example"
          },
          "city": {
            "name": "Jakarta"
          },
          "salaries": [
            {
              "salaryType": "SALARY",
              "salaryMode": "MONTHLY",
              "maxAmount": 7000000,
              "minAmount": 5000000,
              "CurrencyCode": "IDR"
            }
          ],
          "createdAt": "2026-12-06T03:02:17.481345Z"
        },
        {
          "id": "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f",
          "title": "Backend Engineer",
          "company": {
            "brandName": "Maju Bersama"
          },
          "city": {
            "name": "Bandung"
          },
          "salaries": [],
          "createdAt": "2026-12-06T02:45:00.000Z"
        },
        {
          "id": "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9",
          "title": "Data Analyst",
          "company": {
            "name": "PT Sinar Tech"
          },
          "city": null,
          "salaries": [
            {
              "salaryType": "SALARY",
              "salaryMode": "MONTHLY",
              "maxAmount": 8500000,
              "minAmount": 7000000,
              "CurrencyCode": "IDR"
            }
          ],
          "createdAt": "2026-12-06T01:30:00.000Z"
        }
      ],
      "expInfo": null,
      "hasMore": false
    }
  }
}

```

### tests/fixture/glints-detail-page.html — NEW

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Senior Frontend Engineer — PT Example | Glints</title>
  <!--
    PROVENANCE: a schema-shaped SYNTH of a Glints job detail page, modeled on
    the first-hand probe of 2026-12-05 (the server HTML carries a JSON-LD
    JobPosting block beside a BreadcrumbList). NOT a real capture — the live
    Actions-runner spike (design Slice 10) lands the real body, and the
    replay harness (Slice 11) pins the parser against it.
    EDGES:
    1. the BreadcrumbList block rides BEFORE the JobPosting (the coexistence
       edge — the parser must pick the JobPosting, never the first block)
    2. the description is HTML (a p/ul mix with an entity) — the text
       renderer strips tags and decodes entities
    3. baseSalary carries the schema.org nested MonetaryAmount /
       QuantitativeValue shape (currency + value.{minValue,maxValue,unitText})
    4. experienceRequirements is { monthsOfExperience: 36 }
    5. educationRequirements is { credentialCategory: "Bachelor's degree" }
    6. skills is an array
    In-test mutations: remove the JobPosting block (the 1-of-3 no-block
    page); break the JobPosting JSON (the malformed block).
  -->
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "Lowongan Kerja",
          "item": "https://glints.com/id/lowongan-kerja"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": "Senior Frontend Engineer"
        }
      ]
    }
  </script>
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      "title": "Senior Frontend Engineer",
      "description": "<p>Senior Frontend Engineer untuk tim produk.</p><p>Persyaratan:</p><ul><li>3+ years building production React apps</li><li>Strong TypeScript &amp; Next.js</li></ul>",
      "datePosted": "2026-12-06T03:02:17.481Z",
      "validThrough": "2027-01-06T23:59:59.000Z",
      "baseSalary": {
        "@type": "MonetaryAmount",
        "currency": "IDR",
        "value": {
          "@type": "QuantitativeValue",
          "minValue": 5000000,
          "maxValue": 7000000,
          "unitText": "MONTH"
        }
      },
      "employmentType": "Full-time",
      "skills": ["React", "TypeScript", "Next.js"],
      "educationRequirements": {
        "@type": "EducationalOccupationalCredential",
        "credentialCategory": "Bachelor's degree"
      },
      "experienceRequirements": {
        "@type": "OccupationalExperienceRequirements",
        "monthsOfExperience": 36
      },
      "jobLocation": {
        "@type": "Place",
        "address": {
          "@type": "PostalAddress",
          "addressLocality": "Jakarta"
        }
      }
    }
  </script>
</head>
<body>
  <h1>Senior Frontend Engineer</h1>
  <div>PT Example · Jakarta</div>
</body>
</html>

```

### src/fetch-threads.ts:199 — MODIFY

```typescript
// The production factory: headless, hardened, storage-state aware. Exported
// (design Slice 7) so the hosted glints orchestration (src/fetch-glints.ts)
// can default to the SAME anonymous chromium factory — the logged-out
// Threads walk's zero-arg call shape — without duplicating the dynamic
// import quarantine.
export const chromiumContextFactory: ContextFactory = makeChromiumContextFactory(true);
```

### src/config-file.ts:16-19,43-48,197-201,221-233,265-294,386-407 — MODIFY

```typescript
// A — the Surface union + GlintsSurface (replaces lines 14-22)
/** One surface to sample. `tag` builds the tag-page URL; `url` is verbatim;
 * `linkedin` and `glints` stay valid config values whose raw keyword
 * strings their fetch legs consume directly (neither ever resolves to a
 * URL here — the PC leg takes linkedin, the hosted walk takes glints). */
export type Surface =
  | { type: "tag"; value: string }
  | { type: "url"; value: string }
  | { type: "linkedin"; value: string }
  | { type: "glints"; value: string };

/** One configured linkedin surface (raw keyword string, never a URL). */
export type LinkedinSurface = Extract<Surface, { type: "linkedin" }>;

/** One configured glints surface: a search keyword, or the reserved "all"
 *  value that maps to the empty-SearchTerm main-board query. Never a URL. */
export type GlintsSurface = Extract<Surface, { type: "glints" }>;

// B — PlatformFlags (replaces lines 43-48)
/** Per-platform switches for the three acquisition legs. */
interface PlatformFlags {
  /** Fetch + judge the PC leg pushed LinkedIn payload. */
  linkedin: boolean;
  /** Walk the Threads surfaces. */
  threads: boolean;
  /** Walk the Glints surfaces (the hosted anonymous GraphQL walk). */
  glints: boolean;
}

// C — the readSurfaces discriminator (replaces lines 197-201)
    if (type !== "tag" && type !== "url" && type !== "linkedin" && type !== "glints") {
      throw new Error(
        `config: ${filePath} surface "type" must be "tag", "url", "linkedin", or "glints", got ${JSON.stringify(type)}`,
      );
    }

// D — the tail of readSurfaces (replaces lines 218-232; the rule moves out)
  // The per-platform >=1-surface rule moved to validateConfig (the
  // flag-aware relational check): readSurfaces runs before readPlatforms
  // and cannot see the flags, so a platform switched OFF with zero of its
  // surfaces died here for nothing. Only the duplicate warn stays.
  warnDuplicateSurfaces(out, filePath);
  return out;

// E — validateConfig gains the flag-aware rule (after readPlatforms, before readRecencyHours)
  const surfaces = readSurfaces(record.surfaces, filePath);
  const platforms = readPlatforms(record.platforms, filePath);
  // The flag-aware relational rule (the research checkpoint): a platform
  // switched ON in "platforms" must list at least 1 surface of its type,
  // or the run fails naming the platform. Threads rides the tag+url pair;
  // every other platform maps 1:1 to its surface type. A platform switched
  // OFF with zero of its surfaces is the legitimate parked shape — the
  // old flag-blind >=1-linkedin rule died when a threads+glints config
  // with zero linkedin surfaces became valid.
  const surfaceCounts = new Map<Surface["type"], number>();
  for (const surface of surfaces) {
    surfaceCounts.set(surface.type, (surfaceCounts.get(surface.type) ?? 0) + 1);
  }
  const threadsSurfaceCount = (surfaceCounts.get("tag") ?? 0) + (surfaceCounts.get("url") ?? 0);
  const enabledPlatforms: ReadonlyArray<readonly [name: string, flag: boolean, count: number]> = [
    ["linkedin", platforms.linkedin, surfaceCounts.get("linkedin") ?? 0],
    ["threads", platforms.threads, threadsSurfaceCount],
    ["glints", platforms.glints, surfaceCounts.get("glints") ?? 0],
  ];
  for (const [name, flag, count] of enabledPlatforms) {
    if (flag && count < 1) {
      throw new Error(
        `config: ${filePath} has ${count} ${name} surface(s) — platform "${name}" is enabled in "platforms", so at least 1 is required`,
      );
    }
  }
  const recencyHours = readRecencyHours(record.recencyHours, filePath);

// F — readPlatforms gains glints (the object-message line replaces :80-84; the tail replaces the return)
function readPlatforms(value: unknown, filePath: string): PlatformFlags {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      `config: ${filePath} "platforms" must be an object with "linkedin", "threads", and "glints" boolean members`,
    );
  }

// G — resolveSurfaces: the doc comment + the glints guard
/**
 * Resolve configured surfaces to the URLs Playwright loads. Only threads
 * surfaces resolve: linkedin entries stay valid config, but the PC fetch
 * leg (src/linkedin-fetch.ts) consumes their raw value, and glints entries
 * feed the hosted walk (src/fetch-glints.ts) — so the caller partitions
 * both out first; one reaching this function is a wiring bug and fails
 * visibly.
 */
// AMENDMENT (Slice 11's merged-tree verification): the per-type guard,
// spelled here because the two test pins are the contract — the existing
// linkedin message stays verbatim, the glints arm matches the new pin; a
// merged "linkedin or glints" message breaks the linkedin pin.
    if (surface.type === "linkedin") {
      throw new Error(
        `linkedin surface "${surface.value}" reached resolveSurfaces — a wiring bug: partition linkedin surfaces out before resolving (the PC fetch leg takes their raw value)`,
      );
    }
    if (surface.type === "glints") {
      throw new Error(
        `glints surface "${surface.value}" reached resolveSurfaces — a wiring bug: partition glints surfaces out before resolving (the hosted walk takes their raw value)`,
      );
    }
```

### src/types.ts:15 — MODIFY

```typescript
  /** Which platform minted the post; drives digest marking (src/email.ts).
   *  dedupePosts (src/pipeline-helpers.ts) keys by post.id alone across
   *  platforms, so an id from one platform must provably not collide with
   *  another's: Threads ids are pure digits, LinkedIn ids carry the
   *  urn:li:activity: prefix, and Glints ids are UUIDv4 — the three sets
   *  are disjoint by construction. */
  platform: "threads" | "linkedin" | "glints";
```

### src/linkedin-payload.ts:77-81 — MODIFY

```typescript
  return (
    (entry.type === "tag" ||
      entry.type === "url" ||
      entry.type === "linkedin" ||
      entry.type === "glints") &&
    typeof entry.value === "string" &&
    entry.value.length > 0
  );
```

### src/index.ts:243-245,246-265,271-317,354-362,506-508 — MODIFY

```typescript
// Region 1 — the config-file import (the GlintsSurface type joins the
// partition and the seam):
import {
  type GlintsSurface,
  type LinkedinSurface,
  type ResolvedSurface,
  type WatcherConfig,
  loadWatcherConfig,
  resolveSurfaces,
} from "./config-file.js";

// Region 2 — the fetch-glints import (new, between extract.js and
// fetch-threads.js): the orchestration default + the seam types + the
// tagged-vocabulary guards (the D11 re-exports).
import { extractPosts } from "./extract.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  fetchGlintsPosts,
  isGlintsAllFaulted,
  isGlintsBlocked,
} from "./fetch-glints.js";
import { type ContextFactory, fetchSurfaces, fetchSurfacesAuthenticated } from "./fetch-threads.js";

// Region 3 — the glints-leg import (new, before heartbeat.js):
import type { GlintsLegLine } from "./glints-leg.js";
import { type HeartbeatStats, selectCandidates, sendHeartbeat } from "./heartbeat.js";

// Region 4 — WatcherDeps gains the seam (after the linkedinFetch field):
  /** Glints hosted walk (design Slice 9): the linkedinFetch seam shape —
   *  the module owns the episode sequence (D5: the blocked alarm and the
   *  committed episode bit fire INSIDE fetchGlintsPosts before the tagged
   *  error propagates); this arm catches the tagged vocabulary into the
   *  leg line — FR-8, a dark leg degrades the run, never fails it. Every
   *  other fault stays fail-visible (the D12 mirror). Default:
   *  fetchGlintsPosts. */
  readonly glintsFetch?: (
    surfaces: readonly GlintsSurface[],
    deps: FetchGlintsDeps,
  ) => Promise<GlintsFetchResult>;

// Region 5 — the resolution + the startup platforms log (replaces
// on-disk :242-245):
  const linkedinFetch = deps.linkedinFetch ?? readPayloadPosts;
  const glintsFetch = deps.glintsFetch ?? fetchGlintsPosts;
  console.log(
    `watch: platforms: linkedin=${config.platforms.linkedin ? "on" : "off"}, threads=${config.platforms.threads ? "on" : "off"}, glints=${config.platforms.glints ? "on" : "off"}`,
  );

// Region 6 — the D14 startup comment + the partition (replaces on-disk
// :246-265):
  // D14: labels come from the RAW config partition, not the resolved array,
  // and they stay raw when a platform flag is off — this line mirrors
  // watcher.config.json surfaces array, linkedin and glints included. The
  // platforms line above carries what this run enables. Labels: tag/<value>,
  // url verbatim, linkedin/<value>, glints/<value>.
  console.log(`watch: surfaces: ${config.surfaces.map(surfaceLabel).join(", ")}`);
  // Raw partition, gated by the platforms flags: a false flag empties its arm —
  // the fetch stage existing empty-guards then skip the platform with no new
  // skip machinery. The PC leg payload reader takes the fixed repo path (no
  // surface arguments), the walker takes resolved threads records, and the
  // hosted glints walk takes its raw keyword records. Slice 3 narrows
  // ResolvedSurface.platform to "threads"; partitioning here keeps linkedin
  // AND glints entries out of resolveSurfaces — a glints surface that slipped
  // past the negative filter would fall into the threads bucket and
  // mis-resolve through the url fall-through (the wiring bug the type system
  // cannot catch; the resolveSurfaces guard is the backstop, the partition
  // is the fix).
  const linkedinSurfaces = config.surfaces.filter(
    (surface): surface is LinkedinSurface =>
      surface.type === "linkedin" && config.platforms.linkedin,
  );
  const glintsSurfaces = config.surfaces.filter(
    (surface): surface is GlintsSurface => surface.type === "glints" && config.platforms.glints,
  );
  const surfaces = resolveSurfaces(
    config.surfaces.filter(
      (surface) =>
        surface.type !== "linkedin" && surface.type !== "glints" && config.platforms.threads,
    ),
  );

// Region 7 — the acquisition stage: the leg variables (replacing on-disk
// :271) and the third arm (inserted after the linkedin arm, before the
// D13 return):
  let linkedinLeg: LegLine | undefined;
  let glintsLeg: GlintsLegLine | undefined;

      let glintsPosts: Post[] = [];
      if (glintsSurfaces.length > 0) {
        // The hosted anonymous walk (design Slice 9): the module owns the
        // episode sequence (D5 — the blocked alarm and the committed bit
        // fire INSIDE fetchGlintsPosts before the tagged error propagates),
        // so this arm only catches the tagged vocabulary into the leg line:
        // FR-8, a dark leg degrades the run, never fails it. Every other
        // fault stays fail-visible (the D12 mirror) — the raw propagate is
        // the hosted arm's belt business, not a silent swallow.
        try {
          const read = await glintsFetch(glintsSurfaces, {
            contextFactory: deps.contextFactory,
            env,
            transport: deps.transport,
            now,
          });
          glintsPosts = read.posts;
          glintsLeg = read.leg;
        } catch (error) {
          if (isGlintsBlocked(error)) {
            glintsLeg = { status: "blocked", detail: error.reason };
          } else if (isGlintsAllFaulted(error)) {
            glintsLeg = { status: "faulted", detail: error.message };
          } else {
            throw error;
          }
        }
      }
      // D13: ONE return. The old early returns (empty-pool guard, logged-out
      // arm) silently dropped LinkedIn posts on a linkedin-only config with
      // a Threads secret.
      return [...threadsPosts, ...linkedinPosts, ...glintsPosts];

// Region 8 — the HeartbeatStats spread (replaces on-disk :373):
    ...(linkedinLeg !== undefined ? { linkedinLeg } : {}),
    ...(glintsLeg !== undefined ? { glintsLeg } : {}),

// Region 9 — the parked gate (replaces on-disk :354-359):
  // All three platforms off: the parked run. The secret resolve above already ran
  // (locked discover decision — a malformed LLM_ACCOUNTS still exits 1 while
  // parked, the recorded trade untouched), and nothing below this line runs:
  // no state read, no heartbeat, no state write. The Gate-1 return shape keeps
  // the parked tick indistinguishable from a nothing-unseen tick to callers.
  if (!config.platforms.linkedin && !config.platforms.threads && !config.platforms.glints) {

// Region 10 — the notify filter (replaces on-disk :506-508):
    const notifySurfaces = config.surfaces.filter((surface) =>
      surface.type === "linkedin"
        ? config.platforms.linkedin
        : surface.type === "glints"
          ? config.platforms.glints
          : config.platforms.threads,
    );
```

### src/email.ts:136,250-290,384-427 — MODIFY

```typescript
// Region 1 — the digest item's platform marker (the was-binary line 136;
// D10's token; the threads and linkedin arms stay byte-identical):
  const items = posts.map((post, index) => {
    const author = post.author.replace(/^@+/, "");
    const platformToken =
      post.platform === "threads" ? "" : post.platform === "linkedin" ? "[linkedin] " : "[glints] ";
    return `${index + 1}. ${platformToken}${post.text}\n   — @${author}\n   ${post.permalink}`;
  });

// Region 2 — the glints blocked-leg alarm (Slice 5, unchanged; appended at
// the file's end after sendHaltAlarm):
/**
 * Build the plain-text body for the Glints blocked-leg alarm (design D5).
 * One email per episode, sent by the hosted watch run's fetch stage when
 * the anonymous walk is challenged (D11's blocked state — the persistent
 * death); the committed state/glints-leg.json episode bit gates it. The
 * body names the remedy — the probe dispatch — so the operator can act
 * without opening the docs.
 */
export function buildGlintsBlockedAlarmText(reason: string): string {
  return [
    "The Glints fetch leg is blocked.",
    "",
    `Signature: ${reason}`,
    "",
    "The run degrades to threads+linkedin; the next tick retries the walk.",
    "A blocked leg means Glints challenged the anonymous walk (the",
    "datacenter-IP Cloudflare signal).",
    "",
    "To diagnose: dispatch the probe-glints workflow (Actions → probe-glints",
    "→ Run workflow) and read the log; the captures artifact holds the",
    "challenge bodies for offline replay.",
    "The leg self-heals when the challenge clears; no restart is needed.",
  ].join("\n");
}

/**
 * Send the glints blocked-leg alarm through the same Gmail transport as
 * the digest. The fetch-stage caller owns the best-effort try/catch
 * policy — a broken GMAIL_* configuration must not fail a degraded run.
 */
export async function sendGlintsBlockedAlarm(
  reason: string,
  config: EmailConfig,
  transport?: Transporter,
): Promise<string | undefined> {
  const messageId = await sendText(
    "Glints fetch leg blocked — run degrades to threads+linkedin",
    buildGlintsBlockedAlarmText(reason),
    config,
    transport,
  );
  console.log("email: sent glints blocked alarm");
  return messageId;
}
```
### src/pipeline-helpers.ts:16-20 — MODIFY

```typescript
/** D14 log label for one raw config surface. */
export function surfaceLabel(surface: Surface): string {
  if (surface.type === "linkedin") return `linkedin/${surface.value}`;
  if (surface.type === "glints") return `glints/${surface.value}`;
  if (surface.type === "tag") return `tag/${surface.value}`;
  return surface.value; // url surfaces log verbatim
}
```

### src/heartbeat.ts:31-41,121-129 — MODIFY

```typescript
// Region 1 — the import (alphabetical, before the linkedin-payload import):
import type { GlintsLegLine } from "./glints-leg.js";

// Region 2 — HeartbeatStats gains the field after linkedinLeg:
  /** Glints leg state (D11): attached only when the glints walk ran this run. */
  glintsLeg?: GlintsLegLine;

// Region 3 — the line builder (after the linkedinLegLine precedent):
/**
 * The Glints leg line inside the heartbeat funnel (D10/D11): ok names the
 * walk counts, BLOCKED names the challenge (the persistent death — one
 * alarm per episode, D5), faulted names the schema break. Three states,
 * always exactly one line — like the LinkedIn line, the run log tells
 * why, this line says how dark the leg is.
 */
export function glintsLegLine(leg: GlintsLegLine): string {
  const detail = leg.detail !== undefined && leg.detail !== "" ? ` — ${leg.detail}` : "";
  if (leg.status === "ok") return `Glints leg: ok${detail}`;
  if (leg.status === "blocked") return `Glints leg: BLOCKED${detail}`;
  return `Glints leg: faulted${detail}`;
}

// Region 4 — buildHeartbeatBody: the glints line between the linkedin line
// and the degraded line:
    ...(stats.linkedinLeg !== undefined ? [`  ${linkedinLegLine(stats.linkedinLeg)}`] : []),
    ...(stats.glintsLeg !== undefined ? [`  ${glintsLegLine(stats.glintsLeg)}`] : []),
    ...(stats.degradedAccounts !== undefined ? [`  ${stats.degradedAccounts}`] : []),
```

### watcher.config.json — MODIFY

```json
// Slice 9 MERGED EDIT (the Slice-1 platforms member + the Slice-9
// surfaces): the three glints surfaces join the config beside the
// required platforms.glints member. THE FLAG STAYS FALSE — the spike
// gate (the Ordering Constraints): the first hosted run that turns
// platforms.glints on waits for a green probe-glints dispatch (Slice
// 10); until then the partition routes the surfaces to the hosted walk
// only in code, the flag empties the arm, and the run stays green.
// (The Slice-1 safety note still holds in reverse: with the partition
// now fixed, a glints surface committed beside a false flag is the
// legitimate parked shape — the load's flag-aware rule accepts surfaces
// listed under a disabled platform.) The reserved "all" value maps to
// the empty-SearchTerm main-board query (D6).

// Region 1 — the surfaces array's tail (appended after the last
// linkedin entry):
      {
         "type":"glints",
         "value":"react jakarta"
      },
      {
         "type":"glints",
         "value":"developer indonesia"
      },
      {
         "type":"glints",
         "value":"all"
      }

// Region 2 — the platforms block (the Slice-1 member, flag false):
   "platforms":{
      "linkedin":true,
      "threads":true,
      "glints":false
   },
```

### package.json:9-24,13,15 — MODIFY

```json
// Region 1 — the scripts block (Slice 10's probe entry after
// "probe-linkedin"; Slice 11's replay entry after "replay-linkedin"):
"probe-glints": "tsx scripts/probe-glints.ts",
...
"replay-linkedin": "tsx scripts/replay-linkedin.ts",
"replay-glints": "tsx scripts/replay-glints.ts",

// Region 2 — the lint list (Slice 10 appended scripts/probe-glints.ts;
// Slice 11 appends scripts/replay-glints.ts after it, before
// scripts/hooks):
scripts/replay-linkedin.ts scripts/probe-glints.ts scripts/replay-glints.ts scripts/hooks

// Region 3 — the format list (the same tail, no scripts/hooks):
scripts/replay-linkedin.ts scripts/probe-glints.ts scripts/replay-glints.ts
```

### .github/workflows/watch.yml — MODIFY (the Commit state step)

```yaml
          # The glints leg file joins the success-path commit set — guarded
          # (the judge-health shape): a glints-off run, or a tick whose leg
          # never opened an episode, leaves the file absent until the first
          # live blocked tick, and an unconditional add of an absent
          # pathspec is fatal under the step's implicit bash -e.
          if [ -f state/glints-leg.json ]; then
            git add state/glints-leg.json
          fi
```
### scripts/commit-state-rebase.sh — MODIFY (the conflict-skip set)

```bash
// Region 1 — the header's committed-state-file set (replaces the three-file list):
# (state/seen-posts.json, state/judge-ceilings.json,
# state/judge-health.json, state/glints-leg.json) is skipped whole (the
# next run re-judges, or the next probe run overwrites; one duplicate
# digest or one stale-ceiling stretch is the accepted cost) instead of
# failing the run.

// Region 2 — the skip-set case arm (the set-membership literal):
          "" | state/seen-posts.json | state/judge-ceilings.json | state/judge-health.json | state/glints-leg.json) ;;

// Region 3 — the deviation ledger (the sixth entry, after the fifth):
# four committed state files — the glints leg episode bit rides the watch
# job's Commit state step beside the health file (no new invocation; the
# file is absent from every checkout until the first live blocked tick).
# Everything else is a verbatim move of watch.yml's
# former :123-167.
```
### tests/config-file.test.ts — MODIFY

```typescript
// - VALID platforms: `{ linkedin: true, threads: true }` -> `{ linkedin: true, threads: true, glints: false }`
// - The happy-path shape-assert gains: `assert.equal(typeof config.platforms.glints, "boolean");`
// - "accepts both platforms off": literal + deepEqual gain `glints: false`
// - "accepts each single platform off": the two loop literals gain `glints: false`
// - "rejects zero linkedin surfaces": expectation changes from /0 linkedin surfaces — at least 1 is required/ to /0 linkedin surface\(s\) — platform "linkedin" is enabled/
// - REVISION (the verifier's VIOLATION): the four pure-linkedin count tests — "accepts five linkedin surfaces and keeps their values", "accepts one linkedin surface", "accepts four linkedin surfaces", "accepts six linkedin surfaces" — each gain `platforms: { linkedin: true, threads: false, glints: false }`. Their surfaces arrays are linkedin-only, so the flag-aware rule (threads enabled + 0 threads surfaces throws) would kill them; disabling threads keeps the count tests purely about linkedin. The same override applies to the "warns once even when a surface is listed three times" duplicate-surfaces test (linkedin-only surfaces, found by the Slice-4 merged run). The fifth ("accepts five linkedin surfaces mixed with threads surfaces") already carries a tag+url pair, so it passes unchanged.
// New blocks:

describe("glints surfaces", () => {
  it("accepts glints surfaces and keeps their values", async () => {
    const GLINTS = [
      { type: "glints", value: "react jakarta" },
      { type: "glints", value: "developer indonesia" },
    ];
    const path = await writeConfig({ ...VALID, surfaces: [...VALID.surfaces, ...GLINTS] });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces.slice(-2), GLINTS);
  });

  it("accepts the reserved 'all' value (the main-board query)", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "glints", value: "all" }],
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces.at(-1), { type: "glints", value: "all" });
  });

  it("rejects an empty glints surface value", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "glints", value: "  " }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface "value" must be a non-empty string/,
    );
  });
});

// In the "platforms" describe:

  it("rejects a missing platforms.glints member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true },
    });
    await assert.rejects(() => loadWatcherConfig(path), /"platforms\.glints" is required/);
  });

  it("rejects a non-boolean platforms.glints member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true, glints: "yes" },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"platforms\.glints" must be a boolean, got "yes"/,
    );
  });

// New describe:

describe("surface count per enabled platform (the flag-aware rule)", () => {
  it("rejects zero glints surfaces when glints is enabled", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true, glints: true },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /0 glints surface\(s\) — platform "glints" is enabled/,
    );
  });

  it("accepts zero glints surfaces when glints is disabled (the spike-gate shape)", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    assert.equal(config.platforms.glints, false);
  });

  it("accepts zero linkedin surfaces when linkedin is disabled (the threads+glints shape)", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring" },
        { type: "glints", value: "react jakarta" },
      ],
      platforms: { linkedin: false, threads: true, glints: true },
    });
    const config = await loadWatcherConfig(path);
    assert.equal(config.surfaces.filter((s) => s.type === "linkedin").length, 0);
  });

  it("rejects zero threads surfaces when threads is enabled", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: VALID.surfaces.filter((s) => s.type === "linkedin"),
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /0 threads surface\(s\) — platform "threads" is enabled/,
    );
  });

  it("accepts every platform off with surfaces listed (the parked shape)", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: false, threads: false, glints: false },
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.platforms, { linkedin: false, threads: false, glints: false });
  });
});

// In the "resolveSurfaces" describe:

  it("fails visibly when a glints surface reaches resolveSurfaces (the glints walk consumes them raw)", () => {
    assert.throws(
      () => resolveSurfaces([{ type: "glints", value: "react jakarta" }]),
      /glints surface "react jakarta" reached resolveSurfaces/,
    );
  });
```

### tests/fetch-linkedin.test.ts:53 — MODIFY (the closed set's typecheck tail)

```typescript
// - tests/fetch-linkedin.test.ts:53, tests/probe-linkedin.test.ts:46, tests/watch-linkedin.test.ts:34 — `platforms: { linkedin: true, threads: true },` gains `glints: false`
// - tests/index.test.ts:52 (MIXED_CONFIG) and :820/:874/:899 (the three overrides) — each platforms literal gains `glints: false`
```

### tests/index.test.ts:52,820,874,899 — MODIFY (the closed set's typecheck tail; slice 9 adds the wiring tests)

```typescript
// - tests/fetch-linkedin.test.ts:53, tests/probe-linkedin.test.ts:46, tests/watch-linkedin.test.ts:34 — `platforms: { linkedin: true, threads: true },` gains `glints: false`
// - tests/index.test.ts:52 (MIXED_CONFIG) and :820/:874/:899 (the three overrides) — each platforms literal gains `glints: false`
```

### tests/probe-linkedin.test.ts:46 — MODIFY (the closed set's typecheck tail)

```typescript
// - tests/fetch-linkedin.test.ts:53, tests/probe-linkedin.test.ts:46, tests/watch-linkedin.test.ts:34 — `platforms: { linkedin: true, threads: true },` gains `glints: false`
// - tests/index.test.ts:52 (MIXED_CONFIG) and :820/:874/:899 (the three overrides) — each platforms literal gains `glints: false`
```

### tests/watch-linkedin.test.ts:34 — MODIFY (the closed set's typecheck tail)

```typescript
// - tests/fetch-linkedin.test.ts:53, tests/probe-linkedin.test.ts:46, tests/watch-linkedin.test.ts:34 — `platforms: { linkedin: true, threads: true },` gains `glints: false`
// - tests/index.test.ts:52 (MIXED_CONFIG) and :820/:874/:899 (the three overrides) — each platforms literal gains `glints: false`
```

### tests/index.test.ts — MODIFY

```typescript
// The closed-set tail (Slice 1's PlatformFlags requirement): every
// platforms literal in this file gains the required glints member.
// - CONFIG (the base literal):
//     platforms: { linkedin: true, threads: true, glints: false },
// - the "threads off" test's override:
//     config: { ...MIXED_CONFIG, platforms: { linkedin: true, threads: false, glints: false } },
// - the "linkedin off" test's override:
//     config: { ...MIXED_CONFIG, platforms: { linkedin: false, threads: true, glints: false } },
// - the "both off" test's override:
//     config: { ...MIXED_CONFIG, platforms: { linkedin: false, threads: false, glints: false } },

// The import list gains (the config-file import widened; the new
// fetch-glints import between config.js and fetch-threads.js):
import type { GlintsSurface, Surface, WatcherConfig } from "../src/config-file.js";
import { LINKEDIN_PAYLOAD_PATH } from "../src/config.js";
import { type GlintsFetchResult, glintsAllFaulted, glintsBlocked } from "../src/fetch-glints.js";

// The new helpers (after the payloadRead helper) and config (after
// MIXED_CONFIG):

/** A UUID-shaped glints job id (cross-slice consistent with the glints suites' fixture ids). */
const GLINTS_ID = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";

/** One glints post (the hosted walk's minted shape): UUID id, company
 *  author, slugless detail permalink. The optional stamps mirror the
 *  walk's stamp-at-slot-write — a glints post joins a surface email only
 *  when its stamp names a configured surface (D3). */
const glintsPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "glints",
  id,
  text: `Glints hiring post ${id}`,
  author: "PT Example",
  permalink: `https://glints.com/id/opportunities/jobs/${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The glints test surface, stamped as the walk stamps at slot write. */
const stampedGlintsPost = (id: string): Post =>
  glintsPost(id, [{ type: "glints", value: "react jakarta" }]);

/** A glintsFetch double (the linkedinFetch seam shape): records the
 *  surfaces it received so a test can pin the partition. */
function recordingGlintsFetch(
  result: GlintsFetchResult,
  calls: GlintsSurface[] = [],
): (surfaces: readonly GlintsSurface[]) => Promise<GlintsFetchResult> {
  return async (surfaces) => {
    calls.push(...surfaces);
    return result;
  };
}

/** The three-platform shape: the tag surface, one linkedin surface, one glints surface. */
const GLINTS_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
    { type: "glints", value: "react jakarta" },
  ],
  platforms: { linkedin: true, threads: true, glints: true },
};

// The new describe (after the "per-surface notify loop (email-per-surface)"
// describe):

describe("glints wiring (the third acquisition arm)", () => {
  it("routes glints surfaces to the hosted walk, never to resolveSurfaces (the partition regression)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const urls: string[] = [];
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-partition.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([
          { id: id19(50), text: "Hiring: react developer, remote" },
        ]),
        urls,
      }),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The glints surface reached the hosted walk (never resolveSurfaces —
    // the negative partition once let it fall into the threads bucket and
    // mis-resolve through the url fall-through; the guard is the backstop,
    // the partition is the fix).
    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.ok(urls.every((url) => !url.includes("glints.com")));
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // The startup lines render the three-way platform state and the raw
    // D14 surface mirror (glints included, flag on).
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /watch: platforms: linkedin=on, threads=on, glints=on/.test(line)),
    );
    assert.ok(
      lines.some((line) => /watch: surfaces: tag\/hiring, glints\/react jakarta/.test(line)),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(50)].sort());
  });

  it("walks all three platforms: threads + the linkedin payload + the hosted glints walk, one email per surface in config order", async () => {
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-third-arm.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(51), text: "Hiring: python developer, jakarta remote" }]),
      ),
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    // One email per surface, config order (D6): tag, linkedin, glints.
    assert.equal(subjects.length, 3);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    assert.equal(subjects[2], `1 new job post — glints: "react jakarta"`);
    // The glints email carries the [glints] token (D10) and the slugless
    // detail permalink...
    assert.ok(texts[2]?.includes("1. [glints] Glints hiring post"));
    assert.ok(texts[2]?.includes(`https://glints.com/id/opportunities/jobs/${GLINTS_ID}`));
    // ...and an ok linkedin leg renders no rider on any email (D13).
    assert.ok(!texts[2]?.includes("LinkedIn leg:"));
    // All three platform id forms reached the state file (the id-collision
    // contract's three disjoint sets in one commit).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [GLINTS_ID, id19(51), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
  });

  it("the notify loop's three-way filter: a glints match joins the glints email, and the not-ok linkedin leg rider rides it (FR9)", async () => {
    const statePath = await tempStatePath("glints-notify-three-way.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(53), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "stale", "payload 3h old"),
      glintsFetch: recordingGlintsFetch({
        posts: [stampedGlintsPost(GLINTS_ID)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The stale linkedin leg contributed no posts; the tag and glints
    // matches each join their own surface email...
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // ...and the not-ok leg rider rides EVERY surface email, the glints
    // one included (FR9 — riders are per-email, not per-run).
    for (const text of texts) {
      assert.ok(text?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
    }
    assert.ok(texts[1]?.includes("1. [glints] Glints hiring post"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(53)].sort());
  });

  it("glints off: the hosted walk never runs and the glints surface stays out of the notify loop", async () => {
    const statePath = await tempStatePath("glints-off.json");
    const { transport, subjects } = recordingTransport();
    let glintsCalls = 0;

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: false },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(54), text: "Hiring: vue developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        glintsCalls += 1;
        return { posts: [], leg: undefined };
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The flag emptied the arm (the parked-arm precedent): the walk never
    // ran, no glints email exists, and the threads match flowed through.
    assert.equal(glintsCalls, 0);
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(54)]);
  });

  it("all three platforms off: the parked run fetches nothing, emails nothing, and never touches state", async () => {
    const statePath = await tempStatePath("glints-parked.json");
    const { transport, subjects } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...MIXED_CONFIG,
        surfaces: [...MIXED_CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: false, threads: false, glints: false },
      },
      contextFactory: async () => {
        throw new Error("no fetch stage work may run while every platform is off");
      },
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([], "absent");
      },
      glintsFetch: async () => {
        throw new Error("the glints walk must not run while every platform is off");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 0);
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(subjects.length, 0); // no heartbeat, no digest
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // never read, never written
  });

  it("degrades a blocked glints leg: no glints posts, the run stays green, and the leg line rides the heartbeat (FR-8)", async () => {
    const statePath = await tempStatePath("glints-blocked-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(55), text: "Hiring: golang developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsBlocked("HTTP 403 — the firewall page");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The tagged error degraded to a leg line (the episode sequence — the
    // alarm and the committed bit — fired inside the walk before the
    // throw): the threads post judged, the run completed green, and the
    // Gate-2 heartbeat carries the blocked glints leg.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(texts[0]?.includes("Glints leg: BLOCKED — HTTP 403 — the firewall page"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(55)]);
  });

  it("degrades an all-faulted glints leg the same way — the schema-break signature stays alarm-free", async () => {
    const statePath = await tempStatePath("glints-faulted-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(56), text: "Hiring: rust developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsAllFaulted(1);
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Faulted is alarm-free (D11): the leg line renders, the run stays
    // green, and no episode bit opens (a different failure is not a
    // recovery — the walk's own sequence owns that distinction).
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes(
        "Glints leg: faulted — glints-walk: all 1 surface(s) faulted — nothing fetched",
      ),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(56)]);
  });

  it("propagates an unanticipated glints fault raw — no silent swallow, no state write (the D12 mirror)", async () => {
    const statePath = await tempStatePath("glints-raw-propagate.json");
    const { transport } = recordingTransport();
    let caught: unknown;

    try {
      await runWatcher({
        env: BASE_ENV,
        config: {
          ...CONFIG,
          surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
          platforms: { linkedin: true, threads: true, glints: true },
        },
        // AMENDMENT (Slice 11's merged-tree verification): a non-empty
        // graphql body — the threads all-fail gate (src/fetch-threads.ts,
        // results.length === 0) throws before the glints arm runs, so the
        // empty body never let the glints fault surface.
        contextFactory: singlePageContextFactory(
          graphqlBody([{ id: id19(58), text: "Hiring: ruby developer, remote" }]),
        ),
        linkedinFetch: async () => payloadRead([], "absent"),
        glintsFetch: async () => {
          throw new Error("browser launch exploded");
        },
        fetchFn: judgeFetch({ relevant: true, locationOk: true }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
    } catch (error) {
      caught = error;
    }

    // Only the tagged vocabulary is the designated cross-module signal:
    // every other fault stays fail-visible (the raw propagate is the
    // hosted arm's belt business).
    assert.match((caught as Error).message, /browser launch exploded/);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("renders the ok glints leg line on the Gate-2 heartbeat (the walk's counts ride the funnel block)", async () => {
    const statePath = await tempStatePath("glints-ok-heartbeat.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(57), text: "Hiring: elm developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [],
        leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 0 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // A zero-candidate glints surface is success (defb8af): the leg line
    // renders ok with the walk's counts on the Gate-2 heartbeat.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 0 enriched of 0 candidates"),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(57)]);
  });
});
```

### tests/email.test.ts — MODIFY

```typescript
// - the import list gains buildGlintsBlockedAlarmText (beside buildHaltAlarmText) and
//   sendGlintsBlockedAlarm (beside sendHaltAlarm) — Slice 5
// Slice 8 additions (the glints rendering pins): one assert appended to the
// existing renderSurface test, one new it in buildSurfaceSubject, one new it
// in buildSurfaceDigest (the [glints] token).

// --- the existing renderSurface test gains the glints pin (inside its it):
    assert.equal(
      renderSurface({ type: "glints", value: "react jakarta" }),
      `glints: "react jakarta"`,
    );

// --- buildSurfaceSubject gains:
  it("renders the glints surface with the quoted value", () => {
    assert.equal(
      buildSurfaceSubject({ type: "glints", value: "react jakarta" }, 3),
      `3 new job posts — glints: "react jakarta"`,
    );
  });

// --- buildSurfaceDigest gains:
  it("marks glints item lines with the [glints] token (D10)", () => {
    const digest = buildSurfaceDigest({ type: "glints", value: "react jakarta" }, [
      {
        platform: "glints",
        id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
        text: "Senior Frontend Engineer — PT Example",
        author: "PT Example",
        permalink: "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
        timestamp: "2026-12-06T03:02:17.481Z",
      },
    ]);
    assert.ok(digest !== null);
    assert.ok(
      digest.includes(
        "1. [glints] Senior Frontend Engineer — PT Example\n   — @PT Example\n   https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
      ),
    );
  });

// --- the Slice-5 alarm describe (appended after the halt-latch alarm
// describe; unchanged by Slice 8):
describe("glints blocked-leg alarm (design D5)", () => {
  it("builds a body that names the signature, the degradation, and the probe dispatch", () => {
    const text = buildGlintsBlockedAlarmText("HTTP 403 — Just a moment... challenge page");
    assert.ok(text.includes("blocked"));
    assert.ok(text.includes("threads+linkedin"));
    assert.ok(text.includes("probe-glints"));
    assert.ok(text.includes("HTTP 403 — Just a moment... challenge page"));
    assert.ok(text.includes("self-heals"));
  });

  it("sends a subject naming the state and the degradation through the injected transport", async () => {
    let captured: unknown = null;
    const mockTransport = {
      sendMail: async (o: unknown) => {
        captured = o;
        return { messageId: "m-glints-blocked" };
      },
    } as unknown as Transporter;
    const config: EmailConfig = { user: "a@b.c", pass: "pw" };
    const messageId = await sendGlintsBlockedAlarm("challenge page", config, mockTransport);
    assert.equal(messageId, "m-glints-blocked");
    const mail = captured as { subject: string; text: string };
    assert.match(mail.subject, /Glints fetch leg blocked — run degrades to threads\+linkedin/);
    assert.ok(mail.text.includes("challenge page"));
  });

  it("throws fail-visible when the transport fails", async () => {
    const mockTransport = {
      sendMail: async () => {
        throw new Error("SMTP connection timeout");
      },
    } as unknown as Transporter;
    const config: EmailConfig = { user: "a@b.c", pass: "pw" };
    await assert.rejects(
      () => sendGlintsBlockedAlarm("challenge", config, mockTransport),
      /email: failed to send: SMTP connection timeout/,
    );
  });
});
```

### tests/heartbeat.test.ts — MODIFY

```typescript
// - the import list gains glintsLegLine (beside linkedinLegLine)
// New blocks:

describe("glintsLegLine (D10/D11)", () => {
  it("renders ok with the walk counts", () => {
    assert.equal(
      glintsLegLine({
        status: "ok",
        detail: "6 surface(s) walked, 16 enriched of 41 candidates",
      }),
      "Glints leg: ok — 6 surface(s) walked, 16 enriched of 41 candidates",
    );
  });

  it("renders BLOCKED with the challenge detail (the persistent death)", () => {
    assert.equal(
      glintsLegLine({ status: "blocked", detail: "HTTP 403 — the firewall page" }),
      "Glints leg: BLOCKED — HTTP 403 — the firewall page",
    );
  });

  it("renders faulted with the schema-break detail", () => {
    assert.equal(
      glintsLegLine({ status: "faulted", detail: "all 6 surface(s) faulted" }),
      "Glints leg: faulted — all 6 surface(s) faulted",
    );
  });

  it("omits the suffix when no detail rides", () => {
    assert.equal(glintsLegLine({ status: "blocked" }), "Glints leg: BLOCKED");
  });
});

// --- buildHeartbeatBody gains (after the "omits the leg line entirely when
// the reader never ran" test):
  it("renders the glints leg line inside the funnel block when the walk ran", () => {
    const body = buildHeartbeatBody(
      {
        ...STATS,
        glintsLeg: {
          status: "ok",
          detail: "2 surface(s) walked, 3 enriched of 3 candidates",
        },
      },
      [],
      NOW,
    );
    assert.ok(body.includes("  Glints leg: ok — 2 surface(s) walked, 3 enriched of 3 candidates"));
  });

  it("renders both leg lines in order when both walks ran", () => {
    const body = buildHeartbeatBody(
      {
        ...STATS,
        linkedinLeg: { status: "ok", detail: "payload 3 min old" },
        glintsLeg: { status: "ok", detail: "2 surface(s) walked, 3 enriched of 3 candidates" },
      },
      [],
      NOW,
    );
    const linkedinAt = body.indexOf("  LinkedIn leg: ok — payload 3 min old");
    const glintsAt = body.indexOf(
      "  Glints leg: ok — 2 surface(s) walked, 3 enriched of 3 candidates",
    );
    assert.ok(linkedinAt >= 0);
    assert.ok(glintsAt > linkedinAt);
  });

  it("omits the glints leg line entirely when the walk never ran", () => {
    assert.ok(!buildHeartbeatBody(STATS, [], NOW).includes("Glints leg:"));
  });
```

### README.md — MODIFY

````markdown
// Region 1 — the header + intro (the third platform + the fourth state
// file; replaces the on-disk header block):
# loker-watcher

Threads + LinkedIn + Glints #hiring Indonesia job alerts. A GitHub Actions
workflow loads the surfaces listed in `watcher.config.json` every 10 minutes,
asks an LLM to judge posts against the configured keywords (Indonesia or remote
roles), and emails new matches as a plain-text digest. LinkedIn posts ride a
separate always-on loop on the developer's PC: a real browser walks the
LinkedIn content-search page for each surface and pushes
`state/linkedin-posts.json`, which the hosted run reads. Glints posts ride a
hosted anonymous walk in the same Actions run: a real browser page queries the
no-auth Glints GraphQL jobs API and enriches the newest postings from their
detail pages. No web UI; persistence is four committed state files:
`state/seen-posts.json` (seen ids), `state/judge-ceilings.json` (the judge's
per-account ceilings), `state/judge-health.json` (per-account provider
health: hard-failure streaks and the outage-episode bit), and
`state/glints-leg.json` (the Glints leg's blocked-episode bit).

// Region 2 — the Pipeline list: the glints leg inserts as step 3; the
// old steps 3-10 renumber to 4-11. Steps 4-8 are the old 3-7 renumbered
// VERBATIM — step 7 carries the full on-disk judge documentation of the
// old step 6 (the keywords criterion, the bulk-miss fallback, the
// deferred batch, the 429 cooldown, the park budget, the exhaustion
// alarm, the ceilings dispatch, the health circuit), only renumbered.
// Step 3 is new; steps 9 and 11 carry content changes:

3. Glints surfaces ride a hosted anonymous walk in the same Actions run:
   one browser page loads the allowed Glints main board, and each
   surface's `searchJobsV3` GraphQL POST fires from inside that page
   (same-origin, so the page's cookies and fingerprint ride the call).
   Candidates are sorted client-side by the payload's `createdAt`, and
   the newest `ENRICHMENT_CAP` across all glints surfaces navigate their
   detail pages so the salary, requirements, and location merge into the
   judged text. Capped-out candidates are dropped entirely — never
   judged, never marked seen — so they retry on the next tick. A
   Cloudflare challenge engages the explore-capture fallback arm (the
   one deliberate robots.txt departure, recorded in the design and
   leg-visible in the captures); a persistent challenge sends ONE alarm
   per episode and degrades the run to threads+linkedin.

4. Posts are deduplicated across surfaces and platforms.
5. Posts older than `recencyHours` are dropped.
6. Posts already in `state/seen-posts.json` are dropped.
7. Every surviving post goes to the LLM judge in ~10-post bulk calls. The
   `keywords` list is sent as the relevance criterion; a post the bulk
   response misses falls back to a single-post call. A batch the endpoint
   does not answer is deferred whole. Those posts stay unseen and retry
   on the next run. Accounts come from the `LLM_ACCOUNTS` pool: an HTTP 429
   cools that account for 60 seconds and dispatches re-scan past cooling
   accounts; when every account is cooling, calls park up to a shared
   3-minute wait budget, then an exhausted pool sends one alarm email and
   fails the run. Dispatches spread across the pool: each call starts at
   the next account, every account is capped at its probe-measured
   in-flight ceiling, and as many batches run at once as the ceilings add
   up to (`state/judge-ceilings.json`; an account without a reading is
   capped at 1 until the next probe run).

   An account that hard-fails (HTTP 5xx after backoff, 401/403, or a
   network error, never a 429) on two consecutive runs is capped at one
   request per run: the next run's single dispatch is a half-open probe,
   and a success restores its full ceiling for the rest of that run. The
   marks live in `state/judge-health.json` and self-heal: a stale mark
   costs at most the one-request probe until the first success clears it.
   While any account is capped, the digest and the zero-match status email
   each carry one `Degraded LLM account(s):` line, and an exhausted pool's
   alarm names each account's real cause (`HTTP 503`, `HTTP 401 — key
   dead`, `network error: …`) instead of a blanket 429. One alarm per
   outage: the episode bit rides the health file, so a second all-dead run
   stays quiet in the log and still fails the run.
8. Each candidate gets a `{relevant, locationOk}` verdict. A judgment that
   fails is skipped. The post stays unseen and retries on the next run.

// Region 3 — the email step (old 8 → 9): the stale "+ LinkedIn"
// combined-subject claim is corrected to the per-surface digest shape
// (the on-disk code has been per-surface for many runs —
// buildSurfaceSubject renders `3 new job posts — glints: "react jakarta"`
// via renderSurface; the README never caught up), and the glints marker
// joins the linkedin one:
9. New relevant + located posts are emailed as one digest per configured
   surface (the subject names the surface: `3 new job posts — glints:
   "react jakarta"`); LinkedIn item lines carry a `[linkedin]` marker and
   Glints lines carry a `[glints]` marker.

10. On match runs the state file is committed back as `github-actions[bot]`.

// Region 4 — the heartbeat step (old 10 → 11) gains the glints leg line:
11. Zero-match runs email a status digest instead: the scan funnel plus
    the closest candidate posts with their permalinks, so a quiet run is
    still legible. The status email renders a `Glints leg:` line
    (`ok` / `BLOCKED` / `faulted`) when the glints leg ran. Set
    `HEARTBEAT_ENABLED=false` to turn it off.

// Region 5 — the Configure table's surfaces + platforms rows (the glints
// entry shape, the reserved "all", the third flag):
| `surfaces` | What to sample. Each entry is `{ "type": "tag", "value": "hiring" }`, `{ "type": "url", "value": "https://www.threads.com/@someone" }`, `{ "type": "linkedin", "value": "#hiring ..." }`, or `{ "type": "glints", "value": "react jakarta" }`. Tags build `threads.com/tag/<value>`; URLs are used verbatim and must be `https://www.threads.com/...`; linkedin entries feed a keywords string to the PC leg's browser walk of the content-search page; glints entries feed a keyword string to the hosted anonymous GraphQL walk, and the reserved value `"all"` watches the main board. Neither linkedin nor glints entries need a GitHub secret. |
| `platforms` | Which platforms this run watches: `{ "linkedin": true, "threads": true, "glints": true }`. Required: an absent block, a missing member, or a non-boolean member fails the run naming the key. `false` skips that platform's fetch, judge, and digest rows; all three `false` parks the run (exit 0, no email, no state read or write). The PC LinkedIn leg keeps fetching; this gates the hosted run only. |

// Region 6 — the surface examples (after the LinkedIn example block, before
// the "A missing file, a typo in a key" paragraph):
A Glints search is the same kind of edit: a keyword string the hosted
anonymous walk queries through the no-auth `searchJobsV3` GraphQL
endpoint, not a URL:

```json
{ "type": "glints", "value": "react jakarta" }
```

The reserved value `"all"` watches the main board (the empty search
term):

```json
{ "type": "glints", "value": "all" }
```

// Region 7 — Setup: after the LinkedIn no-secret note, the glints note:
   The Glints leg needs no GitHub secret either: its walk is anonymous
   (no cookies, no session).

// Region 8 — Setup: after the judge-health paragraph, the glints-leg
// state paragraph:
   The Glints leg's episode bit rides `state/glints-leg.json`: the watch
   run's fetch stage writes it — only when the leg is blocked or
   recovers — and the workflow's Commit state step commits it back. The
   file is absent until the first blocked tick; a missing or malformed
   file reads as "no episode open" and never fails a run.

// Region 9 — the Smoke run section gains the spike gate (appended at the
// end of the section):
Before the first hosted Glints run, gate the transport: dispatch the
**probe-glints** workflow (**Actions → probe-glints → Run workflow**).
It runs the same anonymous walk read-only (no state write; the captures
upload as an artifact) and exits 1 naming the gate on a challenge
(`BLOCKED`) or a schema break (`FAULTED`). The committed
`platforms.glints` flag stays `false` until a green spike — a false flag
empties the arm and the walk never opens a browser.

// Region 10 — a new section after "The LinkedIn leg on your PC", before
// "## Local run":
## The Glints leg (hosted anonymous walk)

Glints posts come from the same Actions run as Threads: no PC loop, no
session secret. One browser page loads the allowed main board
(`glints.com/id/lowongan-kerja`), each configured glints surface's
`searchJobsV3` GraphQL POST fires from inside that page, and the newest
postings across all glints surfaces navigate their detail pages for the
enrichment (salary, requirements, location) under a per-tick count cap —
capped-out candidates drop entirely and retry on the next tick. The
steady-state path never touches a robots-disallowed URL; the
explore-capture fallback arm — engaged only when the GraphQL POST
answers the Cloudflare 403 — is the one recorded departure, and every
captured body lands under `captures/` with the arm's kind on it.

A persistent challenge (the fallback cannot recover either) sends ONE
alarm email per episode — the `state/glints-leg.json` bit gates it — and
the run degrades to threads+linkedin. The leg self-heals: the first ok
walk clears the bit. No restart exists because no daemon exists.

The spike protocol — run it before the first hosted run and on any
suspected break:

1. Dispatch **Actions → probe-glints → Run workflow**: the read-only
   walk over the configured glints surfaces; exit 1 names the gate
   (`BLOCKED` — the challenge stands; `FAULTED` — every surface faulted,
   the schema-break signature). Download the `glints-captures` artifact.
2. Replay the captured bodies offline: `npm run replay-glints
   captures/<stamp>/` re-runs both parsers over every recorded body.
3. Flip `platforms.glints` to `true` in `watcher.config.json` and
   commit.

Capture retention: the hosted runner's captures are ephemeral (a fresh
tree every tick), so retention only binds local `npm start` runs — the
sink keeps the newest 20 session stamps and prunes the rest after every
write, a body over 8 MB is skipped whole with one warn, and
`GLINTS_CAPTURE=off` in the environment disables capture writing
entirely. The `captures/` root is shared with the LinkedIn leg's sink;
each leg writes from its own checkout, so the two never share a session
directory.

// Region 11 — the local-run commands (after the seven LinkedIn entries
// block):
The two Glints leg entries (runnable anywhere the browser runs; no
secrets needed):

```bash
npm run probe-glints    # the live transport spike: read-only walk, exit 1 naming the gate
npm run replay-glints   # re-run the parsers over a captures/ session, offline
```
````

### AGENTS.md — MODIFY

````markdown
// Region 1 — the "What this project is" section (the third platform +
// the fourth state file; replaces the on-disk first two paragraphs):
loker-watcher watches Indonesian job-hunting surfaces on Threads,
LinkedIn, and Glints. A scheduled
GitHub Actions workflow loads the surfaces listed in `watcher.config.json`,
asks an OpenAI-compatible LLM judge to keep posts matching the configured
keywords, and emails new matches as a plain-text digest.
LinkedIn posts come from an always-on loop on the developer's PC (`npm run
watch-linkedin`), which walks the LinkedIn content-search page in a real
browser and pushes `state/linkedin-posts.json`; the hosted run reads that
payload. Glints posts come from a hosted anonymous walk in the same run
(`src/fetch-glints.ts`): a real browser page queries the no-auth
`searchJobsV3` GraphQL endpoint per surface and enriches the newest
postings from their detail pages.
Committed state is four files, one writer each: `state/seen-posts.json`
(committed back by the workflow after match runs),
`state/judge-ceilings.json` (probe-measured judge ceilings, committed by
the probe job), `state/judge-health.json` (per-account provider
health, written by the watch run's flush — success path and the
best-effort exhaustion catch — and committed back by the watch job: the
Commit state step on the success path, the Commit health step on the
failure path), and `state/glints-leg.json` (the Glints leg's
blocked-episode bit, written by the watch run's fetch stage and
committed back by the watch job's Commit state step).

// Region 2 — the lint bullet's enumerated scripts gain the two glints
// entries (after scripts/replay-linkedin.ts):
- `npm run lint` - Biome check over `src/`, `tests/`, `scripts/probe-judge.ts`, `scripts/fetch-linkedin.ts`, `scripts/watch-linkedin.ts`, `scripts/probe-linkedin.ts`, `scripts/login-linkedin.ts`, `scripts/reset-linkedin.ts`, `scripts/linkedin-chain.ts`, `scripts/replay-linkedin.ts`, `scripts/probe-glints.ts`, `scripts/replay-glints.ts`, and `scripts/hooks`

// Region 3 — the npm start bullet gains the glints flag note:
- `npm start` - run the watcher locally (needs LLM_* and GMAIL_* env vars;
  an absent or stale `state/linkedin-posts.json` degrades to a
  threads-only run with one log line; a false `platforms.glints` empties
  the glints arm — the walk never opens a browser)

// Region 4 — two new command bullets (after the linkedin-chain bullet,
// before the playwright bullet):
- `npm run probe-glints` - the Glints transport spike: a read-only walk
  over the configured glints surfaces through the same function the
  pipeline calls (`fetchGlintsPosts`); exit 1 naming the gate on a
  challenge (`BLOCKED`) or every surface faulted (`FAULTED`); read-only
  for tracked state — the leg file lands in `os.tmpdir()` scratch and the
  blocked alarm cannot send (an empty env)
- `npm run replay-glints` - offline replay of a glints capture session:
  reads `captures/<stamp>/` and re-runs both parsers over every recorded
  body

// Region 5 — the module map gains the glints family. The src entries
// insert after the linkedin-payload entry (before env-file); the script
// entries insert after scripts/replay-linkedin.ts:
- `src/glints-parser.ts` - the pure Glints parser core: the searchJobsV3
  query + variables builder, the search-payload parser (the shapeFault
  tripwire: a 200 body whose `data.searchJobsV3.jobsInPage` is missing
  entirely is a FAULT, not an empty result), the detail-page JSON-LD
  JobPosting parser, and the judged-text builder; UUID-shaped ids only
  (the id-collision contract — `dedupePosts` keys by `post.id` alone)
- `src/glints-walk.ts` - the surface acquisition walk: the
  evaluate-primary arm (a same-origin `searchJobsV3` POST from the
  shared origin page) + the explore-capture fallback arm (the one
  robots.txt departure, leg-visible in the capture kind) + the tagged
  errors (`glintsBlocked`, `glintsAllFaulted` — defined here, not the
  orchestration, because both halves need them: the walk throws
  `glintsBlocked` while the orchestration imports the walk)
- `src/glints-enrich.ts` - the detail-page enrichment walk: the
  cross-surface dedupe + the newest-first sort + the per-tick count cap
  (capped-out candidates drop entirely — never judged, never seen — and
  retry next tick), paced detail navigations, and the JSON-LD → text
  merge (degrade-never-drop: a faulted or JSON-LD-less page mints on the
  card facts)
- `src/glints-leg.ts` - the committed `state/glints-leg.json`
  reader/writer + the episode gate + the leg-status type
  (ok | blocked | faulted); one alarm per episode, gated on the
  pre-write snapshot
- `src/glints-capture.ts` - the mirrored raw-body capture sink (atomic,
  session-stamped, warn-once, retention): the kind discriminator
  (search | fallback | detail) rides the record so the replay picks the
  parser
- `src/fetch-glints.ts` - the Glints leg's orchestration: the committed
  episode read, one shared browser context, one paced origin navigation,
  the runPool surface walk, the join (a 403 anywhere drains the pool and
  throws the tagged `GlintsBlocked`; every surface faulted throws
  `GlintsAllFaulted`; a partial fault publishes the survivors), the
  cross-surface merge + the newest-first enrichment, stamp-at-slot-write,
  and the send-then-flush episode sequence; re-exports the tagged errors
  from the walk
- `scripts/probe-glints.ts` - the live Actions-runner spike (read-only
  for tracked state, exit 1 naming the gate)
- `scripts/replay-glints.ts` - offline replay of a glints capture session
````

### .rpiv/guidance/architecture.md — MODIFY

````markdown
// Region 1 — the Project Overview (the third platform + the fourth
// hosted state file; linkedin-posts becomes the fifth committed file):
loker-watcher: a TypeScript ESM pipeline (Node >= 22, strict TS) that watches Indonesian job-hunting surfaces on Threads, LinkedIn, and Glints every 10 minutes from GitHub Actions, judges candidates in bulk against the configured keywords through an OpenAI-compatible LLM (an account pool where a 429 cools the account and calls park past cooldowns on a shared wait budget), and emails new matches as a plain-text digest. Committed state is four files with one hosted writer each:
`state/seen-posts.json` (committed back by the watch job after match runs),
`state/judge-ceilings.json` (probe-measured judge ceilings, committed by the probe job),
`state/judge-health.json` (per-account provider health, written by the watch run's flush, committed back by the watch job — success path and the failure-path Commit health step), and
`state/glints-leg.json` (the Glints leg's blocked-episode bit, written by the watch run's fetch stage, committed back by the watch job's Commit state step).
A fifth committed file, `state/linkedin-posts.json`, is written and pushed by the always-on PC loop (its own dedicated clone of main); the hosted run only reads it.

// Region 2 — the Architecture tree: the workflows line, the src fetch
// comment, the scripts line, and the state line:
.github/workflows/  # ci.yml gate + watch.yml: cron */10 → npx tsx src/index.ts → state commit-back via scripts/commit-state-rebase.sh (+ dispatch-only probe job behind an 8h freshness gate) + probe-glints.yml (dispatch-only transport spike: no cron, no state write, captures uploaded as an artifact)
src/                # the pipeline: fetch (threads Playwright walks + the PC-linked linkedin payload read + the hosted anonymous glints walk: a page-issued searchJobsV3 GraphQL POST per surface + the detail-page enrichment) →
                    #   extract → dedupe → recency → seen → judge (orchestration + prompts + dispatch) →
                    #   notify → persist
tests/              # offline unit suite (node:test via tsx), ~1:1 with src module names + script/hook subprocess tests
scripts/            # commit-state-rebase.sh (commit-back body for ALL FOUR state files: rebase + skip + push + one internal retry), probe-judge.ts (LLM endpoint gate → state/judge-ceilings.json), the PC-local LinkedIn leg (fetch/watch/probe/login/chain), the glints pair (probe-glints.ts the live spike, replay-glints.ts the offline replay), + Claude Code hooks
.claude/, .cursor/, # agent meta: hook registration + agents/commands/skills | editor rules | husky pre-commit
.husky/             #   (lint-staged)
state/              # runtime state only: seen-posts.json (watch job) + judge-ceilings.json (probe job) + judge-health.json (watch job) + glints-leg.json (watch job, the fetch stage) + linkedin-posts.json (PC loop, its own clone of main — the hosted run only reads it)

// Region 3 — the Commands table gains two rows (after the replay-linkedin
// row):
| `npm run probe-glints` | the Glints transport spike: a read-only walk over the configured glints surfaces through the same function the pipeline calls (`fetchGlintsPosts`); exit 1 naming the gate on a challenge (`BLOCKED`) or every surface faulted (`FAULTED`); dispatch it from the probe-glints workflow or run it locally |
| `npm run replay-glints` | offline replay of a glints capture session: re-runs both parsers over every recorded body under `captures/<stamp>/` |

// Region 4 — the Business Context gains the glints leg degrade + the
// spike gate (appended after the dark-LinkedIn-leg sentence):
A blocked Glints leg (the Cloudflare challenge — the anonymous walk is
challenged and the explore-capture fallback cannot recover) degrades the
run the same way and sends ONE alarm per episode (the committed
`state/glints-leg.json` bit; the heartbeat renders the leg line). The
first hosted run that turns `platforms.glints` on waits for a green
probe-glints dispatch (the live spike); until then the flag stays false
and the arm stays empty.
````

### .rpiv/guidance/src/architecture.md — MODIFY

````markdown
// Region 1 — the Responsibility (the third platform):
The entire application: a single-shot CLI pipeline that fetches job posts from Threads, LinkedIn, and Glints surfaces, filters them, judges candidates in bulk against the configured keywords through an OpenAI-compatible LLM, emails matches, and persists judged post ids. One exported unit seam — `runWatcher(deps)` — no server, no daemon.

// Region 2 — the Dependencies bullet (the glints walk adds NO new
// quarantine site — it rides the shared factory):
- **playwright**: THREE dynamic-import quarantine sites — the chromium ContextFactory in fetch-threads.ts, the LinkedIn-local headed persistent-profile context factory in linkedin-context.ts (own `await import("playwright")`), AND the login helper's headed `launchPersistentContext` in scripts/login-linkedin.ts; no new runtime dep. The hosted glints walk rides the SHARED chromium ContextFactory from fetch-threads.ts (the anonymous zero-arg call shape) — no fourth site

// Region 3 — the Module Structure ACQUISITION group:
threads-session.ts, fetch-threads.ts,    # ACQUISITION: session secret → storageState | Threads walker + *Like seam +
linkedin-*.ts, glints-*.ts, extract.ts   #   contextFactory | the PC-leg linkedin family (parser/session/fetch/context/
                                         #   walk/behavior/capture/payload) | the hosted glints family
                                         #   (parser/walk/enrich/leg/capture + the fetch-glints
                                         #   orchestration) | data-sjs walk

// Region 4 — the funnel-gates block: the parked gate is three-way now
// (the glints flag joins). The sendDigest rider comment stays VERBATIM
// at the on-disk truth — the digest carries the LinkedIn leg +
// degraded-accounts riders; the glints leg line rides the HEARTBEAT
// (stats.glintsLeg), not the digest (the locked Slice-8 record: a
// blocked/faulted glints leg yields zero glints posts, so no glints
// digest rider exists):
if (!platforms.threads && !platforms.linkedin && !platforms.glints) {   // parked run: all three platform flags false — sits AFTER the
  return { judged: 0, matches: 0, skipped: 0, saved: false };   // secret resolve, BEFORE any state read/heartbeat/write
}
...
await sendDigest(matches, resolveEmailConfig(env), transport);  // notify BEFORE persist — a failed send exits 1;
                                              // the digest carries the linkedinLeg + degradedLine riders

// Region 5 — a new section after the linkedin-*.ts section:
## glints-*.ts: the third platform is a hosted anonymous walk (2026-12-05)

```typescript
// SPEC OF RECORD: the no-auth searchJobsV3 GraphQL endpoint (confirmed
// first-hand 2026-12-05 — search and detail pages render fully to
// anonymous browsers). fetch-glints.ts: the ORCHESTRATION — the
// committed episode read, ONE shared browser context (the fetch-threads
// ContextFactory), ONE paced origin navigation to the allowed main
// board, the runPool surface walk, the JOIN (a 403 anywhere = the
// IP-level Cloudflare challenge → drain the pool, throw the tagged
// GlintsBlocked; every surface faulted without a challenge → the tagged
// GlintsAllFaulted, the schema-break signature; a partial fault
// publishes the survivors), the cross-surface merge + the newest-first
// enrichment, stamp-at-slot-write, and send-then-flush
// (notify-before-persist — the deliberate divergence from the
// exhaustion path's flush-first: this leg degrades and continues, so
// the alarm fires first).
// glints-walk.ts: one surface's acquisition — the evaluate-primary arm
// (a same-origin searchJobsV3 POST from the shared origin page via
// page.evaluate: cookies, origin, referer, and the TLS fingerprint ride
// the call by construction) and the explore-capture fallback arm (only
// on the 403 challenge: a fresh page, the response listener attached
// BEFORE the navigation, capture the page's OWN XHR within the
// liveness window — the one deliberate robots departure, leg-visible
// in the capture kind "fallback"). The tagged errors live HERE, not
// the orchestration, because both halves need them — the walk throws
// glintsBlocked while the orchestration imports the walk, so defining
// them in the orchestration forces a cycle (the linkedin-context.ts
// layering: the lower layer defines, both halves import).
// glints-enrich.ts: dedupe first-wins by id, sort newest-first by the
// payload's createdAt, keep the first ENRICHMENT_CAP, one paced detail
// navigation each under the SHARED gate (the orchestration mints one
// gate per walk and passes it to both halves — the rate is
// pacing-bound, not width-bound); the JSON-LD JobPosting facts merge
// into post.text (the only path to the judge); a faulted or
// JSON-LD-less page DEGRADES to the card facts, never drops the post;
// capped-out candidates drop ENTIRELY (the under-return contract — no
// repo precedent for a fetcher deliberately under-returning, pinned by
// a regression test).
// glints-leg.ts: the committed state/glints-leg.json —
// {version, blockedEpisodeOpen}, no timestamp (byte-stable); ok closes
// the episode, blocked opens it, faulted preserves it (a different
// failure is not a recovery); the alarm gates on the PRE-WRITE
// snapshot (one alarm per episode — the fresh-VM rule: the hosted
// runner is a fresh VM every 10 minutes, so a repo-local flag cannot
// survive between ticks); the flush is change-gated (no-op ticks mint
// no commit).
// glints-capture.ts: the mirrored capture sink (the linkedin-capture
// shape) — kind: search | fallback | detail (the parser discriminator
// rides the record; the fallback kind is the robots-departure marker);
// GLINTS_CAPTURE=off is the disk-pressure escape.
// glints-parser.ts: PURE — the query + variables builder (the
// career-ops-hq reference field set, kept verbatim), the search-payload
// parser (an EMPTY jobsInPage is success, defb8af; a 200 body whose
// data.searchJobsV3.jobsInPage is missing entirely is the shape FAULT),
// the JSON-LD JobPosting parser (picks the JobPosting block, never the
// first ld+json block), and the judged-text builder ("Salary: Not
// Disclosed" when the employer hides it). UUID-shaped ids only — the
// id-collision contract. Timestamps: the served createdAt (ms-truncated)
// — the BigInt(id)>>22n clock does not transfer (UUIDv4 encodes no
// time).
```

// Region 6 — the Architectural Boundaries writer count (SIX → SEVEN):
- **Pipeline shape lives only in `index.ts`** (the pure dedupe/label helpers live in `pipeline-helpers.ts` (N075); the probe's ramp decision machinery lives in `judge-ramp.ts` (N080); stages never import each other); **every `state/` write goes through ONE atomic idiom — `stateTempPath` + temp/rename from state.ts — via SEVEN writers, one file each** (state.ts seen-posts, judge-ceilings.ts ceilings, judge-health.ts health, glints-leg.ts the glints episode bit, linkedin-payload.ts payload, and fetch-linkedin.ts's two flag writers: the episode marker and the halt latch); the workflow is the git committer

// Region 7 — the "Adding a New Platform Fetcher" recipe: step 2 gains
// the anonymous variant, step 7 gains the enrichment note:
2. Add `ENV_NAMES.<platform>Session`; reuse `resolveSession(env, ENV_NAMES.<platform>Session)` — the trailing-name param exists for exactly this. ANONYMOUS platform (no session secret, the glints precedent)? Skip this step: ride the zero-arg `contextFactory()` (src/fetch-threads.ts) and issue the platform's own API calls from inside a shared origin page via `page.evaluate` — same-origin, so cookies and fingerprint ride by construction
...
7. Tests: `tests/fetch-<platform>.test.ts` with a staged-response `fakeContext`; mirror the `(BigInt(NOW) << 22n).toString()` trick if ids encode time. Detail-page enrichment (the glints shape)? Sort candidates client-side by the payload's timestamp, cap the detail navigations per tick, and drop capped-out candidates ENTIRELY (never judged, never seen — they retry next tick); a committed leg-state file carries the one-alarm-per-episode bit (the fresh-VM rule)
````

### .rpiv/guidance/scripts/architecture.md — MODIFY

````markdown
// Region 1 — the Responsibility (eleven → thirteen files):
Thirteen files, deliberately separate from src/ (the production watcher): `commit-state-rebase.sh` is PRODUCTION RUNTIME — the body of ALL THREE commit-back steps; `probe-judge.ts` measures the LLM endpoint's latency and per-account ceiling, then writes them to `state/judge-ceilings.json`; `fetch-linkedin.ts` + `watch-linkedin.ts` + `probe-linkedin.ts` + `linkedin-chain.ts` are the PC-local LinkedIn leg (tick, loop, gate, chain); `login-linkedin.ts` is the headed cookie harvest; `reset-linkedin.ts` is the operator reset; `replay-linkedin.ts` re-analyzes a capture session offline; `probe-glints.ts` is the Glints transport spike (the live Actions-runner gate) and `replay-glints.ts` replays a glints capture session; `hooks/gate-destructive.js` and `hooks/format-on-edit.js` are Claude Code stdin hooks. Nothing here is imported by src/ — the arrow points one way: scripts → src (the probe is a "zero-edit site" of `judge-prompts.ts`'s API, measuring the EXACT production prompt).

// Region 2 — the Invokers gain the glints pair (after the
// linkedin-chain.ts invoker):
- **probe-glints.ts**: the dispatch-only `spike` job in probe-glints.yml (Actions → probe-glints → Run workflow — no cron, no state write, the captures upload as an artifact), or locally `npm run probe-glints` (anonymous: no secrets needed; read-only for tracked state — the leg file lands in os.tmpdir(), the blocked alarm cannot send under an empty env)
- **replay-glints.ts**: `npm run replay-glints captures/<stamp>/` — offline, anywhere; the kind discriminator on each record dispatches the parser (search/fallback → parseSearchJobs, detail → parseJobPosting)

// Region 3 — the Structure gains two entries (after replay-linkedin.ts):
probe-glints.ts              # .ts, entry-guarded (imports runProbe side-effect free); the LIVE transport spike: a read-only
                             #   walk over the configured glints surfaces through the SAME function the pipeline calls
                             #   (fetchGlintsPosts — the exact transport the hosted leg will use); exit 1 naming the gate
                             #   (BLOCKED — the challenge stands; FAULTED — every surface faulted, the schema-break
                             #   signature); read-only for tracked state; INSIDE typecheck + lint + lint-staged
replay-glints.ts             # .ts, entry-guarded; reads captures/<stamp>/ and re-runs BOTH glints parsers over every
                             #   recorded body (the kind discriminator dispatches); INSIDE typecheck + lint + lint-staged

// Region 4 — the Exit-code contracts table gains two rows (after the
// replay-linkedin.ts row):
probe-glints.ts              exit 1 naming the gate on a challenge (BLOCKED — the walk is challenged and the
                             fallback cannot recover) or every surface faulted (FAULTED — the schema-break
                             signature); read-only for tracked state (the leg file lands in os.tmpdir() scratch)
replay-glints.ts             exit 1 on a missing capture root, an unreadable session dir, or a non-record envelope;
                             the USAGE gate prints bare on zero argv

// Region 5 — the commit-state-rebase.sh Structure line + exit-contract
// row: the conflict-skip set grows from three to four committed state
// files:
commit-state-rebase.sh       # bash, set -e self-owned; OUTSIDE typecheck + lint + lint-staged
                             #   (biome never sees .sh); LF-pinned by .gitattributes; offline
                             #   spawnSync-tested by tests/commit-state-rebase.test.ts; conflict
                             #   skips = set membership over the four committed state files, bounded
                             #   by a hard-coded 50-skip runaway guard that ABORTS the rebase and exits 1 on exhaustion (N062: the former fall-through pushed the partial replay); a detached HEAD exits 1 before any rebase work (N084);
                             #   rebases onto the CHECKOUT BRANCH's own remote head (branch --show-current,
                             #   NOT origin/main — run 885: a dispatched non-main branch must commit back
                             #   onto its own remote head or its push fights the sibling job's push)

commit-state-rebase.sh      exit 0 = pushed; exit 1 = a conflict outside the committed state set
                            (state/seen-posts.json, state/judge-ceilings.json, state/judge-health.json,
                            state/glints-leg.json) or a second push failure — ALL THREE invokers' step
                            shells consume it with no wrapper; the rebase target is the checkout branch's
                            own remote head
````

### .rpiv/guidance/.github/workflows/architecture.md — MODIFY

````markdown
// Region 1 — the Responsibility (two → three workflows):
Three workflows: `ci.yml` verifies changes (typecheck, lint, test — read-only, no secrets); `watch.yml` runs the pipeline every 10 minutes with secrets, then commits `state/seen-posts.json` (+ the health file + the glints leg file) back as `github-actions[bot]`. A dispatch-only `probe` job inside watch.yml measures the LLM endpoint and commits `state/judge-ceilings.json`. `probe-glints.yml` is the dispatch-only Glints transport spike: no cron, no state write, no secrets — it runs the same anonymous walk the hosted leg will use and uploads `captures/` as an artifact.

// Region 2 — the Structure gains the workflow (after the watch.yml block):
probe-glints.yml # workflow_dispatch ONLY (no cron, no freshness window — a spike is re-run on any suspected
                 #   break, and every run is independent because it commits no state) | permissions: contents: read
                 #   | concurrency: probe-glints, cancel-in-progress: false (queue — two spikes would double the
                 #   request rate against the endpoint the pacing gate is gentle with) | job spike: checkout
                 #   (fetch-depth: 1 — no rebase, no push) → npm ci → playwright install --only-shell chromium
                 #   → Run glints probe (npx tsx scripts/probe-glints.ts — no env secrets) → Upload captures
                 #   (if: always(), if-no-files-found: ignore)

// Region 3 — the Commit-back block: the Commit state step's guarded add
// (replaces the on-disk two-guard shape):
    git add state/seen-posts.json                                  # the jq-delta subject file
    # The health file and the glints leg file join the success-path
    # commit set — guarded: a Gate-1 tick (nothing unseen) never flushes
    # the health file, and a tick whose glints leg never opened an
    # episode leaves the leg file absent until the first live blocked
    # tick; an unconditional add of an absent pathspec is fatal under
    # the step's implicit bash -e.
    if [ -f state/judge-health.json ]; then
      git add state/judge-health.json
    fi
    if [ -f state/glints-leg.json ]; then
      git add state/glints-leg.json
    fi

// Region 4 — the two skip-set sentences:
The skip-set grows to the four committed state files
(`state/seen-posts.json`, `state/judge-ceilings.json`, `state/judge-health.json`, `state/glints-leg.json`).
...
The script re-establishes errexit itself and exits 0 on push, 1 on a conflict outside the committed state set (`state/seen-posts.json`, `state/judge-ceilings.json`, `state/judge-health.json`, `state/glints-leg.json`) or a second push failure.

// Region 5 — the production-writers sentence:
The commit-back steps are the only production writers to `state/`: the watch job owns `state/seen-posts.json`, `state/judge-health.json`, AND `state/glints-leg.json` (the success-path Commit state step + the guarded failure-path Commit health step), the probe job owns `state/judge-ceilings.json`.
````

### .rpiv/guidance/tests/architecture.md — MODIFY

````markdown
// Region 1 — the coverage map gains the glints suites (after the
// linkedin-payload line, before env-file):
glints-parser.ts → glints-parser.test.ts        # the variables builder, the payload parser matrix + drop+count +
#                                              #   the shapeFault tripwire, the JSON-LD parser, the text builder,
#                                              #   the mint (fixtures: glints-search-response.json,
#                                              #   glints-detail-page.html — schema-shaped synths until the
#                                              #   spike lands a real capture)
glints-capture.ts → glints-capture.test.ts      # the mirrored sink: atomic bodies, session stamps, warn-once,
#                                              #   retention, the kind discriminator, the off switch
glints-enrich.ts → glints-enrich.test.ts        # the cap boundary + the under-return pin, the cross-surface
#                                              #   dedupe + sort, the text merge, the no-block degradation,
#                                              #   the gate seam
glints-leg.ts → glints-leg.test.ts              # the reader degrade matrix, the writer round-trip, the
#                                              #   next-state matrix, the change-gated flush, the episode gate
glints-walk.ts → glints-walk.test.ts            # the evaluate arm, the fallback arm (scripted XHR doubles —
#                                              #   the listener attaches BEFORE the navigation), the tagged
#                                              #   errors, the pacing seam
fetch-glints.ts → fetch-glints.test.ts          # the orchestration: pacing spacing, merge/sort, stamp, join
#                                              #   priority, teardown, the episode sequence
probe-glints.ts → probe-glints.test.ts          # the entry-guard pin, the floor gates, the tagged-arm
#                                              #   propagation, the read-only posture
replay-glints.ts → replay-glints.test.ts        # offline replay: the schema pin, the USAGE gate, never writes
````

### .claude/skills/validate-e2e/SKILL.md — MODIFY

````markdown
---
name: validate-e2e
description: Run a full end-to-end validation of the loker-watcher pipeline against the live Threads, LinkedIn, and Glints feeds and the real LLM judge endpoint. Use when the user asks to validate, smoke-test, or prove the watcher works before a release or a config change.
---

// step 4 gains the glints note (the leg is anonymous; the flag gates
// the arm):
4. Pass real credentials via `LLM_ACCOUNTS` (the JSON account pool) so
   the judge uses the real endpoint. The Glints leg needs no credential:
   its walk is anonymous, and the scratch config's `platforms.glints`
   gates the arm (`false` empties it — the walk never opens a browser).
````

### .cursor/rules/workflow-safety.mdc — MODIFY

````markdown
// The state-file bullet (three → four committed files; the probe-glints
// workflow commits nothing):
- Four state files are committed back, as `github-actions[bot]`: `state/seen-posts.json` (+ a guarded `state/judge-health.json` and a guarded `state/glints-leg.json`) by the watch job's Commit state step, `state/judge-ceilings.json` by the probe job, and `state/judge-health.json` alone on the failure path (`always() && failure()`). `state/linkedin-posts.json` is PC-owned and never added by any workflow. The probe-glints workflow commits nothing — its captures upload as an artifact.
````

### src/config.ts:69-81,113-126 — MODIFY (Slice 12 merged with locked Slice 5 —
the file is touched by two slices; the merged fence carries both regions)

```typescript
// Region 1 — the LINKEDIN_CAPTURES_ROOT doc (Slice 12, the docs
// lockstep): the "the hosted run never captures" claim goes stale the
// moment the glints leg captures from the Actions runner. The root is
// shared; the one-writing-leg-per-checkout invariant holds by
// construction (replaces the on-disk :69-81 doc block; the const line
// is unchanged):
/**
 * Diagnostic capture root for the LinkedIn raw-body capture harness
 * (capture-first precondition, design 2026-11-13): every intercepted
 * flagship-web response body lands under captures/<UTC session stamp>/ as
 * one atomic JSON file, read back offline by scripts/replay-linkedin.ts.
 * Shared with the Glints leg's sink (src/glints-capture.ts, design
 * 2026-12-05): the root stays one-writing-leg-per-checkout by
 * construction — the PC walk writes from its dedicated clone of main,
 * the hosted glints walk writes on the Actions runner (a fresh tree
 * every tick; the probe-glints workflow uploads the session as an
 * artifact) or a local npm start, so the two sinks' session stamps
 * never share a directory.
 * Untracked scratch, NOT committed state: the one-writer-per-file doctrine
 * does not apply. Gitignored in the same change as the sink, because
 * guardCheckout throws on any untracked path before every tick
 * (scripts/fetch-linkedin.ts:254-261).
 */
export const LINKEDIN_CAPTURES_ROOT = "captures";

// Region 2 — the GLINTS_LEG_PATH constant (locked Slice 5, unchanged —
// the merged fence keeps both regions):
/**
 * Glints leg episode state (single-writer doctrine, the JUDGE_HEALTH_PATH
 * shape): the watch run's fetch stage is the ONLY writer — it opens the
 * blocked-episode bit when the anonymous walk is challenged (D11's
 * blocked state) and clears it on the first ok walk — and the watch
 * workflow's Commit state step commits the file back. A
 * {version, blockedEpisodeOpen} envelope with no timestamp: the bit is
 * the only cross-run memory (the hosted runner is a fresh VM every 10
 * minutes — a repo-local flag cannot survive between ticks), and the
 * change-gated flush keeps the file byte-identical when nothing changed.
 * A missing or malformed file degrades to the healthy default (no
 * episode open) and never fails a run (src/glints-leg.ts).
 */
export const GLINTS_LEG_PATH = "state/glints-leg.json";
```

## Slices

### Slice 1: Config closed set

**Files**: `src/config-file.ts`, `src/types.ts`, `src/linkedin-payload.ts`, `watcher.config.json`, `tests/config-file.test.ts`, `tests/fetch-linkedin.test.ts`, `tests/index.test.ts`, `tests/probe-linkedin.test.ts`, `tests/watch-linkedin.test.ts`

#### Automated Verification:

- [ ] `npm run typecheck` exits 0 (the required platforms.glints member and the widened unions compile across src, tests, and scripts)
- [ ] `npm run lint` exits 0
- [ ] `npm test` exits 0 — including the four revised linkedin-count tests (`platforms: { linkedin: true, threads: false, glints: false }`) and the unchanged mixed-surfaces case
- [ ] The flag-aware rule fires per enabled platform: the "surface count per enabled platform" suite in tests/config-file.test.ts passes (5 cases)
- [ ] A glints surface never reaches resolveSurfaces: the guard test passes
- [ ] The stamp closed set accepts glints: `grep -n '"glints"' src/linkedin-payload.ts` returns the isValidStamp line

#### Manual Verification:

- [ ] The committed config loads with the glints leg inert (slice 1 ships the flag only, zero glints surfaces): `npx tsx -e "import {loadWatcherConfig} from './src/config-file.js'; const c = await loadWatcherConfig(); console.log(c.surfaces.filter(s => s.type === 'glints').length, c.platforms.glints)"` prints `0 false`
- [ ] `watcher.config.json` stays valid JSON: `jq . watcher.config.json > /dev/null && echo ok`
- [ ] knip note: GlintsSurface gains its first importer at Slice 7 (fetch-glints.ts); a standalone Slice-1 application reports one transient unused export, clear on the merged feature
### Slice 2: Pure parser

**Files**: `src/glints-parser.ts`, `tests/fixture/glints-search-response.json`, `tests/fixture/glints-detail-page.html`, `tests/glints-parser.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/glints-parser.test.ts` exits 0 (33 tests: the variables builder, the payload parser matrix + drop+count + shapeFault, the JSON-LD parser, the text builder, the mint)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/glints-parser.ts tests/glints-parser.test.ts` exits 0 (the biome-canonical shape)
- [ ] The shape-break tripwire lands in code: `grep -n "shapeFault" src/glints-parser.ts` returns the SearchJobsResult arm and the parse return
- [ ] Empty is success: the suite's defb8af case passes (an empty jobsInPage yields zero candidates, never a fault)

#### Manual Verification:

- [ ] The judged text shape renders from the fixtures: the enriched block (title — company / city · salary / employment · experience · education / skills / requirements head) and the degraded block (card facts only)
- [ ] knip note: every parser export has an importer in this slice's test; the walk (Slice 6) and the orchestration (Slice 7) join as production importers

### Slice 3: Capture sink

**Files**: `src/glints-capture.ts`, `tests/glints-capture.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/glints-capture.test.ts` exits 0 (21 tests: sessionStamp, surfaceSlug ×4, the sink matrix — atomic round-trip, single-line JSON, the off switch, the lazy stamp, the byte bound ×3, the ordinals, the kind discriminator ×3, the write failure, retention, the failed prune — and captureOnce ×2)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/glints-capture.ts tests/glints-capture.test.ts` exits 0 (the biome-canonical shape)
- [ ] The atomic idiom rides the shared helper: `grep -n "stateTempPath" src/glints-capture.ts` returns the temp+rename write
- [ ] The parser discriminator lands on the envelope: `grep -n "kind" src/glints-capture.ts` returns the record field and the replay-facing doc
- [ ] The sink never loads Playwright: `grep -c "playwright" src/glints-capture.ts` returns 0 (the offline-suite rule)

#### Manual Verification:

- [ ] The capture file shape renders from the suite's round-trip: one file per body under `captures/<UTC stamp>/<padded ordinal>-<slug>.json`, single-line JSON with a trailing newline, deep-equal to the record
- [ ] knip note: every glints-capture export has an importer in this slice's test (GlintsCaptureSink and GlintsCaptureWarnState ride the captureOnce type annotations); the walk (Slice 6), the enricher (Slice 4), and the replay (Slice 11) join as production importers

### Slice 4: Enrichment walk

**Files**: `src/glints-enrich.ts`, `tests/glints-enrich.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/glints-enrich.test.ts` exits 0 (22 tests: selectEnrichmentCandidates ×7 — the sort, the cross-surface dedupe, the cap boundary, cap 0, the negative cap, the empty list, the stable tie; enrichGlintsCandidates ×15 — the under-return pin, the gate seam, the empty-walk invariant, the text merge, the timestamp pin, the permalink/author, the no-block degradation, the thrown navigation, the challenged document, the capture records, the shared ordinal, the sink-less walk, the DOM fallback, the summary line, the default cap pin)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/glints-enrich.ts tests/glints-enrich.test.ts` exits 0 (the biome-canonical shape)
- [ ] The under-return contract lands in code: `grep -n "under-return" src/glints-enrich.ts` returns the module header and the result doc
- [ ] The gate seam is awaited per navigation: `grep -n "gate.wait" src/glints-enrich.ts` returns the loop's await
- [ ] The enricher never loads Playwright: `grep -c "playwright" src/glints-enrich.ts` returns 0 (the offline-suite rule)

#### Manual Verification:

- [ ] The enriched digest text shape renders from the fixture: the judged text carries the card facts plus the JSON-LD tuple (employment · experience · education / skills / the requirements head)
- [ ] knip note: every glints-enrich export has an importer in this slice's test (ENRICHMENT_CAP, GlintsPacingGate, GlintsEnrichmentResult, EnrichGlintsDeps, selectEnrichmentCandidates, enrichGlintsCandidates); the orchestration (Slice 7) joins as the production importer

### Slice 5: Leg state + episode

**Files**: `src/glints-leg.ts`, `src/config.ts`, `src/email.ts`, `.github/workflows/watch.yml`, `scripts/commit-state-rebase.sh`, `tests/glints-leg.test.ts`, `tests/email.test.ts` (src/config.ts joins the slice for the GLINTS_LEG_PATH constant — the JUDGE_HEALTH_PATH precedent, the doctrine site for committed-state paths; Slice 12's :69-81 doc fix coexists without region conflict)

#### Automated Verification:

- [ ] `npx tsx --test tests/glints-leg.test.ts` exits 0 (26 tests: the reader degrade matrix, the writer round-trip + failure, the next-state matrix, the change-gated flush, the line type pin, the episode gate, the composed lifecycle)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/glints-leg.ts src/config.ts src/email.ts tests/glints-leg.test.ts tests/email.test.ts` exits 0 (the biome-canonical shape)
- [ ] The atomic idiom rides the shared helper: `grep -n "stateTempPath" src/glints-leg.ts` returns the temp+rename write
- [ ] The episode gate reads the pre-write snapshot: `grep -n "glintsEpisodeAlarmDue" src/glints-leg.ts` returns the gate
- [ ] The leg module never imports email: `grep -c 'from "./email.js"' src/glints-leg.ts` returns 0 (the orchestration composes — the judge-health boundary)
- [ ] The conflict-skip set carries the new literal: `grep -n "state/glints-leg.json" scripts/commit-state-rebase.sh` returns the case arm and the header
- [ ] The Commit state step carries the guarded add: `grep -n "state/glints-leg.json" .github/workflows/watch.yml` returns the -f guard

#### Manual Verification:

- [ ] The alarm body renders: the builder names the signature, the degradation (threads+linkedin), and the probe dispatch remedy
- [ ] The leg file shape renders from the round-trip: { version, blockedEpisodeOpen } with a trailing newline, no timestamps (the byte-stability doctrine)
- [ ] knip note: every glints-leg export has an importer in this slice's test; the orchestration (Slice 7) joins as the production importer

### Slice 6: Surface walk

**Files**: `src/glints-walk.ts`, `tests/glints-walk.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/glints-walk.test.ts` exits 0 (30 tests: buildExploreUrl ×3, the body/script builders ×2, the evaluate arm ×12 — the candidate parse, empty-is-success with the log pin, the shape fault, HTTP 500, the evaluate throw, the shapeless result, the capture record, the shared ordinal, the sink-less walk, the gate seam, the label override, the OK line; the fallback arm ×9 — the recovery, the two-arm capture, the 403 XHR, the liveness window, the navigation fault, the graphql-op filter, the fallback shape fault, the page teardown, the fallback OK line; the tagged errors ×2; the constants ×2)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/glints-walk.ts tests/glints-walk.test.ts` exits 0 (the biome-canonical shape)
- [ ] The full merged suite passes: `npx tsx --test tests/*.test.ts` exits 0 (850 tests — slices 1-6 green)
- [ ] The evaluate arm rides the origin page: `grep -n "page.evaluate" src/glints-walk.ts` returns the primary arm's call
- [ ] The fallback listener attaches BEFORE the navigation: `grep -n 'page.on("response"' src/glints-walk.ts` returns the listener above the goto
- [ ] The robots departure is leg-visible in the capture kind: `grep -n 'kind: "fallback"' src/glints-walk.ts` returns the fallback arm's record
- [ ] The tagged errors land: `grep -n "GlintsBlocked\|GlintsAllFaulted" src/glints-walk.ts` returns both factories and guards
- [ ] The walk never loads Playwright: `grep -c "playwright" src/glints-walk.ts` returns 0 (the offline-suite rule)
- [ ] The pacing gate is awaited at both call sites: `grep -n "gate.wait" src/glints-walk.ts` returns the primary and the fallback awaits (D7)

#### Manual Verification:

- [ ] The explore URL renders from the builder: the keyword surface reads `https://glints.com/id/opportunities/jobs/explore?keyword=react%20jakarta&sortBy=LATEST` (the keyword param confirmed first-hand 2026-12-06 — see the Design History), the reserved "all" drops the keyword
- [ ] The evaluate script renders from the builder: a same-origin POST fetch with the json content-type, the serialized body, the session cookies, and the in-page abort timeout
- [ ] knip note: every glints-walk export has an importer in this slice's test (GlintsBlocked/GlintsAllFaulted ride the catch-then-assert casts); the orchestration (Slice 7) joins as the production importer and re-exports the tagged errors (the D11 placement amendment)

### Slice 7: Fetch orchestration

**Files**: `src/fetch-glints.ts`, `src/fetch-threads.ts`, `tests/fetch-glints.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/fetch-glints.test.ts` exits 0 (20 tests: the zero-surface guard ×1; the happy path ×7 — the walk+enrich+stamp, the ok leg line, the zero-candidate surface, the cross-surface first-wins stamp, the shared pacing gate, the capture ordinal, the under-return; the origin navigation ×2 — the 403 blocked episode, the raw propagate; the episode gate ×5 — the suppressed alarm, the recovery, the absent file, the faulted no-open, the failed send; the join ×3 — all-faulted, the partial fault, blocked-outranks-faulted; the re-exports ×1; the constants ×1)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/fetch-glints.ts src/fetch-threads.ts tests/fetch-glints.test.ts` exits 0 (the biome-canonical shape)
- [ ] The full merged suite passes: `npm test` exits 0 (870 tests — slices 1-6's 850 + slice 7's 20)
- [ ] The episode sequence is send-then-flush: `grep -n "sendGlintsBlockedAlarm(" src/fetch-glints.ts` returns the call ABOVE the `flushGlintsLeg(` call (D5)
- [ ] The tagged errors re-export for the probe: `grep -n "^export {" src/fetch-glints.ts` returns the six-symbol re-export (the D11 placement amendment)
- [ ] The orchestration never loads Playwright: `grep -c "playwright" src/fetch-glints.ts` returns 0 (the offline-suite rule)
- [ ] The shared gate is minted inside and passed to both halves: `grep -n "makeGlintsPacingGate" src/fetch-glints.ts` returns the mint; the walk and the enricher deps carry `gate` (D7)
- [ ] The one-navigation-per-walk: `grep -c "GLINTS_ORIGIN_URL" src/fetch-glints.ts` returns 5 (the import, the doc cites, the navigation)
- [ ] The factory export lands: `grep -n "export const chromiumContextFactory" src/fetch-threads.ts` returns the line
- [ ] knip stays clean: `npm run knip` exits 0 (every fetch-glints export has an importer in this slice's test; GlintsFetchResult rides the result annotation)

#### Manual Verification:

- [ ] The ok leg line renders the heartbeat sample's shape: "2 surface(s) walked, 3 enriched of 3 candidates" (the Desired End State's "Glints leg: ok — 6 surface(s) walked, 16 enriched of 41 candidates")
- [ ] The episode lifecycle renders: a blocked tick writes state/glints-leg.json {version: 1, blockedEpisodeOpen: true}; a second blocked tick keeps it byte-identical and suppresses the alarm; an ok tick closes it; an ok tick with no file writes nothing (the watch.yml Commit guard contract)
- [ ] knip note: every fetch-glints export has an importer in this slice's test; the production importers of GlintsFetchResult/FetchGlintsDeps join at Slice 9 (index.ts's glintsFetch seam) — the merged feature keeps knip clean

### Slice 8: Rendering

**Files**: `src/email.ts`, `src/pipeline-helpers.ts`, `src/heartbeat.ts`, `tests/email.test.ts`, `tests/heartbeat.test.ts`

#### Automated Verification:
- [ ] `npx tsx --test tests/email.test.ts tests/heartbeat.test.ts` exits 0 (the rendering suites green on the merged tree: 9 new cases — 2 email its + 1 assert appended to the existing renderSurface test, 7 heartbeat its)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check src/email.ts src/pipeline-helpers.ts src/heartbeat.ts tests/email.test.ts tests/heartbeat.test.ts` exits 0 (the biome-canonical shape)
- [ ] The full merged suite passes: `npm test` exits 0 (879 tests — slices 1-7's 870 + slice 8's 9)
- [ ] The three-way token lands: `grep -n '\[glints\]' src/email.ts` returns the platformToken line
- [ ] The glints label lands: `grep -n 'glints/' src/pipeline-helpers.ts` returns the surfaceLabel branch
- [ ] The glints leg line lands: `grep -n "Glints leg" src/heartbeat.ts` returns glintsLegLine and the body line
- [ ] knip stays clean: `npm run knip` exits 0 (glintsLegLine rides the same in-module pattern linkedinLegLine already rides)

#### Manual Verification:
- [ ] The digest item renders the `[glints]` token before the enriched text (the Desired End State's shape)
- [ ] The heartbeat funnel block renders the glints leg line after the LinkedIn line: "Glints leg: ok — 6 surface(s) walked, 16 enriched of 41 candidates"
- [ ] The byte-identical pin holds: the all-Threads and all-Threads+LinkedIn digest shapes stay byte-identical under the three-way branch (the existing threads/linkedin tests green)
- [ ] knip note: GlintsLegLine gains its production importer this slice (src/heartbeat.ts); glintsLegLine's production importer is buildHeartbeatBody in-module — the slice stands knip-clean alone

### Slice 9: Pipeline wiring

**Files**: `src/index.ts`, `watcher.config.json`, `tests/index.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/index.test.ts` exits 0 (the merged suite: the 9 glints-wiring tests green beside the existing runWatcher/notify/health/availability/timeStage suites)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax — the widened PlatformFlags closed set compiles across every platforms literal)
- [ ] `npx biome check src/index.ts tests/index.test.ts` exits 0 (the biome-canonical shape)
- [ ] The full merged suite passes: `npm test` exits 0 (888 tests — slices 1-8's 879 + slice 9's 9)
- [ ] The partition holds at every flag site: `grep -c "config.platforms.glints" src/index.ts` returns 4 (the startup log, the partition filter, the parked gate, the notify filter)
- [ ] The seam lands: `grep -n "glintsFetch" src/index.ts` returns the WatcherDeps field, the default resolution, and the production call
- [ ] The tagged-vocabulary catch lands: `grep -n "isGlintsBlocked\|isGlintsAllFaulted" src/index.ts` returns the catch arms
- [ ] The heartbeat stat wires: `grep -n "glintsLeg" src/index.ts` returns the leg variable, the catch assignments, and the stats spread
- [ ] The config keeps the spike gate: `jq '.platforms.glints' watcher.config.json` prints `false`; `jq '[.surfaces[] | select(.type=="glints")] | length' watcher.config.json` prints `3`
- [ ] knip stays clean: `npm run knip` exits 0

#### Manual Verification:

- [ ] The startup log renders three-way on a local run: `watch: platforms: linkedin=on, threads=on, glints=off` and the D14 surfaces line lists `glints/react jakarta, glints/developer indonesia, glints/all` raw (the flag-off parked shape — the spike gate)
- [ ] The three-platform digest renders: the glints surface email carries the `[glints]` token and the slugless detail permalink (the third-arm test's shape)
- [ ] The degrade contract renders: a blocked glints leg keeps the run green with the heartbeat line "Glints leg: BLOCKED — …"; an all-faulted leg renders "Glints leg: faulted — …"; an unanticipated fault fails the run visibly
- [ ] The flag-flip protocol: `platforms.glints` flips to `true` only after a green probe-glints dispatch (the Ordering Constraints gate — Slice 10 ships the probe; until then the committed config keeps the flag false and the leg inert)

### Slice 10: Probe spike

**Files**: `scripts/probe-glints.ts`, `.github/workflows/probe-glints.yml`, `package.json`, `tests/probe-glints.test.ts`

#### Automated Verification:

- [ ] `npx tsx --test tests/probe-glints.test.ts` exits 0 (the 8 tests: constants ×2, the entry-guard import pin, the no-surfaces gate, the pass path, the blocked arm, the all-faulted arm, the raw-fault arm)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax — the spread-conditional FetchGlintsDeps literal compiles under exactOptionalPropertyTypes)
- [ ] `npx biome check scripts/probe-glints.ts tests/probe-glints.test.ts` exits 0 (the biome-canonical shape — the slice-verifier's four lint rows fixed via `biome check --write`)
- [ ] The full merged suite passes: `npm test` exits 0 (896 tests — slices 1-9's 888 + slice 10's 8)
- [ ] The read-only posture holds: `grep -c "state/glints-leg.json" scripts/probe-glints.ts` returns 0 (the scratch path only)
- [ ] The alarm cannot send: `grep -c "env: {}" scripts/probe-glints.ts` returns 1 (the fetchGlintsPosts call)
- [ ] The tagged arms propagate: `grep -c "isGlintsBlocked\|isGlintsAllFaulted\|isProbeNoSurfaces" scripts/probe-glints.ts` returns >= 3 (the entry-guard catch arms)
- [ ] The cap is the spike's own: `grep -c "PROBE_ENRICHMENT_CAP = 3" scripts/probe-glints.ts` returns 1
- [ ] The workflow is dispatch-only: `grep -c "cron" .github/workflows/probe-glints.yml` returns 0; `grep -c "workflow_dispatch" .github/workflows/probe-glints.yml` returns 1
- [ ] No secrets mapped: `grep -c "secrets\." .github/workflows/probe-glints.yml` returns 0
- [ ] knip stays clean: `npm run knip` exits 0

#### Manual Verification:

- [ ] A local `npm run probe-glints` against the live endpoint walks the configured glints surfaces read-only: the banner names the surface count and cap 3, the verdict line carries the leg detail, `probe: all checks passed` ends the run, and `state/glints-leg.json` stays absent
- [ ] A blocked run (the challenge) exits 1 with `probe: BLOCKED — no searchJobsV3 XHR within the …`, opens the bit in os.tmpdir()/probe-glints-leg.json only, and warns `email: glints blocked alarm not sent — …`
- [ ] A dispatch of probe-glints on GitHub Actions runs green on a healthy endpoint and uploads the glints-captures artifact; a red run's captures replay offline via Slice 11's replay script
- [ ] The flag-flip protocol: after a green dispatch, `platforms.glints` flips to true in watcher.config.json (the Ordering Constraints gate — the hosted leg earns its first run)

### Slice 11: Replay

**Files**: `scripts/replay-glints.ts`, `package.json`, `tests/replay-glints.test.ts`

#### Automated Verification:
- [ ] `npx tsx --test tests/replay-glints.test.ts` exits 0 (23 tests: the entry guard ×1, the gates ×5 — the zero-argv gate, the unreadable session dir, the file-as-dir ENOTDIR, the non-record envelope, the unsupported schemaVersion; analyzeRecord ×4; the printed evidence ×6 — the search header+outcome, the fallback kind, the detail facts line, the no-block degradation, the shape fault, the challenge-recovery pair; the session layout ×4 — the header, the filename-lexical order, the empty-session no-op, the production-sink round-trip; the verdict ×2; multi-session ×1)
- [ ] `npx tsc --noEmit` over the merged tree exits 0 (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax)
- [ ] `npx biome check scripts/replay-glints.ts tests/replay-glints.test.ts` exits 0 (the biome-canonical shape)
- [ ] The full merged suite passes: `npm test` exits 0 (919 tests — slices 1-10's 896 + slice 11's 23)
- [ ] Both parsers ride the replay: `grep -n "parseSearchJobs(record.body)\|parseJobPosting(record.body)" scripts/replay-glints.ts` returns the two dispatch call sites
- [ ] The kind discriminator dispatches the parser: `grep -n '"detail"' scripts/replay-glints.ts` returns the dispatch branch
- [ ] The replay is read-only: `grep -c "writeFile\|mkdir\|rename\|unlink" scripts/replay-glints.ts` returns 0
- [ ] The replay reads the sink's session layout: `grep -n "readdir" scripts/replay-glints.ts` returns the session read and the deps default
- [ ] The entry guard lands: `grep -c "pathToFileURL(process.argv\[1\])" scripts/replay-glints.ts` returns 1
- [ ] The schema gate lands: `grep -n "CAPTURE_SCHEMA_VERSION" scripts/replay-glints.ts` returns the import and the version check
- [ ] package.json carries the new script: `grep -n '"replay-glints": "tsx scripts/replay-glints.ts"' package.json` returns the script entry
- [ ] The explicit lint/format lists see the script: `grep -c "scripts/replay-glints.ts" package.json` returns 3 (the script entry + the lint list + the format list)
- [ ] knip stays clean: `npm run knip` exits 0

#### Manual Verification:
- [ ] The replay renders a session block from a capture dir: the session header (the count), one body line per record (the ordinal/kind/label/status/URL), the outcome line (the candidates / SHAPE FAULT + excerpt / the JobPosting facts), and the verdict naming the kind counts, the shape faults, the JobPosting fraction, and the robots-departure annotation when fallback records ride
- [ ] The usage line renders bare on zero argv: `npx tsx scripts/replay-glints.ts` prints the usage and exits 1
- [ ] An empty session dir is a reported no-op (exit 0): the header names 0 capture files, no verdict follows
- [ ] The operator flow renders: download a red probe-glints run's glints-captures artifact, unzip, and `npx tsx scripts/replay-glints.ts captures/<stamp>/` re-runs the parsers over the recorded bodies
- [ ] knip note: every replay-glints export has an importer in this slice's test (BodyAnalysis rides the analysis annotations; ReplayDeps/ReplayResult ride the runReplay signature — the LinkedIn replay's precedent)

### Slice 12: Docs lockstep

**Files**: `README.md`, `AGENTS.md`, `.rpiv/guidance/architecture.md`, `.rpiv/guidance/src/architecture.md`, `.rpiv/guidance/scripts/architecture.md`, `.rpiv/guidance/.github/workflows/architecture.md`, `.rpiv/guidance/tests/architecture.md`, `.claude/skills/validate-e2e/SKILL.md`, `.cursor/rules/workflow-safety.mdc`, `src/config.ts`

#### Automated Verification:
- [ ] `npm run typecheck` exits 0 (the slice's only src edit is a doc comment in src/config.ts)
- [ ] `npm run lint` exits 0 (the doc files sit outside the lint scope; src/config.ts stays clean)
- [ ] `npm test` exits 0 (919 tests — a docs-only slice adds none)
- [ ] `npm run knip` exits 0 (no new exports)
- [ ] Every doc file names the third platform: `grep -rli "glints" README.md AGENTS.md .rpiv/guidance/architecture.md .rpiv/guidance/src/architecture.md .rpiv/guidance/scripts/architecture.md .rpiv/guidance/.github/workflows/architecture.md .rpiv/guidance/tests/architecture.md .claude/skills/validate-e2e/SKILL.md .cursor/rules/workflow-safety.mdc` lists all nine files (case-insensitive: the tests guidance and the cursor rule carry the platform name lowercase)
- [ ] The state-file count reads four in the doctrine sites: `grep -rn "four committed state files\|Committed state is four files\|Four state files" README.md AGENTS.md .rpiv/guidance/architecture.md .cursor/rules/workflow-safety.mdc` returns one line per file
- [ ] The linkedin-posts file becomes the fifth committed file in the root guidance: `grep -n "fifth committed file" .rpiv/guidance/architecture.md` returns 1
- [ ] The leg file lands in the commit-back docs: `grep -rn "state/glints-leg.json" README.md AGENTS.md .rpiv/guidance/ .cursor/rules/workflow-safety.mdc` returns the doctrine sites
- [ ] The two commands land in every command table that owns them: `grep -l "probe-glints" README.md AGENTS.md .rpiv/guidance/architecture.md .rpiv/guidance/scripts/architecture.md` lists all four files
- [ ] The replay command lands in the tests guidance: `grep -c "replay-glints" .rpiv/guidance/tests/architecture.md` returns the coverage-map entries
- [ ] The stale capture claim is gone: `grep -c "hosted run never captures" src/config.ts` returns 0
- [ ] The shared-root claim lands: `grep -n "glints-capture.ts" src/config.ts` returns the LINKEDIN_CAPTURES_ROOT doc
- [ ] The spike protocol is documented: `grep -n "probe-glints" README.md` returns the Smoke-run spike gate, the spike protocol section, and the local-run block
- [ ] The under-return contract is documented: `grep -c "retry on the next tick" README.md` returns 2 (the pipeline step and the glints section)

#### Manual Verification:
- [ ] The README's three legs read consistently: the Threads walk (step 1), the PC LinkedIn loop (step 2), the hosted Glints walk (step 3); the pipeline numbering runs 1-11 with no gap
- [ ] The README config table names all four surface entry shapes (tag, url, linkedin, glints) and the platforms row carries the three booleans
- [ ] The spike protocol renders in order: dispatch probe-glints → replay the artifact → flip the flag
- [ ] The guidance coverage map lists all eight glints suites (parser, capture, enrich, leg, walk, fetch-glints, probe-glints, replay-glints)
- [ ] The workflow-safety rule names four committed state files with glints-leg.json inside the Commit state set
- [ ] The stale README email claim (the combined "+ LinkedIn" subject) is gone — the per-surface subject renders for a glints surface

## Desired End State

```jsonc
// watcher.config.json — the third leg configured (keyword matrix + the main board)
"surfaces": [
  // ...the existing tag/url/linkedin entries...
  { "type": "glints", "value": "react jakarta" },
  { "type": "glints", "value": "developer indonesia" },
  { "type": "glints", "value": "all" }          // the main board (the empty-SearchTerm query)
],
"platforms": { "linkedin": true, "threads": true, "glints": true }
```

```
// a digest email body — a glints match carries the [glints] token and the detail-page facts
3 new job posts — glints: "react jakarta"

1. [glints] Senior Frontend Engineer — PT Example
   Jakarta · Salary: Rp 5-7 juta/bulan
   Employment: Full-time · Experience: 36 months · Education: Bachelor's degree
   Skills: React, TypeScript, Next.js
   Requirements: 3+ years building production React apps…
   — @PT Example
   https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124
```

```
// a zero-match heartbeat — the glints leg line rides the funnel block
loker-watcher — 2026-12-06T03:10:00.000Z

0 new job matches.

  61 unique post(s)
  44 within 72h
  12 judged candidate(s)
  2 relevant + located
  0 skipped by the judge
  Glints leg: ok — 6 surface(s) walked, 16 enriched of 41 candidates
```

```bash
# the live spike — the gate before the first hosted run
# Actions → probe-glints → Run workflow, then read the log + download the captures artifact
npm run probe-glints          # locally, the same read-only walk

# the offline replay of a captured session
npx tsx scripts/replay-glints.ts captures/20261206T031000Z/
```

## File Map

```
src/glints-parser.ts                 # NEW — the pure searchJobsV3 payload parser + the JSON-LD detail parser + the query/variables builder
src/glints-capture.ts                # NEW — the mirrored raw-body capture sink (atomic, session-stamped, warn-once, retention)
src/glints-enrich.ts                 # NEW — the detail-page enrichment walk: paced navigations, JSON-LD → text merge, the count cap, under-return
src/glints-leg.ts                    # NEW — the committed state/glints-leg.json reader/writer + the episode gate + the leg-status type
src/glints-walk.ts                   # NEW — the surface acquisition walk: the evaluate-primary arm + the explore-capture fallback arm + the tagged errors (the D11 placement amendment)
src/fetch-glints.ts                  # NEW — the orchestration: context, origin navigation, pooled paced API calls, merge/sort/stamp, enrich, leg state; re-exports the tagged errors from glints-walk (the D11 placement amendment)
scripts/probe-glints.ts              # NEW — the live Actions-runner spike (read-only, exit 1 naming the gate)
scripts/replay-glints.ts             # NEW — the offline capture-session replay
.github/workflows/probe-glints.yml   # NEW — the dispatch-only spike workflow with the captures artifact upload
tests/glints-parser.test.ts          # NEW — the parser suite (payload rows, drop+count, JSON-LD edges, query builder)
tests/glints-capture.test.ts         # NEW — the sink suite (atomic writes, stamps, warn-once, retention, the offline oracle)
tests/glints-enrich.test.ts          # NEW — the enrichment suite (cap boundary, under-return, text merge, missing JSON-LD)
tests/glints-leg.test.ts             # NEW — the leg-state suite (reader degrade, episode lifecycle, one-alarm gate)
tests/glints-walk.test.ts            # NEW — the walk suite (evaluate arm, fallback arm, challenge detection, fault vocabulary)
tests/fetch-glints.test.ts           # NEW — the orchestration suite (pacing spacing, merge/sort, stamp, join priority, teardown)
tests/probe-glints.test.ts           # NEW — the probe suite (entry guard, floor gates, tagged-arm propagation)
tests/replay-glints.test.ts          # NEW — the replay suite (schema pin, USAGE gate, never writes)
tests/fixture/glints-search-response.json  # NEW — a schema-shaped searchJobsV3 payload (replaced by a real capture after the spike)
tests/fixture/glints-detail-page.html      # NEW — a detail page with the JSON-LD JobPosting block + the no-block and BreadcrumbList edges
src/fetch-threads.ts                   # MODIFY — the shared anonymous chromium factory gains `export` (the orchestration's default, Slice 7)
src/config-file.ts                   # MODIFY — the Surface union gains glints, the reserved "all", PlatformFlags.glints, the flag-aware rule, the resolve guard
src/types.ts                         # MODIFY — Post.platform gains "glints" + the id-collision doc comment
src/linkedin-payload.ts              # MODIFY — isValidStamp gains the "glints" literal (the lockstep closed set; slice 1)
watcher.config.json (surfaces)       # MODIFY — the glints surfaces join at SLICE 9 (with the partition fix), not slice 1 (the intermediate-state safety rule)
src/index.ts                         # MODIFY — the glintsFetch seam, the third acquisition arm, the three-way flag sites, the episode alarm sequence
src/email.ts                         # MODIFY — the three-way platformToken + the glints blocked alarm
src/pipeline-helpers.ts              # MODIFY — the surfaceLabel glints branch
src/heartbeat.ts                     # MODIFY — HeartbeatStats.glintsLeg + glintsLegLine
watcher.config.json                  # MODIFY — slice 1: the required platforms.glints member (false, the spike gate); slice 9: the glints surfaces
package.json                         # MODIFY — the probe-glints/replay-glints npm scripts + the explicit lint/format lists
.github/workflows/watch.yml          # MODIFY — the Commit state step adds state/glints-leg.json (guarded)
scripts/commit-state-rebase.sh       # MODIFY — the conflict-skip set gains state/glints-leg.json
tests/config-file.test.ts            # MODIFY — glints valid + rejection cases + the flag-aware rule (shape-assert only, the N089 lesson)
tests/fetch-linkedin.test.ts        # MODIFY — the platforms literal gains the required glints member (the closed set's typecheck tail)
tests/index.test.ts                 # MODIFY — MIXED_CONFIG + the platforms overrides gain glints (slice 9 adds the wiring tests)
tests/probe-linkedin.test.ts        # MODIFY — the platforms literal gains the required glints member
tests/watch-linkedin.test.ts        # MODIFY — the platforms literal gains the required glints member
tests/index.test.ts                  # MODIFY — the partition regression, the third arm, the notify three-way, the parked gate, the degrade path
tests/email.test.ts                  # MODIFY — the three-way token + the blocked-alarm builder
tests/heartbeat.test.ts              # MODIFY — glintsLegLine
README.md                            # MODIFY — the glints leg section (platform set, config, commands, the spike protocol)
AGENTS.md                            # MODIFY — the module map + the commands + the state-writer count
.rpiv/guidance/architecture.md       # MODIFY — the platform set, the state files, the script table
.rpiv/guidance/src/architecture.md   # MODIFY — the module map, the writer count, the fetcher recipe
.rpiv/guidance/scripts/architecture.md    # MODIFY — the scripts count + the probe/replay entries
.rpiv/guidance/.github/workflows/architecture.md  # MODIFY — the workflow inventory + the commit-back set
.rpiv/guidance/tests/architecture.md      # MODIFY — the coverage map (the glints suites)
.claude/skills/validate-e2e/SKILL.md      # MODIFY — the platform set in the live-feed protocol
.cursor/rules/workflow-safety.mdc         # MODIFY — the committed state-file set
src/config.ts                             # MODIFY — the LINKEDIN_CAPTURES_ROOT doc's "the hosted run never captures" claim goes stale once the glints leg captures (Slice 12)
```

## Ordering Constraints

- Slice 1 (config) is the foundation: every later slice imports the glints surface type or the platform literal.
- Slice 1 ships ONLY the required `platforms.glints` member in watcher.config.json — the glints SURFACES join at Slice 9 (with the partition fix). A hosted run on the intermediate state (glints surfaces committed, the src/index.ts negative partition unfixed) would route them into resolveSurfaces and die at the new guard; with the flag false and zero glints surfaces the run stays green (the slice-verifier's atomicity finding).
- Slice 2 (parser) before 4 (enrich) and 6 (walk): both consume the parser. Slice 3 (capture) before 6: the walk wires the sink.
- Slice 5 (leg state) before 7 (orchestration): the walk's leg state rides the type. Slice 5 before 8 (rendering): the LegLine type.
- Slice 6 (walk) before 7 (orchestration). Slice 7 before 9 (wiring) and 10 (probe).
- Slice 8 (rendering) before 9 (wiring): index.ts sets HeartbeatStats.glintsLeg.
- Slices are strictly sequential (one generated, verified, and locked per session) — no parallel generation.
- External gate: the first hosted run that turns `platforms.glints` on waits for a green probe-glints dispatch (the live spike). The hosted walk code may merge behind the flag before then.
- `watcher.config.json` and the config validator change in the SAME commit (a required `platforms.glints` member is a breaking config change — the 68c1e2d precedent added the linkedin member the same way).

## Verification Notes

- **The negative-partition wiring bug** (`src/index.ts:258-264`): a glints surface silently falling into the threads bucket is the one failure mode the type system will not catch — the regression test (a glints surface never reaches `resolveSurfaces`) is mandatory.
- **The under-return contract**: capped-out candidates must be dropped entirely by the fetcher (never judged, never marked seen) — no precedent exists for a fetcher deliberately under-returning; a regression test must pin it.
- **Empty is success** (defb8af): a glints surface yielding zero posts is SUCCESS, never a failure — pin the log line.
- **The shape-break tripwire**: a 200 body whose `data.searchJobsV3.jobsInPage` is missing entirely is the schema-break signature (fault, not empty); log a body excerpt so the signal is visible in the Actions log, and capture the body for replay.
- **The capture-first precondition** (lesson 6, `14ccec5`): the harness ships with the fetcher. Fixtures are schema-shaped synths from the career-ops reference and the first-hand probe until the spike lands a real capture; the replay harness pins them after.
- **Do not hard-pin operator-editable config values in tests** (N089): shape-assert only for the flag-aware rule; no hard-coded surface counts.
- **The email byte-identical pin**: the all-Threads and all-Threads+LinkedIn digest shapes stay byte-identical when glints yields no matches (the 68c1e2d precedent).
- **knip (CI's final gate)**: every exported symbol in a new module must be reachable from a package.json entry or a test — no dead exports.
- **package.json's lint/format lists are explicit per-script files** (the 14ccec5 lesson): `scripts/probe-glints.ts` and `scripts/replay-glints.ts` must be appended or lint never sees them.
- **Manual**: the live spike from a real Actions runner (the GraphQL call from the browser context passes Cloudflare; the detail page loads; the verdict is recorded) BEFORE the first hosted run; a first hosted run completes inside the 8-minute envelope with the cap active; the digest shows a glints match with the token and the detail facts; a forced dark leg degrades to a threads+linkedin run with one log line and one alarm.

## Performance Considerations

- The envelope: ~320-360s of fetch budget shared with the Threads walk. The glints walk costs one paced origin navigation + N paced API calls (one per surface — anonymous access is page-1-only per query, so there is no pagination loop) + up to `ENRICHMENT_CAP` paced detail navigations. At the repo's measured 5-15s band (mean ~10s): 6 surfaces + 16 enrichments ≈ 220s. Every constant is module-top, documented with this arithmetic, and marked for a post-launch retune commit (lesson 8: every precedent needed measured revision after first live runs).
- The pacing gate is reserve-before-sleep (`src/linkedin-fetch.ts:143-171`): the rate is pacing-bound, not width-bound, so the runPool width (2, the LinkedIn precedent) does not raise the request rate.
- Cheapest per-job bandwidth: a 30-job GraphQL page is a few KB vs ~850KB for the SSR page; the detail pages are the only heavy fetches, and the cap bounds them.
- The anonymous pagination cap (~50-150 jobs/query) is a partial-result boundary, not an error — a 10-minute cadence with a keyword matrix makes it a coverage bound.

## Migration Notes

No persisted schema migration: the seen-state map is platform-blind (`diffNew`, `src/state.ts:207-213`) and recency-pruned, so glints ids ride it unchanged. The ONE breaking change is config-shaped: `platforms.glints` becomes a required boolean member (the `readPlatforms` precedent), so `watcher.config.json` gains the member in the same commit — a config without it fails fail-visibly naming the key, exactly as a missing `platforms.linkedin` does today. The new `state/glints-leg.json` is absent until the first live run writes it; the watch.yml Commit state step adds it with the same `-f` guard the health file carries. Rollback: set `platforms.glints` to false (the parked-arm precedent — a false flag empties the arm and the walk never opens a browser).

## Pattern References

- `src/fetch-threads.ts:230-282` — the logged-out Threads walk: the anonymous `contextFactory()` + `runPool` + all-fail gate shape (the hosted anonymous walk's closest template).
- `src/fetch-threads.ts:295-315` — the GraphQL XHR capture + parse idiom (the fallback arm's template).
- `src/extract.ts:59-100` and `src/linkedin-parser.ts:243-260` — the pure parser with drop+count, never throws.
- `src/linkedin-fetch.ts:143-171` — the pacing gate (reserve-before-sleep, per-walk closure) — minted fresh for glints per D7.
- `src/linkedin-capture.ts` — the capture sink to mirror per D8.
- `src/judge-health.ts` + `src/index.ts:101-137` — the committed episode bit + the pre-write alarm gate (the leg-state precedent per D5).
- `scripts/probe-linkedin.ts` — the probe shape (read-only, tagged local gates, entry guard).
- `.rpiv/guidance/src/architecture.md` — the 7-step "Adding a New Platform Fetcher" recipe (encodes the LinkedIn lessons).

## Developer Context

**Q (directional, pacing gate):** The glints walk needs a pacing gate; the LinkedIn walk's 5-15s gate (`src/linkedin-fetch.ts:143-171`) is module-private and PC-leg-sized. Mint its own, or export and share?
**A:** Mint its own gate — the duplication-over-widening precedent; the hosted band may differ.

**Q (directional, capture harness):** Mirror the LinkedIn capture/replay pair for glints, or generalize a shared module?
**A:** Mirror the pair — the repo duplicates rather than generalizes; the LinkedIn sink is LinkedIn-shaped.

**Q (directional, rendering):** Should the glints leg follow the explicit-branch rendering pattern (`[glints] ` token, `glints/<value>` label, a glintsLegLine)?
**A:** Follow the pattern — the LinkedIn second-surface precedent extended exactly those sites.

**Q (directional, robots):** Should the design keep robots.txt as a hard constraint (the argument that killed the SSR keyword walk)?
**A:** Keep robots as a constraint — the steady-state path never touches a disallowed URL.

**Q (genuine, GraphQL call):** How should the walk issue the searchJobsV3 call — evaluate from the page, capture the page's own XHRs, or hybrid?
**A:** Hybrid — evaluate first, capture as fallback (the fallback rides the app's own request machinery and gives the browser a chance to solve a managed challenge; it is the recorded robots departure, leg-visible).

**Q (genuine, episode alarm):** Where should the glints episode marker live — committed state, heartbeat-only, or alarm-per-tick?
**A:** Committed state file — `state/glints-leg.json` with an episode bit (the judge-health discipline; the fresh-VM argument rules out a repo-local flag).

**Q (genuine, cap unit):** What unit is the enrichment cap — count, wall-clock, or both?
**A:** Count cap, shared per walk — deterministic, offline-testable, the MAX_POSTS_PER_SURFACE precedent.

**Q (genuine, main board):** How is the main board configured — a reserved value, implicit, or a distinct surface shape?
**A:** A reserved value — `{ "type": "glints", "value": "all" }` maps to the empty-SearchTerm query.

**Q (genuine, spike workflow):** Where does the live Actions-runner spike live — a dispatch-only workflow, a watch.yml job, or a one-off branch dispatch?
**A:** A dispatch-only workflow — `.github/workflows/probe-glints.yml`, no cron, no state write, captures uploaded as an artifact.

**Q (genuine, salary absent):** When the employer hides the salary, what does the judged text carry?
**A:** Render "Not Disclosed" — the judge sees the employer chose to hide it.

**Q (design summary):** Ready to proceed to decomposition?
**A:** Proceed.

**Q (decomposition):** Approve the 12-slice decomposition?
**A:** Approve.

**Q (slice 2 checkpoint):** Approve Slice 2 (Pure parser) — the pure searchJobsV3 parser core, verified green in a scratch tree (tsc 0, biome 0, 33/33 tests)?
**A:** Approve. (slice-verifier: Decisions OK / Cross-slice OK; the knip warning fixed — GlintsSalary and SearchJobsVariables gained test importers; the salary-rendering divergence from the Desired End State sample recorded as the lesson-8 deferral — raw amounts ship until the spike verifies the unit)

**Q (slice 3 checkpoint):** Approve Slice 3 (Capture sink) — the mirrored raw-body sink with the kind discriminator, verified green in a scratch tree (tsc 0, biome 0, 21/21 tests)?
**A:** Approve. (slice-verifier: Decisions OK / Cross-slice OK / Research OK; three NOTEs — the header's divergence count fixed in place to name the dropped matched-arm-only fields (received, minted, fresh); the test's by-value endpoint literal kept so the sink stays parser-free and the slice standalone; src/config.ts joins Slice 12's docs lockstep for the stale "the hosted run never captures" comment, src/config.ts:69-81)

**Q (slice 4 checkpoint):** Approve Slice 4 (Enrichment walk) — the detail-page enrichment walk (dedupe + newest-first sort + the count cap, paced navigations, JSON-LD → text merge, degrade-never-drop, under-return, capture wiring), verified green in a merged scratch tree (tsc 0, biome 0, 791/791 tests with the 22 enrich tests green)?
**A:** Approve. (slice-verifier: Decisions OK / Cross-slice OK / Research WARNING — the EnrichGlintsDeps doc cited D7 for the shared-ordinal rule when the capture contract is D8; fixed in place; the merged run also closed one Slice-1 application gap in the scratch copy — the "listed three times" duplicate-surfaces test needed the threads-off platforms override)

## Design History

- Slice 1: Config closed set — approved as generated (revised once after the slice-verifier's atomicity finding: the four linkedin-count tests get threads:false; the watcher.config.json edit ships the flag only, the surfaces deferred to Slice 9. AMENDED at Slice 11's lock (the merged-tree verification): the resolveSurfaces guard (Region G) spelled as the per-type split — the linkedin message stays verbatim (its existing test pin), the glints arm matches the new pin; a merged "linkedin or glints" message breaks the linkedin pin)
- Slice 2: Pure parser — approved as generated (slice-verifier: Decisions OK / Cross-slice OK; the knip warning fixed — GlintsSalary and SearchJobsVariables gained test importers; the salary-rendering divergence from the Desired End State sample recorded as the lesson-8 deferral — raw amounts ship until the spike verifies the unit)
- Slice 3: Capture sink — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research OK; three NOTEs — the header's divergence count fixed in place to name the dropped matched-arm-only fields (received, minted, fresh); the test's by-value endpoint literal kept so the sink stays parser-free and the slice standalone; src/config.ts joins Slice 12's docs lockstep for the stale "the hosted run never captures" comment, src/config.ts:69-81)
- Slice 4: Enrichment walk — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research WARNING — the EnrichGlintsDeps doc cited "the capture sink's D7 rule" for the shared-ordinal uniqueness when the capture contract is D8; the citation is fixed in place; the merged scratch tree ran the full suite 791/791 with the 22 enrich tests green — one Slice-1 application gap found and closed in the scratch copy: the "listed three times" duplicate-surfaces test carries linkedin-only surfaces and needed the same threads-off platforms override as the four count tests)
- Slice 5: Leg state + episode — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research OK after three fixes — the Slice-5 Files line amended to include src/config.ts (the JUDGE_HEALTH_PATH precedent; Slice 12's :69-81 doc fix coexists without region conflict); the alarm/flush order contradiction resolved — the header picks send-then-flush (notify-before-persist), names the deliberate divergence from the exhaustion path's flush-first (src/index.ts:126-135 — that run is dying and the flush must beat the exit; this leg degrades and continues), and cites the N063 unconditional-flush accepted cost; the "never imports email" criterion reworded to the import seam — `grep -c 'from "./email.js"' src/glints-leg.ts` returns 0; verified green in the merged scratch tree: tsc 0, biome 0, 820/820 tests, knip 0)
- Slice 6: Surface walk — approved as generated (slice-verifier: Decisions VIOLATION — the tagged-error PLACEMENT: D11 names src/fetch-glints.ts as their home, but the walk must throw glintsBlocked while the orchestration imports the walk — defining them there forces a cycle — so both families live in src/glints-walk.ts and the orchestration re-exports them for the probe: the recorded placement amendment to D11 and the File Map, ratified at the checkpoint; Cross-slice OK — Slices 1-5's exports match character-for-character, no forward imports, knip clean; Research WARNINGs fixed in place — the D4 sort citation redirected to the enricher's selectEnrichmentCandidates, the linkedin-context precedent claim corrected (the live repo imports the tagged errors directly from the lower module; the orchestration's re-export is the glints family's own shape), the stale fetch-threads line range updated to :406-409, the unused ResponseLike import dropped, the defb8af log pin added; verified green in the merged scratch tree: tsc 0, biome 0, 850/850 tests, knip 0. PROVENANCE NOTE: the explore URL's keyword param was confirmed first-hand 2026-12-06 (a fetch of glints.com/id/opportunities/jobs/explore?keyword=react renders the react board to an anonymous reader) — a verification that postdates the 2026-12-05 research artifact, which named the explore surface and the LATEST sort but not the param form; the sortBy=LATEST param stays marked for the spike's confirmation)
- Slice 7: Fetch orchestration — approved as generated (slice-verifier: Decisions VIOLATION — the slice MODIFYs src/fetch-threads.ts (the `export const chromiumContextFactory` one-line amendment, the only quarantine-preserving default for the orchestration's factory) without an artifact record — recorded at lock per the Slice-5 src/config.ts precedent: the Files line, the Architecture MODIFY entry, and the File Map gain the entry; Cross-slice OK — Slices 1-6's consumed signatures match character-for-character, no forward imports, no cycles, knip clean, with one NOTE — the merged scratch tree lacks Slice 5's watch.yml/commit-state-rebase.sh MODIFYs (scratch-only; the artifact carries them and implement applies them at merge); Research WARNING fixed in place — the FetchGlintsDeps JSDoc's stale `src/fetch-threads.ts:228` citation corrected to :232 (the zero-arg `await contextFactory()`); verified green in the merged scratch tree: tsc 0, biome 0 (the full repo lint), 870/870 tests (850 + 20, stable across two runs — one harness race found and fixed in place: the pre-written leg file's fire-and-forget `void writeFile` raced loadGlintsLeg under full-suite load; awaited), knip 0)
- Slice 8: Rendering — approved as generated (slice-verifier: Decisions OK — D10's three explicit-branch sites delivered as committed, the BLOCKED emphasis mirrors the LinkedIn DARK precedent (uppercase = the one alarming state, the D5 persistent death; faulted lowercase = alarm-free), the heartbeat ordering linkedin → glints → degraded is coherent; Cross-slice NOTE — every consumed signature matches character-for-character (GlintsLegLine {status; detail?} from the locked Slice 5, Post.platform's three-member union from Slice 1, Surface's glints arm), no forward references to Slices 9-12, knip clean standalone, with one dangling claim: the locked Slice-5 doc (the GlintsLegLine comment naming "the digest riders") and Slice-7's GlintsFetchResult.leg doc name digest ridership no slice in the decomposition wires — buildSurfaceDigest's leg?: LegLine is the LinkedIn vocabulary and no remaining slice touches src/email.ts; by design a blocked/faulted glints leg yields zero glints posts, so no glints digest exists to ride, and D10's committed scope is exactly the three sites delivered — the over-broad doc comments stay as-is in the locked fences (recorded here, not rewritten); Research OK — the byte-identical digest pin holds (the threads and linkedin arms unchanged), the Desired End State sample lines render verbatim through the new branch; verified green in the merged scratch tree: tsc 0, biome 0 (the full repo lint), 879/879 tests (870 + 9), knip 0)
- Slice 9: Pipeline wiring — approved as generated (slice-verifier: Decisions OK — D2's third arm on the glintsFetch seam, D5's episode sequence owned by the walk (the arm catches only the tagged vocabulary after the walk's own alarm/flush), D11's ok/blocked/faulted leg vocabulary, D14's raw-mirror surfaces line, FR-8's degrade, and the D12 raw-propagate mirror all delivered; the flag-stays-false watcher.config.json choice honors the Ordering Constraints' spike gate (the flag empties the arm, the walk never launches, the run stays green behind the partition fix); Cross-slice OK — Slices 1/5/6/7/8's consumed signatures match character-for-character (fetchGlintsPosts/FetchGlintsDeps/GlintsFetchResult and the re-exported isGlintsBlocked/isGlintsAllFaulted; GlintsBlocked.reason/GlintsAllFaulted.message; GlintsLegLine; HeartbeatStats.glintsLeg; GlintsSurface/PlatformFlags/Post.platform), no forward references to Slices 10-12, no import cycles, the four-literal closed-set tail matches Slice 1's PlatformFlags requirement, and the notify-filter/partition changes stay byte-identical for tag/url/linkedin surfaces; Research WARNINGs fixed in place — the partition-regression test's 102-char assert.ok wrapped to biome's canonical form (lineWidth 100), and the Region-6 MODIFY spec corrected to :246-265 (the on-disk D14 comment block starts at :246, not :247); a re-verify dispatch misread the untouched artifact fences as a missing slice — the by-design record: the artifact is written only on approval, so the code lived in the generated payload. AMENDED at Slice 11's lock (the merged-tree verification): the raw-propagate test's empty graphql body replaced with a non-empty body — the threads all-fail gate (src/fetch-threads.ts, results.length === 0) fired before the glints arm, so the pinned /browser launch exploded/ never surfaced; the one-line fix preserves the D12 mirror's intent)
- Slice 10: Probe spike — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research WARNING — four lint rows fixed in place via `npx biome check --write`: the fetch-glints/fetch-threads import order in the script, the node:* import order and the ../scripts-before-../src placement in the test, and a 110-char import wrapped to biome's canonical multi-line form; the remaining NOTE is prose-only — the script's doc comments and the workflow's upload comment name Slice 11's replay script, no import, resolves at Slice 11; Cross-slice carried the recorded D11 placement amendment — the probe imports isGlintsBlocked/isGlintsAllFaulted from src/fetch-glints.js per the Slice-6 re-export; the read-only posture is structural: env: {} makes resolveEmailConfig throw inside the fetch's best-effort catch, the leg file defaults to os.tmpdir() scratch, and an ok run writes no leg file at all (the change-gated flush); local gates deferred to implement — Slices 1-9 live in the artifact, the verifier audited the projected state HEAD + locked slices)
- Slice 11: Replay — approved as generated (slice-verifier: Decisions OK — D8's mirrored pair delivered: the replay-linkedin idiom character-for-character (runReplay + ReplayDeps, the tagged zero-argv gate, the entry guard, the usage-bare/FAILED-wrap/exit-1 contract), the session-directory input as the faithful adaptation of the sink's captures/<stamp>/<padded ordinal>-<slug>.json layout and the Desired End State usage, lesson 6's offline half, the read-only posture, the kind-discriminator dispatch with the leg-visible fallback, the defb8af empty-session no-op, and 14ccec5's explicit lint/format lists merged with Slice 10's locked entries; Cross-slice VIOLATIONs surfaced and resolved — Slice 9's locked raw-propagate test is unpassable as written (the threads all-fail gate fires before the glints arm; amended per the checkpoint's cascade decision) and the criterion's suite count mislabeled the baseline: the faithful merged tree runs 919 (896 + 23), and the prior session's tree had dropped 8 of Slice 1's config-file tests, restored here; Research WARNINGs fixed in place — the fences carry the biome-canonical shapes (two format rows fixed via biome check --write: the names-chain collapse, the assert.match wrap) and the parser-ride grep criterion reworded to pin the two dispatch call sites (the names ride 5 lines, not 2); verified green in the merged scratch tree: tsc 0, biome 0 (the full repo lint), 23/23 slice suite, 919/919 full suite, knip 0 — the knip lint-staged finding was purely the scratch copy's missing .husky, clean with it present)
- Slice 12: Docs lockstep — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research OK after three fix rounds — Round 1 fixed two VIOLATIONs: the src-guidance Region 4 sendDigest rider comment reverted to the on-disk truth "the digest carries the linkedinLeg + degradedLine riders" (no locked slice wires a glints digest rider — the locked Slice-8 record: a blocked/faulted glints leg yields zero glints posts, so the glints leg line rides the HEARTBEAT, not the digest) and the README step 7 restored to the FULL on-disk judge text of the old step 6 (the two-line abbreviation would have deleted the judge-stage documentation); Round 2 fixed two criteria defects: the platform-name grep went case-insensitive (`grep -rli "glints"` — the tests guidance and the cursor rule carry the name lowercase) and the spike-protocol criterion reworded to the three sites the slice delivers (the Smoke-run gate, the spike protocol section, the local-run block — the Setup note carries no "probe-glints"). SKELETON AMENDMENT at lock: the Step-5 skeleton's Architecture section carried no headings for the 10 doc files (the File Map listed them); the headings and fences are added at this lock. The README's stale "+ LinkedIn" combined-subject claim — corrected to the per-surface digest shape (`3 new job posts — glints: "react jakarta"`, the on-disk buildSurfaceSubject/renderSurface at src/email.ts:58-70) — is a docs-lockstep discovery: the email went per-surface in an earlier design and the README never caught up. Working-tree note: untracked leftovers from a prior session's scratch verification (scripts/probe-glints.ts, tests/probe-glints.test.ts, .github/workflows/probe-glints.yml, a package.json mod carrying probe-glints but not replay-glints) sit in the tree; they are consistent subsets of the locked fences and implement applies the artifact wholesale). FENCE NOTE: the doc fences use four-backtick outer fences because the README and src-guidance payloads carry nested json/bash/typescript code blocks — a three-backtick outer fence would close at the first nested block and render the region truncated; a duplicate three-backtick copy of the payload from the interrupted lock was removed at finalize)

## References

- `.rpiv/artifacts/solutions/2026-12-05_18-54-42_add-glints-surface.md` — the solution analysis this design chains from (the acquisition-strategy selection, the option comparison, the trade-offs).
- `.rpiv/artifacts/research/2026-12-05_17-29-40_add-glints-surface.md` — the research (the walk-host decision, the seam map, the first-hand Glints probe).
- `.rpiv/artifacts/discover/2026-12-05_17-02-11_add-glints-surface.md` — the discover FRD (8 decisions, the deferred walk-host question).
- `https://raw.githubusercontent.com/career-ops-hq/career-ops/main/providers/glints.mjs` — the working no-auth searchJobsV3 implementation (the query, the variables, the pagination stops, the UA filtering note).
- `src/fetch-threads.ts:124-136,228,295-315` — the ContextLike seam, the anonymous call shape, the GraphQL XHR-capture precedent.
- `src/config-file.ts:16-19,197-201,221-233,265-294,386-407` — the Surface union and the closed-set seams.
- `src/index.ts:243-245,258-264,271-317,354-362,506-508` — the partition, acquisition, parked gate, notify filter.
- `src/linkedin-fetch.ts:143-171` — the pacing-gate precedent; `src/recency.ts:13-22` — the silent-drop timestamp gate.
- `https://glints.com/robots.txt` — the disallow set that decides the steady-state path.
