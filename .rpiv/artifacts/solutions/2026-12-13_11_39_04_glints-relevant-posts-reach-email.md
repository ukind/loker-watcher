---
date: 2026-12-13T11:39:04+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints relevant posts reach email"
confidence: medium
complexity: low
status: ready
verdict: pass
tags: [solutions, glints, judge, email, index]
last_updated: 2026-12-13T11:39:04+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Glints relevant posts reach email

**Date**: 2026-12-13T11:39:04+0700
**Author**: Yogiswara Utama
**Commit**: 16be6a48
**Branch**: ukind/feature/add-support-for-glints
**Repository**: feature-add-support-for-glints

## Research Question
How do Glints relevant-only verdicts reach email while stats, the judge log, and Threads/LinkedIn gating stay unchanged?

Input artifacts read in full in this session: `.rpiv/artifacts/research/2026-12-13_11-06-08_glints-relevant-posts-reach-email.md` and `.rpiv/artifacts/discover/2026-12-13_10-04-28_glints-relevant-posts-reach-email.md` (FRD, FR1-FR8 and acceptance criteria).

## Summary
**Problem**: One filter feeds stats, the judge log, Gate 2, notify, and the return count today. Glints posts with `relevant=true` and `locationOk=false` never reach email.
**Recommended**: Parallel collections in `runWatcher` - a second platform-keyed collection in `src/index.ts` drives Gate 2, notify, and the return count. Stats and the log keep the relevant+located collection. This is the FRD Recommended Approach shape.
**Effort**: Low (0.5 day for implementation and offline tests; deterministic capture-replay proof required before any live claim)
**Confidence**: Medium. Candidate fit evidence is complete. Live relevant-only occurrence stays unproven.

## Problem Statement

**Requirements (FRD FR1-FR8):**
- FR1/FR2: A Glints record with `relevant=true` counts as an email match. `locationOk=false` does not block it. Gate 2 derives from email match records.
- FR3: Threads and LinkedIn keep the `relevant && locationOk` gate.
- FR4: Zero email matches send the heartbeat and no digest.
- FR5/FR6: Judge output stays unchanged. The judge log stays relevant+located based, format unchanged.
- FR7/FR8: Exact-stamp routing keeps the `[glints]` token. Send-before-persist stays in force.
- `run.matches` counts distinct email-eligible posts. An orphan-only run keeps a positive count, one warning, no heartbeat, and saved state.

**Constraints:**
- No judge, prompt, or verdict-output change. No new runtime dependency.
- Stats and the judge log line stay relevant+located based.
- Stamp routing stays unchanged. Send-before-persist stays unchanged.

**Success criteria:**
- A sole Glints relevant-only run sends one digest, returns `matches: 1`, and saves state.
- The judge log still reads `0 relevant+located` on that run.
- Deterministic capture-replay proof passes on a known Glints capture post (see Testing Strategy).
- The bounded live run logs the Glints leg lines. That run alone does not prove the bypass.
- All offline gates pass: typecheck, lint, test, knip, check-circular, check-deps.

## Current State

**Existing implementation:**
- The sole verdict filter in `src/` is `relevantRecords = judged.filter(j => j.verdict.relevant && j.verdict.locationOk)` at `src/index.ts:563`. Current code was read and verified in this session.
- One distinct-post loop at `src/index.ts:566-573` derives `matches` from that list.
- The same `matches` list feeds stats at `src/index.ts:578`, the judge log at `src/index.ts:580-582`, Gate 2 at `src/index.ts:584`, the return count at `src/index.ts:668`, and notify records at `src/index.ts:632`.
- `Post.platform` is a required union at `src/types.ts:20`. Glints posts mint `platform: "glints"` at `src/glints-parser.ts:601`.
- `JudgeVerdict` has only `relevant` and `locationOk` at `src/types.ts:37-41`. Prompts demand both fields at `src/judge-prompts.ts:49` and `src/judge-prompts.ts:79`.
- Records reach notify because `JudgedPost` at `src/judge.ts:108-121` matches the `MatchRecord` shape at `src/email.ts:73-82`. Per-record surfaces drive routing at `src/email.ts:118-123`.
- `groupMatchesBySurface` dedupes by post id at `src/email.ts:124-128`. One post under two pairs can land in two digests and count once. The pin is at `tests/index-notify.test.ts:672`.
- `persistJudged` stamps every judged id at `src/index.ts:682-691`. `finishAfterJudge` persists only after notify at `src/index.ts:708-721`.
- FRD evidence limit: the supplied Glints leg line (`0 enriched, 800 card-only`) proves neither a positive nor a zero verdict. Run `49057546162` shows aggregate counts only, one Threads digest, and no `notify:` or orphan line. It is not Glints proof.

