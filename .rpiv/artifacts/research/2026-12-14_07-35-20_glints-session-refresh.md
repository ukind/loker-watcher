---
date: 2026-12-14T07:35:20+0700
author: Yogiswara Utama
commit: 4d6ce6d2
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "glints session refresh"
tags: [research, codebase, glints, session-refresh, gh-secret, probe-glints, playwright]
status: ready
last_updated: 2026-12-14T07:35:20+0700
last_updated_by: Yogiswara Utama
---

# Research: glints session refresh

## Research Question
Chained from the discover FRD (`.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md`): pin every contract the new `scripts/refresh-glints-session.ts` operator command touches — the `GLINTS_SESSION_STATE` secret format, the logged-in capture gate, the `gh secret set` stdin spawn seam, the probe-glints verification chain, the SHORTFALL semantics split, and the offline-suite wiring — and answer the FRD's four open questions.

## Summary
- The secret is a compact `JSON.stringify` of a Playwright `storageState` document, standard base64. `resolveSession` (`src/threads-session.ts:35`) validates it shallowly (object with a non-empty `cookies` array, `src/threads-session.ts:23-27`); the real consumer is Playwright's `newContext({storageState})` loader (`src/fetch-threads.ts:175`), so the capture must emit full cookie records — exactly what `context.storageState()` returns.
- Harvest gate (developer decision): poll logged-in with one pagination probe — a `searchJobsV3` `page=2/pageSize=50` evaluate from the login context (the walk's own mechanism, `src/glints-walk.ts:470-474`). Non-empty page 2 (or `hasMore:true` page 1) = capture. This is a selected design, not observed practice: no Glints cookie names exist anywhere in the repo, and the pagination-probe gate still needs validation against a real login.
- The `gh` seam is greenfield. Verified contracts: `gh secret set NAME` with no `-b`/`-f` reads the value from stdin (`gh secret set --help`, installed CLI); no `--input-fd` flag exists. Async `execFile` carries no `input` option (`node_modules/@types/node/child_process.d.ts:1053` — `input?` exists only on `SpawnSyncOptions` `:1325` and `CommonExecOptions` `:1380`), so the production seam is `spawn("gh", args, { shell: false, windowsHide: true })` plus `child.stdin.write(payload)` / `child.stdin.end()`. The payload exists only in the OS pipe. GitHub's secret ceiling is 48 KB.
- Verification is a three-layer conjunction: workflow preflight (`.github/workflows/probe-glints.yml:79-86`) proves presence, the probe entry (`requireSession`, `scripts/probe-glints.ts:274-279`) proves usability, the yield gate (`scripts/probe-glints.ts:244-255`) proves supply. Green ⇔ the watched run printed `probe: glints session resolved` (`scripts/probe-glints.ts:218`) and `probe: all checks passed` (`scripts/probe-glints.ts:258`). The printed block must use `--ref <branch>` and a sleep + status-filtered run-id resolution — a naive `gh run list -L1` can watch a stale run because the concurrency group queues.
- Observed SHORTFALL run `49182804383`: `probe: glints all — target 100, recent distinct 69, pages 16, stop page-ceiling, elapsed 169629ms`. This excludes the hard anonymous fallback (16 full 200 pages × 50 rows) but does NOT exclude partial session decay; session lifetime is unknown beyond "still authenticated two days later". Trigger (developer decision): manual routine informed by the probe's printed evidence.
- FR-4's five faults map to: `process.stdin.isTTY` preflight (no TTY), poll deadline (login timeout), `gh --version` preflight (missing gh), `gh auth status` preflight (missing auth — developer decision), set exit code (failed set). The offline suite pins faults as thrown tagged errors; the exit-1 mapping itself needs an exit seam or a black-box subprocess assertion — no repo test observes `process.exit`.

## Detailed Findings

### Secret format contract
- Consumer chain: `resolveSession(env, ENV_NAMES.glintsSession)` at `src/watcher-acquisition.ts:172`. Unset/blank → null, silently (`src/threads-session.ts:38-39`); invalid base64 JSON → warn + null (`:43-47`); shape check fails → warn + null (`:48-51`); valid → `mkdtemp` + `storage-state.json` written as `JSON.stringify(doc)` and the path returned (`:54-57`).
- `isValidStorageState` (`src/threads-session.ts:23-27`) is deliberately shallow: object + non-empty `cookies` array. `cookies: [{}]` passes (`tests/session.test.ts:29-30`). The real ceiling is Playwright's loader (`src/fetch-threads.ts:175`), which requires full cookie records (`name`, `value`, `domain`, `path` mandatory). The capture must target the ceiling.
- Emit contract: compact `JSON.stringify` → utf8 Buffer → standard base64 (fixture `tests/session.test.ts:9-15`). `raw.trim()` before decode (`src/threads-session.ts:44`) absorbs a trailing newline from stdin; edge whitespace is harmless.
- A secret failing any gate degrades silently in the hosted walk (the 30-candidate anonymous page of run `49182581724`) but loudly on the probe (`probeSessionRequired`, `scripts/probe-glints.ts:212-215`). The probe dispatch is the only loud validator of the secret's usability.
- Factory fork: a present `sessionStatePath` selects `hardenedChromiumContextFactory` (`src/fetch-glints.ts:294-296`; hardened launch extras `src/fetch-threads.ts:140-155`); absent → the anonymous `chromiumContextFactory`. The signal is omission, not a null value (`src/watcher-acquisition.ts:181-190`, conditional spread).
- Cleanup is consumer-side: the session temp dir dies in the run's `finally` (`src/watcher-acquisition.ts:211-218`; `cleanupSessionDir` `src/threads-session.ts:69-77`, ENOENT-silent). The refresh script never enters this lifecycle.

### Logged-in capture gate (developer decision: pagination probe)
- No Glints cookie names are documented anywhere in the repo — the only named cookies are LinkedIn's `li_at`/`JSESSIONID` (`scripts/login-linkedin.ts:70-78`, `findSessionCookies`, a pure function over one jar snapshot).
- Anonymous contexts also carry non-empty cookie jars, so raw cookie presence cannot distinguish a dead session from a logged-in one.
- The measured auth discriminator is pagination yield: anonymous keyword access is page-1-only at 30 rows (`src/glints-parser.ts:119-126`); the authenticated cap is 50 rows, measured 2026-12-11 (`src/glints-parser.ts:127-132`); the paginated `all` walk loops under `AUTHENTICATED_ALL_MAX_PAGES = 16` with dry-page exits (`src/glints-walk.ts:134-156`, applied `:502`, `:514-517`).
- Decision: the poll is one in-page `searchJobsV3` `page=2/pageSize=50` evaluate from the login context (the walk's evaluate mechanism, `src/glints-walk.ts:470-474`, `credentials: "include"`). Non-empty page 2 (or `hasMore:true` on page 1) = capture. Poll/deadline shape copies `runLoginHelper` (`scripts/login-linkedin.ts:168-260`).
- Rejected alternatives: a landing-URL check (no repo precedent reads `page.url()` as an auth signal; brittle against locale redirects) and a bare cookie-presence gate (under-powered, see above). An operator Enter confirm stays available as an optional post-capture hold, never the gate — it imports the piped-stdin readline hazard (`scripts/login-linkedin.ts:245-254`).

### The gh spawn seam (verified against the installed CLI and types)
- Stdin contract, verified from `gh secret set --help` (installed binary): `-b, --body string — The value for the secret (reads from standard input if not specified)`; example form `gh secret set MYSECRET < myfile.txt`. There is NO `--input-fd` flag. Stdin-only delivery = argv `['secret', 'set', 'GLINTS_SESSION_STATE', ...(--repo)]` with no body flag, payload piped to stdin.
- Async `execFile` accepts no `input` option: `ExecFileOptions` extends `CommonOptions, Abortable` (`@types/node/child_process.d.ts:1053`) with no `input`; `input?` exists on `SpawnSyncOptions` (`:1325`) and `CommonExecOptions` (`:1380`) only. The `execFile({ input })` proposal would silently drop the payload.
- Seam shape (the `GitRunner` contract generalized, `scripts/fetch-linkedin.ts:54-76`): `GhRunner = (args: readonly string[], stdin?: string) => Promise<{ code: number; output: string }>` — never rejects; faults are values. `realGh` uses `spawn("gh", args, { shell: false, windowsHide: true })`; with a payload it writes `child.stdin.write(payload)` then `child.stdin.end()`; stdout/stderr are buffered and resolved from the `close` event; the `error` event (ENOENT) resolves `{ code: 1, output: "" }`, mirroring `realGit`'s string-code coercion (`scripts/fetch-linkedin.ts:73-75`).
- Canary channels closed: the payload never enters argv; failure output is rebuilt from stdout/stderr only — never `error.message`, which in the `execFile` world embeds the full argv (the same no-echo discipline `realGit` applies, `scripts/fetch-linkedin.ts:67-76`); `gh` itself does not echo its stdin.
- The fixed-argv builder owns argv construction so no call site can introduce `-b`, `--body-file`, or `-e`. `-e/--env` MUST NOT exist: `probe-glints.yml` has no `environment:` key (repo-level secret, `:80`) — an environment-scoped secret would set green and fail the preflight red.
- Secret size ceiling: 48 KB (GitHub Actions limit). The base64 storageState fits comfortably.
- Scope resolution: no `-R` by default — `gh` resolves `OWNER/REPO` from the cwd remote, and the operator already works from a dedicated clone. An optional explicit `--repo OWNER/REPO` argv flag follows `keepOpenForArgv` (`scripts/login-linkedin.ts:226-230`). Never read `GITHUB_REPOSITORY` for a write: it exists only inside Actions runs, and an inherited value would retarget the secret (the wrong-target hazard `guardCheckout` guards for pushes, `scripts/fetch-linkedin.ts:251-253`).
- Preflights run through the same seam BEFORE the browser opens, so a broken gh never burns the operator's 2FA login: `gh --version` (missing gh), `gh auth status` (missing auth).

### Verification chain (what success output prints)
- Layer 0, presence: `.github/workflows/probe-glints.yml:79-86` — the secret is step-scoped (`:79-80`), the preflight `[ -z "${GLINTS_SESSION_STATE:-}" ]` exits 1 with a `::error` naming the secret (`:82-85`), then `npx tsx scripts/probe-glints.ts` (`:86`). The workflow is dispatch-only (`:13-14`), `timeout-minutes: 15` (`:33`), concurrency group queues with `cancel-in-progress: false` (`:20-27`).
- Layer 1, usability: the entry guard (`scripts/probe-glints.ts:274`) passes `process.env` plus `requireSession: secret present and non-blank` (`:275-279`); `runProbe` resolves from `deps.env` only (`:210-216`) and throws `probeSessionRequired` when `requireSession` is set but resolve returns null (`:212-215`; remedy text pinned at `tests/probe-glints.test.ts:511`, `/GLINTS_SESSION_STATE did not resolve/`).
- Layer 2, supply: `allWalk === undefined` → SHORTFALL "recent distinct unknown" (`:244-247`); `recentDistinct < target` → SHORTFALL with `(pages N, stop R)` in the message (`:252-255`). The pinned success lines `probe: glints session resolved` (`:218`) and `probe: all checks passed` (`:258`) are reachable only past all three layers.
- The printed block (FR-5 — printed, never spawned; the script's only runtime `gh` call is the secret set), in acceptance order:
  1. Confirm the set landed: `gh secret list` — the Updated column shows a fresh `GLINTS_SESSION_STATE` timestamp (the stale-secret green-pass trap: a failed set leaves the old secret and a dispatch can pass on it).
  2. Dispatch: `gh workflow run probe-glints.yml --ref <feature-branch>` (branch-safe form; dispatch-only trigger).
  3. Resolve the run id — NEVER a naive `gh run list -L1`: after ~10 s, `gh run list --workflow=probe-glints.yml --limit 5 --json databaseId,status,createdAt` and take the newest `queued`/`in_progress` run created after the dispatch (the concurrency group queues, so `-L1` can resolve the previous run).
  4. Watch: `gh run watch <run-id> --exit-status` (exit 0 ⇔ conclusion success).
  5. Pin the log lines: `gh run view <run-id> --log | grep -F 'probe: glints session resolved'` (`:218`) and `grep -F 'probe: all checks passed'` (`:258`) — the greps let the operator distinguish "refresh failed" from "board supply was low" on a red watch.
- A green watch cannot be an anonymous green (preflight ∧ requireSession ∧ resolve ∧ yield). A red watch is insufficient diagnosis: run `49182804383` exited 1 through exactly this chain for a supply reason.

### SHORTFALL semantics (hedged per observed evidence)
- The tagged error carries only a detail string (`scripts/probe-glints.ts:103-121`); the diagnostic payload survives only in message text — the run log is the analysis artifact.
- Two throw sites: evidence unknown (`:244-247`, transport class) vs measured under target (`:252-255`, supply class). Target = `config.scrollRounds` = 100 (`watcher.config.json`).
- Walk exits in check order (`src/glints-walk.ts:506-517`): `target`, `hasMore-exhausted`, `dry` (3 consecutive pages with < 2 recent gain); `page-ceiling` at 16 pages (init default, `:459`); `fallback` on a 403 recovered via the explore capture (`:485`; a dead fallback throws `GlintsBlocked`, `:628,638-660`, which the probe prints as `probe: BLOCKED`, `scripts/probe-glints.ts:280-283`).
- OBSERVED (run `49182804383` log, `gh run view 49182804383 --log`): `probe: glints session resolved — authenticated all walk, target 100 recent distinct` then `probe: glints all — target 100, recent distinct 69, pages 16, stop page-ceiling, elapsed 169629ms` then `probe: glints all SHORTFALL — target 100, recent distinct 69, shortfall 31 (pages 16, stop page-ceiling)`.
- What this excludes: the hard anonymous fallback (anonymous run `49182581724` = 30 rows, 1 page), `probeSessionRequired`, `BLOCKED`, `FAULTED`, and pages=1 anonymous-shaped responses. What it does NOT exclude: partial session decay (cookies accepted but supply downgraded). The 104→69 recent-distinct split stays open; "daily yield variance" is the consistent reading, not a proven one.
- Trigger (developer decision): manual routine informed by the probe's printed `(pages, stopReason)` evidence. The signals that justify an immediate refresh: `BLOCKED`, and an anonymous-shaped SHORTFALL (`pages=1`, ~30 recent, `stop hasMore-exhausted`/`stop fallback`).

### The headed-login skeleton (what transfers from login-linkedin)
- Transfers: the entry-guard idiom — the whole condition including the `process.argv[1] !== undefined` narrowing that `noUncheckedIndexedAccess` forces (`scripts/login-linkedin.ts:263`, `scripts/probe-glints.ts:274`; 11 script occurrences); the poll/deadline loop shape (2 s poll / 300 s deadline, `runLoginHelper` `scripts/login-linkedin.ts:168-260`, deadline throw with remedy `:186-190` area); the Playwright dynamic-import quarantine inside the context opener (`scripts/login-linkedin.ts:128-147`); the deps seam (`LoginHelperDeps`, `scripts/login-linkedin.ts:103-123`) extended with the gh runner seam.
- Does NOT transfer: the persistent profile (LinkedIn-specific — its walk consumes the PROFILE; Glints consumes cookies via `newContext({storageState})` on the runner, so cookies travel without fingerprint); `writeCookieFile` and the `.env` upsert (FR-2/FR-3 forbid); the feed warm-up (a LinkedIn checkpoint protocol, no Glints evidence); the mandatory keep-open hold (with the pagination-probe gate there is no readline failure site).
- Context choice: fresh non-persistent `chromium.launch({ headless: false })` + `browser.newContext()` → `context.storageState()` in memory → `browser.close()` in `finally`. The harvest seam returns the whole storageState document (full cookie records + origins) — not the LinkedIn two-field `cookies()` projection (`scripts/login-linkedin.ts:57-64`), which would pass `isValidStorageState` and fail the Playwright loader.
- FR-4 fault vocabulary (five exit-1 faults, remedy text carries no secret value):
  1. no TTY: explicit `process.stdin.isTTY` preflight — the pagination-probe gate removes the readline failure site, but FR-4 (`.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md:44`) still names the fault; check upfront, remedy "re-run from a real terminal".
  2. login timeout: deadline throw naming the remedy (the `login-linkedin` text shape, `scripts/login-linkedin.ts:186-190`).
  3. missing gh: `gh --version` preflight resolving `{code: 1, output: ""}` (ENOENT) → "install the GitHub CLI".
  4. missing auth (developer decision = GitHub CLI): `gh auth status` preflight nonzero → "run gh auth login".
  5. failed secret set: set resolves `code !== 0` → print gh's own merged output (payload-free) plus remedy.
- Exit-1 contract testing: no repo test observes `process.exit`/`exitCode` (grep over `tests/` returns zero). Thrown tagged errors are pinned by `assert.rejects` + tag + regex (`tests/login-linkedin.test.ts:216-219`, `:262-286`; `tests/replay-glints.test.ts:119-132`; `tests/probe-glints.test.ts:511`). FR-4's exit mapping itself needs an exit seam (a `deps.exit` defaulting to `process.exit`) or a black-box spawnSync subprocess test (the `tests/commit-state-rebase.test.ts` pattern).

### Offline suite and repo gates
- npm script: add `"refresh-glints-session": "tsx scripts/refresh-glints-session.ts"` beside `probe-glints` (`package.json:23`) and `login-linkedin` (`:24`). Observed registry: `lint` and `format` are directory-wide (`biome check src tests scripts`, `package.json:14`; `biome format --write src tests scripts`, `:19`) — no per-file list append is needed (the scripts-guidance "enumerate" line predates this registry state).
- Entry-guard import pin: the `tests/login-linkedin.test.ts:228-235` shape, covering BOTH FR-1 arms (no browser, no gh) in one block. Import purity is structural: heavy machinery sits in function bodies behind dynamic import, and under `tsx --test` each test file runs as its own process, so the guard compares false.
- Fake seams: fake context yields a canary storageState object; fake gh records `(argv, stdin)`; `t.mock.method(console, ...)` captures output (the N073 pattern, `tests/login-linkedin.test.ts:170-189`).
- Pins: (a) base64 roundtrip — `JSON.parse(Buffer.from(stdin, "base64"))` deep-equals the canary and passes `isValidStorageState` (producer-side copy of `tests/session.test.ts:45-54`); (b) argv secrecy — every recorded argv entry is canary-free; (c) output secrecy + success content — `lines.every(...)` negative plus `lines.some(...)` positive for the `GLINTS_SESSION_STATE` name and verification commands; (d) fault paths — `assert.rejects` with tag identity and remedy regexes; (e) exit seam or subprocess assertion for the exit-1 mapping.
- Temp hygiene: lazy `mkdtemp` prefixed `lw-refresh-glints-session-` + one `after()` (`tests/login-linkedin.test.ts:27-36`). No POSIX mode-bit test: FR-2 forbids the artifact the F023 gate protects — no secret-bearing file exists to stat. The hygiene assertion is "the seams captured everything; nothing was written".
- Hermeticity: `deps.env ?? process.env` with `env: {}` literals in tests (`tests/probe-glints.test.ts:495-539` pattern).
- knip: no config file; entries derive from the package.json scripts plus the test glob (`package.json:11`). Exports consumed only by tests stay green (`tests/probe-glints.test.ts:24-31` precedent); entry-file exports unimported by tests are tolerated (login-linkedin constants). The one red case: an export with neither an entry nor an importer (N061).
- typecheck: `include` covers src, tests, scripts (`tsconfig.json:16`); `exactOptionalPropertyTypes` forces the conditional-spread idiom for optional deps forwarding (`scripts/probe-glints.ts:224-236`); `.js`-suffixed import specifiers under `verbatimModuleSyntax`.
- Fixture: the fourth copy of the base64 storageState fixture (`tests/session.test.ts:9-15`, `tests/probe-glints.test.ts:71-77`, `tests/watcher-acquisition.test.ts:24-29`) — but producer-side: the first suite where the base64 document is the OUTPUT under test.

### Secrecy envelope (scoped)
- The guarantee: the script never serializes the harvested storage-state JSON or the secret value — no disk file, no argv entry, no log line, no `.env`, no `state/`, no `captures/`, no `.rpiv/artifacts/`. Scope per location: `captures/` is written only inside `fetchGlintsPosts` (sink constructed at `src/fetch-glints.ts:299`, consumed only during a walk — the refresh script never calls it); `state/` writers live in `runWatcher`/`fetchGlintsPosts` paths the script never enters; the only `.env` writer on any login path is `upsertDotEnvLine` (LinkedIn-only import, `scripts/login-linkedin.ts:211`); `.rpiv/artifacts/` has zero code connectivity.
- NOT guaranteed: the headed Chromium still writes its own ephemeral profile data (cookie cache, session DB) to its OS-temp user-data dir while the operator logs in. That data is Chromium-internal, dies with `browser.close()`, and is not the harvested document — but "nothing lands on disk" claims must stay scoped to what the script serializes.

## Code References
- `src/threads-session.ts:23-27` — isValidStorageState: object + non-empty cookies array (the shallow floor)
- `src/threads-session.ts:35-58` — resolveSession: decode gates, warn texts, mkdtemp materialization
- `src/threads-session.ts:69-77` — cleanupSessionDir: best-effort ENOENT-silent rm
- `src/watcher-acquisition.ts:172` — the session-first resolve (production consume point, FRD Non-Goals)
- `src/watcher-acquisition.ts:181-190` — conditional spread forwarding sessionStatePath/allTarget/recentCutoffMs
- `src/watcher-acquisition.ts:211-218` — finally cleanup of both session dirs
- `src/fetch-glints.ts:294-296` — hardened vs anonymous context factory fork on sessionStatePath
- `src/fetch-glints.ts:299` — capture sink default (constructed only inside fetchGlintsPosts)
- `src/fetch-threads.ts:175` — newContext({storageState: path}), the real consumer gate
- `src/fetch-threads.ts:140-155` — hardened launch extras (channel chromium, args, timezone)
- `src/glints-parser.ts:119-132` — anonymous page-1-only 30 rows vs authenticated pageSize 50 (measured)
- `src/glints-walk.ts:134-156` — AUTHENTICATED_ALL_MAX_PAGES 16 + dry-page constants with measured rationale
- `src/glints-walk.ts:470-474` — the evaluate mechanism the pagination probe reuses
- `src/glints-walk.ts:437-523` — walkPaginatedAll: loop, exits in order, pagination summary
- `src/config.ts:23` — ENV_NAMES.glintsSession = "GLINTS_SESSION_STATE" (single source)
- `scripts/probe-glints.ts:210-216` — session resolve + probeSessionRequired gate
- `scripts/probe-glints.ts:218` — pinned line: probe: glints session resolved
- `scripts/probe-glints.ts:244-255` — the two SHORTFALL throw sites with (pages, stop) in message
- `scripts/probe-glints.ts:258` — pinned line: probe: all checks passed
- `scripts/probe-glints.ts:274-296` — entry guard: requireSession wiring + tagged exit-1 mapper
- `scripts/login-linkedin.ts:70-78` — findSessionCookies: pure jar-snapshot predicate (poll pattern)
- `scripts/login-linkedin.ts:103-123` — LoginHelperDeps seam shape
- `scripts/login-linkedin.ts:128-147` — openDefaultContext: dynamic-import quarantine + headed launch
- `scripts/login-linkedin.ts:168-260` — runLoginHelper: poll/deadline/finally-close loop
- `scripts/login-linkedin.ts:245-254` — piped-stdin failure-site rethrow (the TTY hazard text)
- `scripts/fetch-linkedin.ts:54-76` — GitRunner + realGit: the never-rejects spawn seam contract realGh generalizes
- `.github/workflows/probe-glints.yml:13-14` — dispatch-only trigger
- `.github/workflows/probe-glints.yml:20-27` — concurrency group queues (run-id race relevance)
- `.github/workflows/probe-glints.yml:79-86` — step-scoped secret + presence preflight + probe invocation
- `package.json:11` — the test glob (knip entry derivation + per-file runner processes)
- `package.json:14,19` — directory-wide biome lint/format over src tests scripts (no per-file lists)
- `package.json:23-24` — npm-script registry templates for the new entry
- `tsconfig.json:16` — include covers src, tests, scripts
- `tests/session.test.ts:9-15` — the canonical base64 storageState fixture
- `tests/login-linkedin.test.ts:170-189` — N073 console-capture secrecy pattern
- `tests/login-linkedin.test.ts:228-235` — entry-guard import pin
- `tests/probe-glints.test.ts:495-539` — hermetic requireSession pins
- `node_modules/@types/node/child_process.d.ts:1053` — ExecFileOptions has NO input option
- `node_modules/@types/node/child_process.d.ts:1325,1380` — input? exists on SpawnSyncOptions / CommonExecOptions only

## Integration Points

### Inbound References
- `src/watcher-acquisition.ts:172` — production session-first resolve; absent/unusable → silent anonymous degrade (D8)
- `scripts/probe-glints.ts:274-279` — probe entry requireSession; `:210-216` resolve; `:218`/`:258` success lines the refresh's printed block greps
- `.github/workflows/probe-glints.yml:79-86` — the preflight: the loud validator the refresh verification dispatches
- `.github/workflows/watch.yml` — maps the secret with NO preflight by design (silent degrade; commit `ee47a12e`)

### Outbound Dependencies
- `src/threads-session.ts:23-27` — the shape gate the capture must satisfy at emit time
- `src/threads-session.ts:35-58` — the decode contract the encode inverts (compact JSON, utf8, standard base64)
- `src/config.ts:23` — the secret name constant (argv reuses it; never a second literal)
- `src/glints-walk.ts:470-474` — the evaluate mechanism the pagination probe reuses
- `scripts/fetch-linkedin.ts:54-76` — the runner-seam contract ({code, output}, never rejects)
- `scripts/login-linkedin.ts` — poll/deadline loop, quarantine, entry guard, fault text shapes
- gh CLI (operator machine, authed with repo Actions-secrets write) + the probe-glints.yml dispatch (verification)

### Infrastructure Wiring
- `package.json:23-24` — the new npm-script line lands beside the templates; lint/format need no edit (directory-wide)
- `tsconfig.json:16` — strict flags shape the seams: exactOptionalPropertyTypes conditional spreads, noUncheckedIndexedAccess guard narrowing, verbatimModuleSyntax .js specifiers
- knip entry derivation from package.json scripts + the test glob — no knip config file exists
- `.github/workflows/probe-glints.yml:20-27` — the concurrency group that queues verifications (drives the run-id resolution rule)

## Architecture Insights
- Shallow-validator / deep-consumer split: validate at the ceiling (Playwright's loader), not the floor (isValidStorageState). A capture gated only on the floor can pass the validator and fail the loader.
- Omission-as-signal: the anonymous/authenticated fork rides conditional SPREAD of sessionStatePath, not a null — why a malformed secret degrades silently in production but loudly on the probe.
- Asymmetric loudness: the hosted walk degrades quietly (FR-8 lineage); the probe dispatch is the refresh's only real validator. Every refresh pairs with a watched dispatch by design (FRD Goal 3).
- Never-rejects runner seam: faults are values; preflights name remedies; error text never echoes command input — the realGit discipline generalized to gh with an added stdin channel that lives only in the OS pipe.
- One summary object serves gate and diagnosis: GlintsAllPaginationSummary fields ride both the success path and the SHORTFALL message — verification greps and decay-vs-variance reasoning read the same log bytes.
- The entry guard is two FRs in six lines: FR-1 import purity (tests survive the import) + FR-4 exit mapping (the catch owns process.exit). Tests pin the tagged errors; the guard owns the exit code — which is why the exit mapping needs its own seam or subprocess pin.
- Print-vs-spawn split: the script's only runtime gh call is the secret set; verification commands are PRINTED (FR-5), keeping the script's blast radius at exactly one API write.

## Precedents & Lessons
5 similar past changes analyzed (6 commits + fixes).

### Precedent: LinkedIn headed manual login harvest → session secret
**Commit(s)**: `2b74c61a` (dup `f571904a`) — "feat: linkedin credential-login fallback with workflow secret refresh" (2026-11-01); `a8752bfc` — "feat: run the linkedin leg on the local pc (voyager transport, payload push, login helper)" (2026-11-05, introduced `scripts/login-linkedin.ts`); `e624cec2` — "linkedin: add the operator chain and the runProbe seam" (2026-11-12); `5292e659` — "linkedin: make the keep-open hold name the piped-stdin failure" (2026-11-12)
**Blast radius**: `2b74c61a` = 11 files, +1442 lines (watch.yml refresh step: `gh secret set --body-file`, scoped PAT `LINKEDIN_SECRET_WRITER`, committed login-cooldown marker)

**Follow-up fixes**:
- `bf6594c8` (2026-11-03, 2 days later) — "refactor: rewire threads fetcher seams and delete the linkedin-login fallback" (−2421 lines): automated credential login was the most-challenged LinkedIn pattern
- `5292e659` — readline rejected on piped stdin AFTER the harvest landed; fix = fail-loud rethrow at the failure site naming the remedy
- Design rehearsal: replaying the harvested storageState into a fresh context was DISPROVED on LinkedIn (page with no Load-more); persistent profile adopted; session died within ~10 minutes even single-client

**Takeaway**: credential-login variants die fast; headed manual harvest survives. Rehearse the harvested Glints storageState on the runner — the probe dispatch IS the rehearsal.

### Precedent: Glints authenticated session wiring (the consumer being refreshed)
**Commit(s)**: `934455fa` — "Add Glints as a third platform surface" (2026-12-09, 38 files); `c0fde024` — "glints: paginate authenticated all surface to scrollRounds target" (2026-12-12); `23e12a1f` — "probe-glints: gate authenticated runner supply before production enable" (2026-12-12); `ee47a12e` — "glints: wire session and judge-seam target count in production" (2026-12-12); `de9180aa` — "ci: install full chromium for hardened glints factory" (2026-12-12); `4d6ce6d2` — "spike: disposable anonymous glints probe" (2026-12-14, HEAD)

**Follow-up fixes**:
- `de9180aa` — hardened `channel: "chromium"` needed full `npx playwright install chromium` (not `--only-shell`) plus `-full` cache suffix (run `48935006517` failed)
- `86e1b4cc` — +1400 test lines the same day, pinning pagination/probe/counting contract gaps found right after wiring

**Lessons from docs**: unset Actions secrets map to `""` — hence the preflight; watch.yml has no preflight by design (D8, rollback = secret removal); operator provisioning was a one-time manual `gh secret set` — this script is the repo's FIRST secret-setting script.

**Takeaway**: the probe gate has teeth; a failed set leaves the stale secret and the dispatch can pass green on it — hence the `gh secret list` timestamp check in the printed block.

### Precedent: Threads authenticated session (the degrade contract + only refresh runbook)
**Commit(s)**: `9e1c8ef9` — "feat: authenticated threads fetch with recency cutoff" (2026-10-25, 12 files) — introduced `src/threads-session.ts` + watch.yml mapping; no session bug fixes since

**Lessons from docs**: README's threads runbook is the only live secret-refresh procedure (manual browser export → base64 → `gh secret set < storage-state.json.b64`, "session lasts about 1 year"). Refresh cadence varies ~3 orders of magnitude per platform.

**Takeaway**: `resolveSession` null-degrade is the contract to preserve — never break the anonymous fallback path.

### Composite Lessons
- Automated credential login is a proven dead end in this repo (`2b74c61a` deleted by `bf6594c8` in 2 days); headed manual harvest is the surviving pattern; verify on the runner before declaring success.
- stdin/TTY is the #1 recurring harvest-script failure (`5292e659`); the refresh script front-runs it with the `process.stdin.isTTY` preflight and keeps fail-loud remedies.
- Local success ≠ runner supply (`934455fa` → `23e12a1f`); verification = watched dispatch + `gh secret list` timestamp (the stale-secret green-pass trap).
- Same-day CI environment breaks are normal for browser launches (`de9180aa`); ride the existing dynamic-import quarantine and the existing hardened factory.
- First secret-setting script in the repo: exit 1 naming remedies, no shell, no value in argv/logs/disk (serialized), scope arguments explicit.

## Historical Context (from `.rpiv/artifacts/`)
- `.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md` — governing FRD: scope pick 1, FR-1..FR-6, acceptance criteria, open questions
- `.rpiv/artifacts/discover/2026-12-14_06-36-31_login-glints-hosted-credentials.md` — superseded credential-login FRD (on hold)
- `.rpiv/artifacts/designs/2026-11-11_07-46-39_linkedin-browser-walk-migration.md` — persistent-profile vs storageState-replay lesson
- `.rpiv/artifacts/designs/2026-11-12_10-34-39_linkedin-operator-chain.md` — entry-guard lesson: all module-scope work inside the exported function (ea11969)
- `.rpiv/artifacts/designs/2026-12-11_17-32-44_glints-all-surface-scrollrounds-target.md` — probe supply-gate design (934455fa precedent lesson)
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md` — N061 knip record (the export with neither entry nor importer)

## Developer Context
**Q (discover: Scope path: session refresh): Which path do you pick: session refresh/reliability, or a disposable hosted credential-login spike first?**
A: `1` — session refresh path

**Q (discover: Foundational intent): What problem do you solve, and who hits it when this setup step is missing?**
A: "i can not get many data without login" (verbatim, from the prior discover FRD)

**Q (.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md:44): Which fault does FR-4's "missing auth" name?**
A: GitHub CLI auth — a `gh auth status` preflight through the gh seam before the browser opens; Glints login failure stays under login-timeout.

**Q (FRD open question 1): Which logged-in signal gates the capture?**
A: Pagination probe — one `searchJobsV3` `page=2/pageSize=50` evaluate from the login context (`src/glints-walk.ts:470-474` mechanism); non-empty page 2 = capture. Developer-selected design; still needs validation against a real login.

**Q (FRD open question 3): What triggers a refresh?**
A: Manual routine informed by the probe's printed `(pages, stopReason)` evidence.

## Related Research
- None yet.

## Open Questions
- Logged-in signal — validation residual. The pagination probe is the selected design (Developer Context) but has not been observed against a real Glints login. The first manual run must confirm page-2-non-empty ⇔ authenticated, and should record the actual Glints session cookie names for a future cheaper gate. Original FRD text: "Research must identify a reliable signal in the page or context: cookie names, landing URL, or an operator confirmation step."
- Session lifetime. Research must estimate Glints storage-state lifetime from evidence. The 2026-12-12 secret still authenticated on 2026-12-14. (Unchanged — no further evidence landed.)
- SHORTFALL semantics — split residual. Observed `pages 16, stop page-ceiling` on run `49182804383` excludes the hard anonymous fallback only; partial session decay is not excluded. A decay observation needs an anonymous-shaped run (`pages=1`, ~30 recent, `stop hasMore-exhausted`) or `stop fallback`. Original FRD text: "Research must split daily yield variance from session decay in the 104-to-69 recent-distinct change."
