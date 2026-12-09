---
date: 2026-12-09T10:40:12+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validate and fix TECH_DEBT_AUDIT findings"
tags: [intent, frd, tech-debt, glints]
status: ready
last_updated: 2026-12-09T10:40:12+0700
last_updated_by: Yogiswara Utama
---

# FRD: Validate and fix TECH_DEBT_AUDIT findings

## Summary
Validate each finding in `TECH_DEBT_AUDIT.md` against the live code. Then fix all 16 table findings (F001–F009, F011, F013–F018). Do the quick fixes first. Land one shared atomic-write helper before the fixes that use it. Keep runtime behavior unchanged except where a finding fixes a real fault.

## Problem & Intent
Developer framing, verbatim: the intent answer was "Maintainer". The task input was: "validate and fix all the techdebt reported in TECH_DEBT_AUDIT.md". The maintainer feels the debt cost during code changes. The audit reports 0 Critical, 1 High, 6 Medium, 9 Low findings. No rewrite is recommended. A probe on 2026-12-09 confirmed the core claims in code (see References). One measure differs: `tests/index.test.ts` counts 1870 lines in this worktree, the audit says 2023 lines.

## Goals
- Confirm or correct every audit finding with live `file:line` evidence before a fix lands.
- Fix all 16 table findings. Sequence the work so each slice passes gates alone.
- Remove the duplicated logic in the two capture sinks, the seven atomic-write sites, and the three response-listener wirings.
- Give the paired judge constant one source. Give lint, format, and test globs one guard against silent drift.
- Return loose git objects under the 150 MiB N043 trigger. Record the gc date in the policy.

## Non-Goals
- No rewrite of the pipeline. The audit recommends none.
- No fix work for F010, F012, F019, or F021. They stay open questions.
- No scheduled `git gc`. The N043 no-schedule rule stays.
- No `git gc` from this worktree. The object store is shared across worktrees.
- No log-level system, no coverage metric, no fourth platform.

## Functional Requirements
1. The fix set SHALL validate each finding first. Evidence is a live `file:line`, a command output, or a measured size. A finding with no evidence stays open and gets no code change.
2. F001: The operator SHALL run `git gc --aggressive` from a full clone, never from this worktree. The operator SHALL then run `git count-objects -v` and confirm loose size is under 150 MiB. The operator SHALL record the gc date in the N043 policy in `.rpiv/guidance/architecture.md`.
3. F004: The fix set SHALL run `npm audit fix`. The critical `cross-spawn` advisory (dev-only path: lint-staged → execa → cross-spawn@7.0.6) SHALL leave the tree or reach a fixed version. No production code changes for this item.
4. F018: The fix set SHALL add `madge` and `depcheck` as pinned devDependencies. CI or a documented command SHALL run both checks. The knip gate stays.
5. F006: The fix set SHALL move `HARD_FAIL_TICKS_TO_CAP` to `src/judge-shared.ts` as the single source. `src/judge-health.ts` and `src/judge-rotation.ts` SHALL import it. The local twin `HEALTH_CAP_STREAK` (`src/judge-rotation.ts:68`) SHALL be deleted. Research SHALL check the zero-runtime-import identity of `judge-rotation.ts` before design locks this shape.
6. F008: The fix set SHALL derive the lint scope and the format scope from one source, or add a test that compares the two lists in `package.json:13` and `package.json:15`. The format list omission of `scripts/hooks` SHALL be corrected or covered by the guard.
7. F009: The test command SHALL use a recursive glob, or a guard test SHALL list test files and fail when a test file does not run. A test in a subdirectory must never look like a pass.
8. F013: `src/judge-parse.ts:31` and `src/judge-parse.ts:86` SHALL validate the `JSON.parse` result with a type guard before the `as` cast. The cast SHALL stay only after the guard passes.
9. F005: The fix set SHALL add `writeTextAtomic(path, text, nowMs)` beside `stateTempPath` in `src/state.ts:237`. The helper SHALL own mkdir, temp write, rename, and temp cleanup. Writers SHALL migrate one at a time: `judge-ceilings.ts`, `judge-health.ts:314`, `glints-leg.ts:142`, `linkedin-payload.ts:131`, `linkedin-capture.ts:198`, `glints-capture.ts:224`, and the state writer at `src/state.ts:256`. Each migration SHALL delete the repeated boilerplate.
10. F011: `upsertDotEnvLine` (`src/env-file.ts:101`) SHALL write `.env` through the F005 helper. A crash mid-write must not leave a partial `.env`. This item SHALL land after F005.
11. F002: The fix set SHALL extract one capture core (`src/capture-core.ts` or equivalent) with session stamp, retention prune, size bound, and atomic record write. Prefix, schema version, and record kind SHALL be parameters. `src/linkedin-capture.ts` and `src/glints-capture.ts` SHALL keep only thin record builders and public wrappers. The duplicated constants at `linkedin-capture.ts:48,67,70` and `glints-capture.ts:83,95,98` SHALL exist once. This item SHALL land after F005.
12. F015: The test set SHALL add one direct test for `src/linkedin-walk.ts` with a staged page double. The test set SHALL add one direct pick test for `src/judge-shared.ts`. No test file imports either module today (probe: no match in `tests/`).
13. F017: The walk code SHALL extract one small response-listener attach helper per walk shape. Sites: `src/fetch-threads.ts:169`, `src/linkedin-context.ts:166`, `src/linkedin-walk.ts:183`, `src/glints-walk.ts:404`. Timing logic stays in the walks.
14. F016: The replay scripts SHALL share one session-walk skeleton (session listing and schema checks). `scripts/replay-linkedin.ts` and `scripts/replay-glints.ts` SHALL each keep only their parser call.
15. F003: The fix set SHALL extract the fetch-arm dispatch from `runWatcher` (`src/index.ts:250`, about 372 lines, 24 imports) into one helper. Gate order stays in `runWatcher`. No behavior change.
16. F014: The test set SHALL split `tests/index.test.ts` by gate: parked, heartbeat, digest, exhaustion. Shared doubles SHALL move to one helper module.
17. F007: The doc set SHALL keep one source of truth per topic (pipeline stages, state files, commands). Restatements in `README.md`, `AGENTS.md`, and `.rpiv/guidance/` SHALL become links to that source. This item lands last with F003 and F014.

