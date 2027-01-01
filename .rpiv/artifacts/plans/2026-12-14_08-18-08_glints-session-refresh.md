---
date: 2026-12-14T08:18:08+0700
author: Yogiswara Utama
commit: 4d6ce6d2
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: glints-session-refresh
tags: [plan, glints, session-refresh, operator-scripts, gh-secret, playwright]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-14_08-09-42_glints-session-refresh.md
phase_count: 5
phases:
  - { n: 1, title: Seams + fault vocabulary, files: [scripts/refresh-glints-session.ts], depends_on: [] }
  - { n: 2, title: Harvest leg, files: [scripts/refresh-glints-session.ts], depends_on: [1] }
  - { n: 3, title: gh leg + printed verification, files: [scripts/refresh-glints-session.ts], depends_on: [2] }
  - { n: 4, title: Exit surface + wiring, files: [scripts/refresh-glints-session.ts, package.json], depends_on: [3] }
  - { n: 5, title: Offline suite, files: [tests/refresh-glints-session.test.ts], depends_on: [1, 2, 3, 4] }
unresolved_phase_count: 0
last_updated: 2026-12-14T08:18:08+0700
last_updated_by: Yogiswara Utama
---

# Glints Session Refresh Implementation Plan

## Overview

One entry-guarded operator monolith, `scripts/refresh-glints-session.ts`, walks the operator through a headed manual Glints login, gates the capture on a pagination probe (page=2/pageSize=50 searchJobsV3 evaluate), captures the storageState in memory, base64-encodes it, and sets the `GLINTS_SESSION_STATE` GitHub secret through a stdin-only `gh` spawn — then prints the probe-glints verification chain. The offline suite pins every fault, the secrecy envelope, and the exit mapping through `main(deps): Promise<number>` (the probe-judge idiom). No production pipeline code changes.

## Requirements

- FR-1 — entry-guarded `scripts/refresh-glints-session.ts`; importing opens no browser and runs no `gh` command.
- FR-2 — the secret value never lands on disk (no cookie file, no body file, no temp artifact).
- FR-3 — no `.env` upsert on the Glints path.
- FR-4 — five exit-1 faults with remedy text: no TTY, login timeout, missing gh, missing auth, failed set. Error text contains no secret value.
- FR-5 — verification commands are PRINTED (never spawned by the script); success output names the secret and prints no session value.
- FR-6 — an offline suite pins the contract: fake context + fake gh seams, base64 roundtrip, canary secrecy in argv and output, exit-1 fault paths.
- Acceptance: `npm test`/`typecheck`/`lint`/`knip` green; a real-TTY run exits 0 after hand login; a `probe-glints.yml` dispatch ends watched-green with `probe: glints session resolved` and `probe: all checks passed` in the log.

## Current State Analysis

The hosted Glints leg authenticates through `GLINTS_SESSION_STATE` (base64 storageState), resolved session-first at `src/watcher-acquisition.ts:172` with silent anonymous degrade (D8). Today's only refresh procedure is a manual `gh secret set` runbook — no tool in the repo writes a secret; grep confirms zero `gh` usage in src/scripts/tests, zero `isTTY` checks in scripts/, and no stdin-capable child runner (`execFile` carries no `input` option — `@types/node/child_process.d.ts:1053` vs `:1325`/`:1380`).

### Key Discoveries

- `resolveSession` (`src/threads-session.ts:35-58`) is the CONSUME path (decode secret → temp file). Refresh is the encode path (`storageState()` → base64) — no helper exists; reuse `isValidStorageState` (`src/threads-session.ts:23-27`) as the emit-time floor; the real ceiling is Playwright's `newContext({storageState})` loader (`src/fetch-threads.ts:175-179`, full cookie records required).
- Probe evaluate mechanics are importable, not re-implementable: `buildSearchRequestBody`/`buildSearchEvaluateScript` (`src/glints-walk.ts:240`/`:260`) and `parseSearchJobs` (`src/glints-parser.ts:212`, prints one `glints-parser:` console line per body). `AUTHENTICATED_SEARCH_PAGE_SIZE = 50` (`src/glints-parser.ts:132`) is the measured cap — import, never hardcode.
- Landing page reuses the exported `GLINTS_ORIGIN_URL` (`src/glints-walk.ts`) — a same-origin evaluate by construction.
- The verification chain rides `probe-glints.yml` (dispatch-only `:13-14`; concurrency group queues, `:20-27`; step-scoped secret + preflight `:79-86`) and the probe's pinned lines `probe: glints session resolved` (`scripts/probe-glints.ts:218`) / `probe: all checks passed` (`:258`). A naive `gh run list -L1` can watch a stale run because the group queues — the printed block resolves the run id with a sleep + status filter.
- Entry guard `process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href` — 10/10 npm-registered TS entries (`noUncheckedIndexedAccess` forces the narrowing).
- `package.json:14,19` lint/format are directory-wide over src tests scripts — no per-file registration; knip derives the entry from the npm script (`package.json:11`); tsconfig includes scripts.
- GitHub secret ceiling: 48 KB — the base64 storageState fits comfortably.
- The exit-1 mapping needs its own surface: no repo test observes `process.exit`; `main(deps): Promise<number>` + `process.exit(await main())` (`scripts/probe-judge.ts:273`, `tests/probe-judge.test.ts:2-5`) is the only pinnable idiom.

## Desired End State

```text
$ npm run refresh-glints-session
refresh-glints-session: browser open — log in to Glints by hand (2FA included); waiting for the session...
refresh-glints-session: logged-in gate passed — page 2 returned N candidate(s)
refresh-glints-session: session captured in memory (no file written)
refresh-glints-session: secret GLINTS_SESSION_STATE set
refresh-glints-session: verify (printed, never spawned):
  1. gh secret list --repo <owner>/<repo>   # Updated column shows a fresh GLINTS_SESSION_STATE timestamp
  2. gh workflow run probe-glints.yml --ref "$(git branch --show-current)"
  3. sleep 10 && gh run list --workflow=probe-glints.yml --limit 5 --json databaseId,status,createdAt  # take the newest queued/in_progress run created after the dispatch
  4. gh run watch <run-id> --exit-status
  5. gh run view <run-id> --log | grep -F 'probe: glints session resolved'
     gh run view <run-id> --log | grep -F 'probe: all checks passed'
```

