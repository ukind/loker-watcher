---
date: 2026-12-13T11:06:08+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints relevant posts reach email"
tags: [research, codebase, glints, judge, email]
status: ready
last_updated: 2026-12-13T11:06:08+0700
last_updated_by: Yogiswara Utama
---

# Research: Glints relevant posts reach email

## Research Question
How do Glints relevant-only verdicts reach email while stats, the judge log, and Threads/LinkedIn gating stay unchanged?

## Summary
- One filter at src/index.ts:563 feeds every downstream consumer today. The filter needs relevant and locationOk. The dedupe loop at src/index.ts:566-571 then feeds stats, the log line, Gate 2, and the return value.
- The split keeps the relevant+located collection for stats and the log line. A new emailMatches collection uses relevant only for Glints. Threads and LinkedIn keep relevant and locationOk.
- The branch keys on post.platform at src/types.ts:20. Platform is required and minted by each fetcher. Stamps stay routing-only.
- Gate 2 and notify must use emailMatches. Notify still needs records, not deduped posts. Counts need distinct posts.
- Two checkpoint decisions settle the return contract. run.matches counts distinct email-eligible posts. Orphan-only runs keep warning only, save state, and return a positive count.

## Detailed Findings

### Selection split and distinct counting
- Current chain: relevantRecords at src/index.ts:563, matches dedupe at src/index.ts:566-571, stats at src/index.ts:578, judge log at src/index.ts:580-582, Gate 2 at src/index.ts:584, notify records at src/index.ts:632, return count at src/index.ts:668.
- judged holds one record per post and pair task. Record assembly sits at src/judge.ts:422-427. A record count therefore overcounts distinct posts.
- The email count must recompute distinct posts by post.id, as the loop at src/index.ts:566-571 does for matches. First record wins per post.
- Notify must still pass records to groupMatchesBySurface at src/index.ts:632. Per-record surfaces drive routing at src/email.ts:118-123. The group dedupes by post id at src/email.ts:124-128.
- One Glints post under two pairs can count once and still land in two digests. The pin at tests/index-notify.test.ts:672 shows matches 1 with two subjects.
- Checkpoint decision: WatcherRun.matches takes the distinct email-eligible count at src/index.ts:668. A Glints relevant-only digest run returns matches 1. Stats and the log line still read 0.

### Platform branch key
- Post.platform is a required union at src/types.ts:20. Post.surfaces is optional at src/types.ts:33. JudgeVerdict carries only relevant and locationOk at src/types.ts:37-41.
- Each platform has one minting site. Threads mints at src/extract.ts:105. LinkedIn mints at src/linkedin-parser.ts:267. Glints mints at src/glints-parser.ts:601.
- LinkedIn payload admission requires platform linkedin at src/linkedin-payload.ts:100. Missing surfaces stay valid at src/linkedin-payload.ts:91-93. Those legacy rows get the warning at src/index.ts:640-646.
- Unstamped posts get a global-pair task with empty sharing surfaces at src/judge-tasks.ts:84-100. JudgedPost carries that empty list at src/judge.ts:115-120.
- Keying eligibility on stamps would re-gate unstamped Glints posts. Platform survives every path at the filter point. Stamps remain correct for grouping at src/email.ts:119-125.
- Judge orchestration needs no change. The JudgedPost shape at src/judge.ts:108-121 stays unchanged. Only record selection in runWatcher changes.

### Glints intake: mint and stamp survival
- Config holds one glints surface at watcher.config.json:190-191. runWatcher partitions it by type glints and the platform flag at src/index.ts:292-294.
- buildSearchJobsVariables maps all to an empty SearchTerm at src/glints-parser.ts:148. CountryCode is ID at src/glints-parser.ts:149 and src/glints-parser.ts:117. includeExternalJobs is true at src/glints-parser.ts:150.
- Those query fields affect admission only. Neither field writes Post.platform or Post.surfaces.
- mintGlintsPost hard-codes platform glints at src/glints-parser.ts:601. The mint takes timestamp from candidate.createdAt at src/glints-parser.ts:606. The mint leaves surfaces unset by design.
- firstSurfaceById is first-wins in config order at src/fetch-glints.ts:390-399. The stamp spread at src/fetch-glints.ts:424-428 preserves the minted platform.
- Dedupe keeps the first post per id and unions stamps at src/pipeline-helpers.ts:30-55. Recency returns the same objects at src/recency.ts:20-23. Task resolution embeds the same post reference at src/judge-tasks.ts:105.
- An external job on the Indonesia board still emails as Glints. Routing uses the stamp. Rendering uses the minted platform.

