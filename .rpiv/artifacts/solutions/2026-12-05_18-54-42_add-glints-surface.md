---
date: 2026-12-05T18:54:42+0700
author: Yogiswara Utama
commit: d0f5496
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Add Glints as a watched platform surface (acquisition strategy)"
confidence: medium
complexity: medium-high
status: ready
verdict: pass
tags: [solutions, glints, fetcher, graphql, acquisition, robots, cloudflare, enrichment]
last_updated: 2026-12-05T18:54:42+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Add Glints as a watched platform surface (acquisition strategy)

**Date**: 2026-12-05T18:54:42+0700
**Author**: Yogiswara Utama
**Commit**: d0f5496
**Branch**: ukind/feature/add-support-for-glints
**Repository**: feature-add-support-for-glints

## Research Question
The walk host is settled (hosted anonymous walk in the GitHub Actions cron on the `ContextLike` seam, no session secret — the research checkpoint). This analysis picks the remaining open design question: **where the Glints candidate list comes from each tick, and how the detail-page enrichment rides it** — the acquisition strategy for the third platform leg.

## Summary
**Problem**: Glints carries job postings that never appear on Threads or LinkedIn. The watcher needs a third leg that fetches candidates, enriches each from its detail page before judging, and rides the existing platform-blind funnel — inside an 8-minute Actions envelope, behind Cloudflare, from a datacenter IP, with the repo's #1 lesson (bot defense killed 4 LinkedIn transports in 2 weeks) as the standing constraint.

