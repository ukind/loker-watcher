---
date: 2026-12-09T11:08:27+0700
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031)"
confidence: high
complexity: high
status: ready
verdict: pass
tags: [solutions, techdebt, judge, linkedin, state, tooling]
last_updated: 2026-12-09T11:08:27+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031)

**Date**: 2026-12-09T11:08:27+0700
**Author**: Yogiswara Utama
**Commit**: 216a904
**Branch**: ukind/feature/split-watcher-config-per-keyword
**Repository**: feature-split-watcher-config-per-keyword

## Research Question

Validate the discover shape against the codebase: land one finding per slice in risk order, add missing pins before each code move, and run typecheck, lint, and test after each slice. The findings are F001 to F031 in TECH_DEBT_AUDIT.md at commit 216a904.

## Summary

**Problem**: Thirty-one tech-debt findings (F001-F031) need fixes with no behavior change, in an order that keeps every landing green.
**Recommended**: Option 1 (pins-first slice-per-finding) - phased gated slicing has a verified landing precedent (run-6, run-4). The 1:1 finding granularity is an extrapolation in the same direction. The fit grid shows no blocking dimension for it.
**Effort**: High (30 code slices plus 5 pin-first sub-landings; about 24 minutes of test time at HEAD suite size, serial)
**Confidence**: High (shape verdict); Medium (wall-clock duration)

## Problem Statement

**Requirements:**
- Land all 31 findings, one finding per slice, except F021 (operator step) and F012 (name stays, pin records the decision).
- Add a missing pin before the code move that the pin protects (F001, F002, F003, F013, F014).
- Keep shipped behavior the same, except where a finding prescribes a fix.
- Run typecheck, lint, test, and knip after each slice. Each gate must print a count, not only an exit code.

**Constraints:**
- Hard: notify-before-persist order stays. A failed digest blocks persist; a failed heartbeat does not (`src/index.ts:90-93`, `src/index.ts:514-531`).
- Hard: parsers stay total. Unknown narrowing sits inside existing try blocks (`src/judge-parse.ts:38-45`).
- Hard: `src/judge-rotation.ts` keeps zero runtime imports. Twin-value pins live test-side only.
- Hard: new exports land with an importer in the same slice. Knip fails dead exports.
- Soft: byte-verbatim moves stay separate from logic edits (run-6 doctrine, fix `2338274`).

**Success criteria:**
- All 31 findings closed or converted to a recorded pin (F012) or an operator step (F021).
- Every slice ends green on typecheck, lint, test (executed count at least 752; 38 files after F014), and knip.
- README and guidance text matches the v3 schema and the per-keyword flow in the same slice that changes the model.

## Current State

**Existing implementation:**
- Pipeline entry `runWatcher` at `src/index.ts:233`; deps resolve once at `src/index.ts:233-246`; `WatcherDeps` at `src/index.ts:173`.
- Seven atomic-write bodies repeat mkdir/write/rename/unlink: `src/state.ts:323-345`, `src/judge-ceilings.ts:149`, `src/judge-health.ts:327`, `src/linkedin-capture.ts:210`, `src/linkedin-payload.ts:140`, `scripts/fetch-linkedin.ts:187`, `scripts/login-linkedin.ts:116`. Six share `stateTempPath` (`src/state.ts:310`).
- Twin cap constants exist with no equality pin: `HEALTH_CAP_STREAK` at `src/judge-rotation.ts:68`, `HARD_FAIL_TICKS_TO_CAP` at `src/judge-health.ts:47`. The test at `tests/judge-rotation.test.ts:866` imports neither constant.
- Judge dispatch loop at `src/judge-dispatch.ts:100-268`; cast at `src/judge-parse.ts:31` inside `parseVerdict` (`src/judge-parse.ts:16`); ramp gate at `src/judge-ramp.ts:35-44`.
- Parser walker at `src/linkedin-parser.ts:157-225` has one production caller chain (`harvestTexts` at `src/linkedin-parser.ts:324`). The replay mirror at `scripts/replay-linkedin.ts:215-294` duplicates the walk rule-for-rule.
- `runPool` void contract at `src/pool.ts:33-52` has 5 production call sites: `src/fetch-threads.ts:238,339`, `src/linkedin-fetch.ts:251`, `src/judge.ts:299,369`.
- Gates at `package.json:11-15` (test glob, typecheck, lint, knip) and `.github/workflows/ci.yml:28-40`. Baseline: 37 test files, 752 tests, 47.1 s (TECH_DEBT_AUDIT.md:112).
- Probe entry `main` at `scripts/probe-judge.ts:172`; write at `scripts/probe-judge.ts:226`; dead-gate exit at `scripts/probe-judge.ts:235`. No test file imports `probe-judge` today.

