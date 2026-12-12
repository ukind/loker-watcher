---
template_version: 1
date: 2026-12-09T13:36:02+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validation of Tech-debt remediation, 16 findings in 12 gated slices"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-09_12-28-45_tech-debt-remediation.md"
tags: [validation, tech-debt-remediation, gated-slices]
last_updated: 2026-12-09T13:36:02+0700
---

## Validation Report: Tech-debt remediation, 16 findings in 12 gated slices

### Implementation Status

- ✓ Phase 1: Package gates (F004, F008, F009, F018) — Fully implemented. See Findings for the audit path.
- ✓ Phase 2: Judge cap leaf (F006) — Fully implemented
- ✓ Phase 3: Verdict parse guards (F013) — Fully implemented
- ✓ Phase 4: Atomic-write helper (F005) — Fully implemented
- ✓ Phase 5: Env writer atomic (F011) — Fully implemented
- ✓ Phase 6: Capture core (F002) — Fully implemented
- ✓ Phase 7: Direct tests (F015) — Fully implemented
- ✓ Phase 8: Listener helpers (F017) — Fully implemented
- ✓ Phase 9: Replay skeleton (F016) — Fully implemented
- ✓ Phase 10: RunWatcher acquisition extraction (F003) — Fully implemented
- ✓ Phase 11: Test split (F014) — Fully implemented
- ✓ Phase 12: Docs dedupe (F007) and F001 record — Fully implemented

### Automated Verification Results

- ✓ Lockfile sync: `npm ci` — exit 0, found 0 vulnerabilities
- ✓ Audit: `npm audit` — exit 0, found 0 vulnerabilities
- ✓ Type checking: `npm run typecheck` — exit 0, no errors
- ✓ Lint: `npm run lint` — exit 0, Checked 112 files, no fixes applied
- ✓ Full test suite: `npm test` — tests 940, pass 940, fail 0 (bash shell)
- ✓ Focused suites: each plan command — exit 0. Counts: package-gates 3, judge-parse 11, state 29, env-file 8, linkedin-capture 19, glints-capture 21, replay-linkedin 13, replay-glints 23, judge-shared 14, linkedin-walk 1, fetch-threads 22, glints-walk 30, index 21. The four-file index command reports tests 44, pass 44, fail 0.
- ✓ Unused exports: `npm run knip` — exit 0, clean
- ✓ Circular check: `npm run check-circular` — exit 0, No circular dependency found
- ✓ Dependency check: `npm run check-deps` — exit 0, No depcheck issue
- ✓ Plan grep pins: HEALTH_CAP_STREAK has 0 matches in src. `rename(tempPath` has 1 match at src/state.ts:260. `stateTempPath(` occurs only in src/state.ts. Listener helper names occur 6 times across the three walk files. `runReplaySkeleton` occurs 5 times across the three replay scripts. `acquireWatcherPosts` occurs 3 times across src/watcher-acquisition.ts and src/index.ts.
- ✓ No regressions detected — the full suite covers each focused suite the plan names per phase

### Code Review Findings

#### Matches Plan:

- src/judge-cap.ts:12 — one HARD_FAIL_TICKS_TO_CAP definition. The file has zero imports. The graph index returns the same single Variable node at src/judge-cap.ts:12.
- src/judge-rotation.ts:45 — imports the leaf value. Lines 206 and 259 read the leaf value.
- src/judge-parse.ts:31 and src/judge-parse.ts:77 — both parse sites annotate the result as unknown. Both sites guard null and array values before narrowing. The cast pattern returns 0 matches.
- src/state.ts:250-269 — writeTextAtomic holds the single temp and rename body. Line 260 holds the only `rename(tempPath` match in src.
- src/env-file.ts:99 — the no-change `return false` sits before the writeTextAtomic call. The word writeFile has 0 matches in this file.
- src/capture-core.ts — three CAPTURE_* constant definitions occur in src, all in this file. The byte bound, the lazy session stamp, and the compact write keep the plan order.
- src/linkedin-walk.ts:234 — the seq mint sits in the synchronous callback prefix, before the text await.
- src/index.ts:282 — resolveSurfaces runs before the acquisition call. Line 294 wraps acquireWatcherPosts in timeStage.
- scripts/replay-skeleton.ts:54 — one runReplaySkeleton definition. package.json lists replay-skeleton in both gate operand lists.
- tests/index.test.ts, tests/index-notify.test.ts, tests/index-glints.test.ts, tests/index-health.test.ts — it counts are 21, 5, 9, 9 (total 44). lw-index matches are 5. after() matches are 4.
- package.json — the test script uses the recursive glob. The lint and format operand lists stay equal. madge and depcheck stay pinned.
- .github/workflows/ci.yml:40,43,46 — the circular and dependency steps sit after the knip step. No continue-on-error line exists in the file.
- .rpiv/guidance/architecture.md:86 — the F001 baseline size 826246 KiB stands in the record. The execution record dated 2026-12-09 stands in the same section.
- package-lock.json — depcheck resolves at 1.4.6. cross-spawn resolves at 7.1.2. The nested depcheck minimatch resolves at 3.1.5.

