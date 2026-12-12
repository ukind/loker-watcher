---
date: 2026-12-09T10:52:12+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validate and fix TECH_DEBT_AUDIT findings"
confidence: high
complexity: high
status: ready
verdict: pass
tags: [solutions, tech-debt-remediation-sequencing]
last_updated: 2026-12-09T10:52:12+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Validate and fix TECH_DEBT_AUDIT findings

**Date**: 2026-12-09T10:52:12+0700
**Author**: Yogiswara Utama
**Commit**: 4eda9a7
**Branch**: ukind/feature/add-support-for-glints
**Repository**: feature-add-support-for-glints

## Research Question

Validate each finding in `TECH_DEBT_AUDIT.md` against the live code. **Then fix all 16 table findings (F001–F009, F011, F013–F018) in dependency order**: quick wins first (F004, F018, F006, F008, F009, F013), then the F005 atomic-write helper, then F011 and the F002 capture core on top of it, then F015, F017, F016, and last the large refactors F003, F014, F007. F001 is a manual operator step in parallel. Each slice runs typecheck, lint, and tests before the next slice starts. Source research: `.rpiv/artifacts/research/2026-12-09_10-42-56_validate-fix-tech-debt.md`.

This explore pass compares four execution shapes for that fix set. The per-finding fix shapes are already decided in the research doc. This document chooses how the fixes land, not what each fix is.

## Summary

**Problem**: Sixteen validated tech-debt findings span package gates, the judge, atomic writes, capture, walks, replay, `runWatcher`, tests, and docs. The fixes have forced dependencies between them.
**Recommended**: Dependency-ordered gated slices - each slice lands green alone, so a red gate names the slice that broke it, and the forced order (F005 before F011/F002, F015 before F017) contains every known seam.
**Effort**: High (~10–15 focused days, in slices of 0.5–3 days each)
**Confidence**: High

## Problem Statement

**Requirements:**
- Fix all 16 findings: F001–F009, F011, F013–F018. Open audit questions F010, F012, F019, F021 stay out of scope.
- Keep verbatim moves only inside extraction slices. Behavior changes ride their own slices with their own pins.
- Run typecheck, lint, tests, and knip per slice, before the next slice starts.
- Keep every new export imported in the same slice. Knip runs in CI at `.github/workflows/ci.yml:40`, and an orphaned export turns main red.
- F001 stays an operator step: `git gc --aggressive` from a full clone, never from this worktree.

**Constraints:**
- Hard: F005 (atomic-write helper) must land before F011 and before F002. F002 record bytes must stay compatible before F016 replay work.
- Hard: error prefixes and serialization stay with callers. Eight pinned failure strings must not collapse into one.
- Hard: listener helpers must register at the current attach points, synchronously. The LinkedIn sequence mint stays at fire time.
- Hard: no new runtime dependency. `madge` and `depcheck` land as CLI-only devDependencies (F018, decided).
- Soft: F003, F014, and F007 land last, against the unchanged `runWatcher` surface other slices rely on.

**Success criteria:**
- All 16 findings closed on main, each slice green under typecheck, lint, tests, and knip.
- `npm ci` clean in CI and in the production workflow (`package-lock.json` in sync with `package.json:36-44`).
- Capture bytes byte-compatible: both replay suites pass against captures written by the new capture core.
- F001 gc run executed from a full clone, loose-object size recorded against the 150 MiB N043 trigger.

## Current State

