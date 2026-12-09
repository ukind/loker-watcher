/**
 * Per-surface judge tasks (design 2026-12-09, D1/D2/D5): the pure resolver
 * that joins each post's surface stamps to the raw config surfaces and
 * emits one judge task per distinct effective keyword pair. Stamps stay
 * bare {type, value}; the config is the authority. A declared non-empty
 * surface list replaces the global list per key; an absent or empty list
 * falls back to the global list for that key only.
 *
 * pairKey is the exact JSON text of [keywords, negativeKeywords] — no
 * sorting, no normalization in this feature — so a keyword edit produces a
 * new key and re-judges naturally. The judge groups tasks by pairKey before
 * slicing; seen-state records done pairKeys per post (Slice 2).
 */
import type { Surface } from "./config-file.js";
import type { Post } from "./types.js";

/** One effective keyword pair: the relevance list plus the veto list. */
export interface KeywordPair {
  readonly keywords: readonly string[];
  readonly negativeKeywords: readonly string[];
}

/** One post judged under one effective pair, with every configured surface
 *  whose stamp resolved to that pair (the verdict's sharing surfaces). */
export interface JudgeTask {
  readonly post: Post;
  readonly keywords: readonly string[];
  readonly negativeKeywords: readonly string[];
  /** Configured stamps that resolved to this task's pair. Empty for
   *  unstamped posts and posts whose stamps left the config. */
  readonly surfaces: readonly Surface[];
  /** Exact-JSON identity of the pair (see module doc). */
  readonly pairKey: string;
}

/** The pair identity recorded in seen-state: exact JSON, order preserved. */
export function pairKey(pair: KeywordPair): string {
  return JSON.stringify([pair.keywords, pair.negativeKeywords]);
}

function surfaceKey(surface: Surface): string {
  return `${surface.type}|${surface.value}`;
}

/** Effective pair for one configured surface: per-key fallback to global. */
function effectivePair(configured: Surface | undefined, globalPair: KeywordPair): KeywordPair {
  if (configured === undefined) {
    return globalPair;
  }
  return {
    keywords:
      configured.keywords !== undefined && configured.keywords.length > 0
        ? configured.keywords
        : globalPair.keywords,
    negativeKeywords:
      configured.negativeKeywords !== undefined && configured.negativeKeywords.length > 0
        ? configured.negativeKeywords
        : globalPair.negativeKeywords,
  };
}

/**
 * Emit one task per post per distinct effective pair, in stamp order.
 * Duplicate configured surfaces resolve first-wins (the first entry's
 * lists). Unstamped posts and posts whose stamps name no configured
 * surface resolve to the global pair with no sharing surfaces.
 */
export function resolveJudgeTasks(
  posts: readonly Post[],
  surfaces: readonly Surface[],
  globalPair: KeywordPair,
): JudgeTask[] {
  const configuredByKey = new Map<string, Surface>();
  for (const surface of surfaces) {
    const key = surfaceKey(surface);
    if (!configuredByKey.has(key)) {
      configuredByKey.set(key, surface);
    }
  }
  const tasks: JudgeTask[] = [];
  for (const post of posts) {
    const groups = new Map<string, { pair: KeywordPair; surfaces: Surface[] }>();
    const stamps = post.surfaces ?? [];
    if (stamps.length === 0) {
      groups.set(pairKey(globalPair), { pair: globalPair, surfaces: [] });
    }
    for (const stamp of stamps) {
      const configured = configuredByKey.get(surfaceKey(stamp));
      const pair = effectivePair(configured, globalPair);
      const key = pairKey(pair);
      let group = groups.get(key);
      if (group === undefined) {
        group = { pair, surfaces: [] };
        groups.set(key, group);
      }
      if (
        configured !== undefined &&
        !group.surfaces.some((surface) => surfaceKey(surface) === surfaceKey(stamp))
      ) {
        group.surfaces.push(stamp);
      }
    }
    for (const [key, group] of groups) {
      tasks.push({
        post,
        keywords: group.pair.keywords,
        negativeKeywords: group.pair.negativeKeywords,
        surfaces: group.surfaces,
        pairKey: key,
      });
    }
  }
  return tasks;
}

/**
 * Drop tasks already judged in an earlier run. A post with a judgedPairs
 * record is pending only for pairs with no record. A legacy seen post (in
 * seenPostIds, no judgedPairs record — every pre-v3 id) counts as done for
 * the global pair only; custom pairs stay pending. A post with no record
 * and no seen entry keeps every task.
 */
export function pendingJudgeTasks(
  tasks: readonly JudgeTask[],
  seenPostIds: Readonly<Record<string, string>>,
  judgedPairs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  globalPairKey: string,
): JudgeTask[] {
  return tasks.filter((task) => {
    const record = judgedPairs[task.post.id];
    if (record !== undefined) {
      return record[task.pairKey] === undefined;
    }
    if (seenPostIds[task.post.id] !== undefined) {
      return task.pairKey !== globalPairKey;
    }
    return true;
  });
}
