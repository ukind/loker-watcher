---
date: 2026-12-14T08:09:42+0700
author: Yogiswara Utama
commit: 4d6ce6d2
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "glints session refresh"
confidence: high
complexity: medium
status: ready
verdict: pass
tags: [solutions, glints, session-refresh, operator-scripts, gh-secret]
last_updated: 2026-12-14T08:09:42+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: glints session refresh

**Date**: 2026-12-14T08:09:42+0700
**Author**: Yogiswara Utama
**Commit**: 4d6ce6d2
**Branch**: ukind/feature/add-support-for-glints
**Repository**: feature-add-support-for-glints

## Research Question

Chained from the discover FRD (`.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md`) and the research artifact (`.rpiv/artifacts/research/2026-12-14_07-35-20_glints-session-refresh.md`): what code shape should the new operator command `scripts/refresh-glints-session.ts` take — the headed manual Glints login that harvests a storageState, gates the capture on a pagination probe, sets the `GLINTS_SESSION_STATE` GitHub secret through a stdin spawn seam, and prints a verification block.

Decided upstream (not re-explored): pagination-probe capture gate; GitHub CLI as the auth surface; `spawn("gh", ...)` + stdin delivery (async `execFile` has no `input` option); printed, never spawned, verification (FR-5).

## Summary

**Problem**: the hosted Glints leg authenticates through a `GLINTS_SESSION_STATE` secret that only a manual `gh secret set` runbook can provision today; the refresh needs a first-class operator command with loud faults and a watched verification chain.
**Recommended**: Monolithic operator script — the repo's dominant, FRD-mandated script shape, one deps seam, cheapest integration surface.
**Effort**: Low-Med (~1 day code + tests; plus the first real-login validation run, operator-time).
**Confidence**: High (on code shape). The three research residuals (pagination-probe vs real login, session lifetime, SHORTFALL decay split) stay manual gates — code-shape analysis does not resolve them.

## Problem Statement

**Requirements** (FRD FR-1..FR-6, as carried by the research artifact):
- FR-1 — an entry-guarded `scripts/refresh-glints-session.ts`; import opens no browser and runs no `gh` command.
- FR-2 — the secret value never lands on disk (no cookie file, no body-file, no temp artifact).
- FR-3 — no `.env` upsert on the Glints path.
- FR-4 — five exit-1 faults with remedy text: no TTY, login timeout, missing gh, missing auth, failed set.
- FR-5 — verification commands are PRINTED (gh secret list timestamp check, dispatch probe-glints.yml, run watch + pinned-line greps), never spawned by the script.
- FR-6 — an offline suite pins the contract.

