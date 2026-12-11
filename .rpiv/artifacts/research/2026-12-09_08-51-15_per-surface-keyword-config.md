---
date: 2026-12-09T08:51:15+0700
author: Yogiswara Utama
commit: 716f9d5
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Per-surface keyword config for the judge"
tags: [research, codebase, config, judge, surfaces, email]
status: ready
last_updated: 2026-12-09T08:51:15+0700
last_updated_by: Yogiswara Utama
---

# Research: Per-surface keyword config for the judge

## Research Question
Each entry in `watcher.config.json`'s `surfaces` array should be able to declare its own `keywords` and `negativeKeywords`. The judge scores a surface's posts against that surface's lists. A surface with no lists falls back to the top-level lists, per key. A post collected by several surfaces with different lists is judged once per distinct list. It lands in a surface digest only when that surface's verdict is relevant. `candidateTerms` stays global. Source FRD: `.rpiv/artifacts/discover/2026-12-09_07-09-12_per-surface-keyword-config.md`.

Eight trace questions were answered: (1) config entry and surface error context, (2) the `Post.surfaces` join key and resolver lookup, (3) the `judgePosts` call contract and resolver placement, (4) batch formation under grouping by effective list, (5) the prompt contract and single-post fallback, (6) verdict fan-out into per-surface digests, (7) the `candidateTerms` boundary and seen-state accounting, (8) the PC-leg non-change boundary.

## Summary
Today one global keyword pair flows through the whole judge path. Config reads it at `src/config-file.ts:125` and `src/config-file.ts:127`. The sole production caller passes it at `src/index.ts:446`. `judgePosts` forwards the same pair to every batch and every fallback call. `systemMessage` at `src/judge-prompts.ts:22` renders exactly one pair per LLM call. Surface stamps on posts are used only for dedupe merging and email placement. No per-surface list, no effective-list resolver, and no per-verdict surface record exist today.

The change lands in six places. First, the `Surface` union at `src/config-file.ts:16` gains optional list keys, read inside `readSurfaces` at `src/config-file.ts:180` with surface context in errors. Second, an effective-list resolver joins each `Post.surfaces` stamp at `src/types.ts:28` against raw `config.surfaces` on the `type|value` identity. Third, `judgePosts` at `src/judge.ts:165` gains a 12th optional trailing input that carries per-post tasks (checkpoint decision). Fourth, batching groups tasks by distinct effective pair before the slice loop at `src/judge.ts:192`, and slots become per-task at `src/judge.ts:251`. Fifth, each verdict records all sharing surfaces (checkpoint decision), so `src/index.ts:466` and `src/email.ts:89` route per verdict instead of per stamp. Sixth, seen-state tracks done lists per post (checkpoint decision), because the current id-only map at `src/state.ts:22` cannot express a partially judged post.

Two boundaries stay untouched. `candidateTerms` feeds only the heartbeat net at `src/heartbeat.ts:73`. The PC LinkedIn leg walks the raw `value` string at `src/linkedin-walk.ts:288` and never reads judge lists. The probe at `scripts/probe-judge.ts:145` keeps measuring the global prompt.

## Detailed Findings

### Config entry: the Surface union and surface-level readers (Q1)
- The union at `src/config-file.ts:16` has three variants, each only `{type, value}`. Optional `keywords` and `negativeKeywords` must go on every variant. The `linkedin` variant at `src/config-file.ts:19` is the motivating case (design search surfaces). `LinkedinSurface` at `src/config-file.ts:22` is a pure `Extract`, so it gains the keys with no extra edit.
- Strict flags shape the type. `exactOptionalPropertyTypes` means an optional key is absent or a real array, never explicit `undefined`. Producers must omit the key or attach a value. The in-repo idiom is the conditional spread in `mergeSurfaceStamps` at `src/pipeline-helpers.ts:53`. Bare `{type, value}` literals stay valid because the keys are optional.
- Top-level reads stay unchanged at `src/config-file.ts:125`: `keywords` is required and non-empty, `candidateTerms` may be empty, and `negativeKeywords` goes through `readNegativeKeywords` at `src/config-file.ts:372`. The closed `ALLOWED_KEYS` set at `src/config-file.ts:68` governs only top-level keys. Surface-level keys live inside each surface object and need no new top-level key.
- `readSurfaces` at `src/config-file.ts:180` validates `type` and `value`, validates `url` surfaces, then pushes only `{type, value}` at `src/config-file.ts:220`. It has no unknown-key check inside an entry. A surface carrying `keywords` today loads and the list is silently discarded. That silent drop is the exact failure this feature removes.
- `readStringArray` at `src/config-file.ts:158` names only file and key. `readNegativeKeywords` at `src/config-file.ts:372` hardcodes the key name and maps absent to `[]`. Neither reader carries surface context. FR1 requires errors to name file, surface (`type` and `value`), and key. The format precedent is the duplicate warning at `src/config-file.ts:242`. Surface reads must thread that context in, or wrap these readers, so top-level errors stay byte-identical.
- The surface reader must test presence itself for `negativeKeywords`. Reusing `readNegativeKeywords` verbatim maps absent to `[]` and destroys the omitted state. If the resolver then tested presence instead of length, every undeclared surface would override the global veto with no-veto.
- Fallback rule (FRD decision, per key): omitted or empty surface list falls back to the matching top-level list. A declared non-empty list replaces the global list. No union merge exists. Consequence: `[]` at surface level is a fallback sentinel, not an override. A surface cannot declare "no veto" while the global list is non-empty. Accepted risk from discover: a typo'd `[]` silently reverts to global.
- The three states differ by level. Top-level `keywords` omitted or `[]` fails the load. Top-level `negativeKeywords` omitted and `[]` both mean no-veto. Surface lists omitted or `[]` both mean global fallback. Non-empty means replace.
- Duplicate configured surfaces key on `type|value` at `src/config-file.ts:245`. Two entries with the same identity but different lists warn at load and still collapse to one email group. The resolver inherits that collision. Design must rule on it (see Open Questions).

