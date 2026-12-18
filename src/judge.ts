/**
 * LLM relevance and location judge for candidate posts (FRD #4, #5, D3).
 *
 * Uses an OpenAI-compatible chat completions endpoint (global fetch, no SDK
 * dependency). Candidates are judged in bulk: up to BATCH_SIZE posts per
 * call, the configured keyword list serialized into the system message as
 * the relevance criterion, and an id-keyed verdict object as the answer:
 * {"<post id>": {"relevant": boolean, "locationOk": boolean}}.
 *
 * This module owns the ORCHESTRATION only (N042a): the env parsing, the
 * batch split, the two pools, the reassembly walk, and the drain-then-throw
 * terminal. The dispatch core, both wrappers, the prompt builders, and the
 * sleep seam live in judge-dispatch.ts and judge-prompts.ts.
 */

import { ENV_NAMES } from "./config.js";
import type { ReasoningEffort, Surface } from "./config-file.js";
import type { LlmAccount } from "./judge-account.js";
import { judgeBatch, judgePost } from "./judge-dispatch.js";
import { HARD_FAIL_TICKS_TO_CAP, readTickOutcomes, type TickOutcomes } from "./judge-health.js";
import { isRotationExhausted, type RotationState, rotationExhausted } from "./judge-rotation.js";
import { type BatchOutcome, exhaustionRecord } from "./judge-shared.js";
import { type JudgeTask, pairKey } from "./judge-tasks.js";
import { defaultLogger, type Logger } from "./logger.js";
import { runPool } from "./pool.js";
import { type SleepFn, sleep } from "./sleep.js";
import type { JudgeVerdict, Post } from "./types.js";

/** Posts per bulk judge call. Module constant by design — no config key. */
const BATCH_SIZE = 10;
/**
 * Single-post fallback calls one run may spend. Advisor-fixed: the
 * historical cascade (run 40264368939) burned 6.5 job-minutes walking
 * degraded batches serially, and an unbounded parallel fallback would bill
 * unboundedly instead. The pool bounds wall-clock; this constant bounds
 * total spend. The budget counts single-post CALLS, not HTTP requests:
 * rotation can turn one call into up to M requests (M = pool size — a 429
 * spends no attempt), so worst-case requests are 40×M while billed calls
 * stay <= 40. Unmeasured values stay constants — raise it only with a
 * probe- or runner-measured reason.
 */
const FALLBACK_CALL_BUDGET = 40;
/**
 * Shared in-run park budget: the total time both judge phases may spend
 * parked on cooling accounts before the run converts to the exhaustion
 * alarm. Drawn down charge-before-sleep, re-charged with the actual
 * elapsed after wake.
 *
 * Sized by arithmetic from measured numbers (F023), not a new probe: the
 * 480s job cap minus the 60-100s setup prologue (checkout + npm ci +
 * Playwright install; the watch.yml ms-playwright cache removes 30-60s of
 * it) minus the 60s abort tail leaves ~320-360s for the fetch stage,
 * judge waves, and parks. The LinkedIn fetch term left this budget
 * entirely (2026-11-04): the leg runs on the developer PC and this job
 * only reads its pushed payload — the fetch measurement note moved to
 * the PC-loop docs in README.md. A 180s park budget keeps
 * the exhaustion alarm ~1-2 min inside the 8-minute envelope, and the run
 * still dies before the next 10-minute tick queues.
 */
const WAIT_BUDGET_MS = 180_000;
/**
 * Parse the LLM_ACCOUNTS pool from an environment record. The value is a
 * JSON array of {id, baseUrl, apiKey, model} objects, tried in order. Throws
 * with an error naming LLM_ACCOUNTS when the variable is missing, blank,
 * unparsable, not an array, empty, or when any item fails a rule — modeled
 * on the fail-visible rules in src/config-file.ts. The id is the account's
 * stable identity: it keys the committed ceilings file
 * (state/judge-ceilings.json), so it must be unique after trimming and must
 * not be the reserved literal "probedAt" (the freshness stamp key the
 * ceilings reader skips).
 */
