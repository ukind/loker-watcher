import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Transporter } from "nodemailer";
import { isHeartbeatEnabled, runUrlFromEnv, STATE_PATH } from "./config.js";
import {
  type GlintsSurface,
  type LinkedinSurface,
  loadWatcherConfig,
  resolveSurfaces,
  type WatcherConfig,
} from "./config-file.js";
import {
  groupMatchesBySurface,
  resolveEmailConfig,
  sendExhaustionEmail,
  sendSurfaceDigest,
} from "./email.js";
/**
 * CLI entry point: the full pipeline (FRD #1-#9; fast-workflow-runtime
 * D7-D9; rotation exhaustion path).
 *
 * fetch → extract → dedupe vs state → judge → notify → state commit. Every
 * stage logs its counts and its duration; any thrown error exits non-zero
 * and leaves state untouched (persistence is ordered after the notification
 * send, so a failed run never marks posts seen).
 *
 * Persistence (D7/D8): EVERY judged post id is persisted — including
 * zero-match runs — so no judged post is fed to the LLM twice for a pair
 * it already ran. Skipped pairs stay pending and retry next run; a post
 * seen under one pair re-enters judging for a pair it has not run. A run
 * whose LLM_ACCOUNTS pool is exhausted throws the tagged
 * RotationExhausted error: the alarm email is best-effort and the run
 * exits 1 (state was never reached).
 *
 * What to watch and how to filter comes from watcher.config.json (Phase 10),
 * loaded once at startup. A missing or malformed file fails the run.
 */
import { type FetchGlintsDeps, fetchGlintsPosts, type GlintsFetchResult } from "./fetch-glints.js";
import type { ContextFactory } from "./fetch-threads.js";
import { type HeartbeatStats, selectCandidates, sendHeartbeat } from "./heartbeat.js";
import { type JudgedPost, judgePosts, resolveJudgeConfig } from "./judge.js";
import type { LlmAccount } from "./judge-account.js";
import { type AvailabilityResult, checkJudgeAvailability } from "./judge-availability.js";
import { loadWatcherAdmission, type WatcherAdmission } from "./judge-ceilings.js";
import {
  buildDegradedAccountsLine,
  episodeAlarmDue,
  flushExhaustionHealth,
  flushTickHealth,
  type HealthRead,
  loadAccountHealth,
  type TickOutcomes,
} from "./judge-health.js";
import { isRotationExhausted, rotationExhausted } from "./judge-rotation.js";
import { pairKey, pendingJudgeTasks, resolveJudgeTasks } from "./judge-tasks.js";
import { type PayloadRead, readPayloadPosts } from "./linkedin-payload.js";
import { defaultLogger, type Logger } from "./logger.js";
import { dedupePosts, surfaceLabel } from "./pipeline-helpers.js";
import { filterRecent } from "./recency.js";
import { sleep } from "./sleep.js";
import { type AppState, loadState, saveState } from "./state.js";
import type { AccountFailure, Post } from "./types.js";
import { acquireWatcherPosts } from "./watcher-acquisition.js";

/**
 * Best-effort status email for a zero-match run.
 *
 * Unlike the digest, a heartbeat that cannot be sent must not fail the run:
 * the pipeline did its job, only the notification failed. Logged loudly so a
 * broken GMAIL_* configuration is visible in the run log. Env, the clock,
 * and the transport arrive from WatcherDeps so an offline run can inject all
 * three.
 */
async function heartbeat(
  stats: HeartbeatStats,
  recent: readonly Post[],
  judged: readonly Post[],
  candidateTerms: readonly string[],
  env: Record<string, string | undefined>,
  now: () => number,
  transport?: Transporter,
  logger: Logger = defaultLogger,
): Promise<void> {
  if (!isHeartbeatEnabled(env)) {
    logger.log("heartbeat: disabled by HEARTBEAT_ENABLED");
    return;
  }
  try {
    const config = resolveEmailConfig(env);
    const candidates = selectCandidates(recent, judged, candidateTerms);
    await sendHeartbeat(stats, candidates, config, now(), transport);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`heartbeat: not sent — ${message}`);
  }
}

