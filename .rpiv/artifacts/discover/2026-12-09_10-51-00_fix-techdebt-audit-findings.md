---
date: 2026-12-09T10:51:00+0700
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Fix and validate all tech debt in TECH_DEBT_AUDIT.md"
tags: [intent, frd, techdebt, judge, linkedin, state]
status: ready
last_updated: 2026-12-09T10:51:00+0700
last_updated_by: Yogiswara Utama
---

# FRD: Fix and validate all tech debt in TECH_DEBT_AUDIT.md

## Summary

This work fixes every finding in TECH_DEBT_AUDIT.md. Each finding lands in one slice. Missing test pins land before the code moves. F021 stays a separate operator step.

## Problem & Intent

The developer stated the intent in these words:

> fix and validate all the techdebt reported in @TECH_DEBT_AUDIT.md

The developer picked this framing for the person who hits the problem:

> Maintainer

## Goals

- The maintainer can change the F001, F002, and F003 seams with safety. Test pins must prove that behavior stays the same.
- Every finding from F001 to F031 gets a fix and a validation run. F012 keeps the old test file name. F021 runs as a separate operator step.
- The gates pass after each slice. The final run passes typecheck, lint, tests, knip, and audit.

## Non-Goals

- No rename of `tests/session.test.ts`. The test guidance calls the drift grandfathered.
- No automatic `git gc` in the code slices. F021 needs a full clone and an explicit go.
- No new shipped features. No merge of the judge modules back together.
- No behavior redesign past the fixes that findings prescribe.

## Functional Requirements

1. F001 must extract the acquisition arm and one shared persist helper from `runWatcher` (`src/index.ts:233`). Gate order and comments must stay.
2. F002 must give the parser walker a drop observer hook (`src/linkedin-parser.ts:157`). Replay must call the shared walker. The replay mirror must go.
3. F003 must add `writeAtomicText` next to `stateTempPath` (`src/state.ts:310`). Seven writers must migrate. The `.env` writer must migrate last.
4. F004 must add a settled-results pool variant. The LinkedIn walk must migrate first. The change must record deleted side-array code.
5. F005 must split replay report formatting into `scripts/replay-report.ts`. `analyzeBody` must stay pure over parser output.
6. F006 must extract a pure `classifyAttemptResponse`. The attempt loop must keep pin and rewind decisions.
7. F007 must add a logger seam with `log`, `warn`, and `error`. The default must be console. Injection must start at `src/index.ts`.
8. F008 must parse the single verdict from `unknown` with null and array guards (`src/judge-parse.ts:31`).
9. F009 must parse the LLM response body as `unknown`. Reads must narrow before use (`src/judge-dispatch.ts:207`).
10. F010 must re-enable `noNonNullAssertion` (`biome.json:26`). `noAssignInExpressions` must scope to the two parser files.
11. F011 must replace script enumeration with directory arguments, or add a lint-scope test (`package.json:13`). Biome `.sh` handling must get confirmation first.
12. F012 must keep the name `tests/session.test.ts`. Test guidance calls the drift grandfathered. The file must not rename.
13. F013 must add a test that checks the twin values stay equal (`src/judge-rotation.ts:68`, `src/judge-health.ts:47`). The zero-runtime-import identity must stay.
14. F014 must inject resolution, ramp, and exit into the probe entry (`scripts/probe-judge.ts:226`). A test must pin write-then-exit order and exit codes.
15. F015 must add a non-gating coverage report to CI logs (`package.json:11`). A gate must wait for two stable readings.
16. F016 must quote a recursive test glob, or add a flat-layout assertion (`package.json:11`). Windows glob expansion must get verification.
17. F017 must remove the `cross-spawn` critical (`package.json:39`). A fresh `npm audit` must confirm the removal.
18. F018 must upgrade Biome in its own commit (`package.json:35`). Format and lint must run in the same change.
19. F019 must pin third-party actions to full commit SHAs (`.github/workflows/ci.yml:21`). Dependabot must propose later bumps.
20. F020 must add an `npm audit` step that fails on critical (`.github/workflows/ci.yml:28`). Madge must get TS ESM config, or the claim must drop.
21. F021 must stay a separate operator step. `git gc --aggressive` must run from a full clone after an explicit go. The guidance must record the new baseline after the run.
22. F022 must wrap Threads context setup after launch in try/catch (`src/fetch-threads.ts:150`). A throw must close the browser and rethrow the original error.
23. F023 must set `mode: 0o600` on the cookie temp write (`scripts/login-linkedin.ts:102`). The login suite must assert mode or ACLs.
24. F024 must move `contents: write` to job level for committing jobs (`.github/workflows/watch.yml:13`). Research must confirm the rebase script with job-scoped credentials first.
25. F025 must rewrite the README state paragraph as four files (`README.md:10`). The paragraph must name schema v3 and one writer per file.
26. F026 must rewrite README steps 5 and 6 for pending pairs (`README.md:31`). The per-key fallback rule must get one sentence.
27. F027 must fix or delete `web devoper` (`watcher.config.json:34`). Config validation must gain a duplicate-term check, or research must reject that part with a reason.
28. F028 must add a ticket-prefix glossary to `AGENTS.md`, or expand first use in each file header (`src/browser-constants.ts:2`). References must stay.
29. F029 must update the guidance state line to v3 (`.rpiv/guidance/src/architecture.md:29`). `judgedPairs` must sit next to `seenPostIds`.
30. F030 must thread resolved env into bootstrap helpers, or comment the pre-deps reason (`src/index.ts:644`).
31. F031 must return duplicate warnings as data from the validator (`src/config-file.ts:314`). Callers must print warnings through the F007 logger seam.

