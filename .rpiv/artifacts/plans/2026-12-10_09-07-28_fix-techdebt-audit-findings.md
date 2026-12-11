---
date: 2026-12-10T09:07:28+0700
last_updated: 2026-12-10T11:14:16+0700
last_updated_by: Yogiswara Utama
last_updated_note: Phase 16 manual file list corrected to three files (accept-gaps decision); prior Phase 10 note preserved verbatim in the follow-up section
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031)"
tags: [plan, techdebt, judge, linkedin, state, tooling]
status: ready
parent: ".rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md"
phase_count: 37
phases:
  - n: 1
    title: "F001 Gate-2 heartbeat pin"
    files: ["tests/index.test.ts"]
    depends_on: []
  - n: 2
    title: "F002 walker attribution pin and callback seam"
    files: ["src/linkedin-parser.ts", "tests/linkedin-parser.test.ts"]
    depends_on: [1]
  - n: 3
    title: "F003 writer rename-failure pins"
    files: ["tests/judge-ceilings.test.ts", "tests/judge-health.test.ts", "tests/linkedin-capture.test.ts", "tests/linkedin-payload.test.ts", "tests/login-linkedin.test.ts"]
    depends_on: [2]
  - n: 4
    title: "F013 twin-cap behavioral pin"
    files: ["tests/judge-rotation.test.ts"]
    depends_on: [3]
  - n: 5
    title: "F014 probe seam and suite"
    files: ["scripts/probe-judge.ts", "tests/probe-judge.test.ts"]
    depends_on: [4]
  - n: 6
    title: "F018 Biome 2 upgrade"
    files: ["package.json", "biome.json", "package-lock.json"]
    depends_on: [5]
  - n: 7
    title: "F011 lint and format scope"
    files: ["package.json", "AGENTS.md"]
    depends_on: [6]
  - n: 8
    title: "F010 rule refactors and enables"
    files: ["src/email.ts", "src/linkedin-fetch.ts", "src/extract.ts", "src/judge.ts", "src/linkedin-walk.ts", "src/state.ts", "tests/linkedin-fetch.test.ts", "tests/fetch-linkedin.test.ts", "tests/probe-linkedin.test.ts", "biome.json"]
    depends_on: [7]
  - n: 9
    title: "F016 executed-count baseline"
    files: ["tests/test-layout.test.ts", "package.json"]
    depends_on: [8]
  - n: 10
    title: "F015 coverage gate"
    files: ["package.json", ".github/workflows/ci.yml"]
    depends_on: [9]
  - n: 11
    title: "F017 audit fix"
    files: ["package-lock.json", "package.json"]
    depends_on: [10]
  - n: 12
    title: "F020 circular-import gate"
    files: [".madgerc", "package.json", "package-lock.json", ".github/workflows/ci.yml"]
    depends_on: [11]
  - n: 13
    title: "F007a logger seam and index adoption"
    files: ["src/logger.ts", "src/index.ts", "tests/index.test.ts"]
    depends_on: [12]
  - n: 14
    title: "F007b logger consumers scripts"
    files: ["scripts/fetch-linkedin.ts", "scripts/watch-linkedin.ts", "scripts/probe-linkedin.ts", "scripts/login-linkedin.ts", "scripts/linkedin-chain.ts", "scripts/replay-linkedin.ts"]
    depends_on: [13]
  - n: 15
    title: "F007c logger consumers src leaves"
    files: ["src/fetch-threads.ts", "src/linkedin-fetch.ts", "src/judge.ts", "src/email.ts", "src/index.ts", "scripts/fetch-linkedin.ts", "scripts/probe-linkedin.ts"]
    depends_on: [14]
  - n: 16
    title: "F031 warnings-as-data"
    files: ["src/config-file.ts", "tests/config-file.test.ts", "scripts/probe-linkedin.ts"]
    depends_on: [15]
  - n: 17
    title: "F003a writeAtomicText helper"
    files: ["src/state.ts", "tests/state.test.ts"]
    depends_on: [16]
  - n: 18
    title: "F003b writer migrations"
    files: ["src/judge-ceilings.ts", "src/judge-health.ts", "src/linkedin-capture.ts", "src/linkedin-payload.ts", "scripts/fetch-linkedin.ts", "scripts/login-linkedin.ts", "tests/login-linkedin.test.ts"]
    depends_on: [17]
  - n: 19
    title: "F003c env writer migration"
    files: ["src/env-file.ts", "tests/env-file.test.ts"]
    depends_on: [18]
  - n: 20
    title: "F001 finish helper and acquisition arm"
    files: ["src/index.ts"]
    depends_on: [19]
  - n: 21
    title: "F004a settled pool and Threads pilot"
    files: ["src/pool.ts", "src/fetch-threads.ts", "tests/pool.test.ts"]
    depends_on: [20]
  - n: 22
    title: "F004b LinkedIn settled migration"
    files: ["src/linkedin-fetch.ts"]
    depends_on: [21]
  - n: 23
    title: "F002 replay mirror deletion"
    files: ["scripts/replay-linkedin.ts"]
    depends_on: [22]
  - n: 24
    title: "F005 replay report split"
    files: ["scripts/replay-report.ts", "scripts/replay-linkedin.ts", "package.json"]
    depends_on: [23]
  - n: 25
    title: "F006 headers parameter drop"
    files: ["src/judge-dispatch.ts"]
    depends_on: [24]
  - n: 26
    title: "F008 parseVerdict narrowing"
    files: ["src/judge-parse.ts"]
    depends_on: [25]
  - n: 27
    title: "F009 null-body stamp and ramp gate"
    files: ["src/judge-shared.ts", "src/judge-dispatch.ts", "src/judge-ramp.ts", "tests/judge.test.ts", "tests/judge-ramp.test.ts"]
    depends_on: [26]
  - n: 28
    title: "F022 Threads setup-throw guard"
    files: ["src/fetch-threads.ts"]
    depends_on: [27]
  - n: 29
    title: "F030 bootstrap handler"
    files: ["src/index.ts", "tests/index.test.ts"]
    depends_on: [28]
  - n: 30
    title: "F019 SHA pin actions"
    files: [".github/workflows/watch.yml", ".github/workflows/ci.yml"]
    depends_on: [29]
  - n: 31
    title: "F024 job-scoped contents write"
    files: [".github/workflows/watch.yml"]
    depends_on: [30]
  - n: 32
    title: "F025 docs alignment"
    files: ["README.md"]
    depends_on: [31]
  - n: 33
    title: "F026 docs alignment"
    files: ["README.md"]
    depends_on: [32]
  - n: 34
    title: "F027 term respell"
    files: ["watcher.config.json"]
    depends_on: [33]
  - n: 35
    title: "F028 glossary entries"
    files: ["AGENTS.md"]
    depends_on: [34]
  - n: 36
    title: "F029 docs alignment"
    files: [".rpiv/guidance/src/architecture.md"]
    depends_on: [35]
  - n: 37
    title: "F012 keep-name pin"
    files: ["tests/session.test.ts"]
    depends_on: [36]
last_updated: 2026-12-10T09:07:28+0700
last_updated_by: Yogiswara Utama
---

# Fix and validate all tech debt in TECH_DEBT_AUDIT.md (F001-F031) Implementation Plan

## Overview

Land F001-F031 one finding per slice in risk order, pins first, per design `.rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md`. Phase boundaries inherit design `## Slices` 1:1 (37 slices = 37 phases). Slice order is landing order. Parallelism: none across slices. Each slice gates before the next starts (`npm run typecheck && npm run lint && npm test && npm run knip`, with the per-slice executed test count in Success Criteria).

F021 is an operator step with no code slice: separate, last, after explicit go — `git gc --aggressive` from a full clone, record baseline after the run. F012 closes with a keep-name pin (Phase 37). Hard constraints: notify-before-persist order (failed digest blocks persist; failed heartbeat does not); parsers stay total; `judge-rotation` keeps zero runtime imports; new exports land with an importer in the same slice.

## Desired End State

```ts
// Per-slice landing contract, consumer = maintainer running gates
// npm run typecheck && npm run lint && npm test && npm run knip
// test output prints executed count >= 752 (>= 765 after Slice 5)
```

```ts
import { writeAtomicText } from "./src/state.ts"; // Slice 17 onward: seven writers share one body
import { printBodyAnalysis } from "./scripts/replay-report.ts"; // Slice 24 onward: replay split done
```

## What We're NOT Doing

- Behavior past findings: Retry-After semantics, ramp tightening, credential persistence off, scheduled git gc.
- Whole-commit harvest of 44dafd7, 0cc8f3f, standalone ae4e55c.
- F022 LinkedIn factory guard mirror (src/linkedin-context.ts:147-154 residual accepted).
- F021 git gc in code slices. Operator step only, after explicit go.

## Phase 1: F001 Gate-2 heartbeat pin

### Overview

Pin: failed heartbeat still persists, saved:true. Test-only.

**Depends on**: none

### Changes Required:

#### 1. tests/index.test.ts — MODIFY
**File**: `tests/index.test.ts`
**Changes**: Insert after the Gate 2 success test anchor `assert.match(subjects[0] ?? "", /0 new matches/);` + `});` (tests/index.test.ts:382-383), inside `describe("runWatcher")`:

Insert after the Gate 2 success test anchor `assert.match(subjects[0] ?? "", /0 new matches/);` + `});` (tests/index.test.ts:382-383), inside `describe("runWatcher")`:

```ts
  it("persists judged ids even when the Gate 2 heartbeat email fails", async () => {
    const posts = [
      { id: id19(1), text: "Looking for work as a frontend developer" },
      { id: id19(2), text: "Selling an ergonomic chair, barely used" },
    ];
    const statePath = await tempStatePath("gate2-heartbeat-failure.json");
    let sendAttempts = 0;
    let stateAbsentAtNotify = false;
    const transport = {
      sendMail: async () => {
        sendAttempts += 1;
        stateAbsentAtNotify = await readFile(statePath, "utf8").then(
          () => false,
          () => true,
        );
        throw new Error("smtp died on heartbeat");
      },
    } as unknown as Transporter;

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(sendAttempts, 1); // heartbeat attempted exactly once
    assert.equal(stateAbsentAtNotify, true); // notify runs before persist
    assert.deepEqual(run, { judged: 2, matches: 0, skipped: 0, saved: true });
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.equal(stored.version, CURRENT_STATE_VERSION);
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [id19(1), id19(2)]);
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 753: `npm test`
- [x] Knip passes: `npm run knip`
- [x] New case present once: grep `persists judged ids even when the Gate 2 heartbeat email fails` in `tests/index.test.ts`

#### Manual Verification:
- [x] Diff touches only `tests/index.test.ts`; no `src/` change
- [x] Assertions prove order and persist: state file absent inside `sendMail`, then `saved:true` plus stored `seenPostIds` keys for both posts

---

## Phase 2: F002 walker attribution pin and callback seam

### Overview

Drop callback with reason union missing|seen|pathMiss, default off, output byte-identical.

**Depends on**: Phase 1 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/linkedin-parser.ts — MODIFY
**File**: `src/linkedin-parser.ts`
**Changes**: /**

```ts
/**
 * Leaf strings of a textProps.children React tree: element arrays
 * (["$", type, key, props]) recurse into props.children and props.textProps
 * only, so class names, styles and action payloads stay out of the text.
 * br elements become newlines. "$<row>" strings resolve whole rows and
 * "$<row>:props.path" strings resolve path-scoped values (memoized); a
 * triple newline collapses to one paragraph break. The optional
 * `onDrop` observer receives one reason per dropped ref — "missing"
 * (whole-ref target row absent), "seen" (whole-ref target already
 * consumed in this harvest), "pathMiss" (path-ref resolved to
 * undefined). Without an observer the walk stays silent, as before.
 */