**Relevant patterns:**
- Platform-keyed filters in `runWatcher`: `src/index.ts:288-300`, `src/index.ts:625-631` - Used in 4 sites. All 4 key on `surface.type` today. Zero `post.platform` reads exist in `src/index.ts` today.
- Parallel distinct collections in `runWatcher`: `candidatePosts`/`candidateSeen` at `src/index.ts:414-422`, `pendingAllIds` at `src/index.ts:437-441` - Used in 2 places.
- Exported pure helper with one production caller: `groupMatchesBySurface` at `src/email.ts:101` (1 call at `src/index.ts:632`), `isHeartbeatEnabled` at `src/config.ts:45` (1 call at `src/index.ts:84`).
- Judge-minted derived record field: `surfaces` at `src/judge.ts:115-120`, minted at `src/judge.ts:427` - Used in 1 place.
- Exact stamp routing: `src/email.ts:118-124` - Used in 1 place. A broken stamp becomes an orphan warning.

**Integration points:**
- `src/index.ts:563` - The split point. Add the email-eligible collection here.
- `src/index.ts:584` - Gate 2 condition moves to the email-eligible distinct count.
- `src/index.ts:632` - Notify receives email-eligible records, not deduped posts.
- `src/index.ts:668` - Return count takes the distinct email-eligible count.
- `src/index.ts:238-240` - The `WatcherRun.matches` doc changes to email-eligible wording.
- `tests/index-glints.test.ts:313-326` - The verdict double. See the test seam note in Testing Strategy.

## Solution Options

### Option 1: Parallel collections in `runWatcher`
**How it works:**
Keep `relevantRecords` and `matches` for stats and the log. Add `emailRecords` beside `src/index.ts:563`: `judged.filter(j => j.verdict.relevant && (j.verdict.locationOk || j.post.platform === "glints"))`. Compute a distinct-post count from `emailRecords` with the same first-wins loop shape as `src/index.ts:566-573`. Gate 2 at `src/index.ts:584`, grouping at `src/index.ts:632`, and the return at `src/index.ts:668` move to the email collection. Stats at `src/index.ts:578` and the log at `src/index.ts:580-582` stay on the located collection.

**Pros:**
- Judge files stay untouched. Verdict shape stays at `src/types.ts:37-41`.
- One production file changes. The predicate sits beside its only consumer at `src/index.ts:563`.
- Platform is minted once per platform. `post.platform` survives unstamped and legacy paths. Stamps stay routing-only.
- Rollback is a one-file revert. Eligibility is never persisted.
- It matches the FRD Recommended Approach: split the count at `src/index.ts:563`, Gate 2 and notify use `emailMatches` only.

**Cons:**
- Operators see a count divergence. A Glints relevant-only run logs `0 relevant+located` and returns `matches: 1`.
- The orphan-only trigger widens to all Glints relevant-only orphans. Warning-only behavior is a checkpoint decision, not a defect.
- The predicate is local to `runWatcher`. A second consumer would need an extraction later.

**Complexity:** Low (0.5 day)
- Files to create: 0
- Files to modify: 1 production file (about 10-15 lines in `src/index.ts`), 1-2 test files
- Risk level: Medium (narrow code seam, wide semantic seam)

### Option 2: Email-layer eligibility
**How it works:**
Export one pure helper from `src/email.ts` that applies `relevant && (locationOk || platform === "glints")`. Import the helper in `src/index.ts`. The helper feeds both the Gate 2 distinct count at `src/index.ts:584` and the grouping input at `src/index.ts:632`. A count-only helper is not sufficient. Gate 2 without the grouping swap loses Glints posts silently.

**Pros:**
- The exported-helper shape is the repo norm. `groupMatchesBySurface` at `src/email.ts:101` has exactly 1 production caller.
- The predicate gets direct unit tests in `tests/email.test.ts`.
- Judge and routing code stay untouched.

