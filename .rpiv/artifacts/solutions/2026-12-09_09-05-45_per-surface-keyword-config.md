---
date: 2026-12-09T09:05:45+0700
author: Yogiswara Utama
commit: 716f9d5
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Per-surface keyword config for the judge"
confidence: high
complexity: high
status: ready
verdict: pass
tags: [solutions, judge, config, surfaces, keywords]
last_updated: 2026-12-09T09:05:45+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Per-surface keyword config for the judge

**Date**: 2026-12-09T09:05:45+0700
**Author**: Yogiswara Utama
**Commit**: 716f9d5
**Branch**: ukind/feature/split-watcher-config-per-keyword
**Repository**: feature-split-watcher-config-per-keyword

## Research Question
Each entry in `watcher.config.json`'s `surfaces` array should declare its own
`keywords` and `negativeKeywords`. The judge scores a surface's posts against
that surface's lists. A surface with no lists falls back to the top-level lists,
per key. A post collected by several surfaces with different lists is judged
once per distinct list. It lands in a surface digest only when that surface's
verdict is relevant. `candidateTerms` stays global. Source research:
`.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md`;
source FRD: `.rpiv/artifacts/discover/2026-12-09_07-09-12_per-surface-keyword-config.md`.

## Summary
**Problem**: One global keyword pair flows through the whole judge path today.
A surface added to catch design posts still gets judged against the global
frontend list, so the design posts it catches get dropped.
**Recommended**: Single-frame task expansion - one `judgePosts` frame groups
per-task pairs before slicing, so rotation, park, health, and drain semantics
stay intact with zero call-site churn.
**Effort**: High (2-4 days focused work, tests included)
**Confidence**: High

## Problem Statement

**Requirements:**
- A surface entry accepts optional `keywords` and `negativeKeywords` arrays.
- Validation errors name the file, the surface (`type` + `value`), and the key.
- An omitted or empty surface list falls back to the matching top-level list,
  independently per key. A declared non-empty list replaces the global list.
- The judge scores a post against the effective lists of each collecting
  surface, keyed on the existing `Post.surfaces` stamp.
- A multi-surface post is judged once per distinct effective list.
- It lands in a surface's digest only when that surface's verdict is relevant.
- Each bulk LLM call carries exactly one keyword pair, through the existing
  single-source `systemMessage` helper.
- A post with no stamp is judged against the top-level lists.
- A partially judged post retries only the missing list on the next run.

**Constraints:**
- `candidateTerms` stays global. It feeds only the heartbeat near-miss net.
- The PC LinkedIn leg walks raw `surface.value` strings and stays unchanged.
- No new top-level config key. Lists live inline on the surface object.
- No union merge. A declared list replaces the global list for that surface.
- Strict TypeScript flags stay on, including `exactOptionalPropertyTypes`.
- State writes stay atomic. Missing or invalid config exits nonzero.
- Tests stay offline and deterministic under `node:test` via `tsx`.

**Success criteria:**
- A `linkedin` surface with `"keywords": ["graphic designer"]` loads, and the
  run judges that surface's posts against that list.
- A surface with no surface-level keys judges against the top-level lists.
- A post stamped by two surfaces with different lists is judged once per list
  and lands only in digests whose verdict is relevant.
- A malformed surface list fails the load and names file, surface, and key.
- The 28 existing surfaces need no config edit and behave as today.
- `npm run typecheck && npm run lint && npm test` exit 0.

## Current State

**Existing implementation:**
- `src/config-file.ts:16-19` - `Surface` union, three variants with only
  `{type, value}`. `readSurfaces` at `src/config-file.ts:180-220` pushes only
  bare `{type, value}` at `src/config-file.ts:220`, so a surface carrying
  `keywords` today loads and the list is silently discarded.
- `src/config-file.ts:125-128` - top-level reads. `keywords` is required and
  non-empty. `negativeKeywords` goes through `readNegativeKeywords` at
  `src/config-file.ts:372-379`, which maps absent to `[]`.