**Constraints:**
- Hard: strict TS flags (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`); Node >= 22 ESM; payload never in argv/logs/disk; no new runtime dependency; `.js`-suffixed import specifiers.
- Hard: the capture must satisfy the deep consumer gate — Playwright's `newContext({storageState})` loader (`src/fetch-threads.ts:175`), not the shallow `isValidStorageState` floor (`src/threads-session.ts:23-27`).
- Soft: follow the probe-judge/probe-glints operator-script idioms; probe-measured data stays committed state, not env knobs.

**Success criteria:**
- `npm run refresh-glints-session` walks one operator through login → gated capture → secret set → printed verification.
- All five FR-4 faults exit 1 naming a remedy; offline suite pins every fault.
- The printed verification block distinguishes "refresh failed" from "board supply was low" (the pinned success lines `probe: glints session resolved` `scripts/probe-glints.ts:218` and `probe: all checks passed` `scripts/probe-glints.ts:258`).

## Current State

**Existing implementation:**
- Production consume point: `resolveSession` at `src/watcher-acquisition.ts:172`; absent/unusable secret → silent anonymous degrade (D8).
- Authenticated/anonymous fork rides conditional spread of `sessionStatePath` (`src/watcher-acquisition.ts:181-190`); factory fork at `src/fetch-glints.ts:294-296`.
- Loud validator: probe-glints workflow preflight (`.github/workflows/probe-glints.yml:79-86`) + `requireSession` gate (`scripts/probe-glints.ts:274-279`, resolve at `:210-216`).
- Today's refresh procedure: the manual Threads-style runbook pattern (`README.md:94` — `gh secret set` from a base64 file). This script replaces that for Glints with no disk artifact.

**Relevant patterns:**
- Entry-guard monolith: 10 of 12 TS files in `scripts/` use `process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href` (`scripts/login-linkedin.ts:263`, `scripts/probe-glints.ts:274`, `scripts/probe-judge.ts:272`, and 7 more) — the dominant and FRD-named shape (discover `:41`).
- Deps seams: `LoginHelperDeps` (`scripts/login-linkedin.ts:103-123`), `ProbeDeps` (`scripts/probe-glints.ts:164-211`).
- Never-rejects runner: `GitRunner` + `realGit` inline in its sole consumer (`scripts/fetch-linkedin.ts:54-76`); faults are values, output rebuilt from stdout/stderr only.
- Scripts-local extraction modules: `scripts/replay-report.ts` (F005, single entry importer) and `scripts/replay-skeleton.ts` (F016, two entry consumers) — both RETROACTIVE extractions; no script was born split.
- Seam-free exit pin: `main(): Promise<number>` + `process.exit(await main())` (`scripts/probe-judge.ts:199`, `:272-273`), asserted on return codes in `tests/probe-judge.test.ts:11`.

**Integration points:**
- `package.json:23-24` — the new npm-script line lands beside `probe-glints` / `login-linkedin`.
- `tsconfig.json:16` + directory-wide biome (`package.json:14,19`) — zero per-file registration needed.
- knip derives entries from package.json scripts + the test glob (`package.json:11`) — the npm line auto-registers the entry.

## Solution Options

### Option 1: Monolithic operator script
**How it works:**
One `scripts/refresh-glints-session.ts` in the `login-linkedin.ts` shape: exports only constants, the deps interface, the run function, and tagged-error guards; all machinery (headed context, pagination-probe poll, gh spawn, printed block) lives in function bodies behind the entry guard. One deps seam extends the house pattern with `GhRunner` (`(args, stdin?) => Promise<{code, output}>`, never rejects) plus `env`, the context opener, and sleep/now clocks.

**Pros:**
- The FRD mandates this shape (FR-1, discover `:41`); 10/10 npm-registered TS entries already use it.
- Minimal integration surface: one package.json line; tsconfig/biome/knip/test-runner cover the file with zero per-file registration.
- Pure greenfield (grep: `refresh-glints` exists only in artifacts); zero incumbent, zero deletions.
- Monolith bodies are already injection-testable in this repo: `LoginContext` is "the browser-context seam the offline suite injects" (`scripts/login-linkedin.ts:58`).

**Cons:**
- The stated one-seam surface does not cover the FR-6 exit-1 pin — no repo test observes `process.exit`; fix is cheap and precedented: adopt the probe-judge `main(): Promise<number>` return-code surface (or a `deps.exit` field).
- Single file grows with the fault vocabulary (~300-400 lines projected; repo norm runs to ~500 lines with `replay-report.ts` as the growth valve).

**Complexity:** Low-Med (~1 day)
- Files to create: 2 (script ~300-400 lines; `tests/refresh-glints-session.test.ts` ~250-350 lines, named verbatim by the FRD acceptance).
- Files to modify: 1 (package.json — one scripts line).
- Risk level: Low.

### Option 2: Split harvest module + thin entry
**How it works:**
A scripts-local capture module exports `harvestGlintsSession(deps)` (headed context opener, pagination-probe poll/deadline, storageState return); the thin entry script does gh preflights, the stdin set, and the printed verification block. Import-based composition, matching `linkedin-chain.ts:41-43`.

**Pros:**
- Direct precedent: `replay-report.ts` is a non-entry scripts-local module with a single entry importer (`scripts/replay-linkedin.ts:13`); the capture gate pin already exists offline (`tests/glints-walk.test.ts:605-615` pins the page=2/pageSize=50 evaluate exactly).
- Every harvest fault stays a tagged throw testable with zero exit seam; the exit surface shrinks to the ~5-arm entry wrapper.

**Cons:**
- Split-at-birth has no repo precedent — both historical splits were retroactive extractions motivated by dedup (F016) or size (F005), never testability alone on a new single-consumer command.
- Mechanical premium: +1 module, +1 `.js`-suffixed import, +2-4 exports that each need an in-slice knip consumer (the N061 rule, fired before on `LinkedInWakeBand`), +1 test suite.
- The testability gain over Option 1 is marginal: the monolith achieves the same injection via its deps seam.

**Complexity:** Medium (~1-1.5 days)
- Files to create: 3 (harvest module, entry, plus the harvest test file beside the entry test).
- Files to modify: 1 (package.json).
- Risk level: Low.

### Option 3: Monolith + shared GhRunner module (VARIANT of Option 1)
**How it works:**
Option 1 unchanged, but the `GhRunner` seam + `realGh` spawn (~30-45 lines) extract to `scripts/gh-runner.ts` for reuse by future gh-using scripts. Not a peer option: it shares Option 1's everything except the seam's address.

**Pros:**
- Verified green geometry: npm-script entry + fully consumed exports keep knip clean; one-way import edge; madge scans src only; zero LinkedIn edits.
- A durable, module-level test target for the spawn mechanics.

**Cons:**
- YAGNI is repo-proven: `gh` has ZERO consumers in scripts/src/tests today (the repo's first secret-setting script); `realGit` stays inline in its sole consumer; the repo's one shared-module extraction (replay-skeleton, F016) landed with two consumers already in hand.
- New fault surface with no offline test pattern: the manual stdin channel adds an EPIPE arm (child exits before consuming stdin) that no existing seam test observes — pinning it needs command-name injectability or platform-skipped subprocess shims.
- Permanent one-consumer-module tail if the second gh consumer never lands.

**Complexity:** Medium (~1.25-1.75 days)
- Files to create: 3 (script, gh-runner module, two test surfaces incl. the runner's own suite).
- Files to modify: 1 (package.json).
- Risk level: Medium (YAGNI tail + untested-elsewhere stdin fault arm).

## Comparison

| Criteria | Option 1: Monolith | Option 2: Split harvest | Option 3: GhRunner extract (variant of 1) |
|----------|----------|----------|----------|
| Complexity | L | L-M | M |
| Codebase fit | H (FRD-mandated shape, 10/10 entries) | M (retroactive-extraction precedent only) | M-L (extraction with zero consumers) |
| Risk | L (one cheap, precedented fix) | L (mild wiring premium) | M (YAGNI + EPIPE test arm) |
| Test surface | 1 suite, deps-seam injection | 2 suites, smaller exit surface | 2+ suites, new spawn-arm coverage |
| Future reuse | Growth valve stays available (replay-report pattern) | Harvest module reusable if a second harvest consumer lands | GhRunner reusable if a second gh consumer lands |

## Recommendation

**Selected:** Option 1 — Monolithic operator script.

**Rationale:**
- The FRD names the shape (FR-1, discover `:41`) and 10/10 npm-registered TS entries already use it — the highest-precedent fit of the three.
- Smallest integration surface: one package.json line; every other gate auto-covers the new file.
- The only concern (the FR-6 exit-1 pin) has a seam-free, precedented fix: export `main(): Promise<number>`, guard does `process.exit(await main())`, tests assert return codes — the exact `scripts/probe-judge.ts:199` + `tests/probe-judge.test.ts:11` idiom.
- Injection-testability does not need a split: `LoginContext` (`scripts/login-linkedin.ts:58`) proves monolith bodies take injected doubles today.

**Why not alternatives:**
- Option 2 (split harvest): pays wiring premium (+module, +exports, +suite) for testability the monolith deps seam already buys; no birth-split precedent; both historical splits were retroactive with dedup motives. Revisit ONLY if the harvest logic gains a second consumer.
- Option 3 (GhRunner extract): reuse beneficiary count is zero today (repo-verified first gh consumer); adds an offline-untestable EPIPE arm; N061 history shows unconsumed abstractions get flagged. Folded as a deferred trade-off: extract when a second gh-using script lands.

**Trade-offs:**
- Accepting a ~400-line single file for the lowest integration surface and the FRD-exact shape.
- Accepting the runner seam staying private to the script — spawning a future `scripts/gh-runner.ts` extraction costs one mechanical move (the replay-report template) when a second consumer appears.

**Implementation approach:**
1. Seam + skeleton — deps interface (env, GhRunner, context opener, sleep/now), tagged-error factories + guards (the `probe-glints.ts:34-97` idiom), constants; `main(): Promise<number>` export for the exit mapping.
2. Harvest — headed non-persistent context (dynamic-import quarantine, `login-linkedin.ts:128-147`), pagination-probe poll/deadline (2 s / 300 s, the `runLoginHelper` shape), full-document `context.storageState()` capture in memory.
3. gh leg — preflights (`gh --version`, `gh auth status`) BEFORE the browser opens; fixed-argv builder (`secret set` + optional `--repo`, never `-b`/`-e`/`--body-file`); `spawn("gh", args, {shell: false, windowsHide: true})` + `stdin.write/end`; ENOENT → `{code: 1, output: ""}` (the `realGit` coercion).
4. Printed verification block — the five commands in acceptance order (secret list timestamp, dispatch `--ref <branch>`, sleep + status-filtered run-id resolution, run watch `--exit-status`, pinned-line greps).
5. Guard + suite — entry guard with the five-arm exit mapper over `main()`'s code; offline tests per Testing Strategy; npm script line; all six repo gates.

**Integration points:**
- `package.json:23-24` — add `"refresh-glints-session": "tsx scripts/refresh-glints-session.ts"`.
- `scripts/refresh-glints-session.ts` (new) — imports `ENV_NAMES` from `src/config.ts:23` (never a second literal), `buildSearchRequestBody`/`buildSearchEvaluateScript` (`src/glints-walk.ts:240,260`) for the probe evaluate.
- `tests/refresh-glints-session.test.ts` (new) — imports the entry via `../scripts/refresh-glints-session.js` (13 existing ``../scripts/*.js`` test import sites are the template).
- No workflow edits — verification rides the existing `probe-glints.yml` dispatch (FR-5).

**Patterns to follow:**
- Entry-guard import purity: `scripts/login-linkedin.ts:263-268` / `tests/login-linkedin.test.ts:228-235`.
- Never-rejects runner + no-echo output: `scripts/fetch-linkedin.ts:54-76`.
- Tagged-error pinning: `tests/replay-glints.test.ts:119-132`, `tests/probe-glints.test.ts:495-514`.
- Exit-code surface: `scripts/probe-judge.ts:199` + `tests/probe-judge.test.ts:11`.
- Console-capture secrecy sweeps (N073): `tests/login-linkedin.test.ts:170-194`.

**Risks:**
- Pagination probe unvalidated against a real Glints login: the FIRST manual run is the validation gate — record the actual session cookie names for a future cheaper gate. (Manual gate, not a code-shape risk.)
- Stale-secret green pass: the printed block leads with the `gh secret list` Updated-column timestamp check — a failed set leaves the old secret green.
- Secret-value leakage: fixed-argv builder + output rebuilt from stdout/stderr only + secrecy sweeps (argv canary-free, output canary-free) in the suite.

## Scope Boundaries
- Building: the operator refresh command (login hold, gated capture, stdin secret set, printed verification), its npm script, its offline suite.
- NOT building: automated verification spawn (FR-5 forbids), production pipeline changes, a credentials-login revival (deleted by `bf6594c8` on LinkedIn), cookie-file/`.env` artifacts (FR-2/FR-3), a shared GhRunner module (deferred trade-off until a second gh consumer exists).

## Testing Strategy

**Unit tests** (offline, `node:test` via tsx, hermetic `deps.env`):
- Entry-guard import pin — importing the module opens no browser and runs no gh (both FR-1 arms, `tests/login-linkedin.test.ts:228-235` shape).
- Five FR-4 fault throws — fake gh seam records `(argv, stdin)`; `assert.rejects` with tag identity + remedy regex per fault.
- Producer-side base64 roundtrip — `JSON.parse(Buffer.from(stdin, "base64"))` deep-equals the canary and passes the loader-level shape (inverts `tests/session.test.ts:45-54`).
- Pagination-probe gate — fake context with scripted `page.evaluate` pins the page=2/pageSize=50 request body (copy of `tests/glints-walk.test.ts:605-615`).
- Secrecy sweeps — recorded argv entries canary-free; console lines: positive pins for the secret NAME + verification commands, negative sweep for the canary value (N073, `tests/login-linkedin.test.ts:170-194`).
- Exit mapping — `main()` returns the fault code per arm (probe-judge return-code idiom; no `process.exit` observation needed).

**Integration tests:**
- None beyond the offline suite — the script's blast radius is one API write, and the suite doctrine is zero network / zero browser.

**Manual verification:**
- [ ] First real run: operator logs in; page-2-non-empty ⇔ authenticated CONFIRMED; record the Glints session cookie names.
- [ ] Printed block executed verbatim: `gh secret list` shows a fresh `GLINTS_SESSION_STATE` timestamp before dispatch.
- [ ] Watched dispatch green: `gh run watch <id> --exit-status` exit 0 AND both pinned lines grepped from the log.
- [ ] Red-path diagnosis: one supply-class SHORTFALL (if any) read as "(pages, stop)" evidence, not a refresh failure.

## Open Questions
**Resolved during research:**
- Secret format, spawn seam, verification chain, gate design — see the research artifact (all pinned with verified anchors).
- Code shape — this artifact: monolith, FRD-mandated, 10/10 precedent.

**Requires user input:** none remaining at the solutions level.

**Blockers (manual gates, carried from research — unchanged by this analysis):**
- Pagination-probe validation residual — first real login must confirm the gate; unblocks the first refresh, not the code.
- Session lifetime unknown — refresh cadence stays a manual routine informed by probe evidence.
- SHORTFALL decay-vs-variance split — needs an anonymous-shaped run observation; the printed block already exposes the distinguishing evidence.

## References

- `.rpiv/artifacts/research/2026-12-14_07-35-20_glints-session-refresh.md` — the pinned contract research this artifact consumes.
- `.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md` — governing FRD (FR-1..FR-6).
- `scripts/login-linkedin.ts:58,103-123,128-147,168-260,263-268` — the monolith template: injection seam, deps, quarantine, poll loop, guard.
- `scripts/probe-glints.ts:164-211,210-216,274-296` — deps seam, requireSession gate, tagged exit mapper.
- `scripts/probe-judge.ts:199,272-273` + `tests/probe-judge.test.ts:11` — the seam-free exit-code pin.
- `scripts/fetch-linkedin.ts:54-76` — GitRunner/realGit never-rejects contract.
- `scripts/replay-report.ts`, `scripts/replay-skeleton.ts` — the (retroactive) scripts-local extraction precedents.
- `tests/glints-walk.test.ts:605-615` — the offline pagination-probe pin.
- `tests/login-linkedin.test.ts:170-194,228-235` — N073 secrecy sweeps + entry-guard pin.
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md:112,122` — knip clean-state + N061 unused-export record.