/**
 * The shared exhaustion-episode sequence (D8): the pre-flush
 * episodeAlarmDue read, the exhaustion health flush, then the
 * suppress-or-send alarm. The skip branch calls it with the injected
 * pool, the hoisted health snapshot, and deps.transport; the entry catch
 * calls it with the bootstrap re-resolve (production nodemailer default;
 * process.exit(1) stays in the catch). The pre-flush discipline: the
 * flush OPENS the episode bit, so an open bit read BEFORE it means a
 * previous run already alarmed — one alarm per episode.
 * flushExhaustionHealth never throws, so a failed flush cannot swallow
 * the alarm: the due-read already happened and the send still fires
 * (fail-visible — a duplicate alarm costs one email, a suppressed alarm
 * costs the outage). The email's pool size rides as accounts.length
 * (D9): the skip path reads "3 of 3 accounts failed" against a 0-of-N
 * availability log line, and the mid-run catch path finally composes
 * pool-truthful wording.
 *
 * The caller passes a FRESH read: a stale snapshot can only DUPLICATE
 * the alarm — never suppress it — the fail-safe direction the doctrine
 * already picks (a duplicate costs one email, a suppressed alarm costs
 * the outage). The entry catch re-resolves per invocation; the skip
 * branch passes the run's hoisted snapshot, which no in-run write has
 * touched (a skip run never reaches the tick flush).
 */
export async function flushAndSendExhaustionAlarm(deps: {
  readonly accounts: readonly LlmAccount[];
  readonly health: HealthRead;
  readonly outcomes: TickOutcomes;
  readonly failures: readonly AccountFailure[];
  readonly env: Record<string, string | undefined>;
  readonly transport: Transporter | undefined;
  readonly judgeHealthPath: string | undefined;
  /** Line sink for the suppression and alarm-failure warns. Default: defaultLogger. */
  readonly logger?: Logger;
}): Promise<void> {
  const logger = deps.logger ?? defaultLogger;
  const episodeAlreadyOpen = !episodeAlarmDue(deps.health.file);
  await flushExhaustionHealth(deps.accounts, deps.health.file, deps.outcomes, deps.judgeHealthPath);
  if (episodeAlreadyOpen) {
    logger.warn(
      "watch: outage episode already open — exhaustion alarm suppressed (one per episode)",
    );
    return;
  }
  try {
    await sendExhaustionEmail(
      deps.failures,
      resolveEmailConfig(deps.env),
      deps.transport,
      deps.accounts.length,
      deps.logger,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`email: exhaustion alarm not sent — ${message}`);
  }
}

/**
 * Run one pipeline stage and report its wall-clock duration (D9). The clock
 * is injectable so tests assert durations without waiting; production
 * passes nothing and measures real time. The caller logs the returned
 * durationMs — one order-stable line per stage await, at stage level only
 * (inner logs interleave once stages do real work).
 */
export async function timeStage<T>(
  run: () => Promise<T>,
  now: () => number = Date.now,
): Promise<{ value: T; durationMs: number }> {
  const startedAtMs = now();
  const value = await run();
  return { value, durationMs: Math.max(0, now() - startedAtMs) };
}

function disabledAccountFailures(
  accounts: readonly LlmAccount[],
  disabled: ReadonlyMap<number, string>,
): AccountFailure[] {
  const failures: AccountFailure[] = [];
  for (const [index, reason] of disabled) {
    const account = accounts[index];
    if (account === undefined) {
      throw new Error(`judge: admission returned unknown disabled index ${index}`);
    }
    failures.push({ account: index + 1, baseUrl: account.baseUrl, reason });
  }
  return failures;
}

function remapAvailabilityFailures(
  failures: readonly AccountFailure[],
  enabledIndexes: readonly number[],
): AccountFailure[] {
  return failures.map((failure) => {
    const canonicalIndex = enabledIndexes[failure.account - 1];
    if (canonicalIndex === undefined) {
      throw new Error(`judge: availability returned unknown account ${failure.account}`);
    }
    return {
      account: canonicalIndex + 1,
      baseUrl: failure.baseUrl,
      reason: failure.reason,
    };
  });
}

/**
 * Injectable dependencies for one watcher run; every field has the
 * production default the pipeline uses when omitted. This is the unit seam
 * the offline suite operates (tests/index.test.ts): env, config, surface
 * fetch, the LinkedIn payload reader, LLM transport, SMTP transport, state
 * file, and the clock all inject, so a full pipeline run executes offline.
 */