- `src/types.ts:28` - `Post.surfaces` stamp. Stamps carry only `{type, value}`.
  `src/pipeline-helpers.ts:44-56` merges duplicate stamps on `type|value`.
- `src/judge.ts:165-176` - `judgePosts` takes 11 positional inputs.
  `keywords` is input 3. `negativeKeywords` tail-appends as input 11 with
  default `[]`. The doc comment at `src/judge.ts:154-163` records the
  tail-append evolution rule for inputs 10 and 11.
- `src/index.ts:446-458` - the sole production caller passes the global pair.
  Test call sites total 41: 29 in `tests/judge.test.ts`, 12 in
  `tests/judge-rotation.test.ts`. Exactly 14 pass 4 inputs; 27 pass more.
- `src/judge.ts:178` - one `RotationState` per frame holds cooldowns, the
  dispatch dial, ceilings state, health marks, and the shared 180s wait
  budget (`src/judge.ts:57`).
- `src/judge.ts:192-195` - a blind slice loop cuts `BATCH_SIZE` (10) chunks.
  Slots size to `candidates.length` at `src/judge.ts:251`. Fallback items
  hold only `{post, slot}` at `src/judge.ts:252`. Assembly zips slots
  against candidates at `src/judge.ts:340-351`.
- `src/judge-prompts.ts:22` - `systemMessage` renders one pair per call.
  The veto sentence appears only when negatives are non-empty.
- `src/index.ts:466-469` - relevant verdicts flatten to a bare `Post[]`.
  `src/email.ts:89-112` then places a post in every digest whose surface
  appears in its stamps, with no break.
- `src/state.ts:23-25` - `AppState.seenPostIds` is an id-to-timestamp map.
  `src/index.ts:556-566` stamps every judged id as seen.

**Relevant patterns:**
- Tail-append with default: `negativeKeywords` at `src/judge.ts:176`,
  `src/judge-dispatch.ts:302,402`, `src/judge-prompts.ts:39,66` - 1 pattern,
  4 layers, zero prior callers changed.
- Conditional spread under `exactOptionalPropertyTypes`:
  `src/pipeline-helpers.ts:53` - used for stamps and stats omission.
- Slot-indexed pool outcomes: `src/judge.ts:218-231` - batches may reorder;
  assembly already tolerates it.
- Group-before-send: `src/email.ts:89-116` and dedupe-before-funnel at
  `src/pipeline-helpers.ts:29-38` - grouping precedents outside the judge.

**Integration points:**
- `src/index.ts:446` - sole production caller; the resolver result enters here.
- `src/judge.ts:251-351` - slots, fallback items, assembly: the break surface.
- `src/judge.ts:178` - one rotation state per frame; must stay one per run.
- `src/index.ts:464` - one health flush per run consumes one frame outcome.
- `src/email.ts:89` - digest grouping must consume verdict records, not stamps.
- `src/state.ts:207,282` - id-only filtering and gated write; done-list
  tracking must join here without breaking id-based consumers.

## Solution Options

### Option 1: Single-frame task expansion
**How it works:**
`src/index.ts` keeps raw `config.surfaces` as the authority. A resolver joins
each `Post.surfaces` stamp against raw config on `type|value`, applies per-key
fallback, and emits one task per distinct effective pair per post. Tasks enter
`judgePosts` as a 12th optional trailing input; blank means one global-pair
task per candidate, exactly today's behavior. Inside the frame, tasks group
by pair identity before slicing. Slots, fallback items, and budget claims
become per-task. Each fallback call carries its task's pair. Each verdict
records all sharing surfaces, and routing, stats, and seen-state consume
per-task records.

**Pros:**
- Exact precedent fit. Tail-append landed `negativeKeywords` at four layers
  with defaults (`src/judge.ts:176`); a 12th input is the next step.
