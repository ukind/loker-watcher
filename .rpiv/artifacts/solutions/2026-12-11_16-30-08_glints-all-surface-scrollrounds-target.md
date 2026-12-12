---
date: 2026-12-11T16:30:08+0700
author: Yogiswara Utama
commit: 253f6d51
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints all-surface scrollRounds target"
confidence: low
complexity: high
status: needs_input
verdict: needs_input
tags: [solutions, glints, scrollrounds, all-surface, result-count]
last_updated: 2026-12-11T17:27:19+0700
last_updated_by: Yogiswara Utama
last_updated_note: "Fingerprint hardening cleared the 403; authenticated pagination reached 103 recent jobs at page 12."
---

# Solution Analysis: Glints all-surface scrollRounds target

**Date**: 2026-12-11T16:30:08+0700  
**Author**: Yogiswara Utama  
**Commit**: 253f6d51  
**Branch**: ukind/feature/add-support-for-glints  
**Repository**: feature-add-support-for-glints

## Research Question

Apply the global `scrollRounds` value as a result target for the Glints `all` surface only. Count posts sent to the judge. Keep Glints keyword surfaces, Threads, and LinkedIn unchanged. Preserve 5-15 second pacing and the 8-minute watch timeout.

## Summary

**Problem**: The current Glints `all` path cannot produce 100 qualifying posts. Supply is fixed at 30 rows on page 1. Enrichment keeps 16 candidates globally and opens one paced detail page per candidate.

**Recommended**: No-fit. Every candidate has a blocking concern. The fan-out card-first hybrid is the only candidate worth a live probe, but it is not approved for design or implementation.

**Effort**: Unknown until the probe passes. If the probe passes, the estimate is 4-6 days.

**Confidence**: Low. Live distinct-slice yield and card-only judge quality are unproven. Total runtime is also unmeasured because Threads runs before Glints in the same job.

## Problem Statement

**Requirements:**

- Apply `scrollRounds` only to the Glints `all` surface.
- Count distinct recent posts with a pending effective keyword pair.
- Preserve current behavior for Glints keyword surfaces, Threads, and LinkedIn.
- Reserve `all` capacity before global enrichment selection.
- Give a job `all` credit when it belongs to both `all` and a keyword surface.
- Report the `all` target, qualifying count, and shortfall.
- Preserve 5-15 second pacing and the 8-minute watch timeout.

**Constraints:**

- Current search supply is 30 rows on page 1 (`src/glints-parser.ts:119-142`).
- Current enrichment has a global cap of 16 (`src/glints-enrich.ts:64`).
- Current detail enrichment is sequential and paced (`src/glints-enrich.ts:160-231`).
- Threads acquisition runs before Glints in the same job (`src/watcher-acquisition.ts:95-143`).
- The watch job has a 480-second cap for Threads, Glints, judge, email, and commit (`.github/workflows/watch.yml:141-155`).
- No new runtime dependency is permitted without a stated need.
- State writes must remain atomic.
- Tests must remain offline and deterministic.

**Success criteria:**

- A live anonymous probe produces enough distinct `all` jobs for the target.
- The composed run stays inside the 8-minute envelope.
- Only recent posts with pending pairs count.
- Keyword request and count behavior stays unchanged.
- Threads and LinkedIn regressions stay green.
- Reports show exact target, actual, and shortfall values.

## Current State

**Existing implementation:**

- `watcher.config.json:189-202` configures two Glints keyword surfaces and `all`. It sets `scrollRounds` to 100.
- `src/config-file.ts:452-462` accepts integer values greater than or equal to 1.
- `src/index.ts:312-320` passes `scrollRounds` into acquisition.
- `src/watcher-acquisition.ts:95-143` runs Threads before the LinkedIn payload read and Glints.
- `src/watcher-acquisition.ts:137-143` calls Glints without `scrollRounds`.
- `src/glints-parser.ts:119-142` fixes `pageSize` at 30 and `page` at 1.
- `src/glints-walk.ts:284-334` performs one primary POST per surface.
- `src/glints-enrich.ts:139-150` deduplicates first-wins, sorts newest-first, and applies one global cap.
- `src/glints-enrich.ts:160-231` opens one paced detail page per selected candidate.
- `src/fetch-glints.ts:337-358` keeps only the first surface for each job ID.
- `src/index.ts:394-408` resolves tasks, removes judged pairs, and builds distinct candidate posts.

**Relevant patterns:**