export interface WatcherDeps {
  /** Environment record for every resolver. Default: process.env. */
  readonly env?: Record<string, string | undefined>;
  /** Pre-resolved watcher config. Default: loadWatcherConfig() — fail-visible. */
  readonly config?: WatcherConfig;
  /** Browser-context factory for the surface walks (Slice 3 seam). Default: chromiumContextFactory. */
  readonly contextFactory?: ContextFactory;
  /** LinkedIn payload reader (D6 seam). Default: readPayloadPosts — the module owns its degrade contract (D13). */
  readonly linkedinFetch?: (payloadPath: string, now: () => number) => Promise<PayloadRead>;
  /** Glints hosted walk (design Slice 9): the linkedinFetch seam shape —
   *  the module owns the episode sequence (the blocked alarm and the
   *  committed episode bit fire INSIDE fetchGlintsPosts before the tagged
   *  error propagates); the acquisition arm catches the tagged vocabulary
   *  into the leg line — a dark leg degrades the run, never fails it.
   *  Default: fetchGlintsPosts. */
  readonly glintsFetch?: (
    surfaces: readonly GlintsSurface[],
    deps: FetchGlintsDeps,
  ) => Promise<GlintsFetchResult>;
  /** Strict judge admission resolver (D2 seam). Default: loadWatcherAdmission.
   *  Missing, legacy, malformed, partial, or unsupported state fails the run. */
  readonly judgeCeilings?: (accounts: readonly LlmAccount[]) => Promise<WatcherAdmission>;
  /** Judge health resolver (the judgeCeilings seam shape). Default:
   *  loadAccountHealth — the module owns its degrade contract (an absent
   *  or malformed health file reads as the healthy default and never
   *  fails the run). */
  readonly judgeHealth?: (accounts: readonly LlmAccount[]) => Promise<HealthRead>;
  /** Availability pre-check (D6 seam, the judgeCeilings shape). Default:
   *  checkJudgeAvailability over deps.fetchFn — the module owns its
   *  never-throw degrade contract: per-account refusals come back as
   *  failures, a checker fault degrades to all-available (degraded:
   *  true) and the run proceeds unfiltered. */
  readonly judgeAvailability?: (accounts: readonly LlmAccount[]) => Promise<AvailabilityResult>;
  /** Health file location for the flushes. Default: beside the state file —
   *  dirname(statePath)/judge-health.json, which equals JUDGE_HEALTH_PATH
   *  in production. Tests point either knob at a temp dir — the offline
   *  rule forbids writes inside the repo. */
  readonly judgeHealthPath?: string;
  /** LLM HTTP transport. Default: global fetch. */
  readonly fetchFn?: typeof fetch;
  /** SMTP transport for the digest and the heartbeat. Default: nodemailer. */
  readonly transport?: Transporter;
  /** State file path. Default: STATE_PATH (the commit-back location). */
  readonly statePath?: string;
  /** Clock for recency, prune, state stamps, and heartbeat ages. Default: Date.now. */
  readonly now?: () => number;
  /** Park wait for the judge's cooldown parking. Default: the judge module's sleep. */
  readonly sleepFn?: (ms: number) => Promise<void>;
  /** Line sink for every line this module prints (the F007 seam). Default:
   *  defaultLogger - call-time console wrappers, so lines stay byte-identical
   *  and console spies in tests keep capturing them. */
  readonly logger?: Logger;
}

/** Funnel outcome of one run: the summary handle tests assert on. */
export interface WatcherRun {
  /** Distinct candidate posts sent to the judge (new posts plus seen posts carrying a pending pair). */
  judged: number;
  /** Distinct email-eligible posts with at least one relevant verdict (Glints posts ignore locationOk; Threads/LinkedIn require relevant+located). */
  matches: number;
  /** Pending (post, pair) tasks the judge could not evaluate; they retry next run. */
  skipped: number;
  /** Whether this run persisted judged ids to the state file. */
  saved: boolean;
}

/**
 * One watcher run: the linear funnel with Gate 1 (no pending pair), Gate 2
 * (judged but zero matches), and the match path. Stage awaits carry
 * timeStage timers; persistence (D7/D8) happens on every run that judged
 * posts, ordered after the notification send.
 */