export function parseLlmAccounts(env: Record<string, string | undefined>): LlmAccount[] {
  const raw = env[ENV_NAMES.llmAccounts]?.trim();
  if (!raw) {
    throw new Error(`judge: missing required environment variable: ${ENV_NAMES.llmAccounts}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} is not valid JSON: ${message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} must be a JSON array of account objects`);
  }
  if (parsed.length === 0) {
    throw new Error(`judge: ${ENV_NAMES.llmAccounts} must not be empty`);
  }

  const accounts: LlmAccount[] = [];
  const seenIds = new Set<string>();
  for (const [i, item] of parsed.entries()) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}] must be an object with "id", "baseUrl", "apiKey", and "model"`,
      );
    }
    const record = item as Record<string, unknown>;
    const read = (key: string): string => {
      const value = record[key];
      if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error(`judge: ${ENV_NAMES.llmAccounts}[${i}].${key} must be a non-empty string`);
      }
      return value.trim();
    };
    const id = read("id");
    if (id === "probedAt") {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}].id must not be the reserved literal "probedAt" (the ceilings freshness stamp)`,
      );
    }
    if (seenIds.has(id)) {
      throw new Error(
        `judge: ${ENV_NAMES.llmAccounts}[${i}].id is duplicated across the pool — ids must be unique after trimming`,
      );
    }
    seenIds.add(id);
    accounts.push({ id, baseUrl: read("baseUrl"), apiKey: read("apiKey"), model: read("model") });
  }
  return accounts;
}
export interface JudgedPost {
  post: Post;
  verdict: JudgeVerdict;
  /** The exact-JSON pair this verdict was judged under (judge-tasks
   *  pairKey). On the blank legacy path this is the frame pair built from
   *  inputs 3/11. */
  pairKey: string;
  /** Surfaces sharing this task's pair — present only when the caller
   *  supplied tasks (12th input). Absent on the blank legacy path:
   *  consumers fall back to post.surfaces stamps, today's behavior.
   *  Present-but-empty means a real task with no configured surface
   *  (unstamped post, or every stamp left the config). */
  surfaces?: readonly Surface[];
}
interface JudgeBatchResult {
  judged: JudgedPost[];
  /** Per-account dispatch outcomes of the run — index.ts flushes them into
   *  the health file (judge-health flushTickHealth) and the heartbeat/
   *  digest degraded line reads the capped set. */
  outcomes: TickOutcomes;
  /** Legacy distinct post ids with at least one pending task, in task
   *  order. A partially judged post appears here AND in judged. Work
   *  counts use pendingPairs (design D6, Slice 4), not this length. */
  skippedPostIds: string[];
  /** Done pairs this run: post id -> pairKeys judged successfully.
   *  Feeds saveState's newPairs input verbatim (Slice 4). */
  judgedPairs: Record<string, string[]>;
  /** Pending pairs: post id -> pairKeys with no verdict (deferred batch,
   *  failed or starved fallback). Retried next run (D5). */
  pendingPairs: Record<string, string[]>;
}
/** One planned bulk call: a single pair plus its tasks, each carrying its
 *  slot index in the effective task sequence. */
interface PlannedBatch {
  readonly keywords: readonly string[];
  readonly negativeKeywords: readonly string[];
  readonly items: ReadonlyArray<{ readonly task: JudgeTask; readonly slot: number }>;
}
/**
 * Resolve the LLM account pool from the environment dictionary.
 * Delegates to parseLlmAccounts — throws naming LLM_ACCOUNTS when the
 * variable is missing, blank, unparsable, or fails any per-account rule.
 */