### Join key: Post.surfaces stamps and the resolver lookup (Q2)
- `Post.surfaces` at `src/types.ts:28` is optional. The doc comment at `src/types.ts:24` states fetchers stamp it before the funnel and pre-stamp rows carry no field. `JudgeVerdict` at `src/types.ts:33` holds only `relevant` and `locationOk`.
- Stamps are minted as bare `{type, value}` objects. Agent trace found the stamp sites in `src/fetch-threads.ts`, `src/index.ts`, and `src/linkedin-fetch.ts`. No stamp carries keyword lists, and the Threads paths cannot carry them: `resolveSurfaces` at `src/config-file.ts:386` builds `ResolvedSurface` objects with only `platform`, `label`, `url`, `type`, and `value`, dropping list data at the narrowing (`src/config-file.ts:25`).
- `dedupePosts` at `src/pipeline-helpers.ts:29` merges duplicates by post id. `mergeSurfaceStamps` at `src/pipeline-helpers.ts:44` unions stamps on the `type|value` composite and keeps the field absent when the union is empty. A post collected by N surfaces arrives with N stamps.
- Existing consumers match stamps on `type`+`value` only. `surfaceLabel` at `src/pipeline-helpers.ts:16` renders identity only. `groupMatchesBySurface` at `src/email.ts:89` places a post in a group when a stamp matches the group surface at `src/email.ts:105`.
- The resolver must look each stamp up in raw `config.surfaces`, keyed `type|value`, and apply per-key fallback to the configured entry. It must not read lists off the stamp payload. Three reasons: stamps never carry lists, config is the authority at judge time, and `groupMatchesBySurface` plus the notify partition at `src/index.ts:506` already join stamps against raw config. The Threads fetcher consumes `resolveSurfaces` output; identity-bearing code consumes raw config. The resolver joins the raw side.
- A stamp naming a surface no longer in config: payload admission checks stamp shape, not membership (agent trace: `src/linkedin-payload.ts`). The lookup misses. The consistent ruling is global fallback, never empty lists and never a throw. Downstream the post still orphans at email time with the stamped-but-unconfigured warning at `src/index.ts:521`. Judge-time fallback and digest-time orphanhood stay separate stages.
- A post with no stamp at all resolves to the top-level lists (FR7). Legacy payload rows predate stamping and admission keeps them valid. Judging them globally preserves today's behavior and seen semantics. They still orphan at email time (`src/email.ts:109` matches nothing) and warn at `src/index.ts:514`. Attribution for judging and attribution for delivery deliberately diverge.

### Judge contract, batching, and slot reassembly (Q3, Q4)
- `judgePosts` at `src/judge.ts:165` takes 11 positional inputs. `keywords` is input 3 at `src/judge.ts:168`. `negativeKeywords` tail-appends as input 11 with default `[]` at `src/judge.ts:176`. The doc comment records the tail-append evolution rule for inputs 10 and 11.
- The sole production caller is `src/index.ts:446`. It maps `config.keywords` at input 3 and `config.negativeKeywords` at input 11, exactly once. No other production call site exists (verified by grep count: one match in `src/index.ts`, one definition in `src/judge.ts`).
- Test harnesses freeze the signature. There are 41 test call sites across the suites (`tests/judge.test.ts:759` names this count; grep verified 29 in `tests/judge.test.ts` and 12 in `tests/judge-rotation.test.ts`). Most pass 4 inputs. Exactly two sites reach input 11. A required new input, a retyped input 3, or an inserted input breaks these sites mechanically.
- Checkpoint decision: new per-surface tasks enter through a 12th optional trailing input. Blank means one global-pair task per candidate, exactly today's behavior. Inputs 3 and 11 demote to the fallback pair. They stay live for unstamped posts and for every legacy caller.
- Resolution sits in the caller, consumption at the top of the frame. `src/index.ts` is the only frame holding full `WatcherConfig`. The resolver expands each candidate into tasks: one per distinct effective pair across its stamps, per-key fallback applied, global pair for unstamped and unconfigured stamps. Grouping then happens inside `judgePosts` before slicing. Per-group repeated calls from `index.ts` are ruled out: each call would recreate rotation state at `src/judge.ts:178`, reset the 180s wait budget, restart the dispatch dial, and fragment health outcomes that `src/index.ts:464` flushes once.
- Distinct-set identity is pair content, not surface identity. Two surfaces resolving to the same pair share one task and one verdict. Email stays per-surface; judging is per-criterion. Array order is part of identity, which is conservative: a reordered list costs one extra call, never a wrong verdict.
- Current batch formation: slice loop at `src/judge.ts:192` cuts `BATCH_SIZE` chunks blind to content. One `RotationState` per frame at `src/judge.ts:178`. Width derives from ceilings at `src/judge.ts:205`. `runPool` joins at `src/judge.ts:220`, with outcomes indexed by batch slot. Drain-then-throw fires after the bulk join at `src/judge.ts:240` and again after fallback at `src/judge.ts:323`.
- Grouping before slicing preserves the invariants. Each group slices into batches of ten under one pair. Batch count becomes the sum over groups of per-group slices. Small groups produce partial batches. A mixed batch is impossible: `judgeBatch` builds one prompt per batch at `src/judge-dispatch.ts:307`.
- The invariant that breaks first is one slot per candidate. Slots size to `candidates.length` at `src/judge.ts:251`. Batch offsets walk candidate order at `src/judge.ts:254`. `fallbackWork` items hold only `{post, slot}` at `src/judge.ts:252`. Assembly zips slots against candidates at `src/judge.ts:340`. Grouped tasks reorder and repeat posts, so offset arithmetic assigns verdicts to the wrong candidates. The repair unit is the task: slots size to tasks, each task carries its pair, batch offsets walk the flattened task list, and a final fold maps task slots back to candidates.
- Fallback budget counts tasks under expansion. The budget opens at `src/judge.ts:287` and claims in input order, so starvation hits the tail. Grouped order makes starvation hit the last group whole. The starved-count warning at `src/judge.ts:329` counts items while saying "post(s)". Design must decide wording and whether group order matters.
- Verdict maps stay per batch. Agent trace: `parseBulkVerdicts` in `src/judge-parse.ts` returns an id-keyed map per response. Duplicate ids across different batches do not collide unless maps merge before slot assignment. They must not merge.