**Relevant patterns:**
- Phased gated slices: run-6 commits `cd2297f, aa852b5, 6c6fa92, f93bfb4, 02719c6, f50067d`, 2-25 files per phase.
- Pure core plus console wrapper: `src/judge-ceilings.ts:52-56` returns warnings; `src/judge-ceilings.ts:119` prints them. F031 copies this shape.
- Deps injection with a production default: 8 Deps interfaces (`src/index.ts:173`, `scripts/probe-linkedin.ts:108`, `scripts/linkedin-chain.ts:48`, and 5 more). F007 and F014 copy this shape.

**Integration points:**
- `src/index.ts:173` - `WatcherDeps` is the single DI seam. F007 logger and F031 sink join it.
- `src/index.ts:514-608` - Gate 2 tail, match tail, `persistJudged`. F001 finish helper touches only this unit.
- `package.json:13,15` - hand-enumerated script lists. A new script file stays invisible to lint and format until listed (F005, F011).
- `.github/workflows/watch.yml:13-14` - workflow-level `contents: write`. F024 scopes it to the two committing jobs.
- `scripts/commit-state-rebase.sh:82,122` - pull and push ride persisted checkout credentials. Credential persistence stays on.

## Solution Options

### Option 1: Pins-first slice-per-finding
**How it works:**
Land one finding per slice in risk order. For F001, F002, F003, F013, and F014, land the missing pin first as its own sub-landing, then the code move. Run all four gates after each slice and assert the executed-test count.

**Pros:**
- Phased, gated slicing has a verified landing precedent: run-6 (6 phased commits) and Run-4 (5 individually green commits). The run-6 analysis calls theme-slicing the only shape with a verified landing precedent (`.rpiv/artifacts/solutions/2026-11-13_19-51-54_tech-debt-run6-remediation.md:35`). Run-6 phase 6 grouped 8 findings, so 1:1 finding granularity is an extrapolation in the same direction, not an exact precedent.
- The negation is also documented: mega-commit `60271da` (45 files) produced same-day doc catch-up `053af8e` and red tests; logic-in-move produced fix `2338274`.
- Pin templates already exist in-tree to copy: rename-failure (`tests/state.test.ts:295-312`), digest-blocks-persist (`tests/index.test.ts:1067-1120`), phantom-edge attribution (`tests/linkedin-parser.test.ts:214`).
- Cost is bounded and mechanical: about 13 new pin cases plus slice bookkeeping, no new dependency, no new module imposed by the shape itself.

**Cons:**
- Thirty gate cycles cost about 23.6 minutes of test time at HEAD suite size (36 cycles, about 28.3 minutes, if pin landings gate separately). Docs-only slices pay a full suite run each.
- Benefit holds only if slices land promptly. One long-lived branch accumulates daily `state/` divergence on every slice.

**Complexity:** High (~30 slices; duration estimate 15-25 working days at 1-2 slices per day, confidence medium)
- Files to create: 2 (`src/logger.ts` belongs to F007, `scripts/replay-report.ts` belongs to F005; both land inside their finding slice)
- Files to modify: most of `src/`, `scripts/`, `tests/`, plus README, guidance, and workflows
- Risk level: Low per slice; Medium across the full sequence (cadence risk)

### Option 2: Foundation-first seams
**How it works:**
Land the shared seams first (F018 Biome 2, then F011 scope and F010 enables; F007 logger; F031 warnings channel; F003 `writeAtomicText`; F014 probe injection). Then migrate consumers slice by slice behind behavior-preserving defaults.

**Pros:**
- Five of six seams have a literal in-tree analog: F031 to `src/judge-ceilings.ts:55,119`, F014 to `ProbeDeps` (`scripts/probe-linkedin.ts:108,162`), F003 to shared `stateTempPath` (`src/state.ts:310`, already imported by 6 of 7 writers), F011 to the `scripts/hooks` directory argument (`package.json:13`), F007 to 8 existing Deps interfaces.
- Every seam ships a behavior-preserving default (call-time `console.*` wrappers, `console.warn` sink, per-writer error prefixes). No flag day exists.
- Seam landings are small: 0-1 files plus the first consumer each, except F007 whose tail is 185 console sites (`src/` 116, `scripts/` 69) and about 97 console-mock test sites.