**Existing implementation:**
- Package gates: test glob `package.json:11` matches one directory level only. Lint list `package.json:13` ends with `scripts/hooks`. Format list `package.json:15` omits `scripts/hooks`. CI runs `npm ci`, typecheck, lint, test, knip: `.github/workflows/ci.yml:28-40`.
- Judge cap: `HARD_FAIL_TICKS_TO_CAP` at `src/judge-health.ts:47`, twin `HEALTH_CAP_STREAK` at `src/judge-rotation.ts:68`. Runtime readers: `src/judge-shared.ts:13`, `src/judge.ts:19` (pool width at `src/judge.ts:209`).
- Verdict parsing: unchecked cast at `src/judge-parse.ts:31`. The safe `unknown` validator `readVerdict` already exists at `src/judge-parse.ts:51`.
- Atomic writes: canonical writer `writeStateAtomic` at `src/state.ts:250-272`, temp-path mint at `src/state.ts:237`. Six `src/` copies repeat the sequence, plus `writeFlagAtomic` at `scripts/fetch-linkedin.ts:173-189`: eight atomic-writer sites migrate in F005. The one non-atomic writer is `src/env-file.ts:101`. F011 makes that writer the ninth caller.
- Capture: twin factories `makeFsCaptureSink` at `src/linkedin-capture.ts:159-228` and `makeGlintsCaptureSink` at `src/glints-capture.ts:183-254`. Twin constants: `src/linkedin-capture.ts:48,67` against `src/glints-capture.ts:83,95`.
- Walks: direct `page.on(` attaches at `src/linkedin-walk.ts:183`, `src/fetch-threads.ts:412`, `src/glints-walk.ts:404`. Zero direct tests import `walkLinkedInSurface`, `allAvailabilityBlocked`, or `exhaustionRecord`.
- Replay: `runReplay` at `scripts/replay-linkedin.ts:682-693` and `scripts/replay-glints.ts:250-273`. Gate, read, loop, and tail mechanics are mirrored.
- Watcher: `runWatcher` at `src/index.ts:250-613`. Platform partition at `src/index.ts:284-295`. Acquisition span at `src/index.ts:305`. Parked return at `src/index.ts:420-424`.
- Tests: `tests/index.test.ts` measures 2024 lines, seven describes, one module-level temp dir with a single `after()` cleanup at `tests/index.test.ts:378-399`.
- F001 measured live: `git count-objects -v` reports `size: 826246` KiB loose objects. The N043 trigger is 150 MiB: `.rpiv/guidance/architecture.md:58-66`.

**Relevant patterns:**
- Verbatim-move extraction: `src/judge-parse.ts:4`, `src/judge-shared.ts:4-5`, `src/pipeline-helpers.ts:3` - Used in every prior tech-debt run.
- Zero-import leaf module: `src/judge-account.ts:1-11` - Used at 8 `src/` import sites. The proven home shape for F006.
- Shared temp-path seam: `stateTempPath` at `src/state.ts:237` - Already adopted by the six `src/` copies and the script writer.
- Per-slice gates: `npm ci`, typecheck, lint, test, knip at `.github/workflows/ci.yml:28-40` - The codified gate order.
- Pure test-helper module: `tests/judge-helpers.ts:1-10` - The F014 split precedent. The `tests/*.test.ts` glob at `package.json:11` never executes it.
- Sequenced delivery: run-6 plan at `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118` - Six gated slices, each green before the next lands. Dominant delivery precedent.

**Integration points:**
- `src/state.ts:237` - `stateTempPath` seam. The F005 helper lands beside `writeStateAtomic` at `src/state.ts:250`.
- `src/judge-health.ts:47` - Cap-constant definition. The F006 leaf removes this definition and the twin at `src/judge-rotation.ts:68`.
- `src/linkedin-walk.ts:183` and `src/glints-walk.ts:404` - Listener attach points. F017 helpers must register here, before navigation.
- `src/index.ts:305` - Acquisition span. F003 extracts only this span. Gate order after `src/index.ts:420-424` stays in `runWatcher`.
- `package.json:11-15` - Gate strings. F008/F009 fixes and the F018 tool pins land here and in `package-lock.json`.
- `.github/workflows/ci.yml:40` - Knip step. F018 `madge` and `depcheck` steps join after this step.

## Solution Options

### Option 1: Dependency-ordered gated slices

**How it works:**
Land the 16 findings as sequential slices in the forced order from the research doc: quick wins (F004, F018, F006, F008, F009, F013), then F005, then F011 and F002 on top of F005, then F015, F017, F016, and last F003, F014, F007. Extraction slices move code verbatim. Each slice runs typecheck, lint, tests, and knip before the next slice starts. F001 runs as a parallel operator step from a full clone.

