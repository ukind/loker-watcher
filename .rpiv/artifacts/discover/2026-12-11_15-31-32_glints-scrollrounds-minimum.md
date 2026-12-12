---
date: 2026-12-11T15:31:32+0700
author: Yogiswara Utama
commit: 253f6d51
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints all-surface scrollRounds target"
tags: [intent, frd, glints, scrollrounds, result-count, all-surface]
status: ready
last_updated: 2026-12-11T16:22:08+0700
last_updated_by: Yogiswara Utama
---

# FRD: Glints all-surface scrollRounds target

## Summary

Define a Glints `all`-surface result target from the global `scrollRounds` value. The target applies to recent unseen posts at the judge-input stage. The feature reports `all` counts and preserves one judge and email copy per job.

## Problem & Intent

The developer selected "Operator" and "Too few jobs". The operator needs the Glints `all` surface to produce more qualifying posts.

The original requested input was: `i want it when it set to "all" or value is keyword. it must at least get what it decided in: scrollRounds`.

The developer later narrowed the scope to the `all` surface only. Keyword surfaces keep their current behavior.

## Goals

- Apply the global `scrollRounds` value as the target for the Glints `all` surface.
- Keep Glints keyword surfaces unchanged.
- Count recent unseen posts at the judge-input stage for `all`.
- Credit an overlapping job to `all` when it matches that surface.
- Judge and email each job once.
- Report the target, qualifying count, and shortfall for `all`.
- Preserve the current runtime limits.

## Non-Goals

- Change Threads or LinkedIn `scrollRounds` behavior.
- Change Glints keyword-surface count behavior.
- Add a per-surface `scrollRounds` override.
- Guarantee the target despite fewer qualifying posts.
- Define the shortfall policy during discover.

## Functional Requirements

1. The system must use the global `scrollRounds` value as the target for the Glints `all` surface.
2. The system must keep Glints keyword surfaces on their current count behavior.
3. The system must count recent unseen `all` posts at the judge-input stage.
4. The system must credit an overlapping job to `all` when it matches that surface.
5. The system must judge each job once and email each job once.
6. The system must reserve enrichment capacity for the `all` target before global selection.
7. The system must report the target, qualifying count, and shortfall for `all`.
8. The system must preserve the current Threads, LinkedIn, and Glints keyword-surface behavior.

## Non-Functional Requirements

- **Performance**: The feature must preserve 5-15 second pacing and the 8-minute watch timeout.
- **Security**: The feature must use the existing anonymous Glints transport and add no secrets.
- **UX / Accessibility**: The operator must see `all` target, count, and shortfall in the existing log and leg-line output.
- **Reliability**: Shortfall handling remains an open question for research.

## Constraints & Assumptions

- The current search request uses `pageSize: 30` and `page: 1`. (`src/glints-parser.ts:119-140`)
- The current code does not paginate. The `hasMore` field is not used. (`src/glints-parser.ts:98`)
- The current enrichment cap is 16 jobs across all Glints surfaces. (`src/glints-enrich.ts:64`)
- The current Glints pacing range is 5-15 seconds. (`src/fetch-glints.ts:126-133`)
- The current watch job timeout is 8 minutes. (`.github/workflows/watch.yml:155`)
- The current global `scrollRounds` value is 100. (`watcher.config.json:202`)
- The 30-row request is not a proven Glints platform maximum.
- Anonymous pagination feasibility is unknown.
- The `all` enrichment reservation must fit within the existing runtime budget.

## Acceptance Criteria

- [ ] Offline fixtures prove that `all` uses the global target.
- [ ] Offline fixtures prove that Glints keyword surfaces keep their current count behavior.
- [ ] Offline fixtures prove that recency and seen filtering occur before the `all` count.
- [ ] Offline fixtures prove that overlap credits `all` when the job matches.
- [ ] Offline fixtures prove one judge and email copy per job.
- [ ] Offline fixtures prove enrichment reservation for the `all` target.
- [ ] Logs show the target, qualifying count, and shortfall for `all`.
- [ ] Regression tests prove that Threads, LinkedIn, and Glints keyword-surface behavior is unchanged.
- [ ] `npm run typecheck`, `npm run lint`, and `npm test` exit 0.
- [ ] `npm run knip`, `npm run check-circular`, and `npm run check-deps` exit 0.

## Recommended Approach

Pass the global `scrollRounds` value into Glints acquisition as the `all`-surface target. Reserve enrichment capacity for `all` and count qualifying posts at judge input. Keep keyword surfaces unchanged while research resolves pagination and runtime feasibility.

## Decisions