**Cons:**
- The funnel gate lives in `src/index.ts`. The predicate would live in `src/email.ts`, which owns routing and rendering.
- Partial application fails silently in both directions. Gate 2 swapped but grouping not loses posts with no email and no heartbeat. Grouping swapped but Gate 2 not takes the heartbeat branch first.
- A new export needs a production caller for knip. A type-only `JudgeVerdict` import is required in `src/email.ts`.
- The second collection in `src/index.ts` is still required. The helper removes no moving part today.

**Complexity:** Low (0.5 day)
- Files to create: 0
- Files to modify: 2 production files (`src/email.ts`, `src/index.ts`), 2 test files
- Risk level: Medium

### Option 3: Judge-minted `emailEligible` flag
**How it works:**
Add a required `emailEligible` boolean to `JudgedPost` at `src/judge.ts:108-121`. Mint the flag at the single assembly site at `src/judge.ts:423-428` as `verdict.relevant && (verdict.locationOk || task.post.platform === "glints")`. Downstream, filter the eligible list by the flag and keep the incumbent filter for stats and the log at `src/index.ts:578` and `src/index.ts:581`.

**Pros:**
- FRD-compliant on the judge constraint. The FRD forbids judge, prompt, and verdict-output changes (Non-Goals, FR5). A wrapper-field mint changes none of those. Verdict parsers still return exactly `{relevant, locationOk}` at `src/judge-parse.ts:47-48`.
- The mint pattern has precedent. `surfaces` is judge-minted at `src/judge.ts:427` on the same record.
- One assembly site covers bulk, fallback, supplied-task, and blank paths.
- No new export. Knip and circular checks stay neutral.

**Cons:**
- Ownership is reversed. The judge mints a funnel decision that only `runWatcher` consumes. No second consumer needs the flag.
- The flag becomes permanent `JudgedPost` contract surface for one filter site. The dual predicate stays permanent either way.
- Verification needs a judge unit matrix in `tests/judge.test.ts` in addition to pipeline cases.
- The FRD Recommended Approach puts record selection in `runWatcher`. This option is permitted, but it is not the recorded approach.

**Complexity:** Low-medium (0.5-1 day)
- Files to create: 0
- Files to modify: 2 production files (`src/judge.ts`, `src/index.ts`, about 15-25 lines), 2 test files
- Risk level: Medium

### Option 4: Stamp-keyed eligibility
**How it works:**
Branch on a `glints|all` stamp in the record surfaces instead of `post.platform`. The stamp test mirrors the routing fallback at `src/email.ts:118`. Stats and the log keep the located collection. Gate 2, grouping, and the return move to the stamp-keyed collection.

**Pros:**
- The stamp idiom exists at `src/email.ts:118-124`.
- Record surfaces arrive from `resolveJudgeTasks` at `src/judge-tasks.ts:83-109`. No new plumbing is required.
- One production file changes.

**Cons:**
- Blocking: the fetcher stamps only the first surface per post. `firstSurfaceById` is first-wins at `src/fetch-glints.ts:390-399`, and the stamp write is at `src/fetch-glints.ts:424-428`. A post found by `all` and by a keyword surface can carry no `glints|all` stamp, even though the `allIds` sidecar collected it. Relevant-only posts then stay out of email. FR1 fails for that subset.
- Blocking: eligibility would depend on a routing stamp. Platform decides eligibility. Stamp decides the surface group.
- `record.surfaces` holds config-resolved stamps only (`src/judge-tasks.ts:98-102`). Removing `glints|all` from config disables the bypass with no orphan warning on that path.
- A future Glints surface value outside `all` would silently lose the bypass.

**Complexity:** Low (0.5 day)
- Files to create: 0
- Files to modify: 1 production file, 1-2 test files
- Risk level: High

## Comparison

| Criteria | Option 1 Parallel collections | Option 2 Email-layer | Option 3 Judge flag | Option 4 Stamp-keyed |
|----------|----------|----------|----------|----------|
| Complexity | Low | Low | Low-Med | Low |
| Codebase fit | High | Medium | Medium | Low |
| Risk | Medium | Medium | Medium | High |