#### Deviations from Plan:

- package.json — the Phase 1 minimatch override is absent. The Phase 1 fallback path landed instead: depcheck stays at exact 1.4.6. An extra depcheck override for @babel/traverse is present. The audit command exits 0 and the dependency check exits 0. This record is a plan deviation. No action is required before commit.
- src/capture-core.ts:138 — the Phase 4 prefix pin reads 8 matches, not 9. Phase 6 moves both capture error prefixes into one templated throw in the core. The wrappers pass the verbatim prefixes. The capture suites pin the prefixes and pass under the full suite. The Phase 4 pin is superseded by Phase 6. No action is required.
- .rpiv/guidance/src/architecture.md:109 — the text describes a PAIRED constant with a local copy in judge-rotation. The implementation reads the judge-cap.ts leaf. src/judge-rotation.ts:35 holds the same stale comment. This gap affects comment and doc text only. No executable line changes. No action is required before commit.

#### Pattern Conformance:

- ✓ src/judge-cap.ts mirrors the src/judge-account.ts leaf shape. Both files carry zero imports.
- ✓ New modules use node: prefixed imports and .js ESM specifiers. Header comments match the sibling idiom.
- ✓ Each split test file owns one lazy temp dir and one after() cleanup. The staying describes remain in tests/index.test.ts.
- ✓ Replay scripts keep their public surfaces. REPLAY_NO_INPUT, ReplayDeps, ReplayResult, and runReplay stay exported from both scripts.
- ✓ The graph index was rebuilt in full during this run. Coverage then reports metadata_match for judge-cap.ts, capture-core.ts, watcher-acquisition.ts, replay-skeleton.ts, state.ts, and index.ts. Command evidence remains the authority for test results.

#### Potential Issues:

- npm test under a PowerShell host fails 11 tests in the commit-state-rebase script suite. The same command under bash reports tests 940, pass 940, fail 0. The single suite alone under bash reports pass 11, fail 0. The failing tests spawn the bash commit-back script as a subprocess. tests/commit-state-rebase.test.ts and scripts/commit-state-rebase.sh are byte-identical to HEAD (git diff --quiet exit 0). CI runs on Ubuntu with bash. No action is required before commit.
- TECH_DEBT_AUDIT.md sits untracked at the repo root with a pre-plan timestamp. Pipeline artifacts under .rpiv/artifacts/ are also untracked. No scope flag, baseline flag, goal flag, or acceptance flag was provided for this run. No quarantine manifest exists under .rpiv/artifacts/verdicts/.

### Manual Testing Required:

1. Phase 1 mutants (performed in this validation):
   - [x] F008 guard goes red on omission: the format script lost scripts/hooks, the guard exited 1 with AssertionError, and the restored package.json matched the backup hash exactly.
   - [x] F009 proof: tests/probe-sub/probe.test.ts ran under npm test with the line `✔ probe-sub passing assert`. The probe directory was deleted after the run.
   - [x] CI steps sit after the knip step at ci.yml lines 40, 43, and 46, with no continue-on-error line in the file.
   - [ ] Audit path record: write the fallback path into the Phase 1 commit message at commit time. The audit exit 0 proof is complete in this report. No Phase 1 commit exists yet, so the record step stays open until commit.
2. File confirms (performed in this validation):
   - [x] Phase 2: judge-cap.ts has zero imports. judge-rotation.ts imports the leaf at line 45.
   - [x] Phase 3: judge-parse.ts lines 31 and 77 annotate unknown at both parse sites. readVerdict excludes arrays before its cast.
   - [x] Phase 4: judge-health.ts imports the leaf and rides writeTextAtomic. linkedin-payload.ts calls now() at lines 126 and 130 in writePayloadAtomic.
   - [x] Phase 5: env-file.ts line 99 returns false before the write call. login-linkedin.ts awaits upsertDotEnvLine at line 209.
   - [x] Phase 6: capture-core.ts keeps the byte bound first, the lazy stamp second, and the compact write third. The capture and replay suites pass through both wrappers.
   - [x] Phase 8: linkedin-walk.ts line 234 mints the sequence in the synchronous prefix. The staged linkedin-walk suite passes.
   - [x] Phase 9: replay-linkedin.ts exports REPLAY_NO_INPUT and runReplay. The zero-argv pins pass under the full suite.
   - [x] Phase 10: index.ts lines 282, 294, and 295 show the partition before the timeStage-wrapped acquisition call.
   - [x] Phase 11: each split file owns one lazy temp dir, one after() cleanup, and a unique lw-index prefix. Counts stand in Matches Plan.
   - [x] Phase 12: doc pins pass (guidance links in both entry docs, restated enumerations at 0, canonical F001 baseline present, gate rows in both homes). The F001 execution record dated 2026-12-09 stands in .rpiv/guidance/architecture.md.

### Recommendations:

- Ready to commit — implementation is complete and validated.
- Record the depcheck 1.4.6 fallback path in the Phase 1 commit message at commit time.
- Correct the two stale comment spots (guidance PAIRED text and judge-rotation line 35) in a later docs pass. This item blocks nothing.