Five faults exit 1 naming a remedy: no TTY (`re-run from a real terminal`), login timeout (`complete the login in the opened window, then re-run`), missing gh (`install the GitHub CLI`), missing auth (`run gh auth login`), failed set (gh's own payload-free output + remedy).

## What We're NOT Doing

- No automated verification spawn (FR-5): the script's gh calls are exactly `--version`, `auth status`, `secret set`.
- No credential login revival (deleted by `bf6594c8` on LinkedIn; superseded FRD on hold).
- No cookie file, no `.env` upsert, no temp artifact (FR-2/FR-3). The headed Chromium's own ephemeral OS profile data is out of scope (Chromium-internal, dies with `browser.close()`).
- No shared `scripts/gh-runner.ts` module (zero second consumer today — the replay-report extraction template stays the growth valve).
- No production pipeline changes: `resolveSession` precedence (`src/watcher-acquisition.ts:172`), `platforms.glints`, watch.yml all untouched.
- No automated refresh trigger: cadence stays a manual routine informed by probe evidence.

## Decisions

### Monolithic operator script (directional — developer confirmed)

Ambiguity: FR-1 mandates an entry-guarded module, not a file count. Explored: monolith (10/10 precedent — `scripts/login-linkedin.ts:129-268`, `scripts/probe-glints.ts:274-296`) vs split-at-birth (no precedent; both historical splits `replay-report.ts`/`replay-skeleton.ts` were retroactive; +1 module, +1 `.js` import, +2-4 knip-consumed exports, +1 suite for testability the deps seam already buys). Decision: monolith; retroactive extraction is the growth valve.

### Exit surface: main(deps): Promise<number>

FR-6 requires the offline exit-1 pin; no repo test observes `process.exit` (research grep: zero). The probe-glints tagged-throw + catch-all mapper leaves the mapping unpinned. `main()` returning the code with the guard calling `process.exit(await main())` (`scripts/probe-judge.ts:199`, `:272-273`) pins every fault arm (`tests/probe-judge.test.ts:2-5` documents the pattern). Tagged-error factories + guards (the `scripts/probe-glints.ts:18-110` idiom) carry the fault vocabulary; `main()` owns the mapping.

### Injectable TTY probe (FR-4-driven)

`isTTY?: () => boolean`, default `() => process.stdin.isTTY === true`, checked FIRST — before `gh` preflights and the browser. FR-4's no-TTY fault must exit 1 and pin offline; `scripts/login-linkedin.ts:253` handles a LATER readline failure (harvest already landed) and cannot pin the FR-4 arm. `scripts/linkedin-chain.ts:25-27` ("no TTY check ... by decision") is a chain-local decision, not repo-wide law — this script writes a repo secret, so failing before the browser opens is the safer contract. Deliberate, FR-4-scoped divergence.

### GhRunner: never-rejects spawn seam with stdin

`GhRunner = (args: readonly string[], stdin?: string) => Promise<{ code: number; output: string }>` — faults are values. `realGh` = `spawn("gh", args, { shell: false, windowsHide: true })` + `child.stdin.write(payload)`/`end()` when a payload rides; stdout/stderr buffered from `close`; the `error` event (ENOENT) resolves `{ code: 1, output: "" }` — the `realGit` coercion (`scripts/fetch-linkedin.ts:55-76`). Async `execFile` has no `input` option (research-verified against `@types/node`), so the stdin channel is new code; no shell string anywhere (the repo's fixed-argv discipline).

### Three runtime gh calls; verification print-only

Corrects the solutions artifact's "only runtime gh call" line: `gh --version`, `gh auth status`, and `gh secret set` are all runtime calls (FR-4's preflights + the set). ONLY verification is print-only (FR-5). Preflight order: isTTY → `gh --version` → `gh auth status`, all BEFORE the browser opens — a broken gh never burns the operator's 2FA login.

### No env field in RefreshDeps

The script reads no environment variable: it writes the secret (never reads it), gh auth rides gh's own config, and the ambient `GITHUB_REPOSITORY` is never read for a write (it exists only inside Actions — the wrong-target hazard `guardCheckout` guards for pushes). Deviates from the solutions artifact's dep list ("plus env") — YAGNI, evidence-backed.

### Headed NON-persistent context, GLINTS_ORIGIN_URL landing

`chromium.launch({ headless: false })` + `browser.newContext({ viewport: null })` (viewport rides newContext — a BrowserContext option `LaunchOptions` lacks, `src/fetch-threads.ts:180`) — the lifecycle of `makeChromiumContextFactory` (`src/fetch-threads.ts:157-201`, F022 setup guard: each close individually guarded, original error rethrown unmasked) with `openDefaultContext`'s options (`scripts/login-linkedin.ts:129-147`). NOT `launchPersistentContext`: the hosted consumer rides cookies via `newContext({storageState})`, so cookies travel without fingerprint (the LinkedIn profile lesson does not transfer). Landing on `GLINTS_ORIGIN_URL` keeps the probe evaluate same-origin by construction; the operator sees the board and clicks Masuk. Cleanup: the script owns `try { ... } finally { await context.close(); await browser.close(); }` on every path.

### Pagination-probe gate (developer-selected design; first real run validates)

One in-page `searchJobsV3` `page=2/pageSize=50` evaluate from the login page (the walk's mechanism, `src/glints-walk.ts:537`); parsed by `parseSearchJobs`. Non-empty page 2 OR `hasMore === true` = logged-in → capture `context.storageState()` in memory → `isValidStorageState` → base64. Probe faults (403 challenge, shape fault, evaluate throw) read as "not yet logged in" and KEEP POLLING until the deadline — no new fault class; the deadline throws the login-timeout fault. Poll 2s / timeout 300s (the `runLoginHelper` shape, `scripts/login-linkedin.ts:168-260`).

### Fixed-argv builder + stdin-only delivery

argv = `["secret", "set", ENV_NAMES.glintsSession, ...(--repo)]` built in one function no call site can extend with `-b`/`--body-file`/`-e` (`-e` would set an environment-scoped secret the workflow preflight never sees — `probe-glints.yml` has no `environment:` key). `--repo OWNER/REPO` is an optional explicit flag (`repoForArgv`, the `keepOpenForArgv` idiom `scripts/login-linkedin.ts:158`); the ambient `GITHUB_REPOSITORY` is never read. The set runs AFTER the browser closes; the payload exists only in the OS pipe.

### Printed verification block (five commands)

In acceptance order: (1) `gh secret list` — the Updated column timestamp check (the stale-secret green-pass trap); (2) `gh workflow run probe-glints.yml --ref "$(git branch --show-current)"` (the subshell form paste-works in bash AND PowerShell; branch-safe dispatch); (3) `sleep 10` + `gh run list --workflow=probe-glints.yml --limit 5 --json databaseId,status,createdAt` — take the newest queued/in_progress run created after the dispatch (the concurrency group queues — `probe-glints.yml:20-27`); (4) `gh run watch <run-id> --exit-status`; (5) the pinned greps `probe: glints session resolved` / `probe: all checks passed` — they let the operator distinguish "refresh failed" from "board supply was low" on a red watch. Secret name from `ENV_NAMES.glintsSession` (`src/config.ts:23`) — never a second literal.

### console-direct line sink (directional — developer confirmed)

Bare `console.log/warn/error` like `scripts/probe-glints.ts:200` — the nearest sibling sets the glints-script convention; the suite pins lines via `t.mock.method(console, ...)` (the 30+ site repo idiom, `tests/probe-glints.test.ts:242-289`); one less deps field. The Logger seam (`scripts/login-linkedin.ts:122`) stays the interactive-PC-script alternative, not taken.

### No secret-size pre-guard

The 48 KB ceiling is covered by the failed-set fault carrying gh's own payload-free output; a duplicate size check would fork the truth.

## Phase 1: Seams + fault vocabulary (foundation)

### Overview

The script's static skeleton: constants, the deps seam, the GhRunner type + `realGh` (spawn + stdin, never rejects), the five tagged-error factories + guards, and `repoForArgv`. Depends on nothing; foundation for every later phase.

### Changes Required:

#### 1. scripts/refresh-glints-session.ts

**File**: scripts/refresh-glints-session.ts
**Changes**: NEW — module header, imports, constants, RefreshDeps, GhRunner/realGh, five tagged-error factories + guards, repoForArgv.

```typescript
/**
 * The Glints session refresh (FRD FR-1..FR-6): one operator command that
 * refreshes the GLINTS_SESSION_STATE secret from a hand-logged-in browser
 * session.
 *
 *   isTTY → gh --version → gh auth status  (preflights, BEFORE the browser)
 *   → headed NON-persistent Chromium + manual login (2FA included)
 *   → pagination-probe poll (page=2/pageSize=50 searchJobsV3 evaluate)
 *   → context.storageState() in memory → isValidStorageState → base64
 *   → gh secret set GLINTS_SESSION_STATE (payload on stdin only)
 *   → PRINTED verification block (FR-5 — printed, never spawned)
 *
 * Secrecy envelope (FR-2/FR-4): the harvested document exists only in
 * memory and the OS pipe — no file, no argv entry, no log line, no .env,
 * no state/, no captures/. Failure output is rebuilt from stdout/stderr
 * only (the realGit no-echo discipline); no error text carries the value.
 *
 * Exit surface (FR-6): main(deps) RETURNS the exit code; the entry guard
 * maps it with process.exit — the probe-judge idiom, pinnable offline.
 * The five FR-4 faults are tagged errors thrown at the failure site and
 * mapped 1:1 to return 1 with one remedy line.
 *
 * Entry-guarded (scripts/ idiom): importing the module opens no browser
 * and runs no gh. Phases 2-4 append the harvest leg, the gh leg, and
each phase's fence adds its own imports.
  */

import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { LOGIN_TIMEOUT_MS, POLL_INTERVAL_MS } from "../scripts/login-linkedin.js";

/** The probe surface: the reserved "all" main-board query (D6's empty-SearchTerm shape). */
export const PROBE_SURFACE = { type: "glints", value: "all" } as const;

/** The logged-in gate page: page 2 is empty for anonymous readers (page-1-only, 30 rows). */
export const PROBE_PAGE = 2;

// --- The five FR-4 faults: the tagged-error idiom (probe-glints.ts:57) ---

const REFRESH_NO_TTY = "RefreshNoTtyError";

/** FR-4 fault 1: stdin is not a TTY — the headed login and its remedies need a real terminal. */
export interface RefreshNoTty extends Error {
  name: string;
}

export function refreshNoTty(): RefreshNoTty {
  const error = new Error(
    "refresh-glints-session: no TTY on stdin — re-run from a real terminal (the login needs a real browser and keyboard)",
  ) as RefreshNoTty;
  error.name = REFRESH_NO_TTY;
  return error;
}

export function isRefreshNoTty(error: unknown): error is RefreshNoTty {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REFRESH_NO_TTY
  );
}

const REFRESH_LOGIN_TIMEOUT = "RefreshLoginTimeoutError";

/** FR-4 fault 2: no logged-in session within the budget — the poll deadline threw. */
export interface RefreshLoginTimeout extends Error {
  name: string;
}

export function refreshLoginTimeout(timeoutMs: number): RefreshLoginTimeout {
  const error = new Error(
    `refresh-glints-session: no logged-in Glints session appeared within ${Math.round(timeoutMs / 60_000)} min — complete the login (2FA included) in the opened window, then re-run`,
  ) as RefreshLoginTimeout;
  error.name = REFRESH_LOGIN_TIMEOUT;
  return error;
}

export function isRefreshLoginTimeout(error: unknown): error is RefreshLoginTimeout {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REFRESH_LOGIN_TIMEOUT
  );
}

const REFRESH_GH_MISSING = "RefreshGhMissingError";

/** FR-4 fault 3: gh --version resolved {code:1, output:""} — the CLI is not installed. */
export interface RefreshGhMissing extends Error {
  name: string;
}

export function refreshGhMissing(): RefreshGhMissing {
  const error = new Error(
    "refresh-glints-session: the GitHub CLI is not installed — install the GitHub CLI (https://cli.github.com) and re-run",
  ) as RefreshGhMissing;
  error.name = REFRESH_GH_MISSING;
  return error;
}

export function isRefreshGhMissing(error: unknown): error is RefreshGhMissing {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REFRESH_GH_MISSING
  );
}

const REFRESH_GH_AUTH = "RefreshGhAuthError";

/** FR-4 fault 4: gh auth status exited nonzero — the CLI has no usable account. */
export interface RefreshGhAuth extends Error {
  name: string;
}

export function refreshGhAuth(detail: string): RefreshGhAuth {
  const error = new Error(
    `refresh-glints-session: the GitHub CLI is not authenticated — run gh auth login (the account needs repo Actions-secrets write) — gh said: ${detail || "(no output)"}`,
  ) as RefreshGhAuth;
  error.name = REFRESH_GH_AUTH;
  return error;
}

export function isRefreshGhAuth(error: unknown): error is RefreshGhAuth {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REFRESH_GH_AUTH
  );
}

const REFRESH_SET_FAILED = "RefreshSetFailedError";

/** FR-4 fault 5: gh secret set exited nonzero — gh's own payload-free merged output rides the message. */
export interface RefreshSetFailed extends Error {
  name: string;
}

export function refreshSetFailed(detail: string): RefreshSetFailed {
  const error = new Error(
    `refresh-glints-session: gh secret set failed — gh said: ${detail || "(no output)"} — fix the cause and re-run (the session value never enters this message)`,
  ) as RefreshSetFailed;
  error.name = REFRESH_SET_FAILED;
  return error;
}

export function isRefreshSetFailed(error: unknown): error is RefreshSetFailed {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REFRESH_SET_FAILED
  );
}

/**
 * Injectable gh runner (the GitRunner contract generalized,
 * scripts/fetch-linkedin.ts:55-76, with the stdin channel async execFile
 * cannot carry): args + optional stdin payload → exit code + gh's own
 * merged output (stdout and stderr interleaved in arrival order, trimmed).
 * NEVER rejects — every fault (ENOENT, nonzero exit, EPIPE on a child
 * that exited before consuming stdin) is a value. The payload never
 * enters argv and failure output never echoes it (both channels are
 * child-owned).
 */
export type GhRunner = (
  args: readonly string[],
  stdin?: string,
) => Promise<{ code: number; output: string }>;

/** The real gh on PATH — main()'s default runner; the suite injects fakes instead of pinning it. */
export const realGh: GhRunner = async (args, stdin) => {
  return await new Promise((resolve) => {
    const child = spawn("gh", [...args], { shell: false, windowsHide: true });
    let output = "";
    const append = (chunk: unknown): void => {
      output += typeof chunk === "string" ? chunk : String(chunk);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    // EPIPE: the child exited before consuming stdin — swallowed here so
    // the stream error never escapes the value contract; the close/error
    // resolution below still carries the real exit code.
    child.stdin?.on("error", () => {});
    child.on("error", () => {
      // ENOENT (gh not installed) and spawn-level faults: {code:1, output:""} —
      // the realGit coercion shape; the preflight turns it into the named fault.
      resolve({ code: 1, output: "" });
    });
    child.on("close", (code) => {
      resolve({
        code: typeof code === "number" && Number.isInteger(code) ? code : 1,
        output: output.trim(),
      });
    });
    if (stdin !== undefined) {
      child.stdin?.write(stdin);
    }
    child.stdin?.end();
  });
};

/** The browser-context seam the offline suite injects (no headed Chromium in tests). */
export interface RefreshSessionContext {
  evaluate: (script: string) => Promise<unknown>;
  storageState: () => Promise<unknown>;
  close: () => Promise<void>;
}

export interface RefreshDeps {
  /** TTY probe (FR-4, checked first). Default: () => process.stdin.isTTY === true. */
  isTTY?: () => boolean;
  /** gh runner. Default: realGh (spawn, no shell, payload on stdin only). */
  gh?: GhRunner;
  /** Session opener. Default: headed non-persistent Chromium (own playwright quarantine site). */
  openSession?: () => Promise<RefreshSessionContext>;
  /** Probe poll cadence. Default: POLL_INTERVAL_MS. */
  pollMs?: number;
  /** Login budget. Default: LOGIN_TIMEOUT_MS. */
  timeoutMs?: number;
  /** Injectable sleep. Default: the setTimeout promise. */
  sleepFn?: (ms: number) => Promise<void>;
  /** Millisecond clock for the deadline. Default: Date.now. */
  now?: () => number;
}

/**
 * The optional explicit secret target (the keepOpenForArgv idiom,
 * scripts/login-linkedin.ts:158). Default: undefined — gh resolves
 * OWNER/REPO from the cwd remote (the operator works from a dedicated
 * clone). The ambient GITHUB_REPOSITORY is never read for a write: it
 * exists only inside Actions runs, and an inherited value would retarget
 * the secret.
 */
export function repoForArgv(argv: readonly string[]): string | undefined {
  const index = argv.indexOf("--repo");
  const value = index >= 0 ? argv[index + 1] : undefined;
  return value !== undefined && value.trim() !== "" ? value.trim() : undefined;
}

// Phase 4 appends main(deps): Promise<number> and the entry guard below
// (process.exit(await main())); Phases 2-3 append the harvest and gh legs
// above this marker line, each with its own imports.

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Phase 4 replaces this placeholder guard with process.exit(await main()).
}
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Scoped lint passes: `npx biome check scripts/refresh-glints-session.ts`

#### Manual Verification:
- [x] Module top level carries declarations only — importing opens no browser and spawns no gh (the automated pin lands with the Phase 5 suite)

## Phase 2: Harvest leg

### Overview

The headed non-persistent context opener (dynamic-import quarantine, F022 setup guard, GLINTS_ORIGIN_URL landing), the pagination-probe poll/deadline loop, and the in-memory capture + base64 encode. Depends on Phase 1; strictly sequential.

### Changes Required:

#### 2. scripts/refresh-glints-session.ts

**File**: scripts/refresh-glints-session.ts
**Changes**: MODIFY — openDefaultSessionContext (the deps.openSession default), probeOnce (the gate evaluate), harvestSession (the poll loop + capture + encode), their import-block additions.

```typescript
// --- Phase 2: HARVEST LEG — incremental change set on top of Phase 1 ---
// (a) Import-block additions (sorted: node: imports first, then ../src by specifier):

import { AUTHENTICATED_SEARCH_PAGE_SIZE, parseSearchJobs } from "../src/glints-parser.js";
import {
  buildSearchEvaluateScript,
  buildSearchRequestBody,
  GLINTS_ORIGIN_URL,
} from "../src/glints-walk.js";
import { isValidStorageState } from "../src/threads-session.js";

// (b) New functions, inserted ABOVE the "Phase 4 appends..." marker line:

/** Best-effort close (the state.ts:356-361 trap idiom): a failing close never masks the original error. */
async function closeQuietly(target: { close(): Promise<void> }): Promise<void> {
  try {
    await target.close();
  } catch {
    // Best-effort cleanup; the caller's original error wins.
  }
}

/**
 * The production context opener — the script's own playwright quarantine
 * site (the ONLY Playwright import in this module, so importing it never
 * loads Playwright and the offline suite injects openSession instead).
 * Headed NON-persistent Chromium (cookies travel via storageState on the
 * runner — the LinkedIn persistent-profile lesson does not transfer),
 * landing on GLINTS_ORIGIN_URL so the probe evaluate is same-origin by
 * construction. F022 discipline (src/fetch-threads.ts:157-201): a throw
 * from newContext/newPage/goto must not orphan the launched Chromium —
 * browser.close() closes every context/page it owns, and the original
 * error is rethrown unmasked.
 */
async function openDefaultSessionContext(): Promise<RefreshSessionContext> {
  const { chromium } = await import("playwright");
  // viewport rides newContext (a BrowserContext option — LaunchOptions has no
  // such member; src/fetch-threads.ts:180 sets it there too). launch() keeps
  // launch-only options; the context owns the context options.
  const browser = await chromium.launch({ headless: false });
  try {
    const context = await browser.newContext({ viewport: null });
    const page = await context.newPage();
    await page.goto(GLINTS_ORIGIN_URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
    return {
      evaluate: (script) => page.evaluate(script),
      storageState: () => context.storageState(),
      close: async () => {
        await closeQuietly(context);
        await closeQuietly(browser);
      },
    };
  } catch (error) {
    await closeQuietly(browser);
    throw error;
  }
}

/** One probe evaluate's outcome: the gate verdict, or null = "not yet logged in" (keep polling). */
interface ProbeVerdict {
  candidates: number;
  hasMore: boolean;
}

/**
 * One pagination-probe evaluate from the login page — the walk's own
 * mechanism (src/glints-walk.ts:537, buildSearchRequestBody +
 * buildSearchEvaluateScript) with the gate's fixed pair: page
 * PROBE_PAGE at AUTHENTICATED_SEARCH_PAGE_SIZE. Anonymous readers are
 * page-1-only at 30 rows (src/glints-parser.ts:119-126), so a non-empty
 * page 2 — or hasMore anywhere in the pair — reads logged-in. Every
 * probe fault (evaluate throw, non-200 challenge, shape fault) is
 * "not yet logged in": null, never a throw — the poll deadline owns the
 * timeout fault. parseSearchJobs' one glints-parser: line per tick is
 * the operator's live gate evidence.
 */
async function probeOnce(session: RefreshSessionContext): Promise<ProbeVerdict | null> {
  const body = buildSearchRequestBody(PROBE_SURFACE, PROBE_PAGE, AUTHENTICATED_SEARCH_PAGE_SIZE);
  let result: unknown;
  try {
    result = await session.evaluate(buildSearchEvaluateScript(body));
  } catch {
    return null;
  }
  if (typeof result !== "object" || result === null) return null;
  const record = result as { status?: unknown; body?: unknown };
  if (typeof record.status !== "number" || typeof record.body !== "string") return null;
  if (record.status !== 200) return null;
  const parsed = parseSearchJobs(record.body);
  if (parsed.kind !== "rows") return null;
  return { candidates: parsed.candidates.length, hasMore: parsed.hasMore };
}

/** The harvest leg's product: the base64 secret value + the gate's evidence. */
export interface HarvestResult {
  /** Compact JSON.stringify → utf8 → standard base64 (the resolveSession encode inverse). */
  secretValue: string;
  /** The passing probe's page-2 candidate count (the success log line's evidence). */
  probeCandidates: number;
}

/** The harvest leg's injected knobs (main() resolves the RefreshDeps defaults into this). */
export interface HarvestDeps {
  session: RefreshSessionContext;
  pollMs: number;
  timeoutMs: number;
  sleepFn: (ms: number) => Promise<void>;
  now: () => number;
}

/**
 * Poll the logged-in gate until it passes or the budget dies (the
 * runLoginHelper shape, scripts/login-linkedin.ts:173-260), then capture
 * the storageState IN MEMORY and encode it — compact JSON.stringify →
 * utf8 → standard base64, byte-invertible by resolveSession's decoder
 * (src/threads-session.ts:35-58). Probe faults keep polling; the
 * deadline throws the FR-4 login-timeout fault. The emit-time floor
 * (isValidStorageState) rejects a cookie-less document BEFORE the
 * base64 — the deep newContext({storageState}) loader would silently
 * drop it in the hosted run.
 */
export async function harvestSession(deps: HarvestDeps): Promise<HarvestResult> {
  const deadline = deps.now() + deps.timeoutMs;
  let verdict: ProbeVerdict | undefined;
  for (;;) {
    const current = await probeOnce(deps.session);
    if (current !== null && (current.candidates > 0 || current.hasMore)) {
      verdict = current;
      break;
    }
    if (deps.now() >= deadline) {
      throw refreshLoginTimeout(deps.timeoutMs);
    }
    await deps.sleepFn(deps.pollMs);
  }
  const state: unknown = await deps.session.storageState();
  if (!isValidStorageState(state)) {
    throw new Error(
      "refresh-glints-session: the harvested storageState carries no cookies — complete the login (2FA included) in the opened window, then re-run",
    );
  }
  return {
    secretValue: Buffer.from(JSON.stringify(state), "utf8").toString("base64"),
    probeCandidates: verdict.candidates,
  };
}
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Scoped lint passes: `npx biome check scripts/refresh-glints-session.ts`

#### Manual Verification:
- [x] The opener launches headed non-persistent Chromium, lands on GLINTS_ORIGIN_URL, and closes context+browser on every path (code inspection; automated pins land with the Phase 5 suite)
- [x] The refresh flow's session arrives via openSession() by construction — no requireSession analog is required (the probe-glints requireSession anchor closes here)

## Phase 3: gh leg + printed verification

### Overview

The gh preflights through the runner, the fixed-argv builder, the secret set (after browser close), and the five-command printed block. Depends on Phase 2; strictly sequential.

### Changes Required:

#### 3. scripts/refresh-glints-session.ts

**File**: scripts/refresh-glints-session.ts
**Changes**: MODIFY — buildSetArgv, preflightGh, setSecret, printVerificationBlock (no import additions in this phase; ENV_NAMES.glintsSession lands with Phase 4's main()).

```typescript
// --- Phase 3: GH LEG + PRINTED VERIFICATION — incremental change set on top of Phase 2 ---
// (no import additions in this phase — every function takes secretName: string;
//  ENV_NAMES.glintsSession is consumed by Phase 4's main(), whose fence adds the import)

// New functions, inserted ABOVE the "Phase 4 appends..." marker line:

/**
 * The fixed-argv builder: the ONLY place the set's argv is constructed,
 * so no call site can introduce -b/--body-file/-e (-e would set an
 * environment-scoped secret the probe-glints.yml preflight never sees —
 * the workflow has no environment: key). gh reads the value from stdin
 * when no body flag is passed (verified against the installed CLI's
 * gh secret set --help; there is no --input-fd flag).
 */
export function buildSetArgv(secretName: string, repo: string | undefined): string[] {
  return repo === undefined
    ? ["secret", "set", secretName]
    : ["secret", "set", secretName, "--repo", repo];
}

/**
 * The gh preflights through the runner seam: gh --version proves the CLI
 * exists (ENOENT resolves {code:1, output:""} — the FR-4 missing fault),
 * gh auth status proves a usable account (nonzero — the FR-4 auth fault,
 * carrying gh's own payload-free output). Both run BEFORE the browser
 * opens — a broken gh never burns the operator's 2FA login. Throws the
 * tagged faults at the failure site; main() maps them to exit 1.
 */
export async function preflightGh(gh: GhRunner): Promise<void> {
  const version = await gh(["--version"]);
  if (version.code !== 0 || version.output.trim() === "") {
    throw refreshGhMissing();
  }
  const auth = await gh(["auth", "status"]);
  if (auth.code !== 0) {
    throw refreshGhAuth(auth.output);
  }
}

/**
 * The ONE secret-writing call (the script's third and last runtime gh
 * invocation): fixed argv + the payload on stdin ONLY — the base64
 * document exists only in the OS pipe; it never enters argv, output, or
 * a file. A nonzero exit throws the FR-4 failed-set fault carrying gh's
 * own payload-free merged output.
 */
export async function setSecret(
  gh: GhRunner,
  argv: readonly string[],
  secretValue: string,
): Promise<void> {
  const result = await gh([...argv], secretValue);
  if (result.code !== 0) {
    throw refreshSetFailed(result.output);
  }
}

/**
 * The FR-5 verification block: PRINTED, never spawned — the script's gh
 * call count ends at three (--version, auth status, secret set). The
 * dispatch uses the "$(git branch --show-current)" subshell form, which
 * pastes correctly into bash AND PowerShell; the run-id resolution
 * sleeps and filters by status because the probe-glints concurrency
 * group QUEUES (cancel-in-progress: false) — a naive gh run list -L1 can
 * resolve the previous run. The pinned greps distinguish "refresh
 * failed" from "board supply was low" on a red watch. Success output
 * names the secret NAME only — no session value ever prints (FR-5).
 */
export function printVerificationBlock(secretName: string, repo: string | undefined): void {
  // The SAME --repo target rides ALL FIVE commands — verification can never
  // inspect a different repository than the one the write targeted.
  const repoArg = repo === undefined ? "" : ` --repo ${repo}`;
  console.log("refresh-glints-session: verify (printed, never spawned):");
  console.log(
    `  1. gh secret list${repoArg}   # the Updated column shows a fresh ${secretName} timestamp`,
  );
  console.log(
    `  2. gh workflow run probe-glints.yml --ref "$(git branch --show-current)"${repoArg}`,
  );
  console.log(
    `  3. sleep 10 && gh run list --workflow=probe-glints.yml --limit 5 --json databaseId,status,createdAt${repoArg}   # take the newest queued/in_progress run created after the dispatch`,
  );
  console.log(`  4. gh run watch <run-id> --exit-status${repoArg}`);
  console.log(
    `  5. gh run view <run-id> --log${repoArg} | grep -F 'probe: glints session resolved'\n     gh run view <run-id> --log${repoArg} | grep -F 'probe: all checks passed'`,
  );
}
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Scoped lint passes: `npx biome check scripts/refresh-glints-session.ts`

#### Manual Verification:
- [x] The three runtime gh calls are exactly --version, auth status, secret set; the printed block spawns nothing (code inspection; automated pins land with the Phase 5 suite)

## Phase 4: Exit surface + wiring

### Overview

`main(deps): Promise<number>` ordering the five faults (each arm: console.error remedy line → return 1) and the entry guard `process.exit(await main())`; the npm script line lands beside `probe-glints`. Depends on Phase 3; strictly sequential.

### Changes Required:

#### 4. scripts/refresh-glints-session.ts

**File**: scripts/refresh-glints-session.ts
**Changes**: MODIFY — main() + entry guard (the ENV_NAMES import lands here — main() is its first consumer).

```typescript
// --- Phase 4: EXIT SURFACE + WIRING — incremental change set on top of Phase 3 ---
// (a) Import-block addition (sorted: ../src/config.js precedes the glints modules;
//     fence-consumed: main() is ENV_NAMES.glintsSession's first consumer):

import { ENV_NAMES } from "../src/config.js";

// (b) main() + the real entry guard REPLACE the Phase 1 marker line and the
//     placeholder guard at the file's bottom:

/**
 * The refresh entry: one operator pass in the decided order — TTY
 * preflight (FR-4 fault 1, the injectable isTTY probe), gh preflights
 * (faults 3-4, BEFORE the browser), the headed harvest (fault 2 at the
 * poll deadline), the secret set AFTER the browser closes (fault 5),
 * the printed block. Every tagged fault maps to one stderr remedy line
 * + return 1 (FR-4); unexpected faults take the FAILED floor line +
 * return 1 (the probe-glints FAILED idiom). Returns the exit code —
 * the entry guard below calls process.exit (the probe-judge surface,
 * pinnable offline without observing process.exit). The process.argv
 * read sits at the entry layer by the guard-ambient precedent
 * (keepOpenForArgv(process.argv), scripts/login-linkedin.ts); the pure
 * repoForArgv is pinned directly by the suite.
 */
export async function main(deps: RefreshDeps = {}): Promise<number> {
  const isTTY = deps.isTTY ?? (() => process.stdin.isTTY === true);
  const gh = deps.gh ?? realGh;
  const openSession = deps.openSession ?? openDefaultSessionContext;
  const pollMs = deps.pollMs ?? POLL_INTERVAL_MS;
  const timeoutMs = deps.timeoutMs ?? LOGIN_TIMEOUT_MS;
  const sleepFn =
    deps.sleepFn ??
    ((ms: number): Promise<void> =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const now = deps.now ?? Date.now;
  try {
    if (!isTTY()) {
      throw refreshNoTty();
    }
    await preflightGh(gh);
    const repo = repoForArgv(process.argv);
    const session = await openSession();
    console.log(
      "refresh-glints-session: browser open — log in to Glints by hand (2FA included); waiting for the session...",
    );
    let harvested: HarvestResult;
    try {
      harvested = await harvestSession({ session, pollMs, timeoutMs, sleepFn, now });
    } finally {
      await session.close();
    }
    console.log(
      `refresh-glints-session: logged-in gate passed — page ${PROBE_PAGE} returned ${harvested.probeCandidates} candidate(s)`,
    );
    console.log("refresh-glints-session: session captured in memory (no file written)");
    await setSecret(gh, buildSetArgv(ENV_NAMES.glintsSession, repo), harvested.secretValue);
    console.log(`refresh-glints-session: secret ${ENV_NAMES.glintsSession} set`);
    printVerificationBlock(ENV_NAMES.glintsSession, repo);
    return 0;
  } catch (error) {
    if (isRefreshNoTty(error)) {
      console.error(error.message);
      return 1;
    }
    if (
      isRefreshLoginTimeout(error) ||
      isRefreshGhMissing(error) ||
      isRefreshGhAuth(error) ||
      isRefreshSetFailed(error)
    ) {
      console.error(error.message);
      return 1;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`refresh-glints-session: FAILED — ${message}`);
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main());
}
```

#### 4. package.json

**File**: package.json
**Changes**: MODIFY — add `"refresh-glints-session": "tsx scripts/refresh-glints-session.ts"` beside `probe-glints` (lint/format are directory-wide; no other registration).

```json
    "probe-glints": "tsx scripts/probe-glints.ts",
    "refresh-glints-session": "tsx scripts/refresh-glints-session.ts",
    "login-linkedin": "tsx scripts/login-linkedin.ts",
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Scoped lint passes: `npx biome check scripts/refresh-glints-session.ts package.json`

#### Manual Verification:
- [x] main()'s order is isTTY → gh preflights → browser open (with the browser-open line) → harvest → finally-close → set → printed block; each of the five tagged arms prints one remedy line and returns 1 (code inspection; the exit-map pins land with the Phase 5 suite)

## Phase 5: Offline suite

### Overview

`tests/refresh-glints-session.test.ts` — the full offline contract pin. Depends on Phases 1-4; strictly sequential (drives the finished exports).

### Changes Required:

#### 5. tests/refresh-glints-session.test.ts

**File**: tests/refresh-glints-session.test.ts
**Changes**: NEW — entry-guard pin, the five tagged-fault identities, the five FR-4 fault arms via main() return codes, the structural no-write oracle, the base64 roundtrip, the probe-body transcript pin, the argv transcripts, the N073 secrecy sweeps (argv + output; stdin pinned by the roundtrip), the printed-block pins.

```typescript
/**
 * Offline suite for the Glints session refresh (FR-6): the entry-guard
 * pin, the five tagged faults, the five FR-4 fault arms over the
 * injected isTTY/gh/session seams, the base64 roundtrip, the probe-body
 * pin, the argv transcripts, the N073 secrecy sweeps, and the exit-code
 * mapping via main() return codes. Zero network, zero browser, zero file
 * writes — the harvested document exists only inside the fake seams, the
 * gh stdin transcript (the payload's BY-CONTRACT channel, pinned by the
 * roundtrip), and the test process memory; the structural no-write
 * oracle proves the script imports no fs module at all.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { LOGIN_TIMEOUT_MS, POLL_INTERVAL_MS } from "../scripts/login-linkedin.js";
import {
  buildSetArgv,
  type GhRunner,
  harvestSession,
  isRefreshGhAuth,
  isRefreshGhMissing,
  isRefreshLoginTimeout,
  isRefreshNoTty,
  isRefreshSetFailed,
  main,
  PROBE_PAGE,
  PROBE_SURFACE,
  printVerificationBlock,
  type RefreshSessionContext,
  refreshGhAuth,
  refreshGhMissing,
  refreshLoginTimeout,
  refreshNoTty,
  refreshSetFailed,
  repoForArgv,
} from "../scripts/refresh-glints-session.js";
import { ENV_NAMES } from "../src/config.js";
import { AUTHENTICATED_SEARCH_PAGE_SIZE } from "../src/glints-parser.js";
import { buildSearchRequestBody } from "../src/glints-walk.js";
import { isValidStorageState } from "../src/threads-session.js";

/** Pinned clock: 2026-12-14T00:00:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 14, 0, 0, 0);

/**
 * The producer-side canary storageState — the VALUE every secrecy sweep
 * must never see in argv or any captured console line. The cookie name
 * is invented (no Glints cookie names exist in the repo — the first real
 * login records them; research blocker). The stdin channel of the set
 * call carries CANARY_B64 BY CONTRACT (the payload's only legal channel)
 * and is pinned by the roundtrip assertion, never swept.
 */
const CANARY_DOC = {
  cookies: [
    {
      name: "GLINTSID",
      value: "CANARY-SECRET-VALUE",
      domain: ".glints.com",
      path: "/",
      expires: 1893456000,
      httpOnly: true,
      secure: true,
    },
  ],
  origins: [],
};
const CANARY_B64 = Buffer.from(JSON.stringify(CANARY_DOC), "utf8").toString("base64");
const CANARY_NEEDLES: readonly string[] = [
  CANARY_B64,
  "CANARY-SECRET-VALUE",
  JSON.stringify(CANARY_DOC),
];

/** Assert none of the canary needles appears in any captured entry. */
function assertCanaryFree(entries: readonly string[]): void {
  for (const needle of CANARY_NEEDLES) {
    assert.ok(
      entries.every((entry) => !entry.includes(needle)),
      "a canary needle leaked into the captured surface",
    );
  }
}

/** Capture log + error through call-through spies (the N073 idiom, never a silencing stub). */
function captureConsole(t: TestContext): { lines: () => string[] } {
  const log = t.mock.method(console, "log", console.log.bind(console));
  const error = t.mock.method(console, "error", console.error.bind(console));
  return {
    lines: () => [
      ...log.mock.calls.map((call) => call.arguments.map(String).join(" ")),
      ...error.mock.calls.map((call) => call.arguments.map(String).join(" ")),
    ],
  };
}

const jobId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jobRow = (n: number): Record<string, unknown> => ({
  id: jobId(n),
  title: `Job ${n}`,
  company: { name: "PT Example" },
  city: { name: "Jakarta" },
  salaries: [],
  createdAt: "2026-12-14T00:00:00.000Z",
});
const probeBody = (rows: readonly unknown[], hasMore: boolean): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: rows, expInfo: null, hasMore } } });
/** The schema-break shape (jobsInPage missing entirely) — a probe fault, never a pass. */
const shapeFaultBody = JSON.stringify({ data: { searchJobsV3: { hasMore: false } } });

