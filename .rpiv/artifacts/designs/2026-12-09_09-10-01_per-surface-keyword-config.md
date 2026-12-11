---
date: 2026-12-09T09:10:01+0700
author: Yogiswara Utama
commit: 716f9d5
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Per-surface keyword config for the judge"
tags: [design, judge, config, surfaces, keywords, state]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-09_09-05-45_per-surface-keyword-config.md
last_updated: 2026-12-09T09:10:01+0700
last_updated_by: Yogiswara Utama
---

# Design: Per-surface keyword config for the judge

## Summary

Each `watcher.config.json` surface entry gains optional `keywords` and
`negativeKeywords` lists. A pure resolver turns each post and its surface
stamps into one judge task per distinct effective list pair. The judge frame
groups tasks by pair before slicing, so one rotation state, one health
flush, and both drain-then-throw points serve all groups.

## Requirements

- A surface entry accepts optional `keywords` and `negativeKeywords` arrays.
- Validation errors name the file, the surface (`type` + `value`), and the key.
- An omitted or empty surface list falls back to the matching top-level list,
  independently per key. A declared non-empty list replaces the global list.
- The judge scores a post against the effective lists of each collecting
  surface, keyed on the existing `Post.surfaces` stamp.
- A multi-surface post is judged once per distinct effective list.
- It lands in a surface digest only when that surface verdict is relevant.
- Each bulk LLM call carries exactly one keyword pair.
- A post with no stamp is judged against the top-level lists.
- A partially judged post retries only the missing list on the next run.
- `watcher.config.json` gives the two design LinkedIn surfaces their own
  list in this change (Slice 1), so design posts stop dropping.

## Current State Analysis

### Key Discoveries

- `src/config-file.ts:16-19` — `Surface` union carries only `{type, value}`.
  `readSurfaces` at `src/config-file.ts:180-220` pushes bare entries, so a
  surface list today loads and is silently discarded.
- `src/config-file.ts:158-179` — `readStringArray` validates string lists and
  throws with file path and key. `readNegativeKeywords` at
  `src/config-file.ts:372-379` maps absent to `[]` — that aliasing must not
  be reused for surface lists, because absent must fall back to global.
- `src/types.ts:28` — `Post.surfaces` stamps carry `{type, value}` only.
  `src/pipeline-helpers.ts:44-56` merges duplicate stamps on `type|value`.
- `src/judge.ts:165-176` — `judgePosts` takes 11 positional inputs.
  `negativeKeywords` tail-appends as input 11 with default `[]`. The doc
  comment at `src/judge.ts:154-163` records the tail-append rule.
- `src/judge.ts:178-190` — one `RotationState` per frame: cooldowns, dial,
  ceilings, health marks, probe set, outcome ledger, shared 180s wait budget.
- `src/judge.ts:192-195` — blind `BATCH_SIZE` (10) slicing. Slots size to
  `candidates.length` at `src/judge.ts:251`. Fallback items hold `{post, slot}`
  at `src/judge.ts:252`. Assembly zips slots to candidates at
  `src/judge.ts:340-351`.
- `src/judge.ts:287-334` — fallback budget claims run in input order. The
  starved warning counts items. Grouped claiming starves the tail group whole.
- `src/judge-prompts.ts:22-29` — `systemMessage` renders one pair per call.
  The veto sentence appears only when negatives are non-empty.
- `src/judge-dispatch.ts:302,402` — `judgeBatch` and `judgePost` already take
  a trailing pair. No signature change is needed there.
- `src/index.ts:446-458` — sole production caller passes the global pair.
  Test call sites total 41 (29 in `tests/judge.test.ts`, 12 in
  `tests/judge-rotation.test.ts`).
- `src/index.ts:466-469` — relevant verdicts flatten to bare `Post[]`.
  `src/email.ts:89-116` then places a post in every digest whose surface
  appears in its stamps, with no break.
- `src/index.ts:464` — one health flush per run consumes one frame outcome.
- `src/index.ts:481-540` — notify-before-persist on both paths (Gate 2 and
  match path). `persistJudged` at `src/index.ts:556-566` stamps every judged
  id as seen via `saveState`.
- `src/state.ts:23-26` — `AppState.version` + `seenPostIds` id-to-ISO map,
  current version 2. `migrateState` at `src/state.ts:57-102` branches on
  version with injected-clock migration. `pruneState` at
  `src/state.ts:115-133` drops entries older than the recency window.
  `diffNew` at `src/state.ts:207` and `diffNewIds` at `src/state.ts:217`
  filter by post id only. `saveState` at `src/state.ts:282-309` writes only
  when a fresh id exists.
- `src/state.ts:160-190` — `readSeenIdSet` returns `seenPostIds` keys for the
  PC walk seen-stop. Its contract requires real post ids as keys.
- `scripts/probe-judge.ts:145` — the probe measures
  `buildBulkMessages(ten, config.keywords)`, positive-only global prompt.
- Live `state/seen-posts.json` is version 2 (84k+ lines).
- Live `watcher.config.json`: 28 surfaces, global frontend list, no design
  terms. LinkedIn surfaces `graphic indonesia` and `design jakarta` collect
  design posts that the global criterion must reject (see Developer Context).

Patterns to follow: tail-append with default (`src/judge.ts:176`), conditional
spread under `exactOptionalPropertyTypes` (`src/pipeline-helpers.ts:53`),
slot-indexed pool outcomes (`src/judge.ts:218-231`), pure helpers outside the
entry module (`src/pipeline-helpers.ts:29-53`), first-wins duplicate collapse
(`src/email.ts:96-99`), version-branch migration with injected clock
(`src/state.ts:57-102`), hand-written byte-identical prompt literal
(`tests/judge.test.ts:623-633`).

## Scope

### Building

- Inline surface list keys with validation and surface-context errors.
- Effective-list resolver as a new pure module (`src/judge-tasks.ts`).
- Per-task judging inside one frame (12th tail-append input, group-before-slice).
- Per-verdict digest routing in `src/email.ts` and `src/index.ts`.
- Version 3 seen-state: parallel `judgedPairs` beside `seenPostIds`.
- Stats units: matches count distinct posts; skipped counts pending pairs.
- `watcher.config.json`: design keyword list on the two design LinkedIn
  surfaces (Slice 1).
- Operator docs rows for the new surface keys and the v3 rollback note.

### Not Building

- Per-surface `candidateTerms`; it stays global.
- Any PC LinkedIn leg change; it reads `surface.value` only.
- Lists on `Post.surfaces` stamps or `ResolvedSurface`.
- A mixed-pair prompt or a bulk verdict-format change.
- An options-object signature for `judgePosts`.
- Probe prompt changes; the probe keeps the global positive-only prompt.
- Deleting `candidateTerms` (separate follow-up, out of scope).

## Decisions

### D1: Judge entry — 12th tail-append input

Ambiguity: how do per-post tasks enter `judgePosts`? Explored: Option 1
(single-frame tasks, solutions recommendation), Option 2 (per-group calls,
rejected — resets rotation state per group), Option 3 (options object,
rejected — rewrites 42 call sites, weak precedent).
Decision: add an optional 12th trailing `tasks` input. Blank means one
global-pair task per candidate from inputs 3/11 — today's behavior exactly.
Evidence: tail-append precedent at `src/judge.ts:176` and
`src/judge-dispatch.ts:302,402`; all 41 test call sites stay valid.

### D2: Resolver home — new pure module

Decision: the resolver lives in new `src/judge-tasks.ts`, not inline in
`src/index.ts`. It exports the task type, the pair-key helper, and the
resolver. Evidence: pure-helper precedent `src/pipeline-helpers.ts:29-53`
(N075 moved pure helpers out of the entry module). Directional confirm,
followed after advisor review.

### D3: Duplicate surfaces — first entry wins in the resolver map

Decision: when two configured surfaces share `type|value` but carry different
lists, the first entry supplies the lists. The existing load warning at
`src/config-file.ts:242-258` still fires. Evidence: first-wins collapse at
`src/email.ts:96-99`. Directional confirm, followed after advisor review.

### D4: Group order — first-appearance

Decision: pair groups form in first-appearance order over the candidate task
sequence (post input order, then stamp order). Fallback claims follow that
group order, so the last group can starve whole under the 40-call cap; the
starved warning must count tasks (pending pairs), not posts. Evidence:
slot-indexed input-order assembly at `src/judge.ts:218-231`.
Directional confirm, followed after advisor review.

### D5: Seen-state — parallel `judgedPairs` map, schema version 3

Ambiguity: how does state record "list A judged, list B pending" against the
id-only map at `src/state.ts:23-25`? Explored: (A) parallel done-pairs map,
(B) pending-pairs-only with funnel re-admission of seen posts, (C) composite
seen keys (breaks `readSeenIdSet` at `src/state.ts:160-190` and
`diffNewIds`). Decision: option A.

- `AppState` gains `judgedPairs: Record<postId, Record<pairKey, ISO>>`.
  `CURRENT_STATE_VERSION` becomes 3.
- `pairKey` is the exact JSON text of `[keywords, negativeKeywords]` — one
  helper in `src/judge-tasks.ts`, no sorting, no normalization in this feature.
  A keyword edit therefore produces a new key and re-judges naturally.
- Migration: version 1 and 2 read as today, `judgedPairs` starts empty.
  Version 3 validates every pair entry (ISO timestamp) and throws naming the
  post id, mirroring the v2 branch at `src/state.ts:93-100`.
- Legacy rule: a post in `seenPostIds` with no `judgedPairs` record counts as
  done for the global pair only. Custom pairs stay pending.
- `seenPostIds` gains an entry when any task for the post is judged, as
  today (`src/state.ts:282-309` gate gains: write also when a new pair record
  lands). `diffNew` and `diffNewIds` stay untouched.
- Candidate selection gains a task-aware filter (resolver side): a recent
  post enters judging when at least one effective pair is not done. Gate 1
  fires when no post carries a pending task.
- Pruning: `pruneState` drops pair records older than the cutoff and drops a
  post's pair record when its `seenPostIds` entry is pruned.
- Persist: only successfully judged (post, pair) tasks record; skipped tasks
  stay pending.

### D6: Count units — posts for matches, pairs for skipped

Decision: `relevantLocated`, `WatcherRun.matches`, and heartbeat matches
count distinct posts with at least one relevant+located verdict. `skipped`
(`HeartbeatStats.skipped`, `WatcherRun.skipped`, judge log line) counts
pending (post, pair) tasks. `stats.judged` counts distinct candidate posts
entering the judge (new plus task-aware re-admitted). The judge log line
adds task and pending-pair counts. Evidence: funnel coherence at
`src/index.ts:381,469` and `src/heartbeat.ts:73-85`.

### D7: Probe — unchanged global positive-only prompt

Decision: `scripts/probe-judge.ts:145` keeps measuring the global
positive-only bulk payload. No probe file changes. Custom list prompt cost
stays unmeasured in this feature; recorded as a known limitation.

### D8: Config values — design lists on the two design surfaces (Slice 1)

Decision: `watcher.config.json` adds `keywords` to the LinkedIn surfaces
`graphic indonesia` and `design jakarta`:
`["graphic designer", "graphic design", "desainer grafis", "ui designer",
"ux designer", "product designer", "visual designer"]`. No surface
`negativeKeywords` key: the global veto applies by per-key fallback. All
other surfaces unchanged. The 28 existing surfaces need no edit to behave
as today.

### D9: Inherited constraints (from solutions artifact, not re-asked)

- Single-frame expansion; one `RotationState` (`src/judge.ts:178-190`), one
  180s wait budget, one health flush (`src/index.ts:464`).
- `candidateTerms` stays global; the PC LinkedIn leg stays untouched.
- Stamps stay bare `{type, value}`; raw config is the resolver authority.
- Dispatch and prompt signatures unchanged; the task pair is forwarded at
  `src/judge.ts` bulk and fallback call sites.
- Notify-before-persist and both drain-then-throw points stay intact.
- Orphan policy stays: unstamped matches and stamped-but-unconfigured
  matches warn with their distinct remedies and skip every email
  (`src/index.ts:510-524`), evaluated per verdict record.

## Architecture

### src/config-file.ts:16-19 — MODIFY

Surface union variants gain optional list keys; `readSurfaces` reads them
presence-aware with file+surface+key errors. Absent and `[]` both attach no
key (conditional spread), so fallback stays distinguishable from a declared
non-empty list.

