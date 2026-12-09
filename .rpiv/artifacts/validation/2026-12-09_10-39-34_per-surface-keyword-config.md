---
template_version: 1
date: 2026-12-09T10:39:34+0700
author: Yogiswara Utama
commit: 716f9d5
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Validation of Per-surface keyword config for the judge"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-09_10-22-02_per-surface-keyword-config.md"
tags: [validation, judge, config, surfaces, keywords, state]
last_updated: 2026-12-09T10:39:34+0700
---

## Validation Report: Per-surface keyword config for the judge

Base: `HEAD 716f9d5`. The implementation is uncommitted. No `--goal`, `--baseline`, `--scope`, or `--acceptance` flag was supplied. The plan carries no `risks:` array. No scope-quarantine manifest exists (`.rpiv/artifacts/verdicts/scope-quarantine__*.json`: none).

### Implementation Status

- ✓ Phase 1: Config + resolver foundation — Fully implemented
- ✓ Phase 2: Seen-state v3 judgedPairs — Fully implemented
- ✓ Phase 3: Judge frame per-task judging — Fully implemented
- ✓ Phase 4: Pipeline wiring and per-verdict email routing — Fully implemented
- ✓ Phase 5: Docs and terminal gates — Fully implemented

### Automated Verification Results

- ✓ Phase 1 scoped tests: `npx tsx --test tests/config-file.test.ts tests/judge-tasks.test.ts` — exit 0; `ℹ pass 75`; `ℹ fail 0`
- ✓ Phase 2 scoped tests: `npx tsx --test tests/state.test.ts` — exit 0; `ℹ pass 41`; `ℹ fail 0`
- ✓ Phase 3 scoped tests: `npx tsx --test tests/judge.test.ts tests/judge-rotation.test.ts` — exit 0; `ℹ pass 101`; `ℹ fail 0`
- ✓ Phase 4 scoped tests: `npx tsx --test tests/index.test.ts tests/email.test.ts` — exit 0; `ℹ pass 83`; `ℹ fail 0`
- ✓ Type checking: `npm run typecheck` — exit 0 (run once; the plan repeats it per phase)
- ✓ Lint: `npm run lint` — exit 0; `Checked 87 files`
- ✓ Unused-export check: `npm run knip` — exit 0
- ✓ Full suite: `npm test` — exit 0; `ℹ tests 752`; `ℹ pass 752`; `ℹ fail 0`
- ✓ PC leg greps: `judge-tasks` and `judgedPairs` in `scripts/ src/linkedin-fetch.ts src/linkedin-walk.ts src/linkedin-context.ts` — no hits
- ✓ Dispatch grep: `surfaces` in `src/judge-dispatch.ts src/judge-prompts.ts` — no hits
- ✓ Docs greps: `judge-tasks` in `AGENTS.md` — 1 hit at `AGENTS.md:150`; `unsupported schema version: 3` in `README.md` — exactly 1 hit at `README.md:124`
- ✓ No regressions detected

### Code Review Findings

#### Matches Plan:

- `src/judge-tasks.ts:37-39` — `pairKey` is the exact JSON of `[keywords, negativeKeywords]`
- `src/judge-tasks.ts:68-114` — `resolveJudgeTasks` matches the plan (graph search returns this one function after reindex)
- `src/judge-tasks.ts:123-139` — `pendingJudgeTasks` matches the plan, legacy global-pair rule included
- `watcher.config.json` diff — only `graphic indonesia` and `design jakarta` gain the design keyword list
- `src/judge.ts:216` — one `const state: RotationState` construction (count 1); drain-then-throw references remain at `src/judge.ts:160`, `src/judge.ts:199`, `src/judge.ts:358`
- `src/index.ts:472-484` — `pendingTasks` is the 12th `judgePosts` argument
- `src/index.ts:521` heartbeat await before `src/index.ts:524` `persistJudged`; match notify block `src/index.ts:544-578` before `src/index.ts:579` `persistJudged` — notify-before-persist holds on both paths
- `src/index.ts:556` (no surface stamp) and `src/index.ts:562` (no configured surface) — warning strings byte-identical to `HEAD` (`src/index.ts:517`, `src/index.ts:523` at base); the two D9 warnings stay distinct
- `src/state.ts` diff — no added or removed line names `diffNew`; `diffNew` and `diffNewIds` bodies are unchanged
- `tests/fetch-linkedin.test.ts` diff — one fixture line gains `judgedPairs: {}`
- `tests/index.test.ts:379` — stored version pin reads `CURRENT_STATE_VERSION`; `judgedPairs` seeds present (9 hits)
- Untouched by diff: `src/judge-dispatch.ts`, `src/judge-prompts.ts`, `scripts/`, `src/linkedin-fetch.ts`, `src/linkedin-walk.ts`, `src/linkedin-context.ts`, `tests/commit-state-rebase.test.ts`, `src/types.ts` (no `ResolvedSurface` hit in the full diff)

