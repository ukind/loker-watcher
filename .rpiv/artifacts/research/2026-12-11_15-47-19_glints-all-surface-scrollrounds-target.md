---
date: 2026-12-11T15:47:19+0700
author: Yogiswara Utama
commit: 253f6d51
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints all-surface scrollRounds target"
tags: [research, codebase, glints, scrollrounds, all-surface, result-count]
status: ready
last_updated: 2026-12-11T15:47:19+0700
last_updated_by: Yogiswara Utama
---

# Research: Glints all-surface scrollRounds target

## Research Question

Original question: apply the global `scrollRounds` value as a result target for every Glints surface, including `all` and keyword surfaces.

Updated scope: apply the target only to the Glints `all` surface. Glints keyword surfaces keep their current count behavior. Threads and LinkedIn keep their current `scrollRounds` behavior. The 5-15 second pacing and 8-minute watch timeout remain fixed.

The research must establish the current acquisition, enrichment, counting, reporting, and runtime seams. It must also identify the evidence required for anonymous pagination and the unresolved shortfall policy.

## Summary

The current code cannot meet an `all` target of 100. `scrollRounds` reaches acquisition but stops before the Glints call (`src/watcher-acquisition.ts:137-143`). Glints requests one 30-row page per surface (`src/glints-parser.ts:119-140`). Enrichment then selects at most 16 unique jobs across all Glints surfaces (`src/glints-enrich.ts:64`, `src/glints-enrich.ts:139-149`).

The `all`-only scope removes keyword targets, but it does not remove these blockers. One origin navigation, three surface POSTs, and 100 detail navigations create 103 paced gaps. At the 5-second floor, those gaps alone take 515 seconds. The complete watch job has 480 seconds, with about 320-360 seconds left after setup and abort tail (`.github/workflows/watch.yml:141-155`).

The correct qualifying-count seam is after recency and pending-pair filtering at `src/index.ts:394-408`. That seam retains task-specific surface membership. Current Glints enrichment loses later-surface membership before this point and stamps only the first matching surface (`src/fetch-glints.ts:337-358`).

Current reporting is aggregate acquisition data. `GlintsLegLine.detail` reports walked surfaces, enriched posts, and pre-cap unique candidates (`src/fetch-glints.ts:360-363`). The heartbeat renders that detail (`src/heartbeat.ts:139-163`). Match digests do not receive the Glints leg (`src/index.ts:597-604`).

Anonymous pagination remains unproven. Recorded local evidence says page 2 was ignored or identical. No retained capture tests a larger `pageSize`. External sources conflict. Fresh anonymous evidence from the existing same-origin transport is required.

## Detailed Findings

### 1. Scope and config boundary

- `watcher.config.json:189-202` defines three Glints surfaces: `react jakarta`, `developer indonesia`, and `all`. It sets `scrollRounds` to 100.
- `readScrollRounds` defaults to 8 and accepts only integers greater than or equal to 1 (`src/config-file.ts:445-461`).
- `runWatcher` passes `config.scrollRounds` into acquisition (`src/index.ts:312-316`).
- Acquisition uses the value for authenticated Threads (`src/watcher-acquisition.ts:95-100`). The logged-out Threads branch does not receive it (`src/watcher-acquisition.ts:102-104`).
- The PC LinkedIn tick passes the same value into its browser walk (`scripts/fetch-linkedin.ts:435-438`). The walk uses it as a Load-more click ceiling (`src/linkedin-walk.ts:338`).
- The Glints call receives only context, environment, transport, and clock (`src/watcher-acquisition.ts:137-143`). `FetchGlintsDeps` has no target field (`src/fetch-glints.ts:149-167`).

The global key therefore has platform-specific semantics. Threads and LinkedIn use an iteration bound. The requested Glints behavior adds a result-count target for `all` only.

### 2. Transport and pagination