- Zero call-site churn. All 41 test sites and the 2 sites reaching input 11
  (`tests/judge.test.ts:712,741`) adopt unchanged when the field is optional.
- One frame keeps one `RotationState` (`src/judge.ts:178`), one 180s budget,
  one health flush (`src/index.ts:464`), and both drain-then-throw points
  (`src/judge.ts:240,323`) intact across all groups.
- Dispatch and prompt layers need no signature change. Trailing pair
  parameters already exist at `src/judge-dispatch.ts:302,402`.

**Cons:**
- The reassembly block (`src/judge.ts:251-351`, ~100 lines) rewrites to
  per-task slots, items, and a fold back to candidates. Concentrated, but real.
- Partial-land semantics need a done-pair encoding in seen-state. The frame
  spec alone cannot express "list A landed, list B pending" against the
  id-only map at `src/state.ts:25`. Design must specify the encoding,
  migration, and pruning. Until design rules, this reads as blocking.
- Grouped claiming starves the tail group whole. Budget claims run in input
  order (`src/judge.ts:287-297`), and the starved warning at
  `src/judge.ts:329-332` counts items while saying "post(s)".
- A dual fallback path must stay behavior-identical: resolver-applied fallback
  in `index.ts` and blank-task synthesis from inputs 3/11 in the judge.

**Complexity:** High (~2-4 days)
- Files to create: 0-1 (resolver may land inline or as a small module)
- Files to modify: 6 src (`judge.ts`, `index.ts`, `config-file.ts`, `email.ts`,
  `state.ts`, maybe `types.ts`), ~6 test suites extended
- Risk level: Medium - seams preserved; risk sits in the seen-state encoding

### Option 2: Per-group calls from `index.ts`
**How it works:**
`src/index.ts` groups posts by distinct effective pair itself. It calls
today's unchanged `judgePosts` once per group, then merges verdicts, skipped
ids, and health outcomes outside the judge. No signature change anywhere.

**Pros:**
- Zero judge-core churn. `src/judge.ts`, dispatch, and prompts stay untouched.
- All 41 test call sites stay mechanically valid with no rewrite.
- Code edits stay bounded and enumerable, mostly in `src/index.ts:446-473`.
- All-or-nothing email semantics survive a mid-loop exhaustion throw, because
  notify and persist sit downstream of the merged result
  (`src/index.ts:505,540`).

**Cons:**
- BLOCKING: rotation state resets per group. Each frame re-seeds a fresh 180s
  wait budget (`src/judge.ts:189`), so G groups allow up to G x 180s of
  parking against a 480s envelope sized for one budget (`src/judge.ts:40-56`).
  No return field exposes budget remaining (`src/judge.ts:109-116`), so no
  index-side seam can enforce a shared budget.
- BLOCKING: cooldowns, the dispatch dial, and the half-open probe flag reset
  per frame (`src/judge.ts:178-190`). Group 2 re-dispatches to still-cooling
  accounts and re-probes capped accounts once per group instead of per tick.
- The 40-call fallback cap is a per-run spend bound (`src/judge.ts:29-39`).
  Per group it becomes 40 x G, each group starving its own tail.
- Health merge across frames is hazard-prone: per-frame outcomes are
  last-outcome-per-account within a frame (`src/judge-health.ts:204-215`),
  and a naive union leaves an account in both sets against the
  ok-deletes-then-failed-increments order at `src/judge-health.ts:261-268`.
- Exhaustion records stay frame-local. Prior groups' failures, cooldowns,
  and health marks are discarded unless the loop catch-merges and rethrows;
  429-only history is unrecoverable either way.
- Verification cannot assert correct semantics: shared budget, cooldown
  carry-over, and single-probe-per-tick have no implementation to test.