## Non-Functional Requirements
- **Performance**: No specific constraint. Refactors must not add per-tick I/O on hot paths.
- **Security**: F004 removes the one critical advisory. No new runtime dependency. `madge` and `depcheck` are devDependencies only.
- **UX / Accessibility**: No user-facing change. Console log strings are a grep contract for Actions logs and tests pin several strings. Keep the strings.
- **Reliability**: Fail-visible stays. Atomic writes stay. Each slice passes the gates alone before the next slice starts. Research and design must not break the `judge-rotation.ts` zero-runtime-import identity without a recorded decision (see FR-5).

## Constraints & Assumptions
- Branch: `ukind/feature/add-support-for-glints` at commit `4eda9a7`. Node >= 22, ESM, strict TypeScript flags on.
- This worktree shares one git object store with sibling worktrees. `git gc` here puts other worktrees at risk.
- Tests stay offline: `node:test` via `tsx`, mock transports, fixtures under `tests/fixture/`.
- Assumption: the audit gate baseline is reproducible. Audit states typecheck pass, lint pass (102 files), knip clean, `npm test` 919 pass / 0 fail. Each slice must re-prove this state.
- Assumption: `seen-posts.json` measures 5,726,038 bytes (probe, this worktree), which matches the audit 5.5 MB claim. Loose-object size (~826 MB) was not re-measured in this probe.

## Acceptance Criteria
- [ ] `npm run typecheck` exits 0 after every slice.
- [ ] `npm run lint` exits 0 after every slice.
- [ ] `npm test` exits 0 after every slice, with pass count at or above the 919 baseline plus new tests added by F006, F008, F009, F015.
- [ ] `npm run knip` exits 0 at the end. No unused export from the capture-core or helper extraction remains.
- [ ] `npm audit` shows no critical advisory from the lint-staged tree. `cross-spawn` is gone or at a fixed version.
- [ ] `npx madge --circular src` (or the pinned form) reports no cycles. `npx depcheck` reports no unused dependency.
- [ ] `rg -n "HEALTH_CAP_STREAK" src` returns no match. `rg -n "HARD_FAIL_TICKS_TO_CAP" src/judge-rotation.ts` shows an import, not a local constant.
- [ ] `rg -n "CAPTURE_KEEP_SESSIONS|CAPTURE_MAX_BODY_BYTES" src` shows one definition site.
- [ ] A test file under a `tests/` subdirectory runs under `npm test` (F009 proof).
- [ ] Operator step done: `git count-objects -v` from the full clone shows loose size under 150 MiB, and the N043 policy records the gc date.

## Recommended Approach
Land the fixes in audit order, quick wins first: F004 and F018 (package work), then F006, F008, F009, F013, then the F005 atomic-write helper, then F011 and the F002 capture core on top of it, then F015, F017, F016, and last the large refactors F003, F014, F007. F001 is a manual operator step in parallel. Each slice runs typecheck, lint, and tests before the next slice starts.

## Decisions

### Intent owner
**Question**: What problem are you solving and who hits it?
**Recommended**: n/a — `intent` question
**Chosen**: Maintainer
**Rationale**: The maintainer feels the debt cost during code changes (verbatim answer: "Maintainer").