export function textFromChildren(
  children: unknown,
  rows: Map<string, unknown>,
  onDrop?: (reason: "missing" | "seen" | "pathMiss") => void,
): string {
  const parts: string[] = [];
  const seenRows = new Set<string>();
  const memo = new Map<string, unknown>();
  const resolve = (id: string, path: string | undefined): unknown => {
    const root: unknown = rows.get(id);
    if (root === undefined) return undefined;
    if (path === undefined) return root;
    const key = `${id}:${path}`;
    const cached: unknown = memo.get(key);
    if (cached !== undefined) return cached;
    let current: unknown = root;
    for (const segment of path.split(":")) {
      if (current === null || typeof current !== "object") return undefined;
      current = Array.isArray(current)
        ? current[Number(segment)]
        : (current as Record<string, unknown>)[segment];
      if (current === undefined) return undefined;
    }
    memo.set(key, current);
    return current;
  };
  const walk = (node: unknown): void => {
    if (typeof node === "string") {
      const whole = WHOLE_REF_RE.exec(node);
      if (whole !== null) {
        const id: string = whole[1] ?? "";
        if (!rows.has(id)) {
          onDrop?.("missing");
          return;
        }
        if (seenRows.has(id)) {
          onDrop?.("seen");
          return;
        }
        seenRows.add(id);
        walk(rows.get(id));
        return;
      }
      const scoped = PATH_REF_RE.exec(node);
      if (scoped !== null) {
        const resolved = resolve(scoped[1] ?? "", scoped[2]);
        if (resolved === undefined) onDrop?.("pathMiss");
        walk(resolved);
        return;
      }
      parts.push(node);
      return;
    }
    if (Array.isArray(node)) {
      if (node.length > 0 && node[0] === "$") {
        if (node[1] === "br") {
          parts.push("\n");
          return;
        }
        const props: unknown = node[3];
        if (props !== null && typeof props === "object" && !Array.isArray(props)) {
          const record = props as Record<string, unknown>;
          if (record.children !== undefined) walk(record.children);
          if (record.textProps !== undefined) walk(record.textProps);
        }
        return;
      }
      for (const child of node) walk(child);
      return;
    }
    if (node !== null && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record.children !== undefined) walk(record.children);
    }
  };
  walk(children);
  return parts
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
```

#### 2. tests/linkedin-parser.test.ts — MODIFY
**File**: `tests/linkedin-parser.test.ts`
**Changes**: Add `textFromChildren` to the import block; insert the new `describe` after the `parseFlightRows` describe, before `describe("joinCards", () => {`:

Add `textFromChildren` to the import block; insert the new `describe` after the `parseFlightRows` describe, before `describe("joinCards", () => {`:

```ts
import {
  type CardJoin,
  LINKEDIN_RESPONSE_RE,
  buildContentSearchUrl,
  collectLinkedInPosts,
  joinCards,
  parseFlightRows,
  textFromChildren,
} from "../src/linkedin-parser.js";

describe("textFromChildren", () => {
  it("reports a whole-ref to a missing row as missing and keeps the surviving text", () => {
    const reasons: string[] = [];
    const text = textFromChildren(["before ", "$dead", " after"], new Map(), (reason) => {
      reasons.push(reason);
    });
    assert.equal(text, "before  after");
    assert.deepEqual(reasons, ["missing"]);
    assert.equal(textFromChildren(["before ", "$dead", " after"], new Map()), "before  after");
  });

  it("reports a repeated whole-ref as seen once and does not duplicate its text", () => {
    const rows = new Map<string, unknown>([["a", ["hello"]]]);
    const reasons: string[] = [];
    const text = textFromChildren(["$a", "$a"], rows, (reason) => {
      reasons.push(reason);
    });
    assert.equal(text, "hello");
    assert.deepEqual(reasons, ["seen"]);
    assert.equal(textFromChildren(["$a", "$a"], rows), "hello");
  });

  it("reports a path-ref that resolves to nothing as pathMiss and resolves a live path silently", () => {
    const rows = new Map<string, unknown>([["b", { props: { children: ["hi"] } }]]);
    const reasons: string[] = [];
    const onDrop = (reason: "missing" | "seen" | "pathMiss"): void => {
      reasons.push(reason);
    };
    assert.equal(textFromChildren("$b:props:children", rows, onDrop), "hi");
    assert.equal(textFromChildren("$b:props:missing", rows, onDrop), "");
    assert.equal(textFromChildren("$dead:props:children", rows, onDrop), "");
    assert.deepEqual(reasons, ["pathMiss", "pathMiss"]);
    assert.equal(textFromChildren("$b:props:missing", rows), "");
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 756: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Observer wired at all three silent branches, once each: grep `onDrop?.("missing")`, `onDrop?.("seen")`, `onDrop?.("pathMiss")` in `src/linkedin-parser.ts`
- [x] New cases present: grep `reports a whole-ref to a missing row as missing`, `reports a repeated whole-ref as seen once`, `reports a path-ref that resolves to nothing as pathMiss` in `tests/linkedin-parser.test.ts`

#### Manual Verification:
- [x] Diff touches only `src/linkedin-parser.ts` and `tests/linkedin-parser.test.ts`; the replay mirror in `scripts/replay-linkedin.ts` stays untouched until Slice 23
- [x] Default-off byte-identical: each new case re-runs its input without the observer and asserts the same text; every pre-existing `joinCards`/`collectLinkedInPosts` case passes unchanged
- [x] A live path-ref fires no observer call; a dead path and a missing-root path-ref each fire exactly one `pathMiss` (never `missing`)

---

## Phase 3: F003 writer rename-failure pins

### Overview

Directory-at-target idiom from tests/state.test.ts:295-312 for five writers.

**Depends on**: Phase 2 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. tests/judge-ceilings.test.ts — MODIFY
**File**: `tests/judge-ceilings.test.ts`
**Changes**: Import change: add `mkdir, readdir` to the `node:fs/promises` import and `dirname` to the `node:path` import. Insert the new case after the `a failed write names the target` case, before `writeCeilingsAtomic round-trips a file that carries probedAt`, inside `describe("writeCeilingsAtomic + loadAccou

Import change: add `mkdir, readdir` to the `node:fs/promises` import and `dirname` to the `node:path` import. Insert the new case after the `a failed write names the target` case, before `writeCeilingsAtomic round-trips a file that carries probedAt`, inside `describe("writeCeilingsAtomic + loadAccountCeilings")`:

```ts
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
```

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const target = await path("rename-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => writeCeilingsAtomic({ "https://account-one.api/v1": 1 }, target),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^ceilings: atomic write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(dirname(target))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

#### 2. tests/judge-health.test.ts — MODIFY
**File**: `tests/judge-health.test.ts`
**Changes**: Import change: add `mkdir, readdir` to the `node:fs/promises` import and `dirname` to the `node:path` import. Insert the new case after the `a failed write names the target` case, last inside `describe("writeHealthAtomic + loadAccountHealth")`:

Import change: add `mkdir, readdir` to the `node:fs/promises` import and `dirname` to the `node:path` import. Insert the new case after the `a failed write names the target` case, last inside `describe("writeHealthAtomic + loadAccountHealth")`:

```ts
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
```

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const target = await path("rename-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => writeHealthAtomic(file({}), target),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^health: atomic write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(dirname(target))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

#### 3. tests/linkedin-capture.test.ts — MODIFY
**File**: `tests/linkedin-capture.test.ts`
**Changes**: No import change (`mkdir` and `readdir` already imported). Insert the new case after the `rejects naming the target when the write fails (session path is a file)` case, inside `describe("makeFsCaptureSink")`:

No import change (`mkdir` and `readdir` already imported). Insert the new case after the `rejects naming the target when the write fails (session path is a file)` case, inside `describe("makeFsCaptureSink")`:

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const root = await tempRoot();
    const sessionDir = join(root, sessionStamp(() => NOW));
    const target = join(sessionDir, "001-hiring-indonesia.json");
    await mkdir(target, { recursive: true }); // a directory at the target path forces rename to fail
    const sink = makeFsCaptureSink(root, () => NOW);
    await assert.rejects(
      () => sink(record()),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^capture: atomic write failed for /);
        assert.ok(error.message.includes("001-hiring-indonesia.json"));
        return true;
      },
    );
    const leftovers = (await readdir(sessionDir)).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

#### 4. tests/linkedin-payload.test.ts — MODIFY
**File**: `tests/linkedin-payload.test.ts`
**Changes**: Import change: add `mkdir` to the `node:fs/promises` import (the `join(path, "..")` parent idiom already in this suite avoids a `dirname` import). Insert the new case after the `leaves no temp litter behind (atomic write)` case, inside `describe("writePayloadAtomic / readPayloadPosts round trip")`:

Import change: add `mkdir` to the `node:fs/promises` import (the `join(path, "..")` parent idiom already in this suite avoids a `dirname` import). Insert the new case after the `leaves no temp litter behind (atomic write)` case, inside `describe("writePayloadAtomic / readPayloadPosts round trip")`:

```ts
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
```

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const path = await payloadPath("rename-target-is-a-directory");
    await mkdir(path); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => writePayloadAtomic([post(1)], path, () => T0),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^payload: atomic write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(join(path, ".."))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

#### 5. tests/login-linkedin.test.ts — MODIFY
**File**: `tests/login-linkedin.test.ts`
**Changes**: Import change: add `mkdir` to the `node:fs/promises` import (`dirname` and `readdir` already imported). Insert the new case after the `records the FR-0 stamp verbatim in the file` case, last inside `describe("writeCookieFile")`:

Import change: add `mkdir` to the `node:fs/promises` import (`dirname` and `readdir` already imported). Insert the new case after the `records the FR-0 stamp verbatim in the file` case, last inside `describe("writeCookieFile")`:

```ts
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
```

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const path = await workPath("rename-target-is-a-directory");
    await mkdir(path); // a directory at the target path forces rename to fail

    await assert.rejects(
      () =>
        writeCookieFile(
          { liAt: "AQE-live-li-at", jsessionid: '"ajax:0123456789012345678"' },
          path,
          STAMP,
        ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^login-linkedin: cookie write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(dirname(path))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 761: `npm test`
- [x] Knip passes: `npm run knip`
- [x] New case present once per file: grep `removes the temp file and names the target when rename fails` in each of `tests/judge-ceilings.test.ts`, `tests/judge-health.test.ts`, `tests/linkedin-capture.test.ts`, `tests/linkedin-payload.test.ts`, `tests/login-linkedin.test.ts`

#### Manual Verification:
- [x] Diff touches only the five listed test files; no `src/` or `scripts/` change
- [x] Each case puts a directory at the target path (capture: at `<session>/001-hiring-indonesia.json`), asserts rejection naming the target with the writer prefix, and asserts no `.tmp` leftovers beside the target
- [x] Cookie prefix stays verbatim `login-linkedin: cookie write failed for ` (`scripts/login-linkedin.ts:116`), distinct from the four atomic-write prefixes

---

## Phase 4: F013 twin-cap behavioral pin

### Overview

Drive value and value-minus-one against HARD_FAIL_TICKS_TO_CAP. No new export.

**Depends on**: Phase 3 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. tests/judge-rotation.test.ts — MODIFY
**File**: `tests/judge-rotation.test.ts`
**Changes**: Import change: add one import line between the `judge-dispatch` and `judge-rotation` imports. Insert the new case after the `the cap reads at HEALTH_CAP_STREAK` case, last inside `describe("health-circuit pick: the inline half-open probe", () => {`:

Import change: add one import line between the `judge-dispatch` and `judge-rotation` imports. Insert the new case after the `the cap reads at HEALTH_CAP_STREAK` case, last inside `describe("health-circuit pick: the inline half-open probe", () => {`:

```ts
import { judgePost } from "../src/judge-dispatch.js";
import { HARD_FAIL_TICKS_TO_CAP } from "../src/judge-health.js";
import {
  type RotationExhausted,
```

```ts
  it("pins the twin cap threshold to HARD_FAIL_TICKS_TO_CAP — the value caps and probes, the value minus one does neither", () => {
    // Seed both arms with the SYMBOL, not literals: if the local
    // HEALTH_CAP_STREAK drifts off HARD_FAIL_TICKS_TO_CAP in either
    // direction, one arm fails.
    const cappedState = freshState(twoAccounts(), new Map([[0, 4]]));
    cappedState.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP);
    const first = pickEligibleAccount(cappedState, 0);
    assert.equal(first?.index, 0); // the probe seat is open
    claimAccount(cappedState, 0);
    assert.equal(cappedState.probedThisTick.has(0), true); // the claim registers the probe
    cappedState.cooldownUntil.set(1, 10_000); // block the only other seat
    assert.equal(pickEligibleAccount(cappedState, 0), undefined); // half-open: probe spent

    // Uncapped arm, one tick below the symbol.
    const uncappedState = freshState(twoAccounts(), new Map([[0, 4]]));
    uncappedState.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP - 1);
    claimAccount(uncappedState, 0);
    assert.equal(uncappedState.probedThisTick.has(0), false); // below the threshold: no probe registered
    uncappedState.cooldownUntil.set(1, 10_000); // block the other seat
    const picked = pickEligibleAccount(uncappedState, 0);
    assert.equal(picked?.index, 0); // still dispatchable at the committed ceiling 4 (in-flight 1 < 4)
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 762: `npm test`
- [x] Knip passes: `npm run knip`
- [x] New case present once: grep `pins the twin cap threshold to HARD_FAIL_TICKS_TO_CAP` in `tests/judge-rotation.test.ts`
- [x] Symbol drives both arms: grep `healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP)` and `healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP - 1)` in `tests/judge-rotation.test.ts`

#### Manual Verification:
- [x] Diff touches only `tests/judge-rotation.test.ts`; no `src/` change and `HEALTH_CAP_STREAK` stays unexported in `src/judge-rotation.ts:68`
- [x] Capped arm asserts probe seat open, probe registered on claim, then half-open block with the other seat cooling; uncapped arm asserts no probe registered and seat still dispatchable at committed ceiling 4
- [x] Drift both ways fails: a local threshold higher than the symbol fails the capped arm; a local threshold at or below `HARD_FAIL_TICKS_TO_CAP - 1` fails the uncapped arm

---

## Phase 5: F014 probe seam and suite

### Overview

Minimal main(deps) seam plus 3 write-then-exit scenarios. d8760ff entry-guard hunks already on HEAD; content-envelope predicate stays out (D11).

**Depends on**: Phase 4 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. scripts/probe-judge.ts — MODIFY
**File**: `scripts/probe-judge.ts`
**Changes**: Replace the existing `main` (scripts/probe-judge.ts:172-238) with the seam below. `probeAccount` and `classifyDead` above it stay byte-identical.

Replace the existing `main` (scripts/probe-judge.ts:172-238) with the seam below. `probeAccount` and `classifyDead` above it stay byte-identical.

```ts
export interface ProbeJudgeDeps {
  /** Pre-resolved config. Default: loadWatcherConfig() — fail-visible, rejects. */
  config?: WatcherConfig;
  /** Env record for the default account resolver. Default: process.env. Ignored when resolveAccounts is injected. */
  env?: Record<string, string | undefined>;
  /** Account-pool resolution. Default: resolveJudgeConfig. */
  resolveAccounts?: typeof resolveJudgeConfig;
  /** One account's whole probe leg. Default: probeAccount above. */
  probeAccount?: typeof probeAccount;
  /** Ceilings writer. Default: writeCeilingsAtomic. */
  writeCeilings?: typeof writeCeilingsAtomic;
  /** Millisecond clock for the probedAt stamp. Default: Date.now. */
  now?: () => number;
}

/**
 * The probe entry, importable for the offline suite (F014): every IO leg
 * is injectable through ProbeJudgeDeps, defaults resolve lazily to the
 * production legs, and the function RETURNS its exit code instead of
 * calling process.exit — the entry guard below maps the code. The order
 * is load-bearing and unchanged: ceilings (with probedAt) are written
 * BEFORE the dead-account gate, so a red run still records its readings
 * here (the Commit-ceilings step being green-only is what keeps a red
 * probe from starting the freshness window). Account-resolution failure
 * returns 1 before any probe or write. Config-load failure still
 * rejects, exactly as the unguarded entry did.
 */
export async function main(deps: ProbeJudgeDeps = {}): Promise<number> {
  // Read once at startup; a missing or malformed file fails the probe loudly.
  const config = deps.config ?? (await loadWatcherConfig());
  const resolveAccounts = deps.resolveAccounts ?? resolveJudgeConfig;
  const runProbeAccount = deps.probeAccount ?? probeAccount;
  const writeCeilings = deps.writeCeilings ?? writeCeilingsAtomic;
  const now = deps.now ?? Date.now;
  let accounts: LlmAccount[];
  try {
    accounts = [...resolveAccounts(deps.env ?? process.env)];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`probe: ${message}`);
    return 1;
  }

  // All accounts probe CONCURRENTLY (2026-11-07, Actions run 42354544399):
  // wall time is the slowest single account, not the sum. Ramping levels
  // stay sequential within an account (probeAccount); only the accounts
  // interleave. probeFetch converts network failures to failed outcomes, so a
  // rejection here is an unexpected bug — containment keeps the other
  // accounts' readings alive.
  const settled = await Promise.allSettled(
    accounts.map((account, index) => runProbeAccount(index, account, config)),
  );
  const ceilings: Record<string, number> = {};
  const dead: string[] = [];
  for (const [index, account] of accounts.entries()) {
    const label = `account ${index + 1} (${account.baseUrl})`;
    const outcome = settled[index];
    if (outcome?.status !== "fulfilled") {
      const reason = outcome?.status === "rejected" ? String(outcome.reason) : "missing result";
      dead.push(`${label} — probe crashed: ${reason}`);
      continue;
    }
    const { probe, ceiling } = outcome.value;
    // File key = trimmed baseUrl (resolveCeilings trims both sides). Twins
    // sharing a baseUrl share one reading — last write wins; one entry per
    // endpoint is the file's shape.
    ceilings[account.baseUrl.trim()] = ceiling;
    const cause = classifyDead(probe);
    if (cause !== null) {
      dead.push(`${label} — ${cause}`);
    }
  }

  // Live-only persistence BEFORE the dead gate: this run's readings ARE the
  // whole file — no merge with previous content, no staleness logic (the
  // probe runs dispatch-only, so readings legitimately age for days). A
  // dead account's 0 (broken ramp) floors at 1 in the reader with a
  // warning — the honest signal for a rotten key.
  // The freshness clock (Phase 9): epoch seconds the watch.yml gate reads.
  // Stamped on every SUCCESSFUL probe - bytes change even when the ceilings
  // are identical, so the Commit ceilings no-op guard cannot strand the
  // gate on a stale window. The COMMIT only lands on a green gate (the
  // Commit step is skipped on failure), so a red probe never starts a
  // window.
  ceilings.probedAt = Math.floor(now() / 1000);
  await writeCeilings(ceilings, JUDGE_CEILINGS_PATH, now);
  const ceilingCount = Object.keys(ceilings).length - 1; // minus probedAt
  console.log(`probe: committed ${ceilingCount} ceiling(s) + probedAt to ${JUDGE_CEILINGS_PATH}`);

  if (dead.length > 0) {
    console.error("probe: DEAD account(s) — failing the gating probe:");
    for (const line of dead) {
      console.error(`probe:   ${line}`);
    }
    return 1;
  }
  console.log("probe: all accounts verified — gating probe passed");
  return 0;
}
```

Replace the entry-guard body (`await main();`, scripts/probe-judge.ts:240-242):

```ts
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main());
}
```

#### 2. tests/probe-judge.test.ts — NEW
**File**: `tests/probe-judge.test.ts`
**Changes**: /**

```ts
/**
 * Offline suite for the probe entry seam (F014): main(deps) returns its
 * exit code instead of exiting, so the write-before-gate order is
 * pinnable without a network, a config file, or a live
 * state/judge-ceilings.json write. Importing scripts/probe-judge.js here
 * is also the entry-guard pin — a side-effecting import would load
 * watcher.config.json and launch the live probe.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type ProbeJudgeDeps, main } from "../scripts/probe-judge.js";
import type { WatcherConfig } from "../src/config-file.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { CeilingsFile } from "../src/judge-ceilings.js";
import type { ProbeOutcome } from "../src/judge-ramp.js";

/** One account; the padded baseUrl pins the trimmed ceilings-file key. */
const ACCOUNT: LlmAccount = {
  baseUrl: " https://probe.api/v1 ",
  apiKey: "key",
  model: "model",
};

const CONFIG: WatcherConfig = {
  keywords: ["frontend developer"],
  candidateTerms: [],
  negativeKeywords: [],
  surfaces: [],
  platforms: { linkedin: false, threads: true },
  recencyHours: 48,
  reasoningEffort: "low",
  scrollRounds: 5,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

/** Fixed millisecond clock; probedAt must read exactly 1_700_000_000. */
const NOW_MS = 1_700_000_000_000;

/** A whole-probeAccount fake returning one scripted record per account. */
function legReturning(
  minimal: ProbeOutcome,
  ceiling: number,
): NonNullable<ProbeJudgeDeps["probeAccount"]> {
  return async (index, account) => ({
    probe: {
      position: index + 1,
      label: `account ${index + 1} (${account.baseUrl})`,
      minimal,
      bulk: { kind: "ok" },
      bulkAgain: { kind: "ok" },
      ceiling,
    },
    ceiling,
  });
}

/** Bounded macrotask flush until the fake writer has been entered. */
async function flushUntilWritten(written: CeilingsFile[]): Promise<void> {
  for (let attempt = 0; attempt < 50 && written.length === 0; attempt += 1) {
    await new Promise<void>((resolve) => {
      setImmediate(() => resolve());
    });
  }
}

describe("main — probe entry seam (F014)", () => {
  it("returns 1 without probing or writing when account resolution fails", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let probeCalls = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => {
        throw new Error("LLM_ACCOUNTS is required");
      },
      probeAccount: async () => {
        probeCalls += 1;
        throw new Error("unreachable");
      },
      writeCeilings: async () => {
        writes += 1;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probeCalls, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("probe: LLM_ACCOUNTS is required"),
      ),
    );
  });

  it("writes ceilings before returning 1 for a dead account — the awaited write precedes the gate", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    t.mock.method(console, "log", console.log.bind(console));
    let releaseWrite: (() => void) | undefined;
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const written: CeilingsFile[] = [];
    let mainSettled = false;
    const pending = main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      probeAccount: legReturning({ kind: "refused", status: 401 }, 4),
      writeCeilings: async (entries) => {
        written.push(entries);
        await writeGate;
      },
      now: () => NOW_MS,
    });
    const observed = pending.then(() => {
      mainSettled = true;
    });
    await flushUntilWritten(written);
    assert.equal(written.length, 1); // the write has STARTED
    assert.equal(mainSettled, false); // main still pends on it — the gate cannot fire first
    releaseWrite?.();
    assert.equal(await pending, 1);
    await observed;
    assert.equal(mainSettled, true);
    assert.deepEqual(written[0], { "https://probe.api/v1": 4, probedAt: 1_700_000_000 });
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("auth-dead: HTTP 401"),
      ),
    );
  });

  it("writes trimmed ceilings with probedAt and returns 0 when every account verifies", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const written: CeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      probeAccount: legReturning({ kind: "ok" }, 8),
      writeCeilings: async (entries) => {
        written.push(entries);
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written, [{ "https://probe.api/v1": 8, probedAt: 1_700_000_000 }]);
    assert.ok(
      logs.mock.calls.some((call) =>
        call.arguments.join(" ").includes("all accounts verified"),
      ),
    );
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 765: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Seam exported and guard-mapped: grep `export async function main(deps: ProbeJudgeDeps` and `process.exit(await main())` in `scripts/probe-judge.ts`
- [x] Awaited write precedes the dead gate: grep `await writeCeilings(ceilings, JUDGE_CEILINGS_PATH, now)` in `scripts/probe-judge.ts`
- [x] New cases present: grep `returns 1 without probing or writing when account resolution fails`, `writes ceilings before returning 1 for a dead account`, `writes trimmed ceilings with probedAt and returns 0` in `tests/probe-judge.test.ts`

#### Manual Verification:
- [x] Diff touches only `scripts/probe-judge.ts` and `tests/probe-judge.test.ts`; `probeAccount`/`classifyDead` bodies and `src/judge-ramp.ts` stay untouched
- [x] Dead case: main stays pending while the injected write gate is held, then returns 1 after release; the written map still carries the dead account's ceiling plus `probedAt`
- [x] Resolution failure: returns 1 with zero probe calls and zero writes, error line `probe: <message>`
- [x] Success: returns 0, written map keys the trimmed baseUrl with `probedAt` from the injected clock
- [x] d8760ff content-envelope predicate NOT ported: `classifyResponse` in `src/judge-ramp.ts:35-44` unchanged (locked D11 weak gate); entry-guard/config-in-main hunks were already on HEAD

---

## Phase 6: F018 Biome 2 upgrade

### Overview

Harvest f33c9e1 tooling hunks, re-run format. Gate breakage fix window applies. f33c9e1 non-Biome bumps (knip, lint-staged, @types/node, typescript, nodemailer, playwright, madge + cycles, wider format script) deferred to Slices 7/11/12 — ratified at the Slice 6 checkpoint.

**Depends on**: Phase 5 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. package.json — MODIFY
**File**: `package.json`
**Changes**: Slice 6 owns exactly one line in this file (the Biome version); lint/format scripts unchanged here (Phase 7 owns them).

```diff
-    "@biomejs/biome": "^1.9.4"
+    "@biomejs/biome": "^2.6.10",
```
#### 2. biome.json — MODIFY
**File**: `biome.json`
**Changes**: Slice 6 fence (Biome 2 migration; both F010 off entries retained verbatim in v2 shape — Phase 8 removes them):

Slice 6 fence (Biome 2 migration; both F010 off entries retained verbatim in v2 shape — Phase 8 removes them):

```ts
{
  "$schema": "https://biomejs.dev/schemas/2.6.10/schema.json",
  "files": {
    "includes": [
      "**",
      "!**/node_modules",
      "!**/state",
      "!**/.rpiv",
      "!**/.pi",
      "!**/.codebase-memory",
      "!**/.git"
    ]
  },
  "assist": {
    "enabled": true,
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "preset": "recommended",
      "style": { "noNonNullAssertion": "off" },
      "suspicious": { "noAssignInExpressions": "off" }
    }
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "double",
      "semicolons": "always"
    }
  }
}
```

#### 3. package-lock.json — MODIFY
**File**: `package-lock.json`
**Changes**: Regenerated by command, no hand edits:

```bash
npm install --package-lock-only --ignore-scripts
```

Expected diff vs HEAD: only the @biomejs/biome 1.9.4 -> 2.6.10 tree. knip, lint-staged, @types/node, typescript, nodemailer, playwright versions unchanged; no madge tree and no cycles script land here (Phases 11/12 own the lockfile follow-ups).

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 765: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Biome upgraded in package.json: grep `"@biomejs/biome": "^2.6.10"` in `package.json`
- [x] Migrated binary reports 2.6.10: `npx biome --version` prints Version: 2.6.10
- [x] v2 schema keys present: grep `schemas/2.6.10/schema.json`, `"preset": "recommended"`, `"organizeImports": "on"` in `biome.json`; grep absence of `"recommended": true` and `files.ignore` key shape `"ignore": [`
- [x] F010 disables retained verbatim: grep `"noNonNullAssertion": "off"` and `"noAssignInExpressions": "off"` in `biome.json`
- [x] Format clean over format-script scope: `npx biome format src tests scripts/probe-judge.ts scripts/fetch-linkedin.ts scripts/watch-linkedin.ts scripts/probe-linkedin.ts scripts/login-linkedin.ts scripts/reset-linkedin.ts scripts/linkedin-chain.ts scripts/replay-linkedin.ts` exits 0

#### Manual Verification:
- [x] package.json diff is exactly one line (the @biomejs/biome version); lint/format scripts unchanged in this slice
- [x] biome.json diff is key migration only (files.ignore -> files.includes, organizeImports -> assist.actions.source.organizeImports, linter.rules.recommended -> preset); formatter values and both F010 rule disables byte-identical
- [x] package-lock.json diff touches only the @biomejs/biome tree; knip, lint-staged, @types/node, typescript, nodemailer, playwright versions unchanged; no madge dependency and no cycles script (Slices 11/12 own those)
- [x] Remaining diff is mechanical only: biome safe fixes (32 organizeImports sorts, 11 lint safe fixes at probed locations incl. tests/fixture/tag-page.html lang) plus format churn in tests/commit-state-rebase.test.ts and tests/judge.test.ts; no logic/behavior edits
- [x] lint-staged and format-on-edit hook run the new binary: scripts/hooks/format-on-edit.js:34-37 resolves biome from installed node_modules (2.6.10 after install)

---

## Phase 7: F011 lint and format scope

### Overview

Directory arguments in both gates; AGENTS.md line 30 rides along (research F011). Hooks-format asymmetry recorded and closed.

**Depends on**: Phase 6 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. package.json — MODIFY
**File**: `package.json`
**Changes**: Slice 7 owns the lint and format scope lines only (directory scope; hooks enter format scope per D15).

```diff
-    "lint": "biome check src tests scripts/probe-judge.ts scripts/fetch-linkedin.ts scripts/watch-linkedin.ts scripts/probe-linkedin.ts scripts/login-linkedin.ts scripts/reset-linkedin.ts scripts/linkedin-chain.ts scripts/replay-linkedin.ts scripts/hooks",
+    "lint": "biome check src tests scripts",
-    "format": "biome format --write src tests scripts/probe-judge.ts scripts/fetch-linkedin.ts scripts/watch-linkedin.ts scripts/probe-linkedin.ts scripts/login-linkedin.ts scripts/reset-linkedin.ts scripts/linkedin-chain.ts scripts/replay-linkedin.ts",
+    "format": "biome format --write src tests scripts",
```

#### 2. AGENTS.md — MODIFY
**File**: `AGENTS.md`
**Changes**: Line 30 only (research F011: AGENTS.md lint enumeration must move with either fix):

Line 30 only (research F011: AGENTS.md lint enumeration must move with either fix):

```ts
- `npm run lint` - Biome check over `src/`, `tests/`, `scripts/probe-judge.ts`, `scripts/fetch-linkedin.ts`, `scripts/watch-linkedin.ts`, `scripts/probe-linkedin.ts`, `scripts/login-linkedin.ts`, `scripts/reset-linkedin.ts`, `scripts/linkedin-chain.ts`, `scripts/replay-linkedin.ts`, and `scripts/hooks`
+ `npm run lint` - Biome check over `src/`, `tests/`, and `scripts/`
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 765: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Directory lint line present: grep `"lint": "biome check src tests scripts"` in `package.json`
- [x] Directory format line present: grep `"format": "biome format --write src tests scripts"` in `package.json`
- [x] Enumeration gone from both gates: grep `biome check src tests scripts/probe-judge` and `biome format --write src tests scripts/probe-judge` in `package.json` return no matches
- [x] Traversal is not vacuous and skips .sh: `npx biome format scripts` prints Checked 10 files (8 scripts/*.ts + 2 scripts/hooks/*.js; commit-state-rebase.sh excluded); `npx biome check src tests scripts` prints Checked at least 87 files
- [x] Format clean over directory scope incl. hooks: `npx biome format src tests scripts` exits 0
- [x] AGENTS enumeration updated: grep `Biome check over` in `AGENTS.md` shows the directory form from the fence

#### Manual Verification:
- [x] package.json diff vs the post-Slice-6 tree is exactly the lint and format lines; every other script byte-identical; Slice 6 biome ^2.6.10 retained (merged fence above)
- [x] .sh confirmation recorded: scripts/commit-state-rebase.sh untouched and counted out above (10 checked of 11 files in scripts/); tests/commit-state-rebase.test.ts:11-13 "biome never sees .sh" stays true under traversal
- [x] Hooks-format asymmetry recorded and closed: old format excluded scripts/hooks (package.json:15; TECH_DEBT_AUDIT.md:97 "on purpose" exception, not the faulted enumeration); directory format now includes both hooks .js files in --write scope by design (D15); both were format-clean at design-time probe (Checked 2 files, no fixes) so no churn lands here; lint hooks coverage unchanged
- [x] New scripts/*.ts gains lint+format with no package.json edit (F011 silent-loss class closed); Slice 24 replay-report.ts rides directory scope automatically
- [x] AGENTS.md diff is exactly the line-30 lint enumeration; glossary entries stay Slice 35

---

## Phase 8: F010 rule refactors and enables

### Overview

Refactor all 19 flagged sites (11 non-null, 8 assign-in-expression) across 6 src + 3 test files — scope extended from the skeleton 4 files at the checkpoint on a Biome 2.6.10 per-file probe — then enable both rules repo-wide in biome.json, no override. Definite-assignment `let x!:` sites stay untouched (flagged by neither Biome 1.9.4 nor 2.6.10).

**Depends on**: Phase 7 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/email.ts — MODIFY
**File**: `src/email.ts`
**Changes**: const user = env[ENV_NAMES.gmailUser]?.trim();

```ts
  const user = env[ENV_NAMES.gmailUser]?.trim();
  const pass = env[ENV_NAMES.gmailAppPassword]?.trim();

  if (!user || !pass) {
    const missing: string[] = [];
    if (!user) missing.push(ENV_NAMES.gmailUser);
    if (!pass) missing.push(ENV_NAMES.gmailAppPassword);
    throw new Error(`email: missing required environment variables: ${missing.join(", ")}`);
  }

  return {
    user,
    pass,
    to: user,
  };
```

```ts
    if (survivors.length > 0) {
      const label = `account${survivors.length === 1 ? "" : "s"} ${survivors.join(", ")}`;
      parts.push("", `Still working this run: ${label}.`);
    }
```

#### 2. src/linkedin-fetch.ts — MODIFY
**File**: `src/linkedin-fetch.ts`
**Changes**: for (let i = order.length - 1; i > 0; i -= 1) {

```ts
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const entryI = order[i];
    const entryJ = order[j];
    if (entryI !== undefined && entryJ !== undefined) {
      order[i] = entryJ;
      order[j] = entryI;
    }
  }
```

#### 3. src/extract.ts — MODIFY
**File**: `src/extract.ts`
**Changes**: const blobRe = new RegExp(SCRIPT_BLOB_RE.source, "g");

```ts
  const blobRe = new RegExp(SCRIPT_BLOB_RE.source, "g");
  for (const match of html.matchAll(blobRe)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1] ?? "");
    } catch {
      continue; // not every data-sjs blob is JSON; skip it
    }
    collectThreadItems(parsed, rawItems);
  }
```

#### 4. src/judge.ts — MODIFY
**File**: `src/judge.ts`
**Changes**: if (verdict !== undefined) {

```ts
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
```

#### 5. src/linkedin-walk.ts — MODIFY
**File**: `src/linkedin-walk.ts`
**Changes**: // Mint the stream-order sequence SYNCHRONOUSLY, before the try and

```ts
    // Mint the stream-order sequence SYNCHRONOUSLY, before the try and
    // before the await: this is the body's FIRE order, not its completion
    // order (N046).
    seenSeq += 1;
    const seq = seenSeq;
```

#### 6. src/state.ts — MODIFY
**File**: `src/state.ts`
**Changes**: let pairs = judgedPairs[postId];

```ts
    let pairs = judgedPairs[postId];
    if (pairs === undefined) {
      pairs = {};
      judgedPairs[postId] = pairs;
    }
    for (const pairKey of pairKeys) {
```

#### 7. tests/linkedin-fetch.test.ts — MODIFY
**File**: `tests/linkedin-fetch.test.ts`
**Changes**: const cardBody = (id: string, text: string): string => {

```ts
const cardBody = (id: string, text: string): string => {
  cardSeq += 1;
  const n = cardSeq * 10;
```

```ts
    const firstBody = cardBody(idAt(1), postText(1)); // fresh — resets the streak
    const secondBody = cardBody(idAt(2), postText(2)); // seen
    const thirdBody = cardBody(idAt(3), postText(3)); // seen
    const fourthBody = cardBody(idAt(4), postText(4)); // seen — the stream-order tip
    const bodies = [firstBody, secondBody, thirdBody, fourthBody];
```

```ts
          script: {
            initialBody: firstBody,
            clickBodies: [secondBody, thirdBody, fourthBody],
            bodyGate: () => park(),
            onWait: (call) => {
              const fire = releaseAt[call];
              if (fire !== undefined) {
                const target = bodies[fire - 1];
                if (target !== undefined) gates[fire - 1]?.resolve(target);
              }
            },
          },
```

#### 8. tests/fetch-linkedin.test.ts — MODIFY
**File**: `tests/fetch-linkedin.test.ts`
**Changes**: const cardBody = (id: string, text: string): string => {

```ts
const cardBody = (id: string, text: string): string => {
  cardSeq += 1;
  const n = cardSeq * 10;
```

#### 9. tests/probe-linkedin.test.ts — MODIFY
**File**: `tests/probe-linkedin.test.ts`
**Changes**: const cardBody = (id: string, text: string): string => {

```ts
const cardBody = (id: string, text: string): string => {
  cardSeq += 1;
  const n = cardSeq * 10;
```

#### 10. biome.json — MODIFY
**File**: `biome.json`
**Changes**: Slice 8 fence (Biome 2 config with both F010 off entries removed; Phase 6 retained them):

Slice 8 fence (only change vs the Phase 6 fence: both F010 off entries removed, no override added):

Merged fence (Slice 6 fence rewritten; only change vs Slice 6: both F010 off entries removed, no override added):

```ts
{
  "$schema": "https://biomejs.dev/schemas/2.6.10/schema.json",
  "files": {
    "includes": [
      "**",
      "!**/node_modules",
      "!**/state",
      "!**/.rpiv",
      "!**/.pi",
      "!**/.codebase-memory",
      "!**/.git"
    ]
  },
  "assist": {
    "enabled": true,
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "preset": "recommended"
    }
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "double",
      "semicolons": "always"
    }
  }
}
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes with both rules enabled: `npm run lint`
- [x] Tests pass with executed count at least 765: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Both off entries gone, preset retained: grep `"noNonNullAssertion": "off"` and `"noAssignInExpressions": "off"` in `biome.json` return no matches; grep `"preset": "recommended"` in `biome.json` matches once
- [x] No override added: grep `"overrides"` in `biome.json` return no matches
- [x] matchAll refactor landed: grep `html.matchAll(blobRe)` in `src/extract.ts` matches once; grep `assign-in-while` shape `while ((match = blobRe.exec(html))` in `src/extract.ts` returns no matches
- [x] Non-null sites gone: grep `user!`, `pass!`, `survivors[0]!` in `src/email.ts`, `order[i]!` and `order[j]!` in `src/linkedin-fetch.ts`, `bodies[` + `!` forms in `tests/linkedin-fetch.test.ts` return no matches
- [x] Assign-in-expression sites gone: grep `(cardSeq += 1)`, `??= [])`, `??= {})`, `(seenSeq += 1)` in their files return no matches

#### Manual Verification:
- [x] Diff touches only the ten listed files; no logic change beyond the idiom rewrites (missing-vars message and order identical; survivors label identical for one and many; shuffle swap identical; matchAll iterates the same blobs in the same order; judgedPairs/pendingPairs/state pairs keep the same stored array/record identity)
- [x] biome.json diff vs the Slice 6 merged fence is exactly the two removed off entries; formatter values and assist block byte-identical
- [x] Definite-assignment declarations stay untouched in both test files (`let releaseFirst!:` / `let releaseSurvivor!:` / `let releaseB!:` / `let resolve!:`) — flagged by neither Biome 1.9.4 nor 2.6.10 at probe time
- [x] Later slices touching these files merge into the fences above, never append alongside: Slice 13/15 logger (email.ts), Slice 15/22 (linkedin-fetch.ts), Slice 17+ (state.ts), Slice 28 (linkedin-walk.ts neighbor fetch-threads only)

---

## Phase 9: F016 executed-count baseline

### Overview

Flat-layout assertion test first, zero glob change (D14). New suite extends the skeleton file list (Slice 8 precedent): the assertion needs a test locus, and package.json stays byte-identical. Count at least 767 (752 + 13 from Slices 1-5 + 2 here).

**Depends on**: Phase 8 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. tests/test-layout.test.ts — NEW
**File**: `tests/test-layout.test.ts`
**Changes**: Flat-layout pin (F016, D14): the test script glob is flat, so a nested suite would never run. This suite fails if any *.test.ts lands below tests/ top level, and pins the flat glob string until a recursive glob is count-proven on Windows cmd and CI bash.

Flat-layout pin (F016, D14): the test script glob is flat, so a nested suite would never run. This suite fails if any *.test.ts lands below tests/ top level, and pins the flat glob string until a recursive glob is count-proven on Windows cmd and CI bash.

```ts
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const testsDir = fileURLToPath(new URL(".", import.meta.url));

async function collectSuites(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await collectSuites(full)));
    } else if (entry.name.endsWith(".test.ts")) {
      found.push(relative(testsDir, full));
    }
  }
  return found;
}

describe("test layout", () => {
  it("keeps every suite flat so the tests/*.test.ts glob reaches it", async () => {
    const suites = await collectSuites(testsDir);
    const nested = suites.filter((suite) => suite.split(sep).length > 1);
    assert.deepEqual(nested, []);
    assert.ok(suites.length >= 37); // floor only — new top-level suites need no edit
  });

  it("pins the flat test glob in package.json until a recursive glob is count-proven", async () => {
    const pkg = JSON.parse(
      await readFile(join(testsDir, "..", "package.json"), "utf8"),
    ) as { scripts?: { test?: string } };
    assert.equal(pkg.scripts?.test, "tsx --test tests/*.test.ts");
  });
});
```

#### 2. package.json — MODIFY
**File**: `package.json`
**Changes**: Explicit no-change in this phase: `package.json` stays byte-identical (the flat test glob pin lives in `tests/test-layout.test.ts`, not here). No fence to apply to this file.

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 767: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Flat glob unchanged: grep `"test": "tsx --test tests/*.test.ts"` in `package.json` matches once; grep `tests/**/*.test.ts` in `package.json` returns no matches
- [x] New cases present: grep `keeps every suite flat so the tests/*.test.ts glob reaches it` and `pins the flat test glob in package.json` in `tests/test-layout.test.ts`

#### Manual Verification:
- [x] Diff touches only new `tests/test-layout.test.ts`; package.json vs post-Slice-7 tree byte-identical (zero glob change per D14)
- [x] Assertion walks tests/ recursively: a nested *.test.ts (e.g. under tests/fixture/) fails case 1; fixture non-test files and judge-helpers.ts pass; top-level additions need no test edit (floor 37, not exact count)
- [x] Executed-count proof, not exit code alone: Windows `npm test` prints at least 767 executed with 39 suite files (37 HEAD + Slice 5 probe-judge + this file); CI bash expansion yields the same count

---

## Phase 10: F015 coverage gate

### Overview

Non-gating Node built-in coverage report (D16). Separate coverage script; test gate unchanged. CI step publishes the number, continue-on-error keeps it non-gating. No thresholds until two stable readings exist (probe at design time: all-files 87.13% line on two consecutive HEAD runs, 752 tests pass both).

**Depends on**: Phase 9 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. package.json — MODIFY
**File**: `package.json`
**Changes**: Slice 10 adds exactly one script line (no dependency, D16):

```diff
+    "coverage": "tsx --test --experimental-test-coverage tests/*.test.ts",
```

#### 2. .github/workflows/ci.yml — MODIFY
**File**: `.github/workflows/ci.yml`
**Changes**: Slice 10 adds only the coverage step (audit F015 publish-the-number). The cycles and audit steps land in Phase 12, not here.

```yaml
      - name: Test
        run: npm test
+
+      - name: Coverage report (non-gating)
+        continue-on-error: true
+        run: npm run coverage
 
      - name: Unused exports
        run: npm run knip
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 767: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Coverage script present once, test glob unchanged: grep `"coverage": "tsx --test --experimental-test-coverage tests/*.test.ts"` in `package.json` matches once; grep `"test": "tsx --test tests/*.test.ts"` in `package.json` matches once
- [x] Coverage run prints the report and exits 0: `npm run coverage` output contains `start of coverage report` and an `all files` line
- [ ] Two stable readings: two consecutive `npm run coverage` runs print identical `all files` line, branch, and funcs percentages
- [x] CI step wired non-gating: grep `Coverage report (non-gating)`, `continue-on-error: true`, `npm run coverage` in `.github/workflows/ci.yml` (run line once)

#### Manual Verification:
- [x] Diff touches only `package.json` and `.github/workflows/ci.yml`; lint/format/test/typecheck/knip scripts unchanged vs the post-Slice-7 fence; devDependencies unchanged (no new dep, D16)
- [x] Non-gating proof: the coverage step cannot red the job (`continue-on-error: true`) and cannot mask a test failure (the `Test` step is unchanged and separate)
- [ ] Stability scope recorded: all-files percentages stable across readings; per-file lines jitter (design-time probe: sleep.ts 23.53 to 11.76, judge-shared.ts 93.06 to 92.49) — no per-file threshold in this slice
- [x] Known limitation recorded: subprocess suites (e.g. commit-state-rebase) and scripts/*.ts legs driven in child processes do not merge into the in-process report; this slice claims src coverage only
- [ ] Node floor and tsx fidelity recorded: --experimental-test-coverage ships across the Node 22.x line (v22.x test-runner docs) while the design-time probe ran Node v24 — the CI run on node-version: 22 (.github/workflows/ci.yml:25) is the 22.x proof and its log must show `start of coverage report`; tsx transpilation can drift line attribution (probe: config.ts funcs 0.00% on a single-file run), so per-file lines are indicative and the all-files line is the published number

---

## Phase 11: F017 audit fix

### Overview

Lockfile-only fix first. Fresh audit read includes dev dependencies.

**Depends on**: Phase 10 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. package-lock.json — MODIFY
**File**: `package-lock.json`
**Changes**: Slice 11 owns the lockfile fix only, regenerated by command, no hand edits:

```bash
npm audit fix --package-lock-only --ignore-scripts
```

Expected diff vs post-Slice-6 tree: only `node_modules/cross-spawn` 7.0.6 -> 7.1.2 (patched floor >=7.1.1; GHSA-w3gc-668g-rf8f range >=7.0.0 <7.1.1; GHSA-ghv9-86vm-4v8m <7.1.0; GHSA-m6qr-m48x-3xhh <7.1.0). lint-staged stays 15.5.2 and execa stays 8.0.1 (execa@8.0.1 depends on cross-spawn ^7.0.3, admitting 7.1.2); package.json byte-identical.

#### 2. package.json — MODIFY
**File**: `package.json`
**Changes**: Explicit no-change in this phase: lockfile-only audit fix (D17), so `package.json` stays byte-identical vs the post-Slice-10 tree (lint-staged stays "^15.3.0"). No fence to apply to this file.

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 767: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Fresh audit is zero including dev dependencies: `npm audit` prints `found 0 vulnerabilities`; `npm audit --json` metadata.vulnerabilities shows total 0 and critical 0
- [x] Patched cross-spawn resolved in lock: `npm ls cross-spawn execa lint-staged` shows `cross-spawn@7.1.2` (implementation may resolve any patched 7.1.x >= 7.1.1 if 7.1.2 is superseded) and does not show `cross-spawn@7.0.6`
- [x] lint-staged range unchanged by this slice: grep `"lint-staged": "^15.3.0"` in `package.json` matches once

#### Manual Verification:
- [ ] Diff touches only `package-lock.json` in this slice; `package.json` vs the post-Slice-10 merged fence is byte-identical (zero range change, per D17)
- [ ] package-lock.json diff vs post-Slice-6 tree touches only the `node_modules/cross-spawn` entry (version/resolved/integrity); the Slice 6 biome 2.6.10 tree stays intact and no other dependency version changes
- [ ] No lint-staged major bump: audit does not force it because execa@8.0.1 `cross-spawn ^7.0.3` admits the patched 7.1.x, so D17 lockfile-only path holds
- [ ] Chain recorded: lint-staged@15.5.2 > execa@8.0.1 > cross-spawn, dev-only pre-commit exposure, shipped watcher path unaffected (TECH_DEBT_AUDIT.md:47)
- [ ] F020 CI audit gate is NOT in this slice (Slice 12 owns it); removing the critical here lets the Slice 12 gate land green, gate-first would turn main red

---

## Phase 12: F020 circular-import gate

### Overview

Madge gate rewritten from ae4e55c: gating critical audit with dev dependencies (advisory form rejected), processed-count assertion. Lands after F017 fix (Slice 11).

**Depends on**: Phase 11 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. .madgerc — NEW
**File**: `.madgerc`
**Changes**: {

```json
{
  "detectiveOptions": {
    "ts": {
      "skipTypeImports": true
    }
  }
}
```

#### 2. package.json — MODIFY
**File**: `package.json`
**Changes**: Slice 12 adds the cycles script and the madge pin only (f33c9e1 hunks, Graft B):

```diff
+    "cycles": "madge --circular --extensions ts src",
+    "madge": "^8.0.0",  (devDependencies; alphabetical after lint-staged, which stays "^15.3.0" per D17; typescript stays "^5.7.2")
```

#### 3. package-lock.json — MODIFY
**File**: `package-lock.json`
**Changes**: Regenerated by command after adding the madge pin, no hand edits:

```bash
npm install --package-lock-only --ignore-scripts
```

Expected diff vs post-Slice-11 tree: madge 8.0.0 tree only (exact added set from the lock diff at implement time). Slice 12 probe: `npm run cycles` on src/ at this slice prints Processed 37 files (38 after Phase 13 adds src/logger.ts).

#### 4. .github/workflows/ci.yml — MODIFY
**File**: `.github/workflows/ci.yml`
**Changes**: Slice 12 adds the cycles and audit steps only (the coverage step landed in Phase 10; SHA pins land in Phase 30).

```yaml
      - name: Unused exports
        run: npm run knip
+
+      - name: No runtime import cycles
+        # F020: freezes the zero-runtime-cycle property comments alone
+        # enforced. .madgerc sets detectiveOptions.ts.skipTypeImports, so
+        # type-only back-edges (erased by verbatimModuleSyntax, e.g.
+        # src/judge-rotation.ts:44) stay invisible and the first runtime
+        # cycle fails this step. Measured 2026-12-09 on src/ (37 files;
+        # 38 after Phase 13 adds src/logger.ts): Processed 37 files, exit 0
+        # with .madgerc; synthetic runtime cycle exits 1 with .madgerc,
+        # synthetic type-only cycle exits 1 only without it. Without
+        # --extensions ts madge processes 0 files and still exits 0
+        # (TECH_DEBT_AUDIT.md F020), so the step asserts a nonzero
+        # Processed count. The npm script runs the pinned devDependency,
+        # never npx — the lockfile is the pin.
+        run: |
+          out=$(npm run cycles 2>&1) || { echo "$out"; exit 1; }
+          echo "$out"
+          echo "$out" | grep -Eq "Processed [1-9][0-9]* files"
+
+      - name: Audit dependencies (fails on critical)
+        # F020: dev dependencies included — the F017 cross-spawn chain
+        # (lint-staged > execa > cross-spawn) is dev-only, so excluding
+        # dev dependencies cannot catch it and an advisory
+        # (non-blocking) step cannot fail on it. Lands after the
+        # Slice 11 lockfile fix; at the pre-fix lock this step reports
+        # 1 critical and fails by design.
+        run: npm audit --audit-level=critical
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 767: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Cycles script present once: grep `"cycles": "madge --circular --extensions ts src"` in `package.json` matches once
- [x] Madge pinned: grep `"madge": "^8.0.0"` in `package.json` matches once
- [x] Processed count nonzero: `npm run cycles` exits 0 and output matches `Processed [1-9][0-9]* files` (38 files at current src count)
- [x] Type-import skip configured: grep `skipTypeImports` in `.madgerc` matches once
- [x] Audit gate wired gating: grep `npm audit --audit-level=critical` in `.github/workflows/ci.yml` matches once; grep `--omit=dev` in `.github/workflows/ci.yml` returns no matches
- [x] Audit clean on post-Slice-11 lock: `npm audit --audit-level=critical` exits 0; `npm audit` prints `found 0 vulnerabilities`
- [x] TS peer undisturbed: grep `"typescript": "^5.7.2"` in `package.json` matches once

#### Manual Verification:
- [ ] Diff touches only `.madgerc` (NEW), `package.json` (cycles + madge lines vs post-Slice-11 fence), `package-lock.json` (madge tree only), `.github/workflows/ci.yml` (two steps after Unused exports); `watch.yml` untouched — ae4e55c freshness-gate hunk not harvested
- [ ] Gating scope: grep `continue-on-error: true` in `.github/workflows/ci.yml` matches exactly once (Slice 10 coverage step); cycles and audit steps carry no such key
- [ ] Zero-work class closed: dropping `--extensions ts` from the cycles script makes the CI step fail at the grep assertion even though madge itself exits 0 (2026-12-09 probe: `Processed 0 files`)
- [ ] f33c9e1 non-madge majors absent: knip, lint-staged, @types/node, typescript, nodemailer, playwright versions unchanged vs post-Slice-11 fence
- [ ] Detector semantics recorded, not claimed from ae4e55c branch: synthetic runtime cycle exit 1 with `.madgerc`; synthetic type-only cycle exit 1 only without `.madgerc`; current `src/` 38 files 0 cycles with or without rc (temp-dir probe 2026-12-09)

---

## Phase 13: F007a logger seam and index adoption

### Overview

New Logger type, call-time console wrappers, WatcherDeps.logger resolved before loadWatcherConfig. Bootstrap catch included. Test-file extension ratified at the checkpoint (Slice 9/12 precedent).

**Depends on**: Phase 12 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/logger.ts — NEW
**File**: `src/logger.ts`
**Changes**: /**

```ts
/**
 * The shared logger seam (F007): three methods, each taking one
 * pre-formatted string — every call site in src passes exactly one
 * pre-prefixed string, so the seam adds no formatting of its own.
 * defaultLogger wraps the console methods at call time (arrow bodies,
 * never captured references): a method lookup happens on each call, so
 * tests that spy on console via t.mock.method keep capturing the
 * production default's output. No prefix and no timestamp is added —
 * workflow log lines stay byte-identical to the direct console calls
 * they replace.
 */
export interface Logger {
  /** Normal progress line. Production: console.log at call time. */
  log(message: string): void;
  /** Degraded-but-continuing line. Production: console.warn at call time. */
  warn(message: string): void;
  /** Run-failing line. Production: console.error at call time. */
  error(message: string): void;
}

/** Production default Logger for every deps.logger seam. */
export const defaultLogger: Logger = {
  log: (message) => console.log(message),
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
};
```

#### 2. src/index.ts — MODIFY
**File**: `src/index.ts`
**Changes**: Import (insert between the linkedin-payload and pipeline-helpers imports):

Import (insert between the linkedin-payload and pipeline-helpers imports):

```ts
import { type Logger, defaultLogger } from "./logger.js";
```

heartbeat (trailing logger param with production default; both console sites swap, strings unchanged):

```ts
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
```

flushAndSendExhaustionAlarm (optional deps field — existing test literals at tests/index.test.ts:1545,1560 stay valid):

```ts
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
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`email: exhaustion alarm not sent — ${message}`);
  }
}
```

WatcherDeps field (appended after sleepFn):

```ts
  /** Park wait for the judge's cooldown parking. Default: the judge module's sleep. */
  readonly sleepFn?: (ms: number) => Promise<void>;
  /** Line sink for every line this module prints (the F007 seam). Default:
   *  defaultLogger — call-time console wrappers, so lines stay byte-identical
   *  and console spies in tests keep capturing them. */
  readonly logger?: Logger;
```

runWatcher resolution (before loadWatcherConfig, research F007) and logger plumbing — all 22 remaining console.log/console.warn sites in the runWatcher body become logger.log/logger.warn with the argument string byte-identical (platforms :246, surfaces :254, linkedin belt warn :307, timing fetch :321, extract :323, recency :331, degraded warn :354, parked :363, Gate-1 timing+no-new-matches :411-412, state candidates :415, timing availability :425, availability count :427, sit-out lines :431, all-down skip :445, timing judge :487, judge summary :510, Gate-2 timing+no-new-matches :523-525, orphan warns :555/:561, timing notify :578); helper calls pass the resolved logger:

```ts
export async function runWatcher(deps: WatcherDeps = {}): Promise<WatcherRun> {
  const env = deps.env ?? process.env;
  const logger = deps.logger ?? defaultLogger;
  const config = deps.config ?? (await loadWatcherConfig());
```

```ts
        threadsPosts = await fetchLoggedOutPosts(surfaces, deps.contextFactory, logger);
```

```ts
    const { durationMs: notifyMs } = await timeStage(() =>
      heartbeat(stats, recent, candidatePosts, config.candidateTerms, env, now, deps.transport, logger),
    );
```
(same heartbeat call shape at Gate 1 and Gate 2)

```ts
    await flushAndSendExhaustionAlarm({
      accounts: judgeAccounts,
      health,
      outcomes: { ok: [], failed: new Map<number, string>() },
      failures: availability.failures,
      env,
      transport: deps.transport,
      judgeHealthPath,
      logger,
    });
```

```ts
    const saved = await persistJudged(state, judged, judgedPairs, statePath, now(), logger);
```
(identical persistJudged call at Gate 2 and the match path)

persistJudged and fetchLoggedOutPosts (trailing logger param with production default; one console.log site each swaps):

```ts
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
```

```ts
async function fetchLoggedOutPosts(
  surfaces: readonly ResolvedSurface[],
  contextFactory?: ContextFactory,
  logger: Logger = defaultLogger,
): Promise<Post[]> {
  const fetched = await fetchSurfaces(surfaces, contextFactory);
  const posts: Post[] = [];
  for (const page of fetched) {
    const extracted = extractPosts(page.html).map((post) => ({
      ...post,
      surfaces: [{ type: page.type, value: page.value }],
    }));
    logger.log(`extract: ${page.label}: ${extracted.length} post(s)`);
    posts.push(...extracted);
  }
  return posts;
}
```

Bootstrap catch (no resolved deps exists there — defaultLogger directly; the flush call names it explicitly):

```ts
    if (isRotationExhausted(error)) {
      defaultLogger.error(`watch: FAILED — ${error.message}`);
      let episodeHandled = false;
      try {
        const bootstrapAccounts = resolveJudgeConfig(process.env);
        const healthRead = await loadAccountHealth(bootstrapAccounts);
        await flushAndSendExhaustionAlarm({
          accounts: bootstrapAccounts,
          health: healthRead,
          outcomes: error.health ?? { ok: [], failed: new Map<number, string>() },
          failures: error.failures,
          env: process.env,
          transport: undefined,
          judgeHealthPath: undefined,
          logger: defaultLogger,
        });
        episodeHandled = true;
      } catch (healthError) {
        const healthMessage =
          healthError instanceof Error ? healthError.message : String(healthError);
        defaultLogger.warn(`judge: health flush failed — ${healthMessage}`);
      }
      if (!episodeHandled) {
        try {
          await sendExhaustionEmail(error.failures, resolveEmailConfig(process.env));
        } catch (emailError) {
          const emailMessage =
            emailError instanceof Error ? emailError.message : String(emailError);
          defaultLogger.warn(`email: exhaustion alarm not sent — ${emailMessage}`);
        }
      }
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    defaultLogger.error(`watch: FAILED — ${message}`);
    process.exit(1);
```

#### 3. tests/index.test.ts — MODIFY
**File**: `tests/index.test.ts`
**Changes**: Slice 13 addition (same file, merged fence — insert before `it("sends the digest and persists judged ids when posts match"`, inside describe("runWatcher")):

Slice 13 addition (same file, merged fence — insert before `it("sends the digest and persists judged ids when posts match"`, inside describe("runWatcher")):

```ts
  it("routes runWatcher lines to the injected logger and keeps them off the console", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const consoleWarns = t.mock.method(console, "warn", console.warn.bind(console));
    const lines: string[] = [];
    const warns: string[] = [];
    const errors: string[] = [];
    const logger = {
      log: (message: string) => {
        lines.push(message);
      },
      warn: (message: string) => {
        warns.push(message);
      },
      error: (message: string) => {
        errors.push(message);
      },
    };
    const posts = [
      { id: id19(1), text: "Looking for work as a frontend developer" },
      { id: id19(2), text: "Selling an ergonomic chair, barely used" },
    ];
    const statePath = await tempStatePath("logger-seam.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      logger,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 2, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(lines.includes("watch: platforms: linkedin=on, threads=on"));
    assert.ok(lines.includes("watch: surfaces: tag/hiring"));
    assert.ok(lines.includes("state: 2 new seen post id(s)"));
    assert.ok(lines.includes("no new matches"));
    assert.ok(lines.some((line) => line.startsWith("timing: notify ")));
    const consoleLines = [...logs.mock.calls, ...consoleWarns.mock.calls].map((call) =>
      call.arguments.join(" "),
    );
    assert.ok(consoleLines.every((line) => !line.startsWith("watch: platforms")));
    assert.ok(consoleLines.every((line) => !line.startsWith("watch: surfaces")));
    assert.ok(consoleLines.every((line) => line !== "no new matches"));
    assert.deepEqual(errors, []);
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 768: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Logger seam exported: grep `export interface Logger` and `export const defaultLogger` in `src/logger.ts`; grep `readonly logger?: Logger` in `src/index.ts`
- [x] Call-time wrappers, no captured references: grep `console.log(message)`, `console.warn(message)`, `console.error(message)` in `src/logger.ts` once each; grep `log: console.log` in `src/logger.ts` returns no matches
- [x] All 32 index console sites migrated: grep `console\.(log|warn|error)` in `src/index.ts` returns no matches
- [x] Resolution before config load: `grep -n "deps.logger ?? defaultLogger" src/index.ts` line number is less than the `loadWatcherConfig()` line inside runWatcher
- [x] Bootstrap uses the default: grep `defaultLogger.error` matches twice and `defaultLogger.warn` matches twice in `src/index.ts`
- [x] Injected-logger case present: grep `routes runWatcher lines to the injected logger` in `tests/index.test.ts`

#### Manual Verification:
- [ ] Diff touches only `src/logger.ts` (NEW), `src/index.ts`, and `tests/index.test.ts`; no other src/scripts console site migrates (Slices 14/15 own the consumers)
- [ ] Byte-identical default: every migrated call passes the same string as before; defaultLogger adds no prefix or timestamp; pre-existing console-mock assertions in tests/index.test.ts are unchanged and pass via the call-time arrows
- [ ] Helper wiring: heartbeat (Gate 1 + Gate 2 calls), persistJudged (both calls), and fetchLoggedOutPosts receive the resolved logger; flushAndSendExhaustionAlarm's logger field is optional so the existing alarmDeps literals (tests/index.test.ts:1545,1560) compile unchanged; the skip-path call passes `logger`, the bootstrap call passes `defaultLogger`
- [ ] WatcherDeps.logger is optional: every pre-existing runWatcher literal without it compiles and behaves exactly as before (defaultLogger)

---

## Phase 14: F007b logger consumers scripts

### Overview

Deps-object scripts adopt logger. Console-mock assertions stay until each callee migrates.

**Depends on**: Phase 13 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. scripts/fetch-linkedin.ts — MODIFY
**File**: `scripts/fetch-linkedin.ts`
**Changes**: Import (insert between the linkedin-session and state imports):

Import (insert between the linkedin-session and state imports):

```ts
import { type LinkedInCookies, resolveLinkedInCookies } from "../src/linkedin-session.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { readSeenIdSet, stateTempPath } from "../src/state.js";
```

FetchTickDeps field (appended after haltAlarm):

```ts
  /** Halt-latch alarm. Default: sendHaltAlarm, best-effort (warn on failure). */
  haltAlarm?: (reason: string) => Promise<void>;
  /** Line sink for every line this module prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. */
  logger?: Logger;
```

handleLegDeadEpisode (logger resolved from its existing deps param; strings, channels, and marker-after-send order unchanged):

```ts
export async function handleLegDeadEpisode(
  reason: string,
  deps: FetchTickDeps = {},
): Promise<void> {
  const logger = deps.logger ?? defaultLogger;
  const marker = deps.markerPath ?? DEFAULT_MARKER;
  const env = deps.env ?? process.env;
  if (await markerExists(marker)) {
    logger.warn(`fetch-linkedin: leg still dead — ${reason} (alarm already sent this episode)`);
    return;
  }
  logger.error(`fetch-linkedin: LEG DEAD — ${reason}`);
  const sendAlarm =
    deps.alarm ??
    (async (alarmReason: string) => {
      await sendLegDeadAlarm(alarmReason, resolveEmailConfig(env));
    });
  try {
    await sendAlarm(reason);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(
      `fetch-linkedin: alarm not sent — ${message} — episode stays open; the next dead tick retries`,
    );
    return;
  }
  await writeFlagAtomic(
    marker,
    `${reason}
`,
    deps.now ?? Date.now,
  );
}
```

clearEpisodeMarker (private; resolves from the deps it already receives):

```ts
async function clearEpisodeMarker(deps: FetchTickDeps): Promise<void> {
  const logger = deps.logger ?? defaultLogger;
  const marker = deps.markerPath ?? DEFAULT_MARKER;
  if (await markerExists(marker)) {
    await rm(marker, { force: true });
    logger.log("fetch-linkedin: leg recovered — episode cleared");
  }
}
```

defaultHaltAlarm (private factory gains a trailing logger param with the production default; the fetchTick halt arm passes the resolved logger):

```ts
function defaultHaltAlarm(
  env: Record<string, string | undefined>,
  logger: Logger = defaultLogger,
): (reason: string) => Promise<void> {
  return async (reason) => {
    try {
      await sendHaltAlarm(reason, resolveEmailConfig(env));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`fetch-linkedin: latch alarm not sent — ${message}`);
    }
  };
}
```

pushPayload (exported; trailing logger param keeps every existing 3-arg test call valid; fetchTick passes its resolved logger):

```ts
export async function pushPayload(
  git: GitRunner,
  postCount: number,
  filePath: string = LINKEDIN_PAYLOAD_PATH,
  logger: Logger = defaultLogger,
): Promise<void> {
  await git(["add", filePath]);
  const staged = await git(["diff", "--cached", "--quiet"]);
  if (staged.code === 0) {
    logger.log("git: payload unchanged; nothing to commit");
    return;
  }
  const commit = await git(["commit", "-m", `linkedin: payload ${postCount} post(s)`]);
  if (commit.code !== 0) {
    throw new Error(
      `git: payload commit failed — configure the clone's git identity first (git config user.name + user.email) — git said: ${commit.output || "(no output)"}`,
    );
  }
  let lastFailure = "";
  const attempt = async (): Promise<boolean> => {
    const rebase = await git(["pull", "--rebase", "origin", "main"]);
    if (rebase.code !== 0) {
      lastFailure = rebase.output;
      logger.error(`git: rebase failed — aborting — git said: ${rebase.output || "(no output)"}`);
      const abort = await git(["rebase", "--abort"]);
      if (abort.code !== 0) {
        lastFailure = `${lastFailure}\nrebase --abort also failed (code ${abort.code}): ${abort.output}`;
      }
      return false;
    }
    const push = await git(["push"]);
    if (push.code !== 0) lastFailure = push.output;
    return push.code === 0;
  };
  const pushed = (await attempt()) || (await attempt());
  if (!pushed) {
    throw new Error(`git: payload push failed twice — git said: ${lastFailure || "(no output)"}`);
  }
  logger.log("git: pushed payload commit");
}
```

fetchTick (resolution at entry; every remaining console site in the body swaps receiver only — log/warn/error channel and argument string byte-identical):

```ts
export async function fetchTick(deps: FetchTickDeps = {}): Promise<FetchTickResult> {
  const env = deps.env ?? process.env;
  const logger = deps.logger ?? defaultLogger;
  const now = deps.now ?? Date.now;
```

Remaining fetchTick swaps (strings unchanged): no-surfaces `logger.log("fetch-linkedin: no linkedin surfaces configured — nothing to do")` (scripts/fetch-linkedin.ts:385); latch-present `logger.log("fetch-linkedin: HALT LATCH present — fetching is blocked until the operator deletes it")` (:396); halt arm `logger.error(\`fetch-linkedin: HALT LATCH TRIPPED — ${error.reason}\`)` (:452) plus `await (deps.haltAlarm ?? defaultHaltAlarm(env, logger))(error.reason);` (:453); all-faulted `logger.warn(\`fetch-linkedin: all ${error.faulted} linkedin surface(s) faulted — payload not touched, last good payload preserved\`)` (:462); zero-post `logger.log("fetch-linkedin: 0 posts — payload not touched, last good payload preserved")` (:476); payload-wrote `logger.log(\`payload: wrote ${posts.length} post(s) — ${payloadPath}\`)` (:485); push call `await pushPayload(deps.git ?? realGit, posts.length, payloadPath, logger);` (:486). Entry guard FAILED line swaps to `defaultLogger.error(\`fetch-linkedin: FAILED — ${message}\`)` (:499); the guard's `handleLegDeadEpisode(error.reason)` call is unchanged (its internal default applies).

#### 2. scripts/watch-linkedin.ts — MODIFY
**File**: `scripts/watch-linkedin.ts`
**Changes**: Import (insert between the linkedin-payload and fetch-linkedin imports):

Import (insert between the linkedin-payload and fetch-linkedin imports):

```ts
import { PAYLOAD_MAX_AGE_MS } from "../src/linkedin-payload.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { fetchTick, handleLegDeadEpisode } from "./fetch-linkedin.js";
```

RunLoopDeps field (StartLoopDeps extends RunLoopDeps and inherits it; the startLoop `...loopDeps` spread carries it into runLoop unchanged):

```ts
  /** Tick cap for the offline suite; undefined (the default) loops forever. */
  maxIterations?: number;
  /** Line sink for every line this loop prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. The default tick and leg-dead handler receive the same resolved logger. */
  logger?: Logger;
```

runLoop (logger resolved first; the default tick and default onLegDead forward it — injected tick/onLegDead fakes keep their existing signatures):

```ts
export async function runLoop(deps: RunLoopDeps = {}): Promise<void> {
  const logger = deps.logger ?? defaultLogger;
  const env = deps.env ?? envWithDotEnv();
  const tick = deps.tick ?? (() => fetchTick({ env, logger }));
  const sleepFn =
    deps.sleepFn ??
    ((ms: number): Promise<void> =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const now = deps.now ?? Date.now;
  const rng: RandomFn = deps.rng ?? Math.random;
  const wakeMinMs = deps.linkedinWakeMinMs ?? DEFAULT_WAKE_MIN_MS;
  const wakeMaxMs = deps.linkedinWakeMaxMs ?? DEFAULT_WAKE_MAX_MS;
  const onLegDead = deps.onLegDead ?? ((reason: string) => handleLegDeadEpisode(reason, { logger }));
  const max = deps.maxIterations;
  for (let iteration = 1; max === undefined || iteration <= max; iteration += 1) {
    try {
      await tick();
    } catch (error) {
      if (isLegDead(error)) {
        try {
          await onLegDead(error.reason);
        } catch (handlerError) {
          const handlerMessage =
            handlerError instanceof Error ? handlerError.message : String(handlerError);
          logger.warn(`watch-linkedin: leg-dead handler FAILED — ${handlerMessage}`);
        }
      } else {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`watch-linkedin: tick FAILED — ${message}`);
      }
    }
    const delayMs = sampleTickDelayMs(wakeMinMs, wakeMaxMs, rng);
    const wakeAt = new Date(now() + delayMs);
    const hh = String(wakeAt.getHours()).padStart(2, "0");
    const mm = String(wakeAt.getMinutes()).padStart(2, "0");
    const bandMin = Math.round(wakeMinMs / 60_000);
    const bandMax = Math.round(wakeMaxMs / 60_000);
    logger.log(
      `watch-linkedin: next wake in ~${Math.round(delayMs / 60_000)} min (${hh}:${mm} local) (band ${bandMin}-${bandMax} min)`,
    );
    await sleepFn(delayMs);
  }
}
```

startLoop (band-floor warn swaps to the resolved logger; loopDeps already carries logger into runLoop):

```ts
export async function startLoop(deps: StartLoopDeps = {}): Promise<void> {
  const logger = deps.logger ?? defaultLogger;
  const { config, ...loopDeps } = deps;
  const resolved = config ?? (await loadWatcherConfig());
```

Remaining startLoop swap: band-floor `logger.warn(\`watch-linkedin: wake band floor ${resolved.linkedinWakeMinMinutes} min reaches PAYLOAD_MAX_AGE_MS (${Math.round(PAYLOAD_MAX_AGE_MS / 60_000)} min) — wakes in the ${resolved.linkedinWakeMinMinutes}-${resolved.linkedinWakeMaxMinutes} min band can read the pushed payload stale (freshness rule: the payload must be younger than PAYLOAD_MAX_AGE_MS to count ok)\`)` (scripts/watch-linkedin.ts:149). Entry guard FAILED line swaps to `defaultLogger.error(\`watch-linkedin: FAILED — ${message}\`)` (:163).

#### 3. scripts/probe-linkedin.ts — MODIFY
**File**: `scripts/probe-linkedin.ts`
**Changes**: Import (insert between the linkedin-session and types imports):

Import (insert between the linkedin-session and types imports):

```ts
import { resolveLinkedInCookies } from "../src/linkedin-session.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import type { Post } from "../src/types.js";
```

ProbeDeps field (appended after now):

```ts
  /** Clock for the elapsed report. Default: Date.now. */
  now?: () => number;
  /** Line sink for every line this probe prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. */
  logger?: Logger;
```

runProbe resolution and loop swaps (strings and channels unchanged):

```ts
export async function runProbe(deps: ProbeDeps = {}): Promise<ProbeResult> {
  const logger = deps.logger ?? defaultLogger;
  const config = deps.config ?? (await loadWatcherConfig());
```

Remaining runProbe swaps: browser-walk `logger.log(\`probe: browser walk — content search for "${surface.value}" (scrollRounds ${config.scrollRounds}, minClicks ${minClicks}, headed on the persistent profile)\`)` (scripts/probe-linkedin.ts:189); fault-skip `logger.log(\`probe: ${surface.value} faulted — ${error.message}; trying the next surface\`)` (:222); thin-skip `logger.log(\`probe: ${surface.value} — ${posts.length} post(s), below the ${PROBE_MIN_POSTS}-post floor; trying the next surface\`)` (:229); pass lines `logger.log(\`probe: ${posts.length} post(s)\`)` (:235) and `logger.log("probe: all checks passed")` (:236). Entry guard: all six `console.error` arms swap to `defaultLogger.error` with arguments unchanged — HALT (:256), LEG DEAD (:260), all-faulted FAILED (:264), bare `error.message` for no-surfaces (:268) and floor (:272), fallback FAILED (:276) — `process.exit(1)` arms unchanged.

#### 4. scripts/login-linkedin.ts — MODIFY
**File**: `scripts/login-linkedin.ts`
**Changes**: Import (insert between the linkedin-fetch and state imports):

Import (insert between the linkedin-fetch and state imports):

```ts
import { resolveLinkedInProfileDir } from "../src/linkedin-fetch.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { stateTempPath } from "../src/state.js";
```

LoginHelperDeps field (appended after enterWait):

```ts
  /** The Enter wait for keep-open. Default: a stdin readline (production only — tests inject). */
  enterWait?: () => Promise<void>;
  /** Line sink for every line this helper prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. */
  logger?: Logger;
```

runLoginHelper resolution and swaps (strings and channels unchanged):

```ts
export async function runLoginHelper(deps: LoginHelperDeps = {}): Promise<LoginHelperResult> {
  const logger = deps.logger ?? defaultLogger;
  const env = deps.env ?? envWithDotEnv();
```

Remaining runLoginHelper swaps: browser-open `logger.log("login-linkedin: browser open — log in to LinkedIn by hand (2FA included); waiting for the session...")` (scripts/login-linkedin.ts:209); pair-captured `logger.log(\`login-linkedin: pair captured — ${cookiePath}\`)` (:224); dotEnv ternary `logger.log(dotEnvUpdated ? \`login-linkedin: ${dotEnvPath} updated with ${ENV_NAMES.linkedinCookiesFile}\` : \`login-linkedin: ${dotEnvPath} already carries the ${ENV_NAMES.linkedinCookiesFile} line\`)` (:230, multi-line call preserved, receiver only); feed warm-up `logger.log("login-linkedin: mandatory feed warm-up — loading the feed before close")` (:242) and `logger.warn(\`login-linkedin: feed warm-up FAILED — ${message} (harvest kept)\`)` (:247); keep-open `logger.log("login-linkedin: browser stays OPEN — search and scroll LinkedIn by hand now")` (:251), `logger.log("login-linkedin: while this window is open the profile is LOCKED — do NOT run probe/fetch/watch")` (:252), `logger.log("login-linkedin: press Enter in this terminal to close the browser")` (:255). Entry guard FAILED line swaps to `defaultLogger.error(\`login-linkedin: FAILED — ${message}\`)` (:280); the guard's `runLoginHelper({ keepOpen: keepOpenForArgv(process.argv) })` call is unchanged.

#### 5. scripts/linkedin-chain.ts — MODIFY
**File**: `scripts/linkedin-chain.ts`
**Changes**: Import (insert between the env-file and fetch-linkedin imports):

Import (insert between the env-file and fetch-linkedin imports):

```ts
import { envWithDotEnv } from "../src/env-file.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { type FetchTickResult, fetchTick } from "./fetch-linkedin.js";
```

ChainDeps field (appended after now; the login/probe/tick leg function types are unchanged — only the DEFAULT closures capture the resolved logger):

```ts
  /** Clock for the total-duration report. Default: Date.now. */
  now?: () => number;
  /** Line sink for every line this chain prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. The three default legs receive the same resolved logger. */
  logger?: Logger;
```

runLinkedInChain resolution, default-leg threading, and stage swaps (strings and channels unchanged):

```ts
export async function runLinkedInChain(deps: ChainDeps = {}): Promise<ChainResult> {
  const logger = deps.logger ?? defaultLogger;
  const env = deps.env ?? envWithDotEnv();
  const login = deps.login ?? ((legEnv: Env) => runLoginHelper({ env: legEnv, keepOpen: true, logger }));
  const probe = deps.probe ?? ((legEnv: Env) => runProbe({ env: legEnv, logger }));
  const tick = deps.tick ?? ((legEnv: Env) => fetchTick({ env: legEnv, logger }));
  const now = deps.now ?? Date.now;
```

Remaining runLinkedInChain swaps: stage-1 `logger.log("linkedin-chain: stage 1/3 login — log in by hand in the opened window, press Enter HERE when done")` (scripts/linkedin-chain.ts:91); stage-2 `logger.log("linkedin-chain: stage 2/3 probe — read-only walk over the configured linkedin keywords (first to clear the floor)")` (:106); stage-3 `logger.log("linkedin-chain: stage 3/3 tick — exactly one fetch tick, then stop")` (:111); tick-no-op `logger.log("linkedin-chain: tick no-op — a quiet gate held, nothing written or pushed (exit stays 0)")` (:120); done `logger.log(\`linkedin-chain: done — probe ${probeResult.postCount} post(s), tick ${tickNoop ? "no-op" : \`wrote ${tickResult.postCount} post(s)\`}, ${totalMs}ms total\`)` (:125, multi-line template preserved, receiver only). Entry guard FAILED line swaps to `defaultLogger.error(\`linkedin-chain: FAILED — ${base}${detail}\`)` (:143).

#### 6. scripts/replay-linkedin.ts — MODIFY
**File**: `scripts/replay-linkedin.ts`
**Changes**: Import (insert after the linkedin-parser import block):

Import (insert after the linkedin-parser import block):

```ts
import { type Logger, defaultLogger } from "../src/logger.js";
```

printBodyAnalysis (exported; trailing logger param with the production default keeps every existing 1-arg call valid; Slice 24 moves this function to scripts/replay-report.ts and carries this exact signature):

```ts
/** Print one body's evidence block — every line under the `replay:` prefix. */
export function printBodyAnalysis(analysis: BodyAnalysis, logger: Logger = defaultLogger): void {
  logger.log(
    `replay: body ${analysis.ordinal} — ${analysis.rootRows} root row(s), ${analysis.distinctTexts} distinct text(s), ${analysis.distinctIds} distinct id(s)`,
  );
  for (const row of analysis.rows) logger.log(rowLine(row));
  logger.log(probeLine(analysis));
  logger.log(trackingLine(analysis));
  logger.log(
    `replay: adjacency — marker→id distance within 1: ${analysis.adjacency.within1}, at 2: ${analysis.adjacency.at2}, further: ${analysis.adjacency.further}`,
  );
  logger.log(markersLine(analysis));
  logger.log(verdictLine(analysis));
}
```

ReplayDeps field (appended after readText) and runReplay resolution:

```ts
  /** Reads one capture file. Default: readFile(path, "utf8"). */
  readText?: (path: string) => Promise<string>;
  /** Line sink for the replay evidence blocks (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. runReplay forwards it to printBodyAnalysis. */
  logger?: Logger;
```

```ts
export async function runReplay(deps: ReplayDeps = {}): Promise<ReplayResult> {
  const logger = deps.logger ?? defaultLogger;
  const argv = deps.argv ?? process.argv.slice(2);
```

runReplay body swap: `printBodyAnalysis(analysis, logger);` (scripts/replay-linkedin.ts:689). Entry guard: both `console.error` arms swap to `defaultLogger.error` with arguments unchanged — bare `error.message` for the no-input usage line (:700) and `replay: FAILED — ${message}` (:704).

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 768: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Zero console in the six scripts: grep `console\.` in each of `scripts/fetch-linkedin.ts`, `scripts/watch-linkedin.ts`, `scripts/probe-linkedin.ts`, `scripts/login-linkedin.ts`, `scripts/linkedin-chain.ts`, `scripts/replay-linkedin.ts` returns no matches
- [x] Logger resolved from deps in every entry: grep `deps.logger ?? defaultLogger` in `scripts/fetch-linkedin.ts` matches 3 times (handleLegDeadEpisode, clearEpisodeMarker, fetchTick), in `scripts/watch-linkedin.ts` matches 2 times (runLoop, startLoop), and once each in `scripts/probe-linkedin.ts`, `scripts/login-linkedin.ts`, `scripts/linkedin-chain.ts`, `scripts/replay-linkedin.ts`
- [x] Composition threading landed: grep `fetchTick({ env, logger })` and `handleLegDeadEpisode(reason, { logger })` in `scripts/watch-linkedin.ts`; grep `runProbe({ env: legEnv, logger })`, `fetchTick({ env: legEnv, logger })`, and `runLoginHelper({ env: legEnv, keepOpen: true, logger })` in `scripts/linkedin-chain.ts`; grep `defaultHaltAlarm(env, logger)` and `pushPayload(deps.git ?? realGit, posts.length, payloadPath, logger)` in `scripts/fetch-linkedin.ts`; grep `printBodyAnalysis(analysis, logger)` in `scripts/replay-linkedin.ts`
- [x] Entry-guard defaults landed: grep `defaultLogger.error` in `scripts/fetch-linkedin.ts` (1), `scripts/watch-linkedin.ts` (1), `scripts/probe-linkedin.ts` (6), `scripts/login-linkedin.ts` (1), `scripts/linkedin-chain.ts` (1), `scripts/replay-linkedin.ts` (2)
- [x] Trailing-param helpers keep prior arities compiling: grep `logger: Logger = defaultLogger` in `scripts/fetch-linkedin.ts` (pushPayload, defaultHaltAlarm) and `scripts/replay-linkedin.ts` (printBodyAnalysis)

#### Manual Verification:
- [x] Diff touches only the six listed `scripts/` files; `src/logger.ts` and `src/index.ts` (Slice 13) untouched, no test file changed — every pre-existing `t.mock.method(console, ...)` assertion in tests/fetch-linkedin.test.ts, tests/watch-linkedin.test.ts, tests/probe-linkedin.test.ts, tests/login-linkedin.test.ts, tests/linkedin-chain.test.ts, tests/replay-linkedin.test.ts passes unchanged via the call-time defaultLogger arrows
- [x] Byte-identical default: every migrated call keeps its prior channel (log/warn/error) and argument string; no prefix or timestamp added by any resolved logger
- [x] Optional-field compatibility: every pre-existing deps literal and direct call compiles unchanged — handleLegDeadEpisode deps literals, pushPayload 3-arg calls (tests/fetch-linkedin.test.ts:299-414), printBodyAnalysis 1-arg calls, injected chain legs `(env) => ...` and watch tick/onLegDead fakes (leg function types unchanged in ChainDeps/RunLoopDeps)
- [x] Composition: with a logger injected at chain or loop level, the three chain stages and the watch tick + leg-dead arms route through it via the default closures; with no injection every line reaches the console exactly as before
- [x] Cross-slice merges recorded: Slice 24 moves `printBodyAnalysis(analysis, logger?)` verbatim into scripts/replay-report.ts (never append alongside this fence); Slice 18 writer migrations merge into the scripts/fetch-linkedin.ts and scripts/login-linkedin.ts fences above

---

## Phase 15: F007c logger consumers src leaves

### Overview

Remaining src console sites adopt logger module by module.

**Depends on**: Phase 14 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/fetch-threads.ts — MODIFY
**File**: `src/fetch-threads.ts`
**Changes**: Import (insert between the linkedin-walk-static and pool imports):

Import (insert between the linkedin-walk-static and pool imports):

```ts
import { isPageCloseRace } from "./linkedin-walk-static.js";
import { type Logger, defaultLogger } from "./logger.js";
import { runPool } from "./pool.js";
```

fetchSurfaces (trailing logger param with production default; worker console sites swap, strings unchanged; existing 2-argument callers stay valid):

```ts
export async function fetchSurfaces(
  surfaces: readonly ResolvedSurface[],
  contextFactory: ContextFactory = chromiumContextFactory,
  logger: Logger = defaultLogger,
): Promise<SurfaceFetch[]> {
```

```ts
        const html = await fetchOne(context, surface, logger);
```

```ts
        logger.log(`fetch: ${surface.label} OK`);
```

```ts
        logger.warn(`fetch: ${surface.label} FAILED — ${message}`);
```

fetchOne (private; trailing logger param with production default; attempt warn swaps, string unchanged):

```ts
async function fetchOne(
  context: ContextLike,
  surface: ResolvedSurface,
  logger: Logger = defaultLogger,
): Promise<string> {
```

```ts
      logger.warn(`fetch: ${surface.label} attempt ${attempt}/${MAX_ATTEMPTS} failed`);
```

AuthenticatedFetchOptions (logger rides the existing options object, the deps-object shape of Slice 14; absent means defaultLogger):

```ts
interface AuthenticatedFetchOptions {
  /** Loop bound for the walk; absent means the Threads-measured default (D4). */
  readonly scrollRounds?: number;
  /** Line sink for every line this walk prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. */
  readonly logger?: Logger;
}
```

fetchSurfacesAuthenticated (resolve beside scrollRounds; extract and FAILED sites swap, strings unchanged):

```ts
  const scrollRounds = options.scrollRounds ?? MAX_SCROLL_ROUNDS;
  const logger = options.logger ?? defaultLogger;
```

#### 2. src/linkedin-fetch.ts — MODIFY
**File**: `src/linkedin-fetch.ts`
**Changes**: Slice 15 addition (same file, merged fence): import (insert between the linkedin-walk and pool imports):

Slice 15 addition (same file, merged fence): import (insert between the linkedin-walk and pool imports):

```ts
import { walkLinkedInSurface } from "./linkedin-walk.js";
import { type Logger, defaultLogger } from "./logger.js";
import { runPool } from "./pool.js";
```

FetchLinkedInDeps field (appended after captureSink; plain optional fields match this interface):

```ts
  captureSink?: CaptureSink;
  /** Line sink for every line this module prints (the F007 seam). Default: defaultLogger — call-time console wrappers, so lines stay byte-identical and console spies in tests keep capturing them. */
  logger?: Logger;
}
```

fetchLinkedInPosts resolve (appended after the captureSink resolve; HALT, LEG DEAD, and FAILED drain-arm warns swap, strings unchanged):

```ts
  const captureSink = deps.captureSink;
  const logger = deps.logger ?? defaultLogger;
```

```ts
          logger.warn(`fetch: ${label} HALT — ${error.reason}`);
```

```ts
          logger.warn(`fetch: ${label} LEG DEAD — ${error.reason}`);
```

```ts
        logger.warn(`fetch: ${label} FAILED — ${message}`);
```

#### 3. src/judge.ts — MODIFY
**File**: `src/judge.ts`
**Changes**: Slice 15 addition (same file, merged fence): import (insert between the judge-tasks and pool imports):

Slice 15 addition (same file, merged fence): import (insert between the judge-tasks and pool imports):

```ts
import { type JudgeTask, pairKey } from "./judge-tasks.js";
import { type Logger, defaultLogger } from "./logger.js";
import { runPool } from "./pool.js";
```

judgePosts signature tail (trailing logger param with production default after tasks; existing 12-argument callers stay valid) and the three warn swaps (strings unchanged):

```ts
  negativeKeywords: readonly string[] = [],
  tasks?: readonly JudgeTask[],
  logger: Logger = defaultLogger,
): Promise<JudgeBatchResult> {
```

```ts
      logger.warn(
        `judge: skipped batch ${index} of ${batch.items.length} post(s) after an unanswered bulk call; they stay unseen and retry next run`,
      );
```

```ts
          logger.warn(`judge: skipped post ${item.task.post.id} after bulk miss and retry`);
```

```ts
      logger.warn(
        `judge: fallback call budget ${FALLBACK_CALL_BUDGET} spent — ${starved} task(s) never fell back; their pairs stay pending and retry next run`,
      );
```

#### 4. src/email.ts — MODIFY
**File**: `src/email.ts`
**Changes**: Slice 15 addition (same file, merged fence): import (insert between the linkedin-payload and types imports). sendText logs nothing and stays unchanged; each sending wrapper gains a trailing logger param with production default and its single sent-line swaps, strings unchanged:

Slice 15 addition (same file, merged fence): import (insert between the linkedin-payload and types imports). sendText logs nothing and stays unchanged; each sending wrapper gains a trailing logger param with production default and its single sent-line swaps, strings unchanged:

```ts
import type { LegLine } from "./linkedin-payload.js";
import { type Logger, defaultLogger } from "./logger.js";
import type { AccountFailure, Post } from "./types.js";
```

sendSurfaceDigest:

```ts
export async function sendSurfaceDigest(
  surface: Surface,
  posts: readonly Post[],
  config: EmailConfig,
  transport?: Transporter,
  leg?: LegLine,
  degradedAccounts?: string,
  logger: Logger = defaultLogger,
): Promise<SendDigestResult> {
```

```ts
  logger.log(
    `email: sent digest for ${renderSurface(surface)} with ${posts.length} post(s) to ${recipient}`,
  );
```

sendExhaustionEmail:

```ts
export async function sendExhaustionEmail(
  failures: readonly AccountFailure[],
  config: EmailConfig,
  transport?: Transporter,
  poolSize?: number,
  logger: Logger = defaultLogger,
): Promise<string | undefined> {
```

```ts
  logger.log(`email: sent exhaustion alarm for ${failures.length} account(s)`);
```

sendLegDeadAlarm:

```ts
export async function sendLegDeadAlarm(
  reason: string,
  config: EmailConfig,
  transport?: Transporter,
  logger: Logger = defaultLogger,
): Promise<string | undefined> {
```

```ts
  logger.log("email: sent leg-dead alarm");
```

sendHaltAlarm:

```ts
export async function sendHaltAlarm(
  reason: string,
  config: EmailConfig,
  transport?: Transporter,
  logger: Logger = defaultLogger,
): Promise<string | undefined> {
```

```ts
  logger.log("email: sent halt-latch alarm");
```

#### 5. src/index.ts — MODIFY
**File**: `src/index.ts`
**Changes**: Logger callers (C2/C4/C5): pass the resolved Phase 13 logger at every production call site of the Phase 15 seams. `const logger = deps.logger ?? defaultLogger` is already resolved in runWatcher scope.

Threads authenticated fetch options (logger rides the existing options object):

```ts
        threadsPosts = await fetchSurfacesAuthenticated(
          surfaces,
          threadsSessionPath,
          deps.contextFactory,
          { scrollRounds: config.scrollRounds, logger },
        );
```

Logged-out helper signature and inner call, plus its caller:

```ts
async function fetchLoggedOutPosts(
  surfaces: readonly ResolvedSurface[],
  contextFactory?: ContextFactory,
  logger: Logger = defaultLogger,
): Promise<Post[]> {
  const fetched = await fetchSurfaces(surfaces, contextFactory, logger);
```

```ts
        threadsPosts = await fetchLoggedOutPosts(surfaces, deps.contextFactory, logger);
```

judgePosts call site (logger is the 13th argument):

```ts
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
      logger,
    );
```

Digest and exhaustion call sites (trailing logger; exhaustion helper uses its Phase 13 optional deps.logger field, undefined falls to the default):

```ts
      await sendSurfaceDigest(
        group.surface,
        group.posts,
        emailConfig,
        deps.transport,
        linkedinLeg,
        degradedLine,
        logger,
      );
```

```ts
    await sendExhaustionEmail(
      deps.failures,
      resolveEmailConfig(deps.env),
      deps.transport,
      deps.accounts.length,
      deps.logger,
    );
```

#### 6. scripts/fetch-linkedin.ts — MODIFY
**File**: `scripts/fetch-linkedin.ts`
**Changes**: Logger callers (C3/C5): the tick deps object gains the resolved logger, and the default episode-alarm closures pass it as the trailing argument (sendLegDeadAlarm/sendHaltAlarm signatures in src/email.ts Phase 15).

```ts
    posts = await fetchLinkedInPosts(surfaces, {
      profileDir: resolveLinkedInProfileDir(env),
      contextFactory: deps.contextFactory,
      scrollRounds: config.scrollRounds,
      now,
      rng,
      minClicks: 0,
      seenIds,
      captureSink: deps.captureSink ?? makeFsCaptureSink(),
      logger,
    });
```

```ts
    (async (alarmReason: string) => {
      await sendLegDeadAlarm(alarmReason, resolveEmailConfig(env), undefined, logger);
    });
```

(Halt default closure likewise: `await sendHaltAlarm(alarmReason, resolveEmailConfig(env), undefined, logger);` with that helper's resolved logger.)

#### 7. scripts/probe-linkedin.ts — MODIFY
**File**: `scripts/probe-linkedin.ts`
**Changes**: Logger caller (C3): the probe deps object gains the runProbe resolved logger.

```ts
      posts = await fetchLinkedInPosts([surface], {
        profileDir: resolveLinkedInProfileDir(env),
        contextFactory: deps.contextFactory,
        scrollRounds: config.scrollRounds,
        now,
        minClicks,
        captureSink,
        logger,
      });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 768: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Zero console sites remain in the four files: `grep -rn "console\." src/fetch-threads.ts src/linkedin-fetch.ts src/judge.ts src/email.ts` returns no matches
- [x] Logger seam imported in all four files: `grep -c "from \"./logger.js\"" src/fetch-threads.ts src/linkedin-fetch.ts src/judge.ts src/email.ts` returns 1 per file

#### Manual Verification:
- [x] Production log lines stay byte-identical: every swapped site keeps its exact string, and defaultLogger wraps console at call time (src/logger.ts, Slice 13)
- [x] Existing console-spy tests still capture: call-through spies see defaultLogger output unchanged (count stays 768)

---

## Phase 16: F031 warnings-as-data

### Overview

validateConfig returns warnings as data. Loader-boundary sink defaults to console.warn. Duplicates stay warn-only.

**Depends on**: Phase 15 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/config-file.ts — MODIFY
**File**: `src/config-file.ts`
**Changes**: loadWatcherConfig (signature gains an optional trailing warn sink; body identical except the tail — warnings print at the loader boundary, strings unchanged):

loadWatcherConfig (signature gains an optional trailing warn sink; body identical except the tail — warnings print at the loader boundary, strings unchanged):

```ts
export async function loadWatcherConfig(
  filePath: string = CONFIG_PATH,
  warn: (message: string) => void = (message) => console.warn(message),
): Promise<WatcherConfig> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "unknown";
    throw new Error(
      `config: cannot read ${filePath} (${code}) — this file is the source of truth for surfaces, keywords, candidate terms and the recency window`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`config: ${filePath} is not valid JSON: ${message}`);
  }

  const { config, warnings } = validateConfig(parsed, filePath);
  for (const warning of warnings) warn(warning);
  return config;
}
```

validateConfig (returns warnings as data; body identical except the surfaces destructure and the return):

```ts
function validateConfig(
  parsed: unknown,
  filePath: string,
): { config: WatcherConfig; warnings: string[] } {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`config: ${filePath} must contain a JSON object`);
  }
  const record = parsed as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (!(ALLOWED_KEYS as readonly string[]).includes(key)) {
      throw new Error(
        `config: ${filePath} has unknown key "${key}" — allowed keys: ${ALLOWED_KEYS.join(", ")}`,
      );
    }
  }

  const keywords = readStringArray(record.keywords, "keywords", filePath, true);
  const candidateTerms = readStringArray(record.candidateTerms, "candidateTerms", filePath, false);
  const negativeKeywords = readNegativeKeywords(record.negativeKeywords, filePath);
  const { surfaces, warnings } = readSurfaces(record.surfaces, filePath);
  const platforms = readPlatforms(record.platforms, filePath);
  const recencyHours = readRecencyHours(record.recencyHours, filePath);
  const reasoningEffort = readReasoningEffort(record.reasoningEffort, filePath);
  const scrollRounds = readScrollRounds(record.scrollRounds, filePath);
  const linkedinWakeMinMinutes = readLinkedinWakeMinutes(
    record.linkedinWakeMinMinutes,
    "linkedinWakeMinMinutes",
    filePath,
  );
  const linkedinWakeMaxMinutes = readLinkedinWakeMinutes(
    record.linkedinWakeMaxMinutes,
    "linkedinWakeMaxMinutes",
    filePath,
  );

  return {
    config: {
      keywords,
      candidateTerms,
      negativeKeywords,
      surfaces,
      platforms,
      recencyHours,
      reasoningEffort,
      scrollRounds,
      linkedinWakeMinMinutes,
      linkedinWakeMaxMinutes,
    },
    warnings,
  };
}
```

readSurfaces (signature and final two lines; all validation above unchanged):

```ts
function readSurfaces(
  value: unknown,
  filePath: string,
): { surfaces: Surface[]; warnings: string[] } {
  const warnings = duplicateSurfaceWarnings(out, filePath);
  return { surfaces: out, warnings };
}
```

warnDuplicateSurfaces replaced by the pure duplicateSurfaceWarnings (seen/warned once-per-key logic and message string byte-identical; console.warn becomes warnings.push):

```ts
/**
 * Duplicate configured surfaces (design D7): two identical entries produce
 * one group key downstream, hence one email. The load stays valid — each
 * duplicated key yields one warning string naming the duplicate so the
 * operator can clean the config. Pure: strings are returned, not printed;
 * loadWatcherConfig owns the printing (the resolveCeilings split,
 * src/judge-ceilings.ts:55,119).
 */
function duplicateSurfaceWarnings(surfaces: readonly Surface[], filePath: string): string[] {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const warned = new Set<string>();
  for (const surface of surfaces) {
    const key = `${surface.type}|${surface.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      continue;
    }
    if (warned.has(key)) continue;
    warned.add(key);
    warnings.push(
      `config: ${filePath} duplicate surface ${surface.type} "${surface.value}" — watched once; delete the extra entry from "surfaces"`,
    );
  }
  return warnings;
}
```

#### 2. tests/config-file.test.ts — MODIFY
**File**: `tests/config-file.test.ts`
**Changes**: Slice 16 scope extension (skeleton listed `src/config-file.ts` only; Slice 9/12/13 precedent). Insert after the `stays quiet when every surface is distinct` case, last inside `describe("duplicate surfaces ...")`; `loadWatcherConfig` already imported:

Slice 16 scope extension (skeleton listed `src/config-file.ts` only; Slice 9/12/13 precedent). Insert after the `stays quiet when every surface is distinct` case, last inside `describe("duplicate surfaces ...")`; `loadWatcherConfig` already imported:

```ts
  it("routes duplicate warnings to the injected sink and keeps them off the console", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const sunk: string[] = [];
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "tag", value: "hiring" }],
    });
    const config = await loadWatcherConfig(path, (message) => {
      sunk.push(message);
    });
    assert.deepEqual(config.surfaces, [...VALID.surfaces, { type: "tag", value: "hiring" }]);
    assert.equal(sunk.length, 1);
    assert.match(sunk[0] ?? "", /duplicate surface tag "hiring"/);
    const consoleDupes = warns.mock.calls
      .map((call) => call.arguments.join(" "))
      .filter((line) => /duplicate surface/.test(line));
    assert.deepEqual(consoleDupes, []);
  });
```

#### 3. scripts/probe-linkedin.ts — MODIFY
**File**: `scripts/probe-linkedin.ts`
**Changes**: Comment-only scope extension (S3): reword the stale comment naming the deleted `warnDuplicateSurfaces` (HEAD scripts/probe-linkedin.ts:187) to name `loadWatcherConfig`'s duplicate-surface warning sink. One line, no behavior change.

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 769: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Pure warnings named and returned: grep `duplicateSurfaceWarnings` in `src/config-file.ts` (definition + readSurfaces call, no warnDuplicateSurfaces remains)
- [x] Single console site at the loader boundary: `grep -c "console.warn" src/config-file.ts` returns 1 (the default sink only)
- [x] Loader prints returned warnings: grep `for (const warning of warnings) warn(warning);` in `src/config-file.ts`
- [x] Injected-sink case present once: grep `routes duplicate warnings to the injected sink` in `tests/config-file.test.ts`

#### Manual Verification:
- [ ] Diff touches only `src/config-file.ts`, `tests/config-file.test.ts`, and `scripts/probe-linkedin.ts` (comment-only scope extension, Changes Required item 3); the five production callers of loadWatcherConfig stay untouched and WatcherConfig gains no warnings field
- [ ] Warning string byte-identical to the old console.warn line; seen/warned once-per-key logic unchanged (a key listed three times still yields one warning)
- [ ] Default path unchanged: the three pre-existing console-capture cases at tests/config-file.test.ts:486-528 pass unedited through the default sink; distinct surfaces stay quiet on both paths
- [ ] All validation errors stay throw-shaped and identical; no new export (validateConfig, readSurfaces, duplicateSurfaceWarnings stay module-private, so knip sees no orphan)

---

## Phase 17: F003a writeAtomicText helper

### Overview

Helper beside stateTempPath src/state.ts:310 with mode and errorPrefix from day one. writeStateAtomic first consumer.

**Depends on**: Phase 16 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/state.ts — MODIFY
**File**: `src/state.ts`
**Changes**: Slice 17 addition (same file, merged fence): helper inserted beside `stateTempPath` (between `stateTempPath` and the `writeStateAtomic` doc comment); `writeStateAtomic` body replaced (signature, defaults, and content build unchanged):

Slice 17 addition (same file, merged fence): helper inserted beside `stateTempPath` (between `stateTempPath` and the `writeStateAtomic` doc comment); `writeStateAtomic` body replaced (signature, defaults, and content build unchanged):

```ts
/**
 * Options for writeAtomicText: the named error head and the temp-file mode.
 * errorPrefix is the complete leading text of the failure message — the
 * throw reads `${errorPrefix} for ${filePath}: ${message}` — so the cookie
 * writer's "login-linkedin: cookie write failed" (no "atomic", D8) and the
 * flag writer's "fetch-linkedin: atomic flag write failed" both fit verbatim.
 */
interface WriteAtomicTextOptions {
  errorPrefix: string;
  /** Temp-file mode at creation; omitted keeps the plain "utf8" write form. The cookie writer passes 0o600 (F023, Slice 18). */
  mode?: number;
}

/**
 * Write text atomically (F003): mkdir, sibling-temp write, rename — the
 * body all seven writers repeated. Every failure path (directory creation,
 * content write, rename) cleans the temp file up best-effort and rejects
 * naming the target. The temp name comes only from stateTempPath. Content
 * is built by the caller before the call, so a serialization fault escapes
 * unwrapped, exactly as the writer bodies behaved. Mode, when given,
 * applies at temp creation and rides the inode through the rename — no
 * post-rename chmod window.
 */
export async function writeAtomicText(
  filePath: string,
  content: string,
  options: WriteAtomicTextOptions,
  nowMs: number = Date.now(),
): Promise<void> {
  const dir = dirname(filePath);
  const tempPath = stateTempPath(dir, nowMs);
  try {
    await mkdir(dir, { recursive: true });
    if (options.mode === undefined) {
      await writeFile(tempPath, content, "utf8");
    } else {
      await writeFile(tempPath, content, { encoding: "utf8", mode: options.mode });
    }
    await rename(tempPath, filePath);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch {
      // Best-effort cleanup of temp file
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${options.errorPrefix} for ${filePath}: ${message}`);
  }
}
```

writeStateAtomic replacement (doc comment tail adjusted; signature, defaults, and content build unchanged):

```ts
/**
 * Write state to disk atomically using a sibling temporary file and rename.
 * Guarantees that a crash or error during write leaves the target file
 * byte-identical (FRD #9, D8). The filesystem body is delegated to
 * writeAtomicText (F003) with the "state: atomic write failed" prefix;
 * the JSON content still builds here, before the helper call.
 */
export async function writeStateAtomic(
  state: AppState,
  filePath: string = STATE_PATH,
  nowMs: number = Date.now(),
): Promise<void> {
  const jsonContent = `${JSON.stringify(state, null, 2)}\n`;
  await writeAtomicText(
    filePath,
    jsonContent,
    { errorPrefix: "state: atomic write failed" },
    nowMs,
  );
}
```

#### 2. tests/state.test.ts — MODIFY
**File**: `tests/state.test.ts`
**Changes**: Scope extension (skeleton listed `src/state.ts` only; Slice 9/12/13/16 precedent): the new export needs an importer in-slice for knip, and the helper gets its own pin cases here.

Scope extension (skeleton listed `src/state.ts` only; Slice 9/12/13/16 precedent): the new export needs an importer in-slice for knip, and the helper gets its own pin cases here.

Import change (insert writeAtomicText between stateTempPath and writeStateAtomic in the ../src/state.js import block, tests/state.test.ts:6-18):

```ts
  stateTempPath,
  writeAtomicText,
  writeStateAtomic,
```

Insert after the writeStateAtomic describe (ends tests/state.test.ts:331), before describe("judgedPairs (schema v3)") at tests/state.test.ts:333:

```ts
describe("writeAtomicText", () => {
  it("writes the content through a sibling temp and leaves no temp behind", async () => {
    const target = await tempStateFile("helper-round-trip.txt");
    await writeAtomicText(
      target,
      "hello helper\n",
      { errorPrefix: "state: atomic write failed", mode: 0o600 },
      NOW,
    );
    assert.equal(await readFile(target, "utf8"), "hello helper\n");
    const leftovers = (await readdir(dirname(target))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // no temp litter — the rename consumed it
  });

  it("removes the temp file and names the target with the caller prefix when rename fails", async () => {
    const seeded = await tempStateFile("helper-rename-fail.txt", STATE);
    const base = dirname(seeded);
    const target = join(base, "helper-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail

    await assert.rejects(
      () =>
        writeAtomicText(target, "never lands\n", { errorPrefix: "state: atomic write failed" }, NOW),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^state: atomic write failed for /);
        assert.ok(error.message.includes("helper-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(base)).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 771: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Helper defined once: grep `export async function writeAtomicText` in `src/state.ts` returns 1
- [x] First consumer delegates with the state prefix: grep `errorPrefix: "state: atomic write failed"` in `src/state.ts` returns 1
- [x] One filesystem body remains in `src/state.ts`: `grep -c "await mkdir(dir" src/state.ts`, `grep -c "await rename(tempPath" src/state.ts`, and `grep -c "await unlink(tempPath" src/state.ts` each return 1
- [x] Helper importer present in-slice: grep `writeAtomicText` in `tests/state.test.ts` (import + 2 cases in describe("writeAtomicText"))
- [x] Existing rename-failure pin passes unchanged through the delegate: grep `removes the temp file and names the target when rename fails` in `tests/state.test.ts` (tests/state.test.ts:295 case, patterns at :305,325 unchanged)

#### Manual Verification:
- [x] Diff touches only `src/state.ts` and `tests/state.test.ts`; no other writer migrates in this slice (Slices 18-19 scope)
- [x] `writeStateAtomic` signature and defaults (`STATE_PATH`, `Date.now()`) unchanged; error text byte-identical: `state: atomic write failed for <path>: <message>`
- [x] JSON serialization stays in `writeStateAtomic` before the helper call, so a stringify fault escapes unwrapped exactly as the canonical body behaved
- [x] Helper carries `mode` and `errorPrefix` from day one (Graft A): state passes no mode and keeps the plain `"utf8"` write form; the `0o600` cookie mode lands with the login writer in Slice 18 (first helper case here passes mode only to exercise the object form, asserting content, not mode bits)
- [x] mkdir inside try, best-effort unlink with its comment verbatim from the canonical body; temp minted only via `stateTempPath`; WriteAtomicTextOptions stays module-private (SaveStateResult precedent, src/state.ts:34) so knip sees no orphan type export

---

## Phase 18: F003b writer migrations

### Overview

Six writers migrate. Cookie error prefix stays verbatim.

**Depends on**: Phase 17 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/judge-ceilings.ts — MODIFY
**File**: `src/judge-ceilings.ts`
**Changes**: Import change (delete the `dirname` line; every mkdir/writeFile/rename/unlink/stateTempPath use sat inside writeCeilingsAtomic):

Import change (delete the `dirname` line; every mkdir/writeFile/rename/unlink/stateTempPath use sat inside writeCeilingsAtomic):

```ts
import { readFile } from "node:fs/promises";
import { JUDGE_CEILINGS_PATH } from "./config.js";
import type { LlmAccount } from "./judge-account.js";
import { writeAtomicText } from "./state.js";
```

```ts
/**
 * Write the ceilings map atomically (sibling unique temp + rename, the
 * writeStateAtomic shape): a crashed probe never leaves a partial file.
 * The probe job is the only writer (single-writer doctrine, the
 * JUDGE_CEILINGS_PATH doc-comment in src/config.ts). The filesystem body
 * is delegated to writeAtomicText (F003) with the
 * "ceilings: atomic write failed" prefix; the JSON content still builds
 * here, before the helper call.
 */
export async function writeCeilingsAtomic(
  entries: CeilingsFile,
  filePath: string = JUDGE_CEILINGS_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(entries, null, 2)}\n`;
  await writeAtomicText(
    filePath,
    jsonContent,
    { errorPrefix: "ceilings: atomic write failed" },
    now(),
  );
}
```

#### 2. src/judge-health.ts — MODIFY
**File**: `src/judge-health.ts`
**Changes**: Import change (delete the `dirname` line; readFile stays for the reader):

Import change (delete the `dirname` line; readFile stays for the reader):

```ts
import { readFile } from "node:fs/promises";
import { JUDGE_HEALTH_PATH } from "./config.js";
import type { LlmAccount } from "./judge-account.js";
import { writeAtomicText } from "./state.js";
import type { AccountFailure } from "./types.js";
```

```ts
/**
 * Write the health envelope atomically (sibling unique temp + rename, the
 * writeStateAtomic shape): a crashed run never leaves a partial file.
 * Throws fail-visible — the flush wrappers own the best-effort policy. The
 * filesystem body is delegated to writeAtomicText (F003) with the
 * "health: atomic write failed" prefix; the JSON content still builds
 * here, before the helper call.
 */
export async function writeHealthAtomic(
  file: HealthFile,
  filePath: string = JUDGE_HEALTH_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(file, null, 2)}\n`;
  await writeAtomicText(
    filePath,
    jsonContent,
    { errorPrefix: "health: atomic write failed" },
    now(),
  );
}
```

#### 3. src/linkedin-capture.ts — MODIFY
**File**: `src/linkedin-capture.ts`
**Changes**: Import change (readdir/rm stay for retention and the readdirFn default):

Import change (readdir/rm stay for retention and the readdirFn default):

```ts
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { LINKEDIN_CAPTURES_ROOT } from "./config.js";
import { writeAtomicText } from "./state.js";
```

Doc phrase on the makeFsCaptureSink comment (src/linkedin-capture.ts:149): `stateTempPath + rename, the writePayloadAtomic shape` becomes `writeAtomicText (sibling temp + rename), the writePayloadAtomic shape`. Rest of that doc block unchanged.

Sink write block (session/target lines above unchanged; retention block below unchanged):

```ts
    await writeAtomicText(
      target,
      `${JSON.stringify(record)}\n`,
      { errorPrefix: "capture: atomic write failed" },
      now(),
    );
```

Replaces the tempPath/mkdir/writeFile/rename/try-catch block at src/linkedin-capture.ts:198-211 verbatim in behavior (error text identical).

#### 4. src/linkedin-payload.ts — MODIFY
**File**: `src/linkedin-payload.ts`
**Changes**: Import change (delete the `dirname` line; readFile stays for the reader):

Import change (delete the `dirname` line; readFile stays for the reader):

```ts
import { readFile } from "node:fs/promises";
import type { Surface } from "./config-file.js";
import { LINKEDIN_PAYLOAD_PATH } from "./config.js";
import { ACTIVITY_ID_PATTERN } from "./linkedin-parser.js";
import { writeAtomicText } from "./state.js";
import type { Post } from "./types.js";
```

```ts
/**
 * Write the payload atomically (sibling unique temp + rename, the
 * writeStateAtomic shape): a crashed tick never leaves a partial payload.
 * The filesystem body is delegated to writeAtomicText (F003) with the
 * "payload: atomic write failed" prefix; the envelope and its JSON still
 * build here, before the helper call.
 */
export async function writePayloadAtomic(
  posts: readonly Post[],
  filePath: string = LINKEDIN_PAYLOAD_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const envelope: PayloadEnvelope = {
    version: PAYLOAD_VERSION,
    writtenAt: new Date(now()).toISOString(),
    posts: [...posts],
  };
  await writeAtomicText(
    filePath,
    `${JSON.stringify(envelope, null, 2)}\n`,
    { errorPrefix: "payload: atomic write failed" },
    now(),
  );
}
```

#### 5. scripts/fetch-linkedin.ts — MODIFY
**File**: `scripts/fetch-linkedin.ts`
**Changes**: Slice 18 addition (same file, merged fence): import trims (Slice 14 logger import between linkedin-session and state stays; readFile/rm stay for markerExists/clearEpisodeMarker) and the writeFlagAtomic delegation:

Slice 18 addition (same file, merged fence): import trims (Slice 14 logger import between linkedin-session and state stays; readFile/rm stay for markerExists/clearEpisodeMarker) and the writeFlagAtomic delegation:

```ts
import { readFile, rm } from "node:fs/promises";
```

```ts
import { type LinkedInCookies, resolveLinkedInCookies } from "../src/linkedin-session.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { readSeenIdSet, writeAtomicText } from "../src/state.js";
```

```ts
/**
 * Write a flag file atomically (N049): delegated to writeAtomicText
 * (F003) — sibling temp, then rename. A crash mid-write leaves the OLD
 * file (or none), never a truncated one.
 *
 * The first-write-wins CHECK stays outside this function (D14): rename(2) is
 * atomic, but "check absent then rename" is two syscalls and Node exposes no
 * RENAME_NOREPLACE. The check is a policy read, not a lock — the loop is
 * strictly sequential (scripts/watch-linkedin.ts:79-96) and tripLatch has
 * one caller.
 *
 * The temp lands in state/ beside the flag, so .gitignore carries
 * `state/*.tmp` (N056): an untracked temp would wedge guardCheckout.
 */
async function writeFlagAtomic(path: string, content: string, now: () => number): Promise<void> {
  await writeAtomicText(
    path,
    content,
    { errorPrefix: "fetch-linkedin: atomic flag write failed" },
    now(),
  );
}
```

#### 6. scripts/login-linkedin.ts — MODIFY
**File**: `scripts/login-linkedin.ts`
**Changes**: Slice 18 addition (same file, merged fence): import trims (the whole node:fs/promises line goes — no fs use remains; dirname goes with the writer; join stays; Slice 14 logger import between linkedin-fetch and state stays) and the writeCookieFile delegation:

Slice 18 addition (same file, merged fence): import trims (the whole node:fs/promises line goes — no fs use remains; dirname goes with the writer; join stays; Slice 14 logger import between linkedin-fetch and state stays) and the writeCookieFile delegation:

```ts
import { join } from "node:path";
```

```ts
import { resolveLinkedInProfileDir } from "../src/linkedin-fetch.js";
import { type Logger, defaultLogger } from "../src/logger.js";
import { writeAtomicText } from "../src/state.js";
```

```ts
/**
 * Atomic cookie-file write (sibling unique temp + rename, the state.ts
 * precedent): a crashed harvest never leaves a partial cookie file for
 * the next command to misread. `harvestedAt` is the machine-written FR-0
 * provenance stamp — an ISO-8601 instant the CALLER computes from its own
 * clock (pinned-clock rule: the clock never enters this writer), recorded
 * verbatim beside the pair. The fetchTick gate requires it; nothing here
 * or in the session resolver age-checks it. The filesystem body is
 * delegated to writeAtomicText (F003) with the verbatim
 * "login-linkedin: cookie write failed" prefix (no "atomic", D8) and
 * temp-creation mode 0o600 (F023): the mode rides the inode through the
 * rename — no post-rename chmod window.
 */
export async function writeCookieFile(
  pair: LinkedInCookiePair,
  filePath: string,
  harvestedAt: string,
): Promise<void> {
  await writeAtomicText(
    filePath,
    `${JSON.stringify({ ...pair, harvestedAt }, null, 2)}\n`,
    { errorPrefix: "login-linkedin: cookie write failed", mode: 0o600 },
  );
}
```

Note: the duplicated first doc block at scripts/login-linkedin.ts:79-83 drops; the single surviving block is the second (complete) one opening at :84, extended as shown. The helper nowMs default (Date.now()) replaces the removed explicit stateTempPath(dir, Date.now()) temp mint; harvestedAt stays caller-supplied.

#### 7. tests/login-linkedin.test.ts — MODIFY
**File**: `tests/login-linkedin.test.ts`
**Changes**: Slice 18 addition (same file, merged fence): the `stat` import (Slice 3 added `mkdir`) and the F023 POSIX mode pin, inserted after the Slice 3 rename-failure case, last inside describe("writeCookieFile"):

Slice 18 addition (same file, merged fence): the `stat` import (Slice 3 added `mkdir`) and the F023 POSIX mode pin, inserted after the Slice 3 rename-failure case, last inside describe("writeCookieFile"):

```ts
import { mkdir, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
```

```ts
  it("writes the cookie file with mode 0o600 on POSIX (F023) — gated off win32", async (t) => {
    if (process.platform === "win32") {
      t.skip("POSIX mode bits are not enforced on win32");
      return;
    }
    const path = await workPath("cookie-mode.json");
    await writeCookieFile(
      { liAt: "AQE-live-li-at", jsessionid: '"ajax:0123456789012345678"' },
      path,
      STAMP,
    );
    const { mode } = await stat(path);
    assert.equal(mode & 0o777, 0o600);
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 772: `npm test`
- [x] Knip passes: `npm run knip`
- [x] One delegation per migrated writer: grep -c `await writeAtomicText(` returns 1 in each of `src/judge-ceilings.ts`, `src/judge-health.ts`, `src/linkedin-capture.ts`, `src/linkedin-payload.ts`, `scripts/fetch-linkedin.ts`, `scripts/login-linkedin.ts`
- [x] Error prefixes verbatim: grep `errorPrefix: "ceilings: atomic write failed"` in src/judge-ceilings.ts, `errorPrefix: "health: atomic write failed"` in src/judge-health.ts, `errorPrefix: "capture: atomic write failed"` in src/linkedin-capture.ts, `errorPrefix: "payload: atomic write failed"` in src/linkedin-payload.ts, `errorPrefix: "fetch-linkedin: atomic flag write failed"` in scripts/fetch-linkedin.ts, `errorPrefix: "login-linkedin: cookie write failed"` in scripts/login-linkedin.ts — each returns 1
- [x] Cookie mode at temp creation: grep `mode: 0o600` in `scripts/login-linkedin.ts` returns 1
- [x] F023 POSIX pin present: grep `writes the cookie file with mode 0o600 on POSIX (F023) — gated off win32` in `tests/login-linkedin.test.ts` returns 1; grep `process.platform === "win32"` in `tests/login-linkedin.test.ts` returns 1
- [x] No temp body remains in the six writer files: grep -c `stateTempPath` returns 0 in each; grep -c `await mkdir(` returns 0 in each; grep -c `await writeFile(tempPath` returns 0 in each; grep -c `await rename(tempPath` returns 0 in each
- [x] fs imports trimmed to surviving uses: `import { readFile } from "node:fs/promises"` in src/judge-ceilings.ts, src/judge-health.ts, src/linkedin-payload.ts; `import { readdir, rm } from "node:fs/promises"` in src/linkedin-capture.ts; `import { readFile, rm } from "node:fs/promises"` in scripts/fetch-linkedin.ts; grep `node:fs/promises` in scripts/login-linkedin.ts returns 0
- [x] Slice 3 rename-failure pins pass unchanged through the delegates: grep `removes the temp file and names the target when rename fails` returns 1 in each of tests/judge-ceilings.test.ts, tests/judge-health.test.ts, tests/linkedin-capture.test.ts, tests/linkedin-payload.test.ts, tests/login-linkedin.test.ts; grep `writes the episode marker atomically — a failed rename leaves no flag (N049)` in tests/fetch-linkedin.test.ts returns 1

#### Manual Verification:
- [x] Diff touches only the seven slice files (six writers + tests/login-linkedin.test.ts for the F023 pin — scope extension per Slice 9/12/13/16/17 precedent); the env writer stays untouched (Slice 19) and no other test file changes
- [x] Error texts byte-identical: `ceilings: atomic write failed for <path>: <msg>`, `health: atomic write failed for <path>: <msg>`, `capture: atomic write failed for <target>: <msg>`, `payload: atomic write failed for <path>: <msg>`, `fetch-linkedin: atomic flag write failed for <path>: <msg>`, `login-linkedin: cookie write failed for <path>: <msg>` (cookie prefix carries no "atomic", D8 verbatim)
- [x] Content bytes identical per writer (same JSON.stringify forms, same trailing newline); ceilings/health content already built before the try on disk and stays before the helper call; payload/capture/login stringify moves into the helper-call argument, so a stringify fault escapes unwrapped instead of wrapped — unreachable for the plain-data inputs (envelope/record/pair), Slice 17 helper doctrine
- [x] Clock counts preserved on the success path: payload calls now() twice (envelope stamp + temp mint argument), ceilings/health/capture/fetch call now() once (temp mint argument), login relies on the helper Date.now() default in place of its removed explicit temp mint; harvestedAt stays caller-supplied. On a stringify-fault path the temp-mint clock read drops (disk minted the temp name before stringifying in ceilings/health/payload) — a pure string mint, no file created either way
- [x] Cookie mode 0o600 applies at temp creation and rides the inode through rename (no post-rename chmod window); the POSIX mode-bit equality pin lands in tests/login-linkedin.test.ts gated off win32 via t.skip, so it asserts on POSIX CI and skips locally on Windows (F023, D9)
- [x] Capture retention block, over-bound skip, and lazy session stamp untouched; fetch first-write-wins check stays outside writeFlagAtomic with its callers unchanged

---

## Phase 19: F003c env writer migration

### Overview

Env writer migrates last. Catch shape unchanged in this move.

**Depends on**: Phase 18 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/env-file.ts — MODIFY
**File**: `src/env-file.ts`
**Changes**: Import change (delete `writeFile` — the delegated call at `src/env-file.ts:101` was its sole remaining use; `readFile` stays for the read catch):

Import change (delete `writeFile` — the delegated call at `src/env-file.ts:101` was its sole remaining use; `readFile` stays for the read catch):

```ts
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeAtomicText } from "./state.js";
```

Modified function (doc comment above unchanged; read `catch` and exact-line `return false` byte-identical; only the final write line delegates):

```ts
export async function upsertDotEnvLine(
  filePath: string,
  key: string,
  value: string,
): Promise<boolean> {
  let text = "";
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    // Absent .env: start from an empty document.
  }
  const line = `${key}=${value}`;
  const lines = text === "" ? [] : text.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const index = lines.findIndex((candidate) => candidate.startsWith(`${key}=`));
  if (index >= 0 && lines[index] === line) return false;
  if (index >= 0) lines[index] = line;
  else lines.push(line);
  await writeAtomicText(
    filePath,
    `${lines.join("\n")}\n`,
    { errorPrefix: "env-file: atomic write failed" },
  );
  return true;
}
```

#### 2. tests/env-file.test.ts — MODIFY
**File**: `tests/env-file.test.ts`
**Changes**: Scope extension (no skeleton Architecture heading existed for this file; Slice 9/12/13/16/17/18 precedent — see the Slice 19 checkpoint entry in Developer Context). Import change (add `readdir` and `dirname`; `mkdir` already imported):

Scope extension (no skeleton Architecture heading existed for this file; Slice 9/12/13/16/17/18 precedent — see the Slice 19 checkpoint entry in Developer Context). Import change (add `readdir` and `dirname`; `mkdir` already imported):

```ts
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
```

Insert last inside `describe("upsertDotEnvLine")`, after the `writes nothing when the line already carries the value` case:

```ts
  it("removes the temp file and names the target when rename fails", async () => {
    const path = await workPath("rename-target-is-a-directory");
    await mkdir(path); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => upsertDotEnvLine(path, ENV_NAMES.linkedinCookiesFile, "C:/x/cook.json"),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^env-file: atomic write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(dirname(path))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 773: `npm test`
- [x] Knip passes: `npm run knip`
- [x] One delegation: grep -c `await writeAtomicText(` in `src/env-file.ts` returns 1
- [x] Error prefix: grep `errorPrefix: "env-file: atomic write failed"` in `src/env-file.ts` returns 1
- [x] No temp body remains in `src/env-file.ts`: grep -c `stateTempPath` returns 0; grep -c `await mkdir(` returns 0; grep -c `await writeFile(tempPath` returns 0; grep -c `await rename(tempPath` returns 0
- [x] fs imports trimmed to surviving uses: grep `import { readFile } from "node:fs/promises"` in `src/env-file.ts` returns 1
- [x] Rename-failure pin present: grep `removes the temp file and names the target when rename fails` in `tests/env-file.test.ts` returns 1
- [x] Prior upsert pins present unchanged: grep `writes nothing when the line already carries the value` and `creates the file with the line when absent` in `tests/env-file.test.ts` each return 1

#### Manual Verification:
- [x] Diff touches only the two slice files (`src/env-file.ts` + `tests/env-file.test.ts` — scope extension per Slice 9/12/13/16/17/18 precedent); the `scripts/login-linkedin.ts` caller and the locked `src/state.ts` helper are unchanged
- [x] Read catch at `src/env-file.ts:90-94` and exact-line `return false` at `:98` byte-identical; the false gate stays before the helper call, so the no-op path creates no temp file and no directory (D8; research F003 env bullet)
- [x] Content bytes identical: same `${lines.join("\n")}\n` built before the helper call; `parseDotEnv` and `envWithDotEnv` untouched
- [x] Error text new but convention-shaped: `env-file: atomic write failed for <path>: <msg>` — the writer previously propagated raw writeFile errors unwrapped; the name follows the module warn prefix `env-file:` (`src/env-file.ts:30,62`) and the six-prefix pattern
- [x] Migration side effects accepted per research: mkdir creation for an absent parent directory, inode swap with default mode on rename (was in-place write preserving inode and mode); no mode passed, helper Date.now() default mints the temp (writer had no clock, `src/env-file.ts:83-87`)
- [x] Import one-way env-file -> state; `src/state.ts` imports only `./config.js` and `./types.js`, so no cycle (Slice 12 madge gate stays green)

---

## Phase 20: F001 finish helper and acquisition arm

### Overview

Shared finish-after-judge helper owns timeStage wrap, timing log, persist call, return shape. Notify closures verbatim. No helper-level catch. Clock stays Date.now default.

**Depends on**: Phase 19 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/index.ts — MODIFY
**File**: `src/index.ts`
**Changes**: Slice 20 addition (same file, merged fence): acquisition caller, Gate 2 tail, and match tail replacements, plus the two new private helpers inserted after `fetchLoggedOutPosts` (before the entry-guard comment). `persistJudged` unchanged from the Slice 13 fence above. Moved-comment citation corrected

Slice 20 addition (same file, merged fence): acquisition caller, Gate 2 tail, and match tail replacements, plus the two new private helpers inserted after `fetchLoggedOutPosts` (before the entry-guard comment). `persistJudged` unchanged from the Slice 13 fence above. Moved-comment citation corrected: `fetch-threads.ts:397-409` -> `fetch-threads.ts:361-372`, words unchanged (the stale range sits verbatim in HEAD); acquisition/Gate 2/match ranges cited at HEAD lines 274-320, 520-531, 544-585.

Acquisition caller replacement (replaces `let linkedinLeg` + the whole timeStage closure at HEAD `src/index.ts:274-320` as logger-migrated by Slice 13; the Acquisition stage comment above stays in the caller):

```ts
  const {
    value: { collected, linkedinLeg },
    durationMs: fetchMs,
  } = await timeStage(() =>
    acquirePosts(
      env,
      surfaces,
      linkedinSurfaces,
      config.scrollRounds,
      deps.contextFactory,
      linkedinFetch,
      now,
      logger,
    ),
  );
```

Gate 2 tail replacement (replaces HEAD `src/index.ts:520-531` as logger-migrated by Slice 13):

```ts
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
```

Match tail replacement (replaces HEAD `src/index.ts:544-585` as logger-migrated by Slice 13; closure body verbatim modulo indentation, legacy-payload comment at HEAD :552-554 restored):

```ts
  return await finishAfterJudge(
    async () => {
      const notifySurfaces = config.surfaces.filter((surface) =>
        surface.type === "linkedin" ? config.platforms.linkedin : config.platforms.threads,
      );
      const { groups, orphans } = groupMatchesBySurface(relevantRecords, notifySurfaces);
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
        );
      }
    },
    state,
    judged,
    judgedPairs,
    statePath,
    now,
    { judged: candidatePosts.length, matches: matches.length, skipped: pendingPairCount },
    logger,
  );
```

New helpers (insert after `fetchLoggedOutPosts`, before the entry-guard comment):

```ts
/**
 * The acquisition arm (F001): resolve the Threads session, run the
 * authenticated or logged-out Threads walk, read the LinkedIn payload
 * arm, and return both post lists plus the LinkedIn leg line. The body
 * is the former timeStage closure moved verbatim; the caller keeps the
 * timeStage wrap, the fetch timing line, and the dedupe/extract count
 * lines. The session directory dies in the finally on every path.
 */
async function acquirePosts(
  env: Record<string, string | undefined>,
  surfaces: readonly ResolvedSurface[],
  linkedinSurfaces: readonly LinkedinSurface[],
  scrollRounds: number,
  contextFactory: ContextFactory | undefined,
  linkedinFetch: (payloadPath: string, now: () => number) => Promise<PayloadRead>,
  now: () => number,
  logger: Logger = defaultLogger,
): Promise<{ collected: Post[]; linkedinLeg: LegLine | undefined }> {
  const threadsSessionPath = await resolveSession(env);
  let linkedinLeg: LegLine | undefined;
  try {
    let threadsPosts: Post[] = [];
    // An empty threads partition never reaches the walker: its all-fail
    // gate throws on zero surfaces (fetch-threads.ts:361-372). D13 keeps
    // the LinkedIn arm alive regardless of the Threads partition shape.
    if (threadsSessionPath !== null && surfaces.length > 0) {
      threadsPosts = await fetchSurfacesAuthenticated(
        surfaces,
        threadsSessionPath,
        contextFactory,
        { scrollRounds },
      );
    } else if (threadsSessionPath === null && surfaces.length > 0) {
      threadsPosts = await fetchLoggedOutPosts(surfaces, contextFactory, logger);
    }
    let linkedinPosts: Post[] = [];
    if (linkedinSurfaces.length > 0) {
      // D6/D13: the arm reads the PC leg's pushed payload. The reader is
      // total — absent/stale/malformed all degrade to a logged
      // threads-only run, never a nonzero exit — so this belt catches
      // only unanticipated faults and throwing injected stubs (D12).
      try {
        const read = await linkedinFetch(LINKEDIN_PAYLOAD_PATH, now);
        linkedinPosts = read.posts;
        linkedinLeg =
          read.detail !== undefined
            ? { status: read.leg, detail: read.detail }
            : { status: read.leg };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`fetch: linkedin payload FAILED — ${message}`);
        linkedinLeg = { status: "malformed", detail: message };
      }
    }
    // D13: ONE return. The old early returns (empty-pool guard, logged-out
    // arm) silently dropped LinkedIn posts on a linkedin-only config with
    // a Threads secret.
    return { collected: [...threadsPosts, ...linkedinPosts], linkedinLeg };
  } finally {
    // F019 pairing: the Threads session dir dies with the run. The
    // payload reader keeps no session dir (cookies ride the PC leg).
    if (threadsSessionPath !== null) await cleanupSessionDir(threadsSessionPath);
  }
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
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 773: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Finish helper defined once, module-private: grep `async function finishAfterJudge` in `src/index.ts` returns 1; grep `export async function finishAfterJudge` returns no matches
- [x] Acquisition helper defined once, module-private: grep `async function acquirePosts` in `src/index.ts` returns 1; grep `export async function acquirePosts` returns no matches; grep `acquirePosts(` returns 2 (definition + call)
- [x] Two finish call sites (Gate 2 + match): grep -c `await finishAfterJudge(` in `src/index.ts` returns 2
- [x] One persist call remains, inside the helper: grep -c `await persistJudged(` in `src/index.ts` returns 1; grep `persistJudged(state, judged, judgedPairs, statePath, now(), logger)` returns 1
- [x] Helper owns the timeStage wrap with the default clock: grep `await timeStage(notify)` in `src/index.ts` returns 1; grep `timing: notify` in `src/index.ts` returns 2 (Gate 1 inline + helper)
- [x] Acquisition internals single-sited: grep `fetchLoggedOutPosts(surfaces, contextFactory, logger)` returns 1; grep `fetch: linkedin payload FAILED` returns 1; grep `cleanupSessionDir(threadsSessionPath)` returns 1
- [x] Slice 1 pin present unchanged: grep `persists judged ids even when the Gate 2 heartbeat email fails` in `tests/index.test.ts` returns 1

#### Manual Verification:
- [x] Diff touches only `src/index.ts`; no test file changes and the executed count stays at least 773 (Slice 1 pin already landed)
- [x] Notify closures verbatim modulo indentation and the Slice 13 logger swap: Gate 2 heartbeat arguments identical; match closure body identical including the legacy-payload comment (HEAD `src/index.ts:552-554`) inside the no-stamp branch, orphan warns, `resolveEmailConfig(env)` inside the closure, empty-group skip, and the `linkedinLeg`/`degradedLine` riders on every `sendSurfaceDigest` call
- [x] No try/catch in `finishAfterJudge`: a failed digest throws through `timeStage(notify)` before persist (state untouched, digest-blocks-persist pin at tests/index.test.ts:1067-1120 HEAD passes unedited); a failed heartbeat is swallowed inside `heartbeat` itself so Gate 2 still persists (Slice 1 pin)
- [x] Gate 2 log order preserved: timing line (helper), state line (inside persistJudged), then `no new matches` logged by the caller after the helper returns, before return
- [x] Gate 1 and parked tails untouched: still inline `timeStage` heartbeat / plain return with `saved: false`, no `finishAfterJudge` call (research F001: do not merge either variant)
- [x] Clock per D6: `timeStage(notify)` keeps the `Date.now` default (no injected `deps.now`); the `now()` persist reading happens inside the helper after notify completes
- [x] Acquisition body verbatim: session guard `threadsSessionPath !== null && surfaces.length > 0` before the walker, empty threads partition never reaches the walker, logged-out fallback, LinkedIn belt catch setting the malformed leg, `finally` session cleanup, ONE return spreading threads posts before LinkedIn posts; caller fetch timing and extract count lines unchanged. One deliberate exception: the moved comment citation corrected `fetch-threads.ts:397-409` -> `fetch-threads.ts:361-372`, words unchanged
- [x] Helpers sit after `runWatcher` beside `persistJudged`/`fetchLoggedOutPosts`; no new imports (all types already imported in the Slice 13 shape) and no new exports, so knip stays green

---

## Phase 21: F004a settled pool and Threads pilot

### Overview

Additive settled variant, Threads authenticated fetch at src/fetch-threads.ts:323 migrates first. Input order preserved. Scope extended to tests/pool.test.ts at the checkpoint (skeleton listed 2 files; Slice 9/12/13/16/17/18/19 precedent); count 773 -> 776.

**Depends on**: Phase 20 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/pool.ts — MODIFY
**File**: `src/pool.ts`
**Changes**: Add only, after `runPool` (Slice 21; `runPool` itself byte-identical):

Add only, after `runPool` (Slice 21; `runPool` itself byte-identical):

```ts
/**
 * Settled sibling of runPool (F004): same claim order and width clamp —
 * both inherited by composing runPool itself, so the claim window stays
 * single-sourced — but each input position resolves to its own
 * PromiseSettledResult. Worker faults never reject the join; the caller
 * reads per-index outcomes in input order. An item the pool never
 * claimed (width 0 spawns no workers, or an undefined slot runPool
 * skips) rejects explicitly with a `never claimed` reason, so the
 * result stays index-aligned instead of sparse. The width floor stays
 * the caller's, exactly as runPool's (judgePosts wraps Math.max(1, ...)).
 */
export async function runPoolSettled<T, R>(
  items: readonly T[],
  width: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const settled: Array<PromiseSettledResult<R> | undefined> = Array.from({
    length: items.length,
  });
  await runPool(items, width, async (item, index) => {
    try {
      settled[index] = { status: "fulfilled", value: await worker(item, index) };
    } catch (reason) {
      settled[index] = { status: "rejected", reason };
    }
  });
  return settled.map(
    (outcome): PromiseSettledResult<R> =>
      outcome ?? { status: "rejected", reason: new Error("pool: item was never claimed") },
  );
}
```

#### 2. src/fetch-threads.ts — MODIFY
**File**: `src/fetch-threads.ts`
**Changes**: Slice 21 addition (same file, merged fence): the settled worker and post-join tail below replace the three Slice 15 worker snippets above (call, extract log, FAILED warn) — the worker keeps the log/warn sites at completion/failure time and throws the formatted `${label}: ${message}` error into its s

Slice 21 addition (same file, merged fence): the settled worker and post-join tail below replace the three Slice 15 worker snippets above (call, extract log, FAILED warn) — the worker keeps the log/warn sites at completion/failure time and throws the formatted `${label}: ${message}` error into its settled slot; the post-join loop then owns results/failures/empties in input order. Also update the preceding comment ("the empty-surface side channel rides the closure, the worker stays total") to the settled shape: the worker throws the formatted error into its settled slot; the post-join loop owns results/failures/empties. Import swap (existing pool import line in src/fetch-threads.ts):

```ts
import { runPool, runPoolSettled } from "./pool.js";
```

```ts
    const outcomes = await runPoolSettled(surfaces, FETCH_CONCURRENCY, async (surface) => {
      try {
        const posts = await fetchOneAuthenticated(context, surface, scrollRounds, logger);
        logger.log(`extract: ${surface.label}: ${posts.length} post(s) (authenticated)`);
        // Stamp on the return (email-per-surface): a fresh post object per
        // row — the walk's input arrays are never mutated.
        return {
          label: surface.label,
          posts: posts.map((post) => ({
            ...post,
            surfaces: [{ type: surface.type, value: surface.value }],
          })),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`fetch: ${surface.label} FAILED — ${message}`);
        throw new Error(`${surface.label}: ${message}`);
      }
    });

    const results: Post[] = [];
    const failures: string[] = [];
    const emptyLabels: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") {
        failures.push(
          outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
        );
        continue;
      }
      // A surface that yields 0 posts is NOT a thrown failure, so it never
      // reaches `failures`. Track it separately or the all-fail error below
      // lists nothing and the run dies with no diagnostic.
      if (outcome.value.posts.length === 0) emptyLabels.push(outcome.value.label);
      results.push(...outcome.value.posts);
    }
    if (results.length === 0) {
      const detail: string[] = [...failures];
      if (emptyLabels.length > 0) {
        detail.push(
          `${emptyLabels.join(", ")}: 0 post(s) extracted — the Recent tab or the graphql XHR capture yielded nothing`,
        );
      }
      throw new Error(
        `fetch: all ${surfaces.length} authenticated surface(s) failed:\n${detail.join("\n")}`,
      );
    }
    return results;
```

fetchOneAuthenticated (private; trailing logger param with production default; warn-once latch body, Recent-tab pair, scroll pair, and final OK swap, strings unchanged):

```ts
async function fetchOneAuthenticated(
  context: ContextLike,
  surface: ResolvedSurface,
  scrollRounds: number,
  logger: Logger = defaultLogger,
): Promise<Post[]> {
```

```ts
    logger.warn(
      `fetch: ${surface.label} ${arm} body fault (first this walk; further faults stay quiet) — ${message}`,
    );
```

```ts
      logger.warn(`fetch: ${surface.label} has no Recent tab — using the default view`);
```

```ts
      logger.log(`fetch: ${surface.label} has no Recent tab — the URL selects its own view`);
```

```ts
        logger.log(
          `fetch: ${surface.label} scroll ${round}: +${gained} (dry ${dryRounds}/${MAX_DRY_SCROLL_ROUNDS})`,
        );
```

```ts
        logger.log(`fetch: ${surface.label} scroll ${round}: +${gained}`);
```

```ts
    logger.log(
      `fetch: ${surface.label} OK — ${posts.size} post(s) from ${xhrBodies} XHR response(s)`,
    );
```

#### 3. tests/pool.test.ts — MODIFY
**File**: `tests/pool.test.ts`
**Changes**: Scope extension (no skeleton Architecture heading existed for this file; Slice 9/12/13/16/17/18/19 precedent — see the Slice 21 checkpoint entry in Developer Context). Import change:

Scope extension (no skeleton Architecture heading existed for this file; Slice 9/12/13/16/17/18/19 precedent — see the Slice 21 checkpoint entry in Developer Context). Import change:

```ts
import { runPool, runPoolSettled } from "../src/pool.js";
```

New describe appended after the existing runPool describe:

```ts
describe("runPoolSettled", () => {
  it("returns per-index fulfilled and rejected outcomes without rejecting", async () => {
    const outcomes = await runPoolSettled(["a", "b", "c"], 2, async (item) => {
      if (item === "b") throw new Error("worker fault");
      return item.toUpperCase();
    });
    assert.deepEqual(
      outcomes.map((outcome) => outcome.status),
      ["fulfilled", "rejected", "fulfilled"],
    );
    assert.deepEqual(
      outcomes.map((outcome) => (outcome.status === "fulfilled" ? outcome.value : null)),
      ["A", null, "C"],
    );
    const rejected = outcomes[1];
    if (rejected?.status !== "rejected") assert.fail("expected outcomes[1] rejected");
    assert.match((rejected.reason as Error).message, /worker fault/);
  });

  it("keeps input order when workers finish out of order", async () => {
    const resolvers: Array<() => void> = [];
    const pending = runPoolSettled([0, 1, 2], 3, async (item, index) => {
      await new Promise<void>((resolve) => {
        resolvers[index] = () => resolve();
      });
      return item * 10;
    });
    await new Promise<void>((resolve) => {
      setImmediate(() => resolve());
    });
    resolvers[2]?.();
    resolvers[1]?.();
    resolvers[0]?.();
    const outcomes = await pending;
    assert.deepEqual(
      outcomes.map((outcome) => (outcome.status === "fulfilled" ? outcome.value : null)),
      [0, 10, 20],
    );
  });

  it("rejects every item as never claimed at width 0 and runs nothing", async () => {
    let calls = 0;
    const outcomes = await runPoolSettled([1, 2, 3], 0, async () => {
      calls += 1;
      return 0;
    });
    assert.equal(calls, 0);
    assert.deepEqual(
      outcomes.map((outcome) => outcome.status),
      ["rejected", "rejected", "rejected"],
    );
    assert.ok(
      outcomes.every(
        (outcome) =>
          outcome.status === "rejected" &&
          outcome.reason instanceof Error &&
          /never claimed/.test(outcome.reason.message),
      ),
    );
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Settled export defined once: grep `export async function runPoolSettled` in `src/pool.ts` returns 1; grep `pool: item was never claimed` in `src/pool.ts` returns 1
- [x] Additive only: grep `export async function runPool<` in `src/pool.ts` returns 1 (runPool signature unchanged)
- [x] Importer in-slice: grep -c `runPoolSettled` in `src/fetch-threads.ts` returns 2 (import + call); grep `runPool` in `src/fetch-threads.ts` still matches the logged-out fetchSurfaces worker
- [x] Side arrays gone from the authenticated walk: grep `perSurface` in `src/fetch-threads.ts` returns 0; grep -c `emptyLabels` in `src/fetch-threads.ts` returns 4 (declare, push, length check, join — post-join accumulation, no indexed side-array writes); grep `emptyLabels\[index\]` in `src/fetch-threads.ts` returns no matches
- [x] Failure-time warn kept in worker: grep `logger.warn(`fetch: ${surface.label} FAILED` in `src/fetch-threads.ts` returns 2 (logged-out fetchSurfaces + authenticated settled worker)
- [x] New cases present: grep `returns per-index fulfilled and rejected outcomes without rejecting`, `keeps input order when workers finish out of order`, `rejects every item as never claimed at width 0 and runs nothing` in `tests/pool.test.ts` each return 1
- [x] Prior rejecting pin unchanged: grep `propagates a rejecting worker` in `tests/pool.test.ts` returns 1

#### Manual Verification:
- [x] Diff touches only `src/pool.ts`, `src/fetch-threads.ts`, and `tests/pool.test.ts` (scope extension per Slice 9/12/13/16/17/18/19 precedent); `runPool` body byte-identical; logged-out `fetchSurfaces` stays on `runPool`; LinkedIn walk untouched (Slice 22)
- [x] Input order preserved: settled array is index-aligned; results flatten in input order; all-fail detail lists failures in input order, then the single joined empties line byte-identical to HEAD (`${empties.join(", ")}: 0 post(s) extracted — ...`)
- [x] Warn/log timing preserved: `extract` log and `FAILED` warn fire inside the worker at completion/failure time with byte-identical strings (Slice 15 logger form); the post-join loop logs nothing
- [x] Stamp rides the return: fresh post objects per row, walk input arrays never mutated (comment carried from the slot-write form)
- [x] Worker faults never reject the join (rejected outcomes carry the formatted `${label}: ${message}` error); width floor stays caller-owned — width 0 runs nothing and reports every item `never claimed` (pin above)

---

## Phase 22: F004b LinkedIn settled migration

### Overview

Shuffled walk at src/linkedin-fetch.ts:236-310 migrates later. Halt and leg-dead latches stay in workers. No new test case: existing pins cover shuffle order, join priority, and all-faulted (tests/linkedin-fetch.test.ts:1042,1015,973); count stays at least 776.

**Depends on**: Phase 21 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/linkedin-fetch.ts — MODIFY
**File**: `src/linkedin-fetch.ts`
**Changes**: Slice 22 addition (same file, merged fence): the pool import in the Slice 15 block above is swapped to runPoolSettled (only that line changes; the logger lines stay); the module header contract paragraph and the FR-5 doc lines swap to the carried-index wording below; the walk body replaces the side-

Slice 22 addition (same file, merged fence): the pool import in the Slice 15 block above is swapped to runPoolSettled (only that line changes; the logger lines stay); the module header contract paragraph and the FR-5 doc lines swap to the carried-index wording below; the walk body replaces the side-array declaration through the final return (Slice 8 shuffle above unchanged, Slice 15 warns byte-identical):

```ts
 * The walk reuses runPoolSettled (F004): each worker returns its stamped
 * posts with the original surface index it carries, plain surface faults
 * throw into their settled slots, and leg-dead/halt abort via the repo's
 * drain-then-throw shape (judgePosts fallback pool, src/judge.ts;
 * fast-workflow-runtime D11) — the latches stay worker-set below. A shared
```

```ts
 * pairs with the injected rng — the navigation dispatch order varies per
 * tick while each worker carries its ORIGINAL index on its return value,
 * so the post-join sort keeps the flat() reassembly input-ordered no
 * matter how the shuffle lands.
```

```ts
  // Settled outcomes ride the join (F004): the worker returns its stamped
  // posts with the ORIGINAL surface index it carries; halt and leg-dead
  // latches stay worker-set (drain-then-throw), and a plain surface fault
  // throws into its settled slot after the FAILED warn, so the post-join
  // loop derives the fault count from rejected outcomes. Outcomes arrive
  // in SHUFFLED dispatch order — the carried index, not the array
  // position, restores the input order below.
  let deadReason: string | undefined;
  let haltReason: string | undefined;
  let outcomes: PromiseSettledResult<{ index: number; posts: Post[] } | undefined>[] = [];

  try {
    outcomes = await runPoolSettled(order, LINKEDIN_FETCH_CONCURRENCY, async (entry) => {
      const surface = entry.surface;
      const label = `linkedin/${surface.value}`;
      try {
        // Drain checks: stop claiming the moment a halt or leg-dead is
        // flagged; the join re-throws once.
        if (deadReason !== undefined || haltReason !== undefined) return undefined;
        await gate.wait();
        if (deadReason !== undefined || haltReason !== undefined) return undefined;
        const posts = await walkLinkedInSurface(context, surface, {
          scrollRounds,
          minClicks,
          seenIds,
          captureSink,
          captureOrdinal,
          nowFn: now,
        });
        // Stamp on the return (email-per-surface): the surface is a
        // LinkedinSurface, so type is always "linkedin" here. Fresh post
        // objects — the walk's parsed array is never mutated.
        return {
          index: entry.index,
          posts: posts.map((post) => ({
            ...post,
            surfaces: [{ type: surface.type, value: surface.value }],
          })),
        };
      } catch (error) {
        if (isHalt(error)) {
          // The checkpoint terminal drains like a leg-dead but lands in
          // the halt arm at the join — the account-safety latch, whose
          // alarm the operator must clear (design 2026-11-09).
          haltReason ??= error.reason;
          logger.warn(`fetch: ${label} HALT — ${error.reason}`);
          return undefined;
        }
        if (isLegDead(error)) {
          // Drain-then-throw (judgePosts D11 shape): flag, stop claiming,
          // re-throw once after the join. The tick aborts whole — partial
          // posts are discarded, never half-written.
          deadReason ??= error.reason;
          logger.warn(`fetch: ${label} LEG DEAD — ${error.reason}`);
          return undefined;
        }
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`fetch: ${label} FAILED — ${message}`);
        throw new Error(message);
      }
    });
  } finally {
    await context.close();
  }

  // Halt outranks leg-dead at the join: a checkpoint is the account-
  // safety terminal; a same-walk dead session still self-heals.
  if (haltReason !== undefined) {
    throw halt(haltReason);
  }
  if (deadReason !== undefined) {
    throw legDead(deadReason);
  }
  const faultedCount = outcomes.filter((outcome) => outcome.status === "rejected").length;
  if (surfaces.length > 0 && faultedCount === surfaces.length) {
    throw allSurfacesFaulted(faultedCount);
  }
  const fulfilled = outcomes.flatMap((outcome) =>
    outcome.status === "fulfilled" && outcome.value !== undefined ? [outcome.value] : [],
  );
  fulfilled.sort((a, b) => a.index - b.index);
  return fulfilled.flatMap((entry) => entry.posts);
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Settled pool adopted: grep -c `runPoolSettled` in `src/linkedin-fetch.ts` returns 3 (module header + import + call)
- [x] Void pool gone from this module: grep `await runPool(` in `src/linkedin-fetch.ts` returns no matches
- [x] Side array gone: grep `perSurface` in `src/linkedin-fetch.ts` returns 0
- [x] Fault count derived post-join: grep `faultedCount += 1` in `src/linkedin-fetch.ts` returns 0; grep `const faultedCount = outcomes.filter` in `src/linkedin-fetch.ts` returns 1
- [x] Latches stay in workers: grep `haltReason ??=` in `src/linkedin-fetch.ts` returns 1; grep `deadReason ??=` in `src/linkedin-fetch.ts` returns 1; grep `if (deadReason !== undefined || haltReason !== undefined) return undefined;` in `src/linkedin-fetch.ts` returns 2 (both drain checks, full line); grep -c `return undefined;` in `src/linkedin-fetch.ts` returns 4 (2 drain checks + halt arm + leg-dead arm)
- [x] Warn strings byte-identical (Slice 15 logger form): grep `logger.warn(`fetch: ${label} HALT` in `src/linkedin-fetch.ts` returns 1; LEG DEAD arm returns 1; FAILED arm returns 1
- [x] Carried index and order restoration: grep `index: entry.index` in `src/linkedin-fetch.ts` returns 1; grep `a.index - b.index` in `src/linkedin-fetch.ts` returns 1
- [x] Join priority unchanged: grep `throw halt(haltReason)` in `src/linkedin-fetch.ts` returns 1; grep `throw legDead(deadReason)` in `src/linkedin-fetch.ts` returns 1; grep `allSurfacesFaulted(faultedCount)` in `src/linkedin-fetch.ts` returns 1
- [x] Prior behavior pins present unchanged: grep `dispatches [B, C, A] under rng=0 while output stays input order`, `halts outrank leg-dead at the join`, `throws AllSurfacesFaulted with faulted === 2`, `skips a faulted navigation` in `tests/linkedin-fetch.test.ts` each return 1

#### Manual Verification:
- [x] Diff touches only `src/linkedin-fetch.ts` (merged fence: pool import line, module header contract paragraph, FR-5 doc lines, walk body); the locked Slice 8 shuffle fence and Slice 15 logger field/resolve are byte-identical; no test file changes and the executed count stays at least 776
- [x] Latches stay in workers: haltReason/deadReason set with ??= inside the worker catch, both drain checks run before and after gate.wait(), all three warns fire inside the worker at fault time with byte-identical Slice 15 logger strings; the post-join loop logs nothing
- [x] Order restoration: settled outcomes arrive in shuffled dispatch order; the carried index sorts them back to original surface order before flattening (pin: dispatches [B, C, A] under rng=0 while output stays input order)
- [x] Undefined slots never reach the return: drained, halt, and leg-dead workers fulfill undefined, but a set latch throws at the join before the return; a fulfilled zero-posts success (empty-is-success, defb8af) contributes an empty posts array and is never counted as a fault
- [x] Fault counting: faultedCount counts only rejected outcomes post-join; halt/leg-dead/drained fulfilled-undefined slots never count; all-faulted still throws with faulted === surfaces.length; a partial fault still returns survivors in input order
- [x] Join and teardown preserved: priority halt > leg-dead > all-faulted unchanged; context.close() stays in the finally before any join throw; partial posts are discarded whole on halt/leg-dead (drain-then-throw shape intact)
- [x] Stamp rides the return: fresh post objects per row with the surface pair, walk input arrays never mutated; gate, captureOrdinal, minClicks, and seenIds wiring untouched

---

## Phase 23: F002 replay mirror deletion

### Overview

Replay calls parser walker drop callback. Instrumented mirror deleted. Acceptance: grep count of textFromChildrenInstrumented is 0.

**Depends on**: Phase 22 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. scripts/replay-linkedin.ts — MODIFY
**File**: `scripts/replay-linkedin.ts`
**Changes**: Slice 23 addition (same file, merged fence): the instrumented text-walk mirror (HEAD scripts/replay-linkedin.ts:199-293) is deleted; the marker-arm harvest calls the parser's exported textFromChildren (Slice 2) whose drop callback feeds the same TextDrops counters. TEXT_WHOLE_REF_RE stays local for 

Slice 23 addition (same file, merged fence): the instrumented text-walk mirror (HEAD scripts/replay-linkedin.ts:199-293) is deleted; the marker-arm harvest calls the parser's exported textFromChildren (Slice 2) whose drop callback feeds the same TextDrops counters. TEXT_WHOLE_REF_RE stays local for collectRowCensus (HEAD :394). Diff vs HEAD + Slice 14 state:

Import block becomes:

```ts
import {
  type CardJoin,
  GRAPH_PATH_RE,
  GRAPH_WHOLE_RE,
  URN_ANYWHERE_RE,
  joinCards,
  parseFlightRows,
  textFromChildren,
} from "../src/linkedin-parser.js";
```

Module header paragraph swap:

```
- * era ended when the parser shipped the join. One local instrument
- * remains: the text walk mirrors the parser's PRIVATE textFromChildren
- * rule for rule with drop counting, so it carries its own $L-optional
- * forms.
+ * era ended when the parser shipped the join. The text harvest also
+ * rides the parser: textFromChildren's optional drop callback counts
+ * missing/seen/pathMiss per row, so the walk is never copied here.
```

TextDrops doc swap:

```
-/** $-refs the instrumented text walk dropped during one text harvest. */
+/**
+ * $-refs the parser text walk dropped during one text harvest
+ * (counted through the drop callback in the marker arm below).
+ */
```

junkCause doc swap:

```
- * Shrink-suspect / text lost: the $-refs the instrumented walk had to
- * drop name Cause B (the parser's silent branches).
+ * Shrink-suspect / text lost: the $-refs the parser walk dropped,
+ * counted through its drop callback, name Cause B.
```

Mirror block: delete HEAD lines 199-293 (copied-walk doc comment, TEXT_PATH_REF_RE at :213, instrumented function at :215-293) and keep only:

```ts
/**
 * The census walk's $L-optional whole-ref form (the historical
 * text-walk shape): collectRowCensus follows whole refs across rows
 * to gather ids and texts, so this form stays local to the replay.
 * The text harvest itself is the parser's textFromChildren — its
 * identical $L-optional forms carry the drop counting (F002).
 */
const TEXT_WHOLE_REF_RE = /^\$L?([0-9a-f]+)$/;
```

Marker-arm call swap (HEAD :417):

```
-        const text = textFromChildrenInstrumented(record.children, rows, drops);
+        const text = textFromChildren(record.children, rows, (reason) => {
+          drops[reason] += 1;
+        });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Mirror deleted: grep `textFromChildrenInstrumented` in `scripts/replay-linkedin.ts` returns 0
- [x] Path-ref regex deleted with it: grep `TEXT_PATH_REF_RE` in `scripts/replay-linkedin.ts` returns 0
- [x] Parser walker adopted at the marker arm: grep `textFromChildren(record.children, rows, (reason)` in `scripts/replay-linkedin.ts` returns 1; grep `drops[reason] += 1` returns 1
- [x] Census whole-ref form retained: grep `const TEXT_WHOLE_REF_RE` in `scripts/replay-linkedin.ts` returns 1; grep `TEXT_WHOLE_REF_RE.exec(node)` returns 1 (`collectRowCensus` visit; the deleted mirror's second use is gone)
- [x] Shrink pins unchanged: grep `text shrink-suspect (1 dropped $-ref(s))` and `text lost (shrink: 1 dropped $-ref(s))` in `tests/replay-linkedin.test.ts` each return 1

#### Manual Verification:
- [x] Diff touches only `scripts/replay-linkedin.ts` (merged fence: import block, module-header paragraph, TextDrops doc, junkCause doc, mirror block HEAD :199-293 replaced by retained-regex comment + const, marker-arm call); Slice 14 logger code byte-identical; no test file changes and the executed count stays at least 776
- [x] Drop-count equivalence rule for rule: the parser callback (Slice 2 fence) fires `missing` on a whole-ref to an absent row, `seen` on a repeat whole-ref, and `pathMiss` on a path-ref resolving to undefined — the exact three sites the deleted mirror counted into `drops.missing`/`seen`/`pathMiss`; `junkCause` sums unchanged so the shrink-suspect/lost lines keep byte-identical counts
- [x] $L parity: parser text-walk forms at src/linkedin-parser.ts:94-95 are byte-identical patterns to the deleted TEXT_* forms, so $L-prefixed and bare-$ refs resolve exactly as the mirror resolved them; the census walk keeps its own local `TEXT_WHOLE_REF_RE` (parser forms stay module-private per D7)
- [x] Deleted name absent everywhere in the file including comments: the mirror doc comment dies with the function; the header, TextDrops, and junkCause rewrites name the parser walk, never the mirror

---

## Phase 24: F005 replay report split

### Overview

Report block moves to new module. Export printBodyAnalysis only. Types stay in replay-linkedin.ts. package.json unchanged — Slice 7 directory scope covers the new file (skeleton enumeration superseded, ratified at this checkpoint).

**Depends on**: Phase 23 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. scripts/replay-report.ts — NEW
**File**: `scripts/replay-report.ts`
**Changes**: /**

```ts
/**
 * Replay report formatting (F005): the presentation half split out of
 * scripts/replay-linkedin.ts — the row/probe/tracking/marker/verdict
 * line builders plus the body printer, moved verbatim. Analysis stays
 * in replay-linkedin.ts (analyzeBody, the census walk, junkCause) and
 * the types stay there too: BodyAnalysis and RowCensus are imported
 * type-only, so the back-edge is erased at runtime and the cycles
 * gate (skipTypeImports, .madgerc) sees no cycle. Only
 * printBodyAnalysis is exported — exported builders would be dead
 * exports (knip).
 */
import { type Logger, defaultLogger } from "../src/logger.js";
import type { BodyAnalysis, RowCensus } from "./replay-linkedin.js";

function rowClassification(row: RowCensus): string {
  if (row.ids.length > 0 && row.textCount > 0) return "BOTH";
  if (row.ids.length > 0) return "IDS-ONLY";
  if (row.textCount > 0) return "TEXTS-ONLY";
  return "EMPTY";
}

function rowLine(row: RowCensus): string {
  let note: string;
  if (row.disposition !== null) {
    note = ` (${row.disposition})`;
  } else if (row.ids.length > 0) {
    note = " (no text harvest)";
  } else {
    note = " (empty row)";
  }
  const cause = row.cause === null ? "" : ` — text ${row.cause}`;
  return `replay: row ${row.hex} — ids=${row.ids.length} texts=${row.textCount} — ${rowClassification(row)}${note}${cause}`;
}

function probeLine(analysis: BodyAnalysis): string {
  return (
    `replay: probe — forwardBFS from ${analysis.markerRowCount} marker row(s): ` +
    `${analysis.forwardReached} id row(s) reached; reverse from ${analysis.idRowCount} id row(s): ` +
    `${analysis.reverseReached} marker row(s) reached`
  );
}

function trackingLine(analysis: BodyAnalysis): string {
  if (analysis.tracking.values === 0) return "replay: tracking — no contentTrackingId found";
  const listLevel =
    analysis.tracking.values === 1 && analysis.tracking.largest === analysis.rootRows;
  const suffix = listLevel ? " (list-level)" : "";
  return (
    `replay: tracking — ${analysis.tracking.values} value(s); ` +
    `largest group ${analysis.tracking.largest} of ${analysis.rootRows} row(s)${suffix}`
  );
}

function markersLine(analysis: BodyAnalysis): string {
  if (analysis.markerTally.size === 0) return "replay: markers — none";
  const parts = [...analysis.markerTally.entries()].map(([shape, count]) => `${shape}: ${count}`);
  return `replay: markers — ${parts.join(", ")}`;
}

function verdictLine(analysis: BodyAnalysis): string {
  return (
    `replay: verdict — ${analysis.cards.linked} card(s) linked, ${analysis.cards.dropped} dropped ` +
    `(forward ${analysis.forwardReached}, reverse ${analysis.reverseReached}); ` +
    `${analysis.idsOnly}/${analysis.rootRows} row(s) ids-only`
  );
}

/** Print one body's evidence block — every line under the `replay:` prefix. */
export function printBodyAnalysis(analysis: BodyAnalysis, logger: Logger = defaultLogger): void {
  logger.log(
    `replay: body ${analysis.ordinal} — ${analysis.rootRows} root row(s), ${analysis.distinctTexts} distinct text(s), ${analysis.distinctIds} distinct id(s)`,
  );
  for (const row of analysis.rows) logger.log(rowLine(row));
  logger.log(probeLine(analysis));
  logger.log(trackingLine(analysis));
  logger.log(
    `replay: adjacency — marker→id distance within 1: ${analysis.adjacency.within1}, at 2: ${analysis.adjacency.at2}, further: ${analysis.adjacency.further}`,
  );
  logger.log(markersLine(analysis));
  logger.log(verdictLine(analysis));
}
```

#### 2. scripts/replay-linkedin.ts — MODIFY
**File**: `scripts/replay-linkedin.ts`
**Changes**: Slice 24 addition (same file, merged fence): the report block moves to scripts/replay-report.ts (F005). Diff vs the post-Slice-23 tree:

Slice 24 addition (same file, merged fence): the report block moves to scripts/replay-report.ts (F005). Diff vs the post-Slice-23 tree:

Import (insert after the Slice 14 logger import):

```ts
import { printBodyAnalysis } from "./replay-report.js";
```

Delete the whole report block (HEAD scripts/replay-linkedin.ts:560-626; numbering shifts after Slices 14/23 — delete by name): `rowClassification`, `rowLine`, `probeLine`, `trackingLine`, `markersLine`, `verdictLine`, `printBodyAnalysis`. The block sits between `analyzeBody` and `isCaptureRecord`.

Unchanged: `runReplay` still calls `printBodyAnalysis(analysis, logger);` (now the imported function); the `BodyAnalysis`/`RowCensus` interfaces, `TextDrops`, `junkCause`, `analyzeBody`, and the Slice 23 parser-walker harvest stay byte-identical; the module header is unchanged.

#### 3. package.json — MODIFY
**File**: `package.json`
**Changes**: Explicit no-change in this phase: Slice 24 adds no package.json line. The Phase 7 directory lint/format scope (`biome check src tests scripts`) already covers scripts/replay-report.ts. No fence to apply to this file.

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Single export: grep `^export` in `scripts/replay-report.ts` returns 1 (`export function printBodyAnalysis`); no builder is exported
- [x] No console in the new module: grep `console\.` in `scripts/replay-report.ts` returns 0
- [x] Report block moved: grep `function rowClassification|function rowLine|function probeLine|function trackingLine|function markersLine|function verdictLine` in `scripts/replay-linkedin.ts` returns 0 and in `scripts/replay-report.ts` returns 6
- [x] Wiring: grep `import { printBodyAnalysis } from "./replay-report.js";` in `scripts/replay-linkedin.ts` returns 1; grep `printBodyAnalysis(analysis, logger);` returns 1
- [x] Type home unchanged: grep `export interface BodyAnalysis` and `export interface RowCensus` in `scripts/replay-linkedin.ts` each return 1; grep `interface BodyAnalysis|interface RowCensus` in `scripts/replay-report.ts` returns 0
- [x] Type-only back-import: grep `import type { BodyAnalysis, RowCensus } from "./replay-linkedin.js";` in `scripts/replay-report.ts` returns 1
- [x] No package.json enumeration added: grep `"lint": "biome check src tests scripts"` in `package.json` returns 1; grep `scripts/replay-report` in `package.json` returns 0

#### Manual Verification:
- [x] Diff touches only `scripts/replay-report.ts` (NEW) and `scripts/replay-linkedin.ts` (one import line + report-block deletion); `package.json` is byte-identical to the post-Slice-23 tree — Slice 7 directory scope supersedes the skeleton enumeration wording (ratified at this slice's checkpoint)
- [x] Moved code verbatim (D4): the six builders are byte-identical to their pre-move bodies and `printBodyAnalysis` is byte-identical to the Slice 14 fence (trailing logger param, `logger.log` lines, strings unchanged); no logic change rides the move
- [x] Analysis side untouched: `analyzeBody`, `collectRowCensus`, `junkCause`, `TextDrops`, the Slice 23 parser-walker harvest, and the `runReplay` analyze-then-print composition are byte-identical; `analyzeBody` stays pure over parser output
- [x] Runtime graph acyclic: `scripts/replay-report.ts` runtime-imports only `../src/logger.js`; the type-only back-import is erased and madge `skipTypeImports` (.madgerc) sees no cycle
- [x] No test file changes: the byte-exact replay output pins in `tests/replay-linkedin.test.ts` pass unchanged and the executed count stays at least 776
- [x] Mechanical verbatim proof at implement time: diff the moved block in `scripts/replay-report.ts` against `git show` HEAD `scripts/replay-linkedin.ts:560-626` (builders) and the Slice 14 fence at artifact `:2378` (printer signature/body); the byte-exact pins at `tests/replay-linkedin.test.ts:230-359` arbitrate any diff (design-time transcription was LLM-verified, not mechanically diffed)

---

## Phase 25: F006 headers parameter drop

### Overview

Inert headers parameter dropped at src/judge-dispatch.ts:206-210,236.

**Depends on**: Phase 24 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/judge-dispatch.ts — MODIFY
**File**: `src/judge-dispatch.ts`
**Changes**: No import change in this phase. Phase 25 inserts the classifier helpers and replaces the status ladder with the HEAD body cast retained; the readChoices import lands in Phase 27 with the cast swap.

Insert after RETRYABLE_STATUSES / RETRY_DELAYS_MS (src/judge-dispatch.ts:65-67), before the dispatchLlmCall doc block:

```ts
/**
 * Pure per-attempt response classification (F006): ok vs non-ok, the 429
 * membership, and the retryable set — nothing else. There is no header
 * parameter (D11): response-header values carry nothing today — no
 * cooldown read of them exists anywhere in src/, and the cooldown stays
 * the flat 60s in judge-rotation.ts. Actions stay in the loop: cool/warn/stamp, the
 * backoff gate (backoff5xx + attempt bound), delay selection, pinning, and
 * the sleep all keep their current sites and order. Content is not
 * consulted here: the ok path still parses the body in the loop, so an
 * error body is never parsed (F009: the ok path parses the body as
 * unknown and narrows it in the loop).
 */
type AttemptClassification =
  | { kind: "ok" }
  | { kind: "rateLimited" }
  | { kind: "retryable" }
  | { kind: "terminal" };

function classifyAttemptResponse(response: {
  ok: boolean;
  status: number;
}): AttemptClassification {
  if (response.ok) return { kind: "ok" };
  if (response.status === 429) return { kind: "rateLimited" };
  if (RETRYABLE_STATUSES.has(response.status)) return { kind: "retryable" };
  return { kind: "terminal" };
}

/**
 * The string message content of a choices field (F009), narrowed from
 * unknown with the same reads the old cast plus optional chain performed:
 * index 0, then message, then content. Every non-object step and every
 * non-string content reads undefined, so the wrappers' existing typeof
 * guard owns the outcome (warn plus defer/retry, no stamp) exactly as
 * before — this helper never throws and never stamps.
 */
function messageContentOf(choices: unknown): string | undefined {
  if (choices === null || typeof choices !== "object") return undefined;
  const first: unknown = (choices as Record<string, unknown>)[0];
  if (first === null || typeof first !== "object") return undefined;
  const message: unknown = (first as Record<string, unknown>).message;
  if (message === null || typeof message !== "object") return undefined;
  const content: unknown = (message as Record<string, unknown>).content;
  return typeof content === "string" ? content : undefined;
}
```

Replace the status ladder inside the attempt IIFE (src/judge-dispatch.ts:170-204, from "if (!response.ok) {" through the terminal return, keeping every action/comment/warn string verbatim and in order). HEAD body cast retained here; Phase 27 swaps only the closing cast lines:

```ts
        const classification = classifyAttemptResponse(response);
        if (classification.kind === "rateLimited") {
          coolAccount(state, attemptIndex, now());
          warns.cooling(attemptIndex + 1);
          // Rewind AFTER the finally frees the slot (D7). The pick
          // cannot return a cooling account, so each 429 iteration
          // cools a distinct account; once the pool is fully cooling-
          // or-at-ceiling the loop-top flavor split takes over, bounded
          // by the park budget or by release wakes (the request timeout
          // bounds every wait).
          return { action: "rewind" };
        }
        if (
          classification.kind === "retryable" &&
          backoff5xx &&
          attempt < RETRY_DELAYS_MS.length
        ) {
          // Busy upstream, same account: report the backoff, sleep
          // AFTER the finally frees the slot (D7).
          const delay = RETRY_DELAYS_MS[attempt] ?? 0;
          warns.backingOff?.(attemptIndex + 1, response.status, delay, attempt + 1);
          return { action: "backoff", delayMs: delay };
        }
        if (classification.kind !== "ok") {
          warns.statusFailure(attemptIndex + 1, attempt + 1, response.status, response.statusText);
          // Terminal for this call: spent backoff or a non-retryable
          // status. The stamp records the REAL cause (the mid-backoff
          // branch above never stamps — a 5xx that recovers within backoff
          // must not count against the account; a success later would
          // overwrite the ledger anyway, last outcome wins).
          stampFailure(state, attemptIndex, terminalFailureReason(response.status));
          // Spent backoff or a non-retryable status: defer the batch whole
          // (its posts stay unseen and retry next run); the post ladder
          // spends the attempt instead.
          return backoff5xx ? { action: "defer" } : { action: "retry" };
        }
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } };
        };
        const decision = onContent(
          data.choices?.[0]?.message?.content,
          attemptIndex + 1,
          attempt + 1,
        );
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Extraction present and private: grep `function classifyAttemptResponse` in `src/judge-dispatch.ts` returns 1; grep `export function classifyAttemptResponse` returns 0; grep `export type AttemptClassification` returns 0
- [x] No headers parameter and no response-header read: grep `response.headers` in `src/judge-dispatch.ts` returns 0; grep `headers:` returns 1 (the fetch init at src/judge-dispatch.ts:162, unchanged)
- [x] Wiring: grep `classifyAttemptResponse(response)` returns 1; grep `classification.kind === "rateLimited"` returns 1; grep `classification.kind === "retryable"` returns 1; grep `classification.kind !== "ok"` returns 1
- [x] Ladder membership moved into the classifier only: grep `response.status === 429` returns 1; grep `RETRYABLE_STATUSES.has(response.status)` returns 1
- [x] Action sites preserved: grep `coolAccount(state, attemptIndex, now())` returns 1; grep `warns.cooling(attemptIndex + 1)` returns 1; grep `warns.backingOff?` returns 1; grep `warns.statusFailure(attemptIndex + 1, attempt + 1, response.status, response.statusText)` returns 1; grep `stampFailure(state, attemptIndex, terminalFailureReason(response.status))` returns 1
- [x] Body cast untouched (Slice 27 owns it): grep `const data = (await response.json()) as {` in `src/judge-dispatch.ts` returns 1

#### Manual Verification:
- [x] Diff touches only `src/judge-dispatch.ts`; no test file changes; executed count stays at least 776
- [x] Behavior equivalence: ok / 429 / retryable-with-backoff-gate / retryable-spent / other-non-ok take the same actions in the same order as HEAD (cool before cooling warn; backoff warn before the after-release sleep; statusFailure warn before the terminal stamp); pin, rewind, delay selection, and sleepFn stay in the loop verbatim
- [x] D11 realized as absence: no headers parameter exists on any dispatch signature today (grep `headers` in `src/judge-dispatch.ts` hits only the fetch init), and the new classifier takes only {ok, status} — no Retry-After semantics added, flat 60s cooldown unchanged
- [x] Slice 27 boundary held: the classifier never consults content (error bodies are never parsed), and the body cast plus transport-error stamp stay byte-identical for Slice 27
- [x] Citation correction ratified at this checkpoint: skeleton and D11 cite src/judge-dispatch.ts:206-210,236 (the F009 cast/stamp sites); the F006 status ladder this slice extracts sits at src/judge-dispatch.ts:170-204 (429 condition at :171, coolAccount at :172, retryable branch at :182-191, terminal warn/stamp at :193-199)

---

## Phase 26: F008 parseVerdict narrowing

### Overview

Unknown narrowing replaces cast at src/judge-parse.ts:31. Shape mirrors parseBulkVerdicts. Total parser rule stays.

**Depends on**: Phase 25 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/judge-parse.ts — MODIFY
**File**: `src/judge-parse.ts`
**Changes**: const parsed = JSON.parse(jsonStr) as unknown;

```ts
    const parsed = JSON.parse(jsonStr) as unknown;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return readVerdict(parsed);
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 776: `npm test`
- [x] Knip passes: `npm run knip`
- [x] `grep -F 'const parsed = JSON.parse(jsonStr) as unknown;' src/judge-parse.ts` returns 1
- [x] `grep -F 'return readVerdict(parsed);' src/judge-parse.ts` returns 1
- [x] `grep -F 'Array.isArray(parsed)' src/judge-parse.ts` returns 2 (new guard in `parseVerdict` plus the pre-existing identical guard in `parseBulkVerdicts`)
- [x] `grep -F 'typeof parsed.relevant' src/judge-parse.ts` returns 0
- [x] `grep -F 'as Record<string, unknown>' src/judge-parse.ts` returns 1, only inside `readVerdict`

#### Manual Verification:
- [x] Diff touches only `src/judge-parse.ts`; `readVerdict` stays byte-identical and is not moved
- [x] Valid, malformed, fenced, and conversational inputs keep the same results; the parser remains total (try/catch unchanged)
- [x] No claim that a top-level array reaches the new guard: the brace slice extracts the inner object before parsing, so an array-wrapped verdict returns the same verdict before and after
- [x] No new export, import, or abstraction; `parseVerdict(content: string): JudgeVerdict | null` signature unchanged; delegation uses function hoisting

---

## Phase 27: F009 null-body stamp and ramp gate

### Overview

Shared `readChoices` guard in `src/judge-shared.ts`; dispatch cast gone (`unknown` read plus private `messageContentOf` narrowing); ramp cast gone, acceptance stays `choices !== undefined` only. Null body keeps transport-error stamp (D11); the d8760ff content-envelope predicate is not ported.

**Depends on**: Phase 26 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/judge-shared.ts — MODIFY
**File**: `src/judge-shared.ts`
**Changes**: Insert after terminalFailureReason (src/judge-shared.ts:36-38), before the allAvailabilityBlocked doc block:

Insert after terminalFailureReason (src/judge-shared.ts:36-38), before the allAvailabilityBlocked doc block:

```ts
/**
 * The choices field of a parsed chat-completions body, read off an
 * unknown value (F009): the one guard chain the dispatch core and the
 * probe ramp share. A non-object (or an array) carries no choices and
 * reads undefined; an object returns its choices field as unknown.
 * Each caller keeps its OWN acceptance predicate on the result: the
 * ramp gate stays weak (any non-undefined choices passes), and the
 * dispatch core narrows further to a string content. A top-level null
 * THROWS the native property-access TypeError, exactly as the direct
 * reads did before F009 — do not add null to the guard: the dispatch
 * core's transport catch stamps that throw as a network error, and the
 * ramp catch reads it as a failed leg. Narrowing null to undefined
 * would silently change both outcomes (locked D11).
 */
export function readChoices(value: unknown): unknown {
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  return (value as Record<string, unknown>).choices;
}
```

#### 2. src/judge-dispatch.ts — MODIFY
**File**: `src/judge-dispatch.ts`
**Changes**: Cast swap only (status ladder landed in Phase 25): add readChoices to the judge-shared import block, then swap the closing cast lines for the unknown read:

```ts
  normalizeEndpoint,
  readChoices,
  terminalFailureReason,
```

```ts
        const data: unknown = await response.json();
        const decision = onContent(
          messageContentOf(readChoices(data)),
          attemptIndex + 1,
          attempt + 1,
        );
```

#### 3. src/judge-ramp.ts — MODIFY
**File**: `src/judge-ramp.ts`
**Changes**: Import swap (existing judge-shared import line, src/judge-ramp.ts:19):

Import swap (existing judge-shared import line, src/judge-ramp.ts:19):

```ts
import { normalizeEndpoint, readChoices } from "./judge-shared.js";
```

classifyResponse try body (src/judge-ramp.ts:37-44); status guard above and catch below byte-identical, both failure messages unchanged:

```ts
  try {
    const parsed: unknown = JSON.parse(body);
    if (readChoices(parsed) === undefined) {
      return { kind: "failed", message: "response carried no chat-completions choices" };
    }
    return { kind: "ok" };
  } catch {
    return { kind: "failed", message: "response was not valid JSON" };
  }
```

#### 4. tests/judge.test.ts — MODIFY
**File**: `tests/judge.test.ts`
**Changes**: Insert after the `a transport error stamps the network-error reason` case (tests/judge.test.ts:809-820), same describe. No import change (`fakeFetch`, `freshState`, `singleAccount`, `bulkPost`, `id19`, `judgePost` already imported):

Insert after the `a transport error stamps the network-error reason` case (tests/judge.test.ts:809-820), same describe. No import change (`fakeFetch`, `freshState`, `singleAccount`, `bulkPost`, `id19`, `judgePost` already imported):

```ts
  it("a JSON null body keeps the transport-error stamp (F009)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const state = freshState(singleAccount);
    const mockFetch = fakeFetch(() => new Response("null", { status: 200 }));
    const verdict = await judgePost(bulkPost(id19(1)), state, KEYWORDS, mockFetch);
    assert.equal(verdict, null);
    assert.deepEqual(state.outcomeLedger.get(0), {
      kind: "hard-failed",
      reason: "network error: Cannot read properties of null (reading 'choices')",
    });
    const requestErrors = warns.mock.calls.filter((call) =>
      call.arguments.join(" ").includes("request error: Cannot read properties of null"),
    );
    assert.equal(requestErrors.length, 2); // both post attempts hit the transport catch
  });
```

#### 5. tests/judge-ramp.test.ts — MODIFY
**File**: `tests/judge-ramp.test.ts`
**Changes**: Insert after the `classifies non-2xx as refused (data, not failure)` case (tests/judge-ramp.test.ts:46-49), last inside describe("classifyResponse"). No import change:

Insert after the `classifies non-2xx as refused (data, not failure)` case (tests/judge-ramp.test.ts:46-49), last inside describe("classifyResponse"). No import change:

```ts
  it("reads choices: null as ok — any non-undefined choices passes the weak gate (F009)", () => {
    const outcome = classifyResponse(200, JSON.stringify({ choices: null }));
    assert.deepEqual(outcome, { kind: "ok" });
  });

  it("reads choices: [] as ok — an empty choices array still passes (F009)", () => {
    const outcome = classifyResponse(200, JSON.stringify({ choices: [] }));
    assert.deepEqual(outcome, { kind: "ok" });
  });

  it("reads a primitive choices value as ok — the gate never inspects its shape (F009)", () => {
    const outcome = classifyResponse(200, JSON.stringify({ choices: 0 }));
    assert.deepEqual(outcome, { kind: "ok" });
  });

  it("fails a top-level null body as not valid JSON — the preserved null throw (F009)", () => {
    const outcome = classifyResponse(200, "null");
    assert.deepEqual(outcome, { kind: "failed", message: "response was not valid JSON" });
  });
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 781: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Shared helper defined once: grep `export function readChoices` in `src/judge-shared.ts` returns 1
- [x] Helper imported and called at both sites: grep `readChoices` in `src/judge-ramp.ts` returns 2 (import line + call); grep `readChoices` in `src/judge-dispatch.ts` returns 2 (import line + call)
- [x] Dispatch cast gone: grep `choices?: Array` in `src/judge-dispatch.ts` returns 0; grep `function messageContentOf` in `src/judge-dispatch.ts` returns 1; grep `export function messageContentOf` returns 0
- [x] Ramp cast gone: grep `as { choices` in `src/judge-ramp.ts` returns 0; weak-gate message intact: grep `response carried no chat-completions choices` in `src/judge-ramp.ts` returns 1
- [x] Ramp pins present: grep `choices: null as ok`, `primitive choices value as ok`, `top-level null body` in `tests/judge-ramp.test.ts`
- [x] Null-stamp pin present: grep `JSON null body keeps the transport-error stamp` in `tests/judge.test.ts`

#### Manual Verification:
- [x] Diff touches only `src/judge-shared.ts`, `src/judge-dispatch.ts`, `src/judge-ramp.ts`, `tests/judge.test.ts`, `tests/judge-ramp.test.ts` (scope extension over the 2-file skeleton, ratified at the Slice 27 checkpoint)
- [x] Equivalence: top-level JSON null still throws inside the attempt try and stamps `network error: Cannot read properties of null (reading 'choices')` (new pin); non-string content still reaches the wrappers' typeof guards with no stamp; error bodies are never parsed (narrowing runs only on the ok path)
- [x] Ramp gate stays weak (D11): acceptance is still choices !== undefined only — choices null, [], and 0 pass (new pins); d8760ff content-envelope predicate NOT ported
- [x] judge-rotation zero-runtime-import identity intact: no change to `src/judge-rotation.ts`; readChoices lives in judge-shared, which rotation does not import

---

## Phase 28: F022 Threads setup-throw guard

### Overview

Setup-throw guard at src/fetch-threads.ts:147-192. LinkedIn factory mirror stays out of scope.

**Depends on**: Phase 27 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/fetch-threads.ts — MODIFY
**File**: `src/fetch-threads.ts`
**Changes**: Slice 28 addition (same file, merged fence): the F022 setup guard replaces the HEAD factory setup window at `src/fetch-threads.ts:150-157`; the returned adapter (HEAD `:158-193`) and the handle close below it stay byte-identical, same indentation — implement keeps them in place:

Slice 28 addition (same file, merged fence): the F022 setup guard replaces the HEAD factory setup window at `src/fetch-threads.ts:150-157`; the returned adapter (HEAD `:158-193`) and the handle close below it stay byte-identical, same indentation — implement keeps them in place:

```ts
    const browser = await chromium.launch({ headless });
    // F022 setup guard: a throw from newContext or addInitScript must not
    // orphan the launched Chromium. Consumers await this factory before
    // their try/finally-close blocks, so the factory owns cleanup for its
    // own setup window only — launch itself stays outside the guard (no
    // browser exists to close if launch rejects). Each close gets its own
    // guard (the src/state.ts:338-341 trap idiom) so a failing context
    // close cannot skip the browser close, and neither close failure may
    // mask the original setup error, rethrown unmasked below.
    let context: Awaited<ReturnType<typeof browser.newContext>> | undefined = undefined;
    try {
      context = await browser.newContext({
        ...(storageStatePath === undefined ? {} : { storageState: storageStatePath }),
        userAgent: BROWSER_USER_AGENT,
        viewport: { width: 1366, height: 768 },
        locale: "en-US",
      });
      await context.addInitScript(WEBDRIVER_PATCH);
    } catch (error) {
      if (context !== undefined) {
        try {
          await context.close();
        } catch {
          // Best-effort cleanup; the original setup error wins.
        }
      }
      try {
        await browser.close();
      } catch {
        // Best-effort cleanup; the original setup error wins.
      }
      throw error;
    }
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count unchanged (no test change in this slice): `npm test` reports at least 781 tests
- [x] Unused-export check passes: `npm run knip`
- [x] Setup-window guard present and launch stays outside it: `grep -n "chromium.launch" src/fetch-threads.ts` shows launch before the guard try (exact line shifts after the Phase 15 import; assert order only) and `grep -n "await browser.newContext" src/fetch-threads.ts` shows newContext inside it; `grep -c "await browser.close()" src/fetch-threads.ts` returns 2 (guard catch + unchanged handle close)

#### Manual Verification:
- [x] Diff touches only `src/fetch-threads.ts` (Slice 28 addition merged into the locked fence at artifact line 2491; Slice 15/21 shapes in the same file byte-identical); `src/linkedin-context.ts` untouched (D19, LinkedIn mirror out of scope)
- [x] Catch order and masking: context close guarded only when a context exists, browser close guarded separately, both empty catches carry the best-effort comment (src/state.ts:338-341 idiom, Biome empty-block rule), and the original setup error is rethrown unmasked (`throw error;` last in the catch, no finally-close)
- [x] Success path unchanged: storageState spread, UA/viewport/locale values, WEBDRIVER_PATCH init script, returned adapter (HEAD src/fetch-threads.ts:158-193), and handle close identical to HEAD; launch rejection propagates with no close attempted
- [x] No test change and no test claim: the real factory sits behind the Playwright dynamic-import quarantine and tests inject ContextFactory doubles (fakeContextFactory at tests/fetch-threads.test.ts:93, first injection :205) that bypass it, so this guard is pinned by grep/typecheck only (not the Slice 22/25/26 consumer-pin precedent)

---

## Phase 29: F030 bootstrap handler

### Overview

Extracted bootstrap handler with injected env, logger, transport, health path, exit. Catch sites src/index.ts:644,651,667. The Slice 29 fence supersedes the locked Slice 13 bootstrap catch block in the src/index.ts Architecture entry whole (one bootstrap body, never appended alongside); tests/index.test.ts extension ratified at the checkpoint (exported handler needs the in-slice importer for knip).

**Depends on**: Phase 28 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. src/index.ts — MODIFY
**File**: `src/index.ts`
**Changes**: Slice 29 addition (same file, merged fence): REPLACES the Slice 13 bootstrap catch block above (~lines 1737-1775) and the HEAD entry guard entirely — superseded whole, not appended alongside it; the merged fence carries ONE bootstrap body. New exported handler inserted before the entry-guard comment

Slice 29 addition (same file, merged fence): REPLACES the Slice 13 bootstrap catch block above (~lines 1737-1775) and the HEAD entry guard entirely — superseded whole, not appended alongside it; the merged fence carries ONE bootstrap body. New exported handler inserted before the entry-guard comment; entry guard calls it with no deps (production defaults resolve ambient env only here, because a rejected runWatcher has no resolved deps — D21):

```ts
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
        const emailMessage =
          emailError instanceof Error ? emailError.message : String(emailError);
        logger.warn(`email: exhaustion alarm not sent — ${emailMessage}`);
      }
    }
    exit(1);
  }
  const message = error instanceof Error ? error.message : String(error);
  logger.error(`watch: FAILED — ${message}`);
  exit(1);
}
```

Entry guard replacement (same file):

```ts
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWatcher().catch((error: unknown) => handleBootstrapFailure(error));
}
```

#### 2. tests/index.test.ts — MODIFY
**File**: `tests/index.test.ts`
**Changes**: Slice 29 addition (same file, merged fence): import changes — add `handleBootstrapFailure` to the `../src/index.js` import (after `flushAndSendExhaustionAlarm`) and `rotationExhausted` to the `../src/judge-rotation.js` import (`isRotationExhausted` stays). Insert the new describe after the describe 

Slice 29 addition (same file, merged fence): import changes — add `handleBootstrapFailure` to the `../src/index.js` import (after `flushAndSendExhaustionAlarm`) and `rotationExhausted` to the `../src/judge-rotation.js` import (`isRotationExhausted` stays). Insert the new describe after the describe block holding the `flushAndSendExhaustionAlarm` wording test, before `describe("timeStage", () => {`. Scope extension ratified at the Slice 29 checkpoint (skeleton listed `src/index.ts` only; the exported handler needs this importer in-slice for knip):

```ts
describe("handleBootstrapFailure (F030)", () => {
  const failingExit = (codes: number[]) => (code: number): never => {
    codes.push(code);
    throw new Error(`exit ${code}`);
  };
  function recordingLogger() {
    const lines: string[] = [];
    const warns: string[] = [];
    const errors: string[] = [];
    return {
      lines, warns, errors,
      logger: {
        log: (m: string) => { lines.push(m); },
        warn: (m: string) => { warns.push(m); },
        error: (m: string) => { errors.push(m); },
      },
    };
  }
  it("logs the failure once and exits 1 for a plain error, with no alarm sent", async () => {
    const codes: number[] = [];
    const { logger, warns, errors } = recordingLogger();
    const { transport, subjects } = recordingTransport();
    await assert.rejects(
      () => handleBootstrapFailure(new Error("config: watcher.config.json missing"), { env: BASE_ENV, logger, transport, exit: failingExit(codes) }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.deepEqual(errors, ["watch: FAILED — config: watcher.config.json missing"]);
    assert.deepEqual(warns, []);
    assert.deepEqual(subjects, []);
  });
  it("flushes health, sends one exhaustion alarm through the injected transport, and exits 1", async () => {
    const codes: number[] = [];
    const { logger, errors } = recordingLogger();
    const { transport, subjects } = recordingTransport();
    const healthPath = await tempHealthPath("bootstrap-exhaustion-health.json");
    const failure = rotationExhausted(
      [{ account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 401" }],
      { ok: [], failed: new Map([[0, "HTTP 401"]]) },
    );
    await assert.rejects(
      () => handleBootstrapFailure(failure, { env: BASE_ENV, logger, transport, judgeHealthPath: healthPath, exit: failingExit(codes) }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.equal(errors.length, 1);
    assert.ok(errors[0]?.startsWith("watch: FAILED — judge: all 1 LLM_ACCOUNTS account(s) exhausted"));
    assert.deepEqual(subjects, ["LLM judge pool exhausted (1 of 1 accounts failed)"]);
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
  });
  it("falls back to the unsuppressed legacy alarm when the bootstrap resolve fails, and still exits 1", async () => {
    const codes: number[] = [];
    const { logger, warns, errors } = recordingLogger();
    const { transport, subjects } = recordingTransport();
    const healthPath = await tempHealthPath("bootstrap-fallback-health.json");
    const failure = rotationExhausted([{ account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 401" }]);
    await assert.rejects(
      () => handleBootstrapFailure(failure, { env: { ...BASE_ENV, LLM_ACCOUNTS: undefined }, logger, transport, judgeHealthPath: healthPath, exit: failingExit(codes) }),
      /exit 1/,
    );
    assert.deepEqual(codes, [1]);
    assert.equal(errors.length, 1);
    assert.ok(warns.some((line) => line.startsWith("judge: health flush failed — ")));
    assert.deepEqual(subjects, ["LLM judge pool exhausted (1 account failed)"]);
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784 (781 locked at Slice 28 + 3 bootstrap cases): `npm test`
- [x] Knip passes: `npm run knip`
- [x] Code-line env count: `grep -vE '^[[:space:]]*(\/\*|\*|\/)' src/index.ts | grep -c 'process\.env'` returns 2 (runWatcher resolve + handler default only; bootstrap sites :644,:651,:667 gone; retained comment literal at src/index.ts:174 excluded by the comment strip)
- [x] Code-line exit count: `grep -vE '^[[:space:]]*(\/\*|\*|\/)' src/index.ts | grep -c 'process\.exit'` returns 1 (handler default arrow only; retained comment literal at src/index.ts:102 excluded by the comment strip)
- [x] `grep -n "exit?: (code: number) => never" src/index.ts` returns 1 line
- [x] Merged fence carries ONE bootstrap body: the Slice 29 block supersedes the Slice 13 bootstrap catch block in the src/index.ts Architecture entry, not duplicated alongside it

#### Manual Verification:
- [x] Plain-error case records exactly one FAILED line and one exit 1 (never-typed exit: no fall-through to a second FAILED log)
- [x] Exhaustion case writes the temp health file with outageOpen true and sends exactly one pool-truthful alarm
- [x] Fallback case sends the legacy-wording alarm when resolveJudgeConfig throws, and still exits 1

---

## Phase 30: F019 SHA pin actions

### Overview

Pin every uses: action to full SHA in both workflows, actions/cache included.

**Depends on**: Phase 29 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. .github/workflows/watch.yml — MODIFY
**File**: `.github/workflows/watch.yml`
**Changes**: Slice 30 fills the empty fence; probe job pair, then watch job triple, indents as on disk today:

Slice 30 fills the empty fence; probe job pair, then watch job triple, indents as on disk today:

```yaml
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
        uses: actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830 # v4.3.0
```

#### 2. .github/workflows/ci.yml — MODIFY
**File**: `.github/workflows/ci.yml`
**Changes**: Slice 30 addition (same file, merged fence): the two uses: lines swap to full-SHA pins, trailing comment carries the peeled release:

Slice 30 addition (same file, merged fence): the two uses: lines swap to full-SHA pins, trailing comment carries the peeled release:

```yaml
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] No mutable major tag remains: `grep -En 'uses: actions/(checkout|setup-node|cache)@v' .github/workflows/ci.yml .github/workflows/watch.yml` returns no matches
- [x] Full-SHA pins: `grep -cE 'uses: actions/[a-z-]+@[0-9a-f]{40} # v[0-9]+\.[0-9]+\.[0-9]+' .github/workflows/ci.yml` returns 2 and the same grep on watch.yml returns 5
- [x] Cache pin exactly once: `grep -c 'actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830 # v4.3.0' .github/workflows/watch.yml` returns 1
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [x] Diff touches only the 7 uses: lines (ci.yml:21,23; watch.yml:52,82,156,163,176); every with: block, fetch-depth: 0, cache path/key, and env mapping byte-identical
- [x] Dispatch-run proof deferred to Slice 31 by Ordering Constraints: F019+F024 validated together on one workflow_dispatch run proving commit-back lands via scripts/commit-state-rebase.sh:82,122

---

## Phase 31: F024 job-scoped contents write

### Overview

contents: write only on probe and watch jobs at watch.yml:13-14. Credential persistence stays on.

**Depends on**: Phase 30 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. .github/workflows/watch.yml — MODIFY
**File**: `.github/workflows/watch.yml`
**Changes**: Slice 31 addition (same file, merged fence — Slice 30 uses: lines above stay; remove the workflow-level block and add one job-level block per committing job, before runs-on; no persist-credentials key anywhere, checkout steps unchanged):

Slice 31 addition (same file, merged fence — Slice 30 uses: lines above stay; remove the workflow-level block and add one job-level block per committing job, before runs-on; no persist-credentials key anywhere, checkout steps unchanged):

```yaml
# .github/workflows/watch.yml:13-14 removed (workflow-level block deleted, not replaced):
-permissions:
-  contents: write

  probe:
    if: github.event_name == 'workflow_dispatch'
    permissions:
      contents: write
    runs-on: ubuntu-latest

  watch:
    needs: [probe]
    if: ${{ !cancelled() && (github.event_name == 'schedule' || needs.probe.result == 'success') }}
    permissions:
      contents: write
    runs-on: ubuntu-latest
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Workflow-level block gone: `grep -c '^permissions:' .github/workflows/watch.yml` returns 0
- [x] Job-level write exactly twice: `grep -c 'contents: write' .github/workflows/watch.yml` returns 2
- [x] Job-level blocks exactly twice: `grep -c 'permissions:' .github/workflows/watch.yml` returns 2
- [x] Credential persistence untouched: `grep -c 'persist-credentials' .github/workflows/watch.yml` returns 0
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff touches only `.github/workflows/watch.yml` (Slice 31 addition merged into the locked Slice 30 fence at artifact line 3615; the 7 SHA-pinned uses: lines byte-identical); `.github/workflows/ci.yml` untouched and still carries workflow-level `contents: read` at ci.yml:13-14
- [ ] Only permissions lines move: workflow-level block at watch.yml:13-14 deleted (not replaced with read — both jobs override, no read-only job exists today); one `permissions: { contents: write }` block added under probe (before runs-on, timeout 10 job) and one under watch (before runs-on, timeout 8 job); checkouts, with: blocks, env, timeouts, concurrency byte-identical
- [ ] No `persist-credentials` key added anywhere: checkout credential persistence stays on, so scripts/commit-state-rebase.sh:82 (pull --rebase) and :122 (push --force-with-lease) keep implicit auth; research determination holds (persist-credentials: false would break commit-back and mislabel as rebase conflict)
- [ ] Dispatch-run proof (closes the Slice 30 deferral): one workflow_dispatch run of watch.yml proves probe ceilings commit and watch state/health commits land via scripts/commit-state-rebase.sh:82,122; offline gates cannot prove token auth, so this stays a manual operator check named here, not a test claim
- [ ] No test change and no test claim: no suite reads workflow permissions (grep shows no test references watch.yml permissions); count stays at least 784

---

## Phase 32: F025 docs alignment

### Overview

Per TECH_DEBT_AUDIT.md F025 row. Same-slice doc rule applies to model-changing slices.

**Depends on**: Phase 31 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. README.md — MODIFY
**File**: `README.md`
**Changes**: -web UI; persistence is three committed state files: `state/seen-posts.json`

```diff
-web UI; persistence is three committed state files: `state/seen-posts.json`
-(seen ids), `state/judge-ceilings.json` (the judge's per-account ceilings),
-and `state/judge-health.json` (per-account provider health: hard-failure
-streaks and the outage-episode bit).
+web UI; persistence is four committed state files, one writer each:
+`state/seen-posts.json` (schema v3: `seenPostIds` maps each post id to its
+first-seen ISO instant, and `judgedPairs` records the keyword pairs already
+judged per post; committed back by the watch job),
+`state/judge-ceilings.json` (the judge's per-account ceilings, committed by
+the probe job), `state/judge-health.json` (per-account provider health:
+hard-failure streaks and the outage-episode bit, committed back by the watch
+job), and `state/linkedin-posts.json` (written and pushed by the always-on
+PC loop; the hosted run only reads it).
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Four-file claim present exactly once: `grep -c 'four committed state files, one writer each' README.md` returns 1
- [x] Stale three-file claim gone: `grep -c 'three committed state files' README.md` returns 0
- [x] Schema v3 names literal: `grep -c 'seenPostIds' README.md` returns 1 and `grep -c 'judgedPairs' README.md` returns 1
- [x] Hosted-reads clause present: `grep -c 'the hosted run only reads it' README.md` returns 1
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff touches only the opening paragraph at README.md:10-13; Pipeline steps 5-6 byte-identical (Slice 33 owns them)
- [ ] All four state paths named with writer each: seen-posts (watch job), judge-ceilings (probe job), judge-health (watch job), linkedin-posts (PC loop, hosted run only reads it)
- [ ] No test change and no test claim beyond the executed-count floor: count stays at least 784

---

## Phase 33: F026 docs alignment

### Overview

Per TECH_DEBT_AUDIT.md F026 row.

**Depends on**: Phase 32 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. README.md — MODIFY
**File**: `README.md`
**Changes**: Slice 33 addition (same file, merged fence — second diff block under this heading; Slice 32 diff above retained byte-identical): replaces Pipeline steps 5-6 first paragraphs at README.md:31-36, ending at the byte-identical `Accounts come from the LLM_ACCOUNTS pool: an HTTP 429` line boundary; lines 

Slice 33 addition (same file, merged fence — second diff block under this heading; Slice 32 diff above retained byte-identical): replaces Pipeline steps 5-6 first paragraphs at README.md:31-36, ending at the byte-identical `Accounts come from the LLM_ACCOUNTS pool: an HTTP 429` line boundary; lines 37-57 (account pool + health) and steps 7-10 stay untouched:

```diff
-5. Posts already in `state/seen-posts.json` are dropped.
-6. Every surviving post goes to the LLM judge in ~10-post bulk calls. The
-   `keywords` list is sent as the relevance criterion; a post the bulk
-   response misses falls back to a single-post call. A batch the endpoint
-   does not answer is deferred whole. Those posts stay unseen and retry
-   on the next run. Accounts come from the `LLM_ACCOUNTS` pool: an HTTP 429
+5. Posts are resolved to judge tasks, one per post per distinct
+   effective keyword pair. A post takes the pair of each surface that
+   collected it: that surface's `keywords` and `negativeKeywords`, each
+   falling back to the top-level list for that key when absent or empty,
+   and the top-level pair when no surface stamp resolves. A task drops
+   when its pair is already recorded for that post in
+   `state/seen-posts.json` (`judgedPairs`); a legacy seen post with no
+   such record counts as done for the top-level pair only, so a seen
+   post with a new custom pair re-enters judging for that pair. Posts
+   with no pending task drop here.
+6. Every pending task goes to the LLM judge in ~10-post bulk calls.
+   Tasks group by pair before slicing, so each bulk call carries
+   exactly one pair: its `keywords` are the relevance criterion and its
+   `negativeKeywords` are the veto list. A task the bulk response
+   misses falls back to a single-post call under the same pair. A batch
+   the endpoint does not answer is deferred whole; its pairs stay
+   pending and retry on the next run. Accounts come from the
+   `LLM_ACCOUNTS` pool: an HTTP 429
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Pending-task step present exactly once: `grep -c 'one per post per distinct' README.md` returns 1
- [x] Per-key fallback sentence present exactly once: `grep -c 'falling back to the top-level list for that key when absent or empty' README.md` returns 1
- [x] Legacy global-pair rule present exactly once: `grep -c 'counts as done for the top-level pair only' README.md` returns 1
- [x] judgedPairs named in steps 5-6 plus Slice 32 opening: `grep -c 'judgedPairs' README.md` returns 2
- [x] Group-before-slice wording present exactly once: `grep -c 'Tasks group by pair before slicing' README.md` returns 1 and `grep -c 'exactly one pair' README.md` returns 1
- [x] Deferred pairs stay pending wording present exactly once: `grep -c 'its pairs stay' README.md` returns 1
- [x] Stale step 5-6 sentences gone: `grep -c 'Every surviving post goes' README.md` returns 0 and `grep -c 'Those posts stay unseen and retry' README.md` returns 0
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff vs Slice 32 landing touches only Pipeline steps 5-6 first paragraphs (replaces README.md:31-36, ending at the byte-identical Accounts line boundary); Slice 32 opening paragraph, step 6 account-pool/health text at README.md:37-57, and steps 7-10 byte-identical
- [ ] Pending-pair semantics match src/judge-tasks.ts pendingJudgeTasks (123-139) and src/index.ts:383-392: judgedPairs-recorded pairs drop, legacy seen counts done for global pair only, new custom pair re-enters, posts with no pending task drop
- [ ] Fallback sentence matches effectivePair src/judge-tasks.ts:46-60 and README.md:149: absent or empty surface list falls back to top-level list for that key only
- [ ] Group-before-slice, one pair per bulk call, deferred pairs stay pending match src/judge.ts:28 BATCH_SIZE, grouping at src/judge.ts:248-275, skipped-to-pendingPairs at src/judge.ts:415-430; pair identity exact JSON src/judge-tasks.ts:37-39
- [ ] No test change and no test claim beyond executed-count floor: count stays at least 784

---

## Phase 34: F027 term respell

### Overview

Respell web devoper to web developer at watcher.config.json:34. `README.md` leaves the Files list: no `web dev` occurrence exists there.

**Depends on**: Phase 33 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. watcher.config.json — MODIFY
**File**: `watcher.config.json`
**Changes**: "javascript",

```diff
       "javascript",
-      "web devoper",
+      "web developer",
       "software engineer",
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Misspelled term gone from config: `grep -c -F '"web devoper"' watcher.config.json` returns 0
- [x] Respelled term present in both lists: `grep -c -F '"web developer"' watcher.config.json` returns 2 (judge `keywords` at watcher.config.json:6 plus `candidateTerms` at watcher.config.json:34)
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff touches only `watcher.config.json:34`; `README.md` stays untouched and the locked Slice 32/33 README fences stay byte-identical
- [ ] The respelled term can fire: substring matching in `matchesCandidateTerms` at src/heartbeat.ts:64-66; zero judge impact, the judge keywords list is separate
- [ ] No duplicate-term check added to `readStringArray`: rejected in the research F027 determination (.rpiv/artifacts/research/2026-12-09_10-55-52_fix-techdebt-audit-findings.md:136) because it would not catch a misspelling, would reject previously valid configs, would miss per-surface lists, and would invert the warn-only duplicate doctrine
- [ ] No test change and no test claim beyond the executed-count floor: count stays at least 784

---

## Phase 35: F028 glossary entries

### Overview

Per-prefix entries in Conventions. References stay verbatim.

**Depends on**: Phase 34 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. AGENTS.md — MODIFY
**File**: `AGENTS.md`
**Changes**: Slice 35 addition (same file, merged fence): glossary bullet at end of Conventions, after the Tests bullet (AGENTS.md:208-209), before `## Before you call it done` (AGENTS.md:211):

Slice 35 addition (same file, merged fence): glossary bullet at end of Conventions, after the Tests bullet (AGENTS.md:208-209), before `## Before you call it done` (AGENTS.md:211):

```diff
 - Tests use `node:test` + `tsx`. Keep them offline: mock transports, temp
   state files, fixtures under `tests/fixture/`.
+- Ticket-shaped references in comments are per-prefix keys:
+  - `N<n>` - numbered item in the tech-debt ledger; the owning research or
+    design artifact carries the full text.
+  - `D<n>` - decision in the owning feature's design artifact; numbering
+    restarts per design.
+  - `FR-<n>` - functional requirement in the owning feature's discover
+    artifact.
+  - `Phase <n>` - phase in the owning feature's phased plan.
+  - `F<n>` - finding or feature-item number in the owning audit or feature
+    artifact; numbering restarts per artifact.
+  Keep these references verbatim; the full text lives under
+  `.rpiv/artifacts/`.
 
 ## Before you call it done
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Glossary lead present once: `grep -c -F 'Ticket-shaped references in comments are per-prefix keys' AGENTS.md` returns 1
- [x] N key present once: `grep -c -F '`N<n>`' AGENTS.md` returns 1
- [x] D key present once: `grep -c -F '`D<n>`' AGENTS.md` returns 1
- [x] FR key present once: `grep -c -F '`FR-<n>`' AGENTS.md` returns 1
- [x] Phase key present once: `grep -c -F '`Phase <n>`' AGENTS.md` returns 1
- [x] F key present once: `grep -c -F '`F<n>`' AGENTS.md` returns 1
- [x] Existing references verbatim: `grep -c -F '(N060)' AGENTS.md` returns 2
- [ ] Diff touches only `AGENTS.md`: `git diff --name-only` returns only `AGENTS.md`
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Implement diff is only the Conventions glossary bullet in `AGENTS.md` (after the Tests bullet at AGENTS.md:209, before `## Before you call it done` at AGENTS.md:211); the merged design fence retains the locked Slice 7 lint hunk byte-identical above the Slice 35 addition
- [ ] Per-prefix, not per-number: five family entries only, no enumeration of individual N/D/FR/Phase/F numbers; the D and F entries state that numbering restarts
- [ ] No src, scripts, or tests comment is edited; every existing ticket reference stays verbatim (TECH_DEBT_AUDIT.md F028: keep the references)
- [ ] No test change and no test claim beyond the executed-count floor: count stays at least 784

---

## Phase 36: F029 docs alignment

### Overview

Per TECH_DEBT_AUDIT.md F029 row. `README.md` and `AGENTS.md` leave the skeleton Files list (removed at the checkpoint, Slice 34 precedent): README.md:122-123 v2 text is a correct rollback warning (rolling back past v3 requires reverting state); AGENTS.md:144 already names schema v3 with seenPostIds plus per-post judgedPairs.

**Depends on**: Phase 35 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. .rpiv/guidance/src/architecture.md — MODIFY
**File**: `.rpiv/guidance/src/architecture.md`
**Changes**: Line 29 (module table, state.ts row):

Line 29 (module table, state.ts row):

```diff
-email.ts, heartbeat.ts, state.ts         # NOTIFY + PERSIST: digest/alarm/heartbeat via sendText | v2 atomic save
+email.ts, heartbeat.ts, state.ts         # NOTIFY + PERSIST: digest/alarm/heartbeat via sendText | v3 atomic save (seenPostIds + judgedPairs)
```

State section lines 177 and 183 (two hunks):

```diff
-// migrateState: v1 id[] → v2 Record<id, ISO firstSeenAt> from the INJECTED clock; bad version throws.
+// migrateState: v1 id[] → v3 seenPostIds stamped from the INJECTED clock; v2 gains empty judgedPairs; v3 round-trips; bad version throws.
```

```diff
-// `state: atomic write failed for <target>`. saveState gate: zero new ids ⇒ {saved:false}, file untouched.
+// `state: atomic write failed for <target>`. saveState gate: no new ids and no new pair records ⇒ {saved:false}, file untouched.
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 784: `npm test`
- [x] Knip passes: `npm run knip`
- [x] Module row names v3 with both fields exactly once: `grep -c -F 'v3 atomic save (seenPostIds + judgedPairs)' .rpiv/guidance/src/architecture.md` returns 1
- [x] Stale v2 module row gone: `grep -c -F 'v2 atomic save' .rpiv/guidance/src/architecture.md` returns 0
- [x] Stale migration target gone: `grep -c -F 'v2 Record<id, ISO firstSeenAt>' .rpiv/guidance/src/architecture.md` returns 0
- [x] Migration summary present exactly once: `grep -c -F 'v2 gains empty judgedPairs' .rpiv/guidance/src/architecture.md` returns 1
- [x] Stale save-gate wording gone: `grep -c -F 'zero new ids' .rpiv/guidance/src/architecture.md` returns 0
- [x] Save-gate summary present exactly once: `grep -c -F 'no new ids and no new pair records' .rpiv/guidance/src/architecture.md` returns 1
- [ ] Diff touches only guidance file: `git diff --name-only` returns only `.rpiv/guidance/src/architecture.md`
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff touches only `.rpiv/guidance/src/architecture.md:29,177,183`; README.md and AGENTS.md byte-identical and locked Slice 32/33/35 design fences unchanged
- [ ] Module row matches ground truth: CURRENT_STATE_VERSION 3 at src/state.ts:40; seenPostIds :29 and judgedPairs :30 in AppState
- [ ] Migration line matches migrateState at src/state.ts:107-158: v1 array migrates to v3 map stamped at injected moment (:101-102 doc, :138 return); v2 gains empty judgedPairs (:144-145); valid v3 round-trips (:152-153); unsupported or invalid version throws
- [ ] Save-gate line matches src/state.ts:12 (gated by NEW ids or NEW pair records) and the gate at :388 (freshIds empty and landingPairs empty means saved:false, file untouched)
- [ ] No test change and no test claim beyond the executed-count floor: count stays at least 784

---

## Phase 37: F012 keep-name pin

### Overview

Pin that old file name and import stay unchanged. No rename.

**Depends on**: Phase 36 (landing order; previous phase gates green before this phase starts)

### Changes Required:

#### 1. tests/session.test.ts — MODIFY
**File**: `tests/session.test.ts`
**Changes**: Import changes: add `basename` to the `node:path` import (tests/session.test.ts:4) and a `node:url` import after the `node:test` import (tests/session.test.ts:5). The `../src/threads-session.js` import at tests/session.test.ts:6 stays byte-identical. Insert the new describe last, after the `cleanupS

Import changes: add `basename` to the `node:path` import (tests/session.test.ts:4) and a `node:url` import after the `node:test` import (tests/session.test.ts:5). The `../src/threads-session.js` import at tests/session.test.ts:6 stays byte-identical. Insert the new describe last, after the `cleanupSessionDir` describe (file ends at line 70):

```ts
import { basename, dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
```

```ts
describe("suite identity (F012)", () => {
  it("keeps the grandfathered session name and no renamed sibling", async () => {
    const suitePath = fileURLToPath(import.meta.url);
    assert.equal(basename(suitePath), "session.test.ts");
    await assert.rejects(
      () => stat(join(dirname(suitePath), "threads-session.test.ts")),
      /ENOENT/,
    );
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass with executed count at least 785 (784 locked at Slice 36 + 1 identity pin): `npm test`
- [x] Knip passes: `npm run knip`
- [x] Import unchanged: `grep -c -F 'from "../src/threads-session.js"' tests/session.test.ts` returns 1
- [x] Pin present exactly once: `grep -c -F 'suite identity (F012)' tests/session.test.ts` returns 1
- [x] Renamed-sibling literal appears only in the pin: `grep -c -F '"threads-session.test.ts"' tests/session.test.ts` returns 1
- [x] No renamed suite file exists: `git ls-files tests/threads-session.test.ts` returns no output
- [x] Whitespace clean: `git diff --check` exits 0

#### Manual Verification:
- [ ] Diff touches only `tests/session.test.ts`; no rename and no new file (no R/D/A entry for a session suite); `src/threads-session.ts` untouched
- [ ] Existing three describes (`isValidStorageState`, `resolveSession`, `cleanupSessionDir`) stay byte-identical; only the two import lines and the appended `suite identity (F012)` describe change
- [ ] Ground truth matches the grandfather record: `.rpiv/guidance/tests/architecture.md:54` (threads-session.ts → session.test.ts, GRANDFATHERED) and `.rpiv/guidance/tests/architecture.md:157` (do not fix the grandfathered name) stay true; the rename instruction at TECH_DEBT_AUDIT.md:42 is deliberately not taken (research keep-old-name decision, solutions acceptance pin)
- [ ] Executed-count delta is this pin only: 784 → 785
- [ ] F021 operator step (no code slice, after Phase 37 gates green): explicit operator go recorded first, then `git gc --aggressive` from a full clone (never a shallow clone), post-run baseline (.git size and loose-object size) recorded; revisit trigger is 150 MiB loose or 30 s checkout (design Ordering Constraints)

---

## Testing Strategy

### Automated:

Every phase runs its own Automated Verification block in Success Criteria before the next phase starts: `npm run typecheck`, `npm run lint`, `npm test` with the executed count asserted for that phase, `npm run knip`, plus the phase grep pins. Whole-plan gate at the end: `npm run typecheck && npm run lint && npm test && npm run knip` on the finished tree (count at least 785 after Phase 37).

- Every slice: npm run typecheck; npm run lint; npm test with executed count asserted; npm run knip.
- Slice 5: probe suite adds cases; count at least 765 after.
- F015: two stable coverage readings after F016 baseline.
- F017: fresh npm audit read, dev dependencies included.
- F019+F024: one workflow_dispatch run proves state commits land via scripts/commit-state-rebase.sh:82,122.
- F023 (inside F003/F018 slices): POSIX mode equality pin on Ubuntu CI (.github/workflows/ci.yml:18), gated off win32.
- Manual after F018: lint-staged and format-on-edit hook run new Biome binary (scripts/hooks/format-on-edit.js:34-37).

### Manual Testing Steps:

1. Per phase: run the Manual Verification bullets in that phase's Success Criteria; confirm the diff touches only that phase's `files:` list.
2. F019+F024 (Phases 30-31): one workflow_dispatch run proves state commits land via scripts/commit-state-rebase.sh:82,122.
3. After the Biome 2 upgrade (Phase 6): the lint-staged and format-on-edit hooks run the new Biome binary (scripts/hooks/format-on-edit.js:34-37).
4. F021 operator step (no phase): after explicit go, run `git gc --aggressive` from a full clone and record the baseline.

## Performance Considerations

- No runtime performance change by design. Moves are byte-verbatim.
- Cost is gate time: about 24-28 minutes of full-suite runs across all slices at HEAD suite size, serial.
- Settled pool preserves input order; no extra allocation path beyond result array.

## Migration Notes

- No persisted schema change. state files keep current formats and names.
- watcher.config.json changes only by F027 term respell (Slice 34).
- Rollback per slice: revert the single finding slice. Pins-first order keeps each revert green.

## Developer Context

- Step 1.2 evidence (2026-12-10): solution, research, discover artifacts and TECH_DEBT_AUDIT.md targeted-grep verified (headings enumerated for all three artifacts; audit F-references counted; research Precedents and Lessons walked by the coverage reviewer against plan Testing Strategy). Design distillation carries per-finding citations; no verification intent was found outside the design's slices.
- Step 4 code review status: steered (wrapped at turn limit), output may be partial; all 15 emitted rows triaged at Step 5.
-
## References

- Design: `.rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md`
- Solution: `.rpiv/artifacts/solutions/2026-12-09_11-08-27_fix-techdebt-audit-findings.md`
- Research: `.rpiv/artifacts/research/2026-12-09_10-55-52_fix-techdebt-audit-findings.md`
- Discover: `.rpiv/artifacts/discover/2026-12-09_10-51-00_fix-techdebt-audit-findings.md`
- Audit: `TECH_DEBT_AUDIT.md` (F001-F031 at 216a904)

## Plan Review (Step 4)

_Independent post-finalization review by artifact-code-reviewer and artifact-coverage-reviewer subagents. Findings triaged at Step 5. Code review wrapped at the turn limit (steered) — output may be partial._

| source | plan-loc | codebase-loc | severity | dimension | finding | recommendation | resolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| code | Phase 6 §2 (biome.json) | biome.json:26 | blocker | actionability | The fence is already post-Phase-8 state — preset recommended with both noNonNullAssertion off and noAssignInExpressions off removed — while Phase 6 criteria require both disables retained verbatim and Phase 8 owns their removal; applying the fence enables both rules on the 19 unrefactored sites and Phase 6/7 lint gates fail | Restore both off entries in the v2 shape in the Phase 6 fence; keep removal only in Phase 8 fence | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): both off entries restored in Phase 6 v2 fence, removal only in Phase 8 |
| code | Phase 15 §1 (fetch-threads.ts) | src/pool.ts:33 | blocker | actionability | Fence changes import to include runPoolSettled, not exported until Phase 21, so Phase 15 typecheck fails TS2305 and import is unused until Phase 21 | Keep runPool-only import in Phase 15; add runPoolSettled to fetch-threads import in Phase 21 fence | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): dropped from Phase 15, import swap added in Phase 21 |
| code | Phase 15 §2 (linkedin-fetch.ts) | src/linkedin-fetch.ts:236 | blocker | actionability | Fence replaces import runPool with runPoolSettled six phases before export exists and seven before body stops calling runPool, producing TS2305 plus TS2304 | Keep import runPool in Phase 15; Phase 22 fence performs swap as it states | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): Phase 15 keeps runPool import, Phase 22 swap unchanged |
| code | Phase 25 §1 (judge-dispatch.ts) | src/judge-shared.ts:36 | blocker | actionability | Import fence adds readChoices, not exported from judge-shared until Phase 27 §1, so Phase 25 typecheck fails TS2305 | Drop readChoices from Phase 25 import fence; add it with Phase 27 cast swap that first calls it | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): readChoices removed from Phase 25 fence |
| code | Phase 25 §1 (judge-dispatch.ts) | src/judge-dispatch.ts:170 | blocker | actionability | Fence inserts classifyAttemptResponse and messageContentOf but no replacement of HEAD status ladder or data cast — replacement sits in Phase 27 §2 — so Phase 25 wiring greps cannot pass and helpers land dead | Move status-ladder replacement (old body cast retained) into Phase 25 fence; Phase 27 keeps only unknown cast swap | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): ladder with HEAD cast in Phase 25; Phase 27 import plus cast swap only, duplicate ladder removed |
| coverage | ## Testing Strategy §12 | <n/a> | blocker | verification-coverage | F021 operator note (explicit go, full-clone git gc --aggressive, record baseline) has no criteria bullet and no code mirror anywhere | Add Manual Verification bullet under Phase 37 requiring explicit go recorded before full-clone git gc after Phase 37 gates, post-run baseline recorded | applied: Manual bullet added under Phase 37 (F021 operator step) |
| code | Phase 10 §2 (ci.yml) | <n/a> | concern | actionability | Merged fence already contains Phase 12 cycles and audit steps with no apply-only-coverage-lines annotation, so Phase 10 wires npm run cycles before script and madge exist | Annotate Phase 10 §2 to apply only coverage step; land cycles/audit steps in Phase 12 | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): merged fences split to phase-owned lines (Phases 6,7,9,10,11,12,24; no-change explicit in 9/11/24) |
| code | Phase 15 §1 (fetch-threads.ts) | src/index.ts:283 | concern | actionability | No caller passes new logger seams: fetchSurfacesAuthenticated called with only scrollRounds, fetchLoggedOutPosts calls fetchSurfaces with two args, so injected WatcherDeps.logger never reaches Threads fetch lines | Pass logger at both call sites: third arg to fetchSurfaces in fetchLoggedOutPosts, logger in fetchSurfacesAuthenticated options | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): call-site fences added in Phase 15 §5; src/index.ts in Phase 15 files |
| code | Phase 15 §2 (linkedin-fetch.ts) | scripts/fetch-linkedin.ts:436 | concern | actionability | FetchLinkedInDeps.logger resolved in fetchLinkedInPosts but neither caller (fetch-linkedin.ts:436, probe-linkedin.ts:203) supplies it in any fence | Add logger to both fetchLinkedInPosts deps objects | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): deps fences added in Phase 15 §6-7 |
| code | Phase 15 §3 (judge.ts) | src/index.ts:472 | concern | actionability | judgePosts gains trailing logger but only production call site never passes it; migrated warns keep defaultLogger | Append logger as 13th argument at src/index.ts judgePosts call site | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): call-site fence added in Phase 15 §5 |
| code | Phase 15 §4 (email.ts) | src/index.ts:568 | concern | actionability | Four sending wrappers gain trailing logger params but no caller passes one at digest/exhaustion/leg-alarm sites | Pass resolved logger at index.ts digest/exhaustion call sites and through fetch-linkedin alarm closures | applied (plan-local; design follow-up: .rpiv/artifacts/designs/2026-12-09_11-14-02_fix-techdebt-audit-findings.md): digest/exhaustion/alarm call-site fences added in Phase 15 §5-6 |
| code | Phase 12 §4 (ci.yml) | <n/a> | suggestion | code-quality | Criteria claim madge Processed 38 files at Phase 12, but src holds 37 files at HEAD; 38th (logger.ts) lands Phase 13 | Correct Phase 12 count to 37, noting 38 after Phase 13 | applied: Phase 12 count corrected to 37 files, 38 after Phase 13 |
| code | Desired End State | <n/a> | suggestion | code-quality | Fence comment claims executed count >=755 after Slice 5 while Phase 5 criteria require at least 765 | Change comment to >= 765 after Slice 5 | applied: comment changed to >= 765 after Slice 5 |
| code | Phase 16 §1 (config-file.ts) | scripts/probe-linkedin.ts:187 | suggestion | codebase-fit | Renaming warnDuplicateSurfaces leaves comment at probe-linkedin.ts:187 naming deleted function; Phase 16 scope never updates it | Reword comment to name loadWatcherConfig warning sink as one-line scope extension | applied: Phase 16 §3 comment-only reword subsection added |
| code | Phase 21 §2 (fetch-threads.ts) | src/fetch-threads.ts:338 | suggestion | codebase-fit | Fence leaves preceding comment (worker stays total) in place, false once worker throws formatted errors into settled slots | Update comment to settled-worker/throwing shape when worker block replaced | applied: Phase 21 fence now instructs the settled-worker comment update |
| code | Phase 28 (fetch-threads.ts) | src/fetch-threads.ts:150 | suggestion | actionability | Criteria assert chromium.launch at line 150, but Phase 15 logger import insertion shifts launch down one line | Drop exact line number; assert only launch precedes guard try | applied: Phase 28 criterion reworded to order-only assertion |

## Follow-up — 2026-12-10 (Phase 10 coverage stability measurement)

Implemented Phases 1-10 on 2026-12-10. Phase 10 landed the coverage script and the non-gating CI step. Gates passed at 767 tests.

Six local `npm run coverage` runs printed these `all files` lines (line / branch / funcs):

- 86.76 / 89.32 / 93.20
- 86.80 / 89.32 / 93.20
- 86.77 / 89.32 / 93.20
- 86.79 / 89.32 / 93.20
- 86.74 / 89.32 / 93.20
- 86.71 / 89.32 / 93.20

Line coverage jitters by 0.09 at most. Branch and funcs percentages were identical in all six runs. Per-file uncovered-line lists jitter between runs. Examples: `judge-health.ts`, `linkedin-capture.ts`, `linkedin-parser.ts`, `judge-shared.ts`, `judge-tasks.ts`.

Decision (operator, 2026-12-10): update the plan. Do not chase a matching pair of readings.

- The stable-readings premise is superseded for local runs. The Phase 10 boxes "Two stable readings" and "Stability scope recorded" stay unticked.
- The Node-floor box stays unticked. No Node 22 CI log exists yet. Tick it only after a CI log prints `start of coverage report`.
- Coverage stays published and non-gating (`continue-on-error: true`). No threshold is added from these readings.
- Revisit trigger: two consecutive identical `all files` lines on CI, or a runner change that removes the jitter. Until then, treat line percentages as indicative to about ±0.1.

## Follow-up — 2026-12-10T11:14:16+0700

- Phase 16 manual file list corrected: `scripts/probe-linkedin.ts` added as comment-only scope extension (Changes Required item 3, plan line 2950).
- Manual boxes for phases 11, 12, 13, and 16 stay open. User decision on 2026-12-10: accept gaps.
- Automated gates re-run on 2026-12-10: typecheck 0, lint 0, test 0 (773 tests, 772 pass, 1 skipped), knip 0, cycles 0.
- Prior `last_updated_note` preserved verbatim: "Phase 10 follow-up: six local coverage readings jitter in line coverage (86.76/86.80/86.77/86.79/86.74/86.71; branch 89.32 and funcs 93.20 stable), so the stable-readings premise is superseded locally. The two stability boxes and the Node-floor CI-proof box stay unticked; coverage stays published and non-gating."
- Corrective re-run on 2026-12-10: typecheck 0, lint 0, test 0, knip 0, cycles 0. Task 2 closure now rests on captured codes only.