**Complexity:** Medium code, High risk (~1-2 days to build, unsafe to ship)
- Files to create: 0
- Files to modify: `src/index.ts` loop and merge, config, `state.ts`, `email.ts`
- Risk level: High - breaks load-bearing rotation seams by construction

### Option 3: Options-object signature
**How it works:**
Replace the 11 positional inputs with one options object. The object carries
per-post tasks (replacing or paralleling `candidates`) plus the existing
knobs with their current defaults. Grouping, slots, fallback, and routing
work inside the frame exactly as in Option 1.

**Pros:**
- Named fields remove one silent hazard: `ceilings` (input 6) and
  `healthMarks` (input 9) share a type (`src/judge.ts:170,173`) and swap
  today without a type error.
- Verification stays strong. The existing suite discriminates nearly every
  field, and the hand-written byte-identical prompt pins
  (`tests/judge.test.ts:623,647-657,759-770`) survive untouched.
- The shape swap can stage: land the object with `candidates` retained and
  behavior byte-identical, then add tasks in the feature change.

**Cons:**
- Weak precedent fit. The incumbent rule is tail-append
  (`src/judge.ts:154-163`). The closest options precedent deliberately kept
  the first positional (`src/linkedin-fetch.ts:92-102`); a pure single-object
  core signature has no in-repo analogue.
- All 42 call sites rewrite (29 + 12 tests, 1 production). Most edits are
  mechanical wraps; ~16 sites carry judgment (10-arg and 11-arg sites with
  placeholder maps, 8-arg sites where `now`/`sleepFn` are load-bearing).
- Silent omission compiles. Every knob becomes optional-with-default, so a
  dropped `negativeKeywords` silently deletes the veto (`src/judge.ts:176`).
  Production has no assertion net for a dropped field.
- `exactOptionalPropertyTypes` forces a decision at the production caller:
  `deps.fetchFn` (`src/index.ts:201,450`) fails a plain optional field type.
- CONDITIONAL BLOCKER: if the object carries parallel `candidates` and
  `tasks` arrays, misalignment compiles and judges posts against wrong
  lists. Tasks must replace candidates, or key by post id. Design must rule.

**Complexity:** High (~2-3 days, mostly mechanical churn)
- Files to create: 0-1 (`tests/judge-helpers.ts` task-synthesis helper)
- Files to modify: 3 files for the swap (`src/judge.ts`, `tests/judge.test.ts`,
  `tests/judge-rotation.test.ts`) plus the feature files from Option 1
- Risk level: Medium - risk is churn and silent omission, not semantics

## Comparison

| Criteria | Option 1: Single-frame tasks | Option 2: Per-group calls | Option 3: Options object |
|----------|------------------------------|---------------------------|--------------------------|
| Complexity | High | Medium | High |
| Codebase fit | High | Low | Low |
| Risk | Medium | High | Medium |
| Precedent fit | Strong - tail-append at 4 layers; 41/41 sites unchanged | Weak - no repeated-call-and-merge precedent | Weak - contradicts tail-append rule and closest precedent |
| Integration risk | Blocking until done-pair encoding is ruled; seams otherwise preserved | Blocking by construction - rotation state resets per group | Weak - silent omission; conditional blocker on tasks shape |
| Migration cost | Weak - judge rewrite plus state migration; zero call-site churn | Adequate - bounded index edits; zero judge churn | Weak - 42/42 sites rewritten, stageable |
| Verification cost | Weak - rich harnesses; partial-land pins await encoding ruling | Weak - correct budget/cooldown/probe semantics unimplementable | Strong - suite discriminates fields; prompt pins survive |

## Recommendation

**Selected:** Option 1

**Rationale:**
- Rotation semantics are load-bearing and frame-local by design. Cooldowns,
  the dispatch dial, probe flags, and the 180s wait budget all live in one
  `RotationState` (`src/judge.ts:178-190`). Only a single frame preserves
  them; Option 2 resets every field per group with no seam to restore them.