**Recommended**: Anonymous GraphQL client — **browser-context variant**. Acquire candidates by issuing the no-auth `searchJobsV3` GraphQL call from inside the `ContextLike` page (or capturing the page's own XHRs), sort client-side by the payload's `createdAt`, then enrich from the robots-allowed detail-page JSON-LD. It is the only candidate that simultaneously rides the decided browser seam, keeps the keyword dimension, gets a freshness signal for free, and never touches a robots-disallowed URL.

**Effort**: Medium-High (~4-6 days: ~1,200-1,800 lines across ~14-18 files, plus a mandatory live Actions-runner spike)

**Confidence**: Medium — the acquisition shape is externally verified by 8+ independent scrapers and 5 months of schema stability, but the GitHub-datacenter-IP/Cloudflare behavior is untested by any probe and is the shared, decisive open risk.

## Problem Statement

**Requirements:**
- Glints postings reach the digest, judged against the same configured keywords (the FRD's FR-1/FR-5)
- Each candidate is enriched from its detail page (salary, requirements, location) BEFORE judging — the discover decision, with the research checkpoint's per-tick budget cap (newest first, overflow retries next tick)
- Both keyword search surfaces AND the main board are watched (the discover decision "Both")
- A dark Glints leg degrades the run, never fails it, one alarm per episode (FR-8)
- The walk stays inside the 8-minute Actions envelope (`.github/workflows/watch.yml:154` — ~320-360s fetch budget)

**Constraints:**
- Hosted anonymous walk on the `ContextLike` seam — already decided; no session secret
- Node >= 22, ESM, strict TS flags; no new runtime dependency without stated need; Playwright already present
- Parsers never throw (drop+count); state writes atomic, one writer per file
- The repo's #1 precedent lesson: bot defense is the recurring failure driver — favor the browser-walk seam, probe Cloudflare from a GitHub runner before the first hosted run
- `dedupePosts` keys by `post.id` alone across platforms — a Glints id must provably not collide (UUIDv4 satisfies by construction)

**Success criteria:**
- A staged Glints body parses to Post rows with platform `"glints"`, non-empty text/author/permalink, parseable timestamps, per-surface stamps; bad rows drop with a count, never a throw
- Enriched candidates carry detail-page facts in the text the judge consumes
- The digest shows Glints matches with a `[glints]` token; the heartbeat renders the leg status
- A dark leg yields a threads+linkedin run with one log line; a persistent death sends one alarm per episode
- The acquisition stays inside the envelope at steady state AND at first-run cold start

## Current State

**Existing implementation** (verified against the current tree, commit `d0f5496`):
- The `Surface` union (`src/config-file.ts:16-19`) is the hinge contract: `tag | url | linkedin`, its literal set duplicated in two closed guards with no shared constant — `readSurfaces`' discriminator (`src/config-file.ts:197-201`) and the payload stamp validator `isValidStamp` (`src/linkedin-payload.ts:86-95`)
- The acquisition stage (`src/index.ts:271-317`) is two arms joined in one concatenation return at `:311`; the threads partition at `:258-264` is a NEGATIVE filter (`surface.type !== "linkedin"`) — a glints surface would silently fall into the threads bucket and mis-resolve through `resolveSurfaces`' url fall-through (`src/config-file.ts:386-407`) as a threads URL whose value is a raw keyword
- Four binary platform-flag consumers must become three-way: the startup log (`src/index.ts:243-245`), the partition (`:258-264`), the parked-run gate (`:354-362`), the notify filter (`:506-508`); plus the binary `platformToken` render (`src/email.ts:136`) and `Post.platform` (`src/types.ts:15`)
- The `ContextLike`/`ContextFactory` seam (`src/fetch-threads.ts:124-136`) with the single dynamic `await import("playwright")` quarantine at `:149`; the anonymous zero-arg `contextFactory()` call shape exists in production (`src/fetch-threads.ts:228`)
- The XHR-capture precedent: the authenticated Threads walk parses GraphQL response bodies captured from the page — `page.on("response", ...)` filtering "/graphql/i" + status 200, then `collectThreadItems(JSON.parse(body), items)` (`src/fetch-threads.ts:295-315`)
- The pacing gate (`src/linkedin-fetch.ts:143-171`, module-private, 1 consumer) and the 8-minute envelope with no hosted pacing precedent
- The funnel tail is platform-blind and rides unchanged: `dedupePosts` (`src/pipeline-helpers.ts:29-37`), `filterRecent` (`src/recency.ts:13-22` — silently drops unparseable timestamps), `diffNew` (`src/state.ts:207-213`), the judge (`src/judge.ts:157`, prompts serialize only `id`/`author`/`text` per `src/judge-prompts.ts:71-91`)

**Relevant patterns (with usage counts):**
- `ContextLike` browser seam: 2 hosted walks + the LinkedIn family + 3 fake-context test families (100+ matches across 10 files)
- `runPool` bounded pool: 4 production call sites (`src/fetch-threads.ts:238,339`; `src/linkedin-fetch.ts:251`; `src/judge.ts`)
- Stamp-at-slot-write (email-per-surface): 3 precedent sites; downstream routing is by Surface stamp equality, never platform (`groupMatchesBySurface`, `src/email.ts:82-121`)
- GraphQL-body capture + parse: 1 site (`src/fetch-threads.ts:295-315`) — the closest analog to the recommended candidate
- Plain-`fetch` acquisition transport: **0 sites** (raw fetch exists only in the judge family, 15 call sites; the one raw-HTTP acquisition leg — LinkedIn voyager — was deleted under bot-defense pressure in `8e8f22b`)
- Sitemap/XML/URL-delta code: **0 sites** (repo-wide grep for "sitemap" matches only the research artifact)

**Integration points:**
- `src/config-file.ts:16-19,197-201,221-233,265-294,386-407` — the union, the discriminator, the flag-blind >=1-linkedin rule (to be re-shaped per the checkpoint decision), `readPlatforms`, the `resolveSurfaces` guard
- `src/index.ts:243-245,258-264,271-317,354-362,506-508` — the five flag sites + the acquisition arm
- `src/types.ts:15`, `src/email.ts:136`, `src/pipeline-helpers.ts:16-20`, `src/heartbeat.ts:31-41,121-129`, `src/linkedin-payload.ts:86-95` — the rendering + stamp closed set
- `watcher.config.json` — the glints surface entries + `platforms.glints` flag

## Solution Options

### Option 1: SSR page-1 browser walk
**How it works:** A Playwright walk on the `ContextLike` seam over each configured surface — keyword search URLs plus the main board — parsing server-rendered job cards from `page.content()` (title, company, salary, location, the UUID from the card link), then paced per-candidate detail-page navigations for the newest candidates until the per-tick budget cap, parsing the JSON-LD `JobPosting`.

**Pros:**
- Rides the strongest precedent: the logged-out Threads walk (`src/fetch-threads.ts:230-282`) is a near byte-for-byte template — anonymous `contextFactory()`, `runPool`, hydration gate, `page.content()`, stamp-at-slot-write
- Card markup is 3+ years stable: the styled-components semantic classes (`JobCardsc__JobcardContainer-sc-hmqj50-0`) are identical Sept 2023 to Dec 2026, and ARIA selectors (`role="presentation"[aria-label="Job Card"]`) are deploy-hash-immune — the maintained `ifqygazhar` scraper demonstrates the hash-immune strategy
- Real browser fingerprint by construction — the correct hedge against the Cloudflare tightening trend (2023 plain `requests` worked; 2024-25 maintained scrapers need cloudscraper + cookies)
- Enrichment rides the robots-allowed detail pages

**Cons:**
- **The robots/sort split is the blocking finding.** The robots.txt disallow hits ONLY `*/opportunities/jobs/explore?*` (query-string explore URLs). The main board `/id/lowongan-kerja` is allowed — but ignores `sortBy=LATEST` (byte-identical card order with and without the param; relevance-sorted, premium-boosted: one employer dominated the first ~20 observed cards). The LATEST-sorted, keyword-filtered surface exists ONLY on the robots-disallowed URL. The candidate as specified spans both sides of the robots line; only the main-board side is unambiguously crawl-legal, and that side is a poor freshness instrument.
- Cards carry NO timestamp — freshness lives only in the detail page's `datePosted`, so the newest-first enrichment cap has no ordering signal before enrichment
- `__NEXT_DATA__` is present in the SSR HTML but the `_next/data` JSON endpoint 404s — there is no JSON shortcut; the parse path is the rendered cards
- Page-1 only (~40 cards/surface); the per-keyword ceiling is a fixed poor ratio (the same 0.85MB buys ~40 cards regardless of keyword selectivity)
- The in-flight "Glints TapLoker" rebrand on the ID surface is a live redesign-risk multiplier

**Complexity:** Medium (~1,000-1,400 new lines, ~12-15 files) — but the keyword half rides a disallowed URL.

### Option 2: Sitemap delta walk
**How it works:** Each tick, fetch `sitemap_index.xml` + the job-id shards, diff the URL set against a stored snapshot, and navigate detail pages for ids not yet seen.

**Pros:**
- The one surface robots.txt explicitly blesses end-to-end: the sitemap is declared in robots.txt, the shards are not disallowed, and the detail pages are allowed
- Near-real-time add latency, verified first-hand: a job posted ~15-20 minutes before a probe was already present in `sitemap_job_id_1.xml`
- Whole-board enumeration (~72K ID jobs across 752 shards; ~100k+ including sourced/VN/SG) with no page-1 bound
- The **slug pre-filter lever**: the sitemap URL carries the job slug (`/jobs/software-engineer/<uuid>`), so keyword pre-filtering can run BEFORE any ~450KB detail fetch
- Sitemap protocol stability (sitemaps.org 2005, continuously regenerated since Oct 2022, growing ~3x over 4 years)

**Cons:**
- **The envelope arithmetic is fatal.** Zero `<lastmod>` anywhere (verified in both the index and a job shard, twice) — the spec's incremental-fetch mechanism is unavailable, so every tick is a full ~1,200-request census. The cold-start detail navigation is ~1,000,000s at the 5-15s pacing gate, ~37,500s unpaced at width 4 — against a 320-360s budget. Dead on arrival at cold start.
- The seen-state map is structurally the wrong store: it holds judged ids only and is recency-pruned every load (`pruneState`, `src/state.ts:115-140`). An old listing never judged, aged out of the map, re-surfaces as unseen every tick — the enrichment budget is consumed re-enriching stale listings. A new unpruned URL-level store (a 7th `state/` writer + workflow/rebase wiring) is required.
- No ordering signal for the "newest first" enrichment cap (UUIDv4 encodes no time; no lastmod) — the cap burns budget on arbitrary shard-order listings
- Zero scraper precedent (no public Glints scraper uses the sitemap; all 9 GitHub repos and ~10 Apify actors ride search/GraphQL/explore) — no community canary for breakage
- ~101MB/tick uncompressed (~7MB if gzip, unverified); a datacenter-vantage probe DID receive a Cloudflare 403 challenge
- `datePosted` JSON-LD is NOT universal on detail pages (1 of 3 sampled pages had no `JobPosting` block at all)

**Complexity:** High (~25-30 files, est. +1800-2500 lines) — and it cannot fit the envelope.

### Option 3: Anonymous GraphQL client (browser-context variant)
**How it works:** Acquire candidates by calling the no-auth GraphQL endpoint `POST https://glints.com/api/v2-alc/graphql` with the `searchJobsV3` operation — issued from inside the `ContextLike` page (or captured from the page's own XHRs, the `src/fetch-threads.ts:295-315` idiom). Parse the payload into Posts (id = UUIDv4, author = company name, timestamp = the served `createdAt`), sort client-side by `createdAt` for the newest-first cap, then enrich from the robots-allowed detail-page JSON-LD. Coverage is filter-slice fan-out: the configured keyword matrix, each query bounded by the anonymous pagination cap.

**Pros:**
- **Rides the decided `ContextLike` seam with a real browser fingerprint** — the repo's #1 bot-defense lesson satisfied by construction. The plain-fetch variant of this same candidate is explicitly rejected (see Why not alternatives): zero acquisition-side fetch precedent, one negative precedent (the deleted voyager leg), and the known TLS-fingerprint tell.
- **No robots question.** The robots.txt disallows `/api/glintsTracking/*` and `/api/gt/*` — NOT `/api/v2-alc/graphql`. The keyword+LATEST surface's robots problem (Option 1's blocker) never enters the design; the detail pages are allowed.
- **Freshness for free**: `createdAt` is served per job in the payload — the newest-first enrichment cap (the checkpoint decision) has its ordering signal without any detail fetch. This is the only candidate whose timestamp does not depend on the detail page's JSON-LD (which is not universal).
- Direct precedent for the shape: the authenticated Threads walk already parses GraphQL bodies captured from the page (`src/fetch-threads.ts:295-315`); the payload-to-Post parser copies `src/extract.ts`'s normalize/collect shape
- Cheapest per-job bandwidth (field-selectable GraphQL; a 30-job page is a few KB vs 850KB for the SSR page)
- Externally validated by the strongest ecosystem momentum: 8+ Apify actors and the career-ops provider converge on exactly this surface (SSR `__NEXT_DATA__` + `searchJobsV3` + JSON-LD); the forlex actor was rebuilt on it 8 days before the first-hand probe
- The keyword matrix IS the watcher's existing surface model — the fan-out shape is a config edit, not new machinery
- Schema discovery is already done: career-ops publishes a complete working query; ~5 months of `searchJobsV3` stability since the 2026-07-03 migration

**Cons:**
- No contract, no deprecation policy: the endpoint is undocumented and internal; it broke once no-notice (4 days after the June 2026 provider shipped, as a hard 403). Mitigation: the capture/replay harness from day one (the repo's lesson 6) and a parser-shape tripwire.
- Anonymous pagination is deliberately capped (~50-150 jobs/query, query-dependent — three commercial actors describe it as a designed funnel toward login). Beyond the cap: 403, unknown shape, or silent clamp. Fine at 10-minute cadence with a keyword matrix; the cap must be treated as a partial-result boundary, not an error.
- The reverse-engineered query has no sort field (recency is client-side from `createdAt`); actor input schemas hint a server `sortBy` exists — a live probe should close it, but client-side sort is sufficient.
- UA filtering is enforced on the API path (browser UA + origin/referer mandatory) — trivially satisfied inside a browser context, which is precisely the point of the variant.
- The "main board" surface becomes a query shape (empty/all SearchTerm + CountryCode), not a crawled page — a small mental shift from the FRD's wording, functionally equivalent.

**Complexity:** Medium (~1,200-1,800 new lines, ~14-18 files including the capture harness and the live spike script).

### Option 4: Hybrid — SSR keyword + sitemap main board
**How it works:** Keyword surfaces ride Option 1's SSR page-1 walk; the main board rides Option 2's sitemap delta. Two transports in one platform leg.

**Pros:**
- Widest nominal coverage — the keyword net plus the whole board
- Both arms share one detail-page JSON-LD parser and one `Post.platform` literal

**Cons:**
- Inherits Option 2's fatal envelope arithmetic for the board arm (cold start cannot fit; the full-scan census is ~1,200 requests/tick)
- **The volume profile trips documented Cloudflare escalation triggers.** ~1,200 high-volume XML requests plus a headless-browser walk from one shared datacenter IP inside ~8 minutes: Cloudflare's own docs name "sudden spikes in low-score traffic, specific user agents appearing at high volume" as the bot indicator, and JA4 Signals compute per-client request quantiles over 1-hour windows. Progressive challenges are documented (Precursor can invalidate clearance mid-session: "good early requests, poor later ones").
- The two transports present incoherent identities from one IP: the plain-HTTP XML leg must announce a browser UA on a Node TLS stack — "Mismatch is the tell: your User-Agent says Chrome while your JA3 says Python" (Scrapfly). Clearance is per-device, so the browser half's good behavior buys the HTTP half nothing.
- The keyword half is robots-disallowed (Option 1's blocker) and the board half cannot order the enrichment cap (Option 2's blocker) — the hybrid collects both blockers
- No codebase precedent for one platform leg with two transports: the repo's only multi-transport acquisition stage (`src/index.ts:271-317`) achieves it as two separate platform legs; the LinkedIn multi-surface machinery is monomorphic over one transport kind; the second-platform precedent chose ~120 lines of duplication over widening
- Two tagged-error vocabularies, two heartbeat leg lines, a 7th state writer, the largest test surface (~2,000+ test lines; the LinkedIn one-transport suite is 1,710 lines/50 its as a floor per arm)

**Complexity:** High (~1,200-1,500 source lines + ~2,000+ test lines, ~20-25 files) — the largest, collecting both blockers.

## Comparison

| Criteria | Option 1: SSR walk | Option 2: Sitemap delta | Option 3: GraphQL (browser ctx) | Option 4: Hybrid |
|----------|----------|----------|----------|----------|
| Complexity | Medium | High | Medium | High |
| Codebase fit | High (5/6 patterns) | Low (greenfield head) | Medium-High (XHR-capture precedent) | Low (no 2-transport precedent) |
| Risk | High (robots/sort split) | High (envelope fatal) | Medium (no contract) | High (both blockers + volume) |
| Robots compliance | Half (keyword leg disallowed) | Full | Full (API + detail pages) | Half |
| Freshness signal | None pre-enrichment | None pre-enrichment | `createdAt` free in payload | None pre-enrichment |
| Envelope fit | Fits (page-1 only) | Fails at cold start | Fits | Fails at cold start |
| Bot-defense posture | Strong (real browser) | Weak (plain HTTP + volume) | Strong (real browser) | Weak (volume + identity mismatch) |

## Recommendation

**Selected:** Option 3 — Anonymous GraphQL client, **browser-context variant**.

**Rationale:**
- It is the only candidate that clears every kept dimension. The fit filter's blocking concerns land on the others: Option 2 and Option 4 fail the envelope arithmetic at cold start (the single hardest constraint — a hosted run cannot spend ~1M seconds); Option 1's keyword half rides the exact URL pattern Glints's robots.txt specifically excludes (`disallow: */opportunities/jobs/explore?*`), while its allowed main-board half is relevance-sorted and premium-boosted — a poor freshness instrument.
- The repo's #1 precedent lesson (bot defense forced 4 LinkedIn transport rewrites in 2 weeks, `7558747`/`8e8f22b`) selects the transport: a real browser fingerprint. The browser-context variant rides the decided `ContextLike` seam AND keeps the GraphQL payload's structural advantages. The plain-fetch variant of this same candidate is rejected within the selection: zero acquisition-side fetch precedent, the deleted voyager leg as negative precedent, and the documented UA-vs-TLS-fingerprint tell.
- The checkpoint's enrichment-cap decision ("newest candidates first, stop when the budget is hit") needs an ordering signal before enrichment. Only this candidate has one: `createdAt` is served in the search payload. Options 1/2/4 must navigate detail pages to learn recency — the cap would burn budget on arbitrary-order listings.
- The timestamp robustness argument: `filterRecent` (`src/recency.ts:13-22`) silently drops unparseable timestamps, and the detail page's `datePosted` is not universal (1 of 3 sampled pages had no `JobPosting` JSON-LD). This candidate's timestamp comes from the payload, not the detail page — the enrichment is purely for the judge's text, and a missing JSON-LD block degrades the text, not the post's recency membership.
- The keyword dimension maps onto the watcher's existing surface model: a glints surface IS a search query; the fan-out the commercial actors describe is a config edit. The "main board" is the empty-SearchTerm query.

**Why not alternatives:**
- Option 1 (SSR page-1 walk): the LATEST-sorted keyword surface exists only on the robots-disallowed `explore?*` URL, and the allowed main board ignores `sortBy=LATEST` (byte-identical, relevance-sorted). If the operator decides robots compliance is not a constraint, Option 1 becomes viable — its card markup is 3+ years stable and the ARIA selectors are hash-immune — but the keyword half stays on a URL the site asked crawlers not to use.
- Option 2 (Sitemap delta): fatal envelope arithmetic at cold start; the seen-state map is structurally the wrong store (judged-ids-only + recency-pruned = infinite churn for old listings); no ordering signal; zero scraper precedent. The slug pre-filter lever and the near-real-time add latency are genuinely interesting and are recorded below as the escalation path if the GraphQL surface breaks.
- Option 4 (Hybrid): collects both blockers (robots + envelope) and adds the documented volume-escalation profile (~1,200 requests/run from one datacenter IP) plus the UA-vs-TLS identity mismatch. It is the largest build with the weakest precedent.
- Option 3's plain-fetch variant: bypasses the decided seam against the bot-defense lesson; the live Actions-runner spike would be a decisive experiment, but the browser-context variant de-risks it by construction for the same parsing reward.

**Trade-offs:**
- Accepting an undocumented, contract-less internal endpoint (one no-notice hard break in its history, then ~5 months stable) for the only shape that fits the envelope, the seam, and the robots line. The capture/replay harness from day one is the price of this trade.
- Accepting the anonymous pagination cap (~50-150 jobs/query) as a partial-result boundary — a 10-minute cadence with a keyword matrix makes this a coverage bound, not a correctness failure (the feed is windowed by design; no surface offers completeness).
- Accepting that the "main board" is a query shape rather than a crawled page — functionally equivalent to the FRD's intent.

**Implementation approach:**
1. **Config + closed set** (the cross-cutting base every glints shape pays): widen the `Surface` union + the two lockstep literal guards; re-shape the >=1-linkedin rule into the flag-aware relational check (the checkpoint decision); three-way the four binary flag sites + `platformToken` + `Post.platform` + `surfaceLabel`; the `resolveSurfaces` glints guard mirroring its linkedin wiring-bug throw; a `glintsFetch` `WatcherDeps` seam mirroring `linkedinFetch`
2. **Parser first** (`src/glints-parser.ts`): the pure `searchJobsV3` payload-to-Post parser (drop+count, UUID id, company author, `createdAt` timestamp) + the JSON-LD `JobPosting` detail parser (facts into `post.text` — the only path to the judge). Pinned against captured live bodies from day one.
3. **The walk** (`src/fetch-glints.ts`): the `ContextLike` walk issuing the GraphQL search from the page context (or capturing the page's XHRs), client-side `createdAt` sort, the per-tick enrichment budget cap with overflow dropped-entirely (relying on next tick's re-walk — the fetcher must under-return capped-out candidates so they retry), a self-minted pacing gate (copying `makePacingGate`, which is module-private), and the hosted leg-state vocabulary + episode bit (the judge-health episode-bit precedent)
4. **The live spike** (`scripts/probe-glints.ts`, the `probe-linkedin` shape): from a real Actions runner — the GraphQL call from the browser context, the detail page, and the Cloudflare verdict. This is the gate before the first hosted run (the research's #1 open risk).
5. **Heartbeat + alarms**: the glints leg line (the re-derived hosted vocabulary) and the one-alarm-per-episode policy owned by the hosted run

**Integration points:**
- `src/config-file.ts:16-19,197-201,221-233,265-294,386-407` — the union, discriminator, flag-aware rule, platform flag, resolve guard
- `src/index.ts:243-245,258-264,271-317,354-362,506-508` — the five flag sites + the third acquisition arm and its concatenation summand
- `src/fetch-threads.ts:124-136,295-315` — the seam and the XHR-capture idiom
- `src/types.ts:15`, `src/email.ts:136`, `src/pipeline-helpers.ts:16-20`, `src/heartbeat.ts:31-41,121-129`, `src/linkedin-payload.ts:86-95` — rendering + stamp closed set
- `watcher.config.json` — glints keyword surfaces + `platforms.glints`

**Patterns to follow:**
- The logged-out Threads walk: `src/fetch-threads.ts:230-282` (anonymous `contextFactory()`, `runPool`, all-fail gate)
- The GraphQL XHR capture + parse: `src/fetch-threads.ts:295-315`
- The pure parser with drop+count: `src/extract.ts:59-100`, `src/linkedin-parser.ts:243-260`
- The pacing gate idiom: `src/linkedin-fetch.ts:143-171`
- The hosted episode bit: `src/index.ts:101-137` (the judge-health precedent)
- The 7-step "Adding a New Platform Fetcher" recipe: `.rpiv/guidance/src/architecture.md`

**Risks:**
- **GitHub datacenter-IP behavior under Cloudflare (the shared, decisive open risk)**: untested by any probe; a datacenter-vantage XML probe DID receive a 403 challenge. Mitigation: the live spike is the gate; the documented escalation is the optional-session hybrid (`GLINTS_SESSION_STATE`, harvested from the Iron-encrypted `session` cookie — the research's escalation path).
- **Schema break on `searchJobsV3`**: one no-notice hard break in the historical record. Mitigation: capture/replay harness from day one, a parser-shape tripwire, and the sitemap leg (Option 2's robots-blessed surface + slug pre-filter) as the documented fallback transport.
- **The enrichment cap's state interaction**: capped-out candidates must be dropped entirely by the fetcher (never judged, never marked seen) so they retry next tick — there is no precedent for a fetcher deliberately under-returning; a regression test must pin it.
- **The negative-partition wiring bug** (`src/index.ts:263`): a glints surface silently falling into the threads bucket is the one failure mode the type system will not catch; the regression test is mandatory.

## Scope Boundaries
- **Building**: a third platform leg — glints surface type + platform flag, a browser-context GraphQL acquisition with client-side recency, detail-page JSON-LD enrichment under a per-tick budget cap, the hosted leg-state vocabulary + episode alarm, the `[glints]` token, the live Actions-runner spike
- **NOT doing**: no PC leg, no `state/glints-posts.json`, no session secret (unless the live spike forces the hybrid escalation), no judge prompt changes, no separate dedupe/recency/seen-state treatment, no sitemap transport in the first build (recorded as the fallback), no write actions on Glints

## Testing Strategy

**Unit tests:**
- The `searchJobsV3` payload parser: valid rows, drop+count on malformed rows, UUID id-collision safety vs `urn:li:activity:` and pure-digit ids, `createdAt` timestamp parsing
- The JSON-LD `JobPosting` parser: full field merge into `post.text`, the "Not Disclosed" salary case, the missing-JSON-LD degradation, the `BreadcrumbList` coexistence
- The enrichment budget cap: newest-first ordering by `createdAt`, the cap boundary, capped-out candidates dropped entirely (the retry-next-tick contract)
- The config closed set: glints valid + rejection cases, the flag-aware >=1-surface rule (shape-assert only — the N089 lesson), the `isValidStamp` lockstep
- The partition regression: a glints surface never reaches `resolveSurfaces`
- The rendering: the three-way `platformToken` (`[glints] `), the heartbeat leg line, the parked gate with glints-only configs

**Integration tests:**
- The offline walk with a staged `ContextLike` double (URL-keyed `content()` + XHR staging): empty-is-success (the `defb8af` lesson), the all-fail gate, stamp-at-slot-write, the pacing gate with injected now/sleepFn/rng
- The acquisition arm in `runWatcher`: the third summand, the notify three-way filter, the degrade path on a dark leg

**Manual verification:**
- [ ] The live spike from a real Actions runner: the GraphQL call from the browser context passes Cloudflare; the detail page loads; the verdict is recorded before the first hosted run
- [ ] A first hosted run completes inside the 8-minute envelope with the enrichment cap active
- [ ] The digest shows a Glints match with the `[glints]` token and the detail-page facts in the text
- [ ] A forced dark leg (simulated challenge) degrades to a threads+linkedin run with one log line and one alarm

## Open Questions
**Resolved during research:**
- The pagination conflict (research: "page ignored" vs career-ops: working pagination) — both true in different regimes: `page` IS honored within an anonymous cap of ~50-150 jobs/query (query-dependent); beyond it, one of three degradations (403 / unknown shape / silent clamp). The cap is a designed product control, not a bug.
- The robots scope — the disallow hits only `*/opportunities/jobs/explore?*`; the main board is allowed but ignores `sortBy=LATEST`; the GraphQL API path is NOT disallowed; detail pages are allowed; the sitemap is declared and allowed.
- The sitemap's freshness — zero `<lastmod>` (verified twice), but near-real-time adds (a 15-minute-old job was present); removals track the live inventory (stable shard size + churning digests).
- The detail-page `datePosted` — NOT universal (1 of 3 sampled pages had no `JobPosting` JSON-LD); the payload's `createdAt` is the robust timestamp.

**Requires user input:**
- Robots posture: this analysis treats robots.txt as a constraint (it is the decisive argument against Option 1's keyword half). If the operator disagrees, Option 1 becomes viable — decide before implementation.
- The "Not Disclosed" salary cards: acceptable as-is, or should the enrichment note the absence explicitly? (Default: as-is.)

**Blockers:**
- The GitHub datacenter-IP/Cloudflare behavior — untested by any probe; the live Actions-runner spike is the gate before the first hosted run. If the browser-context GraphQL call is challenged, the escalation is the optional-session hybrid (`GLINTS_SESSION_STATE` from the Iron-encrypted `session` cookie).

## References
- `.rpiv/artifacts/research/2026-12-05_17-29-40_add-glints-surface.md` — the research this analysis chains from (the walk-host decision, the seam map, the first-hand Glints probe)
- `.rpiv/artifacts/discover/2026-12-05_17-02-11_add-glints-surface.md` — the discover FRD (8 decisions, the deferred walk-host question)
- `src/fetch-threads.ts:124-136,228,295-315` — the `ContextLike` seam, the anonymous call shape, the GraphQL XHR-capture precedent
- `src/config-file.ts:16-19,197-201,221-233,386-407` — the Surface union and the closed-set seams
- `src/index.ts:258-264,271-317,354-362,506-508` — the partition, acquisition, parked gate, notify filter
- `src/linkedin-fetch.ts:143-171` — the pacing-gate precedent; `src/recency.ts:13-22` — the silent-drop timestamp gate
- `https://glints.com/robots.txt` — the disallow set that decides Option 1's keyword half
- `https://raw.githubusercontent.com/career-ops-hq/career-ops/main/providers/glints.mjs` — the working no-auth `searchJobsV3` implementation (the query, the headers, the pagination stops)
- `https://apify.com/forlex/glints-indonesia-scraper` and `https://apify.com/blackfalcondata/glints-scraper` — the commercial actors documenting the anonymous cap, the windowed feed, and the three-layer anonymous surface
- `https://developers.cloudflare.com/bots/additional-configurations/ja3-ja4-fingerprint/` — the JA4 per-client request-quantile signals (Option 4's volume-escalation evidence)
- `https://www.sitemaps.org/protocol.html` — the lastmod incremental-fetch mechanism Glints's sitemap omits
