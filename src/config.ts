/**
 * Static, non-secret configuration. Every credential is read from the
 * environment at run time (FRD security requirement) and lives in
 * GitHub Actions secrets.
 *
 * What the watcher samples and how it filters is NOT here: the surface list,
 * the keyword list, the heartbeat candidate net and the recency window all
 * live in watcher.config.json (Phase 10), loaded and validated by
 * src/config-file.ts. This module keeps only the environment variable names,
 * the heartbeat kill switch, the Actions run-URL helper and the file paths.
 */

/** Environment variable names; values never appear in the repo. */
export const ENV_NAMES = {
  threadsSession: "THREADS_SESSION_STATE",
  /**
   * Glints authenticated session (base64 storageState document). The
   * probe gate maps it first (probe-glints.yml, Slice 3); the watch.yml
   * mapping lands with production enable (Slice 5). Absent or unusable
   * degrades to the anonymous walk (D8) — except the Actions probe,
   * whose preflight fails before the walk starts when it is unset.
   */
  glintsSession: "GLINTS_SESSION_STATE",
  linkedinCookiesFile: "LINKEDIN_COOKIES_FILE",
  /**
   * PC-only profile override (N053). Never mapped in watch.yml — the hosted
   * run imports only a type from the walk module, so the name is inert
   * there. Every PC consumer resolves through resolveLinkedInProfileDir
   * (src/linkedin-fetch.ts), so an override can never split the profile
   * between the browser that logs in and the browser that walks.
   */
  linkedinProfileDir: "LINKEDIN_PROFILE_DIR",
  heartbeat: "HEARTBEAT_ENABLED",
  llmAccounts: "LLM_ACCOUNTS",
  gmailUser: "GMAIL_USER",
  gmailAppPassword: "GMAIL_APP_PASSWORD",
} as const;

/**
 * Resolve the heartbeat kill switch. Defaults to true; only an explicit
 * "false" (any casing, surrounding whitespace ignored) disables it. The
 * heartbeat fires on every zero-match run, which at the 10-minute cron
 * is 144 emails a day — this is the one-line valve when that is too many.
 */
export function isHeartbeatEnabled(env: Record<string, string | undefined>): boolean {
  const raw: string | undefined = env[ENV_NAMES.heartbeat];
  if (raw === undefined) return true;
  return raw.trim().toLowerCase() !== "false";
}

/**
 * Build the Actions run URL from the ambient GITHUB_* variables, or
 * undefined when they are absent (a local run).
 */
export function runUrlFromEnv(env: Record<string, string | undefined>): string | undefined {
  const server: string | undefined = env.GITHUB_SERVER_URL;
  const repo: string | undefined = env.GITHUB_REPOSITORY;
  const runId: string | undefined = env.GITHUB_RUN_ID;
  if (server === undefined || repo === undefined || runId === undefined) {
    return undefined;
  }
  return `${server}/${repo}/actions/runs/${runId}`;
}

/** Commit-back location of the seen-state file (FRD #6). */
export const STATE_PATH = "state/seen-posts.json";

/**
 * PC-leg payload (design D5): the PC-local browser walk writes fetched raw
 * posts here and pushes this single path to main; the hosted run reads it
 * (src/linkedin-payload.ts). Exactly one writer per file — the bot owns
 * seen-posts.json, the PC owns this one — so the two rebase+retry push
 * disciplines can never lose each other's commits.
 */
export const LINKEDIN_PAYLOAD_PATH = "state/linkedin-posts.json";

/**
 * Diagnostic capture root for the LinkedIn raw-body capture harness
 * (capture-first precondition, design 2026-11-13): every intercepted
 * flagship-web response body lands under captures/<UTC session stamp>/ as
 * one atomic JSON file, read back offline by scripts/replay-linkedin.ts.
 * Shared with the Glints leg's sink (src/glints-capture.ts, design
 * 2026-12-05): the root stays one-writing-leg-per-checkout by
 * construction — the PC walk writes from its dedicated clone of main,
 * the hosted glints walk writes on the Actions runner (a fresh tree
 * every tick; the probe-glints workflow uploads the session as an
 * artifact) or a local npm start, so the two sinks' session stamps
 * never share a directory.
 * Untracked scratch, NOT committed state: the one-writer-per-file doctrine
 * does not apply. Gitignored in the same change as the sink, because
 * guardCheckout throws on any untracked path before every tick
 * (scripts/fetch-linkedin.ts:254-261).
 */
export const LINKEDIN_CAPTURES_ROOT = "captures";

/**
 * Probe-measured per-account judge ceilings (single-writer doctrine, the
 * LINKEDIN_PAYLOAD_PATH shape): the probe job is the ONLY writer — it
 * commits live-only readings before its dead-account gate — and the watch
 * run is the only reader (src/judge-ceilings.ts). A flat {id: ceiling} map
 * keyed by each LLM_ACCOUNTS entry's required id, plus a `probedAt`
 * epoch-seconds stamp: the probe runs dispatch-only, so readings
 * legitimately age for days, and the 429 rotation remains the correctness
 * net (a stale optimistic ceiling costs throughput, never correctness).
 * The watch.yml Freshness gate (8h) reads `probedAt` with
 * `jq -r '.probedAt // 0'`; the resolver skips the key when matching
 * accounts (ids may never take that literal — the parser reserves it). A
 * missing entry floors that account at ceiling 1 with one warning; the
 * file never fails a run (src/judge-ceilings.ts).
 */
export const JUDGE_CEILINGS_PATH = "state/judge-ceilings.json";

/**
 * Per-account provider health marks (single-writer doctrine, the
 * JUDGE_CEILINGS_PATH shape): the watch run is the ONLY writer — it
 * flushes the tick's outcome ledger on the success path and, best-effort,
 * from main's entry-module catch (src/index.ts:393-406) — and the watch
 * workflow commits the file back (the failure-path Commit health step).
 * A flat {version, marks, outageOpen} envelope with no timestamp or
 * staleness bound: marks self-heal (a stale mark costs at most the
 * 1-request probe per tick until the first success clears it), so the
 * file stays byte-identical on no-op runs. A missing or malformed file
 * degrades to no marks (the healthy default) and never fails a run
 * (src/judge-health.ts).
 */
export const JUDGE_HEALTH_PATH = "state/judge-health.json";

/**
 * Glints leg episode state (single-writer doctrine, the JUDGE_HEALTH_PATH
 * shape): the watch run's fetch stage is the ONLY writer — it opens the
 * blocked-episode bit when the anonymous walk is challenged (D11's
 * blocked state) and clears it on the first ok walk — and the watch
 * workflow's Commit state step commits the file back. A
 * {version, blockedEpisodeOpen} envelope with no timestamp: the bit is
 * the only cross-run memory (the hosted runner is a fresh VM every 10
 * minutes — a repo-local flag cannot survive between ticks), and the
 * change-gated flush keeps the file byte-identical when nothing changed.
 * A missing or malformed file degrades to the healthy default (no
 * episode open) and never fails a run (src/glints-leg.ts).
 */
export const GLINTS_LEG_PATH = "state/glints-leg.json";

/**
 * Location of the JSON source of truth for surfaces, keywords, candidate
 * terms and the recency window. Committed and hand-edited; never written
 * by a run. A missing or malformed file fails the run (src/config-file.ts).
 */
export const CONFIG_PATH = "watcher.config.json";
