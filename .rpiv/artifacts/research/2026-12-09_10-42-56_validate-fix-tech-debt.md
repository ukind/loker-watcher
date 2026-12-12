---
date: 2026-12-09T10:42:56+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validate and fix TECH_DEBT_AUDIT findings"
tags: [research, codebase, tech-debt, judge, capture, state]
status: ready
last_updated: 2026-12-09T10:42:56+0700
last_updated_by: Yogiswara Utama
---

# Research: Validate and fix TECH_DEBT_AUDIT findings

## Research Question
Validate each finding in `TECH_DEBT_AUDIT.md` against the live code. Then fix all 16 table findings (F001–F009, F011, F013–F018) in dependency order: quick wins first (F004, F018, F006, F008, F009, F013), then the F005 atomic-write helper, then F011 and the F002 capture core on top of it, then F015, F017, F016, and last the large refactors F003, F014, F007. F001 is a manual operator step in parallel. Each slice runs typecheck, lint, and tests before the next slice starts. Source FRD: `.rpiv/artifacts/discover/2026-12-09_10-40-12_validate-fix-tech-debt.md`.

## Summary
All 16 findings validate against live code, with two scope corrections from checkpoint (see Developer Context). F006 as written in the FRD (move the cap constant into `src/judge-shared.ts`) does not work: that file already runtime-imports `src/judge-health.ts`, and the move creates a runtime cycle. The decided shape is a new zero-import leaf file (the `src/judge-account.ts` precedent). F005 gains two more writers: the flag writer in `scripts/fetch-linkedin.ts` serves both flag files and was not in the FRD list. F001 measured live in this worktree: `git count-objects -v` reports `size: 826246` KiB of loose objects, greater than the 150 MiB N043 trigger, so the finding stays open and the historical gc date stays unknown. Everything else lands as audited: the package gates in `package.json:11-15`, the parse casts in `src/judge-parse.ts`, the seven `src/` atomic-write copies, the twin capture sinks, the five `page.on(` sites with zero direct tests, the mirrored replay scripts, and the `runWatcher` fetch arm.

## Detailed Findings

### Package gates — F004, F008, F009, F018 (Q1)
- Test glob `tsx --test tests/*.test.ts` at `package.json:11` matches one directory level only. A test under a `tests/` subdirectory never runs, and the runner still exits 0. The fault is latent today: no subdirectory test file exists yet. Typecheck still sees such a file (`tsconfig.json` includes `tests`), and Biome lint recurses over the `tests` operand, so only test execution misses it.
- Lint list at `package.json:13` ends with `scripts/hooks`. Format list at `package.json:15` omits `scripts/hooks`. The other ten `scripts/*.ts` operands are hand-enumerated in both strings. No guard compares the two lists today.
- CI runs `npm ci`, typecheck, lint, test, then knip (`.github/workflows/ci.yml:28-40`, knip step at `:40`). The manifest strings are the gate configuration. A lockfile desync breaks `npm ci` in CI and in the production workflow before any gate runs.
- The `cross-spawn@7.0.6` advisory (F004) is dev-only. Chain: `.husky/pre-commit:1` runs `npx lint-staged`, `lint-staged` at `package.json:41` pulls `execa`, which pulls `cross-spawn`. Lockfile pin at `package-lock.json:1137-1141`, dependent range at `package-lock.json:1246`. No `src/` or `tests/` code imports the chain.
- F018 adds pinned `madge` and `depcheck` devDependencies (none today, `package.json:36-44`). All current devDependencies are CLI-only tools invoked from script strings and never imported. That shape keeps knip green, and the new tools must follow it. CI steps would join after the knip step at `.github/workflows/ci.yml:40`.
- Guard placement for F008: a top-level test file that reads `package.json` by URL-relative path (the `tests/format-on-edit.test.ts` idiom) and compares the lint and format operand lists. Today that diff is exactly `scripts/hooks`.