```typescript
/** One surface to sample. `tag` builds the tag-page URL; `url` is verbatim;
 * `linkedin` stays a valid config value whose raw keyword string the PC
 * fetch leg consumes directly (it never resolves to a URL here). Optional
 * per-surface judge lists: a present non-empty list replaces the top-level
 * pair for that surface's posts; absent or [] falls back per key. */
export type Surface =
  | {
      type: "tag";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    }
  | {
      type: "url";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    }
  | {
      type: "linkedin";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    };
```

Modified tail of readSurfaces loop (replaces the bare push at current src/config-file.ts:220; inserted after the url-validation block, before out.push):

```typescript
    const keywords = readSurfaceList(entry.keywords, "keywords", filePath, type, surfaceValue);
    const negativeKeywords = readSurfaceList(
      entry.negativeKeywords,
      "negativeKeywords",
      filePath,
      type,
      surfaceValue,
    );
    out.push({
      type,
      value: surfaceValue,
      ...(keywords !== undefined ? { keywords } : {}),
      ...(negativeKeywords !== undefined ? { negativeKeywords } : {}),
    });
```

New helper (placed after readSurfaces, before warnDuplicateSurfaces):

```typescript
/**
 * Optional per-surface keyword list: absent or [] -> undefined (the resolver
 * falls back to the top-level list for that key); present -> the validated
 * non-empty strings. Unlike readNegativeKeywords, absence does NOT become
 * [] — an absent surface negative list must never override the global veto.
 * Errors name the file, the surface, and the key.
 */
function readSurfaceList(
  value: unknown,
  key: "keywords" | "negativeKeywords",
  filePath: string,
  type: string,
  surfaceValue: string,
): readonly string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const where = `config: ${filePath} surface ${type} "${surfaceValue}" "${key}"`;
  if (!Array.isArray(value)) {
    throw new Error(`${where} must be an array`);
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`${where} must contain only non-empty strings`);
    }
    out.push(item);
  }
  return out.length > 0 ? out : undefined;
}
```

### src/judge-tasks.ts — NEW

Pure resolver module: `JudgeTask` type (`post`, effective `keywords`,
effective `negativeKeywords`, sharing `surfaces`, `pairKey`), the `pairKey`
helper (exact JSON of `[keywords, negativeKeywords]`), `resolveJudgeTasks`
(stamp-to-config join on `type|value`, per-key fallback, first-wins
duplicates, unstamped/unconfigured stamps resolve to the global pair,
distinct-pair dedupe per post), and `pendingJudgeTasks` (task-aware filter
subtracting done pairs, with the D5 legacy global-pair rule). Zero runtime
imports beyond types.

```typescript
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
```

### watcher.config.json — MODIFY

Design keyword list on `graphic indonesia` and `design jakarta` (D8). No
other entries change.

```json
      {
         "type":"linkedin",
         "value":"graphic indonesia",
         "keywords":[
            "graphic designer",
            "graphic design",
            "desainer grafis",
            "ui designer",
            "ux designer",
            "product designer",
            "visual designer"
         ]
      },
      {
         "type":"linkedin",
         "value":"design jakarta",
         "keywords":[
            "graphic designer",
            "graphic design",
            "desainer grafis",
            "ui designer",
            "ux designer",
            "product designer",
"visual designer"
         ]
      }
```

### src/state.ts:23-26 — MODIFY

`AppState` gains `judgedPairs`; version 3 migration and validation; pruning
of pair records; pair-aware save gate. `diffNew`/`diffNewIds` unchanged.

Module header (lines 1-13 replaced):

```typescript
/**
 * Persistence state management (FRD #6, #8, #9, D6, D7, D8).
 *
 * Persists seen Threads post ids in state/seen-posts.json to deduplicate
 * future runs. Schema v3 (design 2026-12-09 D5): seenPostIds maps every
 * post id to the ISO instant it was first seen, and judgedPairs maps a
 * post id to one ISO instant per judged keyword pair (pair key = exact
 * JSON of [keywords, negativeKeywords], recorded by the judge persist
 * path), so a partially judged post retries only its missing pairs.
 * v1 files (a bare id array) and v2 files (no judgedPairs) migrate on
 * load with judgedPairs empty. Guarantees atomic writes via sibling
 * temp-file + rename. Gated by NEW ids or NEW pair records: the disk
 * write is strictly skipped when there is nothing unseen to add,
 * keeping the state file byte-identical on those runs (FRD #9, D8).
 */
```

Declarations (replace the current interface/version/initial-state block;
`SaveStateResult` unchanged):

```typescript
/**
 * Persistence state schema for loker-watcher (FRD #6, D6-D8).
 * version 3: seenPostIds maps a post id to the ISO instant it was first
 * seen; judgedPairs maps a post id to pairKey -> ISO instant judged.
 * Carries version for forward schema migrations.
 */
export interface AppState {
  version: number;
  seenPostIds: Record<string, string>;
  judgedPairs: Record<string, Record<string, string>>;
}
```

```typescript
export const CURRENT_STATE_VERSION = 3;

/** Return a fresh empty initial state object. */
function createInitialState(): AppState {
  return {
    version: CURRENT_STATE_VERSION,
    seenPostIds: {},
    judgedPairs: {},
  };
}
```

New helpers placed after `toIso`, before `migrateState`; `migrateState`
replaces the current function wholesale (v1/v2 error strings unchanged):

```typescript
/** Validated seenPostIds map (the v2/v3 object shape) or a throw naming the fault. */
function readSeenMap(value: unknown): Record<string, string> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("state: seenPostIds must be an object");
  }
  const seenPostIds: Record<string, string> = {};
  for (const [id, stamp] of Object.entries(value)) {
    if (typeof stamp !== "string" || Number.isNaN(Date.parse(stamp))) {
      throw new Error(`state: invalid seenPostIds entry for post ID "${id}"`);
    }
    seenPostIds[id] = stamp;
  }
  return seenPostIds;
}

/**
 * Validated judgedPairs map (the v3 shape): outer object, one inner
 * object per post id, every pair value a parseable ISO instant. Throws
 * naming the post id (and the pair key for a bad timestamp), mirroring
 * the seenPostIds v2 branch. Pair keys are opaque strings here — this
 * module never parses them.
 */
function readJudgedPairs(value: unknown): Record<string, Record<string, string>> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("state: judgedPairs must be an object");
  }
  const judgedPairs: Record<string, Record<string, string>> = {};
  for (const [id, rawPairs] of Object.entries(value)) {
    if (rawPairs === null || typeof rawPairs !== "object" || Array.isArray(rawPairs)) {
      throw new Error(`state: invalid judgedPairs entry for post ID "${id}"`);
    }
    const pairs: Record<string, string> = {};
    for (const [pairKey, stamp] of Object.entries(rawPairs)) {
      if (typeof stamp !== "string" || Number.isNaN(Date.parse(stamp))) {
        throw new Error(
          `state: invalid judgedPairs entry for post ID "${id}" pair "${pairKey}"`,
        );
      }
      pairs[pairKey] = stamp;
    }
    judgedPairs[id] = pairs;
  }
  return judgedPairs;
}

/**
 * Validate and migrate raw parsed JSON to the current AppState schema.
 * v1 (an id array) migrates to a v3 map with every firstSeenAt stamped
 * at the injected migration moment; v2 (no judgedPairs) migrates with
 * an empty judgedPairs; a valid v3 file round-trips unchanged. Throws
 * when data is corrupted or cannot be safely migrated — every message
 * names the fault.
 */
export function migrateState(raw: unknown, nowMs: number): AppState {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("state: invalid state format, expected an object");
  }

  const record = raw as Record<string, unknown>;
  const version = record.version;

  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new Error(`state: invalid or missing schema version: ${String(version)}`);
  }

  if (version === 1) {
    const rawIds = record.seenPostIds;
    if (!Array.isArray(rawIds)) {
      throw new Error("state: seenPostIds must be an array");
    }

    const seenPostIds: Record<string, string> = {};
    const firstSeenAt = toIso(nowMs);
    for (const item of rawIds) {
      let id: string;
      if (typeof item === "string" && item.length > 0) {
        id = item;
      } else if (typeof item === "number" && Number.isSafeInteger(item)) {
        id = String(item);
      } else {
        throw new Error(`state: invalid post ID in seenPostIds: ${String(item)}`);
      }
      seenPostIds[id] = firstSeenAt;
    }
    return { version: CURRENT_STATE_VERSION, seenPostIds, judgedPairs: {} };
  }

  if (version === 2) {
    return {
      version: CURRENT_STATE_VERSION,
      seenPostIds: readSeenMap(record.seenPostIds),
      judgedPairs: {},
    };
  }

  if (version === 3) {
    return {
      version: CURRENT_STATE_VERSION,
      seenPostIds: readSeenMap(record.seenPostIds),
      judgedPairs: readJudgedPairs(record.judgedPairs),
    };
  }

  throw new Error(`state: unsupported schema version: ${version}`);
}
```

`pruneState` replaces the current function wholesale (no-window identity
return preserved):

```typescript
/**
 * Drop seen entries strictly older than the recency window (D6): an entry
 * survives when its firstSeenAt is at or after now - recencyHours. An
 * undefined, non-finite, or non-positive window keeps everything — a caller
 * without a window never loses data to pruning. judgedPairs rides the
 * same cutoff (design 2026-12-09 D5): a pair record drops whole when its
 * seen entry is pruned (or was never seen), aged pairs drop from a
 * surviving record, and a record emptied that way drops too — an empty
 * record would disable the legacy global-pair rule in pendingJudgeTasks.
 */
export function pruneState(
  state: AppState,
  recencyHours: number | undefined,
  nowMs: number,
): AppState {
  if (recencyHours === undefined || !Number.isFinite(recencyHours) || recencyHours <= 0) {
    return state;
  }
  const cutoff = nowMs - recencyHours * 3_600_000;
  const seenPostIds: Record<string, string> = {};
  const keptIds = new Set<string>();
  for (const [id, firstSeenAt] of Object.entries(state.seenPostIds)) {
    const seenAtMs = Date.parse(firstSeenAt);
    if (Number.isFinite(seenAtMs) && seenAtMs >= cutoff) {
      seenPostIds[id] = firstSeenAt;
      keptIds.add(id);
    }
  }
  const judgedPairs: Record<string, Record<string, string>> = {};
  for (const [id, pairs] of Object.entries(state.judgedPairs)) {
    if (!keptIds.has(id)) {
      continue;
    }
    const kept: Record<string, string> = {};
    for (const [pairKey, judgedAt] of Object.entries(pairs)) {
      const judgedAtMs = Date.parse(judgedAt);
      if (Number.isFinite(judgedAtMs) && judgedAtMs >= cutoff) {
        kept[pairKey] = judgedAt;
      }
    }
    if (Object.keys(kept).length > 0) {
      judgedPairs[id] = kept;
    }
  }
  return { version: state.version, seenPostIds, judgedPairs };
}
```

`loadState` doc only: "Returns the empty v2 state" becomes "Returns the
empty v3 state"; body unchanged.

`saveState` replaces the current function wholesale (5th optional trailing
input; `writeStateAtomic` call and gate shape preserved):

```typescript
/**
 * Save new post IDs and (optionally) newly judged keyword pairs to the
 * state file (FRD #6, #9, D6-D8, design 2026-12-09 D5).
 *
 * Fresh ids are stamped with the injected clock (firstSeenAt) and merged
 * into the v3 map. Pairs in `newPairs` (post id -> pair keys judged this
 * run) land beside the ids: already-recorded pairs are skipped, landing
 * pairs stamp at `nowMs`, and a landing pair on an unseen post also
 * stamps its firstSeenAt — a judged pair implies a judged post, and
 * existing firstSeenAt stamps never move. GATED: writes to disk only
 * when a fresh id OR a landing pair exists; an empty, all-seen, and
 * all-recorded call performs NO disk write. `addedCount` counts fresh
 * ids from `newIds` only, as before.
 */
export async function saveState(
  currentState: AppState,
  newIds: readonly string[],
  filePath: string = STATE_PATH,
  nowMs: number = Date.now(),
  newPairs?: Readonly<Record<string, readonly string[]>>,
): Promise<SaveStateResult> {
  const freshIds = diffNewIds(currentState, newIds);

  // Landing pairs per post: named pair keys with no record yet, deduped.
  // Only landing pairs (beside fresh ids) open the write gate.
  const landingPairs: Record<string, string[]> = {};
  if (newPairs !== undefined) {
    for (const [postId, pairKeys] of Object.entries(newPairs)) {
      const recorded = currentState.judgedPairs[postId];
      const landing: string[] = [];
      for (const pairKey of pairKeys) {
        if (recorded?.[pairKey] === undefined && !landing.includes(pairKey)) {
          landing.push(pairKey);
        }
      }
      if (landing.length > 0) {
        landingPairs[postId] = landing;
      }
    }
  }

  if (freshIds.length === 0 && Object.keys(landingPairs).length === 0) {
    return {
      saved: false,
      state: currentState,
      addedCount: 0,
    };
  }

  const seenPostIds: Record<string, string> = { ...currentState.seenPostIds };
  const judgedPairs: Record<string, Record<string, string>> = {};
  for (const [postId, pairs] of Object.entries(currentState.judgedPairs)) {
    judgedPairs[postId] = { ...pairs };
  }
  const firstSeenAt = toIso(nowMs);
  for (const id of freshIds) {
    seenPostIds[id] = firstSeenAt;
  }
  for (const [postId, pairKeys] of Object.entries(landingPairs)) {
    if (seenPostIds[postId] === undefined) {
      seenPostIds[postId] = firstSeenAt;
    }
    const pairs = (judgedPairs[postId] ??= {});
    for (const pairKey of pairKeys) {
      pairs[pairKey] = firstSeenAt;
    }
  }
  const nextState: AppState = { version: CURRENT_STATE_VERSION, seenPostIds, judgedPairs };

  await writeStateAtomic(nextState, filePath, nowMs);

  return {
    saved: true,
    state: nextState,
    addedCount: freshIds.length,
  };
}
```