export function resolveJudgeConfig(
  env: Record<string, string | undefined> = process.env,
): readonly LlmAccount[] {
  return parseLlmAccounts(env);
}
/**
 * Judge candidate posts in ~BATCH_SIZE-post bulk calls; every item the bulk
 * response misses or mangles falls back to the single-post judgePost.
 * Collects successful verdicts and tracks skipped IDs (D3).
 *
 * Throws the tagged RotationExhausted error when every LLM_ACCOUNTS account
 * has been rate-limited (drain-then-throw: in-flight batches finish first,
 * so the carried failure record is complete). Every other LLM failure still
 * lands in skippedPostIds, so a flaky endpoint cannot kill the run.
 *
 * Batches drain through a bounded pool of `width` workers — the pool's
 * total in-flight budget, the sum of the per-account ceilings passed in —
 * and each result slot is indexed by batch number so the output reassembles
 * in input order even when batches finish out of order. Bulk misses drain
 * through a second fallback pool at the same width under a per-run
 * FALLBACK_CALL_BUDGET on single-post calls; the cursor claims work in batch order (group first-appearance,
 * then within-group order), so budget exhaustion starves the tail group
 * whole (D4). Both result lists
 * come out in task-sequence order (candidate order on the blank path).
 *
 * Rotation state lives in this frame: cooldowns, the per-account in-flight
 * counts under the passed ceilings, and the dispatch dial, shared by
 * reference with every worker exactly like the next cursor below — all
 * claim and release mutations are synchronous, so the workers stay
 * coherent without locks. There is no sticky pointer: every dispatch
 * starts at the dial and skips cooling or at-ceiling accounts, and a claim
 * moves the dial to the next account (the proactive spread, D1/D6).
 *
 * Refused seats ride in on the `blocked` mask (parameter 10; 0-based index
 * -> the availability pre-check's refusal reason): the pick skips them, the
 * pool width excludes them, and the exhaustion record appends them with
 * their real reasons. An ALL-blocked pool exhausts immediately (the D11
 * guard) instead of parking on the timerless ceiling wait — production
 * never sends one (index.ts pre-checks and skips the judge stage), so a
 * non-empty mask here is the direct-caller and degraded-run shape the
 * exported core must survive on its own. The negativeKeywords veto list
 * tail-appends last (D4): both pool workers forward it into the builders'
 * system message.
 *
 * Per-task judging (design 2026-12-09, D1/D4): the optional 12th `tasks`
 * input carries one task per (post, distinct effective pair). Tasks group
 * by pairKey in first-appearance order BEFORE slicing, so every bulk call
 * carries exactly one pair and the fallback forwards the TASK pair —
 * never inputs 3/11. Blank (undefined or empty) synthesizes one
 * global-pair task per candidate: today's behavior exactly. One rotation
 * state, one pool per phase, and both drain-then-throw points serve
 * every group.
 */