- Injected dependencies and clocks: `src/fetch-glints.ts:149-167`.
- Shared reserve-before-sleep pacing gate: `src/fetch-glints.ts:186-203`.
- First-wins ID dedupe and newest-first selection: `src/glints-enrich.ts:139-150`.
- Pair-aware seen filtering: `src/judge-tasks.ts:123-138`.
- Card-only text fallback: `src/glints-parser.ts:507-531`.
- Heartbeat leg rendering: `src/heartbeat.ts:139-163`.

**Integration points:**

- `src/watcher-acquisition.ts:137-143` must forward the `all` target.
- `src/fetch-glints.ts:149-176` must carry target and result metadata.
- `src/glints-enrich.ts:139-150` must support reserved `all` capacity.
- `src/fetch-glints.ts:337-358` must preserve all surface memberships for overlapping jobs.
- `src/index.ts:394-408` must finalize the qualifying count.
- `src/heartbeat.ts:139-163` must render target, actual, and shortfall.
- `src/index.ts:597-604` and `src/email.ts:223-253` need a decision for match-run reporting.

## Solution Options

### Option 1: Reserved detail target

**How it works:**

Keep the current 30-row page-1 supply. Reserve enrichment capacity for `all` before global selection. Keep detail-page text. Stop at a deadline. Count after `pendingTasks`. Report target, actual, and shortfall.

**Pros:**

- Keeps the current judge-input text contract.
- Reuses the existing pacing gate and clock seam.
- Requires no config or state migration.
- Has moderate offline verification cost.

**Cons:**

- Supply cannot exceed 30 rows for one `all` request.
- The target is 100.
- Detail navigation remains paced at 5-15 seconds per job.
- Reservation can spend slots on posts later removed by recency or seen state.

**Complexity:** Medium (~2-3 days)

- Files to create: 0-1 (~0-80 lines)
- Files to modify: 6-8 (~250-400 lines)
- Risk level: High

### Option 2: Card-first page target

**How it works:**

Keep the current 30-row page-1 supply. Mint `all` posts with `buildGlintsText(candidate, null)`. Skip detail navigation for `all`. Use the same reservation, count, and report contract.

**Pros:**

- Removes detail navigation from the `all` path.
- Reuses an implemented and tested text builder.
- Keeps the judge API unchanged.
- Has low external novelty.

**Cons:**

- Supply remains capped at 30 rows.
- Card-only text removes skills, requirements, employment type, experience, and education.
- An all-only branch needs surface provenance before the merge.
- Current tests pin detail navigation and enriched text.

**Complexity:** Medium (~2-3 days)

- Files to create: 0-1 (~0-100 lines)
- Files to modify: 7-10 (~300-500 lines)
- Risk level: High

### Option 3: Fan-out card-first hybrid

**How it works:**

Issue multiple anonymous page-1 search slices for `all`. Deduplicate by job ID. Mint card-first text. Reserve `all` capacity. Cap work by a deadline. Count after `pendingTasks`. Report target, actual, and shortfall.

**Pros:**

- Is the only candidate that can plausibly reach 100 under fixed pacing.
- Removes per-job detail navigation from the `all` path.
- Reuses card-first text, ID dedupe, pacing, and pending-task patterns.
- Has low external novelty.
- Has a clear live-probe verification path.

**Cons:**

- Anonymous slice yield is not proven for the current transport.
- Integration risk is high.
- Migration cost is high.
- Offline tests cannot prove live distinct yield or runner runtime.
- Card-only text changes the judge-input contract.

**Complexity:** High (~4-6 days)

- Files to create: 2-3 (~250-450 lines)
- Files to modify: 12-16 (~700-1100 lines)
- Risk level: High

### Option 4: Sitemap-backed target

**How it works:**

Use Glints sitemap supply. Hydrate selected jobs through bounded detail enrichment. Reserve `all` capacity. Count after `pendingTasks`. Report target, actual, and shortfall.

**Pros:**

- Sitemap supply is large and public.
- Job URLs contain stable UUIDs.
- The sitemap path does not depend on anonymous search pagination.

**Cons:**

- Sitemap URLs do not contain title, company, city, salary, or posting time.
- Detail hydration is required for judge-quality facts.
- 100 paced detail navigations exceed the 8-minute job cap.
- Glints terms prohibit scraping and data mining without written consent.
- The repository has no sitemap transport or XML parser precedent.

**Complexity:** High (~5-8 days)