### src/judge.ts:165-176 — MODIFY

12th optional `tasks` input; group tasks by `pairKey` before slicing;
per-task slots and fallback items carrying the task pair; `JudgedPost`
records sharing surfaces; result gains per-task done/pending pair records
beside legacy `skippedPostIds` (distinct posts with a pending task).

Import edits (existing lines):

```typescript
import type { ReasoningEffort, Surface } from "./config-file.js";
import { type BatchOutcome, exhaustionRecord } from "./judge-shared.js";
import { type JudgeTask, pairKey } from "./judge-tasks.js";
```

Interfaces (replace the current `JudgedPost` + `JudgeBatchResult`):

```typescript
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
```

Doc paragraph added before the closing `*/` of the `judgePosts` doc,
plus two sentence replacements in the existing doc ("Both result lists
come out in candidate input order." -> "Both result lists come out in
task-sequence order (candidate order on the blank path)."; "the cursor
claims work in input order, so budget exhaustion starves the tail" ->
"the cursor claims work in batch order (group first-appearance, then
within-group order), so budget exhaustion starves the tail group whole
(D4)"):

```typescript
 * Per-task judging (design 2026-12-09, D1/D4): the optional 12th `tasks`
 * input carries one task per (post, distinct effective pair). Tasks group
 * by pairKey in first-appearance order BEFORE slicing, so every bulk call
 * carries exactly one pair and the fallback forwards the TASK pair —
 * never inputs 3/11. Blank (undefined or empty) synthesizes one
 * global-pair task per candidate: today's behavior exactly. One rotation
 * state, one pool per phase, and both drain-then-throw points serve
 * every group.
```

Signature (replaces the current 11-input signature):

```typescript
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
): Promise<JudgeBatchResult> {
```

Effective tasks + grouping (replaces the batches block at current
src/judge.ts:192-195, inserted after state creation):

```typescript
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
```

Bulk worker (replaces the worker body at current src/judge.ts:218-231;
the width block at :205-214 stays unchanged):

```typescript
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
```

Reassembly walk (replaces current src/judge.ts:251-282):

```typescript
  const slots: Array<JudgeVerdict | undefined> = Array.from({ length: effectiveTasks.length });
  const fallbackWork: Array<{ task: JudgeTask; slot: number }> = [];
  for (const [index, batch] of batches.entries()) {
    const outcome = outcomes[index];
    if (outcome === undefined) continue;
    if (outcome.status !== "answered") {
      // unanswered (deferred: spent backoff, non-retryable status, or
      // transport error). The exhausted arm cannot appear here — it is
      // thrown after the bulk join above — but the union keeps it typed.
      console.warn(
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
```

Fallback worker pair forward (replaces the `judgePost` call + warn
inside the current src/judge.ts:287-334 fallback pool; budget,
exhaustion flag, and runPool shape unchanged, pool comment updated to
batch/group claim order):

```typescript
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
          console.warn(`judge: skipped post ${item.task.post.id} after bulk miss and retry`);
        }
```

Starved warning (replaces current src/judge.ts:330-334; counts tasks
per D4, not posts):

```typescript
    const starved = Math.max(0, fallbackWork.length - FALLBACK_CALL_BUDGET);
    if (starved > 0) {
      console.warn(
        `judge: fallback call budget ${FALLBACK_CALL_BUDGET} spent — ${starved} task(s) never fell back; their pairs stay pending and retry next run`,
      );
    }
```

Assembly + return (replaces current src/judge.ts:340-352):

```typescript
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
      (judgedPairs[task.post.id] ??= []).push(task.pairKey);
    } else {
      (pendingPairs[task.post.id] ??= []).push(task.pairKey);
      if (!skippedSeen.has(task.post.id)) {
        skippedSeen.add(task.post.id);
        skippedPostIds.push(task.post.id);
      }
    }
  }
  return { judged, skippedPostIds, judgedPairs, pendingPairs, outcomes: readTickOutcomes(state) };
```

### src/email.ts:89-116 — MODIFY

`groupMatchesBySurface` consumes verdict records (`{post, surfaces}`)
instead of bare posts deriving groups from stamps. Config-order groups,
duplicate collapse, and orphan return (Post[]) keep today's shape. A
record without surfaces falls back to the post stamps (legacy JudgedPost
records on the blank path).

```typescript
/** One relevant verdict to route into surface digests: the post plus the
 *  configured surfaces sharing its judged pair. `surfaces` is absent only
 *  on legacy blank-path records — placement then falls back to the post's
 *  own stamps, today's behavior. Module-private like SurfaceGroup:
 *  callers pass JudgedPost records structurally (knip). */
interface MatchRecord {
  post: Post;
  surfaces?: readonly Surface[];
}

/** One surface share of the matches (email-per-surface, D6). */
interface SurfaceGroup {
  surface: Surface;
  posts: Post[];
}

/**
 * Group relevant verdict records per configured surface, in the same order
 * as the surfaces argument (D6). A record rides every group whose surface
 * appears in its sharing surfaces (or, when absent, in the post's stamps)
 * — once per group, never twice (FR5, at both the stamp and the record
 * level). Duplicate configured surfaces collapse to one group (D7).
 * Records whose surfaces name no configured surface — and unstamped
 * posts — return their post as an orphan: the caller warns per D9 and
 * skips it from every email. A post placed by ANY record is never an
 * orphan (a second verdict from a stale stamp stays silent — the post
 * did reach an email), and orphans dedupe by post id: one warn per post.
 */
export function groupMatchesBySurface(
  matches: readonly MatchRecord[],
  surfaces: readonly Surface[],
): { groups: SurfaceGroup[]; orphans: Post[] } {
  const groups: SurfaceGroup[] = [];
  const seen = new Set<string>();
  for (const surface of surfaces) {
    const key = `${surface.type}|${surface.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push({ surface, posts: [] });
  }
  const placedIds = new Set<string>();
  const orphans: Post[] = [];
  const orphanSeen = new Set<string>();
  for (const record of matches) {
    const post = record.post;
    const stamped = record.surfaces ?? post.surfaces ?? [];
    let placed = false;
    for (const group of groups) {
      const shares = stamped.some(
        (stamp) => stamp.type === group.surface.type && stamp.value === group.surface.value,
      );
      if (shares) {
        if (!group.posts.some((placedPost) => placedPost.id === post.id)) {
          group.posts.push(post);
        }
        placed = true;
      }
    }
    if (placed) {
      placedIds.add(post.id);
    } else if (!orphanSeen.has(post.id)) {
      orphanSeen.add(post.id);
      orphans.push(post);
    }
  }
  return { groups, orphans: orphans.filter((post) => !placedIds.has(post.id)) };
}
```

### src/index.ts:446-565 — MODIFY

Resolver output passes as the 12th input; task-aware candidate selection;
matches and stats per D6; per-verdict orphan warnings (unchanged loop over
Post[] orphans — now guaranteed truthful: every orphan post was placed by
no record); `persistJudged` records done pairs and seen ids through the
pair-aware save.

Import edits (existing lines):

```typescript
import { isRotationExhausted } from "./judge-rotation.js";
import { pairKey, pendingJudgeTasks, resolveJudgeTasks } from "./judge-tasks.js";
import { type JudgedPost, judgePosts, resolveJudgeConfig } from "./judge.js";
```

```typescript
import { type AppState, loadState, saveState } from "./state.js";
```

(diffNew import removed: its only use was candidate selection, replaced
below.)

Module header Persistence paragraph replaces current lines 21-26:

```typescript
 * Persistence (D7/D8): EVERY judged post id is persisted — including
 * zero-match runs — so no judged post is fed to the LLM twice for a pair
 * it already ran. Skipped pairs stay pending and retry next run; a post
 * seen under one pair re-enters judging for a pair it has not run. A run
 * whose LLM_ACCOUNTS pool is exhausted throws the tagged
 * RotationExhausted error: the alarm email is best-effort and the run
 * exits 1 (state was never reached).
```

runWatcher doc replaces current lines 224-228 (Gate 1 definition):

```typescript
 * One watcher run: the linear funnel with Gate 1 (no pending pair), Gate 2
 * (judged but zero matches), and the match path. Stage awaits carry
 * timeStage timers; persistence (D7/D8) happens on every run that judged
 * posts, ordered after the notification send.
```

WatcherRun doc fields replace:

```typescript
  /** Posts sent to the LLM judge (recency + seen survivors). */
  judged: number;
  /** Posts the judge marked relevant AND located. */
  matches: number;
  /** Posts the judge could not evaluate (they stay unseen). */
  skipped: number;
```

with:

```typescript
  /** Distinct candidate posts sent to the judge (new posts plus seen posts carrying a pending pair). */
  judged: number;
  /** Distinct posts with at least one relevant+located verdict. */
  matches: number;
  /** Pending (post, pair) tasks the judge could not evaluate; they retry next run. */
  skipped: number;
```

Health-hoist comment replaces current lines 337-340 (the
"nothing-unseen (Gate-1) tick" shorthand):

```typescript
  // stable indexing. The hoist moves a malformed-LLM_ACCOUNTS failure
  // EARLIER: on a no-pending-pair (Gate-1) tick this flips exit 0 (with a
  // heartbeat) into exit 1 before it — a recorded, accepted trade.
```

Parked-run comment replaces current lines 356-358 (the
"nothing-unseen tick" shorthand):

```typescript
  // no state read, no heartbeat, no state write. The Gate-1 return shape keeps
  // the parked tick indistinguishable from a no-pending-pair tick to callers.