**Pros:**
- Every known seam gets contained by the order: F005 error-prefix pins (`tests/judge-ceilings.test.ts:219`, `tests/judge-health.test.ts:316`) survive because naming stays with callers from slice one.
- F015 direct tests land before F017 listener helpers. Fire-order invariants at `src/linkedin-walk.ts:183,230-233` become testable before the helper extraction touches them.
- A red gate names the slice that broke. Knip-per-slice catches orphaned exports in the slice that creates them.
- Matches the run-6 delivery precedent at `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29` and the verbatim-move idiom at `src/judge-shared.ts:4-5`.
- Partial progress is usable: each landed slice is a permanent improvement if the run stops.

**Cons:**
- High cumulative effort, spread over many slices. Governance overhead per slice is real.
- The late slices (F003, F014) still carry moderate integration risk. The order reduces that risk. The order does not remove it.
- F001 stays outside the slices. The operator step can drift if nobody owns it.

**Complexity:** High cumulative, low per slice (~10–15 focused days total)
- Files to create: ~10 (cap leaf, `src/capture-core.ts`, replay skeleton module, F008 guard test, F015 direct-test files, F014 split files)
- Files to modify: ~30–40
- Risk level: Moderate per slice

### Option 2: Quick wins now, large refactors deferred

**How it works:**
Ship one tranche with the six bounded edits: F004 lockfile bump, F006 cap leaf, F008/F009 operand and glob fixes with a guard test, F013 parse guards, F018 `madge` and `depcheck` pins. Defer F002, F003, F005, F007, F011, F014, F015, F016, and F017 to a later round with no date attached.

**Pros:**
- Smallest migration cost of any candidate: one new leaf, one new guard test, two devDependencies, one lockfile refresh.
- Low risk on every shipped item. The F006 leaf shape (`src/judge-account.ts:1-11`) and the F013 validator shape (`src/judge-parse.ts:51`) already exist in-tree.
- Verification reuses existing pins: `tests/judge-parse.test.ts` covers F013 today. No new harness except the F008 guard.
- F004 closes a dev-only advisory fast: `cross-spawn@7.0.6` at `package-lock.json:1137-1141`, `dev: true`.

**Cons:**
- The topic requires all 16 findings fixed. This candidate fixes 6. The remaining 10 stay open with no landing vehicle.
- Deferred risk stays live: capture drift between `src/linkedin-capture.ts:48,67` and `src/glints-capture.ts:83,95` continues. The sole non-atomic writer at `src/env-file.ts:101` remains.
- Deferred costs are postponed, not deleted. F005's eight writer sites and F002's twin factories keep compounding with every new writer or platform.
- The maintainer debt cost that motivated the work persists in the largest surfaces: `runWatcher` at `src/index.ts:250-613` and `tests/index.test.ts` at 2024 lines.

**Complexity:** Low for the tranche (~2–3 focused days)
- Files to create: 2 (cap leaf, guard test)
- Files to modify: ~10
- Risk level: Low shipped, high retained

### Option 3: Parallel subsystem streams

**How it works:**
Partition the findings into four concurrent streams — judge (F006, F013), atomic-write and capture (F005, F011, F002), walks and replay (F015, F017, F016), pipeline and docs (F003, F007, F008, F009, F014, F018) — and integrate the streams at the end. Cross-stream contracts (helper signature, capture bytes, cap-leaf home, walk-helper state passing, replay callbacks, `runWatcher` boundary) must be pre-agreed or reconciled at a big-bang merge.

**Pros:**
- Internal patterns per stream are well precedented: leaf module (`src/judge-account.ts:1-11`), atomic idiom (`src/state.ts:237`), mirrored modules (`scripts/replay-glints.ts:26-30` declares its template).
- Streams can progress concurrently where files do not overlap.