export async function runWatcher(deps: WatcherDeps = {}): Promise<WatcherRun> {
  const env = deps.env ?? process.env;
  const logger = deps.logger ?? defaultLogger;
  const config = deps.config ?? (await loadWatcherConfig());
  const now = deps.now ?? Date.now;
  const sleepFn = deps.sleepFn ?? sleep;
  const statePath = deps.statePath ?? STATE_PATH;
  // The health file lives beside the state file: dirname(STATE_PATH) is the
  // committed state/ dir, so the default derives exactly JUDGE_HEALTH_PATH
  // in production while tests that point statePath at a temp dir keep the
  // flush inside the temp dir (the offline rule forbids repo writes).
  const judgeHealthPath = deps.judgeHealthPath ?? join(dirname(statePath), "judge-health.json");
  const startedAt = now();
  const linkedinFetch = deps.linkedinFetch ?? readPayloadPosts;
  const glintsFetch = deps.glintsFetch ?? fetchGlintsPosts;
  logger.log(
    `watch: platforms: linkedin=${config.platforms.linkedin ? "on" : "off"}, threads=${config.platforms.threads ? "on" : "off"}, glints=${config.platforms.glints ? "on" : "off"}`,
  );
  // D14: labels come from the RAW config partition, not the resolved array,
  // and they stay raw when a platform flag is off — this line mirrors
  // watcher.config.json surfaces array, linkedin and glints included. The
  // platforms line above carries what this run enables. Labels: tag/<value>,
  // url verbatim, linkedin/<value>, glints/<value>.
  logger.log(`watch: surfaces: ${config.surfaces.map(surfaceLabel).join(", ")}`);
  // Raw partition, gated by the platforms flags: a false flag empties its arm —
  // the fetch stage existing empty-guards then skip the platform with no new
  // skip machinery. The PC leg payload reader takes the fixed repo path (no
  // surface arguments), the walker takes resolved threads records, and the
  // hosted glints walk takes its raw keyword records. Slice 3 narrows
  // ResolvedSurface.platform to "threads"; partitioning here keeps linkedin
  // AND glints entries out of resolveSurfaces — a glints surface that slipped
  // past the negative filter would fall into the threads bucket and
  // mis-resolve through the url fall-through (the wiring bug the type system
  // cannot catch; the resolveSurfaces guard is the backstop, the partition
  // is the fix).
  const linkedinSurfaces = config.surfaces.filter(
    (surface): surface is LinkedinSurface =>
      surface.type === "linkedin" && config.platforms.linkedin,
  );
  const glintsSurfaces = config.surfaces.filter(
    (surface): surface is GlintsSurface => surface.type === "glints" && config.platforms.glints,
  );
  const surfaces = resolveSurfaces(
    config.surfaces.filter(
      (surface) =>
        surface.type !== "linkedin" && surface.type !== "glints" && config.platforms.threads,
    ),
  );

  // Acquisition stage (D4): the per-platform fetches timed as one span.
  // Extraction happens inside the walk; the dedupe count logs right after
  // the duration line. Threads keeps its Playwright walks; LinkedIn reads
  // the PC leg's pushed payload (D6/D13 — the reader is total, absent and
  // stale degrade to a logged threads-only run); the hosted Glints walk
  // degrades the same way on its blocked/faulted arms.
  // Slice 5 same-clock cutoff: ONE captured instant feeds both the
  // Glints proxy cutoff (forwarded through acquisition) and the
  // recency filter below, so the proxy boundary and the judge-input
  // boundary are one value by construction — no second now() call
  // can drift it (filterRecent keeps timestamp >= cutoff).
  const recencyNowMs = now();
  const recentCutoffMs = recencyNowMs - config.recencyHours * 3_600_000;
  const {
    value: {
      collected,
      linkedinLeg,
      glintsLeg,
      glintsAllAttempted,
      glintsAllWalk,
      glintsAllSurfaceIds,
    },
    durationMs: fetchMs,
  } = await timeStage(() =>
    acquireWatcherPosts({
      surfaces,
      linkedinSurfaces,
      glintsSurfaces,
      scrollRounds: config.scrollRounds,
      recentCutoffMs,
      env,
      now,
      contextFactory: deps.contextFactory,
      linkedinFetch,
      glintsFetch,
      transport: deps.transport,
      logger,
    }),
  );
  logger.log(`timing: fetch ${fetchMs}ms`);
  const posts = dedupePosts(collected);
  logger.log(`extract: ${posts.length} unique post(s) across ${config.surfaces.length} surface(s)`);
  // (the extract line counts config.surfaces.length — the raw-config mirror per
  // D14; per-platform enabled state rides the startup platforms line)

  const recencyHours = config.recencyHours;
  const recent = filterRecent(posts, recencyHours, recencyNowMs);
  logger.log(`recency: ${recent.length} post(s) within ${recencyHours}h`);

  // exactOptionalPropertyTypes: attach runUrl only when the ambient
  // GITHUB_* variables are present (a local run has none).
  const runUrl = runUrlFromEnv(env);

  // Provider-health resolve (the D3-seam family): hoisted above the gates so
  // the degraded-accounts line rides every email — a Gate-1 heartbeat
  // renders marks from PREVIOUS ticks (zero dispatches cannot clear them,
  // FR7). resolveJudgeConfig hoists with it: the line needs pool size and
  // stable indexing. The hoist moves a malformed-LLM_ACCOUNTS failure
  // EARLIER: on a no-pending-pair (Gate-1) tick this flips exit 0 (with a
  // heartbeat) into exit 1 before it — a recorded, accepted trade.
  const judgeAccounts = resolveJudgeConfig(env);
  const admission = await (deps.judgeCeilings ?? loadWatcherAdmission)(judgeAccounts);
  // The READ defaults to the derived path too (not the bare constant): the
  // read/write pair must agree, or once a live run commits the file, repo
  // state leaks into hermetic test runs as phantom degraded lines and caps.
  const health = await (
    deps.judgeHealth ??
    ((accounts: readonly LlmAccount[]) => loadAccountHealth(accounts, judgeHealthPath))
  )(judgeAccounts);
  const degradedLine = buildDegradedAccountsLine(judgeAccounts, health.marks);
  if (degradedLine !== undefined) {
    logger.warn(degradedLine);
  }
  const disabledFailures = disabledAccountFailures(judgeAccounts, admission.disabled);
  if (admission.ceilings.size === 0 && disabledFailures.length === judgeAccounts.length) {
    throw rotationExhausted(disabledFailures, undefined, judgeAccounts.length);
  }

  // All three platforms off: the parked run. The secret resolve above already ran
  // (locked discover decision — a malformed LLM_ACCOUNTS still exits 1 while
  // parked, the recorded trade untouched), and nothing below this line runs:
  // no state read, no heartbeat, no state write. The Gate-1 return shape keeps
  // the parked tick indistinguishable from a no-pending-pair tick to callers.
  if (!config.platforms.linkedin && !config.platforms.threads && !config.platforms.glints) {
    logger.log("watch: platforms off — parked");
    return { judged: 0, matches: 0, skipped: 0, saved: false };
  }

  const stats: HeartbeatStats = {
    ranAt: new Date(startedAt).toISOString(),
    unique: posts.length,
    recent: recent.length,
    recencyHours,
    judged: 0,
    relevantLocated: 0,
    skipped: 0,
    ...(runUrl !== undefined ? { runUrl } : {}),
    ...(linkedinLeg !== undefined ? { linkedinLeg } : {}),
    ...(glintsLeg !== undefined ? { glintsLeg } : {}),
    ...(degradedLine !== undefined ? { degradedAccounts: degradedLine } : {}),
  };

  // Prune-on-load (D6/D7): state entries outside the recency window drop
  // before dedupe, so the seen map cannot grow without bound.
  const state = await loadState(statePath, recencyHours, now());
  // Task-aware candidate selection (design 2026-12-09 D5/D6): resolve every
  // recent post against the raw config surfaces, then drop tasks already
  // judged — a legacy seen post counts as done for the global pair only, so
  // a seen post with an unjudged custom pair re-enters here. Candidates are
  // the distinct posts carrying at least one pending task, in resolver
  // order. Gate 1 fires when no post carries a pending task.
  const globalPair = { keywords: config.keywords, negativeKeywords: config.negativeKeywords };
  const pendingTasks = pendingJudgeTasks(
    resolveJudgeTasks(recent, config.surfaces, globalPair),
    state.seenPostIds,
    state.judgedPairs,
    pairKey(globalPair),
  );
  const candidatePosts: Post[] = [];
  const candidateSeen = new Set<string>();
  for (const task of pendingTasks) {
    if (!candidateSeen.has(task.post.id)) {
      candidateSeen.add(task.post.id);
      candidatePosts.push(task.post);
    }
  }
  stats.judged = candidatePosts.length;

  // Glints 'all' target evidence (Slice 5, D3/D4): actual counts DISTINCT
  // pending-task post ids the pre-stamp 'all' sidecar carries. pendingTasks
  // already applied recency (the 'recent' list) and seen-pair filtering,
  // so this is the judge-input count — never the fetch-stage proxy
  // (glintsAllWalk.recentDistinct). An authenticated attempt with no
  // sidecar (blocked/faulted leg, or a faulted 'all' surface under a
  // surviving keyword surface) reports unknown, never zero; the
  // anonymous walk (no resolved session) reports nothing. The copied
  // leg lands on stats BEFORE Gate 1/Gate 2 heartbeat and before every
  // persist, so the heartbeat renders it verbatim.
  if (glintsAllSurfaceIds !== undefined) {
    const target = glintsAllWalk?.target ?? config.scrollRounds;
    const pendingAllIds = new Set<string>();
    for (const task of pendingTasks) {
      if (glintsAllSurfaceIds.has(task.post.id)) pendingAllIds.add(task.post.id);
    }
    const actual = pendingAllIds.size;
    const shortfall = Math.max(0, target - actual);
    const line = `glints all: target ${target}, actual ${actual}, shortfall ${shortfall} (recent distinct, pending pairs)`;
    if (shortfall > 0) {
      logger.warn(line);
    } else {
      logger.log(line);
    }
    if (glintsLeg !== undefined) {
      const evidence = `all target ${target} actual ${actual} shortfall ${shortfall}`;
      stats.glintsLeg = {
        status: glintsLeg.status,
        detail:
          glintsLeg.detail !== undefined && glintsLeg.detail !== ""
            ? `${glintsLeg.detail} — ${evidence}`
            : evidence,
      };
    }
  } else if (glintsAllAttempted) {
    logger.warn(
      `glints all: target ${config.scrollRounds}, actual unknown, shortfall unknown (recent distinct, pending pairs)`,
    );
  }
  if (candidatePosts.length === 0) {
    // Gate 1 (no pending pair): nothing was judged, so nothing persists —
    // the state file stays byte-identical. The heartbeat still runs (timed).
    const { durationMs: notifyMs } = await timeStage(() =>
      heartbeat(
        stats,
        recent,
        candidatePosts,
        config.candidateTerms,
        env,
        now,
        deps.transport,
        logger,
      ),
    );
    logger.log(`timing: notify ${notifyMs}ms`);
    logger.log("no new matches");
    return { judged: 0, matches: 0, skipped: 0, saved: false };
  }
  logger.log(
    `state: ${candidatePosts.length} candidate post(s) (${pendingTasks.length} pending pair(s))`,
  );

  const enabledIndexes: number[] = [];
  const enabledAccounts: LlmAccount[] = [];
  for (const [index, account] of judgeAccounts.entries()) {
    if (admission.ceilings.has(index)) {
      enabledIndexes.push(index);
      enabledAccounts.push(account);
    }
  }
  for (const [index, reason] of admission.disabled) {
    const account = judgeAccounts[index];
    if (account !== undefined) {
      logger.log(`admission: account ${index + 1} (${account.baseUrl}) sits out — ${reason}`);
    }
  }

  const checkAvailability =
    deps.judgeAvailability ??
    ((accounts: readonly LlmAccount[]) => checkJudgeAvailability(accounts, deps.fetchFn));
  const { value: availability, durationMs: availabilityMs } = await timeStage(() =>
    checkAvailability(enabledAccounts),
  );
  const availabilityFailures = remapAvailabilityFailures(availability.failures, enabledIndexes);
  const availableCount = enabledAccounts.length - availabilityFailures.length;
  logger.log(`timing: availability ${availabilityMs}ms`);
  logger.log(`availability: ${availableCount} of ${enabledAccounts.length} account(s) available`);
  for (const failure of availabilityFailures) {
    logger.log(
      `availability: account ${failure.account} (${failure.baseUrl}) sits out — ${failure.reason}`,
    );
  }
  if (
    enabledAccounts.length > 0 &&
    !availability.degraded &&
    availabilityFailures.length === enabledAccounts.length
  ) {
    const exhaustionFailures = [...disabledFailures, ...availabilityFailures].sort(
      (left, right) => left.account - right.account,
    );
    logger.log(
      `availability: skipping the judge stage — every enabled account refused, ${pendingTasks.length} pending pair(s) stay pending`,
    );
    await flushAndSendExhaustionAlarm({
      accounts: judgeAccounts,
      health,
      outcomes: { ok: [], failed: new Map<number, string>() },
      failures: exhaustionFailures,
      env,
      transport: deps.transport,
      judgeHealthPath,
      logger,
    });
    return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
  }

  const blocked = new Map<number, string>(admission.disabled);
  for (const failure of availabilityFailures) {
    blocked.set(failure.account - 1, failure.reason);
  }

  const { value: judgeOutcome, durationMs: judgeMs } = await timeStage(() =>
    judgePosts(
      candidatePosts,
      judgeAccounts,
      config.keywords,
      deps.fetchFn,
      config.reasoningEffort,
      admission.ceilings,
      now,
      sleepFn,
      health.marks,
      blocked,
      config.negativeKeywords,
      pendingTasks,
      logger,
    ),
  );
  logger.log(`timing: judge ${judgeMs}ms`);
  // Provider-health flush (best-effort — never throws): the tick's outcomes
  // land in the health file; the episode bit clears only when some account
  // dispatched ok. Gate 1 never dispatches and never flushes (FR7).
  await flushTickHealth(judgeAccounts, health.file, judgeOutcome.outcomes, judgeHealthPath);
  const { judged, judgedPairs, pendingPairs } = judgeOutcome;
  const relevantLocatedRecords = judged.filter((j) => j.verdict.relevant && j.verdict.locationOk);
  // Email eligibility (FR1/FR2): a Glints record needs only `relevant`;
  // locationOk still gates Threads/LinkedIn records (FR3). Keyed on
  // post.platform (minted once per platform, src/types.ts:20), never on
  // stamps — stamps decide routing only (src/email.ts:118-123).
  // Filtered from `judged`, not from relevantLocatedRecords: the
  // located set is a subset of the email set.
  const emailRecords = judged.filter(
    (j) => j.verdict.relevant && (j.verdict.locationOk || j.post.platform === "glints"),
  );
  // D6 count units: relevantLocatedMatches counts distinct posts with a
  // relevant+located verdict (stats + judge log); emailMatches counts
  // distinct email-eligible posts (Gate 2 + WatcherRun.matches);
  // skipped counts pending (post, pair) tasks, not posts.
  const relevantLocatedMatches: Post[] = [];
  const matchSeen = new Set<string>();
  for (const record of relevantLocatedRecords) {
    if (!matchSeen.has(record.post.id)) {
      matchSeen.add(record.post.id);
      relevantLocatedMatches.push(record.post);
    }
  }
  const emailMatches: Post[] = [];
  const emailSeen = new Set<string>();
  for (const record of emailRecords) {
    if (!emailSeen.has(record.post.id)) {
      emailSeen.add(record.post.id);
      emailMatches.push(record.post);
    }
  }
  const pendingPairCount = Object.values(pendingPairs).reduce(
    (count, pairs) => count + pairs.length,
    0,
  );
  stats.relevantLocated = relevantLocatedMatches.length;
  stats.skipped = pendingPairCount;
  logger.log(
    `judge: ${candidatePosts.length} candidate(s) judged, ${pendingTasks.length} task(s), ${relevantLocatedMatches.length} relevant+located, skipped: ${pendingPairCount} pending pair(s)`,
  );

  if (emailMatches.length === 0) {
    // Gate 2 (D7/D8): the run JUDGED these posts even though none matched.
    // Persist every judged id and pair — heartbeat first, then state,
    // mirroring the notification-before-persistence convention — so the
    // next run never re-feeds a pair that already ran. Skipped pairs stay
    // pending and retry next run (D3/D5).
    const run = await finishAfterJudge(
      () =>
        heartbeat(
          stats,
          recent,
          candidatePosts,
          config.candidateTerms,
          env,
          now,
          deps.transport,
          logger,
        ),
      state,
      judged,
      judgedPairs,
      statePath,
      now,
      { judged: candidatePosts.length, matches: 0, skipped: pendingPairCount },
      logger,
    );
    logger.log("no new matches");
    return run;
  }
  // Email before state: a failed send exits non-zero and leaves state
  // untouched, so the next run re-judges and re-sends these matches (D3, D8).
  // The per-surface loop (D6) replaces the single combined-digest
  // call inside the SAME timeStage closure: one timing pair (FR8), any
  // failed send throws before persist (FR7), and the leg + degraded
  // riders ride every surface email when present (FR9; the body renders
  // the leg line only when it is not ok, D13 — undefined omits it
  // entirely). Surfaces iterate in config order, disabled platforms
  // filtered out (FR6); duplicate configured surfaces collapse to one
  // group key, one email (D7 — the load already warned).
  return await finishAfterJudge(
    async () => {
      const notifySurfaces = config.surfaces.filter((surface) =>
        surface.type === "linkedin"
          ? config.platforms.linkedin
          : surface.type === "glints"
            ? config.platforms.glints
            : config.platforms.threads,
      );
      const { groups, orphans } = groupMatchesBySurface(emailRecords, notifySurfaces);
      for (const orphan of orphans) {
        const stamps = orphan.surfaces ?? [];
        if (stamps.length === 0) {
          // Legacy payload row (no stamps): the fetcher that produced it
          // predates stamping — the PC loop running old code. The remedy
          // is updating that clone, not the config.
          logger.warn(
            `notify: match ${orphan.id} carries no surface stamp — the payload row predates stamping; update the PC loop's clone of main (git pull) and restart watch-linkedin so rows carry stamps`,
          );
          continue;
        }
        const labels = stamps.map(surfaceLabel).join(", ");
        logger.warn(
          `notify: match ${orphan.id} carries no configured surface (${labels}) — skipped from every email; re-add the surface if it left watcher.config.json, or enable its platform in "platforms" if the platform switch is off`,
        );
      }
      const emailConfig = resolveEmailConfig(env);
      for (const group of groups) {
        if (group.posts.length === 0) continue;
        await sendSurfaceDigest(
          group.surface,
          group.posts,
          emailConfig,
          deps.transport,
          linkedinLeg,
          degradedLine,
          logger,
        );
      }
    },
    state,
    judged,
    judgedPairs,
    statePath,
    now,
    { judged: candidatePosts.length, matches: emailMatches.length, skipped: pendingPairCount },
    logger,
  );
}