### Prompt contract and the fallback trap (Q5)
- `systemMessage` at `src/judge-prompts.ts:22` is the single source. The base sentence interpolates one keyword list. The veto sentence appends only when negatives are non-empty. An empty veto list returns the byte-identical pre-veto prompt.
- Both builders delegate to it: `buildMessages` at `src/judge-prompts.ts:36` and `buildBulkMessages` at `src/judge-prompts.ts:63`. Each builder call emits one system message. One call carries exactly one pair, by construction.
- The only production callers are the dispatch wrappers. `judgeBatch` builds messages once at `src/judge-dispatch.ts:307`, outside the retry loop. `judgePost` builds its single-post prompt at `src/judge-dispatch.ts:404`. Both wrappers take `keywords` required and `negativeKeywords` defaulted to `[]` at `src/judge-dispatch.ts:293` and `src/judge-dispatch.ts:394`. Account rotation swaps the account mid-loop. It never rebuilds the prompt.
- Each bulk group and each fallback retry must receive its task's pair. Today the fallback worker forwards the frame pair at `src/judge.ts:299`. A fallback item that reverts to the global pair silently reintroduces the frontend-keywords bug on miss paths only: bulk-answered posts judge correctly, parse-missed posts judge against the wrong list, and nothing downstream can tell.
- The `[]` defaults are the trap at every hop. Omitting the veto list compiles fine and deletes the veto sentence. Pair identity must include negatives. Same keywords with different veto lists are two distinct tasks.
- Probe path stays frozen. `scripts/probe-judge.ts:145` calls `buildBulkMessages(ten, config.keywords)` with two inputs. Negatives take the `[]` default. The doc comment at `src/judge-prompts.ts:58` records this as intentional: the probe measures the positive-only prompt the committed ceilings describe. The probe already measures a shorter prompt than production, which passes negatives at `src/index.ts:457`.

### Verdict fan-out: from one verdict per post to per-surface routing (Q6)
- `JudgedPost` at `src/judge.ts:105` holds only `post` and `verdict`. It records neither surface nor list. Slots, fallback writes, and assembly all assume at most one verdict per post.
- The flattening point discards the verdict. `src/index.ts:466` filters relevant and located, then maps to bare `Post[]` at `src/index.ts:468`. `stats.relevantLocated` counts that array at `src/index.ts:469`. From that line on, stamps are the only per-post information left.
- `groupMatchesBySurface` at `src/email.ts:89` places a post into every group whose surface appears in its stamps, with no break. A post stamped A and B lands in both digests. That is correct today under one global list. Under per-surface lists it spills: a post relevant under list A only still enters B's digest, because stamp membership proxies for "this verdict was for this surface" and that proxy breaks.
- Checkpoint decision: each verdict records all sharing surfaces. Sharing means configured surfaces that stamped the post and resolve to the task's effective pair. Two surfaces with identical lists both record, so both digests receive the post from one verdict. Recording one surface starves the twin. Recording the pair instead forces a reverse lookup at email time for the same result.
- Stats split into three quantities today conflated at `src/index.ts:466`: physical posts, per-surface placements, and judged tasks. A post relevant under two lists must count once as a post. `WatcherRun.matches` at `src/index.ts:543` and the judge log at `src/index.ts:472` inherit the definition design chooses.
- Orphan handling stays verdict-aware under the checkpoint decision. Unstamped orphans warn at `src/index.ts:514`. Stamped-but-unconfigured orphans warn at `src/index.ts:521`. Both still persist as seen through `persistJudged` today. Per-task routing must evaluate orphanhood per (post, task), not per post: a post placed via surface A is never an orphan even with a stale second stamp.

