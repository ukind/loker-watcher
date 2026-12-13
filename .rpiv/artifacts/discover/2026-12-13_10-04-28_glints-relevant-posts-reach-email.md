---
date: 2026-12-13T10:04:28+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints relevant posts reach email"
tags: [intent, frd, glints, judge, email]
status: ready
last_updated: 2026-12-13T10:04:28+0700
last_updated_by: Yogiswara Utama
---

# FRD: Glints relevant posts reach email

## Summary
Glints posts with a relevant verdict must reach the email digest. The email choice ignores `locationOk` for Glints records. The judge, the zero-match heartbeat, and stamp routing stay unchanged.

## Problem & Intent
The developer input was: "how this glints differ with thread or linkedin ?"

The developer stated the intent in these words: "the glints judged posts never sent to email. is it simple because no post related to the keyword or else"

The developer stated the verdict knowledge in these words: "i dont know"

Glints has one surface in committed config: `glints/all` (`watcher.config.json:190-200`). Fetch sets an empty `SearchTerm` for `all` and sets `CountryCode` from `SEARCH_COUNTRY_CODE = "ID"` (`src/glints-parser.ts:117`, `src/glints-parser.ts:141-150`). The same query sets `includeExternalJobs: true` (`src/glints-parser.ts:150`). The board is Glints Indonesia. One post can still be an external job.

The seven design keywords on the `glints/all` surface apply at judging. A stamp selects the surface keyword pair (`src/judge-tasks.ts:46-59`). Threads and LinkedIn surfaces carry their own search terms. Glints carries the broad board plus surface keywords.

The shared judge returns `relevant` and `locationOk` verdict fields (`src/types.ts:37-41`). Today the email records filter needs `relevant && locationOk` (`src/index.ts:563`).

The developer supplied one acquisition line: "Glints leg: ok — 1 surface(s) walked, 0 enriched, 800 card-only of 800 candidates — all target 100 actual 0 shortfall 100". Card-only candidates still enter the post set and judging (`src/glints-enrich.ts:82-85`). That line proves neither a positive verdict nor a zero verdict. Run `49057546162` shows one aggregate `relevant+located` match and one Threads digest. That run has no `notify:` line and no orphan skip line. Zero Glints positives fits that log, and a Glints relevant-only verdict also fits that aggregate.

## Goals
- A Glints post with `relevant=true` reaches the Glints digest group. `locationOk=false` does not block that post.
- Threads and LinkedIn email behaviour stays unchanged.
- Zero relevant Glints matches still send the heartbeat. Zero matches send no digest.

## Non-Goals
- No judge change and no prompt change. The judge still returns `relevant` and `locationOk`.
- No split of `glints/all` into per-keyword Glints surfaces.
- No Threads or LinkedIn location change.
- No per-platform relevant count in the judge log line in this feature.

## Functional Requirements
1. The system SHALL count a Glints record with `verdict.relevant=true` as an email match record. `verdict.locationOk=false` SHALL NOT remove a Glints record from email.
2. The system SHALL derive Gate 2 zero-match behaviour from email match records. One Glints relevant-only post SHALL take the digest path. That post SHALL NOT take the heartbeat early return at `src/index.ts:584-610`.
3. The system SHALL keep Threads and LinkedIn email records subject to `relevant && locationOk` at `src/index.ts:563`.
4. The system SHALL send the heartbeat and no digest when the email match count is zero. This rule covers zero relevant Glints matches.
5. The system SHALL keep judge output unchanged. The judge still returns `relevant` and `locationOk` for every platform.
6. The system SHALL keep the judge log count tied to verdicts. The judge log reports the `relevant && locationOk` verdict count. The judge log format stays unchanged.
7. The system SHALL place a Glints email match in the `glints|all` group by exact stamp (`src/email.ts:118-123`). The digest item keeps the `[glints]` token (`src/email.ts:159-161`).
8. The system SHALL keep send-before-persist on the match path. A failed send exits nonzero and leaves state untouched.

