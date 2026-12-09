---
date: 2026-12-09T07:09:12+0700
author: Yogiswara Utama
commit: 716f9d5
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Per-surface keyword config for the judge"
tags: [intent, frd, config, judge, surfaces]
status: ready
last_updated: 2026-12-09T07:09:12+0700
last_updated_by: Yogiswara Utama
---

# FRD: Per-surface keyword config for the judge

## Summary
Each entry in `watcher.config.json`'s `surfaces` array can declare its own `keywords` and `negativeKeywords`. The judge scores a surface's posts against that surface's lists, falling back to the top-level lists per key when the surface declares nothing. A post collected by several surfaces with different lists is judged once per list and lands in a surface's digest only when that surface's verdict says relevant. `candidateTerms` stays global.

## Problem & Intent
> "it i add keyword to watch like graphic designer. the AI will use keyword from 'general' instead of its spesicifc surface"

The operator adds a new surface to watch (e.g. the `graphic indonesia` / `design jakarta` LinkedIn searches) and the LLM judge still scores that surface's posts against the single global frontend keyword list, so the posts the surface was added to catch get dropped. The pain is filtering precision per surface, not grouping or legibility — the 2026-11-09 email-per-surface work already fixed grouping and deliberately left keywords global; this feature reverses that one call.

## Goals
- Adding a keyword to watch on one surface (e.g. `graphic designer` on the design surfaces) makes the judge score that surface's posts against that keyword.
- Surfaces that declare nothing keep today's behavior exactly — zero config churn for the 26 existing surfaces.
- Each surface's digest shows only posts that surface's own criteria kept.

## Non-Goals
- `candidateTerms` stays one global list — it feeds only the zero-match heartbeat's near-miss net, never the judge.
- The PC LinkedIn leg (fetch/watch/probe/login/chain) is unchanged: it walks raw keyword strings as search queries; per-surface lists affect only the hosted judge.
- No new top-level config key or profile indirection — lists live inline on the surface object.
- No union/merge semantics: a surface's declared list replaces the global one for that surface, never extends it.

## Functional Requirements
1. Each entry in `surfaces` SHALL accept optional `keywords` and `negativeKeywords` arrays, validated as arrays of non-empty strings with the error naming the file, the surface, and the key.
2. An omitted OR empty surface-level key SHALL fall back to the corresponding top-level list, independently per key (a surface with `keywords` but no `negativeKeywords` still gets the global veto list).
3. The top-level `keywords` SHALL remain required and non-empty; top-level `negativeKeywords` remains optional with `[]` as the no-veto state.
4. The judge SHALL score a post against the effective lists of each surface that collected it, keyed off the existing `Post.surfaces` stamp — no new attribution field.
5. A post collected by multiple surfaces with different effective lists SHALL be judged once per distinct list, and SHALL appear in a surface's digest only when that surface's verdict is `relevant: true`.
6. Bulk judge batches SHALL be grouped by effective keyword set so each LLM call carries exactly one list, preserving the single-source `systemMessage` helper (one system message per call).
7. Posts with no surface stamp (rows that predate the email-per-surface stamp in the LinkedIn payload) SHALL be judged against the top-level lists.

## Non-Functional Requirements
- **Performance**: LLM call count grows only for posts collected by multiple surfaces whose effective lists differ (today: design surfaces vs global — a small slice of the funnel). Batch size stays ~10 posts per list group; rotation, ceilings, and park semantics unchanged.
- **Security**: no new secrets or env vars; the config file stays committed and fail-visible — a typo stops the run with an error that names the problem.
- **UX / Accessibility**: the operator edits one committed file; validation errors name the surface (type + value) and the offending key.
- **Reliability**: fail-visible config validation only — no silent fallback to built-in defaults; judge exhaustion, drain-then-throw, and seen-state semantics unchanged.

## Constraints & Assumptions
- Node >= 22, ESM, strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) — the `Surface` union gains optional keys.
- `ALLOWED_KEYS` is a closed set of top-level keys; surface-level keys live inside each surface object, so no new top-level key is needed.
- Assumption: `Post.surfaces` stamp coverage — rows predating the stamp carry no surface attribution and fall back to global (FR7).
- Assumption: `scripts/probe-judge.ts` keeps measuring the global-list prompt (`buildBulkMessages(ten, CONFIG.keywords)`); per-surface lists add prompt-length variance the committed ceilings do not measure, and ceilings stay per-account approximations.
- The PC leg consumes raw keyword strings from `surfaces` — unchanged by this feature.

## Acceptance Criteria
- [ ] `watcher.config.json` with a `linkedin` surface carrying `"keywords": ["graphic designer"]` loads, and the run judges that surface's posts against that list (offline tests in `tests/config-file.test.ts` and the judge tests).
- [ ] A surface with no surface-level keys judges its posts against the top-level lists (offline test).
- [ ] A post stamped with two surfaces whose effective lists differ is judged once per list and lands only in the digests of surfaces whose verdict is relevant (offline test).
- [ ] A malformed surface-level list (non-array, empty-string item) fails the load with an error naming the file, the surface, and the key.
- [ ] The 26 existing surfaces with no declared lists behave identically to today — no `watcher.config.json` edit is required for them.
- [ ] `npm run typecheck && npm run lint && npm test` exit 0.