```

Candidate selection replaces the current block (`const newPosts =
diffNew(state, recent); stats.judged = newPosts.length; if
(newPosts.length === 0) {` plus its Gate-1 heartbeat `newPosts` arg and
the `state: ${newPosts.length} unseen post(s)` log):

```typescript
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
  if (candidatePosts.length === 0) {
    // Gate 1 (no pending pair): nothing was judged, so nothing persists —
    // the state file stays byte-identical. The heartbeat still runs (timed).
    const { durationMs: notifyMs } = await timeStage(() =>
      heartbeat(stats, recent, candidatePosts, config.candidateTerms, env, now, deps.transport),
    );
    console.log(`timing: notify ${notifyMs}ms`);
    console.log("no new matches");
    return { judged: 0, matches: 0, skipped: 0, saved: false };
  }
  console.log(
    `state: ${candidatePosts.length} candidate post(s) (${pendingTasks.length} pending pair(s))`,
  );
```

All-down skip comment + return/log replaces the current comment ("ids
stay unseen"), the `${newPosts.length} post(s) stay unseen` log, and
`skipped: newPosts.length`:

```typescript
  // The all-down skip (D7): zero survivors on a trustworthy verdict — no
  // judge calls, pending pairs stay pending, the episode alarm fires at
  // most once, and the run resolves exit-0 green. A degraded check never
  // skips: an unfiltered run is the contract (the checker warned once
  // already).
```

```typescript
    console.log(
      `availability: skipping the judge stage — every account refused, ${pendingTasks.length} pending pair(s) stay pending`,
    );
```

```typescript
    return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
```

Judge call passes pendingTasks as the 12th input (replaces `newPosts,`
first arg and adds trailing arg):

```typescript
    return judgePosts(
      candidatePosts,
      judgeAccounts,
      config.keywords,
      deps.fetchFn,
      config.reasoningEffort,
      ceilings,
      now,
      sleepFn,
      health.marks,
      blocked,
      config.negativeKeywords,
      pendingTasks,
    );
```

Post-judge assembly replaces the current matches/stats/log block:

```typescript
  const { judged, judgedPairs, pendingPairs } = judgeOutcome;
  const relevantRecords = judged.filter((j) => j.verdict.relevant && j.verdict.locationOk);
  // D6 count units: matches count distinct posts with a relevant+located
  // verdict; skipped counts pending (post, pair) tasks, not posts.
  const matches: Post[] = [];
  const matchSeen = new Set<string>();
  for (const record of relevantRecords) {
    if (!matchSeen.has(record.post.id)) {
      matchSeen.add(record.post.id);
      matches.push(record.post);
    }
  }
  const pendingPairCount = Object.values(pendingPairs).reduce(
    (count, pairs) => count + pairs.length,
    0,
  );
  stats.relevantLocated = matches.length;
  stats.skipped = pendingPairCount;
  console.log(
    `judge: ${candidatePosts.length} candidate(s) judged, ${pendingTasks.length} task(s), ${matches.length} relevant+located, skipped: ${pendingPairCount} pending pair(s)`,
  );
```

Gate 2 comment + heartbeat/persist/return replace (comment fixes the
stale "never feeds the same posts / skipped ids stay unseen" wording):

```typescript
    // Gate 2 (D7/D8): the run JUDGED these posts even though none matched.
    // Persist every judged id and pair — heartbeat first, then state,
    // mirroring the notification-before-persistence convention — so the
    // next run never re-feeds a pair that already ran. Skipped pairs stay
    // pending and retry next run (D3/D5).
    const { durationMs: notifyMs } = await timeStage(() =>
      heartbeat(stats, recent, candidatePosts, config.candidateTerms, env, now, deps.transport),
    );
    console.log(`timing: notify ${notifyMs}ms`);
    const saved = await persistJudged(state, judged, judgedPairs, statePath, now());
    console.log("no new matches");
    return {
      judged: candidatePosts.length,
      matches: 0,
      skipped: pendingPairCount,
      saved,
    };
```

Match-path notify replaces `groupMatchesBySurface(matches,
notifySurfaces)` with `groupMatchesBySurface(relevantRecords,
notifySurfaces)`; the orphan warn loop below it is unchanged (orphans are
Post[]; unstamped vs stamped-but-unconfigured branches read
`orphan.surfaces`, D9). Final persist/return replace:

```typescript
  const saved = await persistJudged(state, judged, judgedPairs, statePath, now());
  return {
    judged: candidatePosts.length,
    matches: matches.length,
    skipped: pendingPairCount,
    saved,
  };
```

persistJudged replaces current function wholesale (pair-aware save;
saveState's gate keeps an empty judged list write-free):

```typescript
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
): Promise<boolean> {
  const judgedIds = judged.map((entry) => entry.post.id);
  const result = await saveState(state, judgedIds, filePath, nowMs, judgedPairs);
  console.log(`state: ${result.addedCount} new seen post id(s)`);
  return result.saved;
}
```

### tests/config-file.test.ts — MODIFY

Surface list parse, absent-vs-`[]` fallback shape, malformed list errors
naming file, surface, and key. New block appended after the duplicate
surfaces describe:

```typescript
describe("per-surface keyword lists", () => {
  it("attaches declared non-empty lists to the surface", async () => {
    const surfaces = [
      { type: "tag", value: "hiring", keywords: ["design"] },
      { type: "linkedin", value: "hiring indonesia", negativeKeywords: ["internship"] },
    ];
    const path = await writeConfig({ ...VALID, surfaces });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, surfaces);
  });

  it("attaches no list keys when both lists are absent", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    for (const surface of config.surfaces) {
      assert.equal("keywords" in surface, false);
      assert.equal("negativeKeywords" in surface, false);
    }
  });

  it("attaches no list keys when both lists are empty", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring", keywords: [], negativeKeywords: [] },
        { type: "linkedin", value: "hiring indonesia" },
      ],
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces[0], { type: "tag", value: "hiring" });
  });

  it("rejects a non-array surface keywords list naming surface and key", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "tag", value: "hiring", keywords: "design" }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface tag "hiring" "keywords" must be an array/,
    );
  });

  it("rejects a blank surface negativeKeywords item naming surface and key", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "linkedin", value: "hiring indonesia", negativeKeywords: ["   "] },
      ],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface linkedin "hiring indonesia" "negativeKeywords" must contain only non-empty strings/,
    );
  });

  it("committed config carries the design lists on the design surfaces", async () => {
    const config = await loadWatcherConfig("watcher.config.json");
    const design = ["graphic designer", "graphic design", "desainer grafis", "ui designer", "ux designer", "product designer", "visual designer"];
    for (const value of ["graphic indonesia", "design jakarta"]) {
      const surface = config.surfaces.find((s) => s.value === value);
      assert.deepEqual(surface?.keywords, design);
      assert.equal(surface !== undefined && "negativeKeywords" in surface, false);
    }
  });
});
```

### tests/judge-tasks.test.ts — NEW

Resolver: per-key fallback, distinct-pair dedupe, sharing surfaces,
first-wins duplicates, unstamped and unconfigured stamps, pending filter
with legacy global-pair rule.

```typescript
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Surface } from "../src/config-file.js";
import {
  pairKey,
  pendingJudgeTasks,
  resolveJudgeTasks,
  type KeywordPair,
} from "../src/judge-tasks.js";
import type { Post } from "../src/types.js";

const DESIGN = [
  "graphic designer",
  "graphic design",
  "desainer grafis",
  "ui designer",
  "ux designer",
  "product designer",
  "visual designer",
];

const GLOBAL_PAIR: KeywordPair = {
  keywords: ["frontend", "react"],
  negativeKeywords: ["internship"],
};
const GLOBAL_KEY = pairKey(GLOBAL_PAIR);

const CONFIG_SURFACES: Surface[] = [
  { type: "tag", value: "hiring" },
  { type: "linkedin", value: "design jakarta", keywords: DESIGN },
  { type: "linkedin", value: "graphic indonesia", keywords: DESIGN },
  { type: "url", value: "https://www.threads.com/@hiresflow", negativeKeywords: ["outsourcing"] },
];

function makePost(id: string, surfaces?: Surface[]): Post {
  return {
    id,
    platform: "threads",
    text: `post ${id}`,
    author: "author",
    permalink: `https://www.threads.com/@author/post/${id}`,
    timestamp: "2026-12-09T00:00:00.000Z",
    ...(surfaces !== undefined ? { surfaces } : {}),
  };
}

describe("pairKey", () => {
  it("is the exact JSON of [keywords, negativeKeywords]", () => {
    assert.equal(pairKey({ keywords: ["a", "b"], negativeKeywords: [] }), '[["a","b"],[]]');
  });

  it("keeps term order significant", () => {
    assert.notEqual(
      pairKey({ keywords: ["a", "b"], negativeKeywords: [] }),
      pairKey({ keywords: ["b", "a"], negativeKeywords: [] }),
    );
  });
});

describe("resolveJudgeTasks", () => {
  it("judges an unstamped post against the global pair with no sharing surfaces", () => {
    const tasks = resolveJudgeTasks([makePost("1")], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, GLOBAL_PAIR.keywords);
    assert.deepEqual(tasks[0]?.negativeKeywords, GLOBAL_PAIR.negativeKeywords);
    assert.deepEqual(tasks[0]?.surfaces, []);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
  });

  it("falls back per key: a keywords-only surface keeps the global veto", () => {
    const post = makePost("2", [{ type: "linkedin", value: "design jakarta" }]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, DESIGN);
    assert.deepEqual(tasks[0]?.negativeKeywords, GLOBAL_PAIR.negativeKeywords);
    assert.deepEqual(tasks[0]?.surfaces, [{ type: "linkedin", value: "design jakarta" }]);
  });

  it("falls back per key: a negatives-only surface keeps global keywords", () => {
    const stamp: Surface = { type: "url", value: "https://www.threads.com/@hiresflow" };
    const tasks = resolveJudgeTasks([makePost("3", [stamp])], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, GLOBAL_PAIR.keywords);
    assert.deepEqual(tasks[0]?.negativeKeywords, ["outsourcing"]);
  });

  it("emits one task per distinct pair for a multi-surface post, in stamp order", () => {
    const post = makePost("4", [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta" },
    ]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 2);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
    assert.deepEqual(tasks[0]?.surfaces, [{ type: "tag", value: "hiring" }]);
    assert.deepEqual(tasks[1]?.keywords, DESIGN);
    assert.deepEqual(tasks[1]?.surfaces, [{ type: "linkedin", value: "design jakarta" }]);
  });

  it("merges sharing surfaces when two stamps resolve to the same pair", () => {
    const post = makePost("5", [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "graphic indonesia" },
    ]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.surfaces, [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "graphic indonesia" },
    ]);
  });

  it("resolves an unconfigured stamp to the global pair with no sharing surfaces", () => {
    const post = makePost("6", [{ type: "tag", value: "left-the-config" }]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
    assert.deepEqual(tasks[0]?.surfaces, []);
  });

  it("resolves duplicate configured surfaces first-wins", () => {
    const surfaces: Surface[] = [
      { type: "linkedin", value: "design jakarta", keywords: ["first"] },
      { type: "linkedin", value: "design jakarta", keywords: ["second"] },
    ];
    const post = makePost("7", [{ type: "linkedin", value: "design jakarta" }]);
    const tasks = resolveJudgeTasks([post], surfaces, GLOBAL_PAIR);
    assert.deepEqual(tasks[0]?.keywords, ["first"]);
  });
});

describe("pendingJudgeTasks", () => {
  const designPost = makePost("8", [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "design jakarta" },
  ]);
  const tasks = resolveJudgeTasks([designPost], CONFIG_SURFACES, GLOBAL_PAIR);
  const designKey = pairKey({ keywords: DESIGN, negativeKeywords: GLOBAL_PAIR.negativeKeywords });

  it("keeps every task for a post with no seen record", () => {
    assert.equal(pendingJudgeTasks(tasks, {}, {}, GLOBAL_KEY).length, 2);
  });

  it("drops only the recorded pair for a partially judged post", () => {
    const pending = pendingJudgeTasks(tasks, {}, { "8": { [GLOBAL_KEY]: "2026-12-09T00:00:00.000Z" } }, GLOBAL_KEY);
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, designKey);
  });

  it("treats a legacy seen post as done for the global pair only", () => {
    const pending = pendingJudgeTasks(tasks, { "8": "2026-12-09T00:00:00.000Z" }, {}, GLOBAL_KEY);
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, designKey);
  });

  it("lets the pair record decide when a record exists, even for legacy seen posts", () => {
    const pending = pendingJudgeTasks(
      tasks,
      { "8": "2026-12-09T00:00:00.000Z" },
      { "8": { [designKey]: "2026-12-09T00:00:00.000Z" } },
      GLOBAL_KEY,
    );
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, GLOBAL_KEY);
  });
});
```

### tests/state.test.ts — MODIFY

v1/v2/v3 migration, v3 validation errors, pair pruning, pair-aware save
gate (write on new pair with no new id; no write when nothing lands).

In-place edits first (STATE fixture, v2 round-trip test, pruneState
fixtures, loadState absent expectation, readSeenIdSet seed/literal),
then one appended describe at end of file:

```typescript
const STATE: AppState = {
  version: CURRENT_STATE_VERSION,
  seenPostIds: { "1": iso(NOW - HOUR), "2": iso(NOW - HOUR) },
  judgedPairs: {},
};
```

```typescript
  it("migrates a valid v2 map to v3 with empty judgedPairs", () => {
    const raw = { version: 2, seenPostIds: { a: iso(NOW - 5 * HOUR), b: iso(NOW) } };
    assert.deepEqual(migrateState(raw, NOW), {
      version: CURRENT_STATE_VERSION,
      seenPostIds: { a: iso(NOW - 5 * HOUR), b: iso(NOW) },
      judgedPairs: {},
    });
  });
```

```typescript
    const state: AppState = {
      version: CURRENT_STATE_VERSION,
      seenPostIds: {
        fresh: iso(NOW),
        edge: iso(NOW - 72 * HOUR), // exactly at the cutoff — kept (>= cutoff)
        older: iso(NOW - 72 * HOUR - 1), // one millisecond past — dropped
        ancient: iso(NOW - 30 * 24 * HOUR),
      },
      judgedPairs: {},
    };
```

```typescript
    const state: AppState = {
      version: CURRENT_STATE_VERSION,
      seenPostIds: { a: iso(NOW - 1000 * HOUR) },
      judgedPairs: {},
    };