### Judge tasks and the multi-record case
- resolveJudgeTasks keys surfaces by type and value at src/judge-tasks.ts:41-42. effectivePair substitutes surface keywords per key at src/judge-tasks.ts:46-59. pairKey is exact JSON at src/judge-tasks.ts:37-39.
- The glints|all stamp matches the entry at watcher.config.json:192-200. Stamps group by pairKey at src/judge-tasks.ts:89-104. Called from src/index.ts:409-410, each task yields one JudgedPost with sharing surfaces.
- Same post under pair A relevant+located and pair B relevant-only: both records pass the split filter. matches collapses by post.id. The email collection collapses by post.id in parallel.
- The router receives records, so pair B surfaces still route. Filtering deduped Post values would lose pair B routing.
- Unjudged pairs land in pendingPairs at src/judge.ts:438-441. pendingPairCount sums pairs, not posts, at src/index.ts:574-579. A skipped pair retries next run even when the other pair judged.

### Email grouping, rendering, and the orphan edge
- MatchRecord is a post plus pair surfaces at src/email.ts:73-82. JudgedPost supplies exactly that shape at src/judge.ts:108-121.
- matches as Post values suits counting only. It discards per-record surfaces and multiplicity. The grouping call at src/index.ts:632 correctly passes records today.
- notifySurfaces keeps glints surfaces only when platforms.glints is true at src/index.ts:625-631. Groups dedupe by exact type and value at src/email.ts:107-114.
- Placement matches exact stamp type and value at src/email.ts:118-123. Keyword settings do not participate in placement.
- sendSurfaceDigest builds and sends at src/email.ts:223-245. The subject renders glints all through src/email.ts:58-71. The token falls through to [glints] at src/email.ts:159-161.
- Orphans warn and skip at src/index.ts:634-649. Unstamped posts get the old-PC-loop warning. Stamped unconfigured posts list their surface labels.
- All-orphan edge: Gate 2 is bypassed because the email count is positive. No digest sends and no heartbeat sends. Checkpoint decision: keep warning only, save state, and return the positive count.

### Heartbeat invariant
- HeartbeatStats defines relevantLocated at src/heartbeat.ts:31-43. Stats start at 0 at src/index.ts:385-391. Assignment comes only from the relevant+located list at src/index.ts:578.
- buildHeartbeatBody renders the count at src/heartbeat.ts:160.
- Subset proof per record: for Glints, relevant and locationOk implies relevant. For other platforms the predicates are identical. Distinct sets inherit the inclusion.
- emailMatches length 0 therefore implies relevantLocated 0. The Gate 2 heartbeat always prints a truthful 0.
- A Glints relevant-only run reads 0 in stats and log. It still skips Gate 2 because emailMatches is positive. That divergence is intentional.

### Persist and return tails
- finishAfterJudge runs notify, then persists, then returns counts at src/index.ts:708-721. No catch sits in the tail.
- The Gate 2 closure at src/index.ts:590-610 hardcodes matches 0 at src/index.ts:607. That value stays correct because both counts are 0 on that path.
- The match closure awaits each digest at src/index.ts:652. A send throw propagates and persist never runs. State stays untouched on send failure.
- persistJudged stamps every judged id and pair at src/index.ts:690-691. Persistence does not depend on either filter collection.
- Return contract per checkpoint: counts.matches at src/index.ts:668 is the distinct email-eligible count. The doc at src/index.ts:238-240 changes from relevant+located wording to email-eligible wording.
- Orphan-only runs return that positive count with no digest sent. The count means passed the email gate before routing. Pin at tests/index-notify.test.ts:355-356 shows matches 3 with one subject.

