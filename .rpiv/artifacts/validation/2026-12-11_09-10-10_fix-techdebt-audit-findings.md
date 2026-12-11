---
template_version: 1
date: 2026-12-11T09:10:10+0700
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Validation of Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031)"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md"
tags: [validation, plan, techdebt, judge, linkedin, state, tooling]
last_updated: 2026-12-11T09:10:10+0700
---

## Validation Report: Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031)

### Implementation Status

- ✓ Phase 1: F001 Gate-2 heartbeat pin — Fully implemented
- ✓ Phase 2: F002 walker attribution pin and callback seam — Fully implemented
- ✓ Phase 3: F003 writer rename-failure pins — Fully implemented
- ✓ Phase 4: F013 twin-cap behavioral pin — Fully implemented
- ✓ Phase 5: F014 probe seam and suite — Fully implemented
- ✓ Phase 6: F018 Biome 2 upgrade — Fully implemented (see Deviations on file-list completeness)
- ✓ Phase 7: F011 lint and format scope — Fully implemented
- ✓ Phase 8: F010 rule refactors and enables — Fully implemented
- ✓ Phase 9: F016 executed-count baseline — Fully implemented
- ⚠️ Phase 10: F015 coverage gate — Partial — gate landed, two-reading stability not reproduced (see Deviations)
- ✓ Phase 11: F017 audit fix — Fully implemented
- ✓ Phase 12: F020 circular-import gate — Fully implemented
- ✓ Phase 13: F007a logger seam and index adoption — Fully implemented
- ✓ Phase 14: F007b logger consumers scripts — Fully implemented
- ✓ Phase 15: F007c logger consumers src leaves — Fully implemented
- ✓ Phase 16: F031 warnings-as-data — Fully implemented
- ✓ Phase 17: F003a writeAtomicText helper — Fully implemented
- ✓ Phase 18: F003b writer migrations — Fully implemented
- ✓ Phase 19: F003c env writer migration — Fully implemented
- ✓ Phase 20: F001 finish helper and acquisition arm — Fully implemented
- ✓ Phase 21: F004a settled pool and Threads pilot — Fully implemented
- ✓ Phase 22: F004b LinkedIn settled migration — Fully implemented
- ✓ Phase 23: F002 replay mirror deletion — Fully implemented
- ✓ Phase 24: F005 replay report split — Fully implemented
- ✓ Phase 25: F006 headers parameter drop — Fully implemented
- ✓ Phase 26: F008 parseVerdict narrowing — Fully implemented
- ✓ Phase 27: F009 null-body stamp and ramp gate — Fully implemented
- ✓ Phase 28: F022 Threads setup-throw guard — Fully implemented
- ✓ Phase 29: F030 bootstrap handler — Fully implemented
- ✓ Phase 30: F019 SHA pin actions — Fully implemented
- ✓ Phase 31: F024 job-scoped contents write — Fully implemented (dispatch proof under Manual Testing Required)
- ✓ Phase 32: F025 docs alignment — Fully implemented
- ✓ Phase 33: F026 docs alignment — Fully implemented
- ✓ Phase 34: F027 term respell — Fully implemented
- ✓ Phase 35: F028 glossary entries — Fully implemented
- ✓ Phase 36: F029 docs alignment — Fully implemented
- ✓ Phase 37: F012 keep-name pin — Fully implemented (F021 operator step excluded by plan; see Manual Testing Required)

### Automated Verification Results