Candidate x dimension grid (evidence from 4 parallel codebase-analyzer agents). Coverage was verified by heading-line extraction from the full saved Step 4 output: each candidate has exactly the six dimension headings in order (24 sections, 0 missing). Novelty is an explicit `null` cell for all 4 candidates because the topic is wholly internal. Substantive findings from the sections truncated in the first Step 4 return are included in the grid: candidate 1 disjoint id spaces and orphan heartbeat suppression, candidate 2 silent loss in both partial-split directions, candidate 3 Gate 2 re-pointing and stats mislabeling, candidate 4 singleton-stamp hiding and config-resolved stamps.

| Dimension | Option 1 | Option 2 | Option 3 | Option 4 |
|----------|----------|----------|----------|----------|
| approach-shape | Post-judge predicate split in `src/index.ts` only | Pure helper in `src/email.ts`, consumed in `src/index.ts` | Derived flag minted in `src/judge.ts`, filtered in `src/index.ts` | Dual lists keyed on record stamp |
| precedent-fit | Strong: parallel collections at `src/index.ts:414-422`; 1 filter site at `:563` | Strong shape: 1-caller helpers at `src/email.ts:101`, `src/config.ts:45` | Strong mint pattern: `surfaces` at `src/judge.ts:427` | Stamp idiom strong at `src/email.ts:118`; eligibility use has 0 precedent |
| integration-risk | Medium: dual-count divergence; orphan trigger widens | Medium: partial split loses posts silently | Medium: Gate 2 must re-point to the flag; verdict shape untouched | High: first-wins stamp hides `glints|all` (`src/fetch-glints.ts:390-399`) |
| migration-cost | Low: 1 file, no state or config change | Low: 2 files, no data migration | Low: 2 files, flag never persisted | Low: 1 file, no config change |
| verification-cost | Medium: about 5 new pipeline cases | Medium-low: unit table plus pipeline cases | Low-medium: judge matrix plus pipeline cases | Moderate-low: about 4-6 pipeline cases |
| novelty | null | null | null | null |

Fit filter: Option 1 clears. Option 2 clears. Option 3 clears. Option 4 fails on stamp fidelity. Option 3 clears because the FRD forbids judge, prompt, and verdict-output changes only (Non-Goals, FR5). The research artifact recommendation to keep the `JudgedPost` shape unchanged is a recommendation, not an FRD ban. Option 3 loses on ownership and cost.

## Recommendation

**Selected:** Option 1: Parallel collections in `runWatcher`

**Rationale:**
- The FRD Recommended Approach prescribes this shape: split the count at `src/index.ts:563`, keep `relevantLocatedMatches` for stats and the log, and let Gate 2 and notify use the email collection only.
- The change stays in the one function that owns Gate 2. The sole filter site is `src/index.ts:563` (grep count: 1 site in `src/`).
- Judge files stay byte-identical. This honors FR5 with the widest margin.
- `post.platform` is minted at `src/glints-parser.ts:601` and survives every path to the filter. Stamps stay routing-only at `src/email.ts:118-123`.
- Stats at `src/index.ts:578` and the log at `src/index.ts:580-582` keep their collection. The heartbeat count stays truthful by subset inclusion: relevant+located implies relevant for every platform.
- Cost is the lowest of the clearing options: 1 production file, about 10-15 lines, no export, no type change, no state change.

**Why not alternatives:**
- Option 2: Ownership is wrong for the benefit. `src/email.ts` owns routing and rendering. The gate decision belongs to `runWatcher`. The helper also creates a silent-loss shape if Gate 2 and grouping split at different times.
- Option 3: Clears the FRD constraints, so the rejection is not compliance. The flag mints a funnel decision in the judge for one consumer in `src/index.ts`. It adds a permanent `JudgedPost` field and a judge test matrix for no second consumer.
- Option 4: First-surface-wins stamping at `src/fetch-glints.ts:390-399` makes `glints|all` an unreliable eligibility key. Relevant-only Glints posts can carry a keyword stamp only.

**Trade-offs:**
- Accepting operator-visible count divergence (log `0`, return `1`) for a one-file change with the judge untouched.
- Accepting a local predicate today for a possible extraction later, if a second consumer appears.