- Tail-append is the proven evolution path for this exact signature. Input 11
  (`negativeKeywords`, `src/judge.ts:176`) and its counterparts in dispatch
  and prompts (`src/judge-dispatch.ts:302,402`, `src/judge-prompts.ts:39,66`)
  landed with defaults and zero caller churn. A 12th optional input repeats
  that move; all 41 test sites stay valid unchanged.
- One frame keeps both drain-then-throw points (`src/judge.ts:240,323`)
  discarding the whole run before any email or persist. Option 2 cannot
  offer that across groups for health and exhaustion records.
- The seen-state encoding gap applies to every candidate equally. Option 1
  does not create it; per-task judging creates it. Design owns the encoding
  ruling under any option, so it does not discriminate between them.
- Grouping before slicing is forced, not invented. One system message per
  bulk call (`src/judge-dispatch.ts:307`) forbids mixed-pair batches, and
  slot-indexed outcomes (`src/judge.ts:218-231`) already tolerate the
  reordering the fold-back needs.

**Why not alternatives:**
- Option 2 (per-group calls): fails the fit filter. Integration risk is
  blocking by construction - wait budget multiplies to G x 180s against a
  480s envelope with no enforcement seam, cooldowns and probe state reset
  per group, and health/exhaustion records stay frame-local. Verification
  cost is weak because correct semantics have no implementation path.
- Option 3 (options object): clears the fit filter only under a ruling that
  tasks replace candidates. Even then it rewrites 42/42 call sites against
  the incumbent tail-append rule, invites silent-omission defaults, and buys
  one hazard removal (the ceilings/healthMarks swap) that does not justify
  the churn inside a feature change.

**Trade-offs:**
- Accept ~100 lines of reassembly surgery in `src/judge.ts:251-351` and a
  state-schema addition, in exchange for preserved rotation, park, health,
  and exhaustion semantics.
- Accept a dual fallback path (resolver-side and blank-task synthesis) that
  must stay behavior-identical, in exchange for zero call-site churn.
- Accept per-group partial batches from small groups, in exchange for
  exactly one pair per LLM call.

**Conditions that would change the recommendation:**
- If design rules that judge test call sites rewrite anyway for another
  reason, Option 3's churn cost drops and its named-field clarity wins.
- If a future caller needs an externally shared rotation budget across
  frames, Option 2's reset cost must be paid with a signature seam - at
  which point it converges toward Option 1.

**Implementation approach:**
1. Config - optional `keywords`/`negativeKeywords` on all `Surface` variants
   (`src/config-file.ts:16-19`); presence-aware reads in `readSurfaces`
   (`src/config-file.ts:180-220`) with file+surface+key errors; absent
   negatives must not alias to `[]`.
2. Resolver - in `src/index.ts`, join stamps to raw `config.surfaces` on
   `type|value`; per-key fallback; unstamped or unconfigured stamps resolve
   to the global pair; emit distinct-pair tasks per post.
3. Judge frame - 12th optional input; group tasks by pair identity before
   slicing (`src/judge.ts:192-195`); per-task slots and fallback items
   (`src/judge.ts:251-252`); fallback forwards the task pair
   (`src/judge.ts:299-308`); fold task slots back to candidates
   (`src/judge.ts:340-351`); verdicts record sharing surfaces.
4. Routing and stats - `src/index.ts:466-472` routes per verdict record, not
   per stamp; `src/email.ts:89` groups per verdict; orphan warnings evaluate
   per (post, task) at `src/index.ts:514,521`; heartbeat input stays deduped
   per post (`src/heartbeat.ts:73-85`).
5. Seen-state - parallel done-pair tracking beside `seenPostIds`
   (`src/state.ts:23-25`) with migration and pruning rulings from design;
   `persistJudged` (`src/index.ts:556-566`) stamps landed pairs only.
6. Tests and docs - extend judge, rotation, config-file, index, email, and
   state suites; add the operator docs row for the new surface keys in the
   same change.