**Cons:**
- Streams share files: `src/judge-health.ts:47` (judge stream) against `src/judge-health.ts:314` (atomic stream). `package.json:11-15` and `package-lock.json` are edited by two streams. `tests/index.test.ts:378-399` is edited by two streams.
- Deferred integration concentrates every contract risk at the end: pinned error prefixes (`src/state.ts:270`, `src/judge-ceilings.ts:149`), capture byte contract (`src/linkedin-walk.ts:200,262` against replay guards), listener fire order (`src/linkedin-walk.ts:230-233`), knip orphan exports discovered only at final CI.
- False-green risk: subdirectory tests silently skipped under the one-level glob at `package.json:11` until the pipeline stream's F009 fix integrates.
- Contradicts the recorded delivery precedent. Run-6 mandates gated slices in dependency order (`.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:118`). The run-5 single-pass shape for the same judge split never merged (`:120`).
- Total work does not decrease. The candidate adds contract design upfront, merge rework, and a second full verification pass on the integrated tree.

**Complexity:** High (~12–18 focused days including integration)
- Files to create: ~10 (same as Option 1)
- Files to modify: ~35–45 including merge rework
- Risk level: High at integration

### Option 4: One large combined refactor

**How it works:**
Land all 16 findings in one large change set, resolved only in the final state. New exports and their importers land together because knip at `.github/workflows/ci.yml:40` flags zero-importer exports. Internal dependencies (F005 before F011/F002 inside the diff) have no intermediate green checkpoint. F001 rides as a parallel operator step, since `git gc` is not a diff.

**Pros:**
- Component patterns have strong precedent: zero-import leaf (`src/judge-account.ts:1-6`), verbatim moves (`src/judge-shared.ts:1-9`, `src/env-file.ts:79-81`), shared temp-path seam at the six copy sites and the script writer.
- One review and one landing for the full ledger. No cross-slice drift between partial states.
- Commit `60271da` proves the shape can land: 45 files across four layers.

**Cons:**
- The precedent is a warning. `60271da` needed three next-day follow-ups (`053af8e`, `9a9eb73`, `ca7ac5b`) and still left the F006 twin and F018 untouched. This candidate spans more surface than that precedent.
- No bisectable intermediate state. A red gate names no slice: knip-red export, capture-byte drift, and listener-ordering regression present identically.
- Verification must author F015 direct tests, the F008 guard, and the F006 acyclicity check inside the same change that needs them.
- The gate apparatus is part of the change: F008/F009 edit `package.json:11-15`. A lockfile desync fails `npm ci` at `.github/workflows/ci.yml:28` before any gate runs.
- One defect in any seam (judge cap, eight writer prefixes, capture bytes, listener timing, watcher gate order at `src/index.ts:420-424`) ships with all sixteen findings. No partial landing exists to fall back on.

**Complexity:** High (~8–12 focused days in one landing, plus follow-up tail)
- Files to create: ~10 (same set as Option 1, in one diff)
- Files to modify: ~45 or more, single diff
- Risk level: High

## Comparison

| Criteria | Option 1: Gated slices | Option 2: Quick wins deferred | Option 3: Parallel streams | Option 4: One large refactor |
|----------|----------|----------|----------|----------|
| Complexity | High cumulative, low per slice | Low (tranche only) | High | High |
| Codebase fit | High - run-6 precedent, verbatim idiom | High for shipped items | Low - contradicts delivery precedent | Medium - patterns fit, bundle size does not |
| Risk | Moderate per slice, contained | Low shipped, debt retained | High at integration | High, no fallback |
| Scope completeness | All 16 findings | 6 of 16 findings | All 16, at merge risk | All 16, at landing risk |
| Failure localization | Names the slice | Names the edit | Names the merge | Names nothing |

Scoring grid (parent synthesis, approach-shape scored by orchestrator; other dimensions from per-candidate fit agents):