### Scope: all findings
**Question**: Probe confirms most findings in code. Should the FRD cover all findings, or only the quick wins first?
**Recommended**: All findings (Recommended)
**Chosen**: All findings (Recommended)
**Rationale**: Input asked to validate and fix all reported debt. Large refactors sequence last instead of dropping out.

### F006 single source for the paired constant
**Question**: F006: judge-rotation.ts keeps a local twin of HARD_FAIL_TICKS_TO_CAP with no guard test. How should the FRD fix it?
**Recommended**: Guard test only (Recommended)
**Chosen**: Move the constant
**Rationale**: Developer picked one source of truth over a guard test. Evidence: twin at `src/judge-rotation.ts:68`, source at `src/judge-health.ts:47`.

### F001 git gc as operator step
**Question**: F001: the audit says run git gc --aggressive from a full clone, never from this worktree. How should the FRD treat it?
**Recommended**: Operator step (Recommended)
**Chosen**: Operator step (Recommended)
**Rationale**: Worktree shares the object store. Evidence: `state/seen-posts.json` is 5,726,038 bytes and changed in 3628 commits (audit F001).

### Acceptance gates per slice
**Question**: What proves each fix is done?
**Recommended**: Gates per slice (Recommended)
**Chosen**: Gates per slice (Recommended)
**Rationale**: A failing gate then names the slice that broke it, not the whole fix set.

### Audit open questions out of scope
**Question**: The audit removed or moved 4 items (F010 coverage, F012 log levels, F019 parser cost, F021 fourth platform). Include them now?
**Recommended**: Out of scope (Recommended); advisor recommended the same
**Chosen**: Accept advisor (Recommended)
**Rationale**: Developer delegated to the advisor, then accepted its pick. F019 needs a measurement before it can be rated debt. F021 is speculative.

### Order of work
**Question**: In what order should the fixes land?
**Recommended**: Quick wins first (Recommended), advisor refined the dependencies
**Chosen**: Accept advisor (Recommended)
**Rationale**: Developer delegated to the advisor, then accepted its pick. Forced order: F005 before F011 and before F002; F004 and F018 early; F003, F007, F014 last.

### Pin madge and depcheck
**Question**: madge and depcheck are not installed (F018). Pin them, or keep knip only?
**Recommended**: Pin both tools (Recommended)
**Chosen**: Pin both tools (Recommended)
**Rationale**: Repeatable cycle and unused-dependency checks beat ad hoc npx runs.

## Open Questions
- F010: No coverage metric exists (`package.json:11`). Is the absence a decision or an omission?
- F012: Console logging has no levels (`src/index.ts:379`). Does any consumer parse log lines besides a human?
- F019: Parser row-parsing cost at `src/linkedin-parser.ts:141` has no measurement. Measure parse time per tick before rating it debt.
- F021: Platform wiring spreads across five sites (`src/config-file.ts:423`). Is a fourth platform planned?
- F001 maintainer check: has a gc run happened since the N043 policy? If gc ran in this clone, the loose-size finding shrinks.

## References
- `TECH_DEBT_AUDIT.md` (input, read in full; 16 table findings F001–F009, F011, F013–F018)
- Probe evidence, 2026-12-09: `HARD_FAIL_TICKS_TO_CAP` at `src/judge-health.ts:47`, twin `HEALTH_CAP_STREAK = 2` at `src/judge-rotation.ts:68`; `stateTempPath` writers at `src/state.ts:256`, `src/judge-health.ts:314`, `src/judge-ceilings.ts:136`, `src/glints-leg.ts:142`, `src/linkedin-payload.ts:131`, `src/linkedin-capture.ts:198`, `src/glints-capture.ts:224`; duplicated capture constants at `src/linkedin-capture.ts:48,67,70` and `src/glints-capture.ts:83,95,98`; direct `.env` write at `src/env-file.ts:101`; `as` casts at `src/judge-parse.ts:31,86`; test glob at `package.json:11`, lint at `package.json:13`, format at `package.json:15`; `runWatcher` at `src/index.ts:250` with 24 imports; listener sites at `src/fetch-threads.ts:169`, `src/linkedin-context.ts:166`, `src/linkedin-walk.ts:183`, `src/glints-walk.ts:404`; no direct test imports of `linkedin-walk` or `judge-shared` in `tests/`.
- Prior remediation FRDs: `.rpiv/artifacts/discover/2026-10-29_11-55-47_tech-debt-audit-remediation.md`, `.rpiv/artifacts/discover/2026-11-13_18-35-26_linkedin-seen-stop-scroll.md` (N043 gc policy context in `.rpiv/guidance/architecture.md`).