### Operator intent
**Question**: "For Glints `all` and keyword modes, what problem do you need the `scrollRounds` setting to solve, and who experiences that problem?"
**Recommended**: n/a - `intent` question
**Chosen**: Operator
**Rationale**: The developer identified the operator as the beneficiary.

### Current gap
**Question**: "What is happening today that makes the current Glints result count insufficient for the operator?"
**Recommended**: n/a - `intent` question
**Chosen**: Too few jobs
**Rationale**: The developer identified result count as the current gap.

### Change Glints count behavior
**Question**: Pre-resolved from codebase evidence - confirmed in Step 4
**Recommended**: Change Glints count
**Chosen**: Change Glints count
**Rationale**: evidence: `src/glints-parser.ts:119-140`, `src/glints-enrich.ts:64`, and `src/watcher-acquisition.ts:137-142` + confirmed

### Preserve other behavior
**Question**: Pre-resolved from codebase evidence - confirmed in Step 4
**Recommended**: Keep Threads, LinkedIn, and Glints keyword surfaces unchanged
**Chosen**: Keep Threads, LinkedIn, and Glints keyword surfaces unchanged
**Rationale**: evidence: `src/fetch-threads.ts:524-538`, `src/linkedin-walk.ts:335-338`, and the current Glints keyword path + confirmed

### Minimum scope
**Question**: "Which Glints surface must use the `scrollRounds` target?"
**Recommended**: `all` only
**Chosen**: `all` only
**Rationale**: The developer changed the scope after research started. Keyword surfaces keep their current behavior.

### Counted result
**Question**: "Which result must reach at least `scrollRounds` for `all`?"
**Recommended**: Posts sent to judge
**Chosen**: Posts sent to judge
**Rationale**: The operator wants more qualifying `all` posts to reach the judge.

### Shortfall policy
**Question**: "For the Glints `all` surface with fewer than `scrollRounds` recent unseen posts after filtering, what must the watcher do?"
**Recommended**: Best effort, then warn
**Chosen**: Defer this decision
**Rationale**: The developer deferred the policy to research.

### Pagination feasibility
**Question**: "To reach `scrollRounds`, must the Glints fetcher try to collect more than the current 30 rows for `all`?"
**Recommended**: Try to exceed 30
**Chosen**: Defer pagination feasibility to research
**Rationale**: The existing probe cannot test larger pages without a source change.

### Runtime limits
**Question**: "Must the feature preserve both limits?"
**Recommended**: Preserve both
**Chosen**: Preserve both
**Rationale**: The developer kept the 5-15 second pacing and 8-minute timeout.

### Overlap counting
**Question**: "What credit must an overlapping job receive toward the `all` minimum?"
**Recommended**: Credit `all` when the job matches
**Chosen**: Credit `all` when the job matches
**Rationale**: This preserves one judge copy while supporting the `all` target. Keyword surfaces need no target credit.

### Count reporting
**Question**: "What count reporting must the feature provide?"
**Recommended**: `all` counts
**Chosen**: `all` counts
**Rationale**: The operator must see the `all` target, count, and shortfall.

### Test scope
**Question**: "What offline test coverage must prove this feature before implementation is accepted?"
**Recommended**: Full behavior matrix
**Chosen**: Full behavior matrix
**Rationale**: The developer required coverage for the `all` target, unchanged keyword behavior, and all filters.

### Target seam
**Question**: "Where must the feature apply the `scrollRounds` target?"
**Recommended**: Hybrid target and report
**Chosen**: Hybrid target and report
**Rationale**: Acquisition sets the target and pipeline counting proves the qualifying result.

### Enrichment allocation
**Question**: "How must the feature make room for the `all` minimum?"
**Recommended**: Reserve capacity for `all`
**Chosen**: Reserve capacity for `all`
**Rationale**: The developer narrowed the target to `all`. Keyword surfaces keep the current shared-cap behavior for the remaining capacity.

### Configuration scope
**Question**: "Must the Glints `all` minimum use the existing global value?"
**Recommended**: Use global value
**Chosen**: Use global value
**Rationale**: The developer kept the existing global `scrollRounds` configuration and applied it to `all` only.

## Open Questions

- For `all` with fewer than `scrollRounds` qualifying posts, what must happen?
- Does anonymous Glints support larger pages or reliable pagination for `all`?
- How can the `all` enrichment reservation fit within the current pacing and timeout?

## References

- User feature input from the discover invocation.
- `watcher.config.json`
- `src/config-file.ts`
- `src/glints-parser.ts`
- `src/glints-enrich.ts`
- `src/fetch-glints.ts`
- `src/glints-walk.ts`
- `src/watcher-acquisition.ts`
- `src/index.ts`
- `.github/workflows/watch.yml`
- `scripts/probe-glints.ts`