```

```typescript
    assert.deepEqual(await loadState(path, 72, NOW), {
      version: CURRENT_STATE_VERSION,
      seenPostIds: {},
      judgedPairs: {},
    });
```

```typescript
    const path = await tempStateFile("seen-full.json", {
      version: CURRENT_STATE_VERSION,
      seenPostIds: {
        fresh: iso(NOW),
        ancient: iso(NOW - 1000 * HOUR), // would die under any recency prune
      },
      judgedPairs: {},
    });
```

```typescript
    await saveState({ version: CURRENT_STATE_VERSION, seenPostIds: {}, judgedPairs: {} }, ["a", "b"], path, NOW);
```

Appended at end of file (after the writeStateAtomic describe):

```typescript
describe("judgedPairs (schema v3)", () => {
  // Opaque pair keys: state stores the exact strings the judge-tasks
  // pairKey() produces without parsing or normalizing them.
  const PAIR_A = '[["frontend"],[]]';
  const PAIR_B = '[["design"],["internship"]]';

  describe("migrateState", () => {
    it("migrates a v1 id array with empty judgedPairs", () => {
      const migrated = migrateState({ version: 1, seenPostIds: ["a"] }, NOW);
      assert.deepEqual(migrated, {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { a: iso(NOW) },
        judgedPairs: {},
      });
    });

    it("round-trips a valid v3 file unchanged", () => {
      const raw = {
        version: 3,
        seenPostIds: { a: iso(NOW - HOUR) },
        judgedPairs: { a: { [PAIR_A]: iso(NOW) } },
      };
      assert.deepEqual(migrateState(raw, NOW), raw);
    });

    it("throws when v3 judgedPairs is not an object", () => {
      assert.throws(
        () => migrateState({ version: 3, seenPostIds: {}, judgedPairs: [] }, NOW),
        /judgedPairs must be an object/,
      );
    });

    it("throws when v3 judgedPairs is absent", () => {
      assert.throws(
        () => migrateState({ version: 3, seenPostIds: {} }, NOW),
        /judgedPairs must be an object/,
      );
    });

    it("throws naming the post ID when a per-post pair value is not an object", () => {
      assert.throws(
        () => migrateState({ version: 3, seenPostIds: {}, judgedPairs: { a: PAIR_A } }, NOW),
        /invalid judgedPairs entry for post ID "a"/,
      );
    });

    it("throws naming the post ID and pair key when a pair timestamp is unparseable", () => {
      assert.throws(
        () =>
          migrateState(
            { version: 3, seenPostIds: {}, judgedPairs: { a: { [PAIR_A]: "not-a-date" } } },
            NOW,
          ),
        /invalid judgedPairs entry for post ID "a" pair/,
      );
    });
  });

  describe("pruneState", () => {
    it("drops aged pairs, emptied records, and records whose seen entry is pruned", () => {
      const state: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: {
          fresh: iso(NOW),
          edge: iso(NOW - 72 * HOUR),
          aged: iso(NOW),
          older: iso(NOW - 72 * HOUR - 1),
        },
        judgedPairs: {
          fresh: { [PAIR_A]: iso(NOW), [PAIR_B]: iso(NOW - 100 * HOUR) },
          edge: { [PAIR_A]: iso(NOW - 72 * HOUR) },
          aged: { [PAIR_A]: iso(NOW - 100 * HOUR) },
          older: { [PAIR_A]: iso(NOW) },
          ghost: { [PAIR_A]: iso(NOW) },
        },
      };
      const pruned = pruneState(state, 72, NOW);
      assert.deepEqual(pruned.seenPostIds, {
        fresh: iso(NOW),
        edge: iso(NOW - 72 * HOUR),
        aged: iso(NOW),
      });
      assert.deepEqual(pruned.judgedPairs, {
        fresh: { [PAIR_A]: iso(NOW) },
        edge: { [PAIR_A]: iso(NOW - 72 * HOUR) },
      });
    });

    it("keeps judgedPairs untouched when the window keeps everything", () => {
      const state: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { a: iso(NOW - 1000 * HOUR) },
        judgedPairs: { a: { [PAIR_A]: iso(NOW - 1000 * HOUR) } },
      };
      assert.equal(pruneState(state, undefined, NOW), state);
    });
  });

  describe("saveState pairs", () => {
    it("writes on a landing pair for an already-seen post with no fresh id", async () => {
      const path = await tempStateFile("pairs-land-seen.json");
      const base: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { "1": iso(NOW - HOUR) },
        judgedPairs: {},
      };
      const result = await saveState(base, ["1"], path, NOW, { "1": [PAIR_A] });
      assert.equal(result.saved, true);
      assert.equal(result.addedCount, 0);
      assert.deepEqual(result.state.seenPostIds, { "1": iso(NOW - HOUR) });
      assert.deepEqual(result.state.judgedPairs, { "1": { [PAIR_A]: iso(NOW) } });
      assert.deepEqual((await loadState(path)).judgedPairs, result.state.judgedPairs);
    });

    it("gains a seen entry for a pair-only post", async () => {
      const path = await tempStateFile("pairs-only-post.json");
      const base: AppState = { version: CURRENT_STATE_VERSION, seenPostIds: {}, judgedPairs: {} };
      const result = await saveState(base, [], path, NOW, { "9": [PAIR_A] });
      assert.equal(result.saved, true);
      assert.equal(result.addedCount, 0);
      assert.deepEqual(result.state.seenPostIds, { "9": iso(NOW) });
      assert.deepEqual(result.state.judgedPairs, { "9": { [PAIR_A]: iso(NOW) } });
    });

    it("merges a landing pair beside a recorded pair without restamping it", async () => {
      const path = await tempStateFile("pairs-merge.json");
      const base: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { "1": iso(NOW - HOUR) },
        judgedPairs: { "1": { [PAIR_A]: iso(NOW - HOUR) } },
      };
      const result = await saveState(base, [], path, NOW, { "1": [PAIR_B] });
      assert.equal(result.saved, true);
      assert.deepEqual(result.state.judgedPairs, {
        "1": { [PAIR_A]: iso(NOW - HOUR), [PAIR_B]: iso(NOW) },
      });
    });

    it("skips the disk write byte-identically when every named pair is already recorded", async () => {
      const base: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { "1": iso(NOW - HOUR) },
        judgedPairs: { "1": { [PAIR_A]: iso(NOW - HOUR) } },
      };
      const path = await tempStateFile("pairs-duplicate.json", base);
      const before = await readFile(path, "utf8");
      const result = await saveState(base, ["1"], path, NOW, { "1": [PAIR_A] });
      assert.equal(result.saved, false);
      assert.equal(result.addedCount, 0);
      assert.equal(await readFile(path, "utf8"), before);
    });

    it("ignores an empty per-post pair list (no landing, no write)", async () => {
      const path = await tempStateFile("pairs-empty.json"); // unseeded: no file exists yet
      const result = await saveState(STATE, [], path, NOW, { "1": [] });
      assert.equal(result.saved, false);
      assert.equal(result.addedCount, 0);
      await assert.rejects(() => readFile(path, "utf8"), /ENOENT/); // file never created
    });

    it("preserves recorded pairs on an id-only save", async () => {
      const path = await tempStateFile("pairs-preserved.json");
      const base: AppState = {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { "1": iso(NOW - HOUR) },
        judgedPairs: { "1": { [PAIR_A]: iso(NOW - HOUR) } },
      };
      const result = await saveState(base, ["3"], path, NOW);
      assert.equal(result.saved, true);
      assert.deepEqual(result.state.judgedPairs, { "1": { [PAIR_A]: iso(NOW - HOUR) } });
      assert.deepEqual(result.state.seenPostIds, {
        "1": iso(NOW - HOUR),
        "3": iso(NOW),
      });
    });
  });

  describe("readSeenIdSet", () => {
    it("returns seen ids only — pair keys never enter the set", async () => {
      const path = await tempStateFile("seen-pairs.json", {
        version: CURRENT_STATE_VERSION,
        seenPostIds: { a: iso(NOW) },
        judgedPairs: { a: { [PAIR_A]: iso(NOW) } },
      });
      const ids = await readSeenIdSet(path);
      assert.deepEqual(ids, new Set(["a"]));
    });
  });
});
```

### tests/fetch-linkedin.test.ts — MODIFY

Fixture-only (Slice 2 expansion): the inline `AppState` literal gains the
required `judgedPairs` field so typecheck passes at version 3. No other
change (the written v3 file loads through `readSeenIdSet` unchanged).

```typescript
    await saveState(
      { version: CURRENT_STATE_VERSION, seenPostIds: {}, judgedPairs: {} },
      [1, 2, 3].map((n) => `urn:li:activity:${idAt(n)}`),
      seenPath,
      T0,
    );