### Offline tests
- judgeFetch at tests/index-glints.test.ts:313-326 binds one verdict to every id. The bulk regex at tests/index-glints.test.ts:319-325 matches numeric and URN ids only.
- Glints ids are UUIDs, so bulk answers omit them. Glints verdicts arrive through the single-post fallback branch at tests/index-glints.test.ts:326.
- bulkContent at tests/judge-helpers.ts:58-61 hardcodes relevant true and locationOk true. Mixed per-platform verdicts need a map-keyed double.
- Existing located case at tests/index-glints.test.ts:447 asserts matches 3 at :459 and the glints digest at :463-466.
- Existing notify-loop case at tests/index-glints.test.ts:491 sends the glints email at :516.
- Gate 2 case at tests/index-glints.test.ts:700-719 uses relevant false and an empty glints walk. The heartbeat there is threads-driven.
- New cases slot after tests/index-glints.test.ts:731 in the same describe. The sole-Glints relevant-only case asserts one digest, matches 1 per checkpoint, saved state, and judge log 0 relevant+located.
- Threads or LinkedIn relevant-only cases assert Gate 2 heartbeat and no digest. Glints relevant false asserts heartbeat only.

## Code References
- src/index.ts:236-240 — WatcherRun contract and count doc
- src/index.ts:385-391 — HeartbeatStats initialization
- src/index.ts:562-582 — judged destructure, current filter, dedupe, stats, judge log
- src/index.ts:584-610 — Gate 2 heartbeat branch
- src/index.ts:623-668 — notify closure, grouping call, return counts
- src/index.ts:682-691 — persistJudged stamps judged ids and pairs
- src/index.ts:708-721 — finishAfterJudge shared tail
- src/types.ts:20 — Post.platform required union
- src/types.ts:37-41 — JudgeVerdict relevant and locationOk
- src/judge.ts:108-121 — JudgedPost record shape
- src/judge.ts:422-427 — JudgedPost assembly per task
- src/judge-tasks.ts:37-59 — pairKey and effectivePair
- src/judge-tasks.ts:68-104 — resolveJudgeTasks grouping
- src/email.ts:73-82 — MatchRecord contract
- src/email.ts:101-138 — groupMatchesBySurface placement and orphan split
- src/email.ts:159-161 — [glints] digest token
- src/email.ts:223-245 — sendSurfaceDigest
- src/heartbeat.ts:31-43 — HeartbeatStats relevantLocated field
- src/heartbeat.ts:160 — heartbeat relevant+located render line
- src/glints-parser.ts:117 — SEARCH_COUNTRY_CODE ID
- src/glints-parser.ts:141-150 — buildSearchJobsVariables
- src/glints-parser.ts:599-606 — mintGlintsPost
- src/fetch-glints.ts:390-399 — firstSurfaceById map
- src/fetch-glints.ts:424-428 — stamp at slot write
- watcher.config.json:190-200 — glints/all surface and design keywords
- tests/index-glints.test.ts:313-326 — judgeFetch double
- tests/index-glints.test.ts:447-474 — located three-platform digest case
- tests/index-glints.test.ts:700-731 — Gate 2 heartbeat case
- tests/judge-helpers.ts:58-61 — bulkContent located default

## Integration Points
### Inbound References
- src/index.ts:578 — stats assignment consumes the relevant+located distinct list
- src/index.ts:580-582 — judge log line consumes the relevant+located distinct list
- src/index.ts:584 — Gate 2 condition moves to the email-eligible distinct count
- src/index.ts:632 — notify consumes records for surface grouping
- src/index.ts:668 — return count takes the distinct email-eligible count per checkpoint
- src/heartbeat.ts:160 — heartbeat body renders stats.relevantLocated
- tests/index-glints.test.ts:459 — located-case matches assertion stays green under both contracts
- tests/index-notify.test.ts:355-356 — orphan-only positive count pin
- tests/index-notify.test.ts:672 — multi-surface matches 1 with two subjects pin