### candidateTerms boundary and seen-state (Q7)
- `candidateTerms` has exactly one consumer: the heartbeat near-miss net. `selectCandidates` at `src/heartbeat.ts:73` takes judged posts first, then newest term matches from unchecked posts. `matchesCandidateTerms` at `src/heartbeat.ts:64` is a flat case-insensitive substring test with no surface input.
- Both feeds pass `config.candidateTerms` unchanged: Gate 1 and Gate 2 in `src/index.ts` (Gate 2 read at `src/index.ts:482`). The judge call at `src/index.ts:449` passes only `keywords` and `negativeKeywords`. Splitting `candidateTerms` per surface would shrink the safety net exactly where a surface list is narrowest. It stays global.
- The heartbeat judged segment maps the input list with no dedupe at `src/heartbeat.ts:79`. Today the caller passes `newPosts`, already unique per post. If a refactor fed expanded per-task posts instead, duplicates would burn the candidate cap. The invariant to preserve: the list fed to `selectCandidates` stays deduped per post id.
- Seen-state today is binary per post id. `AppState` at `src/state.ts:22` maps id to first-seen timestamp. `diffNew` at `src/state.ts:207` filters by id only. `persistJudged` at `src/index.ts:562` stamps every judged id. Skipped ids stay unseen and retry next run. Assembly at `src/judge.ts:340` partitions each candidate into exactly one of judged or skipped.
- Per-list expansion breaks that partition. One post can be judged under list A and skipped under list B in the same run. Stamping the whole post buries list B forever within the recency window. Stamping nothing re-judges and may re-email list A next run.
- Checkpoint decision: retry only the missing list. Done lists per post are recorded in the same persist tail that runs after notification (`src/index.ts:485` Gate 2, `src/index.ts:540` match path). Next run expansion emits only pending pairs. A landed relevant pair already emailed does not re-email. Encoding is a design problem: composite keys inside `seenPostIds` would break id-based consumers such as `diffNewIds` at `src/state.ts:217`, which dedupes real post ids. Completion needs a parallel per-post structure with its own migration and pruning rules. This expands scope past the FRD reliability clause, which stated seen-state semantics unchanged. The checkpoint decision overrides that clause for partially judged posts.
- Exhaustion stays all-or-nothing per run. A drain-then-throw at `src/judge.ts:240` discards the run before any email or persist. Landed pairs simply re-judge next run. The pre-existing intra-run caveat is unchanged: if digest A sends and digest B throws, nothing persists and A re-emails next run. Per-list done tracking fixes deferred-group duplicates, not failed-send duplicates.

### PC-leg boundary: same union, disjoint fields (Q8)
- `resolveSurfaces` at `src/config-file.ts:386` resolves Threads surfaces to URLs and throws if a `linkedin` surface reaches it. The caller partitions linkedin surfaces out first. The PC scripts never call it.
- Adding optional keys to the linkedin variant propagates through `LinkedinSurface` automatically and harmlessly. Every consumer reads only `type` and `value`. Partitions predicate on `type` only, in `src/index.ts` and in the PC scripts (agent-traced: `scripts/fetch-linkedin.ts`, `scripts/probe-linkedin.ts`).
- The PC walk searches `surface.value` as the raw query string. It must never read `surface.keywords`. `value` is a LinkedIn search query. `keywords` is hosted judge criteria. Same object, disjoint fields, different consumers.
- `ResolvedSurface` at `src/config-file.ts:25` is a separate interface, not a `Surface` extension. List keys must not be added there. Plumbing lists into resolved surfaces invites exactly the stamp-carries-lists design the resolver ruling rejects.
- Stamps stay bare `{type, value}`. Lists never enter the payload. `PAYLOAD_VERSION` needs no bump because the envelope shape is untouched. Committed config surfaces carry only `type` and `value` today, so every existing surface parses to the identical object and judges identically.