**Implementation approach:**
1. Add `emailRecords` beside `src/index.ts:563`, filtered from `judged` (not from `relevantRecords`).
2. Compute the distinct email-eligible count by post id, first record wins, mirroring `src/index.ts:566-573`.
3. Point Gate 2 at `src/index.ts:584`, grouping at `src/index.ts:632`, and the return at `src/index.ts:668` to the email collection. Grouping still receives records.
4. Update the `WatcherRun.matches` doc at `src/index.ts:238-240` and the D6 comment at `src/index.ts:564-565`.
5. Add the offline cases and the capture-replay proof in Testing Strategy. Run all six gates.

**Integration points:**
- `src/index.ts:563` - Add the second filter from `judged`.
- `src/index.ts:584` - Gate 2 tests the email-eligible distinct count. The branch body stays unchanged, including the literal `matches: 0`.
- `src/index.ts:632` - Notify consumes `emailRecords` for surface grouping.
- `src/index.ts:668` - Return count is the distinct email-eligible count.

**Patterns to follow:**
- Parallel distinct collection: `src/index.ts:414-422`
- Distinct first-wins counting loop: `src/index.ts:566-573`
- Records to the router, posts to the count: `src/index.ts:632`, `src/email.ts:124-128`

**Risks:**
- Partial rewire (Gate 2 moved, grouping not): mitigation is one pipeline test that asserts a digest subject, not only a count.
- Record count instead of distinct count: mitigation is the two-pair distinct-count case from `tests/index-notify.test.ts:655-685`.
- Log/return divergence read as a bug: mitigation is the doc update at `src/index.ts:238-240` and a test that pins log `0` beside `matches: 1`.

Conditions that would change this recommendation:
- A second eligibility consumer outside `runWatcher` appears. Then extract the Option 1 predicate into a helper (Option 2 shape).
- Multiple derived funnel fields accumulate on `JudgedPost`. Then reconsider the Option 3 mint pattern.
- Glints eligibility becomes surface-specific policy. Then revisit Option 4 only after the fetcher stamps every matched surface or writes an `all` sidecar.

## Scope Boundaries
- Building: the parallel email-eligible collection, the three consumer rewires, the doc updates, and the offline pins.
- NOT doing: judge prompts, verdict parsing, or `JudgedPost` shape changes. No `glints/all` surface split. No Threads/LinkedIn gate change. No stats or log-line change. No heartbeat change.

## Testing Strategy

**Test seam (verified in current code):**
- `judgeFetch` at `tests/index-glints.test.ts:313-326` extracts bulk ids with `/\b(?:urn:li:activity:)?\d{16,}\b/g` at line 319. Glints ids are UUIDs. Bulk answers therefore omit Glints ids.
- Glints verdicts arrive through the single-post fallback at `tests/index-glints.test.ts:326`. The fallback path, not the bulk path, is the critical seam for new Glints cases.
- The homogeneous relevant-only case works with the current double. A mixed-platform case needs a per-id or per-platform double. Precedent: `verdictByPair` at `tests/index-notify.test.ts:475-490`.

**Unit tests:**
- None required for Option 1. No new export exists. Pipeline cases pin the predicate table by platform.

**Integration tests (FRD acceptance criteria 1-6):**
- Sole Glints relevant-only stamped post (mixed-run case): one `[glints]` digest, no heartbeat, `matches: 1`, `saved: true`, judge log `0 relevant+located`.
- Threads or LinkedIn relevant-only alone: Gate 2 heartbeat, no digest, `matches: 0`.
- Glints `relevant=false` at either `locationOk` value: no email for that post.
- Zero-match case: heartbeat and no digest on every platform.
- Orphan-only Glints relevant-only (unstamped or retired surface): `matches: 1`, zero subjects, one warning, no heartbeat, `saved: true`. Mirror `tests/index-notify.test.ts:328-378`.
- Same Glints post relevant-only under two pairs: `matches: 1`, records still route per pair. Mirror `tests/index-notify.test.ts:655-685`.
- Failing transport on the Glints relevant-only digest: run rejects before persist (FR8). Mirror `tests/index-notify.test.ts:380-432`.
- Existing located case stays green: `tests/index-glints.test.ts:447-474` (`matches: 3` with the glints digest).