### Judge cap constant — F006 (Q2)
- Definition: `HARD_FAIL_TICKS_TO_CAP = 2` at `src/judge-health.ts:47`. Its doc at `src/judge-health.ts:42-46` states the twin rule.
- Runtime consumers: `src/judge-shared.ts:13` feeds the capped checks in `allAvailabilityBlocked` and `exhaustionRecord`; `src/judge.ts:19` feeds pool width at `src/judge.ts:209`; health itself consumes the value at `src/judge-health.ts:285` for the degraded-accounts line.
- Twin: `HEALTH_CAP_STREAK = 2` at `src/judge-rotation.ts:68`, read at the pick site (`src/judge-rotation.ts:212`) and the claim site (`src/judge-rotation.ts:265`). Both read `state.healthMarks`.
- Identity at stake: `src/judge-rotation.ts:38-44` documents a zero-runtime-import module. Only `import type` edges exist (D5 boundary, erased under `verbatimModuleSyntax`).
- Verdict: the FRD shape (move the value into `src/judge-shared.ts`) fails. `src/judge-shared.ts:13` runtime-imports `src/judge-health.ts:47`, so health to shared to health forms a cycle (`judge-shared -> judge-health -> judge -> judge-shared`). Rotation would also gain a runtime edge into shared, which ends the literal zero-import identity and still leaves the cycle.
- Decided shape (checkpoint Q1): one new zero-import leaf file holds the value. Health, shared, judge, and rotation all read from the leaf. Acyclicity holds. Rotation gains one runtime edge to a leaf with no edges back, so the literal "zero" wording ends but the D5 boundary purpose survives. Precedent: `src/judge-account.ts` leaf from commit `60271da` (see Precedents).
- Drift consequence today: if the twins diverge, the pick caps at one threshold while pool width, the dead-pool guard (`src/judge-shared.ts:59`), the exhaustion record (`src/judge-shared.ts:157`), and the degraded line read the other. No test asserts equality today.

### Verdict parse casts — F013 (Q3)
- `parseVerdict` at `src/judge-parse.ts:16`. The `JSON.parse` result casts at `src/judge-parse.ts:31` before the inline `typeof` guard narrows the fields. The item validator `readVerdict` at `src/judge-parse.ts:51` already takes `unknown` and narrows safely. That function is the proven shape for the fix.
- `parseBulkVerdicts` at `src/judge-parse.ts:72`. The cast at `src/judge-parse.ts:86` (`as unknown`) only widens, and a container check follows at `src/judge-parse.ts:87-89` before `Object.entries` dispatch. The fix there is declarative: annotate `unknown`, guard, then use the narrowed value.
- A pre-cast guard must prove a non-null, non-array object at each site. It must not tighten to verdict shape. Container failure returns `null`. A malformed item drops from the Map and the batch survives. `tests/judge-parse.test.ts:76-81` pins the sharp case: a valid container with no valid items returns an empty Map, not `null`.
- Contracts that must not move: total and never-throw (`src/judge-parse.ts:6-8`, catch returns `null`); the `__proto__`-safe Map built with `set` at `src/judge-parse.ts:91` (never route through a plain object); consumer semantics in `src/judge-dispatch.ts` (bulk `null` means warn plus empty Map with no success stamp; a non-null Map stamps success, which clears health marks and feeds F006 cap state).

### Atomic-write helper — F005 (Q4)
- Canonical writer: `stateTempPath` at `src/state.ts:237` mints a unique sibling temp. `writeStateAtomic` at `src/state.ts:250-271` runs mkdir, temp write, rename, then best-effort unlink on failure with a `state:` prefixed rethrow.
- Six copy sites repeat the sequence with different serialization and error prefixes: `src/judge-ceilings.ts:136` (`ceilings:`), `src/judge-health.ts:314` (`health:`), `src/glints-leg.ts:142` (`glints:`), `src/linkedin-payload.ts:131` (`payload:`, envelope built before the write), `src/linkedin-capture.ts:198` (`capture:`, compact JSON), `src/glints-capture.ts:224` (`glints-capture:`, compact JSON). The first five serialize pretty JSON with a trailing newline before the try. The two capture sites serialize inline and compact.
- Helper contract boundary: `writeTextAtomic(path, text, nowMs)` beside `src/state.ts:237` owns mkdir, temp write, rename, and temp cleanup. Serialization stays with callers (text in). Error naming stay with callers (callers keep their pinned prefixes, or the helper takes a label from the caller). Each migration deletes one copy and changes no observable failure string.
- Two more writers join the list by checkpoint Q2: `writeFlagAtomic` at `scripts/fetch-linkedin.ts:173-178` (imports `stateTempPath` at `scripts/fetch-linkedin.ts:49`) serves both flag files. The FRD list of seven `src/` sites plus the state writer stays, and the script writer makes nine migration sites total.
- Clock shape differs: the canonical writer takes `nowMs` as a value. The six copies take a `now: () => number` closure. The helper signature in the FRD takes `nowMs`; callers pass `now()`.
- Test pins per writer exist in `tests/state.test.ts`, `tests/judge-ceilings.test.ts`, `tests/linkedin-payload.test.ts`, and the capture suites. F005 is the forced predecessor for F011 and F002.