## Code References
- `src/config-file.ts:16-19` — `Surface` union, three variants with no list keys today
- `src/config-file.ts:22` — `LinkedinSurface` extract over the union
- `src/config-file.ts:25-38` — `ResolvedSurface` interface, the dead end for keyword data
- `src/config-file.ts:51-58` — `WatcherConfig` global lists and surfaces array
- `src/config-file.ts:68-79` — closed `ALLOWED_KEYS` top-level set
- `src/config-file.ts:125-128` — top-level list reads in `validateConfig`
- `src/config-file.ts:158-178` — `readStringArray`, errors name file and key only
- `src/config-file.ts:180-220` — `readSurfaces`, pushes bare `{type, value}` at line 220
- `src/config-file.ts:242-258` — `warnDuplicateSurfaces`, the surface-error format precedent
- `src/config-file.ts:368-379` — `readNegativeKeywords`, absent maps to `[]`
- `src/config-file.ts:386-412` — `resolveSurfaces`, throws on linkedin reaching it
- `src/types.ts:14-36` — `Post` with optional `surfaces` stamp at line 28, `JudgeVerdict` at line 33
- `src/pipeline-helpers.ts:16-20` — `surfaceLabel` over raw surfaces
- `src/pipeline-helpers.ts:29-56` — `dedupePosts` and `mergeSurfaceStamps`, conditional-spread idiom at line 53
- `src/judge.ts:105-116` — `JudgedPost` and `JudgeBatchResult` shapes
- `src/judge.ts:165-195` — `judgePosts` signature (11 inputs) and slice loop
- `src/judge.ts:205-233` — pool width derivation and bulk `runPool` join
- `src/judge.ts:239-276` — drain-then-throw and slot reassembly walk
- `src/judge.ts:286-334` — fallback pool, budget, starved-tail warning
- `src/judge.ts:340-352` — assembly into judged and skippedPostIds
- `src/judge.ts:221-232` — bulk worker forwards frame pair into `judgeBatch`
- `src/judge.ts:299-308` — fallback worker forwards frame pair into `judgePost`
- `src/judge-dispatch.ts:293-307` — `judgeBatch`, builds bulk prompt once per batch
- `src/judge-dispatch.ts:352-363` — bulk content handler, parse-miss resolves answered-empty
- `src/judge-dispatch.ts:394-404` — `judgePost` wrapper and single-post prompt build
- `src/judge-prompts.ts:22-29` — `systemMessage`, single source for both builders
- `src/judge-prompts.ts:36-51` — `buildMessages` single-post builder
- `src/judge-prompts.ts:58-80` — `buildBulkMessages` plus the probe contract comment
- `src/judge-parse.ts` — `parseBulkVerdicts`, id-keyed verdict map per bulk response (agent-traced)
- `src/index.ts:446-458` — sole production `judgePosts` caller
- `src/index.ts:464-473` — health flush, matches flatten at line 466, stats assignment
- `src/index.ts:482-492` — Gate 2 heartbeat feed and persist
- `src/index.ts:506-529` — notify partition, grouping call, orphan warnings
- `src/index.ts:532-547` — per-surface digest loop and match-path persist
- `src/index.ts:556-566` — `persistJudged`, stamps every judged id as seen
- `src/email.ts:89-116` — `groupMatchesBySurface`, stamp-based placement and orphans
- `src/heartbeat.ts:62-95` — `matchesCandidateTerms` and `selectCandidates`
- `src/state.ts:20-25` — `AppState` v2, `seenPostIds` id-to-timestamp map
- `src/state.ts:205-228` — `diffNew` and `diffNewIds`, id-only filtering and dedupe
- `src/state.ts:282-305` — `saveState`, gated atomic write of fresh ids
- `src/fetch-threads.ts` — Threads stamp sites and fetch seams (agent-traced)
- `src/linkedin-fetch.ts` — PC walk orchestration and bare stamp site (agent-traced)
- `src/linkedin-payload.ts` — payload admission, stamp shape checks (agent-traced)
- `scripts/probe-judge.ts:142-157` — probe bulk payload from `buildBulkMessages(ten, config.keywords)` at line 145
- `tests/judge.test.ts:759` — suite self-count of 41 `judgePosts` call sites
- `tests/judge.test.ts` — 29 `judgePosts` call sites (grep-verified count)
- `tests/judge-rotation.test.ts` — 12 `judgePosts` call sites (grep-verified count)
- `watcher.config.json` — 28 committed surfaces (17 url, 3 tag, 8 linkedin, counted from the file), top-level `keywords`, `candidateTerms`, `negativeKeywords`

## Integration Points

### Inbound References
- `src/index.ts:446` — sole production caller of `judgePosts`, passes the global pair at inputs 3 and 11
- `src/judge.ts:165` — definition consumed by that caller and by 41 test call sites
- `scripts/probe-judge.ts:145` — probe consumes `buildBulkMessages` directly, bypasses `judgePosts`
- `tests/judge.test.ts:141` — first of 29 positional call sites in that suite (agent-traced line)
- `tests/judge-rotation.test.ts:327` — positional call sites reaching inputs 8 and beyond (agent-traced line)

### Outbound Dependencies
- `src/judge.ts:221` — bulk pool forwards the frame pair into `judgeBatch` per batch
- `src/judge.ts:299` — fallback pool forwards the frame pair into `judgePost` per item
- `src/judge-dispatch.ts:307` — `judgeBatch` renders one `buildBulkMessages` prompt per batch
- `src/judge-dispatch.ts:404` — `judgePost` renders one `buildMessages` prompt per retry
- `src/judge-prompts.ts:22` — `systemMessage` serializes the pair both builders share
- `src/judge-parse.ts` — `parseBulkVerdicts` maps each bulk response by post id (agent-traced)
- `src/email.ts:89` — digest grouping consumes matches after the verdict flatten at `src/index.ts:466`
- `src/heartbeat.ts:73` — near-miss net consumes `candidateTerms`, never judge lists
- `src/state.ts:282` — `saveState` persists judged ids after notification