| Dimension | Option 1: Gated slices | Option 2: Quick wins deferred | Option 3: Parallel streams | Option 4: One large refactor |
|----------|----------|----------|----------|----------|
| approach-shape | Sequential gated extraction, F001 split out as operator step | Phased tranche, extractions deferred | Parallel decomposition, deferred integration | Big-bang bundle of five fix shapes |
| precedent-fit | Strong - every shape in-tree, run-6 delivery pattern | Strong - every shipped shape in-tree | Low - organization contradicts run-6 record | Mixed - patterns strong, bundle precedent left findings open |
| integration-risk | Moderate, contained by forced order | Low shipped, retained risk in deferred seams | High - shared files, contracts, pinned strings | Very high - every seam in one diff |
| migration-cost | High cumulative, low per slice | Small now, full cost carried forward | High plus merge and contract rework | Very high single-landing removal surface |
| verification-cost | High recurring, mostly paid by existing pins | Low, three new checks | High - full surface re-run at integration | Very high - no intermediate green state |

## Recommendation

**Selected:** Option 1: Dependency-ordered gated slices

**Rationale:**
- The forced order is documented in the research doc and validated against live code: F005 gates F011 and F002, F002 bytes gate F016, F015 tests gate F017 safety, F003 lands last. Option 1 is the only candidate that executes that order as stated.
- Every fix shape already exists in-tree: cap leaf (`src/judge-account.ts:1-11`), parse validator (`src/judge-parse.ts:51`), temp-path seam (`src/state.ts:237`), pure test helper (`tests/judge-helpers.ts:1-10`).
- Per-slice knip contains the known recurring failure: orphaned exports from new helper modules (N061 precedent, `.github/workflows/ci.yml:40`).
- Existing pins absorb most regression risk per slice: writer prefixes, parse contracts, `.env` paths, replay gates, `runWatcher` gate cases at `tests/index.test.ts:402-1967`.
- Partial progress is permanent. Each landed slice closes its findings even if later slices pause.

**Why not alternatives:**
- Option 2: Fixes 6 of 16 findings. The research question requires all 16. Deferred structural debt (F002, F003, F005, F014) is the debt the maintainer feels most.
- Option 3: Deferred integration recreates the big-bang risk at merge time, plus same-file collisions in `src/judge-health.ts`, `package.json`, and `tests/index.test.ts`. The run-6 record rejects this organization.
- Option 4: The `60271da` precedent at 45 files left the F006 twin and F018 open and needed three follow-up commits. This diff is larger, and a red gate in one landing names no slice.

**Trade-offs:**
- Accepting per-slice gate overhead and a multi-week calendar for failure localization and a green main at every step.
- Accepting moderate late-slice risk (F003, F014) in exchange for early slices that retire the F005/F002 duplication compounding.

**Conditions that would change the recommendation:**
- If the maintainer cuts scope to quick wins only, Option 2 becomes the correct tranche. The remaining findings then need a new FRD, not silent deferral.
- If a hard deadline forces one landing, Option 4 with a mandatory pre-landing F015 test commit reduces, but does not remove, its verification risk.

**Implementation approach:**
1. Quick wins - F004 lockfile bump, F018 `madge` and `depcheck` pins with CI steps, F006 cap leaf, F013 parse guards, F008/F009 operand and glob fixes with guard test. Gates per slice.
2. F005 - `writeTextAtomic(path, text, nowMs)` beside `src/state.ts:250`. Migrate eight writer sites: canonical writer, six `src/` copies, and the script writer. Callers keep serialization and error prefixes. Gates per slice.
3. F011 and F002 - Route `src/env-file.ts:101` through the helper, keeping the no-change early return first. Extract the parameterized capture core over the twin factories. Prove byte-compatibility through both replay suites.
4. F015, F017, F016 - Direct tests for `src/judge-shared.ts` picks and the LinkedIn walk. Then listener helpers at the three direct attach points. Then the shared replay skeleton with per-script callbacks.
5. F003, F014, F007 - Extract the acquisition span from `runWatcher`. Split `tests/index.test.ts` by describe with per-file temp dirs. De-duplicate docs to one source per topic. F001 `git gc --aggressive` from a full clone runs in parallel throughout.