### `.env` writer — F011 (Q5)
- `upsertDotEnvLine` at `src/env-file.ts:83`. Absent file falls back to an empty read. Lines split and trim at `src/env-file.ts:95-98`. Same value returns `false` with no write. The direct truncating `writeFile` at `src/env-file.ts:101` is the one non-atomic writer in `src/`.
- Swap shape: only line 101 routes through the F005 helper. The no-change early return must stay before the helper call, or the file gets a new inode and mtime and the return-false contract breaks.
- Edge cases: a bare `.env` path gives `dirname` as `.`, and recursive mkdir on `.` is a safe no-op. Production passes an absolute path (`join(process.cwd(), ".env")` via `scripts/login-linkedin.ts:176`). One behavior expands by design: the helper creates a missing parent directory where raw `writeFile` threw ENOENT. Record that as accepted new behavior.
- Caller chain: `scripts/login-linkedin.ts:28` imports the writer back from `src/env-file.ts` (hoisted per the doc at `src/env-file.ts:79-81`). No try/catch wraps the upsert, so failures propagate to the entry FAILED line. Pins in `tests/env-file.test.ts` cover create, replace, and no-change paths; `tests/login-linkedin.test.ts` pins `dotEnvUpdated`.

### Capture core — F002 (Q6)
- Twin constants, each defined twice: `CAPTURE_KEEP_SESSIONS = 20` at `src/linkedin-capture.ts:48` and `src/glints-capture.ts:83`; `CAPTURE_MAX_BODY_BYTES` (8 MiB) at `src/linkedin-capture.ts:67` and `src/glints-capture.ts:95`; `SESSION_DIR_RE` at `src/linkedin-capture.ts:70` and `src/glints-capture.ts:98`.
- Twin factories: `makeFsCaptureSink` at `src/linkedin-capture.ts:159` and `makeGlintsCaptureSink` at `src/glints-capture.ts:183`. Each owns a `sessionStamp`, a `surfaceSlug` prefix strip (`linkedin/` vs `glints/`), an env kill switch (`LINKEDIN_CAPTURE` vs `GLINTS_CAPTURE`), size-bound-before-stamp ordering, an inline atomic write (`src/linkedin-capture.ts:198-210` and `src/glints-capture.ts:224-236`), a best-effort retention prune, and the `captureOnce` warn-once policy.
- Parameterization surface for the core (`src/capture-core.ts`): root, prefix, schema version, kill-switch name, warn-string prefix, and the record builder. Platform modules keep thin record builders and public wrappers only. The F005 helper replaces the inline write block inside both factories.
- Consumers that pin the shape: `src/linkedin-walk.ts:200` and `:262`, `src/glints-walk.ts:301` and `:449`, default-sink wiring at `src/fetch-glints.ts:256`. Record bytes stay byte-compatible or the replay contracts in `scripts/replay-*.ts` break (see F016).

### Response listeners and missing direct tests — F017, F015 (Q7)
- Five `page.on(` sites in `src/`, verified by grep: forwarders at `src/fetch-threads.ts:169` and `src/linkedin-context.ts:166`, direct attaches at `src/linkedin-walk.ts:183`, `src/fetch-threads.ts:412`, and `src/glints-walk.ts:404`. The two forwarders are byte-identical registration adapters. Their duplication is documented and deliberate (`src/linkedin-context.ts:11-13`); F017 targets the three walk attaches, one small helper per walk shape.
- The seam: `ResponseLike` and `PageLike.on` at `src/fetch-threads.ts:88-116`. Walks never touch a Playwright response object. Each attach sits before its navigation (`src/linkedin-walk.ts:183` before goto, `src/fetch-threads.ts:412` before goto, `src/glints-walk.ts:404` before the gate and goto).
- Four constraints any helper must hold: (1) the helper call stays at the exact attach position and returns after registration; (2) the synchronous filter prefix stays in the callback, outside the async block — LinkedIn mints its sequence number at fire time (`src/linkedin-walk.ts:233`), and moving the mint into the async block converts fire order to completion order; (3) walk-local `let` state passes by reference (a state object or a closure defined in the walk), because a top-level helper cannot mutate a caller `let`; (4) capture ordinals and warn latches stay at their current points with current sharing.
- Coverage gap (F015): zero direct imports of `linkedin-walk` or `judge-shared` in `tests/` (grep inside `tests/` finds no `walkLinkedInSurface`, `allAvailabilityBlocked`, or `exhaustionRecord`). Indirect execution through orchestration exists, so a walk-only regression surfaces as a nonlocal failure. F015 adds a staged-page-double test for `src/linkedin-walk.ts` and a direct pick test for `src/judge-shared.ts` (`allAvailabilityBlocked` at `src/judge-shared.ts:56`, `exhaustionRecord` at `src/judge-shared.ts:146`).