**Cons:**
- Three seams cannot land consumer-free: an unused `Logger` default, `writeAtomicText`, or exported probe `main` fails knip. Each seam slice must carry its first consumer (and F014 its test suite) in the same landing.
- F010 enable is gate-red the instant it flips. Production sites at `src/email.ts:46-48,287`, `src/linkedin-fetch.ts:239-240`, and `src/extract.ts:40` must refactor in the same landing, not before it as a separate step.
- F018 churn touches all 83 TypeScript files and three Biome consumers (CI, lint-staged at `package.json:25-29`, hook bin path at `scripts/hooks/format-on-edit.js:34-37`). First-land gate breakage is precedented (`dd7820d`).

**Complexity:** High (same 31 findings; seams front-loaded)
- Files to create: 2 (`src/logger.ts`, `scripts/replay-report.ts`)
- Files to modify: same set as Option 1, reordered
- Risk level: Medium (gate-surface risk concentrates at the front)

### Option 3: Subsystem clusters
**How it works:**
Group findings by subsystem (judge 5, fetch+LinkedIn 4, writers 2, tooling+CI 9, docs+config 7, cross-cutting 4) and land each cluster as one grouped slice of 5 gate cycles. Members share pins and context.

**Pros:**
- Theme-sliced landing is precedented: run-6 phase 6 grouped hygiene and docs findings in one slice (`f50067d`).
- Shared work compounds inside a cluster: one unknown-narrowing pattern serves F006/F008/F009 at `src/judge-dispatch.ts:206-210`, `src/judge-parse.ts:31`, `src/judge-ramp.ts:35-44`. One helper plus a mode parameter serves F003/F023; F023 alone would touch the cookie writer twice.
- Gate cycles drop from 31 to 5, and repeated re-reading of the same seam files drops with them.

**Cons:**
- Verification-cost verdict is BLOCKING: a grouped slice still needs every per-finding pin first (twin equality, probe write-then-exit, walker per-reason x3, writer unlink x5, Gate-2 heartbeat-failure), per-slice knip, and for Tooling an executed-count proof plus a `watch.yml` dispatch run. The effective test surface per cluster is most of the 37 suites anyway, so grouping saves gate cycles, not test surface - and loses bisectability within each 2-9 finding slice.
- Integration evidence is adverse: F001 spans seams in three clusters (`src/index.ts:268-320` acquisition, `src/index.ts:514-586` tails); F007 spans all five; `src/judge-health.ts` is touched by both Judge (F013, `:47`) and Writers (body `:317-327`), and F014 mocks the F003 writer body (`scripts/probe-judge.ts:226`).
- The Tooling cluster is internally order-dependent (F018 first in its own commit, F017 fix with or before the F020 gate, F016 counts before F015) in a way one slice cannot express. F021 makes the Docs slice incompletable until the operator `git gc` runs.

**Complexity:** Medium-High (5 large slices)
- Files to create: 2, plus `.github/dependabot.yml` for F019 grouping
- Files to modify: same set as Option 1, grouped
- Risk level: High per slice (a red grouped slice ships or reverts 2-9 findings together)

### Option 4: Side-branch harvest first
**How it works:**
Check ancestry for the unmerged commits, take their work whole, then fill the remaining gaps pins-first. Commits in scope: F013 `cd1a561` and `44dafd7`; F014 `d8760ff`; F018 `f33c9e1`; F020 `ae4e55c`; judge extraction `0cc8f3f`; on-HEAD sibling `e624cec`.

**Pros:**
- Ancestry measured at HEAD `216a904`: all six side commits return exit 1 from `git merge-base --is-ancestor <sha> HEAD`; only `e624cec` is an ancestor. None of the six touches a `state/` file, so daily state commits add no conflict.
- Shapes are proven on the branches: F013 pin twice (`cd1a561`, 2 files, tests-only; `44dafd7`, 13 files, pin plus facade removal); F014 envelope plus a 110-line offline test in `d8760ff` (2 files).
- Hunk-level salvage is quantified: `cd1a561` overlaps HEAD in 1 file and `22231bb` in 0; `d8760ff` overlaps HEAD in 1 file and `22231bb` in 0.