**Integration points:**
- `src/config-file.ts:16-19` - union variants gain optional list keys.
- `src/config-file.ts:180-220` - `readSurfaces` reads lists presence-aware.
- `src/config-file.ts:242-258` - duplicate-surface warning precedent for
  error format; resolver winner for duplicates needs a ruling.
- `src/judge.ts:165-176` - 12th optional trailing input; inputs 3/11 demote
  to fallback pair.
- `src/judge.ts:192-195` - grouping inserts before the slice loop.
- `src/judge.ts:251-252` - slots and fallback items become per-task.
- `src/judge.ts:299-308` - fallback forwards the task pair, never the frame pair.
- `src/judge.ts:340-351` - assembly folds tasks to candidates and records
  sharing surfaces on `JudgedPost` (`src/judge.ts:105-108`).
- `src/index.ts:446-458` - resolver output passes as the 12th input.
- `src/index.ts:466-472` - matches and stats become per-verdict quantities.
- `src/email.ts:89-112` - grouping consumes verdict records.
- `src/state.ts:23-25,207,282` - done-pair structure joins the seen map.

**Patterns to follow:**
- Tail-append with default: `src/judge.ts:176`, `src/judge-dispatch.ts:302,402`
- Conditional spread under `exactOptionalPropertyTypes`: `src/pipeline-helpers.ts:53`
- Slot-indexed outcomes tolerating reorder: `src/judge.ts:218-231`
- Hand-written byte-identical prompt literal: `tests/judge.test.ts:621-635`

**Risks:**
- Wrong-pair fallback verdicts judge posts against global lists silently.
  Mitigation: pair rides the task into fallback items; capture test asserts
  the fallback system message carries the task pair (`tests/judge.test.ts:730-757`
  pattern).
- Fallback starvation hits the tail group whole under grouped claiming.
  Mitigation: design rules group order and warning counts per task.
- Duplicate configured surfaces with different lists collide in the resolver
  map. Mitigation: design rules which entry wins; load warning already exists
  at `src/config-file.ts:242-258`.
- Done-pair encoding breaks id-based consumers. Mitigation: parallel
  structure; `diffNewIds` (`src/state.ts:217`) keeps real post ids only.
- Probe ceilings measure a shorter prompt than production. Mitigation:
  design rules whether the probe also measures a longest-list prompt;
  production already diverges since negatives shipped
  (`scripts/probe-judge.ts:145`).

## Scope Boundaries
- Building: inline surface list keys with validation and surface-context
  errors; effective-list resolver; per-task judging inside one frame;
  per-verdict digest routing; per-list done tracking in seen-state.
- Building: stats and orphan warnings redefined per task where they change.
- Not building: per-surface `candidateTerms`; it stays global.
- Not building: any PC LinkedIn leg change; it reads `surface.value` only.
- Not building: lists on `Post.surfaces` stamps or `ResolvedSurface`.
- Not building: a mixed-pair prompt or a bulk-call verdict-format change.
- Not building: signature refactor to an options object (Option 3) unless
  the conditions above occur.
- Not building: deleting `candidateTerms` (separate follow-up, out of scope).

## Testing Strategy

**Unit tests:**
- Config: surface keys parse; omitted vs `[]` both fall back per key; absent
  surface negatives never override the global veto; malformed lists error
  with file, surface, and key (`tests/config-file.test.ts` patterns).
- Judge blank path: no 12th input reproduces today's behavior exactly,
  including the byte-identical no-veto prompt literal
  (`tests/judge.test.ts:621-675,759-772`).
- Grouping: two pairs yield two bulk calls; each system message carries its
  own pair; no mixed batch exists (`tests/judge.test.ts:702-728` pattern).
- Fallback pair trap: a bulk miss on a non-global task retries with the
  task pair, not inputs 3/11 (`tests/judge.test.ts:730-757` pattern).
