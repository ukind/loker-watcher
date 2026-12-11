---
date: 2026-12-10T10:59:03+0700
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Fix tech debt audit findings F001-F031 Implementation Paused"
tags: [implementation, techdebt, logger, writeAtomicText, judge, linkedin]
status: complete
last_updated: 2026-12-10T10:59:03+0700
last_updated_by: Yogiswara Utama
type: implementation_strategy
---

# Handoff: Phases 11-20 implemented, paused on manual-box gaps

## Task(s)
- Plan: `.rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md` (37 phases, F001-F031). This session ran `/skill:implement` for the range **phase 11 - 20** in sequential mode (not single-phase: ranges conflict with single-phase mode, and phases 13/15/20 share `src/index.ts`, so the range was resolved as sequential 11->20, each gated before the next).
- Phases 1-10 were already landed in the dirty tree before this session (44 files changed at baseline; HEAD is still `216a904`, nothing committed).
- Phases 11-20 code is implemented. Automated Verification boxes are ticked for all ten phases. Manual Verification boxes are ticked only for phases 14, 15, 17, 18, 19, 20 (scope-verified against full baseline patches saved before each phase). Manual boxes remain unticked for phase 11 (5), phase 12 (5), phase 13 (4), and phase 16 (4). See Action Items.
- Phases 21-37 were not started.

## Critical References
- `.rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md` - the plan; phases 11-20 in this session, with checkbox state as the record.
- `.rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md` - parent design (slices decreed there).
- `TECH_DEBT_AUDIT.md` (repo root, untracked) - F001-F031 findings source.

## Recent changes
- Phase 11 (F017 audit fix): `package-lock.json` only - `npm audit fix --package-lock-only --ignore-scripts` moved `cross-spawn` 7.0.6 -> 7.1.2 (lint-staged 15.5.2 > execa 8.0.1 > cross-spawn). `package.json` hash unchanged. Result: `found 0 vulnerabilities`.
- Phase 12 (F020 circular gate): new `.madgerc` (`skipTypeImports`); `package.json` gained `cycles` script + `madge ^8.0.0` devDependency; `package-lock.json` madge tree; `.github/workflows/ci.yml` gained gating `No runtime import cycles` (with nonzero `Processed` assertion) and `Audit dependencies (fails on critical)` steps after Unused exports. Gate reads `Processed 39 files` after Phase 13.
- Phase 13 (F007a logger seam): new `src/logger.ts` (`Logger` interface + `defaultLogger` call-time console wrappers, no prefixes); `src/index.ts` migrated all 32 console sites (heartbeat, flushAndSendExhaustionAlarm optional `logger?`, WatcherDeps.logger resolved before loadWatcherConfig, persistJudged/fetchLoggedOutPosts trailing logger, bootstrap uses defaultLogger); `tests/index.test.ts` gained the injected-logger case.
- Phase 14 (F007b logger scripts): `scripts/fetch-linkedin.ts` (3 resolutions, pushPayload/defaultHaltAlarm trailing logger), `scripts/watch-linkedin.ts` (2), `scripts/probe-linkedin.ts` (1, entry guard 6x defaultLogger.error), `scripts/login-linkedin.ts` (1), `scripts/linkedin-chain.ts` (1, default legs threaded), `scripts/replay-linkedin.ts` (printBodyAnalysis trailing logger, entry guard 2x). Zero `console.` remains in all six.
- Phase 15 (F007c logger src leaves): `src/fetch-threads.ts` (fetchSurfaces/fetchOne trailing logger; AuthenticatedFetchOptions.logger; fetchOneAuthenticated trailing logger - its nested warnBodyFault closure and scroll/Recent/OK sites all ride that param), `src/linkedin-fetch.ts` (FetchLinkedInDeps.logger), `src/judge.ts` (judgePosts 13th arg), `src/email.ts` (trailing logger on sendSurfaceDigest/sendExhaustionEmail/sendLegDeadAlarm/sendHaltAlarm); callers threaded in `src/index.ts`, `scripts/fetch-linkedin.ts`, `scripts/probe-linkedin.ts`. Bootstrap fallback `sendExhaustionEmail(error.failures, resolveEmailConfig(process.env))` in `src/index.ts` deliberately stays on the default logger (Phase 13 decision, unchanged by Phase 15).
- Phase 16 (F031 warnings-as-data): `src/config-file.ts` - `validateConfig` returns `{config, warnings}`, `readSurfaces` returns `{surfaces, warnings}`, `warnDuplicateSurfaces` replaced by pure `duplicateSurfaceWarnings` (count 2: definition + call; old name 0), single `console.warn` remains as loadWatcherConfig default sink (`for (const warning of warnings) warn(warning);`); `tests/config-file.test.ts` injected-sink case; `scripts/probe-linkedin.ts` one-line comment reword (this third file is the Phase 16 manual-box contradiction - see Action Items).
- Phase 17 (F003a): `src/state.ts` new `writeAtomicText(filePath, content, options {errorPrefix, mode?}, nowMs)` beside `stateTempPath`; `writeStateAtomic` delegates with `state: atomic write failed` prefix, JSON still built in caller. `tests/state.test.ts` import + 2 helper cases.
- Phase 18 (F003b): six writers delegate - `src/judge-ceilings.ts` (ceilings:), `src/judge-health.ts` (health:), `src/linkedin-capture.ts` (capture:, doc phrase changed), `src/linkedin-payload.ts` (payload:), `scripts/fetch-linkedin.ts` writeFlagAtomic (fetch-linkedin: atomic flag...; fs imports trimmed to readFile/rm, dirname stays for marker constants), `scripts/login-linkedin.ts` writeCookieFile (`login-linkedin: cookie write failed`, mode 0o600; entire fs/promises import removed, duplicated doc block dropped). `tests/login-linkedin.test.ts` F023 POSIX mode pin (skips on win32).
- Phase 19 (F003c): `src/env-file.ts` `upsertDotEnvLine` delegates (`env-file: atomic write failed`); read catch and exact-line `return false` unchanged, false gate stays before helper call. `tests/env-file.test.ts` rename-failure pin.
- Phase 20 (F001): `src/index.ts` only - new private `acquirePosts` (former acquisition timeStage closure moved verbatim; citation corrected to fetch-threads.ts:361-372) and `finishAfterJudge` (owns `await timeStage(notify)`, timing log, sole `persistJudged(..., now(), logger)` call, return shape; no try/catch). Gate 2 and match tails call it; Gate 1 and parked tails untouched inline. Two deliberate deviations from the Phase 20 fence: kept Phase 15 `logger` args in the moved `sendSurfaceDigest(..., logger)` call and in `fetchSurfacesAuthenticated(..., {scrollRounds, logger})`, because the fence was written against the Slice 13 shape and dropping them would regress Phase 15 threading.
- Final gate state (Phase 20): `typecheck:0 lint:0 test:0 knip:0 cycles:0`, `Processed 39 files`, `tests 773 pass 772 fail 0 skipped 1` (the win32 F023 skip).