- Files to create: 3-5 (~400-700 lines)
- Files to modify: 14-20 (~900-1500 lines)
- Risk level: High

## Comparison

| Criterion | Option 1 | Option 2 | Option 3 | Option 4 |
|---|---|---|---|---|
| Approach shape | Current supply + reserved detail + downstream count | Current supply + card-first + downstream count | Page-1 fan-out + card-first + downstream count | Sitemap supply + detail hydration + downstream count |
| Precedent fit | Medium | Medium | Medium | Low |
| Integration risk | High | High | High | High |
| Migration cost | Medium | Medium | High | High |
| Verification cost | Medium | High | High | High |
| Novelty | Medium | Low | Low | Medium |
| Fit result | Fail | Fail | Needs input | Fail |

## Candidate Evidence Grid

| Candidate | Dimension | Evidence |
|---|---|---|
| Reserved detail target | approach-shape | Fixed 30-row supply at `src/glints-parser.ts:119-142`. Detail loop at `src/glints-enrich.ts:160-231`. Count seam at `src/index.ts:394-408`. |
| Reserved detail target | precedent-fit | Injected deps and clocks exist at `src/fetch-glints.ts:149-167`. Result-target semantics are new. |
| Reserved detail target | integration-risk | First-surface stamping loses later `all` membership at `src/fetch-glints.ts:337-358`. Fetch-time detail precedes pending-task filtering. |
| Reserved detail target | migration-cost | No config or state migration. Changes span acquisition, fetch deps, enrichment, report types, and count accounting. |
| Reserved detail target | verification-cost | Existing cap, stamping, text, and pacing tests provide a base. New reservation, overlap, deadline, and count tests are required. |
| Reserved detail target | novelty | Medium. Deadline caps and reserved capacity are mature. The exact Glints pending-task policy is new. |
| Card-first page target | approach-shape | Card-only text exists at `src/glints-parser.ts:507-531`. Supply remains 30 rows at `src/glints-parser.ts:119-142`. |
| Card-first page target | precedent-fit | Null-facts text is tested at `tests/glints-parser.test.ts:335-343`. The all-only bypass has no direct precedent. |
| Card-first page target | integration-risk | `mintGlintsPost` omits surfaces at `src/glints-parser.ts:574-583`. The orchestration must still stamp posts. Keyword enrichment must remain unchanged. |
| Card-first page target | migration-cost | No config migration. Fetch orchestration, selection, count reporting, and probe expectations change. |
| Card-first page target | verification-cost | High. Tests must prove zero detail navigation for `all`, unchanged keyword detail behavior, and judge-quality acceptance. |
| Card-first page target | novelty | Low. Summary-first job triage is a mature external pattern. |
| Fan-out card-first hybrid | approach-shape | One POST per surface exists at `src/glints-walk.ts:284-334`. Multi-request slices need new request planning and result slots. |
| Fan-out card-first hybrid | precedent-fit | Pacing, pooling, dedupe, card text, and pending-pair filtering exist. Multi-request surface fan-out has no local precedent. |
| Fan-out card-first hybrid | integration-risk | Singleton stamps are pinned at `tests/fetch-glints.test.ts:319-372`. Slice failures must preserve blocked and partial-fault semantics. Serial Threads acquisition shares the 8-minute envelope before Glints (`src/watcher-acquisition.ts:95-143`). |
| Fan-out card-first hybrid | migration-cost | High. Changes span acquisition, walk, parser contracts, fetch orchestration, enrichment, reporting, and final counting. |
| Fan-out card-first hybrid | verification-cost | High. Live distinct-slice yield and card-only judge quality are unproven. Offline tests cannot close either gap. |
| Fan-out card-first hybrid | novelty | Low. Third-party Glints actors already document filter and sort fan-out. |
| Sitemap-backed target | approach-shape | Sitemap URLs lack structured candidate fields. `GlintsCandidate` requires title, company, and time at `src/glints-parser.ts:158-170`. |
| Sitemap-backed target | precedent-fit | Low. No sitemap transport, XML parser, or sitemap capture kind exists. |
| Sitemap-backed target | integration-risk | 100 detail navigations exceed the runtime budget. Sitemap terms prohibit scraping without consent. |
| Sitemap-backed target | migration-cost | High. New transport, parser, fixtures, capture kind, replay path, and report contracts are required. |
| Sitemap-backed target | verification-cost | High. New parser, traversal, policy, capture, replay, runtime, and pipeline tests are required. |
| Sitemap-backed target | novelty | Medium. Sitemap discovery is standard. The target accounting composition is new. |