### Replay skeleton — F016 (Q8)
- Mirrored pair: `runReplay` at `scripts/replay-linkedin.ts:682` with seam at `scripts/replay-linkedin.ts:663`, and `runReplay` at `scripts/replay-glints.ts:250` with seam at `scripts/replay-glints.ts:226`. The glints header at `scripts/replay-glints.ts:26` names the linkedin replay idiom as its template.
- Identical mechanics: tagged zero-argv gate that throws (`scripts/replay-linkedin.ts:86-106` and `scripts/replay-glints.ts:67-87`), default `argv` and `readText` resolution, per-file `readCapture` (parse, envelope guard, schema-version check), per-record analyze, `printBodyAnalysis`, and an entry-guarded CLI tail at `scripts/replay-linkedin.ts:698` and `scripts/replay-glints.ts:293` that prints usage bare or wraps failures as `replay: FAILED` plus exit 1.
- The walks diverge: glints walks session directories (`readdir`, `.json` filter, lexical sort, session verdict at `scripts/replay-glints.ts:256-272`); linkedin walks capture files directly from argv and has no `readdir` at all. The shared skeleton therefore covers gate, read, loop, and tail mechanics, parameterized by per-script callbacks. The parser call and its printing stay local (`analyzeBody` at `scripts/replay-linkedin.ts:458`, `analyzeRecord` at `scripts/replay-glints.ts:116`).
- Tests pin the skeleton through real temp files, not injected seams: both suites inject only `argv` into `ReplayDeps`. Zero-argv gate, envelope and schema errors, and glints session ordering (out-of-order writes sorted to ordinals 1, 2, 3) are pinned in `tests/replay-linkedin.test.ts` and `tests/replay-glints.test.ts`. No log seam exists; printing rides `console.log` and tests spy the global.

### `runWatcher` fetch arm — F003 (Q9)
- `runWatcher` at `src/index.ts:250`, body to about line 620. The platform partition at `src/index.ts:284-295` empties each arm on a false flag; the three partitions are consumed only inside the acquisition span. The `timeStage` span at `src/index.ts:305` covers threads session resolve, the threads arms, the LinkedIn payload read, and the hosted Glints arm with its blocked and faulted catches, plus `finally` session cleanup. Gate order resumes after the span: dedupe and recency, parked return at `src/index.ts:420-424`, Gate 1 heartbeat, Gate 2 persistence, per-surface digest loop.
- F003 boundary: the helper may own the partition and the acquisition span. Gate order, leg-line rendering, and dedupe/recency stay in `runWatcher`. The notify loop recomputes its own three-way filter from raw config and must stay gate-side.
- Regression net: pins in `tests/index.test.ts` cover parked (`:938`, `:1385`), heartbeat and gate cases (`:402-572`), glints partition (`:1207`), and leg degrade paths. F003 lands last so earlier slices keep this surface unchanged.

### Test split, docs, git gc — F014, F007, F001 (Q10)
- `tests/index.test.ts` measures 2024 lines live (the FRD probe counted 1870; the audit said 2023). Seven describes, verified by grep: `runWatcher` at `tests/index.test.ts:401`, per-surface notify loop at `:965`, glints wiring at `:1206`, provider health at `:1574`, availability pre-check at `:1710`, `timeStage` at `:1968`, `dedupePosts` at `:1996`.
- Fracture point: one module-level temp dir with a single `after()` cleanup (`tests/index.test.ts:378-399`), shared by every describe. A split gives each new file its own dir and cleanup, or exports a factory from the helper module. A helper that registers `after()` at import time fires in every importing process. Precedent for a pure helper module: `tests/judge-helpers.ts` (pure exports, safe because the test glob never matches it).
- F007 targets restated topics (pipeline stages, state files, commands) across `README.md`, `AGENTS.md`, and `.rpiv/guidance/`. One source per topic wins; restatements become links. F007 lands last with F003 and F014.
- F001 measured in this worktree (read-only): `git count-objects -v` reports `count: 7103`, `size: 826246`, `in-pack: 14220`, `packs: 19`. Loose size 826,246 KiB is greater than the 150 MiB trigger in the N043 policy at `.rpiv/guidance/architecture.md:58-66`. The policy text, confirmed by direct read: gc once with `git gc --aggressive` from a full clone, never a shallow one; no scheduled gc; revisit at 150 MiB loose or 30 s checkout. No gc runs from this worktree: the object store is shared.