### Infrastructure Wiring
- `src/config-file.ts:128` — `validateConfig` delegates surfaces to `readSurfaces`; surface keys need no `ALLOWED_KEYS` entry
- `src/config-file.ts:386` — `resolveSurfaces` narrows Threads surfaces for the fetcher only; judge resolution reads raw config
- `src/pipeline-helpers.ts:44` — dedupe merges stamps before the funnel, so one candidate carries every collecting surface
- `src/index.ts:506` — notify surfaces derive from raw config with platform switches applied
- `src/index.ts:464` — one health flush per run expects one tick outcome from one judge frame
- `src/judge.ts:178` — one `RotationState` per frame serves cooldowns, ceilings, dial, and wait budget for all batches
- `state/seen-posts.json` — committed seen file (hosted writer: watch job commit-back); per-list done tracking changes this file's shape
- `state/judge-ceilings.json` — probe-measured ceilings the judge frame reads; prompt-length variance stays unmeasured by design ruling

## Architecture Insights
- One identity everywhere: the `type|value` composite keys duplicate warning, stamp merging, email grouping, and the proposed resolver map. Lists attach to the configured side of that identity. Stamps carry only the key half.
- Conditional omission is the recurring idiom under `exactOptionalPropertyTypes`. `mergeSurfaceStamps` at `src/pipeline-helpers.ts:53` already solves absent-versus-present for stamps. Surface list reads need the same pattern per key.
- Raw config versus resolved surfaces is an established split. Identity-bearing consumers (startup labels, linkedin partition, notify groups, now the resolver) read raw `config.surfaces`. Only the Threads fetcher reads `resolveSurfaces` output.
- The judge core is single-pair by construction at every layer: signature, closure, batch prompt, fallback prompt, verdict map, slot. Per-surface behavior comes from which pair each task carries, never from a mixed prompt. Dispatch and prompt layers need no signature change.
- The break surface is `src/judge.ts:251` through `src/judge.ts:351`: slots, fallback items, assembly, and the starved warning all assume one slot per candidate. Everything between state creation and the pools is reused as-is inside one frame.
- Fallback is the dangerous seam. A wrong-pair fallback verdict feeds the same attribution-blind `JudgedPost` and stamp grouping then broadcasts it to every stamped surface. Task pairs must ride fallback items, and verdicts must record sharing surfaces.
- Judge-time attribution and delivery-time attribution diverge by design for unstamped and removed surfaces: global lists at judge time, orphan at email time. The two distinct orphan warnings at `src/index.ts:514` encode that split already.
- Byte-identical default is a tested contract. Surfaces declaring nothing must reproduce today's prompt exactly, pinned by hand-written literals in the precedent seam, never derived from `systemMessage` itself.

## Precedents & Lessons
6 similar past changes analyzed.

### Precedent: Email-per-surface shipped grouping only, keywords stayed global
**Commit(s)**: `a910163` — "Send one email per surface" (2026-11-09); `8f5672d` — PR #16 merge (2026-11-09); `5af43d7` — workflow artifacts (2026-11-09)
**Blast radius**: 14 files across 4 layers
  config/types — `src/config-file.ts`, `src/types.ts` gained the `Post.surfaces` stamp
  pipeline — `src/index.ts` dedupe union-merge and notify loop, fetcher stamp sites, payload admission
  notify — `src/email.ts` per-surface family replaced the combined digest
  tests — 5 suites rewritten or extended

**Follow-up fixes**:
- `197d6b9` — "Name the stale PC loop in the no-stamp orphan warning" (2026-11-09) — no-stamp rows came from old PC code, not removed surfaces
- `b54f963` — one Gmail transport per run (2026-11-10) — per-surface sends multiplied transports first
- `286abbb` operator flip reddened base through a committed-config pin at `tests/config-file.test.ts:43-50`

**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — keywords stayed global deliberately; duplicates ride every matching surface
- `.rpiv/artifacts/designs/2026-11-09_12-36-00_email-per-surface.md` — orphan still marked seen (D3); dedupe builds fresh arrays (D5)

**Takeaway**: The stamp inverts here. Email grouped one verdict into N digests. Per-surface lists need N verdicts per post feeding the right digests, with no-stamp, removed-surface, and platform-disabled as three distinct policies already in code.

### Precedent: negativeKeywords judge seam is the config-to-prompt template
**Commit(s)**: `cabd1ba` — "Add negativeKeywords veto list to the judge" (2026-11-09); `5da51b4` — config side (2026-11-09)
**Blast radius**: 7 files across 3 layers
  config — `src/config-file.ts` validator with absent-to-empty normalization
  judge — single `systemMessage` helper replaced duplicated literals
  pipeline — exactly one production pass-through in `src/index.ts`

**Follow-up fixes**:
- `7a32990` (2026-11-09) — validation amendment records probe divergence: the probe still calls `buildBulkMessages(ten, CONFIG.keywords)` with no negatives, so its prompt permanently differs from production
- Agent report claimed `8ca5455` folded judge inputs into an options object the next day. Live code contradicts this: `judgePosts` still takes 11 positional inputs at `src/judge.ts:165`, verified by direct read. Treat the options-object claim as falsified for this signature.

**Lessons from docs**:
- `.rpiv/artifacts/designs/2026-11-09_11-53-17_negative-keywords-judge-seam.md` — empty list keeps the prompt byte-identical; pin uses a hand-written literal, never the helper under test

**Takeaway**: Copy the seam shape (validator, single helper, byte-identical pin). Entry differs by checkpoint decision: a 12th optional input, not a mid-signature addition. Expect the probe divergence to recur with per-surface prompt lengths.