/** One scripted evaluate outcome: a pair, a throw, or nothing. */
type EvaluateStep = { status: number; body: string } | { error: Error } | null;

function fakeSession(
  steps: readonly EvaluateStep[],
  state: unknown = CANARY_DOC,
): { session: RefreshSessionContext; scripts: string[]; closed: () => boolean } {
  let index = 0;
  const scripts: string[] = [];
  let closed = false;
  const session: RefreshSessionContext = {
    evaluate: async (script) => {
      scripts.push(script);
      const step = index < steps.length ? steps[index] : steps[steps.length - 1];
      index += 1;
      if (step === null || step === undefined) return null;
      if ("error" in step) throw step.error;
      return { status: step.status, body: step.body };
    },
    storageState: async () => state,
    close: async () => {
      closed = true;
    },
  };
  return { session, scripts, closed: () => closed };
}

interface GhCall {
  args: readonly string[];
  stdin: string | undefined;
}

type GhScript = Partial<Record<"version" | "auth" | "secret", { code: number; output: string }>>;

/**
 * The scriptGh shape (tests/fetch-linkedin.test.ts:95) extended with the
 * stdin transcript. The --version default output is NON-EMPTY on purpose:
 * preflightGh treats an empty version output as missing-gh (the ENOENT
 * coercion), so the scriptGit {code:0, output:""} default would fault
 * every composed arm before the browser opens.
 */