## Code References
- `package.json:11-15` — test glob, lint list, knip, format list (F008, F009, F018)
- `package.json:36-44` — devDependencies, no `madge` or `depcheck` yet (F018)
- `package-lock.json:1137-1141` — `cross-spawn@7.0.6` pin, dev-only (F004)
- `.github/workflows/ci.yml:28-40` — `npm ci` then typecheck, lint, test, knip (F018 joins at `:40`)
- `.husky/pre-commit:1` — `npx lint-staged` entry to the F004 chain
- `src/judge-health.ts:47` — `HARD_FAIL_TICKS_TO_CAP` definition (F006)
- `src/judge-health.ts:285` — internal consumer, degraded-accounts line (F006)
- `src/judge-shared.ts:13` — runtime import of the cap value (F006 cycle evidence)
- `src/judge-shared.ts:59` — capped check in `allAvailabilityBlocked` (F006, F015)
- `src/judge-rotation.ts:38-44` — zero-runtime-import identity doc (F006)
- `src/judge-rotation.ts:68` — twin `HEALTH_CAP_STREAK` (F006)
- `src/judge.ts:19` — runtime import feeding pool width at `src/judge.ts:209` (F006)
- `src/judge-parse.ts:16` — `parseVerdict` definition (F013)
- `src/judge-parse.ts:31` — unchecked cast (F013)
- `src/judge-parse.ts:51` — `readVerdict`, the safe `unknown` validator (F013 shape)
- `src/judge-parse.ts:86` — widening cast in `parseBulkVerdicts` (F013)
- `src/state.ts:237` — `stateTempPath`, helper home (F005)
- `src/state.ts:250-271` — canonical `writeStateAtomic` (F005 contract)
- `src/judge-ceilings.ts:136` — copy site (F005)
- `src/judge-health.ts:314` — copy site (F005)
- `src/glints-leg.ts:142` — copy site (F005)
- `src/linkedin-payload.ts:131` — copy site (F005)
- `src/linkedin-capture.ts:48` — `CAPTURE_KEEP_SESSIONS` twin (F002)
- `src/linkedin-capture.ts:159-230` — `makeFsCaptureSink` factory (F002, F005)
- `src/glints-capture.ts:83` — `CAPTURE_KEEP_SESSIONS` twin (F002)
- `src/glints-capture.ts:183-256` — `makeGlintsCaptureSink` factory (F002, F005)
- `src/env-file.ts:83` — `upsertDotEnvLine` definition (F011)
- `src/env-file.ts:101` — direct non-atomic `writeFile` (F011)
- `scripts/fetch-linkedin.ts:49` — imports `stateTempPath` (F005 scope)
- `scripts/fetch-linkedin.ts:173-178` — `writeFlagAtomic`, ninth writer (F005 scope)
- `src/linkedin-walk.ts:183` — direct response attach (F017)
- `src/glints-walk.ts:404` — direct response attach (F017)
- `src/fetch-threads.ts:169` — forwarder attach (F017 context)
- `src/fetch-threads.ts:412` — direct attach (F017)
- `src/linkedin-context.ts:166` — forwarder attach (F017 context)
- `src/index.ts:250` — `runWatcher` definition (F003)
- `src/index.ts:284-295` — platform partition (F003)
- `src/index.ts:305` — acquisition `timeStage` span start (F003)
- `src/index.ts:420-424` — parked return, gate order resumes (F003)
- `tests/index.test.ts:401` — `runWatcher` describe start (F014)
- `tests/index.test.ts:378-399` — shared temp dir and doubles prelude (F014 fracture)
- `scripts/replay-linkedin.ts:682` — `runReplay` definition (F016)
- `scripts/replay-glints.ts:250` — `runReplay` definition (F016)
- `.rpiv/guidance/architecture.md:58-66` — N043 gc policy (F001)

## Integration Points