### Outbound Dependencies
- src/types.ts:20 — platform value the branch keys on
- src/types.ts:37-41 — verdict fields the filter reads
- src/judge.ts:108-121 — record shape carrying post, verdict, and surfaces
- src/judge-tasks.ts:68 — task resolution that produces the records
- src/email.ts:73-82 — MatchRecord shape the router consumes
- src/heartbeat.ts:31-43 — stats shape the heartbeat renders

### Infrastructure Wiring
- watcher.config.json:190-200 — glints/all surface plus seven design keywords
- src/index.ts:625-631 — notifySurfaces platform filter before grouping
- src/fetch-glints.ts:424-428 — glints|all stamp written at slot write
- src/index.ts:682-721 — one persist tail shared by Gate 2 and match paths

## Architecture Insights
- Eligibility and routing use different keys. Platform decides email eligibility. Stamp decides the surface group.
- Records carry routing data. Posts carry identity. Notify needs records. Counts need distinct post ids.
- The relevant+located set is a subset of the email set. Record-level inclusion gives distinct-count inclusion. Gate 2 zero therefore stays truthful.
- Send before persist holds on both tails. One finishAfterJudge tail serves heartbeat and digest closures.
- Judge log divergence is by design. The log line reports verdict counts, not email decisions.
- Stamp-at-slot-write keeps the parser pure. Minting sets platform, orchestration sets surfaces.

## Precedents & Lessons
3 similar past changes analyzed.

### Precedent: Glints added as third platform surface
Commit(s): 934455fa — Add Glints as a third platform surface (2026-12-09)
Blast radius: 39 files across src, tests, config, CI
- src/fetch-glints.ts and src/glints-parser.ts new. src/index.ts, src/email.ts, src/types.ts, watcher.config.json changed.

Follow-up fixes:
- 013fd792 — switch glints to true (2026-12-11) — config enablement lagged the merge
- c0fde024 — paginate authenticated all surface to scrollRounds target (2026-12-12) — fetch and parser
- ee47a12e — wire session and judge-seam target count in production (2026-12-12) — src/index.ts and config
- de9180aa — install full chromium for hardened glints factory (2026-12-12) — CI launch fix

Lessons from docs:
- .rpiv/artifacts/solutions/2026-12-05_18-54-42_add-glints-surface.md — binary platform consumers became three-way. Stamp-at-slot-write, never platform, routes email.

Takeaway: Shipped Glints needed three days of production-wiring follow-ups. Unit-green does not prove a live [glints] digest.

### Precedent: Per-surface keyword config with judged-pair state
Commit(s): 22231bb9 — judge per-surface keyword config with judged-pair state (2026-12-09)
Blast radius: 17 files
- src/judge-tasks.ts new. src/index.ts, src/email.ts, src/judge.ts, src/state.ts, tests changed.

Follow-up fixes:
- 86e1b4cc — pin glints pagination, card-only cohort, probe gate, and target counting (2026-12-12) — tests only

Lessons from docs:
- .rpiv/artifacts/designs/2026-12-09_09-10-01_per-surface-keyword-config.md — counts distinguish posts from pairs. Notify-before-persist and orphan skip stay intact.

Takeaway: Keep relevant+located counting separate from the email collection. Gate 2 must not pre-empt a Glints relevant-only digest.

### Precedent: LinkedIn second surface and one email per surface
Commit(s): 68c1e2d7 — linkedin second surface with configurable scroll rounds (2026-10-31). a9101639 — Send one email per surface (2026-11-09)
Blast radius: 27 files and 14 files
- src/index.ts, src/email.ts, src/types.ts, src/config-file.ts, watcher.config.json, fetchers, tests changed.

Follow-up fixes:
- 20c5f284 — pair digest permalinks by the card-root urn join (2026-11-15) — incorrect-link email fix
- b54f9636 — one Gmail transport per run (2026-11-10) — src/email.ts and src/index.ts

Lessons from docs:
- .rpiv/artifacts/plans/2026-11-09_15-36-47_email-per-surface.md — attribution rides Post.surfaces stamps. Zero-match still sends one combined heartbeat.

Takeaway: Platform additions touch the same hinge files. Digest correctness broke six days after the email split.