```

### tests/judge.test.ts — MODIFY

Blank path byte-identical pins stay; two pairs yield two bulk calls with
per-call system messages; fallback retries with the task pair, never the
frame pair; multi-list post yields distinct verdicts with sharing surfaces.

Import additions (after the judge-rotation import):

```typescript
import type { Surface } from "../src/config-file.js";
import { pairKey, resolveJudgeTasks, type JudgeTask } from "../src/judge-tasks.js";
import type { Post } from "../src/types.js";
```

Appended at end of file:

```typescript
describe("per-surface judge tasks (12th input)", () => {
  const DESIGN_KEYWORDS = ["graphic designer", "graphic design"];
  const DESIGN_PAIR = { keywords: DESIGN_KEYWORDS, negativeKeywords: ["internship"] };
  const GLOBAL_PAIR = { keywords: KEYWORDS, negativeKeywords: ["internship"] };
  const DESIGN_KEY = pairKey(DESIGN_PAIR);
  const GLOBAL_KEY = pairKey(GLOBAL_PAIR);

  function makeTask(
    post: Post,
    pair: { keywords: readonly string[]; negativeKeywords: readonly string[] },
    surfaces: readonly Surface[] = [],
  ): JudgeTask {
    return {
      post,
      keywords: pair.keywords,
      negativeKeywords: pair.negativeKeywords,
      surfaces,
      pairKey: pairKey(pair),
    };
  }

  it("groups tasks by pair: two pairs yield two bulk calls with per-call system messages", async () => {
    const a = bulkPost(id19(1));
    const b = bulkPost(id19(2));
    const c = bulkPost(id19(3));
    const tasks = [makeTask(a, GLOBAL_PAIR), makeTask(b, DESIGN_PAIR), makeTask(c, GLOBAL_PAIR)];
    const systems: string[] = [];
    const mockFetch = fakeFetch((call) => {
      const body = call.json as { messages: Array<{ content: string }> };
      systems.push(body.messages[0]?.content ?? "");
      const ids = [...(body.messages[1]?.content ?? "").matchAll(/id (\d+) by @/g)].map(
        (m) => m[1] ?? "",
      );
      return ok(bulkContent(ids));
    });
    const result = await judgePosts(
      [a, b, c],
      singleAccount,
      KEYWORDS,
      mockFetch,
      "medium",
      new Map(),
      Date.now,
      async () => {},
      new Map(),
      new Map(),
      ["internship"],
      tasks,
    );
    assert.equal(systems.length, 2); // one bulk call per pair group, no fallback
    assert.match(systems[0] ?? "", /"next\.js"/); // first-appearance group = global pair
    assert.doesNotMatch(systems[0] ?? "", /graphic designer/);
    assert.match(systems[1] ?? "", /"graphic designer","graphic design"/);
    assert.doesNotMatch(systems[1] ?? "", /next\.js/);
    assert.deepEqual(result.judged.map((j) => j.post.id), [a.id, b.id, c.id]);
    assert.deepEqual(result.judgedPairs, {
      [a.id]: [GLOBAL_KEY],
      [b.id]: [DESIGN_KEY],
      [c.id]: [GLOBAL_KEY],
    });
    assert.deepEqual(result.pendingPairs, {});
    assert.deepEqual(result.skippedPostIds, []);
  });

  it("falls back with the task pair, never the frame pair (inputs 3/11)", async () => {
    const post = bulkPost(id19(1));
    const tasks = [makeTask(post, DESIGN_PAIR)];
    const systems: string[] = [];
    const mockFetch = fakeFetch((call) => {
      const body = call.json as { messages: Array<{ content: string }> };
      systems.push(body.messages[0]?.content ?? "");
      const isBulk = (body.messages[1]?.content ?? "").includes("Judge each post below");
      return ok(isBulk ? "no verdicts here" : '{"relevant": true, "locationOk": true}');
    });
    const result = await judgePosts(
      [post],
      singleAccount,
      KEYWORDS,
      mockFetch,
      "medium",
      new Map(),
      Date.now,
      async () => {},
      new Map(),
      new Map(),
      ["frame-veto"],
      tasks,
    );
    assert.equal(systems.length, 2); // one bulk + one single-post fallback
    assert.match(systems[1] ?? "", /"graphic designer","graphic design"/);
    assert.match(systems[1] ?? "", /negative keywords: \["internship"\]/);
    assert.doesNotMatch(systems[1] ?? "", /next\.js/); // frame keywords never reach the call
    assert.doesNotMatch(systems[1] ?? "", /frame-veto/); // frame negatives never reach the call
    assert.equal(result.judged[0]?.pairKey, DESIGN_KEY);
    assert.deepEqual(result.judgedPairs, { [post.id]: [DESIGN_KEY] });
    assert.deepEqual(result.pendingPairs, {});
  });

  it("judges a multi-surface post once per distinct pair with sharing surfaces", async () => {
    const post: Post = {
      ...bulkPost(id19(1)),
      surfaces: [
        { type: "tag", value: "hiring" },
        { type: "linkedin", value: "design jakarta" },
      ],
    };
    const configSurfaces: Surface[] = [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
    ];
    const tasks = resolveJudgeTasks([post], configSurfaces, GLOBAL_PAIR);
    const mockFetch = fakeFetch((call) => {
      const body = call.json as { messages: Array<{ content: string }> };
      const system = body.messages[0]?.content ?? "";
      const relevant = system.includes("graphic designer");
      return ok(JSON.stringify({ [post.id]: { relevant, locationOk: true } }));
    });
    const result = await judgePosts(
      [post],
      singleAccount,
      KEYWORDS,
      mockFetch,
      "medium",
      new Map(),
      Date.now,
      async () => {},
      new Map(),
      new Map(),
      ["internship"],
      tasks,
    );
    assert.equal(result.judged.length, 2);
    assert.deepEqual(result.judged.map((j) => j.verdict.relevant), [false, true]);
    assert.deepEqual(result.judged[0]?.surfaces, [{ type: "tag", value: "hiring" }]);
    assert.deepEqual(result.judged[1]?.surfaces, [{ type: "linkedin", value: "design jakarta" }]);
    assert.deepEqual(result.judgedPairs, { [post.id]: [GLOBAL_KEY, DESIGN_KEY] });
    assert.deepEqual(result.pendingPairs, {});
    assert.deepEqual(result.skippedPostIds, []);
  });

  it("records only the deferred pair as pending when one group batch is unanswered", async () => {
    const post: Post = {
      ...bulkPost(id19(1)),
      surfaces: [
        { type: "tag", value: "hiring" },
        { type: "linkedin", value: "design jakarta" },
      ],
    };
    const configSurfaces: Surface[] = [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
    ];
    const tasks = resolveJudgeTasks([post], configSurfaces, GLOBAL_PAIR);
    const mockFetch = fakeFetch((call) => {
      const body = call.json as { messages: Array<{ content: string }> };
      const system = body.messages[0]?.content ?? "";
      if (system.includes("graphic designer")) {
        return new Response("Forbidden", { status: 403 }); // non-retryable: batch defers whole
      }
      return ok(bulkContent([post.id]));
    });
    const result = await judgePosts(
      [post],
      singleAccount,
      KEYWORDS,
      mockFetch,
      "medium",
      new Map(),
      Date.now,
      async () => {},
      new Map(),
      new Map(),
      ["internship"],
      tasks,
    );
    assert.equal(result.judged.length, 1);
    assert.deepEqual(result.judged[0]?.surfaces, [{ type: "tag", value: "hiring" }]);
    assert.deepEqual(result.judgedPairs, { [post.id]: [GLOBAL_KEY] });
    assert.deepEqual(result.pendingPairs, { [post.id]: [DESIGN_KEY] });
    assert.deepEqual(result.skippedPostIds, [post.id]); // legacy: distinct posts with a pending pair
  });

  it("blank tasks: judged entries carry the frame pairKey and omit surfaces", async () => {
    const post = bulkPost(id19(1));
    const mockFetch = fakeFetch(() => ok(bulkContent([post.id])));
    const result = await judgePosts(
      [post],
      singleAccount,
      KEYWORDS,
      mockFetch,
      "medium",
      new Map(),
      Date.now,
      async () => {},
      new Map(),
      new Map(),
      ["internship"],
    );
    assert.equal(result.judged[0]?.pairKey, GLOBAL_KEY);
    assert.equal("surfaces" in (result.judged[0] ?? {}), false);
    assert.deepEqual(result.judgedPairs, { [post.id]: [GLOBAL_KEY] });
    assert.deepEqual(result.pendingPairs, {});
    assert.deepEqual(result.skippedPostIds, []);
  });
});
```

### tests/judge-rotation.test.ts — MODIFY

Multi-group exhaustion throws once; health outcomes flush once.

Import addition:

```typescript
import { pairKey, type JudgeTask } from "../src/judge-tasks.js";
```

Appended at end of file:

```typescript
describe("judgePosts multi-group tasks: one throw, one outcomes flush", () => {
  function taskFor(post: Post, keywords: readonly string[]): JudgeTask {
    const pair = { keywords, negativeKeywords: [] as readonly string[] };
    return {
      post,
      keywords: pair.keywords,
      negativeKeywords: pair.negativeKeywords,
      surfaces: [],
      pairKey: pairKey(pair),
    };
  }

  it("multi-group success returns one outcomes ledger for the whole frame", async () => {
    const a = bulkPost(id19(1));
    const b = bulkPost(id19(2));
    const tasks = [taskFor(a, KEYWORDS), taskFor(b, ["graphic designer"])];
    const mockFetch = fakeFetch((call) => {
      const body = call.json as { messages: Array<{ content: string }> };
      const ids = [...(body.messages[1]?.content ?? "").matchAll(/id (\d+) by @/g)].map(
        (m) => m[1] ?? "",
      );
      return ok(bulkContent(ids));
    });
    const inertSleep = (): Promise<void> => Promise.resolve();
    const result = await judgePosts(
      [a, b],
      twoAccounts(),
      KEYWORDS,
      mockFetch,
      "medium",
      new Map([
        [0, 1],
        [1, 1],
      ]),
      Date.now,
      inertSleep,
      new Map(),
      new Map(),
      [],
      tasks,
    );
    assert.equal(result.judged.length, 2);
    // One flush unit covers both groups: the dial spread lands the two
    // bulk calls on distinct accounts, recorded in the single ledger.
    assert.deepEqual([...result.outcomes.ok].sort((x, y) => x - y), [0, 1]);
    assert.equal(result.outcomes.failed.size, 0);
  });

  it("multi-group exhaustion throws once with the complete pool-ordered record", async () => {
    const a = bulkPost(id19(1));
    const b = bulkPost(id19(2));
    const tasks = [taskFor(a, KEYWORDS), taskFor(b, ["graphic designer"])];
    const mockFetch = fakeFetch(() => new Response("Too Many Requests", { status: 429 }));
    const inertSleep = (): Promise<void> => Promise.resolve();
    let caught: unknown;
    let throws = 0;
    try {
      await judgePosts(
        [a, b],
        twoAccounts(),
        KEYWORDS,
        mockFetch,
        "medium",
        new Map([
          [0, 1],
          [1, 1],
        ]),
        Date.now,
        inertSleep,
        new Map(),
        new Map(),
        [],
        tasks,
      );
    } catch (error) {
      throws += 1;
      caught = error;
    }
    assert.equal(throws, 1);
    assert.ok(isRotationExhausted(caught));
    const failures = (caught as RotationExhausted).failures;
    assert.deepEqual(failures.map((f) => f.account), [1, 2]);
    assert.ok(failures.every((f) => f.reason === "HTTP 429"));
  });
});
```

### tests/index.test.ts — MODIFY

End-to-end: design-keyword LinkedIn surface judges and emails only its own
digest; two-run partial land re-judges the missing list only and does not
re-email the landed list; stats units per D6.

Slice 2 fixture-only edits, retained merged by Slice 4: the required
`judgedPairs` field and version 3 break typed seeds and one
stored-version pin, so the minimal fixes land with Slice 2 —

```typescript
import { CURRENT_STATE_VERSION, type AppState } from "../src/state.js";
```

(replaces `import type { AppState } from "../src/state.js";`)

```typescript
    assert.equal(stored.version, CURRENT_STATE_VERSION);
```

(replaces `assert.equal(stored.version, 2);`)

```typescript
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(5)]: iso(NOW - HOUR), [id19(6)]: iso(NOW - HOUR) },
      judgedPairs: {},
    };
```

```typescript
    const statePath = await tempStatePath("linkedin-only-subject.json", {
      version: 2,
      seenPostIds: { [id19(41)]: iso(NOW - HOUR) }, // the Threads post is already seen — it never reaches the judge
      judgedPairs: {},
    });
```

```typescript
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(22)]: iso(NOW - HOUR) },
      judgedPairs: {},
    };
```

```typescript
    const seed: AppState = { version: 2, seenPostIds: { [id19(23)]: iso(NOW - HOUR) }, judgedPairs: {} };