function fakeGh(script: GhScript = {}): GhRunner & { calls: GhCall[] } {
  const calls: GhCall[] = [];
  const run: GhRunner = async (args, stdin) => {
    calls.push({ args: [...args], stdin });
    const key = args[0] === "secret" ? "secret" : args[0] === "auth" ? "auth" : "version";
    if (key === "version" && script.version === undefined) {
      return { code: 0, output: "gh version 2.63.0" };
    }
    return script[key] ?? { code: 0, output: "" };
  };
  return Object.assign(run, { calls });
}

describe("constants", () => {
  it("pins the poll pair and the probe pair (the runLoginHelper copies)", () => {
    assert.equal(POLL_INTERVAL_MS, 2_000);
    assert.equal(LOGIN_TIMEOUT_MS, 300_000);
    assert.equal(PROBE_PAGE, 2);
    assert.deepEqual(PROBE_SURFACE, { type: "glints", value: "all" });
    assert.equal(ENV_NAMES.glintsSession, "GLINTS_SESSION_STATE");
  });
});

describe("repoForArgv", () => {
  it("returns undefined when --repo is absent, valueless, or blank", () => {
    assert.equal(repoForArgv(["node", "scripts/refresh-glints-session.ts"]), undefined);

    assert.equal(repoForArgv(["node", "script", "--repo"]), undefined);
    assert.equal(repoForArgv(["node", "script", "--repo", "   "]), undefined);
  });

  it("returns the trimmed OWNER/REPO when --repo carries a value", () => {
    assert.equal(repoForArgv(["node", "script", "--repo", " OWN/REPO "]), "OWN/REPO");
  });
});