export async function judgePosts(
  candidates: readonly Post[],
  accounts: readonly LlmAccount[],
  keywords: readonly string[],
  fetchFn: typeof fetch = fetch,
  reasoningEffort: ReasoningEffort = "medium",
  ceilings: ReadonlyMap<number, number> = new Map(),
  now: () => number = Date.now,
  sleepFn: SleepFn = sleep,
  healthMarks: ReadonlyMap<number, number> = new Map(),
  blocked: ReadonlyMap<number, string> = new Map(),
  negativeKeywords: readonly string[] = [],
  tasks?: readonly JudgeTask[],
  logger: Logger = defaultLogger,
): Promise<JudgeBatchResult> {
  const state: RotationState = {
    accounts,
    cooldownUntil: new Map(),
    ceilings,
    blocked: new Map(blocked),
    inFlight: new Map(),
    healthMarks: new Map(healthMarks),
    probedThisTick: new Set(),
    outcomeLedger: new Map(),
    dispatchCounter: 0,
    ceilingWaiters: [],
    waitBudgetRemainingMs: WAIT_BUDGET_MS,
  };

  // Effective task sequence (design 2026-12-09 D1): caller-supplied tasks
  // are authoritative; a blank input synthesizes one global-pair task per
  // candidate from inputs 3/11 — today's behavior exactly. The synthesized
  // tasks carry no sharing surfaces: the blank path omits
  // JudgedPost.surfaces at assembly, so legacy consumers keep deriving
  // groups from post stamps.
  const suppliedTasks = tasks !== undefined && tasks.length > 0;
  const framePairKey = pairKey({ keywords, negativeKeywords });
  const effectiveTasks: readonly JudgeTask[] = suppliedTasks
    ? tasks
    : candidates.map((post) => ({
        post,
        keywords,
        negativeKeywords,
        surfaces: [],
        pairKey: framePairKey,
      }));

  // Group before slicing (D4): tasks group by pairKey in first-appearance
  // order over the task sequence; each group slices independently into
  // BATCH_SIZE chunks, so every bulk call carries exactly one pair. Batch
  // order is group order, then chunk order within the group — fallback
  // claims below drain in that order, so under the budget cap the LAST
  // group starves whole (accepted, D4).
  const batches: PlannedBatch[] = [];
  const grouped = new Map<string, Array<{ task: JudgeTask; slot: number }>>();
  for (const [slot, task] of effectiveTasks.entries()) {
    let group = grouped.get(task.pairKey);
    if (group === undefined) {
      group = [];
      grouped.set(task.pairKey, group);
    }
    group.push({ task, slot });
  }
  for (const group of grouped.values()) {
    const first = group[0]?.task;
    if (first === undefined) continue;
    for (let i = 0; i < group.length; i += BATCH_SIZE) {
      batches.push({
        keywords: first.keywords,
        negativeKeywords: first.negativeKeywords,
        items: group.slice(i, i + BATCH_SIZE),
      });
    }
  }

  // Pool width = the pool's total in-flight budget: the sum of the
  // per-account ceilings, minus every availability-refused seat (a
  // refused seat can never dispatch, so capacity spent on it would only
  // park its worker). No overall clamp (D1) — the caps ARE the width —
  // and the floor keeps a hand-built empty map (tests) from spawning zero
  // workers. The new Map() default is the same degrade as an absent
  // ceilings file: every account floors at 1 (the pick's ?? 1 floor);
  // index.ts always passes the resolved map.
  const width = Math.max(
    1,
    [...ceilings.entries()].reduce((sum, [index, ceiling]) => {
      if (state.blocked.has(index)) return sum;
      const capped = (state.healthMarks.get(index) ?? 0) >= HARD_FAIL_TICKS_TO_CAP;
      return sum + (capped ? 1 : ceiling);
    }, 0),
  );

  // One result slot per batch, filled by whichever worker takes it. Indexing
  // by slot (not pushing) is what keeps the output in input order once the
  // batches finish out of order.
  const outcomes: Array<BatchOutcome | undefined> = Array.from({ length: batches.length });
  // Cursor, width clamp, and join live in runPool (F007); the worker stays
  // total — judgeBatch resolves an outcome union, never throws.
  await runPool(batches, width, async (batch, index) => {
    outcomes[index] = await judgeBatch(
      batch.items.map((item) => item.task.post),
      state,
      batch.keywords,
      fetchFn,
      index,
      now,
      sleepFn,
      reasoningEffort,
      batch.negativeKeywords,
    );
  });

  // Drain-then-throw: the join above let every in-flight batch finish, so
  // the failure record is complete. Throwing here (not inside a worker)
  // keeps sibling workers from mutating the record after the snapshot and
  // leaves the unjudged posts unseen — index.ts turns the error into the
  // exhaustion email and exit 1; state is never reached.
  if (outcomes.some((outcome) => outcome?.status === "exhausted")) {
    throw rotationExhausted(
      exhaustionRecord(state),
      readTickOutcomes(state),
      state.accounts.length,
    );
  }

  // Reassembly walk (input order): bulk verdicts fill their slots at once;
  // bulk misses queue for the parallel fallback pool below. A batch the
  // endpoint did not answer is deferred whole — its slots stay undefined
  // (skipped), and it consumes no fallback budget.
  const slots: Array<JudgeVerdict | undefined> = Array.from({ length: effectiveTasks.length });
  const fallbackWork: Array<{ task: JudgeTask; slot: number }> = [];
  for (const [index, batch] of batches.entries()) {
    const outcome = outcomes[index];
    if (outcome === undefined) continue;
    if (outcome.status !== "answered") {
      // unanswered (deferred: spent backoff, non-retryable status, or
      // transport error). The exhausted arm cannot appear here — it is
      // thrown after the bulk join above — but the union keeps it typed.
      logger.warn(
        `judge: skipped batch ${index} of ${batch.items.length} post(s) after an unanswered bulk call; they stay unseen and retry next run`,
      );
      continue;
    }
    for (const { task, slot } of batch.items) {
      const fromBulk = outcome.verdicts.get(task.post.id);
      if (fromBulk !== undefined) {
        slots[slot] = fromBulk;
      } else {
        fallbackWork.push({ task, slot });
      }
    }
  }

  // Parallel capped fallback: the slot-array + shared-cursor pool idiom,
  // `width` wide, under a per-run FALLBACK_CALL_BUDGET. The cursor
  // claims work in batch/group order, so a spent budget starves the tail group —
  // never a random middle. A RotationExhausted throw from judgePost stops
  // the workers (drain-then-throw): the join below re-throws the tagged
  // error with the complete failure record, and unjudged posts stay
  // unseen — index.ts turns it into the exhaustion email and exit 1.
  if (fallbackWork.length > 0) {
    let budget = FALLBACK_CALL_BUDGET;
    let exhausted = false;
    // runPool claims in order; the stop flags ride this closure exactly as
    // before — each check runs at the top of an invocation, in the same sync
    // window as the claim, so no call starts after exhaustion is flagged.
    // The slot write keeps the CARRIED index (item.slot), never runPool's
    // claim index — reassembly order comes from the join-then-walk below.
    await runPool(fallbackWork, width, async (item) => {
      if (exhausted) return; // stop claiming; the join re-throws below
      if (budget <= 0) return; // budget spent — surplus posts stay unseen (D3)
      budget -= 1;
      try {
        const verdict = await judgePost(
          item.task.post,
          state,
          item.task.keywords,
          fetchFn,
          reasoningEffort,
          now,
          sleepFn,
          item.task.negativeKeywords,
        );
        if (verdict !== null) {
          slots[item.slot] = verdict;
        } else {
          logger.warn(`judge: skipped post ${item.task.post.id} after bulk miss and retry`);
        }
      } catch (error) {
        if (isRotationExhausted(error)) {
          exhausted = true; // stop claiming; the join re-throws below
          return;
        }
        throw error;
      }
    });
    if (exhausted) {
      throw rotationExhausted(
        exhaustionRecord(state),
        readTickOutcomes(state),
        state.accounts.length,
      );
    }
    const starved = Math.max(0, fallbackWork.length - FALLBACK_CALL_BUDGET);
    if (starved > 0) {
      logger.warn(
        `judge: fallback call budget ${FALLBACK_CALL_BUDGET} spent — ${starved} task(s) never fell back; their pairs stay pending and retry next run`,
      );
    }
  }

  const judged: JudgedPost[] = [];
  const judgedPairs: Record<string, string[]> = {};
  const pendingPairs: Record<string, string[]> = {};
  const skippedPostIds: string[] = [];
  const skippedSeen = new Set<string>();
  for (const [slot, task] of effectiveTasks.entries()) {
    const verdict = slots[slot];
    if (verdict !== undefined) {
      judged.push({
        post: task.post,
        verdict,
        pairKey: task.pairKey,
        ...(suppliedTasks ? { surfaces: task.surfaces } : {}),
      });
      let judgedForPost = judgedPairs[task.post.id];
      if (judgedForPost === undefined) {
        judgedForPost = [];
        judgedPairs[task.post.id] = judgedForPost;
      }
      judgedForPost.push(task.pairKey);
    } else {
      let pendingForPost = pendingPairs[task.post.id];
      if (pendingForPost === undefined) {
        pendingForPost = [];
        pendingPairs[task.post.id] = pendingForPost;
      }
      pendingForPost.push(task.pairKey);
      if (!skippedSeen.has(task.post.id)) {
        skippedSeen.add(task.post.id);
        skippedPostIds.push(task.post.id);
      }
    }
  }
  return { judged, skippedPostIds, judgedPairs, pendingPairs, outcomes: readTickOutcomes(state) };
}