**Cons:**
- Integration-risk verdict is BLOCKING for whole-commit harvest: `44dafd7` overlaps HEAD in 10 of 13 files and `22231bb` in 5, and its facade hunks duplicate work HEAD already did by another route. `0cc8f3f` builds a competing 695-line dispatch module against the 463-line `src/judge-dispatch.ts` that ancestor `f93bfb4` created - skip it.
- `ae4e55c` alone breaks CI: it adds a `cycles` step but touches no `package.json`; the madge pin and `cycles` script sit in `f33c9e1`. Its audit step is also advisory `--omit=dev`, which cannot catch the dev-only chain F017 targets. So the order is F018 first, the F017 fix before or with F020, then F020, with the audit step rewritten. One finding per slice still holds; these are separate slices in dependency order.
- Verification-cost verdict is BLOCKING: no side commit pins write-before-exit for F014, and F020 (madge counts, audit gate) has no local proof. Both need a new pin and an Actions run.

**Complexity:** Medium (4 findings touched; 27 remain)
- Files to create: 1 test suite (F014), carried by the harvest
- Files to modify: `f33c9e1` alone is 21 files (+2,759/-1,256, mostly lockfile and one test file)
- Risk level: High whole-commit; Low hunk-level

## Comparison

| Criteria | Option 1 Pins-first slices | Option 2 Foundation-first | Option 3 Subsystem clusters | Option 4 Harvest first |
|----------|----------------------------|---------------------------|------------------------------|------------------------|
| Complexity | High (30 small slices) | High (seams front-loaded) | Medium-High (5 large slices) | Medium (4 findings only) |
| Codebase fit | High (run-6/run-4 precedent) | High (5 of 6 seams have in-tree analogs) | Medium (precedent exists; cluster seams cross) | Medium (shapes proven; bases stale) |
| Risk | Low per slice | Medium (gate front-loads) | High per slice | High whole-commit, Low hunk-level |
| precedent-fit | CLEARS | CLEARS | CLEARS | CLEARS |
| integration-risk | CLEARS | CLEARS with amendment | Blocking evidence | BLOCKING (whole-commit) |
| migration-cost | CLEARS (~13 pin cases) | CLEARS (0-1 files per seam + first consumer) | CLEARS | CLEARS (hunk-level) |
| verification-cost | CLEARS (~24-28 min test time) | CLEARS (5 writer pins + 1 probe suite) | BLOCKING | BLOCKING (F014 pin, F020 proof) |
| approach-shape | Process-only sequencing; no runtime change | Seam-first architecture behind behavior-preserving defaults | Grouped commits by subsystem | Branch reuse, then gap fill |

Fit filter: a candidate clears when no kept dimension shows a blocking concern. Option 1 clears all dimensions. Option 2 clears with its amendments. Option 3 fails on verification-cost. Option 4 fails as a standalone harvest on integration-risk and verification-cost.

## Recommendation

**Selected:** Option 1

**Rationale:**
- Option 1 is the only candidate with no blocking dimension. Phased gated slicing has a verified landing precedent (run-6: `cd2297f` to `f50067d`; run-4: five green commits). The 1:1 finding granularity is an extrapolation in the same direction.
- The documented failure mode of the alternative shapes is in git history: mega-commit `60271da` and logic-in-move fix `2338274`.
- Option 1 absorbs the valid parts of the other candidates as ordering rules and hunks, without importing their blocking shapes (see grafts below).

**Why not alternatives:**
- Option 2: clears, but only with amendments that make it a sequencing discipline inside Option 1 rather than a separate delivery shape. Its seam-first order still needs one landing per seam with its first consumer, which is the Option 1 slice rule applied to six findings first.
- Option 3: verification-cost BLOCKING, and it also fails the explicit one-finding-per-slice requirement from discover. Grouping pays per-finding pin cost and most of the full suite per cluster, and loses bisectability. Cross-cluster findings (F001, F007, F031) have no cluster home (`src/index.ts:268-320`, `src/config-file.ts:303-316`).
- Option 4: integration-risk and verification-cost BLOCKING as a whole-commit harvest. `44dafd7` conflicts with HEAD in 10 files and with `22231bb` in 5 (`src/email.ts`, `src/index.ts`, `src/judge.ts`, `tests/judge.test.ts`, `tests/judge-rotation.test.ts`). `0cc8f3f` duplicates `src/judge-dispatch.ts`.