describe("buildSetArgv", () => {
  it("builds the fixed set argv: secret set NAME, no repo flag by default", () => {
    assert.deepEqual(buildSetArgv(ENV_NAMES.glintsSession, undefined), [
      "secret",
      "set",
      "GLINTS_SESSION_STATE",
    ]);
  });

  it("appends --repo OWNER/REPO when the operator pins the target", () => {
    assert.deepEqual(buildSetArgv(ENV_NAMES.glintsSession, "OWN/REPO"), [
      "secret",
      "set",
      "GLINTS_SESSION_STATE",
      "--repo",
      "OWN/REPO",
    ]);
  });

  it("can never construct a body/env flag — the stdin-only delivery contract", () => {
    for (const repo of [undefined, "OWN/REPO"]) {
      const argv = buildSetArgv(ENV_NAMES.glintsSession, repo);
      assert.ok(
        argv.every((flag) => !["-b", "--body", "--body-file", "-e", "--env"].includes(flag)),
      );
    }
  });
});

describe("the five tagged faults (the probe-glints factory/guard idiom)", () => {
  it("each factory carries its tag; each guard rejects a plain Error", () => {
    const pairs: Array<[Error, (error: unknown) => boolean]> = [
      [refreshNoTty(), isRefreshNoTty],
      [refreshLoginTimeout(300_000), isRefreshLoginTimeout],
      [refreshGhMissing(), isRefreshGhMissing],
      [refreshGhAuth("detail"), isRefreshGhAuth],
      [refreshSetFailed("detail"), isRefreshSetFailed],
    ];
    for (const [error, guard] of pairs) {
      assert.ok(guard(error));
      assert.ok(!guard(new Error("plain")));
    }
  });

  it("remedy text names the fix and never a secret value", () => {
    assert.match(refreshNoTty().message, /re-run from a real terminal/);
    assert.match(
      refreshLoginTimeout(300_000).message,
      /complete the login .2FA included. in the opened window, then re-run/,
    );
    assert.match(refreshGhMissing().message, /install the GitHub CLI/);
    assert.match(refreshGhAuth("gh: denied").message, /run gh auth login/);
    assert.match(refreshGhAuth("gh: denied").message, /gh said: gh: denied/);
    assert.match(refreshSetFailed("gh: boom").message, /gh secret set failed/);
    assert.doesNotMatch(refreshSetFailed("gh: boom").message, /CANARY/);
  });
});