**Integration points:**
- `src/state.ts:237` - Helper home. `stateTempPath` is the existing seam the six `src/` copies and the script writer already adopt.
- `src/judge-health.ts:47` - Cap definition moves to the new leaf. Four readers repoint: `src/judge-shared.ts:13`, `src/judge.ts:19`, `src/judge-rotation.ts:68` (twin deleted), `src/judge-health.ts:285`.
- `src/env-file.ts:101` - Single-line swap to the F005 helper in the F011 slice.
- `src/linkedin-capture.ts:159-228` and `src/glints-capture.ts:183-254` - Twin factories collapse to one core plus thin wrappers in the F002 slice.
- `src/index.ts:305` - F003 extraction boundary. Gate order from `src/index.ts:420-424` stays in `runWatcher`.
- `package.json:11-15` - F008/F009 gate-string fixes land in the quick-wins phase, before subdirectory tests exist to be silently skipped.

**Patterns to follow:**
- Verbatim-move extraction: `src/judge-shared.ts:4-5`, `src/pipeline-helpers.ts:3`
- Zero-import leaf: `src/judge-account.ts:1-11`
- Guard-before-cast: `readVerdict` at `src/judge-parse.ts:51-61`
- URL-relative guard test: `tests/format-on-edit.test.ts:16-17`
- Pure test-helper module: `tests/judge-helpers.ts:1-10`

**Risks:**
- Helper owns error naming and collapses eight pinned prefixes: Mitigation - helper takes text in, callers keep prefixes. Pins at `tests/judge-ceilings.test.ts:219` and `tests/judge-health.test.ts:316` guard this.
- Capture-core byte drift breaks replay: Mitigation - verbatim move, then both replay suites run in the F002 slice before F016 starts.
- Listener helper registers late or mints sequence in async block: Mitigation - F015 staged-page-double test lands first and pins fire-order at `src/linkedin-walk.ts:230-233`.
- Knip red on main from an orphaned export: Mitigation - knip runs per slice, not only at the end.
- F001 gc run from the worktree corrupts the shared object store view: Mitigation - full clone only, per `.rpiv/guidance/architecture.md:58-66`. Record date and loose size after.

## Scope Boundaries
- In scope: all 16 findings (F001–F009, F011, F013–F018) landed by the Option 1 slice sequence, including the F001 operator gc step.
- In scope: new direct tests (F015), guard test (F008), and CI steps for `madge` and `depcheck` (F018) as part of their slices.
- Out of scope: F010 coverage metric, F012 log levels, F019 parser-cost measurement, F021 fourth platform. Each needs its own decision or measurement first.
- Out of scope: behavior changes inside extraction slices. Verbatim moves only.
- Out of scope: new runtime dependencies. `madge` and `depcheck` are dev-only CLI tools.

## Testing Strategy

**Unit tests:**
- Per-slice gates: `npm ci`, typecheck, lint, test, knip. Knip per slice, since every new export needs an importer in its slice.
- F005 migration guarded by existing writer pins: `tests/state.test.ts`, `tests/judge-ceilings.test.ts:219`, `tests/judge-health.test.ts:316`, payload and capture suites.
- F013 guarded by `tests/judge-parse.test.ts`: malformed input, dropped items, empty-Map-not-null at `:82-86`, hostile keys at `:68-72`.
- F011 guarded by `tests/env-file.test.ts`: create, replace, and no-change early return at `src/env-file.ts:99`.
- F008 guard test must fail on omission: format list without `scripts/hooks` is red today (`package.json:13` against `:15`).
- F009 proven by a temporary subdirectory test that runs under the new recursive glob, then removed or kept as a pin.

**Integration tests:**
- F002 slice: both replay suites (`tests/replay-linkedin.test.ts`, `tests/replay-glints.test.ts`) pass against captures from the new capture core before F016 starts.
- F015 slice: staged-page-double walk test fires responses out of order and pins fire-time minting. Direct `judge-shared` pick test covers `allAvailabilityBlocked` at `src/judge-shared.ts:56` and `exhaustionRecord` at `src/judge-shared.ts:146`.
- F003 slice: unchanged `tests/index.test.ts` pins pass against the extracted span — parked, heartbeat, glints partition, leg degrade paths across `:402-1967`.
- F018 slice: `madge --circular` reads zero cycles with the F006 leaf importers in place. `depcheck` clean against the CLI-only devDependency shape at `package.json:36-44`.