**Trade-offs:**
- Accepting about 24-28 minutes of repeated full-suite runs for per-slice bisectability and a green main at every landing.
- Accepting cadence discipline (slices land promptly) to keep daily `state/` divergence near hours, not weeks.

**Implementation approach:**
1. Phase 0 - Ancestry and hunk prep (no code): record the measured ancestry table; mark hunks harvestable per finding; skip `0cc8f3f` and `44dafd7` facade hunks.
2. Phase 1 - Pins first (5 findings): F001 Gate-2 heartbeat-failure pin (1 case, test-only). F002 walker attribution per reason (3 cases beside `tests/linkedin-parser.test.ts:214`); missing and seen are observationally identical today, so the pin lands with a minimal test-only observer seam, before the walker move. F003 rename-failure pins for ceilings, health, capture, payload, cookie (5 cases, target-is-a-directory, zero `.tmp` remains). F013 twin pin with no production change (behavioral: drive value and value-minus-one against `HARD_FAIL_TICKS_TO_CAP`), or an export plus test importer paired in the same landing. F014 minimal `main(deps)` seam plus probe suite together (3 scenarios, new file `tests/probe-judge.test.ts`); the suite cannot exist before the seam.
3. Phase 2 - Tooling foundation, each in its own commit: F018 Biome 2 first (harvest `f33c9e1` tooling commit, re-run format), then F011 scope, then F010 refactors and enables in the same landing, then F016 executed-count baseline, then F015, the F017 fix, and the F020 gate. The harvest order is a dependency, not one commit: F018 lands first, the F017 fix lands before or with F020, then F020 lands (`ae4e55c` audit step rewritten to include dev dependencies). One finding per slice stays the delivery rule.
4. Phase 3 - Seams with first consumers: F007 logger seam plus `src/index.ts` adoption first (call-time wrappers; bootstrap catch at `src/index.ts:641,659,671,677` included), then the remaining consumers in order: deps-object scripts, then leaf modules (about 185 console sites in total); console-mock assertions stay unchanged until each callee migrates. F031 warnings-as-data with loader-boundary sink (signature unchanged, 5 callers untouched). F003 `writeAtomicText` with `writeStateAtomic` as first consumer (mode and errorPrefix in the signature from day one), then the 6 remaining writers, env writer last. F014 already landed its minimal seam and suite in Phase 1; the envelope hunks from `d8760ff` port inside that same Phase 1 slice (entry-guard hunks already absorbed at `scripts/probe-judge.ts:240`).
5. Phase 4 - Behavior-adjacent slices in risk order: F001 finish helper (notify closures verbatim; no helper-level catch; keep `timeStage` default clock unless design decides otherwise); F004 Threads pilot at `src/fetch-threads.ts:323` first, LinkedIn at `src/linkedin-fetch.ts:236-310` later with latches intact; F002 walker hook and mirror deletion; F005 split (`scripts/replay-report.ts` enters `package.json:13,15` in-slice; export only `printBodyAnalysis`); judge slices F006, F008, F009, F013 (one finding each, logic separate from moves); F022 setup-throw guard at `src/fetch-threads.ts:147-192`; F030 bootstrap handler decision.
6. Phase 5 - Workflow: F019 SHA pins and F024 job-scoped `contents: write` validated together on a `workflow_dispatch` run (persisted credentials stay on).
7. Phase 6 - Docs and config with their code slices: F025, F026, F027, F028, F029, and the F012 keep-name pin.
8. Phase 7 - Operator step: F021 `git gc --aggressive` from a full clone after explicit go; record the new baseline in `.rpiv/guidance/architecture.md` strictly after the run.

Graft A (from Option 2): the Phase 2/3 order above is a hard sequence rule. F007 seam lands before the F031 sink. F003 helper signature carries mode and errorPrefix up front. F010 enable rides with its refactors.

Graft B (from Option 4): harvest hunks, never whole commits. F013: pin shape from `cd1a561` plus the equality assert from `44dafd7`; skip facade hunks. F014: envelope logic and 110-line test from `d8760ff`; the deps seam is new work. F018+F020: ordered dependency, not one commit. F018 first (`f33c9e1` hunks), then the F017 fix, then F020 (`ae4e55c` audit step rewritten: no `--omit=dev`, no advisory-only mode). Judge extraction: skip `0cc8f3f`.