### Inbound References
- `src/judge-dispatch.ts` — consumes both verdict parsers; `null` vs non-null changes fallback spend and health stamps (F013)
- `src/fetch-glints.ts:256` — default capture-sink wiring (F002)
- `src/linkedin-walk.ts:200` and `src/linkedin-walk.ts:262` — capture call sites in both listener arms (F002, F017)
- `src/glints-walk.ts:301` and `src/glints-walk.ts:449` — capture call sites (F002, F017)
- `scripts/login-linkedin.ts:28` — imports `upsertDotEnvLine` and `envWithDotEnv` (F011)
- `scripts/login-linkedin.ts:176` — passes the absolute `.env` path (F011)
- `.github/workflows/ci.yml:28-40` — runs every package gate string (F004, F008, F009, F018)
- `tests/index.test.ts` pin block `:402-1967` — regression net for F003, F014, F006 (health describes)
- `tests/judge-parse.test.ts` — pins malformed-input behavior (F013)
- `tests/env-file.test.ts` — pins create, replace, no-change (F011)
- `tests/replay-linkedin.test.ts` and `tests/replay-glints.test.ts` — pin the replay skeleton (F016)

### Outbound Dependencies
- `src/state.ts:237` `stateTempPath` — imported by all nine writer sites (F005)
- `src/judge-health.ts:47` cap value — runtime-read by `src/judge-shared.ts:13` and `src/judge.ts:19` (F006)
- `lint-staged` (devDependency) to `execa` to `cross-spawn` (F004 chain)
- `src/fetch-threads.ts:88-116` `ResponseLike` and `PageLike.on` seam — every walk listener (F015, F017)
- `src/capture.ts` record shapes — read by both replay scripts; byte compatibility constrains F002
- `Buffer.byteLength` guard at `src/linkedin-capture.ts` (8 MiB bound, F002)

### Infrastructure Wiring
- `package.json:11-15` script strings are the local and CI gate configuration; `.github/workflows/ci.yml:28-40` delegates to them
- `package-lock.json:11-22` root mirror of dependencies; `npm ci` in CI and in `watch.yml` fails on desync before any gate
- `.husky/pre-commit:1` runs lint-staged on commit; F004 lands in the lockfile only
- `state/judge-ceilings.json` (probe job) and `state/glints-leg.json` (watch job) carry the committed values F005 writers serialize; `.rpiv/guidance/architecture.md:58-66` N043 policy governs the F001 operator step

## Architecture Insights
- Dependency order is forced, not preferred: F005 gates F011 and F002; F002 constrains F016 replay bytes; F003 lands last against the unchanged `runWatcher` surface other slices rely on.
- Verbatim moves only during extraction. Run-6 lesson (`f14d9f9` split, `2338274` live fix ten days later): any logic edit inside a split region misbehaves live. Moves stay byte-identical; behavior changes ride their own slices.
- Knip runs per slice, not only at the end. Every new export (`writeTextAtomic`, capture core, replay skeleton, cap leaf) needs an importer in the same slice or main goes red (N061 precedent).
- Type-only edges are free under `verbatimModuleSyntax`; value edges are real. F006 turns on that distinction: a constant cannot ride a type-only edge, so the value needs a leaf with no back-edges.
- Serialization and error-prefix naming stay with callers. A shared helper that owns strings collapses nine pinned failure messages into one and breaks grep contracts in Actions logs.
- Attach-before-navigation plus fire-time sequence minting is the listener correctness contract. Helpers register synchronously and never await before the mint.
- Mirrored modules declare their template (`scripts/replay-glints.ts:26`). Extraction keeps the declared template relationship explicit through the shared skeleton callbacks.
- Fail-visible asymmetry in Biome operands: a named path that does not exist fails loudly; an omitted existing file fails silently. Guards must test the omission direction (F008, F009).

## Precedents & Lessons
4 groups of similar past changes analyzed.

### Precedent: Full-ledger mega-refactor, judge and pipeline internals
**Commit(s)**: `60271da` — "Refactor judge and pipeline internals per tech-debt ledger" (2026-11-19)
**Blast radius**: 45 files across 4 layers
  src/ (17) — new leaves `judge-account.ts`, `judge-ramp.ts`, `pipeline-helpers.ts` (verbatim `dedupePosts` and `surfaceLabel` out of `src/index.ts`)
  tests/ (20) — new suites and shared `judge-helpers.ts` doubles
  scripts/ (7); `package.json` (format list)