**Manual verification:**
- [ ] F001: run `git gc --aggressive` from a full clone, re-measure loose size, record date and size in the N043 policy at `.rpiv/guidance/architecture.md:58-66`.
- [ ] F004: `npm audit` clean for the `cross-spawn` chain after the lockfile bump.
- [ ] Local run of `npm run probe-glints` still green after the F002 capture-core slice.

## Open Questions

**Resolved during research:**
- Where does the F006 cap value live? - A new zero-import leaf. `src/judge-shared.ts:13` runtime-imports `src/judge-health.ts:47`, so the audit placement cycles: `judge-shared -> judge-health -> judge -> judge-shared`.
- How many writer sites migrate in F005? - Eight atomic writers: the canonical `src/state.ts` writer, six `src/` copies, and `writeFlagAtomic` at `scripts/fetch-linkedin.ts:173-189` serving both flag files. The `src/env-file.ts:101` writer becomes the ninth caller in F011.
- Does an F001 gc run already exist? - Unknown date. Live measurement: 826,246 KiB loose, greater than the 150 MiB trigger. The finding stays open.
- Which tools pin in F018? - `madge` and `depcheck`, devDependencies only, knip gate kept. Decided at research checkpoint.
- Which option clears the fit filter? - Option 1. No kept dimension surfaces a blocking concern. Options 2, 3, and 4 each carry a blocking dimension: scope incompleteness, integration risk, and integration plus verification risk respectively.

**Requires user input:**
- F010: no coverage metric exists at `package.json:11`. Decision or omission? - Default assumption for planning: out of scope until the maintainer rules.
- F012: console logging has no levels (`src/index.ts:379`). Does any consumer parse log lines besides a human? - Default: out of scope.
- F019: parser row cost at `src/linkedin-parser.ts:141` has no measurement. - Default: measure parse time per tick before rating it debt.
- F021: a fourth platform is speculative. - Default: out of scope.

**Blockers:**
- None for the slice sequence. F001 needs operator access to a full clone and a recorded run date. That step blocks only F001 closure, not any code slice.

## References

- `.rpiv/artifacts/research/2026-12-09_10-42-56_validate-fix-tech-debt.md` - Source research. All 16 findings validated against live code with file:line evidence.
- `.rpiv/artifacts/discover/2026-12-09_10-40-12_validate-fix-tech-debt.md` - Source FRD for the research.
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118-126` - Run-6 gated-slice delivery precedent and verbatim-move mandate.
- `.rpiv/artifacts/research/2026-11-19_12-14-03_tech-debt-full-ledger-remediation.md` - F006 cycle analysis and leaf precedent origin.
- Commit `60271da` - 45-file mega-refactor precedent. Left F006 twin and F018 open, three follow-up commits.
- `.rpiv/guidance/architecture.md:58-66` - N043 gc policy: gc once from a full clone, no schedule, revisit at 150 MiB loose.
- `.github/workflows/ci.yml:28-40` - Gate sequence: `npm ci`, typecheck, lint, test, knip at `:40`.
- `src/judge-account.ts:1-11` - Zero-import leaf precedent for F006.
- `src/judge-parse.ts:51` - Safe `unknown` validator precedent for F013.
- `src/state.ts:237-272` - Canonical temp-path and atomic-write seam for F005.
- Graph evidence (Tier Verify, generation `2026-12-09T03:26:59Z`): `writeStateAtomic` `src/state.ts:250-272`, `writeFlagAtomic` `scripts/fetch-linkedin.ts:173-189`, `HARD_FAIL_TICKS_TO_CAP` `src/judge-health.ts:47`, `HEALTH_CAP_STREAK` `src/judge-rotation.ts:68`, `makeFsCaptureSink` `src/linkedin-capture.ts:159-228`, `makeGlintsCaptureSink` `src/glints-capture.ts:183-254`, `runWatcher` `src/index.ts:250-613`, `walkLinkedInSurface` `src/linkedin-walk.ts:118-449`. Coverage: 18 paths, no recorded issue, best-effort signal.