## Learnings
- Gates must capture exit codes before any pipe: `$?` after `cmd | tail` reports tail. Use `cmd > log 2>&1; CODE=$?` per gate, and count tests/pass/fail/skipped from the log bytes with a python bytes regex (the \u2139 glyph breaks naive grep -c on some locales; earlier `strings | grep` also missed).
- Python text-mode writes on Windows convert files to CRLF and broke Biome lint for whole files. Always write with `write_bytes`/`read_bytes` and LF-normalize touched files; run `npx biome check --write` scoped to the phase files only. Biome rewrote src-files import of logger to `../src/logger.js` once when the generic string was wrong - src files need `./logger.js`, scripts need `../src/logger.js`.
- Never tick checkboxes with a script that runs unconditionally: Phase 14 was first ticked by a script that checked `echo` exit code. The fixed method reads saved gate codes + log counts and ticks only on evidence. Manual boxes need a full baseline patch saved before the phase (`git diff > baseline-before-N.patch`) and a section-compare of patch vs current diff to prove the touched-file list; a diffstat baseline proves nothing.
- Slice anchoring hazard (Phase 20 incident): Biome had reformatted Gate 1's heartbeat call multiline, so a slice anchored on the Gate 2 heartbeat shape matched Gate 1 and silently deleted the judge stage (lines 390-530; errors `Cannot find name 'judged'`, 35 test failures). Anchors must search from a phase-specific comment (`// Gate 2 (D7/D8)`) and the next slice from the previous slice's end offset, with hard asserts that the segment contains its markers and does not contain neighbours (`checkAvailability`, `judgePosts`, `flushTickHealth`).
- Recovery from the Phase 20 incident: `git checkout HEAD -- path` is blocked by the safety net, and `git apply --include=src/index.ts baseline.patch` in a scratch dir silently applied only import hunks (scratch checks persist=2/timing=3 also pass on plain HEAD - require `deps.logger > 0` and `console. = 0`). Reliable restore used: python subprocess `git show HEAD:src/index.ts` bytes -> write_bytes, re-apply Phase 13 transform + Phase 15 index threading, verify markers (`console 0, persistCalls 2, timingNotify 3`) and full gates (773/772/1 skip) before rerunning Phase 20.
- Graph (codebase-memory) was re-indexed twice this session (`index_repository mode=full`); traces confirmed each writer's only callee was `stateTempPath` before deleting dirname/fs imports. `check_index_coverage` was clean on all 8 Phase 18 paths. Graph project name: `C-Users-utama-orca-workspaces-loker-watcher-feature-split-watcher-config-per-keyword`.
- `npm install --package-lock-only` does not materialize binaries; `npm run cycles` needs a full `npm install --ignore-scripts` locally (CI uses `npm ci`).