**Deterministic proof (known positive fixture/capture, FRD acceptance):**
- Replay one real Glints post from a probe-glints capture through `runWatcher`.
- Verified local fixture: `captures/20261212T043135Z/003-all.json` carries a real `searchJobsV3` post with a Glints UUID id.
- This capture is local worktree data, not committed CI input. Run the replay locally before any live claim.
- Use a temp `statePath` and a recording transport.
- Force the verdict for that UUID to `relevant=true` and `locationOk=false` through the single-post fallback seam at `tests/index-glints.test.ts:326`.
- Assert one `[glints]` digest item, `matches: 1`, log `0 relevant+located`, and `saved: true`.
- This proof is deterministic because the fixture post and the forced verdict are fixed. It does not depend on a scheduled run containing a relevant-only post.

**Bounded live run (FRD acceptance; leg lines only, not bypass proof):**
- The first completed `watch.yml` run after deploy logs the Glints leg lines.
- A scheduled run may contain no relevant-only Glints post. It proves nothing about the bypass in that case.
- A `[glints]` digest alone does not prove `locationOk=false`.
- The judge log line is not the live acceptance signal (FRD). Run `49057546162` is not evidence.
- Claim live bypass proof only when a digest item matches a known relevant-only fixture or capture.

**Manual verification:**
- [ ] Run the full gate set: `npm run typecheck`, `npm run lint`, `npm test`, `npm run knip`, `npm run check-circular`, `npm run check-deps`.
- [ ] Deterministic capture-replay proof passes (known post in `captures/20261212T043135Z/003-all.json`, forced relevant-only verdict).
- [ ] Bounded live run after deploy logs the Glints leg lines (leg lines only; not bypass proof).

## Open Questions
**Resolved during research:**
- Which collection feeds stats? The relevant+located collection at `src/index.ts:578`. Unchanged.
- Which key decides eligibility? `post.platform` at `src/types.ts:20`. Stamps decide routing only.
- What does `run.matches` count? Distinct email-eligible posts per checkpoint decision. Orphan-only runs stay positive with warning only.
- Which test path carries Glints verdicts? The single-post fallback at `tests/index-glints.test.ts:326`, because the bulk regex at line 319 omits UUID ids.
- Does Option 3 violate the judge-unchanged constraint? No. The FRD forbids judge, prompt, and verdict-output changes. A wrapper flag mint changes none of those. The research shape recommendation is not an FRD ban.
- Is the 4x6 candidate coverage complete? Yes, as filled cells. The full saved Step 4 output contains all 24 dimension sections, 0 missing. Novelty is an explicit `null` cell for each candidate.

**Requires user input:**
- None for design. Default assumption: the checkpoint decisions in the research artifact and the FRD stand.

**Blockers:**
- None for design. Confidence is medium, not high, for one reason: live occurrence stays unproven. A positive Glints `(relevant=true, locationOk=false)` verdict stays unconfirmed in live data (FRD open questions). Run `49057546162` has aggregate counts only and no Glints proof. The deterministic capture-replay proof verifies the code path on known data. It does not prove that the live pool contains relevant-only Glints posts, or how often they occur. The FRD follow-up (per-platform relevant counts in the judge log at `src/index.ts:580-584`) would make live occurrence observable after this feature.

## References

- `.rpiv/artifacts/discover/2026-12-13_10-04-28_glints-relevant-posts-reach-email.md` - FRD read in full on rewrite: FR1-FR8, acceptance criteria, Recommended Approach, and the live-smoke criterion (known positive fixture or capture only).
- `.rpiv/artifacts/research/2026-12-13_11-06-08_glints-relevant-posts-reach-email.md` - Input research with checkpoint decisions.
- `src/index.ts:563` - Sole verdict filter and split point.
- `src/index.ts:566-582` - Distinct loop, stats, and judge log.
- `src/index.ts:584-610` - Gate 2 heartbeat branch.
- `src/index.ts:632` - Grouping call that consumes records.
- `src/index.ts:668` - Return count.
- `src/email.ts:101-138` - Stamp routing and orphan split.
- `src/fetch-glints.ts:390-399` - First-surface-wins stamp map. Reason Option 4 fails.
- `src/judge.ts:108-121` - `JudgedPost` shape. Option 3 mint site at `src/judge.ts:423-428`.
- `src/judge-parse.ts:47-48` - Verdict parsers return exactly two fields. Reason Option 3 clears FR5.
- `tests/index-glints.test.ts:313-326` - Verdict double and the fallback seam.
- `tests/index-notify.test.ts:328-378` - Orphan-only positive-count pin.
- `tests/index-notify.test.ts:655-685` - Two-pair distinct-count pin.