```

New import addition (exactly one line, between existing lines 35-36):

```typescript
import { pairKey } from "../src/judge-tasks.js";
```

Appended at end of file (after the dedupePosts describe):

```typescript
describe("per-surface keyword tasks (Slice 4)", () => {
  const DESIGN_KEYWORDS = [
    "graphic designer",
    "graphic design",
    "desainer grafis",
    "ui designer",
    "ux designer",
    "product designer",
    "visual designer",
  ];
  const DESIGN_CONFIG: WatcherConfig = {
    ...CONFIG,
    surfaces: [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
    ],
  };
  // Both-pairs LinkedIn config: the post carries both stamps, so it is
  // judged once under the design list and once under the global pair.
  const BOTH_PAIRS_CONFIG: WatcherConfig = {
    ...CONFIG,
    surfaces: [
      { type: "linkedin", value: "design jakarta", keywords: DESIGN_KEYWORDS },
      { type: "linkedin", value: "#hiring" },
    ],
  };
  const GLOBAL_KEY = pairKey({
    keywords: CONFIG.keywords,
    negativeKeywords: CONFIG.negativeKeywords,
  });
  const DESIGN_KEY = pairKey({
    keywords: DESIGN_KEYWORDS,
    negativeKeywords: CONFIG.negativeKeywords,
  });
  const bothStampedPost = (): Post =>
    linkedinPost(linkedinIdNow, [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "#hiring" },
    ]);

  /** Bulk double answering by the system message's keyword pair. */
  function verdictByPair(relevantForDesign: boolean, relevantForGlobal: boolean): typeof fetch {
    return (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      const content = body.messages[1]?.content ?? "";
      const relevant = system.includes("graphic designer")
        ? relevantForDesign
        : relevantForGlobal;
      if (content.includes("Judge each post below")) {
        const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
        const answer: Record<string, JudgeVerdict> = {};
        for (const id of ids) answer[id] = { relevant, locationOk: true };
        return ok(JSON.stringify(answer));
      }
      return ok(JSON.stringify({ relevant, locationOk: true }));
    }) as unknown as typeof fetch;
  }

  it("emails a design-only relevant post only to the design surface digest", async () => {
    const statePath = await tempStatePath("per-surface-design-digest.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: DESIGN_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(70), text: "Hiring: frontend developer in Jakarta" }]),
      ),
      linkedinFetch: async () =>
        payloadRead(
          [linkedinPost(linkedinIdNow, [{ type: "linkedin", value: "design jakarta" }])],
          "ok",
        ),
      fetchFn: verdictByPair(true, false),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The design post is relevant only under the design list; the threads
    // post is irrelevant under the global pair. Matches count distinct
    // posts (D6): one.
    assert.deepEqual(run, { judged: 2, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, [`1 new job post — linkedin: "design jakarta"`]);
    assert.ok(texts[0]?.includes("[linkedin]"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(70), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
    assert.deepEqual(stored.judgedPairs[id19(70)], { [GLOBAL_KEY]: iso(NOW) });
    assert.deepEqual(stored.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [DESIGN_KEY]: iso(NOW),
    });
  });

  it("re-judges only the missing pair on the next run and does not re-email the landed pair", async () => {
    const statePath = await tempStatePath("per-surface-partial-retry.json");
    const first = recordingTransport();
    // Run 1: the design-pair bulk call defers whole (403, non-retryable);
    // the global-pair bulk answers relevant.
    const deferDesignFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      if (system.includes("graphic designer")) {
        return new Response("Forbidden", { status: 403 });
      }
      const content = body.messages[1]?.content ?? "";
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = { relevant: true, locationOk: true };
      return ok(JSON.stringify(answer));
    }) as unknown as typeof fetch;
    const baseDeps = {
      env: BASE_ENV,
      config: BOTH_PAIRS_CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: no threads surfaces
      linkedinFetch: async () => payloadRead([bothStampedPost()], "ok"),
      judgeAvailability: availabilityPassAll,
      statePath,
    };

    const run1 = await runWatcher({
      ...baseDeps,
      fetchFn: deferDesignFetch,
      transport: first.transport,
      now: () => NOW,
    });
    assert.deepEqual(run1, { judged: 1, matches: 1, skipped: 1, saved: true });
    assert.deepEqual(first.subjects, [`1 new job post — linkedin: "#hiring"`]);
    const stored1 = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(stored1.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
    });

    // Run 2 (+1h): only the design pair is pending, so only it is judged.
    const systems2: string[] = [];
    const second = recordingTransport();
    const designOnlyFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      systems2.push(body.messages[0]?.content ?? "");
      const content = body.messages[1]?.content ?? "";
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = { relevant: true, locationOk: true };
      return ok(JSON.stringify(answer));
    }) as unknown as typeof fetch;
    const run2 = await runWatcher({
      ...baseDeps,
      fetchFn: designOnlyFetch,
      transport: second.transport,
      now: () => NOW + HOUR,
    });
    assert.deepEqual(run2, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(systems2.length, 1); // exactly one bulk call: the missing pair
    assert.match(systems2[0] ?? "", /"graphic designer"/);
    assert.doesNotMatch(systems2[0] ?? "", /"hiring"/);
    // The landed global pair is not re-emailed; only the design digest goes out.
    assert.deepEqual(second.subjects, [`1 new job post — linkedin: "design jakarta"`]);
    const stored2 = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    // Seen stamp never moves; the landing pair stamps at run 2's clock.
    assert.equal(stored2.seenPostIds[`urn:li:activity:${linkedinIdNow}`], iso(NOW));
    assert.deepEqual(stored2.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
      [DESIGN_KEY]: iso(NOW + HOUR),
    });
  });

  it("counts distinct matching posts when both pairs are relevant, and emails both digests", async () => {
    const statePath = await tempStatePath("per-surface-both-relevant.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: BOTH_PAIRS_CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: no threads surfaces
      linkedinFetch: async () => payloadRead([bothStampedPost()], "ok"),
      fetchFn: verdictByPair(true, true),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Two relevant verdicts, one post: matches counts the post once (D6).
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, [
      `1 new job post — linkedin: "design jakarta"`,
      `1 new job post — linkedin: "#hiring"`,
    ]);
    for (const text of texts) {
      assert.equal(text?.indexOf("LinkedIn hiring post"), text?.lastIndexOf("LinkedIn hiring post"));
    }
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(stored.judgedPairs[`urn:li:activity:${linkedinIdNow}`], {
      [GLOBAL_KEY]: iso(NOW),
      [DESIGN_KEY]: iso(NOW),
    });
  });
});
```

### tests/email.test.ts — MODIFY

Existing groupMatchesBySurface describe migrates to record shape (surfaces
absent = stamp fallback, preserving every prior pin): `[shared, onlyTag]`
-> `[{ post: shared }, { post: onlyTag }]`, `[stamped]` ->
`[{ post: stamped }]` (FR5/D7/order cases), `[orphaned, placed]` ->
`[{ post: orphaned }, { post: placed }]`, `[unstamped]` ->
`[{ post: unstamped }]`. Orphan assertions unchanged (orphans: Post[]).
Appended after that describe:

```typescript
describe("groupMatchesBySurface per-verdict records (Slice 4)", () => {
  const tagHiring: Surface = { type: "tag", value: "hiring" };
  const designLinkedin: Surface = { type: "linkedin", value: "design jakarta" };
  const postFor = (id: string, surfaces?: Surface[]): Post => ({
    platform: "threads",
    id,
    text: `post ${id}`,
    author: "author",
    permalink: `https://www.threads.com/@author/post/${id}`,
    timestamp: "2026-10-24T00:00:00.000Z",
    ...(surfaces !== undefined ? { surfaces } : {}),
  });

  it("places a post only in the digest of the surfaces sharing its verdict pair", () => {
    const post = postFor("1", [tagHiring, designLinkedin]);
    const { groups, orphans } = groupMatchesBySurface(
      [{ post, surfaces: [designLinkedin] }],
      [tagHiring, designLinkedin],
    );
    assert.deepEqual(
      groups.map((group) => group.posts.map((placed) => placed.id)),
      [[], ["1"]],
    );
    assert.deepEqual(orphans, []);
  });

  it("places one post in two groups when two verdict records share different surfaces", () => {
    const post = postFor("1", [tagHiring, designLinkedin]);
    const { groups, orphans } = groupMatchesBySurface(
      [
        { post, surfaces: [tagHiring] },
        { post, surfaces: [designLinkedin] },
      ],
      [tagHiring, designLinkedin],
    );
    assert.deepEqual(
      groups.map((group) => group.posts.map((placed) => placed.id)),
      [["1"], ["1"]],
    );
    assert.deepEqual(orphans, []);
  });

  it("places a post once per group even when a record lists the surface twice", () => {
    const post = postFor("1", [tagHiring]);
    const { groups } = groupMatchesBySurface(
      [{ post, surfaces: [tagHiring, { type: "tag", value: "hiring" }] }],
      [tagHiring],
    );
    assert.equal(groups[0]?.posts.length, 1);
  });

  it("returns an orphan when the record carries no sharing surfaces, even if stamps name a configured surface", () => {
    const post = postFor("1", [tagHiring]);
    const { groups, orphans } = groupMatchesBySurface([{ post, surfaces: [] }], [tagHiring]);
    assert.deepEqual(orphans.map((orphan) => orphan.id), ["1"]);
    assert.equal(groups[0]?.posts.length, 0);
  });
});
```

### README.md:115-142 — MODIFY

Surface-entry docs gain the optional per-surface list keys; the state
rollback note moves from version 2 to version 3 wording.

Replacement rollback note (current `README.md` lines ~115-118):

```markdown
   Rolling the code back past v3 requires reverting
   `state/seen-posts.json` in the same commit: v2 code fails visibly with
   `unsupported schema version: 3`.
```

Replacement surfaces table row:

```markdown
| `surfaces` | What to sample. Each entry is `{ "type": "tag", "value": "hiring" }`, `{ "type": "url", "value": "https://www.threads.com/@someone" }`, or `{ "type": "linkedin", "value": "#hiring ..." }`. Tags build `threads.com/tag/<value>`; URLs are used verbatim and must be `https://www.threads.com/...`; linkedin entries feed a keywords string to the PC leg's browser walk of the content-search page; they need no GitHub secret. An entry may also carry its own `"keywords"` and/or `"negativeKeywords"` list (see below). |
```

New paragraph inserted after the Configure table:

```markdown
A surface entry may set its own judge lists: `"keywords"` replaces the top-level `keywords` for posts from that surface, and `"negativeKeywords"` replaces the top-level veto list. Each key falls back independently: an absent or empty (`[]`) surface list uses the top-level list for that key only. A post collected by several surfaces is judged once per distinct effective list pair, and a relevant verdict emails only the digests of the surfaces that share that pair.
```

### AGENTS.md — MODIFY

Architecture lines for the new module and the surface list keys.

Pipeline intro replacement:

```markdown
Pipeline entry point is `src/index.ts`:
fetch surfaces, dedupe posts, drop stale posts, drop posts with no pending
keyword pair, LLM judge per effective surface pair, email digest, commit state.
```

State bullet replacement:

```markdown
- `src/state.ts` - seen-post state (schema v3: `seenPostIds` plus per-post `judgedPairs` for partially judged posts); writes are atomic (temp file + rename)
```

Judge bullet replacement (tasks group by pair before slicing):

```markdown
- `src/judge.ts` - the judge's orchestration: env parsing, the ~10-post
  batch split (tasks group by keyword pair before slicing), the two pools,
  and the drain-then-throw terminal; accounts come from the `LLM_ACCOUNTS`
  pool, dispatches spread across it, and an exhausted pool throws a typed
  error that sends one alarm email and exits 1
```

New bullet inserted after the `src/judge.ts` bullet:

```markdown
- `src/judge-tasks.ts` - pure per-surface task resolver: joins post surface
  stamps to configured surfaces, applies per-key fallback to the top-level
  lists, emits one task per distinct effective pair (`pairKey` = exact JSON
  of `[keywords, negativeKeywords]`), and drops already-judged pairs
  (legacy seen posts count as done for the global pair only)