- Multi-list post: relevant under A, irrelevant under B yields two verdicts
  with distinct sharing surfaces; digest A receives it, digest B does not.
- Rotation: multi-group exhaustion still throws once and flushes health
  once (`tests/judge-rotation.test.ts`, `tests/index.test.ts` doubles).
- Seen-state two-run: list A lands, list B defers; next run re-judges B
  only and does not re-email A (`tests/state.test.ts`, `tests/index.test.ts`).
- Budget: grouped starvation behavior pins once design rules group order
  (`tests/judge.test.ts:346-368` pattern).

**Integration tests:**
- End-to-end index run with a design-keyword LinkedIn surface: posts judge
  against the surface list and email lands in that surface's digest only
  (`tests/index.test.ts` recording transport, `tests/index.test.ts:292-305`
  pattern).
- Zero-match run: heartbeat net still reads global `candidateTerms` and the
  judged segment stays deduped per post.

**Manual verification:**
- [ ] Add `"keywords": ["graphic designer"]` to one design surface in a
  scratch config; run offline tests; confirm the surface prompt carries it.
- [ ] Run `npm run typecheck && npm run lint && npm test`; confirm exit 0.
- [ ] Confirm `watcher.config.json` needs no edit for existing surfaces.

## Open Questions
**Resolved during research:**
- Join key: the existing `Post.surfaces` stamp on `type|value`; stamps stay
  bare, config is the authority (`src/types.ts:28`, `src/pipeline-helpers.ts:44`).
- Judge entry: 12th optional trailing input; inputs 3/11 demote to fallback
  pair; blank reproduces today exactly (checkpoint decision).
- Verdict record: each verdict records all sharing surfaces; email routing
  uses that record, not stamps (checkpoint decision).
- Seen semantics: retry only the missing list; done lists tracked per post
  (checkpoint decision). Encoding shape remains for design.
- `candidateTerms` stays global; PC leg untouched; probe stays global
  pending the ceilings ruling below.

**Requires user input:**
- Done-pair encoding in `state/seen-posts.json`: shape, v2 migration,
  pruning of pending pairs, and confirmation that `diffNew`/`diffNewIds`
  (`src/state.ts:207,217`) stay untouched - design ruling, default: parallel
  per-post structure beside `seenPostIds`.
- Stats definitions: `relevantLocated` (`src/index.ts:469`) counts posts,
  placements, or verdicts; `skipped` counts posts or pending pairs - design
  ruling needed so funnel arithmetic sums again.
- Fallback group order: first-appearance, config order, or accepted
  tail-group starvation (`src/judge.ts:287-332`) - design ruling.
- Duplicate surfaces with different lists: which entry's lists win in the
  resolver map (`src/config-file.ts:242-258` vs `src/email.ts:96-99`) -
  design ruling.
- Probe ceilings: keep the global positive-only prompt
  (`scripts/probe-judge.ts:145`) or also measure a longest-list prompt -
  design ruling.

**Blockers:**
- None for entering design. The done-pair encoding ruling is the first
  design task; Option 1 implementation must not start before it lands.

## References

- `.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md` - full trace research with checkpoint decisions
- `.rpiv/artifacts/discover/2026-12-09_07-09-12_per-surface-keyword-config.md` - FRD for this feature
- `.rpiv/artifacts/designs/2026-11-09_11-53-17_negative-keywords-judge-seam.md` - tail-append seam precedent
- `.rpiv/artifacts/designs/2026-11-09_12-36-00_email-per-surface.md` - per-surface digest precedent
- `src/judge.ts:165-176` - 11-input signature and tail-append rule
- `src/judge.ts:251-351` - slots, fallback, assembly break surface
- `src/email.ts:89-116` - stamp-based digest grouping today
- `src/state.ts:20-25` - id-only seen map today
- `src/config-file.ts:16-22,180-220` - Surface union and bare-push reader