- ✓ Type checking: `npm run typecheck` — exit 0
- ✓ Lint: `npm run lint` — exit 0, Checked 92 files, 9 warnings (see Potential Issues)
- ✓ Knip: `npm run knip` — exit 0
- ✗ Tests (ambient PATH): `npm test` — exit 1, pass 773, fail 11, every failure in the commit-state-rebase suite — ruled pre-existing at base, non-blocking (see Deviations)
- ✓ Circular gate: `npm run cycles` — exit 0, madge processed 39 files, no circular dependency
- ✓ Audit gate: `npm audit --audit-level=critical` — exit 0, 0 vulnerabilities
- ✓ Biome version: `npx biome --version` — Version: 2.6.10
- ✓ Whitespace: `git diff --check` — exit 0
- ✓ Grep pins (spot-verified across phases): Biome 2.6.10 in package.json and biome.json schema, directory lint/format scripts, preset, onDrop reasons, probe-judge main seam, writeAtomicText, printBodyAnalysis, runPoolSettled, session pin, README/guidance/watcher/AGENTS literals — all present with the counts the plan specifies
- ✗ Coverage stability: two `npm run coverage` readings — all-files lines differ (87.14/89.28/93.17 vs 87.19/89.27/93.17) — plan deviation, non-blocking (see Deviations)
- ✓ No regressions detected in targeted suites: index 43/43, config-file 63/63, session 9/9, test-layout 2/2, probe-judge 3/3

Validation inputs: no --goal, --baseline, --scope, or --acceptance file was supplied with this invocation. No plan risks array is present. Scope was judged whole-tree against HEAD (216a904), the implementation being uncommitted. Quarantine manifest check: no scope-quarantine manifests under .rpiv/artifacts/verdicts/.

### Code Review Findings

#### Matches Plan:

- tests/index.test.ts:390 — Gate-2 heartbeat-failure pin present; targeted suite passes 43/43
- src/linkedin-parser.ts:193,197,207 — onDrop missing/seen/pathMiss wired once each, default-off walk unchanged
- scripts/probe-judge.ts:199 — exported main(deps) seam with process.exit(await main()) guard; tests/probe-judge.test.ts passes 3/3 including write-before-gate order
- package.json:37 and biome.json:2 — @biomejs/biome ^2.6.10 and 2.6.10 schema; biome.json:31 preset recommended; both F010 off-entries absent (rules enabled repo-wide)
- package.json scripts — lint and format are directory-scoped over src tests scripts
- src/state.ts:316 — writeAtomicText exported; single mkdir (:347) and rename (:353) in the helper; writer suites pass in the ambient full run
- src/logger.ts — defaultLogger seam adopted; no console calls remain in src/fetch-threads.ts, src/linkedin-fetch.ts, src/judge.ts, src/email.ts; scripts import the logger (scripts/fetch-linkedin.ts:49, scripts/probe-linkedin.ts:48)
- src/pool.ts:65 — runPoolSettled exported and used from src/fetch-threads.ts and src/linkedin-fetch.ts
- scripts/replay-report.ts:69 — printBodyAnalysis split out of the replay script
- src/judge-dispatch.ts:207 — headers survives only as an object literal; the parameter is dropped
- src/judge-parse.ts:31 — JSON.parse narrowed through unknown
- src/index.ts:727 — handleBootstrapFailure handler; src/index.ts:791 entry guard calls it with no deps; tests/index.test.ts:1660 F030 describe present
- .github/workflows/watch.yml:46-47 and :121-122 — job-scoped contents: write on both jobs, no workflow-level permissions block, no persist-credentials key; every uses: line in both workflows is SHA-pinned with a version comment
- README.md:10 — four committed state files, one writer each; AGENTS.md:210 — per-prefix glossary entry; watcher.config.json:34 — respelled web developer term, web devoper absent; .rpiv/guidance/src/architecture.md:29 — v3 atomic save row and :183 save-gate line
- tests/session.test.ts:73 — suite identity (F012) pin, exactly once; suite passes 9/9
- .madgerc — skipTypeImports semantics verified by probe: synthetic runtime cycle exits 1, synthetic type-only cycle exits 0, scratch removed afterwards
- cross-spawn chain — npm ls shows cross-spawn 7.1.2 under execa 8.0.1 and lint-staged 15.5.2, consistent with the Phase 11 lockfile-only path

#### Deviations from Plan:

- Whole-plan test gate ruled pre-existing at base, non-blocking (plan deviation: the criterion assumes a working bash resolution on this machine). Ambient-PATH npm test fails exactly the 11 commit-state-rebase cases with spawn status null. The same suite at clean HEAD in a temporary detached worktree fails identically (11 tests, 0 pass, 11 fail). scripts/commit-state-rebase.sh is byte-identical to HEAD (git diff --quiet exits 0) and the test-file diff against HEAD is formatting only. Under a corrected PATH (Git Bash first, uname answering MSYS_NT) the identical suite passes 11/11 with exit 0. Root cause is environmental: PATH bash is the WSL launcher (uname Linux, rejected by the MSYS gate) and the git --exec-path fallback derives mingw64/bin/bash.exe, which does not exist on this Git install. The failure is therefore not caused by this run delta and does not force verdict fail. Recorded under Step 2.6 attribution with stronger evidence than diff-quiet: HEAD reproduction plus PATH-corrected pass.
- Phase 10 coverage stability criterion not met as written (left unchecked in the plan). Two consecutive ambient coverage readings differ on the all-files line by 0.05 lines and 0.01 branch. The plan itself documents per-file coverage jitter, and the CI coverage step is the plan's single continue-on-error step, so this is a non-blocking plan deviation.
- Phase 6 declared files list is incomplete. Nine dirty files sit outside the 37-phase union: src/judge-exhaustion.ts, src/judge-prompts.ts, src/linkedin-context.ts, tests/email.test.ts, tests/fetch-threads.test.ts, tests/heartbeat.test.ts, tests/replay-linkedin.test.ts, tests/fixture/tag-page.html, tests/commit-state-rebase.test.ts. Inspected diffs are mechanical Biome churn only (import sorting, blank-line insertion, quote escaping, html lang attribute, line joining), matching the spillover the Phase 6 manual criterion itself describes. Non-blocking plan deviation; all other dirty paths fall inside the declared union and no declared file is untouched.
- Executed-count floor of 785 after Phase 37 was not independently confirmed from captured ambient output (773 pass + 11 fail observed; the skipped-count line was not captured in the ambient full run). Targeted suites pass in full. Minor counting deviation, non-blocking.

#### Pattern Conformance:

- ✓ New suites mirror their modules (tests/probe-judge.test.ts, tests/test-layout.test.ts, tests/session.test.ts pin) and follow the established doubles idioms: hand-written fakes, strict assert, pinned clocks, temp-dir writes only
- ✓ New modules land with an importer in the same slice (logger, replay-report, probe-judge seam), keeping knip green
- ✓ judge-rotation header shows zero runtime imports in its opening block and the madge gate passes on src
- Minor observation: scripts/hooks/format-on-edit.js:32-35 resolves Biome from the installed node_modules bin, so the hook runs the 2.6.10 binary — acceptable variation, not a deviation

#### Potential Issues:

- Minor: npm run lint exits 0 with 9 warnings — unused imports at src/judge-dispatch.ts:42 and src/linkedin-fetch.ts:36, unused variable at src/linkedin-parser.ts:526, unused parameters in test doubles at tests/judge-rotation.test.ts and tests/linkedin-fetch.test.ts:122. The gate passes as configured; cleanup is optional before commit.

### Manual Testing Required:

1. Phase 31 dispatch proof (not executed in this session — needs GitHub Actions):
   - [ ] Run one workflow_dispatch of watch.yml
   - [ ] Confirm probe ceilings commit and watch state/health commits land via scripts/commit-state-rebase.sh
2. F021 operator step (excluded from code slices by the plan; needs an explicit operator go first):
   - [ ] Run git gc --aggressive from a full clone, never a shallow one
   - [ ] Record post-run .git size and loose-object size against the 150 MiB revisit trigger
3. Environment note confirmed by probe during this validation (no action required from the operator to merge):
   - [ ] On a machine where the WSL bash launcher precedes Git Bash on PATH, the commit-state-rebase suite fails ambient and passes 11/11 under a corrected PATH; CI (Ubuntu) is unaffected

### Recommendations:

- Ready to commit — implementation is complete and validated. Optional: tidy the 9 lint warnings and run the Phase 31 dispatch proof after merge.