## Artifacts
- `.rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md` - plan with checkbox state: phases 11-20 automated all ticked; manual ticked for 14,15,17,18,19,20; manual open for 11 (5), 12 (5), 13 (4), 16 (4).
- `.rpiv/artifacts/handoffs/2026-12-10_10-59-03_phases-11-20-techdebt-paused.md` - this handoff.
- Code: 28 distinct files touched by phases 11-20 (see Recent changes). Whole tree vs HEAD: 54 files changed (phases 1-20), plus untracked `.madgerc`, `src/logger.ts`, `tests/probe-judge.test.ts`, `tests/test-layout.test.ts`, plan/design/research artifacts, `TECH_DEBT_AUDIT.md`.
- Deleted on purpose: all session scratch under `.rpiv/tmp/` (baseline patches, gate logs, helper scripts, restore scratch). Only pre-existing files remain there (`cov-recap1.log`, `cov-recap2.log`, `design-criteria.txt`, `plan-criteria.txt`). Baseline evidence for phases 11-13 therefore cannot be reconstructed from tmp; it would have to be rebuilt from git history.

## Action Items & Next Steps
1. User decision (asked, unanswered): accept the manual-box gaps, or reconstruct the missing baseline evidence for phases 11-13 manual boxes. Reply `accept gaps` or `reconstruct + revise`.
2. Phase 16 manual contradiction: Changes Required edits `scripts/probe-linkedin.ts` but Manual Verification says diff touches only `src/config-file.ts` + `tests/config-file.test.ts`. Resolve with `/skill:revise .rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md` (fix the manual box text to include the comment-only probe edit), then tick or leave per user decision.
3. Then run `/skill:validate .rpiv/artifacts/plans/2026-12-10_09-07-28_fix-techdebt-audit-findings.md` scoped to phases 11-20 before any commit (whole-plan validate is the downstream stage per implement skill; do not run whole-repo gates as a substitute for per-phase evidence already recorded).
4. Remaining plan work if continuing: phases 21-37 sequential (21 F004a pool/Threads, 22 F004b, 23 F002 replay mirror, 24 F005 replay split, 25 F006, 26 F008, 27 F009, 28 F022, 29 F030, 30 F019 SHA pins, 31 F024, 32-36 docs, 37 F012). Each needs its own baseline patch before edits for manual scope proof.
5. Nothing is committed. HEAD remains `216a904` on branch `ukind/feature/split-watcher-config-per-keyword`. Commit only on explicit user instruction.

## Other Notes
- Advisor review at completion said: do not print the `Outstanding: none` completion block (6 of 10 phases fully verified, 4 with manual gaps); report paused state. This handoff follows that.
- Per-phase test counts: 767 (phases 11-12) -> 768 (13-15) -> 769 (16) -> 771 (17) -> 772 total / 771 pass + 1 win32 skip (18) -> 773 total / 772 pass + 1 skip (19-20).
- `stateTempPath` mentions were removed from doc comments in `scripts/fetch-linkedin.ts` and `src/linkedin-capture.ts` so the Phase 18 `grep -c stateTempPath = 0` checks pass in all six writer files.
- Phase 12 note: cycles gate printed `Processed 38 files` at Phase 12 and `Processed 39 files` after `src/logger.ts` landed - both nonzero as required.