**Follow-up fixes**:
- `053af8e` — "Update architecture guidance and README for the refactor" (2026-11-19) — docs lagged the code
- `9a9eb73` — "Sync architecture guidance and agent rules with the current pipeline" (2026-11-20)
- `ca7ac5b` — "Split local gates from CI's knip gate in guidance" (2026-11-20)

**Lessons from docs**:
- `.rpiv/artifacts/research/2026-11-19_12-14-03_tech-debt-full-ledger-remediation.md` — the audit's proposed `judge-shared.ts` home for F006 recreates the cycle; only a leaf zeroes madge. The `judge-account.ts` leaf from this commit is the proven shape.
- `.rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md` — knip flags orphaned re-exports and zero-importer exports from new helper modules.

**Takeaway**: Closest precedent for F003 and F006. It left the F006 twin and F018 unpinned madge untouched, and needed three next-day doc and gate follow-ups. Per-slice gates prevent that tail.

### Precedent: Tech-debt run 6, dependency-ordered per-phase slices
**Commit(s)**: `cd2297f` "phase 1: walk fixes (N046-N048)" (2026-11-14); `aa852b5` "phase 2: capture bound (N051)"; `6c6fa92` "phase 3: tick call expression"; `f93bfb4` "phase 4: judge split (N042a, N005)"; `02719c6` "phase 5: LinkedIn split"; `f50067d` "phase 6: hygiene and docs (N041, N043)"; `0badab4` "N060 cuts executed" (creates `src/judge-shared.ts`)
**Blast radius**: 2-25 files per slice across src/, tests/, scripts/, docs

**Follow-up fixes**:
- `2338274` — "judge: park rewound dispatchers on the free release queue" (2026-11-09) — ten days after the run-1 verbatim split `f14d9f9`, the split region misbehaved live and the watch exited 1 eleven consecutive times

**Lessons from docs**:
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md` — moves are byte-verbatim; logic edits never ride along.

**Takeaway**: Best template for this fix set. Small slices, each gated alone, beat one 45-file commit.

### Precedent: Knip red on main, and lint/format lists drifting by hand
**Commit(s)**: `dd7820d` run-7 audit recorded N061 knip red on main; `0c06f27` resolved it. List drift: `7776a30` (2026-10-30) added `scripts/hooks` to lint only; `60271da` (2026-11-19) added `scripts/probe-judge.ts` to format only; `934455f` (2026-12-09) added both glints scripts to both lists by hand. Orphaned `f33c9e1` fixed format for `scripts/hooks` and never merged.
**Blast radius**: `package.json:13` vs `package.json:15` still divergent at HEAD

**Takeaway**: Hand-kept lists drift silently, three times proven. F008 and F009 guards must fail loudly. Every new export needs an importer in its slice or knip goes red on main.

### Precedent: N043 git-gc policy executed, then re-accumulated
**Commit(s)**: `f50067d` — "tech-debt run6 phase 6: hygiene and docs (N041, N043)" (2026-11-14); the gc itself is an operator step, not a commit
**Blast radius**: 25 files in the commit; object-store effect outside git history

**Follow-up fixes**:
- Run-7 audit `dd7820d` measured loose objects back to 161.6 MiB after about 200 state commits in about 2 days

**Lessons from docs**:
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md` — that run used `git gc --aggressive --prune=now`; nothing lost, `git fsck` clean. Run the documented form from a full clone.
- `.rpiv/guidance/architecture.md:58-66` — live measurement at research time: `size: 826246` KiB loose, greater than the 150 MiB trigger.

**Takeaway**: F001 is a treadmill, not a one-time fix. gc from a full clone only, record the date and trigger in the N043 policy, expect re-accumulation. Never gc from a worktree.

### Composite Lessons
- Duplication compounds with every new writer or platform; extract first, migrate one at a time. The seven `src/` write sites came from four copy-events (`522395a`, `89cbd42`, `14ccec5`, `934455f`); F002 and F016 came from one (`934455f`, the glints mirror).
- Knip red on main and madge cycles are the recurring extraction failures (`dd7820d` and `0c06f27` for N061; orphaned re-export in `60271da`). Run knip and the cycle check per slice.
- Verbatim moves only. The `f14d9f9` to `2338274` sequence cost eleven failed watches. Any behavior change rides its own slice with its own pins.
- Docs follow the code commit within a day or the next audit pays for the gap (`053af8e`, `9a9eb73`, `ca7ac5b`). F007 lands with the refactors, not after them.