**Integration points:**
- `src/index.ts:173` - add optional `logger` field to `WatcherDeps`; resolve before `loadWatcherConfig` at `src/index.ts:235`.
- `src/config-file.ts:103-316` - `validateConfig` returns warnings as data; loader boundary prints through a sink that defaults to `console.warn`.
- `src/state.ts:310-345` - `writeAtomicText` lands beside `stateTempPath`; `writeStateAtomic` becomes first consumer.
- `scripts/probe-judge.ts:172-242` - `main(deps)` gains account resolution, config load, probe leg, write, clock, and exit seams; entry guard maps return-or-throw.
- `package.json:11-15` - F011 scope fix and F016 count baseline land before F015 coverage gates.
- `.github/workflows/watch.yml:13-14` - `contents: write` moves to the probe and watch jobs only.

**Patterns to follow:**
- Pure core plus console wrapper: `src/judge-ceilings.ts:55,119` (F031).
- Deps object with production default: `scripts/probe-linkedin.ts:108,162` (F014), `src/index.ts:235` (F007).
- Rename-failure pin: `tests/state.test.ts:295-312` (F003 writers).
- Byte-verbatim move, logic in a separate commit: run-6 doctrine and fix `2338274`.

**Risks:**
- Slice cadence slips and daily `state/` commits diverge the branch: mitigate by landing slices to main promptly, 1-2 per day.
- First-land gate breakage (F018, knip): mitigate with a same-day fix window, per run-6 lessons and `dd7820d`.
- Hunk harvest conflicts exceed the measured overlap: mitigate by falling back to fresh implementation inside the same slice; the slice shape does not change.
- Conditions that change this recommendation: a hard deadline that forbids 30 landings (then Option 3 clusters, accepting the verification cost), or evidence that hunk overlap grows past mechanical resolution (then drop Graft B and reimplement).

## Scope Boundaries
- In scope: F001-F031 as sliced above, with F012 as a keep-name pin and F021 as an operator step.
- In scope: grafts A and B as ordering rules and hunks inside the owning slices.
- Out of scope: behavior changes beyond what a finding prescribes (Retry-After semantics, ramp gate tightening, credential persistence off, scheduled `git gc`).
- Out of scope: whole-commit harvest of `44dafd7`, `0cc8f3f`, and standalone `ae4e55c`.
- Out of scope: LinkedIn factory guard mirror for F022, unless design opens it (`src/linkedin-context.ts:9-14` records the duplication rationale).

## Testing Strategy

**Unit tests:**
- Phase 1 pins: Gate-2 heartbeat-failure (persist despite throw, `saved:true`); walker attribution for missing, seen, pathMiss; rename-failure for 5 writers; twin pin (behavioral, or export plus importer paired); probe write-then-exit (3 scenarios, landed with the minimal `main(deps)` seam).
- Per-slice regression: existing suites for the touched module, plus prefix pins for writers (`tests/state.test.ts:305,325`, `tests/judge-ceilings.test.ts:219`, `tests/judge-health.test.ts:316`, `tests/linkedin-capture.test.ts:253`).

**Integration tests:**
- Every slice: `npm run typecheck`, `npm run lint`, `npm test`, `npm run knip`, with executed-test count asserted (at least 752; at least 755 after F014 adds its suite). Exit code alone is not evidence.
- F015: two stable coverage readings after the F016 baseline. F017: fresh `npm audit` read, dev dependencies included.
- F019+F024: one `workflow_dispatch` run of `watch.yml` proving probe and watch commits still land via `scripts/commit-state-rebase.sh:82,122`.
- F023: POSIX mode equality pin on Ubuntu CI (`.github/workflows/ci.yml:18`), gated off win32.

**Manual verification:**
- [ ] After F018: lint-staged and the format-on-edit hook both run the new Biome binary (`scripts/hooks/format-on-edit.js:34-37`).
- [ ] After F024: dispatch the workflow and confirm `state/judge-ceilings.json`, `state/judge-health.json`, and `state/seen-posts.json` commit-backs succeed.
- [ ] F021 only after explicit go, from a full clone: record loose-object size before and after `git gc --aggressive`.