## Non-Functional Requirements
- **Performance**: No new fetch call and no new judge call. The change alters record selection only.
- **Security**: No specific constraint. No new secret, endpoint, or runtime dependency enters scope.
- **UX / Accessibility**: The recipient sees a plain-text Glints digest item with the `[glints]` token. The zero-match heartbeat and the Glints leg line render as today.
- **Reliability**: Skipped judge pairs stay pending and retry on the next run. Orphan matches keep one warning per post and no email (`src/index.ts:644-647`).

## Constraints & Assumptions
- Keep strict TypeScript flags on: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` (AGENTS.md).
- Add no runtime dependency without a stated need in the PR description (AGENTS.md).
- Tests stay offline with `node:test` plus `tsx`, mock transports, and temp state files (AGENTS.md).
- Glints posts carry `platform: "glints"` from minting (`src/glints-parser.ts:599-607`). The email selection can branch on that platform value.
- Orchestration stamps each Glints post with its first matching surface (`src/fetch-glints.ts:424-429`). The confirmed stamp value is `glints|all`.
- Assumption to verify in research: relevant Glints candidates occur in the live pool. No run log yet proves a per-platform Glints positive verdict.

## Acceptance Criteria
- [ ] `npm test` passes with a test where a Glints record has `relevant=true` and `locationOk=false`. The test shows that record in the `[glints]` digest.
- [ ] `npm test` passes the mixed-run case: the only judged post is Glints with `relevant=true` and `locationOk=false`. The run sends the `[glints]` digest, sends no heartbeat, and persists state after the send.
- [ ] `npm test` passes with a test where a Threads or LinkedIn record has `relevant=true` and `locationOk=false`. The test shows no email for that post.
- [ ] `npm test` passes with a test where a Glints record has `relevant=false`. The test shows no email for that post at either location verdict.
- [ ] `npm test` passes the zero-match case: no platform-gated match sends the heartbeat and no digest.
- [ ] `npm run typecheck` exits 0. `npm run lint` exits 0. `npm test` exits 0.
- [ ] Live smoke after deploy (one bounded run): the first completed `watch.yml` run completes and logs the Glints leg lines. Verify a `[glints]` digest only against a known positive fixture or capture. No later live run reopens this criterion.
- [ ] The judge log line format stays `judge: N candidate(s) judged, N task(s), N relevant+located, skipped: N pending pair(s)`. The judge line is not the live acceptance signal for a Glints relevant-only email.

## Recommended Approach
Split the count at `src/index.ts:563`. Keep `relevantLocatedMatches` (`relevant && locationOk`) for `stats.relevantLocated` and the unchanged `judge:` line at `src/index.ts:580-584`. Build a separate `emailMatches` collection (Glints: `relevant` only; Threads/LinkedIn: `relevant && locationOk`). Gate 2 and notify at `src/index.ts:584-650` use `emailMatches` only.

## Decisions

### Feature scope: matches reach email
**Question**: What should this feature deliver for Glints judged posts that never reach email?
**Recommended**: Glints matches reach email
**Chosen**: Glints matches reach email (Recommended)
**Rationale**: The developer picked the end-to-end fix over diagnose-only. Keyword-only and split-surface options stayed out of scope.

### Glints surface shape: one glints/all surface
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4
**Recommended**: Keep one `glints/all` surface, empty `SearchTerm`, and surface design keywords at judging (`watcher.config.json:190-200`, `src/glints-parser.ts:141-148`)
**Chosen**: Keep as inferred
**Rationale**: evidence: `watcher.config.json:190-200` plus `src/glints-parser.ts:141-150` plus confirmed.

### Email gate: ignore location for Glints only
**Question**: Keep as inferred: the shared email gate needs relevant && locationOk, and Glints locationOk stays judge-decided (src/index.ts:563, src/glints-parser.ts:141-148)?
**Recommended**: Keep as inferred
**Chosen**: Change email eligibility for Glints only. Judge output stays unchanged (see next decision). Developer words: "email ignored location", then "Glints only (Recommended)"
**Rationale**: The board is Indonesia-scoped (`SEARCH_COUNTRY_CODE = "ID"`, `src/glints-parser.ts:117`). `includeExternalJobs: true` still admits external posts (`src/glints-parser.ts:150`), so the developer limited the change to Glints email eligibility.

### Judge unchanged
**Question**: Keep the judge unchanged?
**Recommended**: Keep judge unchanged (Recommended)
**Chosen**: Keep judge unchanged (Recommended)
**Rationale**: Only the email decision changes. A judge and prompt change stays out of scope.

### Zero matches: heartbeat unchanged
**Question**: Keep the zero-match rule unchanged: no relevant Glints matches still sends a heartbeat, not a digest (src/index.ts:584-610)?
**Recommended**: Keep unchanged (Recommended)
**Chosen**: Keep unchanged (Recommended)
**Rationale**: Zero platform-gated matches keep the Gate 2 heartbeat. Glints relevant-only records count as matches under Decision 3, so they do not enter Gate 2.

### Stamp routing unchanged
**Question**: Keep exact-stamp routing unchanged: Glints posts stay stamped glints|all, judge uses that pair, and email groups by glints|all (src/fetch-glints.ts:424-429, src/judge-tasks.ts:46-59, src/email.ts:118-123)?
**Recommended**: Keep unchanged (Recommended)
**Chosen**: Keep unchanged (Recommended)
**Rationale**: The stamp picks the judge keyword pair and the email group. The confirmed `glints/all` stamp serves both uses.

### Proof: offline tests plus live smoke
**Question**: How do we prove the fix works?
**Recommended**: Offline tests only (Recommended)
**Chosen**: Tests plus one live run
**Rationale**: Offline tests prove the Glints relevant-only path. The live criterion is one bounded post-deploy smoke run, with `[glints]` digest verification only against a known positive fixture or capture.

### Judge log line unchanged
**Question**: Change the run log line for judge counts?
**Recommended**: Keep log line unchanged (Recommended)
**Chosen**: Keep log line unchanged (Recommended)
**Rationale**: The log line stays stable for log readers. The accepted loss is no Glints-only relevant count in field logs.

### Non-goals keep
**Question**: Keep these non-goals: no judge change, no glints/all split, no Threads/LinkedIn location change?
**Recommended**: Keep non-goals (Recommended)
**Chosen**: Keep non-goals (Recommended)
**Rationale**: The feature scope stays one email-selection change for Glints records.

## Open Questions
- A positive Glints verdict stays unconfirmed. The developer stated "i dont know" for verdict knowledge. Run `49057546162` has aggregate counts only, one Threads digest, and no `notify:` or orphan line. A post-judge Glints email drop is plausible, not proven.
- The live frequency of Glints `relevant=true` with `locationOk=false` stays unknown. The unchanged judge log line reports verdict `relevant+located` counts only.

## Suggested Follow-ups
- Add per-platform relevant counts to the judge log line after this feature. The log line is `src/index.ts:580-584`.
- Examine card-only judged text sufficiency under a separate topic. The supplied leg line shows `0 enriched` and `800 card-only` candidates. No causal claim enters Decisions here.

## References
- Input: "how this glints differ with thread or linkedin ?"
- Intent answer: "the glints judged posts never sent to email. is it simple because no post related to the keyword or else"
- Workflow run `49057546162`: `judge: 769 candidate(s) judged, 769 task(s), 1 relevant+located, skipped: 10 pending pair(s)` and one Threads digest line.
- Workflow runs `49059261295` and `49058404844`: 0 relevant+located with heartbeat sent.
- `src/index.ts:563`, `src/index.ts:580-610`, `src/email.ts:118-123`, `src/glints-parser.ts:117`, `src/glints-parser.ts:141-150`, `watcher.config.json:190-200`