### Precedent: Judge bulk batching, worker pool, and rotation
**Commit(s)**: `e316cb5` bulk judging (2026-10-26); `1d4faed` bounded pool (2026-10-26); `869feed` account rotation (2026-10-26); `1a61bf9` per-batch rotation with cooldown park (2026-10-28); `522395a` and `299401c` ceiling spread (2026-11-06)
**Blast radius**: judge, index, email, types, config, probe across the five commits
  judge — batch split, input-order reassembly, per-batch rotation and ceilings
  pipeline/notify — `src/index.ts` wiring, degraded lines on digests

**Follow-up fixes**:
- `fda50c2` (2026-10-26) — unanswered batches defer whole instead of failing or disappearing
- `7cc7250` (2026-10-27) — concurrency dropped to the probe reading; wider bursts trip the endpoint limiter
- `2338274` (2026-11-09) — rewound dispatchers park on the free release queue; the prior shape exited 1 eleven consecutive runs
- `d8760ff` (2026-11-16) — probe gate demanded the answer envelope; a lax check had inflated committed ceilings for 8h

**Lessons from docs**:
- Each bulk call carries exactly one system message. Heterogeneous batches need regrouping before dispatch, never after.
- Committed ceilings are only as honest as the probe gate that measured them.

**Takeaway**: Group by effective pair before slicing. Preserve defer-unanswered, park behavior, and drain-then-throw per group inside the single frame.

### Precedent: Judge module splits moved prompts and dispatch out of judge.ts
**Commit(s)**: `0cc8f3f` dispatch seam extraction (2026-11-10); `f93bfb4` prompts extraction N042a (2026-11-14); `44dafd7` facade removal (2026-11-16); `60271da` internals refactor (2026-11-19)
**Blast radius**: judge layer moves with import sites re-pointed in the same commits
  prompts — `src/judge-prompts.ts` owns `systemMessage` and both builders
  dispatch — `src/judge-dispatch.ts` owns the retry loop and both wrappers
  orchestration — `src/judge.ts` keeps batch split, pools, reassembly, drain-then-throw

**Follow-up fixes**:
- `44dafd7` removed re-export facades `f93bfb4` had left, re-pointing all import sites in one commit
- `0badab4` N060 cuts (2026-11-14) — dispatch had re-grown within days of extraction

**Takeaway**: Per-surface grouping belongs in the `judge.ts` batch split. List rendering stays in `systemMessage`. Dispatch stays untouched. Do not reintroduce facade re-exports.

### Precedent: Config-file key additions follow one template
**Commit(s)**: `b050436` JSON config source of truth (2026-10-25); `d8fc15b` reasoningEffort knob (2026-10-27); `de0ad53` platforms switch (2026-11-09); `22a6324` linkedin surface count rule (2026-11-16); `fe3325e` wake band (2026-11-17)
**Blast radius**: config reader, index pass-through, tests, committed config, docs
  config — closed keys, fail-visible errors naming file and key, no silent defaults
  pipeline — one pass-through per key, platform gating hosted-side only where ruled

**Follow-up fixes**:
- `22a6324` replaced an exact surface cap with any-count-at-least-one; count-style errors naming file and count are the incumbent shape
- Committed-config value pins reddened base twice (`286abbb` precedence case from the email precedent)

**Lessons from docs**:
- `d8fc15b` is the cited template: closed key set, typed field, validator, docs row, one pass-through, test matrix
- `fe3325e` — a validation rule can bind one side only while other consumers stay green

**Takeaway**: Surface-level keys need no top-level key entry. Errors must name file, surface, and key. Tests assert resolved shape and fallback, never committed operator values.

### Precedent: Heartbeat near-miss net stays run-level and global
**Commit(s)**: `67a9bd2` no-match heartbeat (2026-10-25); `8a8c0a0` candidate-term normalization (2026-10-30); `e316cb5` bulk-flow rewiring (2026-10-26)
**Blast radius**: 7 files for the heartbeat landing
  notify — `src/heartbeat.ts` net, Gate 1 and Gate 2 feeds in `src/index.ts`

**Follow-up fixes**:
- `8a8c0a0` (5 days later) — term matching was case and whitespace sensitive until normalized; validation rejects blanks but does not normalize case for other consumers

**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — heartbeat stays one combined email; per-surface heartbeats would multiply quiet-run mail

**Takeaway**: `candidateTerms` stays global. Per-surface judge lists must not leak into the net, and prompt-visible strings are quoted as configured.

### Composite Lessons
- Probe and ceilings divergence recurs (`7a32990`, `d8760ff`): the probe measures a shorter prompt than production since negatives shipped. Per-surface lists add prompt-length variance. Rule on it explicitly in design; do not let it stay implicit.
- One post with many verdicts breaks the single-verdict pipeline (`a910163`): matches become (post, surface) pairs. Seen-marking, grouping, stats, and the relevant-false-for-one-list case must be designed together.
- Batch homogeneity and dispatch semantics are fragile (`fda50c2`, `7cc7250`, `2338274`): regroup before dispatch and keep defer, park, and exhaustion accounting inside one frame.
- Byte-identical default is a tested contract: undeclared surfaces reproduce today's prompt exactly, pinned by hand-written literal. The accepted hazard carries over: an empty surface `keywords` list silently falls back to global.
- New config fields break typed literals and invite value pins (`cabd1ba` validation, `286abbb`): grep every `WatcherConfig` and `Surface` literal. Assert shape and fallback, not committed values.
- Docs drift follows config keys (`negativeKeywords` missed operator docs, N070): ship the config docs row in the same change.
- Precedent claims need live-code checks: the reported options-object refactor does not match the 11-input signature read at `src/judge.ts:165`.

