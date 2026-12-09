# Tech Debt Audit — loker-watcher
Generated: 2026-12-09
Branch: ukind/feature/add-support-for-glints (4eda9a7)
Method: Phase 1 orientation (README, package.json, guidance docs, git log/churn, graph index), then Phase 2 dimension audit. Gates run live: typecheck pass, lint pass (102 files), knip clean, madge no cycles, depcheck clean, npm test 919 pass / 0 fail / 0 skipped. madge and depcheck are not pinned devDependencies; this audit ran them ad hoc via npx.

## Executive summary
- 0 Critical, 1 High, 6 Medium, 9 Low findings. No rewrite is recommended.
- Largest debt: committed state history. Loose git objects reached about 826 MB. The documented revisit trigger is 150 MiB.
- Second debt: the two capture sinks duplicate most logic. A fix must land twice.
- Third debt: `runWatcher` in src/index.ts spans about 372 lines (src/index.ts:250 to src/index.ts:622).
- The one critical npm audit advisory is dev-only. Path: lint-staged to execa to cross-spawn@7.0.6.
- Type discipline is clean: zero `as any`, zero ts-ignore, zero TODO/FIXME markers in src, scripts, tests.
- Zero skipped tests. No circular dependencies. No unused exports per knip.
- Four documentation sets restate the same pipeline. Each big change edits several sets together.

## Architectural mental model
One scheduled Actions run executes `runWatcher` in src/index.ts. Fetch arms load Threads in the hosted browser. LinkedIn posts arrive through a committed payload from the PC loop. Glints posts arrive through a hosted anonymous browser walk. The funnel then deduplicates, drops stale and seen posts, and sends survivors to an LLM judge pool. The judge fans out across accounts with probe-measured ceilings and a health circuit. Matches go out as one plain-text email digest. Judged ids persist to committed state files. Four state files have one writer each. The workflow commits state back after the run. Tests mirror src modules and mock all I/O seams. Guards (fail-visible config, atomic writes, notify-before-persist) match the guidance docs. No contradiction between docs and code was found in the sampled paths.