#### Deviations from Plan:

None — implementation is a faithful realization of the plan.

#### Pattern Conformance:

- ✓ `src/judge-tasks.ts` follows the `src/judge-parse.ts` shape: module contract doc block, type-only imports, pure functions, `readonly` types, no runtime imports beyond types

### Manual Testing Required:

Performed by the validator (offline). All items pass.

1. Phase 1 config diff:
   - [x] Only the `graphic indonesia` and `design jakarta` entries change in `watcher.config.json`; all other surfaces are byte-identical
2. Phase 2 state fixtures and migration:
   - [x] `tests/fetch-linkedin.test.ts` change is fixture-only (required `judgedPairs: {}` field); `tests/index.test.ts` carries the `judgedPairs` seeds and the `CURRENT_STATE_VERSION` pin (`tests/index.test.ts:379`), as the plan merged-resolves for Phase 4; raw v2 seeds in `tests/commit-state-rebase.test.ts` are untouched (empty diff)
   - [x] `diffNew` and `diffNewIds` bodies unchanged (no +/- diff line names `diffNew`)
   - [x] Offline probe: a v1 file with array ids and a v2 file with a record both load as version 3 with `judgedPairs` equal to `{}` (`PASS v1 (array ids) migrates to judgedPairs {}`; `PASS v2 migrates to judgedPairs {}`; `v1 version=3`, `v2 version=3`)
3. Phase 3 judge frame:
   - [x] `src/judge-dispatch.ts` and `src/judge-prompts.ts` diffs are empty
   - [x] Single `RotationState` construction at `src/judge.ts:216`; both drain-then-throw points serve all task groups (references at `src/judge.ts:160` and `src/judge.ts:199`)
4. Phase 4 pipeline wiring:
   - [x] Notify-before-persist holds on both paths (`src/index.ts:521` before `:524`; `src/index.ts:544-578` before `:579`); `pendingTasks` is the 12th `judgePosts` input (`src/index.ts:472-484`)
   - [x] Orphan warning strings are unchanged from `HEAD`; unstamped verdicts (`src/index.ts:556`) and stamped-but-unconfigured verdicts (`src/index.ts:562`) still warn distinctly
5. Phase 5 docs:
   - [x] Full-file diffs of `README.md` and `AGENTS.md` contain only planned lines (the five slices share one uncommitted tree, so a slice-only diff cannot be isolated; the whole-file diffs were reviewed instead)
   - [x] README fallback wording is per-key: an absent or empty surface list uses the top-level list for that key only; the rollback note says past v3 with a same-commit `state/seen-posts.json` revert (`README.md:124`)
   - [x] AGENTS.md architecture lines name `src/judge-tasks.ts` (`AGENTS.md:150`), state schema v3 with `judgedPairs`, and the per-surface config keys; no other AGENTS.md section changes
6. Desired-end-state probe (offline, resolver level):
   - [x] A post stamped `design jakarta` and `tag/hiring` yields two tasks: the design pair sharing `[design jakarta]` and the global pair sharing `[tag/hiring]`; the design task falls back per-key to the global `negativeKeywords`
   - [x] An unstamped post yields one global-pair task with no sharing surfaces
   - [x] A legacy seen post counts as done for the global pair only; the custom pair stays pending
   - [x] Probe note: the first probe run used a wrong v1 fixture shape and failed with `state: seenPostIds must be an array`; the corrected probe (array ids for v1) passes. The defect was in the probe fixture, not in shipped code

### Recommendations:

- Ready to commit — implementation is complete and validated.
- No live watcher run was executed (offline validation only). The first scheduled run is the live check for the judge and email paths.