## Non-Functional Requirements

- **Performance**: No shipped latency target applies. Each slice must pass the gates before the next slice starts.
- **Security**: F017 must remove the critical advisory. F019 must pin actions to full SHAs. F023 must set mode `0o600` on the cookie write. F024 must scope `contents: write` to committing jobs. No secret may enter the repo.
- **UX / Accessibility**: Not applicable to this CLI pipeline. The README must match the shipped per-surface keyword-pair model.
- **Reliability**: Behavior must stay the same except where a finding prescribes a fix. Missing pins must land before code moves. Atomic writers must keep unlink-on-error and named errors. Parsers must never throw.

## Constraints & Assumptions

- Strict TypeScript flags stay on. The runtime stays Node 22 or newer with ESM. Tests stay offline.
- `judge-rotation.ts` keeps zero runtime imports. Research must pick the F013 mechanism under that rule. An export or a shared constant can carry the pin.
- F021 runs only from a full clone. F021 runs only after an explicit go from the operator.
- No new runtime dependency may enter without a stated need. Coverage and audit tooling stay in dev and CI.
- The audit file lines match commit 216a904 for the probed seams. Graph coverage read `no_recorded_issue` for 17 paths. That signal is best-effort only.
- Existing tests pin most gate behavior. Three gaps need pins first. The gaps are Gate 2 order on heartbeat failure, walker drop reasons per reason, and unlink-on-error for five writers.

## Acceptance Criteria

- [ ] After each finding slice, `npm run typecheck` exits 0 and `npm run lint` exits 0 and `npm test` exits 0.
- [ ] The final state passes `npm run knip` with no output. A fresh `npm audit` reports no critical result.
- [ ] New pins pass for Gate 2 heartbeat-failure order, walker drop reasons, unlink-on-error writers, twin equality, and probe write-then-exit order.
- [ ] `grep -c textFromChildrenInstrumented scripts/replay-linkedin.ts` prints 0. Replay calls the shipped parser walker.
- [ ] The README names four state files. README steps 5 and 6 describe pending pairs and the per-key fallback.
- [ ] `watcher.config.json` contains no `web devoper` term. `tests/session.test.ts` keeps the old name.
- [ ] F021 stays closed until the operator run finishes. The guidance then records the new loose-object size and the run date.

## Recommended Approach

Land one finding per slice in risk order. Add missing pins before each code move. Run typecheck, lint, and test after each slice. Research validates this shape against the codebase.

## Decisions