// --- New: the shared persistence tail (D8) ---

/**
 * Stamp every judged id — relevant or not — as seen (D8), record each
 * judged (post, pair) in judgedPairs, and log the delta. Skipped pairs
 * never reach this call, so they stay pending and retry next run (D3/D5).
 * saveState keeps its internal gate: no fresh id and no landing pair
 * writes nothing.
 */
async function persistJudged(
  state: AppState,
  judged: readonly JudgedPost[],
  judgedPairs: Record<string, string[]>,
  filePath: string,
  nowMs: number,
  logger: Logger = defaultLogger,
): Promise<boolean> {
  const judgedIds = judged.map((entry) => entry.post.id);
  const result = await saveState(state, judgedIds, filePath, nowMs, judgedPairs);
  logger.log(`state: ${result.addedCount} new seen post id(s)`);
  return result.saved;
}

/**
 * The shared finish-after-judge tail (F001): run the caller's notify
 * closure under timeStage, log the notify duration, then persist every
 * judged id and build the run summary. The notify closures stay at the
 * call sites verbatim — Gate 2 passes the heartbeat call, the match path
 * passes its per-surface digest loop — and there is NO catch here: a
 * failed digest throws through timeStage and blocks persist (the state
 * stays untouched), while a failed heartbeat never reaches this helper
 * as an error because heartbeat swallows its own send failure. The
 * clock is timeStage's default Date.now (D6); the persist stamp reads
 * now() only after notify completes.
 */
