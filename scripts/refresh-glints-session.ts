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
 * and runs no gh — the whole flow runs only from main() under the guard.
 */

import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { LOGIN_TIMEOUT_MS, POLL_INTERVAL_MS } from "../scripts/login-linkedin.js";
import { ENV_NAMES } from "../src/config.js";
import { AUTHENTICATED_SEARCH_PAGE_SIZE, parseSearchJobs } from "../src/glints-parser.js";
import {
  buildSearchEvaluateScript,
  buildSearchRequestBody,
  GLINTS_ORIGIN_URL,
} from "../src/glints-walk.js";
import { isValidStorageState } from "../src/threads-session.js";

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