## Recommended Approach
Optional `keywords` / `negativeKeywords` keys on the `Surface` type in `src/config-file.ts` (readers reusing `readStringArray` / `readNegativeKeywords`), an effective-list resolver keyed off `Post.surfaces` in the judge path, and judge batching grouped by effective keyword set in `src/judge.ts` so each bulk call carries one list through the existing `systemMessage` helper. No new top-level config key, no PC-leg change, no new runtime dependency.

## Decisions

### Join key: the existing Post.surfaces stamp
**Question**: Pre-resolved from codebase evidence — posts already carry which surfaces collected them (`Post.surfaces`, `src/types.ts:47-52`). Use that existing stamp as the join key for per-surface keywords, or change it as part of this work?
**Recommended**: Keep the stamp
**Chosen**: Keep the stamp
**Rationale**: evidence: `src/types.ts:47-52` + confirmed — every fetcher already stamps collecting surfaces, so per-surface lookup needs no new attribution machinery.

### Reverse the prior "Keywords stay global" decision
**Question**: A prior FRD (`.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md`, "Keywords stay global") deliberately kept keywords global. This feature reverses that decision. Confirm the reversal is intended?
**Recommended**: Yes, reverse it
**Chosen**: Yes, reverse it
**Rationale**: evidence: the 2026-11-09 FRD kept keywords global to avoid config-schema + judge-call cost for an unrequested behavior change; that cost is now the requested feature.

### candidateTerms stays global
**Question**: Should candidateTerms also be per surface (it only affects the zero-match status email), or should only the two lists the AI judge uses go per surface?
**Recommended**: Keep it global
**Chosen**: Keep it global
**Rationale**: candidateTerms' only consumer is the heartbeat near-miss net (`selectCandidates`, `src/heartbeat.ts:73-95`, called from `src/index.ts:85`), never the judge — per-surface splitting would change only the status email.

### Config shape: inline keys on the surface object
**Question**: How should a surface declare its own keyword lists in `watcher.config.json`?
**Recommended**: Inline keys
**Chosen**: Inline keys
**Rationale**: locality — one surface holds everything it watches, and validation reuses the existing readers (`src/config-file.ts:158-178`, `372-377`); the 28-surface config accepts list repetition across sibling surfaces over a profile indirection.

### Fallback rule: global lists, per key
**Question**: When a surface declares no keywords of its own, what does the judge use for that surface's posts?
**Recommended**: Global fallback
**Chosen**: Global fallback
**Rationale**: only the design surfaces need to declare anything — the other 26 keep today's behavior with zero churn; union merge was rejected because it would preserve the exact failure described in the intent.

### Overlap rule: per-surface verdicts
**Question**: A post collected by two surfaces with different lists — how does the judge handle it?
**Recommended**: Per-surface verdicts
**Chosen**: Per-surface verdicts
**Rationale**: completes the prior "every matching surface collects" + per-surface digest decision — each surface's email shows what its own criteria kept; the extra LLM cost is bounded to multi-surface posts with divergent lists (design vs global today).

### Empty surface-level list means fallback
**Question**: What happens when a surface declares an empty list, e.g. `"keywords": []`?
**Recommended**: Reject empty
**Chosen**: Empty means fallback
**Rationale**: consistent with the top-level `negativeKeywords` convention where absent and `[]` are the same no-veto state (`src/judge-prompts.ts`, D3/R4); accepted risk: a typo'd `[]` silently reverts a surface to the global list.

## Open Questions
None — every interviewed branch resolved; nothing was explicitly deferred.

## Suggested Follow-ups
- `scripts/probe-judge.ts` measures the global-list prompt only (the `buildBulkMessages` doc comment, `src/judge-prompts.ts` D5); per-surface lists add prompt-length variance the committed ceilings do not measure — a probe-side ruling (measure a longest-list prompt too, or document the approximation) is deferred to design.
- Deleting `candidateTerms` entirely (the operator asked "so candidateTerm can be deleted?") is out of scope this round; removing it would also remove the heartbeat's near-miss section (`src/heartbeat.ts:73-95`).
- Still-open follow-ups from the 2026-11-09 email-per-surface FRD: duplicate linkedin surface values double-send identical emails; the probable typo `"hiring developer jakkarta"`; two near-duplicate techthreads URL surfaces.

## References
- `watcher.config.json` — the 28-entry `surfaces` array plus the top-level `keywords` / `candidateTerms` / `negativeKeywords`
- `src/config-file.ts` — `WatcherConfig`, `ALLOWED_KEYS`, `readStringArray`, `readNegativeKeywords`, `readSurfaces`
- `src/judge-prompts.ts` — `systemMessage`, `buildMessages`, `buildBulkMessages` (one keyword list per call)
- `src/judge.ts` — `judgePosts` batching, rotation, drain-then-throw
- `src/types.ts` — `Post.surfaces` stamp
- `src/heartbeat.ts` — `selectCandidates` (the only `candidateTerms` consumer)
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — the prior "Keywords stay global" decision this feature reverses