async function finishAfterJudge(
  notify: () => Promise<void>,
  state: AppState,
  judged: readonly JudgedPost[],
  judgedPairs: Record<string, string[]>,
  statePath: string,
  now: () => number,
  counts: { judged: number; matches: number; skipped: number },
  logger: Logger = defaultLogger,
): Promise<WatcherRun> {
  const { durationMs: notifyMs } = await timeStage(notify);
  logger.log(`timing: notify ${notifyMs}ms`);
  const saved = await persistJudged(state, judged, judgedPairs, statePath, now(), logger);
  return { judged: counts.judged, matches: counts.matches, skipped: counts.skipped, saved };
}

export async function handleBootstrapFailure(
  error: unknown,
  deps: {
    readonly env?: Record<string, string | undefined>;
    readonly logger?: Logger;
    readonly transport?: Transporter;
    readonly judgeHealthPath?: string;
    readonly exit?: (code: number) => never;
  } = {},
): Promise<void> {
  const env = deps.env ?? process.env;
  const logger = deps.logger ?? defaultLogger;
  const exit = deps.exit ?? ((code: number): never => process.exit(code));
  if (isRotationExhausted(error)) {
    logger.error(`watch: FAILED — ${error.message}`);
    let episodeHandled = false;
    try {
      const bootstrapAccounts = resolveJudgeConfig(env);
      const healthRead = await loadAccountHealth(bootstrapAccounts, deps.judgeHealthPath);
      await flushAndSendExhaustionAlarm({
        accounts: bootstrapAccounts,
        health: healthRead,
        outcomes: error.health ?? { ok: [], failed: new Map<number, string>() },
        failures: error.failures,
        env,
        transport: deps.transport,
        judgeHealthPath: deps.judgeHealthPath,
        logger,
      });
      episodeHandled = true;
    } catch (healthError) {
      const healthMessage =
        healthError instanceof Error ? healthError.message : String(healthError);
      logger.warn(`judge: health flush failed — ${healthMessage}`);
      // episodeHandled stays false → the fallback below sends the alarm
      // unsuppressed (fail-visible: a duplicate alarm costs one email, a
      // suppressed alarm costs the outage). Pool size unknowable on a
      // bootstrap fault — the legacy wording stands (D9).
    }
    if (!episodeHandled) {
      try {
        await sendExhaustionEmail(
          error.failures,
          resolveEmailConfig(env),
          deps.transport,
          undefined,
          logger,
        );
      } catch (emailError) {
        const emailMessage = emailError instanceof Error ? emailError.message : String(emailError);
        logger.warn(`email: exhaustion alarm not sent — ${emailMessage}`);
      }
    }
    exit(1);
  }
  const message = error instanceof Error ? error.message : String(error);
  logger.error(`watch: FAILED — ${message}`);
  exit(1);
}

// Pipeline entry: the run starts only when this file IS the entry module
// (npm start, watch.yml). Importing the module — as tests/index.test.ts
// does — stays side-effect free.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWatcher().catch((error: unknown) => handleBootstrapFailure(error));
}