### Composite Lessons
- The shared relevant and locationOk filter is the choke point. Branch Glints into a separate emailMatches used by Gate 2 and notify. Leave counts and the log line unchanged (22231bb9 count-separation pattern).
- Exact-stamp routing is load-bearing. A broken stamp becomes an orphan warning, never email.
- Do not use the judge relevant+located line as live proof for Glints. Verify a [glints] digest item instead.
- Preserve send-before-persist and heartbeat-on-zero-matches. Both survived every prior platform and email change intact.

## Historical Context (from .rpiv/artifacts/)
- .rpiv/artifacts/discover/2026-12-13_10-04-28_glints-relevant-posts-reach-email.md — FRD for this feature, with decisions and acceptance criteria
- .rpiv/artifacts/solutions/2026-12-05_18-54-42_add-glints-surface.md — Glints third-platform solution record
- .rpiv/artifacts/designs/2026-12-09_09-10-01_per-surface-keyword-config.md — per-surface keyword and judged-pair design
- .rpiv/artifacts/plans/2026-11-09_15-36-47_email-per-surface.md — one-email-per-surface plan

## Developer Context
**Q (discover: Feature scope: matches reach email): What should this feature deliver for Glints judged posts that never reach email?**
A: Glints matches reach email (Recommended)

**Q (discover: Glints surface shape: one glints/all surface): Pre-resolved from codebase evidence — confirmed in Step 4**
A: Keep as inferred

**Q (discover: Email gate: ignore location for Glints only): Keep as inferred: the shared email gate needs relevant and locationOk, and Glints locationOk stays judge-decided (src/index.ts:563, src/glints-parser.ts:141-148)?**
A: Change email eligibility for Glints only. Judge output stays unchanged. Developer words: "email ignored location", then "Glints only (Recommended)"

**Q (discover: Judge unchanged): Keep the judge unchanged?**
A: Keep judge unchanged (Recommended)

**Q (discover: Zero matches: heartbeat unchanged): Keep the zero-match rule unchanged: no relevant Glints matches still sends a heartbeat, not a digest (src/index.ts:584-610)?**
A: Keep unchanged (Recommended)

**Q (discover: Stamp routing unchanged): Keep exact-stamp routing unchanged: Glints posts stay stamped glints|all, judge uses that pair, and email groups by glints|all (src/fetch-glints.ts:424-429, src/judge-tasks.ts:46-59, src/email.ts:118-123)?**
A: Keep unchanged (Recommended)

**Q (discover: Proof: offline tests plus live smoke): How do we prove the fix works?**
A: Tests plus one live run

**Q (discover: Judge log line unchanged): Change the run log line for judge counts?**
A: Keep log line unchanged (Recommended)

**Q (discover: Non-goals keep): Keep these non-goals: no judge change, no glints/all split, no Threads/LinkedIn location change?**
A: Keep non-goals (Recommended)

**Q (src/index.ts:668): When a Glints post is relevant but not located and the digest sends, should run.matches be 1 because email was sent, or stay 0 because it was not relevant+located? (run.matches is set at src/index.ts:668; its current meaning is documented at src/index.ts:238-240.)**
A: Set matches to 1. run.matches counts distinct email-eligible posts. The wording at src/index.ts:238-240 changes.

**Q (src/index.ts:584-649): The glints/all surface is removed from watcher.config.json. The post keeps its old stamp. One warning prints and no email sends at src/index.ts:634-649. State saves and matches=1 at src/index.ts:668. Keep that, or send the zero-match heartbeat from Gate 2 at src/index.ts:584 instead?**
A: Keep the warning only. No heartbeat. State saves. Return stays positive.

## Related Research
- None yet. The discover FRD is listed under Historical Context.

## Open Questions
- A positive Glints verdict stays unconfirmed. The developer stated "i dont know" for verdict knowledge. Run 49057546162 has aggregate counts only, one Threads digest, and no notify: or orphan line. A post-judge Glints email drop is plausible, not proven.
- The live frequency of Glints relevant=true with locationOk=false stays unknown. The unchanged judge log line reports verdict relevant+located counts only.