### Intent: maintainer
**Question**: What problem does fixing the tech debt in TECH_DEBT_AUDIT.md solve, and who hits that problem today? What does success look like for that person?
**Recommended**: n/a — `intent` question
**Chosen**: Maintainer
**Rationale**: The developer picked the maintainer framing and used the words "fix and validate all the techdebt".

### F001 seam changes
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4
**Recommended**: Change it
**Chosen**: Change it
**Rationale**: evidence: `src/index.ts:233` plus confirmed. Graph line reads `src.runWatcher Function src/index.ts 233-586`.

### F002 seam changes
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4
**Recommended**: Change it
**Chosen**: Change it
**Rationale**: evidence: `src/linkedin-parser.ts:157`, `scripts/replay-linkedin.ts:215` plus confirmed.

### F003 seam changes
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4
**Recommended**: Change it
**Chosen**: Change it
**Rationale**: evidence: `src/state.ts:310` plus confirmed. Seven writers repeat the temp-file body.

### F013 seam changes
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4
**Recommended**: Change it
**Chosen**: Change it
**Rationale**: evidence: `src/judge-rotation.ts:68`, `src/judge-health.ts:47` plus confirmed. No test checks equality.

### Scope: all 31 findings
**Question**: Which findings does this work cover?
**Recommended**: All 31 findings
**Chosen**: All 31 findings
**Rationale**: The developer input says "fix and validate all the techdebt". The word "all" sets the scope.

### F021 handling
**Question**: How does this work treat F021, the git gc item in TECH_DEBT_AUDIT.md?
**Recommended**: Separate operator step
**Chosen**: Separate operator step
**Rationale**: `git gc --aggressive` rewrites git storage. The audit requires a full clone. An explicit go must come before the run.

### Delivery shape: slice per finding
**Question**: How does the work land? Each finding lands alone in a slice, or all findings land in one large change?
**Recommended**: Slice per finding
**Chosen**: Slice per finding
**Rationale**: A slice keeps rollback per finding. The cost is more gate runs.

### Behavior stays the same
**Question**: May this work change shipped behavior, or must behavior stay the same except where a finding prescribes a fix?
**Recommended**: Same behavior
**Chosen**: Same behavior
**Rationale**: Refactor slices must prove no behavior drift. Prescribed fixes stay as the only exceptions.

### Pins land first
**Question**: The probe found seams with no test pin. Add pins before code moves, or rely on tests that exist?
**Recommended**: Add pins first
**Chosen**: Add pins first
**Rationale**: evidence: `tests/index.test.ts:358` plus confirmed. The probe found three unpinned seams.

### F012 keeps the old name
**Question**: The audit says rename tests/session.test.ts to match the module name. Test guidance says keep the old name. Rename the file, or keep the old name?
**Recommended**: Keep old name
**Chosen**: Keep old name
**Rationale**: evidence: `.rpiv/guidance/tests/architecture.md` calls the drift grandfathered. Guidance overrides the audit rename.

### Audit open questions deferred
**Question**: The audit ends with six questions for the maintainer. Decide those questions now, or defer them to research?
**Recommended**: Defer to research
**Chosen**: Defer to research
**Rationale**: Research can ground each answer in code evidence. This interview holds no evidence for those questions.

## Open Questions

- Duplicate surfaces only warn (`src/config-file.ts:303`). Must duplicates fail the run, or does warn-only stand?
- `contents: write` sits at workflow level (`.github/workflows/watch.yml:13`). Can committing jobs use job-scoped credentials with persistence off?
- Is a madge circular-import gate wanted in CI? TS ESM config must come first.
- Guidance says a pinned test reads `DOM_PROBE_JS` and `SCROLL_JS`. Is that pin stale documentation?
- Should `.rpiv/artifacts/` leave the graph index while the files stay tracked?
- What drift check covers the duplicated context factories when one factory changes shared values?

## References

- `TECH_DEBT_AUDIT.md` at commit 216a904. The audit lists findings F001 to F031.
- `.rpiv/guidance/tests/architecture.md` for the F012 grandfathered name rule.
- `.rpiv/guidance/src/architecture.md` for gate order and the zero-runtime-import rule.