## Findings
| ID | Category | File:Line | Severity | Effort | Description | Recommendation |
|---|---|---|---|---|---|---|
| F001 | Resource hygiene | state/seen-posts.json:1 | High | S | seen-posts is 5.5 MB and changed in 3628 commits in 6 months. git count-objects on the shared object store shows about 826 MB loose objects and 19 packs (measured from this worktree; the store is shared). The N043 policy in .rpiv/guidance/architecture.md sets a revisit trigger at 150 MiB loose. The trigger has passed. | Run `git gc --aggressive` from a full clone, never from this worktree. Then re-measure loose size. Keep the no-schedule rule. |
| F002 | Architectural decay | src/linkedin-capture.ts:33, src/glints-capture.ts:69 | Medium | M | The capture sinks duplicate constants, session stamps, retention, and atomic writes. Same values at linkedin-capture.ts:48,67,70,120 and glints-capture.ts:83,95,98,143. Diff between files is 347 lines on files of 251 and 278 lines. | Extract one capture core with record and kind as parameters. Keep two thin public wrappers. |
| F003 | Architectural decay | src/index.ts:250 | Medium | L | `runWatcher` spans about 372 lines. The function owns thirteen dependency defaults, three fetch arms, funnel gates, heartbeat, digest, and persistence. src/index.ts carries 24 imports. | Extract the fetch-arm dispatch into one helper. Keep gate order in runWatcher. |
| F004 | Dependency debt | package-lock.json:1137 | Medium | S | npm audit reports critical cross-spawn advisories. `npm ls cross-spawn` proves dev-only path: lint-staged to execa to cross-spawn@7.0.6 (package.json devDependencies). Production code never spawns it. | Run `npm audit fix` and re-run gates. Pin madge and depcheck as devDependencies if audits must repeat. |
| F005 | Consistency rot | src/state.ts:256, src/judge-health.ts:314 | Medium | M | Seven writers share `stateTempPath` but each repeats mkdir, writeFile, rename, and unlink boilerplate. Sites include judge-ceilings.ts:140, glints-leg.ts:146, linkedin-payload.ts:134, linkedin-capture.ts:201, glints-capture.ts:227. | Add one `writeTextAtomic(path, text, nowMs)` helper in state.ts. Migrate writers one at a time. |
| F006 | Type & contract debt | src/judge-rotation.ts:68, src/judge-health.ts:47 | Medium | S | Rotation keeps a local twin of HARD_FAIL_TICKS_TO_CAP from src/judge-health.ts:47. Comments require the values to stay equal. No test asserts equality. A drift silently changes health capping. | Add one equality test, or move the constant to judge-shared.ts and import it in both places. |
| F007 | Documentation drift | README.md:1, AGENTS.md:1, .rpiv/guidance/src/architecture.md:1 | Medium | M | Four doc sets restate the pipeline stages, the state files, and the commands. Six-month churn counts: README 30, AGENTS.md 19, guidance files 15 to 20 each. Feature commits touch several sets at once (934455f, then 4eda9a7 for docs alone). | Keep one doc set as source of truth per topic. Replace restatements with links to that set. |
| F008 | Consistency rot | package.json:13 | Low | S | The lint scope and the format scope are two hand-kept file lists. Format omits scripts/hooks (package.json:15). A new script file gets no lint until a human edits both strings. | Derive both lists from one glob, or add a test that compares the two lists. |
| F009 | Test debt | package.json:11 | Low | S | The test command uses the glob tests/*.test.ts. A test in a subdirectory never runs. Silent non-execution looks like a pass. | Use a recursive glob in the test command, or add a guard test that lists test files. |
| F011 | Error handling | src/env-file.ts:101 | Low | S | `upsertDotEnvLine` writes .env with one direct writeFile call. A crash mid-write leaves a partial .env. Every state writer uses temp plus rename instead. | Reuse the atomic write helper from F005 for the .env path. |
| F013 | Type & contract debt | src/judge-parse.ts:31 | Low | S | `JSON.parse` results get cast with `as` at the boundary (also judge-parse.ts:86). Strict flags catch misuse later, but the cast hides shape faults at the parse point. | Validate with a type guard first. Keep the cast only after the guard passes. |
| F014 | Test debt | tests/index.test.ts:1 | Low | M | tests/index.test.ts is 2023 lines, the largest test file. Gate, fetch-arm, and alarm cases sit in one file, so navigation and failure isolation cost time. | Split by gate: parked, heartbeat, digest, exhaustion. Keep shared doubles in one helper module. |
| F015 | Test debt | src/linkedin-walk.ts:118 | Low | S | No test file imports linkedin-walk.ts or judge-shared.ts directly. Both run through orchestration tests (linkedin-fetch.test.ts, judge.test.ts). A walk-only regression needs an orchestration failure to surface. | Add one direct walk test with a staged page double. Add one judge-shared pick test. |
| F016 | Architectural decay | scripts/replay-linkedin.ts:60, scripts/replay-glints.ts:47 | Low | M | The replay scripts each reimplement session listing and schema checks over their capture sink. replay-linkedin.ts is 707 lines, the largest script. | Extract the session-walk skeleton. Keep the parser call per script. |
| F017 | Consistency rot | src/fetch-threads.ts:169, src/linkedin-context.ts:166 | Low | M | Response-listener wiring repeats in three walks. Each site attaches page.on handlers with local bookkeeping. A listener leak fix must land in every walk. | Extract one small attach helper per walk shape. Keep timing logic in the walks. |
| F018 | Dependency debt | package.json:42 | Low | S | knip gates dead exports in CI, but madge and depcheck are not installed. Cycle and unused-dependency checks need an ad hoc npx run with network access. | Add madge and depcheck to devDependencies, or document the knip-only policy. |

Nothing material in these dimensions: security hygiene beyond F004 (secrets are env-only, no hardcoded credentials found); type debt beyond F006 and F013 (zero any, zero ts-ignore); error handling beyond F011 (no empty catches found).

## Top 5 — fix these first
1. **F001 — Run git gc once.** Diff sketch: no code change. Run `git gc --aggressive` in a full clone (not this worktree; the object store is shared), then `git count-objects -v`. Confirm loose size falls under 150 MiB. Record the date in the N043 policy.
2. **F006 — Pin the paired constant.** Diff sketch: add one test in tests/judge-rotation.test.ts that imports both constants and asserts equality. Better: move HARD_FAIL_TICKS_TO_CAP to judge-shared.ts, import it in judge-health.ts and judge-rotation.ts, delete the local twin.
3. **F004 — Fix the dev advisory.** Diff sketch: run `npm audit fix`, then `npm test`. Confirm cross-spawn leaves the tree or reaches a fixed version. No production code changes.
4. **F002 — Extract the capture core.** Diff sketch: create `capture-core.ts` with sessionStamp, retention prune, and atomic record write. Pass prefix, schema version, and record type as parameters. linkedin-capture.ts and glints-capture.ts keep only their record builders.
5. **F005 — One atomic write helper.** Diff sketch: add `writeTextAtomic` beside `stateTempPath` in src/state.ts:237. Migrate judge-ceilings.ts:130 first (smallest writer), then the rest. Each migration deletes about 15 lines.

## Quick wins
- [ ] F001: git gc --aggressive from a full clone; verify loose size.
- [ ] F004: npm audit fix; re-run npm test.
- [ ] F006: assert HARD_FAIL_TICKS_TO_CAP equality in one test.
- [ ] F008: compare lint and format scopes in one test.
- [ ] F009: make the test glob recursive.
- [ ] F011: write .env through the atomic helper.
- [ ] F013: guard before the cast in judge-parse.ts.

## Things that look bad but are actually fine
- The bare catch at src/config-file.ts:241 looks like a swallow. It rethrows a named error with the file path and the bad value. Correct shape.
- readFileSync in src/env-file.ts:58 and src/linkedin-session.ts:110 looks like blocking I/O. Both run once at PC-script startup. No hot path exists.
- console.log output looks unstructured. The timing and stage lines form a grep contract for Actions logs. Tests pin several strings. Keep the strings.
- The direct writeFile at src/threads-session.ts:56 looks non-atomic. The file sits in a fresh mkdtemp directory with one consumer. A partial write fails that run only, and cleanupSessionDir removes the directory.
- Three Playwright import quarantine sites look duplicated. The split keeps Playwright out of test imports and keeps strictFunctionTypes doubles small. Guidance records the reason.
- Committed state in git looks wrong for a 5.5 MB file. The fresh-VM runner has no other durable store, and the N043 policy accepts the cost with a gc trigger. Only the passed trigger is debt (F001).
- The paired structural slice OutcomeLedgerState (src/judge-health.ts:87) looks like needless duplication. It preserves the zero-runtime-import identity of judge-rotation.ts. Only the paired constant lacks a guard (F006).
- The glints explore fallback breaks the robots rule. The break is deliberate, leg-visible in capture kind, and bounded to the challenge arm.
- Zero TODO markers can look like missing tracking. Work items live in guidance docs and commit history instead. No stale comment debt resulted.

## Open questions for the maintainer
- F019 (removed from findings): parser row-parsing cost at src/linkedin-parser.ts:141 has no measurement. Measure parse time per tick before rating it debt.
- F021 (removed from findings): platform wiring spreads across five sites (src/config-file.ts:423). Is a fourth platform planned? The spread may be acceptable for three platforms.
- F010 (moved to open questions): no coverage metric exists (package.json:11). Is the absence a decision or an omission?
- F012 (moved to open questions): console logging has no levels (src/index.ts:379). Does any consumer parse log lines besides a human?
- F001: Has a gc run happened since the N043 policy? Loose objects measure about 826 MB in this clone. If gc ran here, this clone is stale and the finding shrinks.
- F011: Is a partial .env write acceptable on the PC scripts, given the operator can re-run login?