## Historical Context (from `.rpiv/artifacts/`)
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md` — the input audit, 16 table findings plus open questions F010, F012, F019, F021
- `.rpiv/artifacts/discover/2026-12-09_10-40-12_validate-fix-tech-debt.md` — the source FRD for this research
- `.rpiv/artifacts/discover/2026-10-29_11-55-47_tech-debt-audit-remediation.md` — prior remediation FRD
- `.rpiv/artifacts/discover/2026-11-13_18-35-26_linkedin-seen-stop-scroll.md` — N043 gc policy context
- `.rpiv/artifacts/research/2026-11-19_12-14-03_tech-debt-full-ledger-remediation.md` — F006 cycle analysis and leaf precedent
- `.rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md` — knip orphan-export lessons
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md` — per-phase slice plan and verbatim-move rule

## Developer Context
**Q (discover: Intent owner): What problem are you solving and who hits it?**
A: Maintainer. The maintainer feels the debt cost during code changes (verbatim answer: "Maintainer").

**Q (discover: Scope: all findings): Probe confirms most findings in code. Should the FRD cover all findings, or only the quick wins first?**
A: All findings (Recommended). Large refactors sequence last instead of dropping out.

**Q (discover: F006 single source for the paired constant): F006: judge-rotation.ts keeps a local twin of HARD_FAIL_TICKS_TO_CAP with no guard test. How should the FRD fix it?**
A: Move the constant. Evidence: twin at `src/judge-rotation.ts:68`, source at `src/judge-health.ts:47`. Superseded in placement by checkpoint Q1 below (new leaf, not `src/judge-shared.ts`).

**Q (discover: F001 git gc as operator step): F001: the audit says run git gc --aggressive from a full clone, never from this worktree. How should the FRD treat it?**
A: Operator step (Recommended). Worktree shares the object store.

**Q (discover: Acceptance gates per slice): What proves each fix is done?**
A: Gates per slice (Recommended). A failing gate then names the slice that broke it.

**Q (discover: Audit open questions out of scope): The audit removed or moved 4 items (F010 coverage, F012 log levels, F019 parser cost, F021 fourth platform). Include them now?**
A: Accept advisor (Recommended). F019 needs a measurement before it can be rated debt. F021 is speculative.

**Q (discover: Order of work): In what order should the fixes land?**
A: Accept advisor (Recommended). Quick wins first. Forced order: F005 before F011 and before F002; F004 and F018 early; F003, F007, F014 last.

**Q (discover: Pin madge and depcheck): madge and depcheck are not installed (F018). Pin them, or keep knip only?**
A: Pin both tools (Recommended), as devDependencies only, with the knip gate kept.

**Q (`src/judge-shared.ts:13`): The audit decision was to move the cap value into `src/judge-shared.ts`, but that file already reads the value at runtime from `src/judge-health.ts:47`, and `src/judge-rotation.ts:68` keeps a twin copy. Two analyses found that move creates a loop (`judge-shared -> judge-health -> judge -> judge-shared`). Which home should new code use?**
A: New small file (Recommended). One new zero-import leaf holds the value; all four readers use it. Supersedes the FRD placement.

**Q (`src/state.ts:237`): The audit lists seven writers in `src/`. Analysis found the same hand-written pattern in `scripts/fetch-linkedin.ts:173-178`. Should those join F005?**
A: Include script writers (Recommended). Nine migration sites total.

**Q (`.rpiv/guidance/architecture.md:58-66`): Has a gc run happened in the full clone since the N043 policy was written? Developer answer: ask advisor model.**
A: Advisor cannot establish a historical gc date. Read-only measurement in this worktree returned `size: 826246` KiB loose objects, greater than the 150 MiB trigger, so F001 remains open and the gc date remains unknown. The operator provides the date after a full-clone gc.

## Related Research
- `.rpiv/artifacts/research/2026-11-19_12-14-03_tech-debt-full-ledger-remediation.md` — prior full-ledger remediation research; F006 cycle finding and leaf precedent originate there

## Open Questions
- F010: No coverage metric exists (`package.json:11`). Is the absence a decision or an omission?
- F012: Console logging has no levels (`src/index.ts:379`). Does any consumer parse log lines besides a human?
- F019: Parser row-parsing cost at `src/linkedin-parser.ts:141` has no measurement. Measure parse time per tick before rating it debt.
- F021: Platform wiring spreads across five sites (`src/config-file.ts:423`). Is a fourth platform planned?
- F001 maintainer check: has a gc run happened since the N043 policy? If gc ran in this clone, the loose-size finding shrinks.