## Recommendation

**No-fit:** every candidate has a blocking concern on at least one kept dimension.

**Per-candidate blockers:**

- Option 1: approach-shape - fixed 30-row page-1 supply cannot reach 100 (`src/glints-parser.ts:119-142`).
- Option 2: approach-shape - the same 30-row supply cannot reach 100. Card-only judge quality is unproven (`src/glints-parser.ts:507-531`).
- Option 3: verification-cost - live distinct-slice yield is unproven. Card-only judge quality is unproven. Serial Threads acquisition consumes the same 8-minute envelope before Glints (`src/watcher-acquisition.ts:95-143`; `.github/workflows/watch.yml:141-155`).
- Option 4: integration-risk - sitemap rows need detail hydration. 100 paced detail navigations exceed the runtime budget. Glints terms prohibit scraping without consent.

**Recommended next step:**

- Run a bounded live probe for Option 3. Measure distinct recent `all` IDs, card-only judge quality, Threads acquisition time, Glints time, and total runtime.
- If the probe passes, re-run `/skill:explore` with the measured constraints or append a follow-up to this artifact.
- If the probe fails, re-scope the target, runtime, or accepted shortfall policy.

**Frontmatter overrides:** `confidence: low`, `verdict: needs_input`, `status: needs_input`.

## Scope Boundaries

**Proposed scope if the probe passes:**

- An all-only result target.
- A bounded anonymous fan-out request plan.
- Card-first judge text for `all`.
- Reserved `all` capacity.
- Distinct pending-pair counting.
- Target, actual, and shortfall reporting.
- Offline and live verification.

**Not building:**

- No target for Glints keyword surfaces.
- No Threads or LinkedIn behavior change.
- No pacing change.
- No workflow timeout change.
- No sitemap transport.
- No managed scraper service.
- No new committed state file.

## Testing Strategy

**Unit tests:**

- Target forwarding reaches only the `all` dependency seam.
- Keyword surfaces keep one request and current count behavior.
- Card-first text matches the null-facts contract.
- Reservation survives globally newer keyword candidates.
- Duplicate IDs retain `all` credit.
- Deadline stops new work without violating pacing.

**Integration tests:**

- Mix old, seen, legacy-seen, custom-pair, and fresh `all` rows.
- Count only distinct recent posts with pending effective pairs.
- Prove one detail navigation per distinct ID when detail enrichment remains.
- Prove exact target, actual, and shortfall output.
- Prove blocked and faulted reports use unknown, not zero.
- Run Threads and LinkedIn regressions with a nondefault Glints target.

**Manual verification:**

- [ ] Run the live anonymous fan-out probe from a clean runner.
- [ ] Record outgoing variables and distinct UUIDs for every slice.
- [ ] Measure total elapsed time and challenge behavior.
- [ ] Review a sample of card-only judge inputs.
- [ ] Run the full watch job inside the 8-minute cap.
- [ ] Confirm target, actual, and shortfall in the heartbeat.

## Open Questions

**Resolved during research:**

- Where is the qualifying count seam? It is after `pendingTasks` at `src/index.ts:394-408`.
- Does the production Glints call receive `scrollRounds`? No. The call at `src/watcher-acquisition.ts:137-143` omits it.
- Can current supply reach 100? No. One request returns at most 30 rows.
- Can 100 detail navigations fit? No. Pacing alone needs at least 515 seconds.
- Is card-first text implemented? Yes. `buildGlintsText(candidate, null)` uses card facts only.
- Is anonymous page 2 proven? No. Public evidence is conflicting and includes denied or repeated results.

**Requires user input:**

- Shortfall policy - decide whether a below-target run is acceptable, and what action follows.
- Report placement - decide whether target, actual, and shortfall appear only in logs and heartbeat, or also in match digests.
- Card-text acceptance - decide whether card-only text is acceptable for `all`.
- Fan-out dimensions - decide which filters, sort orders, or locations form the slice plan.
- Probe threshold - decide the minimum distinct yield and maximum elapsed time required to pass.

**Blockers:**

- Live anonymous fan-out evidence is missing. Run the probe before implementation.
- Card-only judge quality is unmeasured. Review a live sample before implementation.
- Total runtime is unmeasured. Threads runs before Glints inside the same 480-second job (`src/watcher-acquisition.ts:95-143`).