- `SEARCH_JOBS_QUERY` requests `jobsInPage`, `expInfo`, and `hasMore` (`src/glints-parser.ts:76-100`).
- `buildSearchJobsVariables` fixes `pageSize` at 30 and `page` at 1 (`src/glints-parser.ts:119-140`).
- `walkGlintsSurface` performs one paced primary evaluate call (`src/glints-walk.ts:284-333`). It has no pagination loop.
- The fallback arm runs only after HTTP 403. It navigates an explore URL and captures the first app-owned search response (`src/glints-walk.ts:391-482`). It does not control `page` or `pageSize`.
- `SearchJobsResult` retains only candidates or a shape-fault excerpt (`src/glints-parser.ts:177-180`). `parseSearchJobs` reads only `jobsInPage` (`src/glints-parser.ts:197-221`).
- `hasMore` is queried but not retained. Downstream code cannot distinguish `hasMore: true` from `hasMore: false`.
- Capture records preserve response bodies but not outgoing request variables (`src/glints-capture.ts`). A response capture alone cannot prove which page produced it.

The source comment says anonymous access is page-1-only (`src/glints-parser.ts:120-125`). Recorded local evidence supports identical page-2 results for one browser probe. It does not test `pageSize` values above 30. Larger pages and additional pages are separate questions.

External evidence accessed 2026-12-11:

- [career-ops Glints provider](https://github.com/career-ops-hq/career-ops/blob/a23d3aa710b685d1143d9574baabc4e76a193717/providers/glints.mjs) sends `page`, permits a client-side `pageSize` bound up to 100, and stops on `hasMore === false`. Its tests are mocked. The client bound is not proof that Glints accepts 100.
- [career-ops Glints tests](https://github.com/career-ops-hq/career-ops/blob/a23d3aa710b685d1143d9574baabc4e76a193717/tests/providers/glints.test.mjs) exercise parser and later-page failure handling. They do not contain a successful live page 2 with distinct IDs.
- [freehire Glints notes](https://github.com/strelov1/freehire/blob/main/internal/ingest/sources/providers/glints.md#L3) report the same four anonymous postings across filters and pages. This conflicts with the local 87-candidate probe and is transport-specific.
- [Glints robots.txt](https://glints.com/robots.txt) does not disallow `/api/v2-alc/graphql`. It disallows the explore query form. Policy says nothing about pagination capability.

No fresh successful anonymous POST capture was produced during this research. The available external fetch issued a GraphQL GET and returned 404. That result says nothing about POST pagination.

### 3. Enrichment, identity, and `all` membership

- `GlintsCandidate` has no surface field (`src/glints-parser.ts:158-170`). `mintGlintsPost` also omits surfaces (`src/glints-parser.ts:573-587`).
- `fetchGlintsPosts` stores surface results by configured index (`src/fetch-glints.ts:299-313`). This preserves membership until the merge.
- The merge records only the first surface for each ID in `firstSurfaceById` (`src/fetch-glints.ts:337-346`). All duplicate candidate occurrences still enter the merged list.
- `selectEnrichmentCandidates` deduplicates first-wins by ID, sorts globally newest-first, and slices one global cap (`src/glints-enrich.ts:139-150`).
- The enricher walks selected candidates sequentially (`src/glints-enrich.ts:175-183`). Detail enrichment faults or missing JSON-LD do not prevent a selected candidate from minting a post (`src/glints-enrich.ts:188-222`).
- The orchestrator stamps each minted post with one surface (`src/fetch-glints.ts:354-358`). Later matching surfaces are lost.
- `candidateCount` is the number of unique IDs in the merged list before the cap (`src/glints-enrich.ts:175-176`). It is global and pre-recency. It is not a qualifying count.

A job can match both `all` and a keyword surface. The system must preserve `all` membership for that job. It does not need keyword target credit. An earlier keyword surface can win the first-surface stamp. This hides `all`.

### 4. Judge-input counting and seen semantics

The hosted funnel order is:

1. Deduplicate collected posts and union stamps (`src/index.ts:327`, `src/pipeline-helpers.ts:30-55`).
2. Apply recency (`src/index.ts:333`, `src/recency.ts:13-23`).
3. Load and prune state (`src/index.ts:384-385`).
4. Resolve posts into surface and keyword-pair tasks (`src/index.ts:393-399`, `src/judge-tasks.ts:68-113`).
5. Drop tasks already judged (`src/judge-tasks.ts:123-138`).
6. Build distinct candidate posts (`src/index.ts:400-408`).
7. Dispatch judge work (`src/index.ts:486-500`).

The exact per-surface counting seam is immediately after `pendingTasks` exists and before `candidatePosts` is built. At that point, recency and pair-aware seen filtering have run. Each pending task still carries its sharing surfaces.

`pendingJudgeTasks` implements these rules:

- A task with a `judgedPairs` record is pending only for an absent pair key.
- A legacy seen ID suppresses only the global pair. Custom pairs remain pending.
- A post with no seen record keeps every task.

These rules are explicit at `src/judge-tasks.ts:123-138`. Therefore, `unseen` means `recent with a pending effective pair`, not `absent from seenPostIds`.

For an overlapping job, the count must use distinct post IDs across each surface's membership in `pendingTasks`. `candidatePosts` still contains the job once. Different effective pairs cause multiple judge tasks for the same post ID.

`stats.judged` is assigned before availability tests (`src/index.ts:408`). It counts selected distinct posts, not successful judge responses. Availability failure can skip dispatch entirely (`src/index.ts:449-465`).

### 5. Reporting seams

- `GlintsLegLine` has only `status` and optional free-text `detail` (`src/glints-leg.ts:70-73`).
- `fetchGlintsPosts` builds aggregate detail before recency and seen filtering (`src/fetch-glints.ts:360-363`).
- `glintsLegLine` appends detail verbatim (`src/heartbeat.ts:139-143`). `buildHeartbeatBody` emits one Glints line (`src/heartbeat.ts:147-164`).
- The heartbeat runs on Gate 1 and Gate 2. A match run does not also send a heartbeat (`src/index.ts:409-424`, `src/index.ts:529-547`).
- The match path calls `sendSurfaceDigest` with `linkedinLeg` and `degradedLine`, but not `glintsLeg` (`src/index.ts:597-604`). `sendSurfaceDigest` accepts a LinkedIn leg type (`src/email.ts:223-232`).

The current leg detail cannot truthfully carry final `all` qualifying counts because it is constructed before the judge-input count exists. A truthful report needs data from the pending-task seam. The current match path has no Glints report carrier.

Blocked and faulted cases need `unknown`, not zero. A partial surface fault publishes survivors and reports only successful walked surfaces (`src/fetch-glints.ts:328-363`). A standing block discards collected candidates and returns a reason-only leg (`src/fetch-glints.ts:304-331`).

### 6. Runtime feasibility

- The watch job has a 480-second cap (`.github/workflows/watch.yml:155`).
- The workflow reserves 60-100 seconds for setup and 60 seconds for abort tail. It leaves about 320-360 seconds for fetch, judge, parks, and later work (`.github/workflows/watch.yml:141-155`).
- Acquisition awaits Threads, LinkedIn payload read, and Glints in sequence (`src/watcher-acquisition.ts:89-154`). Glints does not run in parallel with Threads.
- The shared Glints gate reserves slots synchronously (`src/fetch-glints.ts:186-203`). Surface pool width 2 does not increase the paced request rate (`src/fetch-glints.ts:136`, `src/fetch-glints.ts:304`).
- Detail enrichment is sequential and awaits the same gate once per selected candidate (`src/glints-enrich.ts:182-184`).

For three surfaces and 100 `all` details, the normal path has 104 paced actions: one origin, three POSTs, and 100 details. The gate inserts 103 gaps.

- Current 16-detail cap: 20 actions, 19 gaps, 95s minimum, 190s mean, and less than 285s upper bound.
- 100 `all` details: 104 actions, 103 gaps, 515s minimum, 1030s mean, and less than 1545s upper bound.
- 100 details on each of 3 surfaces: 304 actions, 303 gaps, 1515s minimum, 3030s mean, and less than 4545s upper bound.

The 100-detail case exceeds the entire 480-second job cap before Threads, network service, judge, email, or commit. The `all`-only scope does not fix this arithmetic.

The probe returns `elapsedMs` (`scripts/probe-glints.ts:150`), but the CLI discards it. The probe uses a 15-minute workflow cap, not the watch job's 8-minute cap. Current offline tests inject a fixed clock and no-op sleep. They cannot establish live feasibility.

### 7. Offline proof boundaries

Existing tests prove separate mechanics. They do not compose the full feature.

- `tests/fetch-glints.test.ts:319-324` pins first-surface stamping for identical candidate sets on both surfaces.
- `tests/fetch-glints.test.ts:357-372` pins first-config-order stamping for a cross-surface candidate.
- `tests/fetch-glints.test.ts:402-411` pins that capped-out candidates mint nothing.
- `tests/glints-enrich.test.ts:184-250` pins global dedupe, newest-first sort, cap slicing, and stable equal-timestamp order.
- `tests/index-glints.test.ts:370-385` pins one Glints surface, judge count, email subject, and seen IDs.
- `tests/index-glints.test.ts:388-432` pins three-platform notification with an injected Glints post. It bypasses production acquisition and enrichment.

The current `recordingGlintsFetch` records only the surfaces argument (`tests/index-glints.test.ts:163-170`). It cannot assert target forwarding. The under-return test title says `never judged`, but its assertions inspect only `result.posts` (`tests/fetch-glints.test.ts:402-411`).

The smallest missing proof set is:

1. Observe the same nondefault target for `all` at the actual Glints dependency seam.
2. Prove keyword surfaces keep their current request and count behavior.
3. Mix old, seen, pending-pair, and fresh `all` rows. Assert that only recent pending rows count.
4. Return one UUID from `all` and a keyword. Assert `all` credit, one detail navigation, one same-pair judge task, one copy per matching digest, and one state ID.
5. Crowd out `all` with globally newer keyword rows. Assert the `all` reservation survives.
6. Assert exact `all` target, qualifying count, and shortfall output.
7. Run Threads and LinkedIn regression assertions with a nondefault Glints target.

Synthesized fixtures can prove client mechanics. They cannot prove Glints pagination, `pageSize` limits, `hasMore` semantics, Cloudflare behavior, or the 8-minute envelope.

## Code References

- `watcher.config.json:189-202` — Three Glints surfaces and global `scrollRounds: 100`.
- `src/config-file.ts:445-461` — Default and check rules for `scrollRounds`.
- `src/watcher-acquisition.ts:95-100` — Threads receives `scrollRounds`.
- `src/watcher-acquisition.ts:137-143` — Glints call omits `scrollRounds`.
- `src/fetch-glints.ts:149-167` — Glints dependency contract has no target.
- `src/glints-parser.ts:76-140` — Query, variables, fixed page size, and fixed page number.
- `src/glints-parser.ts:177-221` — Parser result discards `hasMore`.
- `src/glints-walk.ts:284-333` — One primary POST per surface.
- `src/fetch-glints.ts:337-358` — First-surface map, enrichment call, and singleton stamp.
- `src/glints-enrich.ts:64` — Global enrichment cap of 16.
- `src/glints-enrich.ts:139-150` — First-wins dedupe, global sort, and cap.
- `src/glints-enrich.ts:175-183` — Candidate count and sequential detail loop.
- `src/index.ts:327-334` — Cross-platform dedupe and recency.
- `src/index.ts:394-408` — Pending tasks and distinct candidate construction.
- `src/judge-tasks.ts:68-113` — Effective-pair task grouping and surface membership.
- `src/judge-tasks.ts:123-138` — Pair-aware seen filtering.
- `src/fetch-glints.ts:360-363` — Aggregate acquisition detail.
- `src/heartbeat.ts:139-163` — Glints leg rendering in heartbeat.
- `src/index.ts:597-604` — Match digest call omits Glints leg.
- `.github/workflows/watch.yml:141-155` — Runtime envelope and 8-minute cap.
- `tests/fetch-glints.test.ts:319-324` — First-surface stamp pin.
- `tests/fetch-glints.test.ts:357-372` — Cross-surface first-wins pin.
- `tests/fetch-glints.test.ts:402-411` — Cap under-return pin.
- `tests/glints-enrich.test.ts:184-250` — Selection contract pins.
- `tests/index-glints.test.ts:370-385` — Single-surface Glints wiring pin.

## Integration Points

### Inbound References

- `src/index.ts:312-316` — Passes global `scrollRounds` into acquisition.
- `src/watcher-acquisition.ts:137-143` — Calls Glints without the target.
- `scripts/probe-glints.ts:135-146` — Calls the same production fetch without the target.

### Outbound Dependencies

- `src/fetch-glints.ts:347-358` — Sends merged candidates to enrichment and stamps selected posts.
- `src/index.ts:327-408` — Applies dedupe, recency, state, and pending-pair selection.
- `src/index.ts:486-500` — Sends distinct posts and pending tasks to the judge.
- `src/index.ts:597-604` — Sends per-surface digests without Glints leg data.

### Infrastructure Wiring

- `watcher.config.json:202` — Supplies the global target value.
- `.github/workflows/watch.yml:155` — Enforces the 8-minute job cap.
- `src/glints-leg.ts:70-73` — Defines the current Glints report carrier.
- `src/heartbeat.ts:147-164` — Renders the carrier on no-match runs.

## Architecture Insights

- One config key now has platform-specific meanings. Threads and LinkedIn use iteration bounds. The requested Glints `all` behavior uses a result target.
- Enrichment count, surface credit, distinct post, judge task, and successful verdict are different units. The design must name the unit at every boundary.
- Enrichment before recency and seen filtering can spend capacity on posts that never reach judge input.
- Multi-surface membership must survive until task resolution. Current Glints singleton stamping prevents later recovery.
- The shared pacing gate bounds request rate, not total work. Each additional detail adds one paced action.
- A truthful `all` report needs judge-stage data. Current acquisition detail is too early and too aggregate.
- Existing tests pin the old contract. First-surface stamping and global-cap under-return cannot silently remain as proof of the new behavior.

## Precedents & Lessons

6 similar past changes analyzed.

### Precedent: Glints third platform surface
**Commit(s)**: `934455fa5059` — "Add Glints as a third platform surface" (2026-12-09). `013fd792a1b3` — "switch glints to true" (2026-12-11).
**Blast radius**: 39 files across 6 layers

- Config and contracts, acquisition, parser/enrichment/state, pipeline/notify, workflows/scripts, tests/fixtures.

**Follow-up fixes**:
- `97c828e8a35c` — "Remediate validated tech debt across pipeline and tooling" (2026-12-09) — extracted acquisition and added the Glints wiring suite.
- `22231bb9032d` — "judge: per-surface keyword config with judged-pair state" (2026-12-09) — changed judge and state semantics after the Glints landing.

**Lessons from docs**:
- `.rpiv/artifacts/designs/2026-12-05_20-13-17_add-glints-surface.md` — Shipped contract uses a shared cap and deliberate under-return.
- `.rpiv/artifacts/validation/2026-12-09_10-24-41_add-glints-surface.md` — Local probe success did not close the Actions-runner gate.

**Takeaway**: The 100 target changes pagination, global cap, stamping, filter order, and reporting assumptions together.

### Precedent: Per-surface judge tasks and judged-pair state
**Commit(s)**: `22231bb9032d` — "judge: per-surface keyword config with judged-pair state" (2026-12-09)
**Blast radius**: 17 files across 5 layers

- Config, judge, state, pipeline/notify, tests/docs.

**Follow-up fixes**:
- `2e11dff87844` — "state: write every state file through one atomic helper" (2026-12-11) — state-writer hardening, not task semantics.

**Lessons from docs**:
- `.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md` — Physical posts, surface placements, and judge tasks are different quantities.

**Takeaway**: "Judge once" currently means once per distinct effective keyword pair, not once per physical job.

### Precedent: Email-per-surface delivery
**Commit(s)**: `a91016392df3` — "Send one email per surface" (2026-11-09)
**Blast radius**: 14 files across 4 layers

- Config/contracts, fetch/pipeline, notify, tests.

**Follow-up fixes**:
- `197d6b90220b` — "Name the stale PC loop in the no-stamp orphan warning" (2026-11-09).
- `b54f96360ec9` — "N023: one Gmail transport per run via a run-scoped SMTP resolver" (2026-11-10).

**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — Repetition in every matching surface email is deliberate.

**Takeaway**: "Email once" currently means once per matching surface group, not once per run.

### Precedent: LinkedIn second surface and configurable scroll rounds
**Commit(s)**: `68c1e2d7a30d` — "feat: linkedin second surface with configurable scroll rounds" (2026-10-31)
**Blast radius**: 27 files across 7 layers

- Config/contracts, fetch/acquisition, session/browser, judge/notify, workflow/config, scripts, tests.

**Follow-up fixes**:
- `defb8af1afb9` — "fix: treat an empty linkedin search window as zero results" (2026-11-01).
- `4983bc150d77` — "linkedin: stop the scroll after 3 consecutive seen posts" (2026-11-13).
- `0fae28a08d29` — "linkedin: dry exit bypasses the click floor once the button is gone" (2026-11-17).
- `fecc3fc91b46` — "Increase scrollRounds from 50 to 100" (2026-11-28).

**Lessons from docs**:
- `.rpiv/artifacts/research/2026-11-16_09-38-22_linkedin-surface-cap-and-probe-skip.md` — A per-surface bound is not a result guarantee.
- `.rpiv/artifacts/discover/2026-11-17_07-34-52_linkedin-dry-exit-no-button-bypass.md` — One stuck surface burned about 250 seconds.

**Takeaway**: Stop conditions, seen density, and additive runtime decide the result count.

### Precedent: Acquisition extraction and logger seam
**Commit(s)**: `97c828e8a35c` — "Remediate validated tech debt across pipeline and tooling" (2026-12-09). `8006554b47d1` — "logger: add a logger seam to the watcher entry point" (2026-12-11).
**Blast radius**: 46 files across 8 layers, then 6 files across 4 layers

- CI/tooling, docs, config, capture, judge, acquisition/pipeline, state, tests, logger.

**Follow-up fixes**:
- `8006554b47d1` — Added the injectable logger after acquisition extraction.

**Lessons from docs**:
- `.rpiv/artifacts/handoffs/2026-12-10_10-59-03_phases-11-20-techdebt-paused.md` — A wrong anchor silently removed the judge stage and caused 35 failures.

**Takeaway**: Do not hide a behavior change inside an extraction or log-only diff. Glints modules still bypass the injected logger.

### Precedent: Eight-minute runtime budget
**Commit(s)**: `93a3f38b68bd` — "feat: cut watch runtime with judge/fetch pools, state v2, and an 8-minute budget" (2026-10-27)
**Blast radius**: 12 files across 5 layers

- Workflow, config, fetch, pipeline/judge/state, tests.

**Follow-up fixes**:
- `7cc725001640` — "fix: drop JUDGE_CONCURRENCY to the probe reading of 4 — 8-wide bursts trip the endpoint's limiter" (2026-10-27).

**Lessons from docs**:
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md` — Dev-machine numbers caused same-day cancelled runs.

**Takeaway**: Offline count correctness cannot establish feasibility. The 100 target needs runner-measured evidence.

### Composite Lessons

- Stage and count-unit mismatch is the primary risk. Enrichment precedes recency and seen filtering. The judge distinguishes posts from pair tasks. `all` credit needs membership that current Glints stamping discards.
- "Once" is already qualified. Judge once means once per distinct effective pair. Email once means once per surface group.
- Supply and runtime bounds recur across platforms. Page size, pagination, caps, pacing, seen density, and stop conditions jointly determine results.
- Thin or empty is not a fault. Shortfall policy must not be inferred from existing fault and degrade behavior.
- Current tests pin the old contract. First-surface stamping, global-cap under-return, and single-surface integration must change deliberately.
- Live evidence is weaker than offline validation. Pagination sources conflict. The recorded probe was local. Actions-runner evidence remains missing.

## Historical Context (from `.rpiv/artifacts/`)

- `.rpiv/artifacts/research/2026-12-05_17-29-40_add-glints-surface.md` — Original Glints transport research.
- `.rpiv/artifacts/designs/2026-12-05_20-13-17_add-glints-surface.md` — Original Glints design and budget arithmetic.
- `.rpiv/artifacts/solutions/2026-12-05_18-54-42_add-glints-surface.md` — Acquisition strategy analysis.
- `.rpiv/artifacts/validation/2026-12-09_10-24-41_add-glints-surface.md` — Glints test results and pending live checks.
- `.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md` — Judge-task and count-unit research.
- `.rpiv/artifacts/validation/2026-12-09_10-39-34_per-surface-keyword-config.md` — Per-surface judge test results.
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — Email-per-surface requirements.
- `.rpiv/artifacts/research/2026-11-16_09-38-22_linkedin-surface-cap-and-probe-skip.md` — LinkedIn cap and runtime research.
- `.rpiv/artifacts/research/2026-11-13_08-55-55_linkedin-seen-stop-scroll.md` — LinkedIn seen-stop research.
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md` — Runtime budget research.
- `.rpiv/artifacts/handoffs/2026-12-10_10-59-03_phases-11-20-techdebt-paused.md` — Tech-debt handoff with anchoring incident.

## Developer Context

**Q (discover: Operator intent): For Glints `all` and keyword modes, what problem must `scrollRounds` solve?**
A: Operator.

**Q (discover: Current gap): What is insufficient today?**
A: Too few jobs.

**Q (discover: Change Glints count behavior): Change the count behavior?**
A: Change Glints count behavior for `all` only.

**Q (discover: Preserve other behavior): What must remain unchanged?**
A: Threads, LinkedIn, and Glints keyword surfaces.

**Q (discover: Minimum scope): Which Glints surface uses the target?**
A: `all` only.

**Q (discover: Counted result): What reaches the target?**
A: Posts sent to judge.

**Q (discover: Shortfall policy): What happens below target?**
A: Deferred. No policy chosen.

**Q (discover: Pagination feasibility): Must acquisition exceed 30 rows?**
A: Deferred to research. Larger pages and pagination remain unproven.

**Q (discover: Runtime limits): Preserve both limits?**
A: Preserve 5-15 second pacing and the 8-minute timeout.

**Q (discover: Overlap counting): What credit does an overlapping job receive?**
A: A job that matches `all` receives `all` credit.

**Q (discover: Count reporting): What count is reported?**
A: `all` target, qualifying count, and shortfall.

**Q (discover: Test scope): What proof is required?**
A: Full behavior matrix for `all`, unchanged keyword behavior, and all filters.

**Q (discover: Target seam): Where does the target apply?**
A: Acquisition sets the target. Pipeline counting proves the qualifying result.

**Q (discover: Enrichment allocation): How is room made for `all`?**
A: Reserve capacity for `all` before global selection.

**Q (discover: Configuration scope): Which value is used?**
A: The existing global `scrollRounds` value.

**Q (`src/watcher-acquisition.ts:137-143`): Which Glints surface uses the target after the scope change?**
A: Only `all`. Keyword surfaces keep current behavior.

**Q (`.github/workflows/watch.yml:141-155`): Can the target replace the locked runtime limits?**
A: Unresolved. The developer has not chosen a new constraint. Both limits remain fixed in discover.

## Related Research

- `.rpiv/artifacts/research/2026-12-05_17-29-40_add-glints-surface.md`
- `.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md`
- `.rpiv/artifacts/research/2026-11-16_09-38-22_linkedin-surface-cap-and-probe-skip.md`
- `.rpiv/artifacts/research/2026-11-13_08-55-55_linkedin-seen-stop-scroll.md`
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md`

## Open Questions

- For `all` with fewer than `scrollRounds` qualifying posts, what must happen?
- Does anonymous Glints support larger pages or reliable pagination for `all`?
- How can the `all` enrichment reservation fit within the current pacing and timeout?
- Does "email each job once" mean once globally or once per matching surface digest?
- Does "judge each job once" mean once per post or once per effective keyword pair?
- Must the `all` report appear on match runs, or only in logs and the no-match heartbeat?
- What fresh Actions-runner evidence is required before implementation starts?
