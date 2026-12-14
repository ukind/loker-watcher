---
template_version: 1
date: 2026-12-14T14:20:56+0700
author: Yogiswara Utama
commit: 4d6ce6d2
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validation of glints-session-refresh"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-14_08-18-08_glints-session-refresh.md"
tags: [validation, glints, session-refresh, operator-scripts, gh-secret, playwright]
last_updated: 2026-12-14T14:20:56+0700
---

## Validation Report: glints-session-refresh

### Implementation Status

- ✓ Phase 1: Seams + fault vocabulary — Fully implemented
- ✓ Phase 2: Harvest leg — Fully implemented
- ✓ Phase 3: gh leg + printed verification — Fully implemented
- ✓ Phase 4: Exit surface + wiring — Fully implemented
- ✓ Phase 5: Offline suite — Fully implemented

### Automated Verification Results

- ✓ Whole-plan typecheck: `npm run typecheck` — exit 0 (tsc silent)
- ✓ Whole-plan lint: `npm run lint` — `Checked 123 files in 79ms. No fixes applied.`
- ✓ Whole-plan tests: `npm test` — `tests 1097 / pass 1096 / fail 0 / skipped 1` (the suite's one explicit bash-gate skip), ~46 s
- ✓ knip: `npm run knip` — exit 0
- ✓ Circular: `npm run check-circular` — `Processed 48 files (820ms)` … `No circular dependency found!`
- ✓ Deps: `npm run check-deps` — `No depcheck issue`
- ✓ Phase 5 scoped suite: `npx tsx --test tests/refresh-glints-session.test.ts` — `pass 23 / fail 0 / skipped 0`
- ✓ Scoped lint (plan as-written): `npx biome check scripts/refresh-glints-session.ts` (1 file), `npx biome check scripts/refresh-glints-session.ts package.json` (2 files), `npx biome check tests/refresh-glints-session.test.ts` (1 file) — all `No fixes applied`
- ✓ No regressions detected — the delta is additive (`package.json` script line + two new files); the full offline suite is green at 1096 pass

### Code Review Findings

#### Matches Plan:

- `scripts/refresh-glints-session.ts:40,43` — `PROBE_SURFACE = { type: "glints", value: "all" }` and `PROBE_PAGE = 2`, exactly as fenced in Phase 1
- `scripts/refresh-glints-session.ts:54-156` — the five tagged-error factories + guards (NoTty / LoginTimeout / GhMissing / GhAuth / SetFailed), 1:1 with the Phase 1 fence; remedy wording matches FR-4
- `scripts/refresh-glints-session.ts:178-203` — `realGh`: `spawn("gh")` shell:false windowsHide, payload on stdin only, ENOENT coerces to `{code:1, output:""}`, EPIPE swallowed, never rejects
- `scripts/refresh-glints-session.ts:241-245` — `repoForArgv`: optional `--repo`, blank/absent → undefined; `GITHUB_REPOSITORY` never read for a write
- `scripts/refresh-glints-session.ts:268-291` — `openDefaultSessionContext`: dynamic playwright import (own quarantine site), `chromium.launch({ headless: false })` non-persistent, `viewport: null` on `newContext` (:275), lands on `GLINTS_ORIGIN_URL`, F022 setup guard (browser closed in catch, original error rethrown) + `closeQuietly` pair
- `scripts/refresh-glints-session.ts:355-374` — `harvestSession`: probe faults → null → keep polling, deadline → tagged login-timeout, `isValidStorageState` floor BEFORE the base64
- `scripts/refresh-glints-session.ts:389-460` — `buildSetArgv` fixed argv (no `-b`/`--body-file`/`-e`), `preflightGh` (`--version` → `auth status`, before the browser), `setSecret` (stdin-only), `printVerificationBlock` (five printed commands, `--repo` riding all five, both pinned greps)
- `scripts/refresh-glints-session.ts:477-533` — `main()`: isTTY → gh preflights → openSession → browser-open line → harvest in try/finally (session closed on every path) → set AFTER the browser closes → printed block → return 0; each of the five tagged arms prints one remedy line and returns 1; catch-all FAILED floor
- `scripts/refresh-glints-session.ts:533-535` — entry guard `process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href` + `process.exit(await main())` — the probe-judge idiom
- `package.json` — `"refresh-glints-session": "tsx scripts/refresh-glints-session.ts"` beside `probe-glints`, exactly the Phase 4 fence
- `tests/refresh-glints-session.test.ts:165-577` — the full Phase 5 pin set: constants, `repoForArgv`, `buildSetArgv` (incl. the no-body-flag pin), the five tagged faults, the five main fault arms (zero/one/two gh calls before the browser; closed browser on timeout; three calls on fault 5), the success path (argv transcript + stdin base64 roundtrip + canary-free console sweeps), the `harvestSession` matrix (non-empty page 2, hasMore-only, fault-then-pass, deadline, cookie-less floor), `printVerificationBlock` both repo arms (the step-5 dual `gh run view --repo` pin), the entry-guard import pin, the structural no-write oracle

#### Deviations from Plan:

- `scripts/refresh-glints-session.ts:17-19` — the module header's entry-guard sentence consolidates the plan's interim fence text ("Phases 2-4 append the harvest leg…") into the final form ("the whole flow runs only from main() under the guard"). Comment-only; the natural final state once the phase fences are stitched. Non-blocking.

#### Pattern Conformance:

- ✓ Entry guard, tagged-error idiom, console-direct line sink, `t.mock.method` call-through console spies, pinned `NOW` clock, `.js` NodeNext specifiers, doubles-as-literals — all match the established scripts/ + tests/ conventions (the probe-glints.ts / login-linkedin.ts / fetch-linkedin.test.ts precedents the plan names)
- Minor observation: the suite uses no `mkdtemp`/temp files at all — stronger than the repo's "lazy mkdtemp + one after()" skeleton because FR-2 forbids any file write; the structural no-write oracle (no `node:fs` import in the script source) is the right shape. Acceptable variation, not a deviation.

#### Potential Issues:

- Minor, non-blocking: `probeOnce`'s `session.evaluate` (production: `page.evaluate`) carries no explicit timeout, so a hung renderer could stall the poll loop before the deadline check. This inherits the `runLoginHelper` shape the plan adopted (scripts/login-linkedin.ts precedent); a navigation-destroyed context rejects → null → keeps polling, and a manually-closed window degrades to the FR-4 login-timeout arm through `closeQuietly`. No action required for this plan.

### Manual Testing Required:

Done by this validation run (the plan's code-inspection items, plus safe live checks):

1. Phase 1-4 manual criteria (module top level carries declarations only; headed non-persistent opener landing on `GLINTS_ORIGIN_URL` closing context+browser on every path; session via `openSession()` with no `requireSession` analog; exactly three runtime gh calls with a spawn-free printed block; `main()` ordering and the five remedy arms) — verified by direct inspection, listed under Matches Plan.
2. CLI no-TTY arm (FR-4 fault 1), live: `npm run refresh-glints-session` under a non-TTY shell → exit 1, `refresh-glints-session: no TTY on stdin — re-run from a real terminal (the login needs a real browser and keyboard)`.
3. gh present and authed on this machine: `gh version 2.86.0 (2026-01-21)`; `gh auth status` exit undefined (  ✓ Logged in to github.com account ukind (keyring)).
4. Remote target for the default no-`--repo` set: `origin	https://github.com/ukind/loker-watcher.git (push)`.
5. Chromium binary for the headed opener: C:\Users\utama\AppData\Local\ms-playwright\chromium-1248\chrome-win64\chrome.exe -> installed.

Still requires the operator (a real TTY and the Glints credentials — the human is in the loop):

1. [ ] Real-TTY refresh run: `npm run refresh-glints-session` from a real terminal → hand login (2FA included) → exit 0 with the printed verification block; record the Glints session cookie names from this first capture (plan Phase 5 open box — feeds future fixtures).
2. [ ] Follow the printed block: `gh workflow run probe-glints.yml --ref "$(git branch --show-current)"` → resolve the newest queued/in_progress run (sleep 10 + `gh run list`) → `gh run watch <run-id> --exit-status` → both greps `probe: glints session resolved` and `probe: all checks passed`.
3. [ ] SHORTFALL decay-vs-variance split confirmed to read the probe's printed `(pages, stop)` evidence (plan Phase 5 open box).

Confirmed by inspection: "Refresh cadence confirmed manual-only — no automated trigger added" holds — the delta adds no workflow, no cron, no scheduler; the only cron remains watch.yml's existing one.

### Recommendations:

- Ready to commit — implementation is complete and validated.
- Non-blocking docs note: the next docs pass should add `refresh-glints-session` to the operator quick-start (README) and the guidance command tables — the plan deliberately scoped docs out.