describe("entry guard", () => {
  it("importing the module stays side-effect free (no browser opens, no gh runs)", async () => {
    // The import above already ran the module top level: reaching this
    // test without a headed Chromium launch or a gh spawn IS the pin
    // (the guard kept main off; the login-linkedin.test.ts:228 shape).
    assert.equal(typeof main, "function");
    assert.equal(typeof harvestSession, "function");
  });
});

describe("the structural no-write oracle (FR-2)", () => {
  it("no fs import and no write primitive — the structural no-write oracle", async () => {
    const source = await readFile(
      fileURLToPath(new URL("../scripts/refresh-glints-session.ts", import.meta.url)),
      "utf8",
    );
    assert.ok(!source.includes('from "node:fs"'));
    assert.ok(!source.includes('from "node:fs/promises"'));
    assert.ok(!source.includes("writeFile"));
    assert.ok(!source.includes("mkdtemp"));
    assert.ok(!source.includes("writeAtomicText"));
  });
});

describe("main — the five FR-4 fault arms", () => {
  it("fault 1 — no TTY: returns 1 before any gh call or browser open", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    let opened = 0;
    const code = await main({
      isTTY: () => false,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 0);
    assert.equal(opened, 0);
    assert.ok(capture.lines().some((line) => line.includes("no TTY on stdin")));
    assertCanaryFree(capture.lines());
  });

  it("fault 3 — missing gh: version probe fails, before auth and browser", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh({ version: { code: 1, output: "" } });
    let opened = 0;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 1);
    assert.equal(gh.calls[0]?.args[0], "--version");
    assert.equal(opened, 0);
    assert.ok(capture.lines().some((line) => line.includes("GitHub CLI is not installed")));
    assertCanaryFree(capture.lines());
  });

  it("fault 4 — missing auth: remedy + gh output, before the browser", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh({ auth: { code: 1, output: "gh: not logged into any host" } });
    let opened = 0;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 2);
    assert.equal(opened, 0);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("run gh auth login")));
    assert.ok(lines.some((line) => line.includes("gh said: gh: not logged into any host")));
    assertCanaryFree(lines);
  });

  it("fault 2 — login timeout: deadline hit, browser still closed", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    const { session, closed } = fakeSession([{ status: 200, body: probeBody([], false) }]);
    let tick = NOW;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      pollMs: 1_000,
      timeoutMs: 5_000,
      sleepFn: async (ms) => {
        tick += ms;
      },
      now: () => tick,
    });
    assert.equal(code, 1);
    assert.equal(closed(), true);
    assert.ok(
      capture.lines().some((line) => line.includes("no logged-in Glints session appeared")),
    );
    assertCanaryFree(capture.lines());
  });

  it("fault 5 — failed set: gh output carried; argv + output canary-free", async (t) => {
    const gh = fakeGh({ secret: { code: 1, output: "gh: could not set the secret" } });
    const { session, scripts } = fakeSession([
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const capture = captureConsole(t);
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 3);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("gh secret set failed")));
    assert.ok(lines.some((line) => line.includes("gh said: gh: could not set the secret")));
    assertCanaryFree(gh.calls.map((call) => call.args.join(" ")));
    assertCanaryFree(lines);
    assert.ok(
      scripts[0]?.includes(
        JSON.stringify(
          buildSearchRequestBody(PROBE_SURFACE, PROBE_PAGE, AUTHENTICATED_SEARCH_PAGE_SIZE),
        ),
      ),
    );
  });
});