## Open Questions
**Resolved during research:**
- Duplicate surfaces: warn-only stands; F031 builds warnings-as-data with a loader-boundary sink (`src/config-file.ts:303-316`).
- Workflow credentials: job-scope `contents: write` only; persistence stays on (`scripts/commit-state-rebase.sh:82,122`).
- Settled pool order: Threads first (`src/fetch-threads.ts:323`); LinkedIn later with latches intact (`src/linkedin-fetch.ts:236-310`).
- Biome enables: refactor sites first, then enable repo-wide. Corrected premise: non-null sites exist at `src/email.ts:46-48,287` and `src/linkedin-fetch.ts:239-240`; sole assign-in-while at `src/extract.ts:40`.
- F012: keep `tests/session.test.ts` name (`tests/session.test.ts:6`); acceptance is a pin that the old name and import stay unchanged.

**Requires user input (design decides; default shown):**
- F001 finish-helper clock: keep `timeStage` default `Date.now` (`src/index.ts:156-164`) - default: keep.
- F002 hook form and `refTargets` scope (`src/linkedin-parser.ts:266`, `scripts/replay-linkedin.ts:296`): default: bare drop callback with reason union; refTargets export only if a second consumer appears.
- F003 cookie prefix verbatim or normalized (`scripts/login-linkedin.ts:116`); env catch narrowed to ENOENT in the same move (`src/env-file.ts:90-94`): default: verbatim; narrowing as a separate decision.
- F003/F023 Windows proof: default: POSIX assert on CI only; `icacls` spawn only if design wants Windows proof.
- F005 type home for `BodyAnalysis` and `RowCensus`: default: stay in `scripts/replay-linkedin.ts`, re-exported if the report module needs the types; no shim module.
- F006/F009 headers and null body (`src/judge-dispatch.ts:206-210,236`; `src/judge-ramp.ts:39`): default: headers parameter dropped (inert today); null body keeps transport-error stamp until design rules otherwise; ramp gate stays weak.
- F013 mechanism (`src/judge-rotation.ts:68`): default: test-side equality pin (export plus test importer in one slice, or behavioral pin with no new export).
- F014 injection level and exit shape (`scripts/probe-judge.ts:124,174,226`): default: inject whole probe leg plus config, write, clock, exit; return-code mapped in the entry guard.
- F016 glob form (`package.json:11`): default: flat-layout assertion test first (zero glob change), recursive glob only with executed-count proof on Windows cmd and CI bash.
- F011 scope form (`package.json:13,15`): default: directory arguments in both gates, with the hooks-format asymmetry recorded.
- F027 term (`watcher.config.json:34`): default: respell to `web developer` in the candidate list (functionally neutral either way).
- F028 glossary granularity: default: per-prefix entries in AGENTS.md Conventions, references kept verbatim.
- F030 form (`src/index.ts:644,651,667`): default: extracted bootstrap handler with injected env, logger, transport, health path, and exit.

**Blockers:**
- None for the shape. F021 waits on explicit operator go. F019/F024 validation waits on one dispatch run.

## References

- `.rpiv/artifacts/research/2026-12-09_10-55-52_fix-techdebt-audit-findings.md` - research input: seam traces, pins-first list, precedents, open questions.
- `.rpiv/artifacts/discover/2026-12-09_10-51-00_fix-techdebt-audit-findings.md` - upstream FRD: slice-per-finding and pins-first decisions.
- `.rpiv/artifacts/solutions/2026-11-13_19-51-54_tech-debt-run6-remediation.md` - run-6 slice doctrine (`:35`, `:49`, `:98`, `:161`).
- `src/index.ts:66-94` - heartbeat swallow doctrine (F001 asymmetry).
- `src/judge-ceilings.ts:52-56,119` - pure-core plus console-wrapper precedent (F031).
- `scripts/probe-linkedin.ts:108,162,252-278` - ProbeDeps and return-or-throw guard precedent (F014).
- `tests/state.test.ts:295-312` - rename-failure pin template (F003).
- Commits: run-6 `cd2297f..f50067d`; anti-pattern `60271da`, fix `2338274`; harvest `cd1a561`, `44dafd7`, `d8760ff`, `f33c9e1`, `ae4e55c`, `0cc8f3f` (all non-ancestors of HEAD `216a904` except `e624cec`).
- Coverage note: `check_index_coverage` returned best-effort signal with no recorded issue on checked evidence paths (index generation 2026-12-09T03:41:36Z, metadata match).
