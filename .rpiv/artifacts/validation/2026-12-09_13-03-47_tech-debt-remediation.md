---
template_version: 1
date: 2026-12-09T13:03:47+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validation of Tech-debt remediation, 16 findings in 12 gated slices"
status: ready
verdict: fail
blockers:
  - { id: b1, command: "npm audit", file: "package-lock.json", line: 3537 }
parent: ".rpiv/artifacts/plans/2026-12-09_12-28-45_tech-debt-remediation.md"
tags: [validation, tech-debt-remediation, gated-slices]
last_updated: 2026-12-09T13:03:47+0700
---

## Validation Report: Tech-debt remediation, 16 findings in 12 gated slices

### Implementation Status

- ⚠️ Phase 1: Package gates (F004, F008, F009, F018) — Partially implemented (see Findings)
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
- ✓ Phase 12: Docs dedupe (F007) and F001 record — Fully implemented. The F001 operator gc step stays open by plan design. See Manual Testing Required.

### Automated Verification Results

- ✓ Type checking: `npm run typecheck` — exit 0, no errors
- ✓ Lint: `npm run lint` — exit 0, Checked 112 files, no fixes
- ✓ Full test suite: `npm test` — tests 940, pass 940, fail 0
- ✓ Unused exports: `npm run knip` — exit 0, clean
- ✓ Circular check: `npm run check-circular` — exit 0, No circular dependency found
- ✓ Dependency check: `npm run check-deps` — exit 0, No depcheck issue
- ✓ Lockfile sync: `npm ci` — exit 0
- ✓ Package gates guard: `npx tsx --test tests/package-gates.test.ts` — pass 3, fail 0
- ✗ Audit: `npm audit` — exit 1, 2 moderate findings via depcheck and minimatch in the dev tree. The cross-spawn scope passes at 7.1.2. The command as written fails.
- ✓ No regressions detected — the full suite covers every focused suite the plan names per phase

### Code Review Findings

#### Matches Plan:

- src/judge-cap.ts:12 — single HARD_FAIL_TICKS_TO_CAP definition, zero imports. src/judge-rotation.ts:45 imports the leaf. HEALTH_CAP_STREAK returns 0 matches in src.
- src/judge-parse.ts:31 and src/judge-parse.ts:77 — both parse sites use unknown with non-null and non-array guards. The cast pattern returns 0 matches.
- src/state.ts:260 — one rename(tempPath) body for all migrated writers. stateTempPath( returns 0 matches in the eight migrated files.
- src/env-file.ts:99 and src/env-file.ts:102 — the no-change return false sits before the writeTextAtomic call. writeFile returns 0 matches in this file.
- src/capture-core.ts:114, src/capture-core.ts:123, src/capture-core.ts:130 — the byte bound runs first, the session stamp mints lazily, then the compact write runs. Retention prune follows with a swallowed failure.
- src/linkedin-walk.ts:234 and src/linkedin-walk.ts:288 — the seq mint sits in the synchronous prefix. The attach call sits before page.goto at line 291.
- src/index.ts:294 — timeStage wraps the acquireWatcherPosts call. Partition and resolveSurfaces sit before the call at line 282.
- tests/index.test.ts, tests/index-notify.test.ts, tests/index-glints.test.ts, tests/index-health.test.ts — it( counts are 21, 5, 9, 9 (total 44). lw-index matches are 5. after( matches are 4.

#### Deviations from Plan:

- package-lock.json:3537 — `npm audit` exits 1 with 2 moderate findings (depcheck via minimatch, GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4). The base lock at HEAD has no depcheck or madge entry. Phase 1 adds both devDependencies, so the findings sit inside the run delta. The Phase 1 text scopes the audit check to cross-spawn. That scope passes. The command as written still fails, and the cross-spawn scope does not override the failed command. Blocker b1.
- Phase 4 prefix count reads 8, not the plan pin of 9. Phase 6 collapses both capture writers into one templated throw at src/capture-core.ts:138. The wrappers pass the verbatim prefixes at src/linkedin-capture.ts:139 (capture) and src/glints-capture.ts:165 (glints-capture). Behavior matches the combined plan. The Phase 4 pin is superseded by Phase 6. No action required.
- Phase 12 F001 operator gc step stays open in the plan. The plan text forbids the run in this shared worktree. Current read-only measurement: count 7232, size 850532 KiB loose. The guidance record at .rpiv/guidance/architecture.md:86 keeps the 826246 KiB baseline and makes no completion claim. No action required before commit.

#### Pattern Conformance:

- ✓ src/judge-cap.ts mirrors the src/judge-account.ts leaf shape. Both files carry zero imports.
- ✓ New modules use node: prefixed imports and .js ESM specifiers. Header comments match the sibling idiom.
- ✓ Each split test file owns one lazy temp dir and one after() cleanup. The staying describes remain in tests/index.test.ts.
- ✓ Replay scripts keep their public surfaces. REPLAY_NO_INPUT, ReplayDeps, ReplayResult, and runReplay stay exported from both scripts.

#### Potential Issues:


- TECH_DEBT_AUDIT.md sits untracked at the repo root. File time is 2026-12-09 10:39, before the plan time of 12:28. The file is a pre-plan audit input, not an implementation write. All modified and untracked code files fall inside the declared phase file lists. The pipeline artifacts under .rpiv/artifacts/ are also untracked. No scope flag, baseline flag, goal flag, or acceptance flag was provided for this run. No quarantine manifest exists under .rpiv/artifacts/verdicts/.

### Manual Testing Required:

1. Phase 1 mutants (performed in this validation):
   - [x] F008 guard goes red on omission: removed scripts/hooks from the format script (line 17), guard exit 1 with AssertionError, restored byte-identical (cmp pass), guard pass 3 again.
   - [x] F009 proof: created tests/probe-sub/probe.test.ts, npm test ran 941 tests with the probe present, probe dir deleted.
   - [x] CI order read: .github/workflows/ci.yml lines 40, 43, 46 run knip, check-circular, check-deps in order. No continue-on-error match exists.
2. Structural manual checks (performed in this validation):
   - [x] Phases 2 to 11 file reads and grep pins pass. Evidence lines are in Matches Plan and in the command outputs of this run.
   - [x] Phase 12 reads: README keeps cron-job.org, THREADS_SESSION_STATE, probe-glints, linkedin-chain. AGENTS keeps Fail visible, State writes stay atomic, and the six gates. All five guidance link targets exist on disk.
3. F001 operator step (remaining, by plan design):
   - [ ] From a full clone only, run git gc --aggressive, then git count-objects -v. Append the execution date and the post-gc loose size to the F001 record in .rpiv/guidance/architecture.md. This worktree shares the object store at H:/fork/loker-watcher, so the gc run must not run from here.

### Recommendations:

- Fix the audit findings in package-lock.json, or revise the Phase 1 audit criterion through /skill:revise. Then re-run /skill:validate. Do not commit on a fail verdict.
- Run the F001 gc step from a full clone. Append date and size to the guidance record after the run.