describe("main — the success path", () => {
  it("three gh calls; stdin-only payload; exit 0; printed block; canary-free", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    const { session, closed } = fakeSession([
      { status: 200, body: probeBody([jobRow(1), jobRow(2)], false) },
    ]);
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(code, 0);
    assert.equal(closed(), true);
    assert.deepEqual(
      gh.calls.map((call) => call.args),
      [["--version"], ["auth", "status"], ["secret", "set", "GLINTS_SESSION_STATE"]],
    );
    // The preflight legs never carry a payload — stdin belongs to the set call alone.
    assert.equal(gh.calls[0]?.stdin, undefined);
    assert.equal(gh.calls[1]?.stdin, undefined);
    // Base64 roundtrip — the producer-side inversion of tests/session.test.ts:45-54.
    const stdin = gh.calls[2]?.stdin;
    assert.ok(stdin !== undefined);
    const decoded: unknown = JSON.parse(Buffer.from(stdin, "base64").toString("utf8"));
    assert.deepEqual(decoded, CANARY_DOC);
    assert.equal(isValidStorageState(decoded), true);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("browser open — log in to Glints by hand")));
    assert.ok(
      lines.some((line) => line.includes("logged-in gate passed — page 2 returned 2 candidate(s)")),
    );
    assert.ok(lines.some((line) => line.includes("session captured in memory (no file written)")));
    assert.ok(lines.some((line) => line.includes("secret GLINTS_SESSION_STATE set")));
    assert.ok(lines.some((line) => line.includes("verify (printed, never spawned)")));
    assert.ok(lines.some((line) => line.includes("gh workflow run probe-glints.yml")));
    assert.ok(lines.some((line) => line.includes("gh run watch <run-id> --exit-status")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: glints session resolved'")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: all checks passed'")));
    assertCanaryFree(gh.calls.map((call) => call.args.join(" ")));
    assertCanaryFree(lines);
  });
});

describe("harvestSession", () => {
  it("passes on non-empty page 2 — encode is the resolveSession inverse", async () => {
    const { session, scripts } = fakeSession([
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 1);
    assert.equal(result.secretValue, CANARY_B64);
    assert.deepEqual(
      JSON.parse(Buffer.from(result.secretValue, "base64").toString("utf8")),
      CANARY_DOC,
    );
    assert.ok(
      scripts[0]?.includes(
        JSON.stringify(
          buildSearchRequestBody(PROBE_SURFACE, PROBE_PAGE, AUTHENTICATED_SEARCH_PAGE_SIZE),
        ),
      ),
    );
  });

  it("passes on hasMore alone — sparse page 2 reads logged-in", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([], true) }]);
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 0);
  });

  it("keeps polling through throw, challenge, and shape fault — then passes", async () => {
    const { session } = fakeSession([
      null,
      { status: 403, body: "<html>challenge</html>" },
      { status: 200, body: shapeFaultBody },
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const sleeps: number[] = [];
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 1);
    assert.deepEqual(sleeps, [POLL_INTERVAL_MS, POLL_INTERVAL_MS, POLL_INTERVAL_MS]);
  });

  it("throws the tagged login-timeout at the deadline", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([], false) }]);
    let tick = NOW;
    const sleeps: number[] = [];
    await assert.rejects(
      () =>
        harvestSession({
          session,
          pollMs: 1_000,
          timeoutMs: 5_000,
          sleepFn: async (ms) => {
            sleeps.push(ms);
            tick += ms;
          },
          now: () => tick,
        }),
      (error: unknown) => {
        assert.ok(isRefreshLoginTimeout(error));
        assert.match((error as Error).message, /no logged-in Glints session appeared/);
        return true;
      },
    );
    assert.deepEqual(sleeps, [1_000, 1_000, 1_000, 1_000, 1_000]);
  });

  it("rejects a cookie-less storageState BEFORE the base64 — the emit-time floor", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([jobRow(1)], false) }], {
      cookies: [],
      origins: [],
    });
    await assert.rejects(
      () =>
        harvestSession({
          session,
          pollMs: POLL_INTERVAL_MS,
          timeoutMs: LOGIN_TIMEOUT_MS,
          sleepFn: async () => {},
          now: () => NOW,
        }),
      /the harvested storageState carries no cookies/,
    );
  });
});