```

Config bullet replacement:

```markdown
- `src/config.ts`, `src/config-file.ts` - `watcher.config.json` validation (negativeKeywords is the judge's veto list: absent or [] means no veto; a surface entry may carry its own keywords/negativeKeywords, absent or [] falling back to the top-level list per key)
```

## Slices

### Slice 1: Config + resolver foundation

**Files**: `src/config-file.ts`, `src/judge-tasks.ts`, `watcher.config.json`, `tests/config-file.test.ts`, `tests/judge-tasks.test.ts`

#### Automated Verification:
- [ ] Scoped tests pass: `npx tsx --test tests/config-file.test.ts tests/judge-tasks.test.ts`
- [ ] Type checking passes: `npm run typecheck`
- [ ] PC leg untouched: `grep -rn "judge-tasks" scripts/ src/linkedin-fetch.ts src/linkedin-walk.ts src/linkedin-context.ts` returns no hits

#### Manual Verification:
- [ ] Diff review: only the two design LinkedIn entries changed in `watcher.config.json`; all other surfaces byte-identical

### Slice 2: Seen-state v3 judgedPairs

**Files**: `src/state.ts`, `tests/state.test.ts`, `tests/index.test.ts`, `tests/fetch-linkedin.test.ts`

#### Automated Verification:
- [ ] Scoped tests pass: `npx tsx --test tests/state.test.ts`
- [ ] Type checking passes: `npm run typecheck`
- [ ] PC leg untouched by judgedPairs: `grep -rn "judgedPairs" scripts/ src/linkedin-fetch.ts src/linkedin-walk.ts src/linkedin-context.ts` returns no hits

#### Manual Verification:
- [ ] Diff review: `tests/index.test.ts` and `tests/fetch-linkedin.test.ts` changes are fixture-only (required-field `judgedPairs: {}` additions plus the stored-version assertion moved to `CURRENT_STATE_VERSION`; Slice 4 later rewrites `tests/index.test.ts` merged); raw v2 JSON seeds in `tests/commit-state-rebase.test.ts` untouched
- [ ] Diff review: `diffNew`/`diffNewIds` bodies unchanged; v1/v2 files migrate with empty `judgedPairs`

### Slice 3: Judge frame per-task judging

**Files**: `src/judge.ts`, `tests/judge.test.ts`, `tests/judge-rotation.test.ts`

#### Automated Verification:
- [ ] Scoped tests pass: `npx tsx --test tests/judge.test.ts tests/judge-rotation.test.ts`
- [ ] Type checking passes: `npm run typecheck`
- [ ] Dispatch and prompts untouched: `grep -rn "surfaces" src/judge-dispatch.ts src/judge-prompts.ts` returns no hits

#### Manual Verification:
- [ ] Diff review: `src/judge-dispatch.ts` and `src/judge-prompts.ts` untouched; both drain-then-throw points and the single RotationState construction remain in `src/judge.ts`

### Slice 4: Pipeline wiring and per-verdict email routing

**Files**: `src/index.ts`, `src/email.ts`, `tests/index.test.ts`, `tests/email.test.ts`

#### Automated Verification:
- [ ] Scoped tests pass: `npx tsx --test tests/index.test.ts tests/email.test.ts`
- [ ] Type checking passes: `npm run typecheck`

#### Manual Verification:
- [ ] Diff review: `src/index.ts` keeps notify-before-persist on both paths (both `persistJudged` calls stay after the heartbeat/digest awaits) and passes `pendingTasks` as the 12th `judgePosts` input
- [ ] Diff review: orphan warnings in `src/index.ts` unchanged; unstamped vs stamped-but-unconfigured verdicts still warn distinctly per D9

### Slice 5: Docs and terminal gates

**Files**: `README.md`, `AGENTS.md`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Tests pass: `npm test`
- [ ] Unused-export check passes: `npm run knip`
- [ ] Docs name the new module: `grep -n "judge-tasks" AGENTS.md` returns at least 1 hit
- [ ] Docs name the v3 rollback: `grep -n "unsupported schema version: 3" README.md` returns exactly 1 hit

#### Manual Verification:
- [ ] Diff review: only `README.md` and `AGENTS.md` change in this slice; no `src/` or `scripts/` file changes
- [ ] Diff review: README fallback wording is per-key (absent or `[]` falls back for that key only) and the rollback note says past v3 with a same-commit `state/seen-posts.json` revert
- [ ] Diff review: AGENTS architecture lines match the Slices 1-4 end state (`src/judge-tasks.ts` present, `src/state.ts` v3 `judgedPairs`, config surface keys) with no other AGENTS sections changed

## Desired End State

Operator config (consumer view):

```json
{ "type": "linkedin", "value": "design jakarta",
  "keywords": ["graphic designer", "graphic design", "desainer grafis", "ui designer", "ux designer", "product designer", "visual designer"] }
```

A design post stamped by `design jakarta` and `tag/hiring` is judged twice:
once against the design list (sharing surfaces `[design jakarta]`), once
against the global pair (sharing `[tag/hiring]`). A relevant verdict under
the design list emails only the `design jakarta` digest.

## File Map

```
src/config-file.ts          # MODIFY — Surface optional lists, presence-aware reader
src/judge-tasks.ts          # NEW — JudgeTask, pairKey, resolver, pending filter
watcher.config.json         # MODIFY — design lists on two LinkedIn surfaces
src/state.ts                # MODIFY — v3 judgedPairs, migration, prune, save gate
src/judge.ts                # MODIFY — 12th input, group-by-pair, per-task slots/fallback
src/email.ts                # MODIFY — verdict-record grouping
src/index.ts                # MODIFY — resolver call, candidates, stats, persist
tests/config-file.test.ts   # MODIFY — surface list validation/errors
tests/judge-tasks.test.ts   # NEW — resolver + pending filter suites
tests/state.test.ts         # MODIFY — v3 migration/prune/save pins
tests/judge.test.ts         # MODIFY — grouping, fallback pair trap, multi-list verdicts
tests/judge-rotation.test.ts # MODIFY — multi-group exhaustion once
tests/index.test.ts         # MODIFY — end-to-end design surface, two-run retry; Slice 2 fixture-only judgedPairs/version fixes
tests/fetch-linkedin.test.ts # MODIFY — fixture-only judgedPairs literal (Slice 2)
tests/email.test.ts         # MODIFY — verdict-record grouping pins
README.md                   # MODIFY — surface keys docs, v3 rollback note
AGENTS.md                   # MODIFY — architecture lines for new module/keys
```

## Ordering Constraints

- Slices run sequentially 1 → 5. No parallel slice generation.
- Slice 1 defines `JudgeTask` and `pairKey`; Slices 3–4 import them.
- Slice 2 stores pair keys as opaque strings; it does not import Slice 1.
- Slice 4 needs Slice 2 (pair-aware save) and Slice 3 (task results).
- Slice 5 carries the whole-repo gates (typecheck, lint, test, knip).

## Verification Notes

- Blank judge path reproduces today exactly, including the byte-identical
  no-veto prompt literal (`tests/judge.test.ts:623-633,759-770`). Check:
  `npm test` on Slice 3 keeps those pins green unchanged.
- Fallback pair trap: a bulk miss on a non-global task retries with the task
  pair. Check: capture test asserts the fallback system message carries the
  task pair, never inputs 3/11 (`tests/judge.test.ts:730-757` pattern).
- No mixed-pair batch exists. Check: recorded bulk calls each carry exactly
  one pair in its system message.
- Absent surface negatives never override the global veto. Check: config
  test — surface with `keywords` only resolves negatives from global.
- Malformed surface list fails load naming file, surface, and key. Check:
  grep the thrown message in `tests/config-file.test.ts` cases.
- Two-run partial land: list A lands, list B defers; next run re-judges B
  only, no re-email of A. Check: `tests/index.test.ts` two-run case.
- PC leg untouched: `grep -rn "judgedPairs\|judge-tasks" scripts/ src/linkedin-*.ts`
  returns no hits.
- `diffNew`/`diffNewIds` semantics unchanged for id-based consumers. Check:
  existing `tests/state.test.ts` cases pass unmodified.
- Terminal gates: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run knip` all exit 0 (Slice 5).

## Performance Considerations

- Grouped claiming can starve the tail group under the 40-call fallback cap
  (D4 accepted). Small groups produce partial batches under 10 posts; bulk
  call count rises with distinct pair count. No new network concurrency:
  pool width still derives from ceilings (`src/judge.ts:205-214`).
- State file grows by one pair record per judged (post, pair); pruning rides
  the existing recency cutoff, so growth stays window-bounded.
- Resolver cost is O(posts × stamps) map joins per run; negligible at
  current volumes (~300 posts/run).

## Migration Notes

- Schema v2 → v3 is additive: v3 adds `judgedPairs`. v1 and v2 files load
  through the existing branch chain; `judgedPairs` starts empty.
- Legacy rule (D5): pre-v3 seen posts count as done for the global pair
  only. A refetched legacy post with a custom surface list gets judged
  under that list once after upgrade.
- Rollback: v2 code throws on version 3 (`src/state.ts:101-102` shape).
  Rolling back past v3 requires reverting `state/seen-posts.json` in the
  same commit (README note updated in Slice 5).
- `watcher.config.json` needs no edit for existing surfaces; only the two
  design LinkedIn entries gain lists (D8).

## Pattern References

- `src/judge.ts:176` — tail-append with default (D1 template).
- `src/judge-dispatch.ts:302,402` — pair forwarding at dispatch layer.
- `src/pipeline-helpers.ts:53` — conditional spread under
  `exactOptionalPropertyTypes` (Slice 1 config attach, module style D2).
- `src/judge.ts:218-231` — slot-indexed outcomes tolerating reorder (D4).
- `src/email.ts:96-99` — first-wins duplicate collapse (D3).
- `src/state.ts:57-102` — version-branch migration with injected clock (D5).
- `tests/judge.test.ts:621-635` — hand-written byte-identical prompt pin.

## Developer Context

Directional batch (Step 4), asked one call with four questions after an
advisor consult the developer requested (`ask advisor model` on all four;
advisor answered: confirm all four directions, add parallel v3 done-pairs
map with exact-JSON pair key, count unique matching posts and pending
pairs, keep the probe). Re-asked; developer answered `follow advisor` on
all four:

- Q (Header "Tail-append"): "About to follow the tail-append pattern
  (src/judge.ts:176, used in 4 layers) for the new 12th judge input across
  the judge files. Confirm that direction, or moving off it?" → Follow.
- Q (Header "Resolver home"): "About to follow the pure-helper pattern
  (src/pipeline-helpers.ts:29-53, pure helpers outside the entry file) for
  the keyword resolver. Confirm that direction, or moving off it?" → Follow
  (new pure module).
- Q (Header "Duplicate win"): "About to follow the first-wins pattern
  (src/email.ts:96-99 collapses duplicates to the first entry) for surfaces
  listed twice with different lists. Confirm that direction, or moving off
  it?" → Follow (first entry wins).
- Q (Header "Group order"): "About to follow the input-order pattern
  (src/judge.ts:218-231 slots keep input order) so pair groups form in
  first-appearance order. Confirm that direction, or moving off it?" →
  Follow (first-appearance order).

Genuine ambiguities, one at a time:

- Q (Header "Seen-state shape"): "The live state file is version 2 with an
  id-only seen map (src/state.ts:23-26). diffNew filters by post id only
  (src/state.ts:207). The PC leg seen-stop reader consumes the same map
  keys (src/state.ts:160-190). The shape decides whether a half-judged post
  retries the missing list or vanishes. Which shape should the design use?"
  → Parallel done-pairs map (D5).
- Q (Header "Count units"): "Today relevantLocated counts posts
  (src/index.ts:469) and the heartbeat prints judged, relevantLocated, and
  skipped as one funnel (src/heartbeat.ts:73-85). With two lists per post,
  verdicts and posts diverge. Which unit should each number use?" → Posts
  for matches, pairs for skipped (D6).
- Q (Header "Probe prompt"): "The probe measures one bulk payload with
  global keywords only (scripts/probe-judge.ts:145). Production adds the
  veto text when lists exist (src/judge-prompts.ts:25-26). Surface lists
  change prompt length. Which prompt should the probe measure?" → Keep
  global prompt (D7).

Design summary confirm → Proceed. Decomposition confirm → developer answered
"adjust the current watcher config also to follow current intentional
changes" (scope adjustment, Slice 1 gains the config edit).

- Q (Header "Config edits", first ask): "The config now has two design
  LinkedIn surfaces — "graphic indonesia" and "design jakarta". They fetch
  design posts today. The global list then drops those posts at judging.
  Which surfaces get their own lists in watcher.config.json?" → Developer:
  "why it dropped? it should be not". Mechanism explained (PC search by raw
  text; hosted judge applies global list only at src/index.ts:449; prompt
  criterion at src/judge-prompts.ts:22; matches filter at
  src/index.ts:466-469; judged design posts still marked seen).
- Q (Header "Config edits", re-ask): "Give the two design LinkedIn surfaces
  their own list in watcher.config.json, in Slice 1? Drafted terms: graphic
  designer, graphic design, desainer grafis, ui designer, ux designer,
  product designer, visual designer. Negative list stays global by
  fallback." → Drafted design list (D8).

Micro-checkpoint Slice 1 (Header "Slice 1"): "Slice 1/5: Config + resolver
foundation — src/config-file.ts, src/judge-tasks.ts (new),
watcher.config.json, 2 test files. Surface lists attach only when declared
non-empty; resolver dedupes by pair with first-wins duplicates. Approve?"
→ Approve. Slice-verifier before presentation: Decisions OK, Cross-slice
OK, Research OK.

Micro-checkpoint Slice 2 (Header "Slice 2"): "Slice 2/5: Seen-state v3
judgedPairs — src/state.ts, tests/state.test.ts, tests/index.test.ts,
tests/fetch-linkedin.test.ts. Required judgedPairs field, landing-pair
save gate, fixture-only fixes in the last two files. Approve?" → Approve.
Slice-verifier before presentation: Decisions OK, Cross-slice OK,
Research OK (first pass VIOLATION on the tests/index.test.ts:378
stored.version pin; fixed in the payload, re-verified clean).

Micro-checkpoint Slice 3 (Header "Slice 3"): "Slice 3/5: Judge frame
per-task judging — src/judge.ts, tests/judge.test.ts,
tests/judge-rotation.test.ts. 12th tasks input, group-by-pair before
slicing, task pair forwarded to bulk and fallback. Approve?" → Approve.
Slice-verifier before presentation: Decisions OK, Cross-slice OK,
Research OK.

Micro-checkpoint Slice 4 (Header "Slice 4"): "Slice 4/5: Pipeline wiring
and per-verdict email routing — src/index.ts, src/email.ts,
tests/index.test.ts, tests/email.test.ts. Tasks feed the judge, digests
follow sharing surfaces, skipped counts pending pairs. Approve?" →
Approve. Slice-verifier before presentation: Decisions OK, Cross-slice
OK, Research OK (fifth pass; earlier passes fixed duplicate test
imports, placed-post orphanhood, private MatchRecord for knip, and
stale Gate-1 "unseen" comments).

Micro-checkpoint Slice 5 (Header "Slice 5"): "Slice 5/5: Docs and terminal gates — README.md, AGENTS.md. Per-key surface docs, v3 rollback note, AGENTS lines for judge-tasks/judgedPairs, terminal gates on this slice. Approve?" → Approve. Slice-verifier before presentation: Decisions OK, Cross-slice OK, Research OK.

## Design History

- Slice 1: Config + resolver foundation — approved as generated
- Slice 2: Seen-state v3 judgedPairs — approved as generated
- Slice 3: Judge frame per-task judging — approved as generated
- Slice 4: Pipeline wiring and per-verdict email routing — approved as generated
- Slice 5: Docs and terminal gates — approved as generated

## References

- `.rpiv/artifacts/solutions/2026-12-09_09-05-45_per-surface-keyword-config.md` — Option 1 selection, open questions D5–D7 here.
- `.rpiv/artifacts/research/2026-12-09_08-51-15_per-surface-keyword-config.md` — trace research, checkpoint decisions.
- `.rpiv/artifacts/designs/2026-11-09_11-53-17_negative-keywords-judge-seam.md` — tail-append seam precedent.
- `.rpiv/artifacts/designs/2026-11-09_12-36-00_email-per-surface.md` — per-surface digest precedent.
- `src/judge.ts:165-176` — 11-input signature and tail-append rule.
- `src/state.ts:23-26,160-190,207,282` — seen map, PC reader, id filter, gated save.