## References

- `.rpiv/artifacts/research/2026-12-11_15-47-19_glints-all-surface-scrollrounds-target.md` - feature context and prior findings.
- `src/glints-parser.ts:119-142` - fixed 30-row page-1 supply.
- `src/glints-enrich.ts:64,139-150,160-231` - cap, selection, and paced detail loop.
- `src/index.ts:394-408` - qualifying count seam.
- `src/watcher-acquisition.ts:95-143` - serial Threads acquisition before Glints.
- `src/watcher-acquisition.ts:137-143` - production Glints dependency call.
- `src/glints-parser.ts:507-531` - card-first text contract.
- `.github/workflows/watch.yml:141-155` - runtime envelope.
- [Career-ops Glints provider](https://github.com/santifer/career-ops/blob/main/providers/glints.mjs) - reverse-engineered query and pagination shape.
- [Career-ops Glints tests](https://github.com/santifer/career-ops/blob/main/tests/providers/glints.test.mjs) - mocked pagination tests.
- [job-scrapper Glints source](https://github.com/orangeMangoDimz/job-scrapper/blob/main/scraper/api/glints.py) - reported anonymous page-size cap and page behavior.
- [Freehire Glints notes](https://github.com/strelov1/freehire/blob/main/internal/ingest/sources/providers/glints.md) - conflicting live anonymous evidence and sitemap notes.
- [Fanndev Glints scraper](https://apify.com/fanndev/glints-jobs-scraper/input-schema) - filter and sort fan-out controls.
- [Quivery Glints scraper](https://apify.com/quivery_phase/glints-jobs-scraper/input-schema) - keyword, location, and sort fan-out controls.
- [Glints live scraper sample](https://raw.githubusercontent.com/morvanvivien/glints-scraper/main/sample-output.json) - distinct UUID sample from a published run.
- [Glints robots.txt](https://glints.com/robots.txt) - crawl policy for sitemap and API paths.
- [Glints sitemap index](https://glints.com/sitemap_index.xml) - public sitemap discovery.
- [Glints terms](https://glints.com/id/about/terms) - scraping and data-mining restrictions.
- [Schema.org JobPosting](https://schema.org/JobPosting) - structured job enrichment standard.
- [Adzuna Search API](https://developer.adzuna.com/docs/search) - summary-first job search precedent.


## Follow-up Analysis 2026-12-11T16:57:53+07:00

**Probe:** Local anonymous fan-out probe through the shared Chromium factory and same-origin `page.evaluate` transport.

**Evidence:** `.rpiv/tmp/glints-fanout-probe-2026-12-11T09-56-38-207Z/summary.json`

| Slice | Variables | Status | Candidates | Distinct |
|---|---|---|---:|---:|
| baseline-30 | `pageSize=30`, `includeExternalJobs=true` | 200 | 30 | 30 |
| baseline-50 | `pageSize=50`, `includeExternalJobs=true` | 200 | 50 | 50 |
| internal-50 | `pageSize=50`, `includeExternalJobs=false` | 200 | 50 | 50 |
| country-location-50 | `pageSize=50`, `LocationIds=[COUNTRY_ID]` | 200 | 50 | 50 |

**Results:**

- The union contains 50 distinct job IDs.
- The three 50-row slices return the same 50 IDs.
- The 30-row slice is a subset of the 50-row result.
- All slices return `hasMore: true`.
- The 72-hour recency window keeps 12 distinct jobs.
- The target is 100. The shortfall is 88.
- The origin returns HTTP 200 in 1,196 ms.
- The four slice requests take 193, 157, 130, and 165 ms.
- The pacing waits take 9,892, 7,750, 9,958, and 6,204 ms.
- Total elapsed time is 36,140 ms.
- No HTTP 403 or challenge occurs.

**Card-text sample:**

- Four of five samples have no structured city.
- All five samples show `Salary: Not Disclosed`.
- The text contains title, company, optional city, and salary only.
- The probe fetches no detail pages. Judge quality remains unmeasured.

**Conclusion:**

- The live transport works.
- `pageSize=50` works for this anonymous request.
- The tested slice dimensions add no distinct jobs.
- This probe does not clear the 100-result gate.
- The prior verdict stays `needs_input`.
- Actions-runner timing remains unverified.
- Threads still runs before Glints inside the same 480-second job.


## Follow-up Analysis 2026-12-11T17:11:35+07:00

**Probe:** Local authenticated probe through the saved manual-login profile.

**Evidence:** `.rpiv/tmp/glints-auth-probe-2026-12-11T10-11-08-020Z/summary.json`

**Results:**

- The persistent profile loads 5 cookies.
- A `session` cookie is present.
- The origin navigation returns HTTP 403.
- Origin elapsed time is 3,016 ms.
- Total elapsed time is 3,852 ms.
- No search slice runs.
- Distinct job count is 0.
- Recent job count is 0.
- The target is 100. The measured shortfall is 100.
- The probe verdict is `blocked`.

**Conclusion:**

- The saved login profile loads.
- Glints challenges the authenticated headless origin request.
- This probe cannot test `pageSize=100` or page 2.
- The prior verdict stays `needs_input`.
- Do not retry aggressively.
- Clear the challenge in a headed browser, or keep the anonymous result as the current evidence.


## Follow-up Analysis 2026-12-11T17:14:09+07:00

**Probe:** One authenticated rerun after the manual headed challenge session.

**Evidence:** `.rpiv/tmp/glints-auth-probe-2026-12-11T10-13-43-352Z/summary.json`

**Results:**

- The persistent profile still loads 5 cookies.
- A `session` cookie is present.
- The origin navigation returns HTTP 403 again.
- Origin elapsed time is 314 ms.
- Total elapsed time is 490 ms.
- No search slice runs.
- Distinct job count is 0.
- Recent job count is 0.
- The probe verdict is `blocked`.

**Conclusion:**

- The headed challenge session does not unblock the headless origin request.
- The authenticated path cannot test `pageSize=100` or page 2.
- Stop authenticated retries.
- The anonymous probe remains the current supply evidence.
- The prior verdict stays `needs_input`.


## Follow-up Analysis 2026-12-11T17:27:19+07:00

**Probe:** Headless hardening ladder, then authenticated pagination depth.

**Evidence:**

- `.rpiv/tmp/glints-hardening-probe-2026-12-11T10-20-58-772Z/summary.json`
- `.rpiv/tmp/glints-auth-probe-2026-12-11T10-22-33-359Z/summary.json`
- `.rpiv/tmp/glints-depth-probe-2026-12-11T10-23-36-035Z/summary.json`
- `.rpiv/tmp/glints-recent-depth-2026-12-11T10-25-07-325Z/summary.json`

**The 403 was a fingerprint gap, not headless mode.**

The earlier authenticated probe launched a raw persistent context with no user-agent override, no webdriver patch, no viewport, and no locale. Production already hardens at `src/fetch-threads.ts:232`; the probe bypassed it.

**Hardening ladder result:**

| Level | Status | Title |
|---|---|---|
| headless shell + hardening | 200 | the real Glints board title |
| new headless + hardening | not needed | stopped after the first pass |

Hardening applied: `BROWSER_USER_AGENT`, `WEBDRIVER_PATCH`, viewport 1366x768, locale en-US, timezone Asia/Jakarta, `--disable-blink-features=AutomationControlled`, `channel: "chromium"`.

**Authenticated result after hardening:**

- Origin returns HTTP 200.
- `pageSize=30` returns 30 rows.
- `pageSize=50` returns 50 rows.
- `pageSize=100` returns 50 rows. The authenticated cap is 50.
- Page 2 returns 30 rows with 10 new IDs and 20 overlaps. Page 2 works when authenticated.

**Pagination depth:**

- Pages 1 to 6 each return 50 new IDs. Cumulative 300.
- Pages 1 to 12 each return 50 new IDs. Cumulative 600.
- `hasMore` stays `true` at page 12.
- The target is reached at page 12 with 103 recent distinct jobs.
- Shortfall is 0.
- Total elapsed time is 112,805 ms.

**Recent density is erratic.** Page 2 and page 11 each add 0 recent jobs. Page 12 adds 14. The page count to 100 recent varies by run.

**Conclusion:**

- Hardening clears the headless challenge.
- Authenticated pagination reaches 100 recent distinct jobs.
- The local supply gate is cleared.
- The verdict stays `needs_input` for one reason only: no Actions-runner evidence yet.
- Runtime is the open risk. Glints alone takes 112.8 s of the roughly 320-360 s budget, and Threads runs before it.
- The authenticated feed is a different corpus from the anonymous board. The anonymous probe returned sales and driver roles; the authenticated feed returns developer and architect roles.