## Historical Context (from `.rpiv/artifacts/`)
- `.rpiv/artifacts/discover/2026-12-09_07-09-12_per-surface-keyword-config.md` — FRD for this feature, with all decisions resolved
- `.rpiv/artifacts/discover/2026-11-09_10-57-55_email-per-surface.md` — prior FRD that deliberately kept keywords global
- `.rpiv/artifacts/designs/2026-11-09_11-53-17_negative-keywords-judge-seam.md` — veto-list seam design, the template precedent
- `.rpiv/artifacts/designs/2026-11-09_12-36-00_email-per-surface.md` — per-surface email design, orphan and dedupe rulings
- `.rpiv/artifacts/validation/2026-11-09_17-06-39_email-per-surface.md` — validation record with committed-config pin brittleness
- `.rpiv/artifacts/validation/2026-11-09_14-01-49_negative-keywords-judge-seam.md` — validation record with probe-divergence acceptance

## Developer Context
**Q (discover: Join key: the existing Post.surfaces stamp): Pre-resolved from codebase evidence — posts already carry which surfaces collected them (`Post.surfaces`, `src/types.ts:47-52`). Use that existing stamp as the join key for per-surface keywords, or change it as part of this work?**
A: Keep the stamp

**Q (discover: Reverse the prior "Keywords stay global" decision): A prior FRD deliberately kept keywords global. This feature reverses that decision. Confirm the reversal is intended?**
A: Yes, reverse it

**Q (discover: candidateTerms stays global): Should candidateTerms also be per surface, or should only the two lists the AI judge uses go per surface?**
A: Keep it global

**Q (discover: Config shape: inline keys on the surface object): How should a surface declare its own keyword lists in `watcher.config.json`?**
A: Inline keys

**Q (discover: Fallback rule: global lists, per key): When a surface declares no keywords of its own, what does the judge use for that surface's posts?**
A: Global fallback

**Q (discover: Overlap rule: per-surface verdicts): A post collected by two surfaces with different lists — how does the judge handle it?**
A: Per-surface verdicts

**Q (discover: Empty surface-level list means fallback): What happens when a surface declares an empty list, e.g. `"keywords": []`?**
A: Empty means fallback

**Q (`src/index.ts:562`): `persistJudged` stamps every judged post id as seen, and `src/judge.ts:340` gives a post one slot. If list A for a post lands and list B defers, what should seen-state do?**
A: Retry only missing list. Done lists per post are tracked. Only pending pairs re-judge and re-email next run. Plain form confirmed by developer after an example walkthrough.

**Q (`src/judge.ts:165`): `judgePosts` takes 11 positional inputs and 41 test call sites use them as-is. How should per-surface lists enter?**
A: Add a 12th optional trailing input. Blank means today's global pair, so legacy callers and tests stay unchanged. Plain form ("add a 12th box") confirmed by developer.

**Q (`src/judge.ts:105`): `JudgedPost` holds only post and verdict, and the verdict is discarded at `src/index.ts:466`. What should each verdict remember?**
A: Record all sharing surfaces. Each verdict records every configured surface that stamped the post and shares the task's effective pair. Email routing uses that record.

## Related Research
- None recorded in this session. Prior research artifacts exist under `.rpiv/artifacts/research/` for adjacent judge work; the design stage should sweep them before planning.

## Open Questions
- Probe ceilings ruling (carried from FRD Suggested Follow-ups, deferred to design): keep measuring the global positive-only prompt at `scripts/probe-judge.ts:145`, or also measure a longest-list prompt? Production already outgrows the measured prompt since negatives shipped.
- Per-list done tracking encoding: what shape records done lists per post in `state/seen-posts.json`, how does v2 migrate, how does pruning treat pending pairs, and do id-based consumers (`diffNew` at `src/state.ts:207`, `diffNewIds` at `src/state.ts:217`) stay untouched?
- Stats definitions under per-task judging: `relevantLocated` at `src/index.ts:469` counts posts, placements, or verdicts? `skipped` counts posts or pending pairs? Funnel arithmetic at `src/index.ts:470` must sum again.
- Task slot fold rules: when one candidate's tasks partially land, what enters `judged`, what enters `skippedPostIds`, and what does the 12th input carry for direct callers who pass per-post lists without surfaces?
- Fallback starvation order: grouped claiming starves the last group whole (`src/judge.ts:286`). Does design order groups, accept tail-group starvation, or change the claim order?
- Duplicate configured surfaces with different lists: load warns at `src/config-file.ts:242` and email collapses groups at `src/email.ts:93`. Which entry's lists win in the resolver map?
- Removed-surface and unstamped stamps resolve to global lists at judge time (ruling in Detailed Findings). Confirm no warning is owed at judge time, since warnings exist only at email time today (`src/index.ts:514`).
- `candidateTerms` deletion (FRD Suggested Follow-up, out of scope this round): removing it also removes the heartbeat near-miss section at `src/heartbeat.ts:73`.