describe("printVerificationBlock", () => {
  it("prints the five commands + both pinned greps; repo flag only when given", (t) => {
    const capture = captureConsole(t);
    printVerificationBlock(ENV_NAMES.glintsSession, "OWN/REPO");
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("verify (printed, never spawned)")));
    assert.ok(lines.some((line) => line.includes("gh secret list --repo OWN/REPO")));
    assert.ok(lines.some((line) => line.includes("gh workflow run probe-glints.yml")));
    assert.ok(lines.some((line) => line.includes("gh run watch <run-id> --exit-status")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: glints session resolved'")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: all checks passed'")));
    // The SAME --repo target rides ALL FIVE commands — verification can never
    // out-target the write (the write-target bug pin). Step 5 carries TWO
    // gh run view commands in ONE console entry — BOTH must carry the flag,
    // so the entry-level includes() pin alone would be under-powered.
    const commandLines = capture.lines().filter((line) => /^\s+\d\./.test(line));
    assert.equal(commandLines.length, 5);
    assert.ok(commandLines.every((line) => line.includes("--repo OWN/REPO")));
    const step5 = commandLines.find((line) => line.trimStart().startsWith("5."));
    assert.ok(step5 !== undefined);
    const step5Views = (step5 ?? "").split("\n").filter((part) => part.includes("gh run view"));
    assert.equal(step5Views.length, 2);
    assert.ok(step5Views.every((part) => part.includes("--repo OWN/REPO")));
    assertCanaryFree(lines);
  });

  it("omits the repo flag when unset — gh resolves OWNER/REPO from the cwd remote", (t) => {
    const capture = captureConsole(t);
    printVerificationBlock(ENV_NAMES.glintsSession, undefined);
    const commandLines = capture.lines().filter((line) => /^\s+\d\./.test(line));
    assert.equal(commandLines.length, 5);
    assert.ok(commandLines.every((line) => !line.includes("--repo")));
    assert.ok(
      capture
        .lines()
        .some((line) => line.includes("gh secret list   # the Updated column shows a fresh")),
    );
  });
});
```


### Success Criteria:

#### Automated Verification:
- [x] The scoped offline suite passes: `npx tsx --test tests/refresh-glints-session.test.ts`
- [x] Type checking passes: `npm run typecheck`
- [x] Scoped lint passes: `npx biome check tests/refresh-glints-session.test.ts`

#### Manual Verification:
- [x] The whole-plan gates stay green with the new file (validate owns the run: typecheck, lint, test, knip, check-circular, check-deps)
- [ ] First real-TTY run validates page-2-non-empty ⇔ authenticated and records the Glints session cookie names
- [x] Refresh cadence confirmed manual-only — no automated trigger added
- [ ] SHORTFALL decay-vs-variance split confirmed to read the probe's printed `(pages, stop)` evidence

## Ordering Constraints

- Phases 1→2→3→4→5 strictly sequential: the same script file evolves across Phases 1-4 (each phase's fence is the change set applied on top of the previous phase's state), package.json lands with Phase 4, the suite drives the finished exports in Phase 5.
- Phase 4's npm script line is what registers the knip entry — Phase 5's exports stay consumed by the suite regardless.
- Whole-plan gates (`npm run typecheck && npm run lint && npm test && npm run knip && npm run check-circular && npm run check-deps`) belong to validate, not to any phase.

## Verification Notes

- All six repo gates green: `npm run typecheck`, `npm run lint`, `npm test`, `npm run knip`, `npm run check-circular`, `npm run check-deps`.
- Entry-guard pin: importing the test file opens no browser and spawns no gh (the `tests/login-linkedin.test.ts:228-235` shape).
- Probe-body pin: the fake page's evaluate transcript includes `JSON.stringify(buildSearchRequestBody({ type: "glints", value: "all" }, 2, 50))` — the copy of the `tests/glints-walk.test.ts:605-615` pin.
- Base64 roundtrip (producer-side inversion of `tests/session.test.ts:45-54`): `JSON.parse(Buffer.from(stdin, "base64"))` deep-equals the canary and passes `isValidStorageState`.
- Secrecy sweeps (N073, `tests/login-linkedin.test.ts:170-194`): recorded argv entries canary-free; captured console lines canary-free with positive pins for `GLINTS_SESSION_STATE` and the verification commands.
- Fault pins: the four entry-layer arms pin via `main()` return codes + captured remedy lines (the probe-judge idiom — no `process.exit` observation); the harvest deadline pins via `assert.rejects` with tag identity + remedy regex; tag identity + guard discrimination pinned directly on the five factories; the no-TTY arm pins via `isTTY: () => false`.
- No-write oracle: a structural source scan asserts the script imports no `node:fs` / `node:fs/promises` module and names no `writeFile` / `mkdtemp` / `writeAtomicText` primitive — the suite itself writes nothing (no temp dir needed).
- Manual gates (blockers, unchanged by this plan): the FIRST real login validates page-2-non-empty ⇔ authenticated and records the Glints session cookie names; session lifetime stays a manual routine; SHORTFALL decay-vs-variance split reads the probe's printed `(pages, stop)` evidence.

## Performance Considerations

One operator run; the manual login is the long pole (minutes). Poll 2s / deadline 300s are copied constants. No hot path, no concurrency, no caching. The browser/context close on every path — a crashed poll never leaks Chromium.

## Migration Notes

None — no persisted schema, no state files touched, the secret format and the consumer chain are unchanged.

## Pattern References

- `scripts/login-linkedin.ts:129-147,173-260,263-268` — headed opener + poll/deadline loop + entry guard (the harvest template).
- `scripts/probe-glints.ts:18-110,117-170,274-296` — tagged-error idiom, ProbeDeps JSDoc convention, requireSession gate.
- `scripts/probe-judge.ts:199,272-273` + `tests/probe-judge.test.ts:2-5` — the main() return-code exit surface.
- `scripts/fetch-linkedin.ts:55-76` — the never-rejects runner contract realGh generalizes.
- `src/fetch-threads.ts:157-201` — non-persistent launch + F022 setup guard.
- `src/glints-walk.ts:240,260,537` + `src/glints-parser.ts:132,212` — the probe evaluate mechanics the script imports.
- `tests/glints-walk.test.ts:605-615` — the probe-body pin; `tests/probe-glints.test.ts:70-81,157-164,242-289` — fixture, FakePage transcript, console sweeps; `tests/fetch-linkedin.test.ts:95` — scriptGit (the scriptGh template); `tests/login-linkedin.test.ts:170-194,228-235` — N073 sweeps + entry-guard pin.

## Developer Context

- Directional confirm 1 (file shape): "Follow monolith" — FR-1 mandates an entry-guarded module, not a single file; recorded as directional, not FRD-mandated (10/10 precedent, retroactive extraction is the growth valve).
- Directional confirm 2 (line sink): "Follow console-direct" — derived recommendation (nearest sibling probe-glints.ts; dominant suite idiom); the upstream artifact is silent on this axis.
- Corrections recorded from review: (a) the isTTY gate is FR-4-driven, not a repository-wide divergence (`linkedin-chain.ts:25-27` is chain-local); (b) THREE runtime gh calls — `--version`, `auth status`, `secret set`; only verification is print-only (the solutions artifact's "only runtime gh call" line is corrected); (c) pattern-finder anchors re-verified by grep — `src/config.ts:23` (not :17), `src/glints-walk.ts:240`/`:260` (not 289-303/309-330), `src/glints-parser.ts:212`/`:257`/`:132`, `scripts/linkedin-chain.ts:25-27`, the login TTY rethrow text at `scripts/login-linkedin.ts:253`; `isTTY` precedent in scripts/: zero matches.
- Typed consent received 2026-12-14: "approve phases 1–5" — all five phases authorized after gate-verified byte-equality; Plan History flipped to approved; status → ready.
- Checkpoint protocol note: the interactive ask_user_question payload returned NO VISIBLE SELECTIONS across four calls (two timeouts/completions with empty payloads). The "checkpoint answered"/"selections received" strings were the program's own return echoes, never the developer's choices; the "choose recommended for all" delegation applied RECOMMENDED options provisionally. The five slice approvals stayed PROVISIONAL until the typed consent below resolved them; monolith + console-direct stand as ratified decisions.

## Plan Review (Step 8)

_Independent post-finalization review by artifact-code-reviewer and artifact-coverage-reviewer subagents. Findings triaged at Step 9: the blocker/concern rows applied per typed directives; the four suggestion rows ratified applied per typed decisions (2026-12-14). Gate evidence below._

| source | plan-loc | codebase-loc | severity | dimension | finding | recommendation | resolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| code | Phase 2 §2 | playwright types | blocker | code-quality | `viewport` is not a `LaunchOptions` member — typecheck fails as fenced | move it to `browser.newContext({ viewport: null })` | applied: fence + Decision prose corrected; file-wide grep shows 0 old-form occurrences |
| code | Phase 5 §5 | biome.json:18 | blocker | actionability | `node:` import order violates organizeImports | reorder to assert/strict → fs/promises → test → url | applied: canonical order verified by the stitched read-back |
| coverage | ## Verification Notes §8 | <n/a> | blocker | verification-coverage | the three manual gates have no criteria bullet | add three Phase 5 Manual bullets | applied: three bullets present in the Phase 5 Success Criteria |
| code | Phase 5 §5 | biome.json:26 | concern | code-quality | fence lines exceed lineWidth 100; formatter reflow differs | formatter-canonical fence | applied: stitched audit shows 0 lines >100; the step-5 pin strengthened to assert BOTH gh run view commands carry --repo |
| code | Phase 1 §1 | <n/a> | suggestion | actionability | realGh JSDoc claims suite spawn pins that do not exist | drop the claim or add the pins | applied (typed, 2026-12-14): JSDoc corrected to "main()'s default runner; the suite injects fakes instead of pinning it" |
| code | Phase 1 §1 | scripts/login-linkedin.ts:46-49 | suggestion | codebase-fit | POLL/LOGIN constants re-declared instead of imported | import them from login-linkedin.ts | applied (typed, 2026-12-14): Phase 1 imports the constants from ../scripts/login-linkedin.js; the Phase 5 test imports them from login-linkedin.js |
| code | Decisions prose | scripts/probe-glints.ts:200 | suggestion | codebase-fit | stale anchors: console-direct cites :154, keepOpenForArgv cites :226-230 | correct to :200 / :158 | applied (typed, 2026-12-14): Decisions prose cites probe-glints.ts:200 and login-linkedin.ts:158 (grep-verified) |
| coverage | ## Pattern References §2 | <n/a> | suggestion | verification-coverage | the requireSession anchor has no criteria bullet or code mirror | close the anchor with a Phase 2 Manual bullet | applied (typed, 2026-12-14): Phase 2 Manual bullet closes the anchor — no requireSession analog required |

## Scratch-Worktree Gate Evidence (2026-12-14)

Assembled from the corrected Phase 1-5 fences in a detached scratch worktree at HEAD 4d6ce6d2 (node_modules rides a junction to the main checkout). Full logs under `.rpiv/artifacts/verification/`:

| gate | exit | log |
| --- | --- | --- |
| typecheck | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_typecheck.log` |
| lint | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_lint.log` |
| test | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_test.log` |
| knip | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_knip.log` |
| check-circular | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_check-circular.log` |
| check-deps | 0 | `.rpiv/artifacts/verification/2026-12-14_glints-session-refresh_check-deps.log` |

Runs: (1) corrupted-stitch assembly — typecheck 2, lint 1, test 1, knip 1 (`pi.read` continuation notices landed mid-fence); (2) notice-stripped rebuild in a worktree nested under `.rpiv/tmp/` — typecheck 0, test 1096 pass/1 skipped, lint 1 (two formatter diffs — fixed in place by Biome), knip 1 (entry-file exports flagged; root-cause HYPOTHESIS: the nested location sits inside the parent repo's gitignored `.rpiv/tmp/` — the same files ran green outside `.rpiv`, red inside; consistent, not independently proven); (3) pre-resolution run in the external worktree — typecheck 0, test 0, knip 0, circular 0, deps 0, lint 1 (the R6 blank-run residue); (4) an assembler regression dropped the consolidated import prelude — typecheck 2, lint 1, test 1 (fixed; the rows above are the corrected-prelude run).

## Plan History

- Phase 1: Seams + fault vocabulary — approved (typed, 2026-12-14)
- Phase 2: Harvest leg — approved (typed, 2026-12-14)
- Phase 3: gh leg + printed verification — approved (typed, 2026-12-14)
- Phase 4: Exit surface + wiring — approved (typed, 2026-12-14)
- Phase 5: Offline suite — approved (typed, 2026-12-14)

## References

- `.rpiv/artifacts/solutions/2026-12-14_08-09-42_glints-session-refresh.md` — the selected code-shape analysis (Option 1).
- `.rpiv/artifacts/research/2026-12-14_07-35-20_glints-session-refresh.md` — the pinned contract research.
- `.rpiv/artifacts/discover/2026-12-14_07-13-09_glints-session-refresh.md` — the governing FRD (FR-1..FR-6).
- `.github/workflows/probe-glints.yml` — the verification dispatch target (dispatch-only, queued concurrency, step-scoped preflight).
