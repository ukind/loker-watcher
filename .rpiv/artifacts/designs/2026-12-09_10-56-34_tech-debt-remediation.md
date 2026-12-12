---
date: 2026-12-09T10:56:34+0700
author: Yogiswara Utama
commit: 4eda9a7
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validate and fix TECH_DEBT_AUDIT findings"
tags: [design, tech-debt-remediation, gated-slices]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-09_10-52-12_tech-debt-remediation-sequencing.md
last_updated: 2026-12-09T10:56:34+0700
last_updated_by: Yogiswara Utama
---

# Design: Tech-debt remediation, 16 findings in 12 gated slices

## Summary

Fix all 16 validated findings (F001-F009, F011, F013-F018) as 12 sequential gated slices (hybrid grouping locked at checkpoint) plus the F001 manual operator step. Each slice lands green alone under typecheck, lint, tests, and knip. Extraction slices move code verbatim and change no behavior.

## Requirements

- Fix F001-F009, F011, F013-F018. F010, F012, F019, F021 stay out of scope.
- Land slices in forced order: package gates, F006, F013, F005, F011, F002, F015, F017, F016, F003, F014, F007. F001 runs in parallel from a full clone.
- Keep serialization and error prefixes with callers in every migration.
- Keep listener registration synchronous at the current attach points. Keep the LinkedIn sequence mint at fire time.
- Keep capture record bytes byte-compatible. Both replay suites pass before F016 starts.
- Add no runtime dependency. `madge` and `depcheck` are devDependencies only.
- Every new export gets an importer in the same slice. Knip runs per slice.

## Current State Analysis

All 16 findings validate against live code (`.rpiv/artifacts/research/2026-12-09_10-42-56_validate-fix-tech-debt.md`). Dependency order is forced: F005 gates F011 and F002; F002 byte compatibility gates F016; F015 direct tests gate F017 safety; F003 lands last against the unchanged `runWatcher` surface other slices rely on.

### Key Discoveries

- Package gates drift by hand: test glob `package.json:11` matches one level only; lint list `package.json:13` has `scripts/hooks`, format list `package.json:15` omits it. CI gate order at `.github/workflows/ci.yml:28-40`.
- Judge cap twin: `HARD_FAIL_TICKS_TO_CAP` at `src/judge-health.ts:47`, twin `HEALTH_CAP_STREAK` at `src/judge-rotation.ts:68`. Readers: `src/judge-shared.ts:13`, `src/judge.ts:19`, `src/judge-health.ts:285`, `src/judge-rotation.ts:212,265`.
- Unchecked cast at `src/judge-parse.ts:31`; safe `unknown` validator `readVerdict` at `src/judge-parse.ts:51`.
- Nine existing atomic writers (Step 2 agent correction, supersedes artifact count of eight): canonical `src/state.ts:250-272`, six `src/` copies, `scripts/fetch-linkedin.ts:173-189`, plus `writeCookieFile` at `scripts/login-linkedin.ts:92-118`. Nine distinct error prefixes; seven have test pins. `payload:` at `src/linkedin-payload.ts:143` and the cookie prefix at `scripts/login-linkedin.ts:116` have no prefix pin.
- One more bare `writeFile` at `src/threads-session.ts:56` writes into a fresh `mkdtemp` dir. No pre-existing file exists there. This writer stays excluded by design (recorded simple decision).
- Twin capture factories: `src/linkedin-capture.ts:159-228`, `src/glints-capture.ts:183-254`. Twin constants include `CAPTURE_SCHEMA_VERSION`, `CAPTURE_KEEP_SESSIONS`, `CAPTURE_MAX_BODY_BYTES`, `SESSION_DIR_RE` in both files.
- Direct attaches at `src/linkedin-walk.ts:183`, `src/fetch-threads.ts:412`, `src/glints-walk.ts:404`. Zero direct tests import `walkLinkedInSurface`, `allAvailabilityBlocked`, or `exhaustionRecord`.
- `runWatcher` at `src/index.ts:250-613`: partition `src/index.ts:284-295`, judge config and health resolve at `src/index.ts:402-410`, parked return at `src/index.ts:420-424`. The config and health segment stays in `runWatcher` (Step 2 correction to research Q9).
- `tests/index.test.ts` measures 2024 lines. One module-level temp dir at `tests/index.test.ts:378-399` serves all seven describes.
- F001 live measurement: 826246 KiB loose objects, greater than the 150 MiB N043 trigger (`.rpiv/guidance/architecture.md:58-66`).

Patterns to follow: verbatim-move extraction (`src/judge-shared.ts:4-5`), zero-import leaf (`src/judge-account.ts:1-11`), guard-before-cast (`readVerdict`, `src/judge-parse.ts:51`), URL-relative guard test (`tests/format-on-edit.test.ts:16-17`), pure test helper (`tests/judge-helpers.ts:1-10`), run-6 gated slices (`.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118`).

## Scope

### Building

- Slice 1 package gates (F004, F008, F009, F018) with guard test and CI steps.
- Slice 2 cap leaf (F006). Slice 3 parse guards (F013).
- Slice 4 atomic-write helper (F005, 9 sites). Slice 5 env writer (F011).
- Slice 6 capture core (F002). Slice 7 direct tests (F015). Slice 8 listener helpers (F017).
- Slice 9 replay skeleton (F016). Slice 10 `runWatcher` acquisition extraction (F003).
- Slice 11 test split (F014). Slice 12 docs dedupe (F007).
- F001 manual step: `git gc --aggressive` from a full clone, recorded in Slice 12 manual verification.

### Not Building

- F010 coverage metric, F012 log levels, F019 parser-cost measurement, F021 fourth platform. Each needs a decision or a measurement first.
- Behavior changes inside extraction slices.
- New runtime dependencies.
- Migration of the scratch writer at `src/threads-session.ts:56`.
- Parallel-stream or big-bang landing shapes (Options 3 and 4 in the solutions artifact).

## Decisions

### D1 Gated slice order (directional, locked)

Ambiguity: landing shape for 16 findings. Explored: Option 1 gated slices, Option 2 quick wins only, Option 3 parallel streams, Option 4 one large refactor (solutions artifact, Comparison table). Decision: Option 1 order, run-6 precedent at `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118`. Developer answer: ask advisor, advisor returned no result, then Proceed.

### D2 Cap leaf home (directional, locked; inherited from research checkpoint)

Ambiguity: `src/judge-shared.ts` home vs new leaf. `src/judge-shared.ts:13` runtime-imports `src/judge-health.ts:47`, so the shared home cycles. Decision: one new zero-import leaf modeled on `src/judge-account.ts:1-11`. The literal zero-runtime-import wording for `src/judge-rotation.ts:38-44` ends; the D5 boundary purpose survives.

### D3 Verbatim moves (directional, locked)

Decision: extraction slices move code byte-identical (`src/judge-shared.ts:4-5`, `src/pipeline-helpers.ts:3`). Behavior changes ride their own slices.

### D4 Shared cores with thin wrappers (directional, locked)

Decision: capture twins collapse to one core plus thin wrappers (`src/capture-core.ts`); replay twins share a skeleton with per-script callbacks; parser calls stay script-local. Template precedent: `scripts/replay-glints.ts:26-30`.

### D5 F005 scope includes the cookie writer (genuine, locked)

Ambiguity: artifacts list 8 writer sites; live code has 9. Explored: include `scripts/login-linkedin.ts:92-118` (9 sites, env-file becomes caller 10) vs exclude (8 sites, one copy survives). Decision: include. Helper signature `writeTextAtomic(path, text, nowMs)` beside `src/state.ts:237`; callers keep serialization and all nine prefixes verbatim.

### D6 Hybrid 12 slices (genuine, locked)

Ambiguity: 16 per-finding slices vs 5 tranches vs hybrid. Decision: hybrid 12. Only same-file fixes group (S1 edits `package.json` and `package-lock.json` once for F004/F008/F009/F018). F001 is a manual step, not a slice.

### D7 F018 gate scope (genuine, locked)

Ambiguity: madge scope and failure behavior. Decision: `madge --circular src` plus `depcheck`, CI steps after knip at `.github/workflows/ci.yml:40`, fail the job. No runtime dependency.

### D8 F013 guard shape (simple)

Decision: prove non-null non-array object at `src/judge-parse.ts:31` and `:86` sites, reuse `readVerdict` narrowing at `src/judge-parse.ts:51`. Container failure returns `null`; malformed items drop from the Map.

### D9 F011 swap point (simple)

Decision: swap only `src/env-file.ts:101` to the F005 helper. The no-change early return at `src/env-file.ts:99` stays before the call. Missing-parent creation by the helper is accepted new behavior.

### D10 F003 boundary (simple)

Decision: extract only the acquisition span from `src/index.ts:305`. Partition, judge config resolve (`src/index.ts:402-410`), parked return (`src/index.ts:420-424`), gate order, and notify loop stay in `runWatcher`.

### D11 F014 fracture (simple)

Decision: split `tests/index.test.ts` by describe; each new file owns its temp dir and one `after()` cleanup per `tests/judge-helpers.ts:1-10` precedent. No helper registers `after()` at import time.

### D12 F005 helper error contract (simple, locked at Slice 4 checkpoint)

Decision: `writeTextAtomic` rethrows the original error after temp cleanup (`throw error`); each of the nine wrappers catches and rethrows with its own verbatim prefix. No prefix parameter on the helper. Advisor-directed; ratified at the Slice 4 micro-checkpoint.

## Architecture

### tests/package-gates.test.ts — NEW
Guard test: lint and format operand lists in `package.json` stay equal; test script runs subdirectory tests.

```ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Pins for the package gates (F008/F009/F018): the lint and format operand
// lists in package.json must stay equal, the test script must use a
// recursive glob, and the madge/depcheck pins plus their CI steps must
// exist. Read by URL-relative path (tests/format-on-edit.test.ts idiom),
// never by cwd, so the suite stays valid from any working directory.

const PKG_PATH = fileURLToPath(new URL("../package.json", import.meta.url));
const CI_PATH = fileURLToPath(
  new URL("../.github/workflows/ci.yml", import.meta.url),
);

interface PackageJson {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPackageJson(): PackageJson {
  const raw: unknown = JSON.parse(readFileSync(PKG_PATH, "utf8"));
  assert.ok(raw !== null && typeof raw === "object", "package.json is an object");
  return raw as PackageJson;
}

/** Operand tokens after the biome subcommand head, sorted for set equality. */
function operandList(script: string, headTokens: number): string[] {
  return script.trim().split(/\s+/).slice(headTokens).sort();
}

describe("package gates", () => {
  it("lint and format operand lists stay equal (F008)", () => {
    const scripts = readPackageJson().scripts;
    const lint = scripts?.lint ?? "";
    const format = scripts?.format ?? "";
    assert.ok(lint !== "" && format !== "", "lint and format scripts exist");
    // lint runs "biome check <operands>"; format runs "biome format --write <operands>".
    assert.deepEqual(operandList(lint, 2), operandList(format, 3));
  });

  it("test script uses a recursive glob (F009)", () => {
    const test = readPackageJson().scripts?.test ?? "";
    assert.match(test, /tests\/\*\*\//);
  });

  it("madge and depcheck stay pinned with CI steps (F018)", () => {
    const devDependencies = readPackageJson().devDependencies;
    assert.ok(devDependencies?.madge, "madge devDependency present");
    assert.ok(devDependencies?.depcheck, "depcheck devDependency present");
    const ci = readFileSync(CI_PATH, "utf8");
    assert.match(ci, /npm run check-circular/);
    assert.match(ci, /npm run check-deps/);
  });
});
```

### package.json:11-15,36-44 — MODIFY
Recursive test glob, equal lint/format lists, `madge` and `depcheck` devDependencies, cross-spawn lockfile bump (lockfile regenerated by npm in this slice). Full new content; only the named lines change value. Slice 9 adds §scripts/replay-skeleton.ts§ to the lint and format operand lists.

```json
{
  "name": "loker-watcher",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "start": "tsx src/index.ts",
    "test": "tsx --test \"tests/**/*.test.ts\"",
    "typecheck": "tsc --noEmit",
    "lint": "biome check src tests scripts/probe-judge.ts scripts/fetch-linkedin.ts scripts/watch-linkedin.ts scripts/probe-linkedin.ts scripts/login-linkedin.ts scripts/reset-linkedin.ts scripts/linkedin-chain.ts scripts/replay-linkedin.ts scripts/probe-glints.ts scripts/replay-glints.ts scripts/replay-skeleton.ts scripts/hooks",
    "knip": "knip",
    "check-circular": "madge --circular src",
    "check-deps": "depcheck",
    "format": "biome format --write src tests scripts/probe-judge.ts scripts/fetch-linkedin.ts scripts/watch-linkedin.ts scripts/probe-linkedin.ts scripts/login-linkedin.ts scripts/reset-linkedin.ts scripts/linkedin-chain.ts scripts/replay-linkedin.ts scripts/probe-glints.ts scripts/replay-glints.ts scripts/replay-skeleton.ts scripts/hooks",
    "fetch-linkedin": "tsx scripts/fetch-linkedin.ts",
    "watch-linkedin": "tsx scripts/watch-linkedin.ts",
    "probe-linkedin": "tsx scripts/probe-linkedin.ts",
    "probe-glints": "tsx scripts/probe-glints.ts",
    "login-linkedin": "tsx scripts/login-linkedin.ts",
    "reset-linkedin": "tsx scripts/reset-linkedin.ts",
    "linkedin-chain": "tsx scripts/linkedin-chain.ts",
    "replay-linkedin": "tsx scripts/replay-linkedin.ts",
    "replay-glints": "tsx scripts/replay-glints.ts",
    "prepare": "husky"
  },
  "lint-staged": {
    "*.ts": [
      "biome check --write --no-errors-on-unmatched"
    ]
  },
  "dependencies": {
    "nodemailer": "^10.3.0",
    "playwright": "^1.49.1"
  },
  "devDependencies": {
    "@biomejs/biome": "^1.9.4",
    "@types/node": "^22.10.1",
    "depcheck": "^1.4.7",
    "husky": "^9.1.7",
    "knip": "^5.88.1",
    "lint-staged": "^15.3.0",
    "madge": "^8.0.0",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2"
  }
}
```

### package-lock.json — MODIFY
Regenerated by npm in Slice 1. No hand edits. `npm update cross-spawn` moves the transitive pin at `package-lock.json:1137` (7.0.6, advisories `<7.1.1`) inside execa range `^7.0.3` at `package-lock.json:1246`.

```bash
npm update cross-spawn
npm install -D madge depcheck
```

### .github/workflows/ci.yml:28-40 — MODIFY
`madge` circular check (src scope) and `depcheck` steps after the knip step. Both fail the job.

```yaml
      - name: Circular dependencies
        run: npm run check-circular

      - name: Unused dependencies
        run: npm run check-deps
```

### src/judge-cap.ts — NEW
Zero-import leaf holding `HARD_FAIL_TICKS_TO_CAP = 2`, modeled on `src/judge-account.ts:1-11`.

```ts
/**
 * The provider-health cap threshold (F006): consecutive hard-failed ticks
 * (terminal 5xx / transport / 401 / 403 — never 429) that cap an account at
 * ceiling 1. Zero imports — a true leaf, so judge-health, judge-shared,
 * judge, and judge-rotation all point INTO it without a runtime cycle
 * (madge --circular reads zero cycles over src). This leaf is the single
 * definition; judge-rotation's former local twin is deleted, so the
 * readers cannot drift.
 */

/** Consecutive hard-failed ticks that cap an account at ceiling 1. */
export const HARD_FAIL_TICKS_TO_CAP = 2;
```

### src/judge-health.ts:42-47,285,314 — MODIFY
Delete cap definition; import from leaf; writer migrates to helper in Slice 4. (Merged Slice 2 + Slice 4 fence; Slice 4 is the later slice and rewrites the whole fence.)

```ts
 * Module boundary (solutions 2026-11-07, verdict pass): a sibling of
 * judge-ceilings.ts — pure resolver, never-throw reader, atomic writer —
 * so judge-rotation.ts never runtime-imports this module (the half-open
 * predicate reads plain state fields inlined in the pick, and the cap
 * value comes from the judge-cap.ts leaf). The edge points one way at
 * runtime: judge.ts and index.ts import downward from here. The ledger

import { readFile } from "node:fs/promises";
import { JUDGE_HEALTH_PATH } from "./config.js";
import { HARD_FAIL_TICKS_TO_CAP } from "./judge-cap.js";
import type { LlmAccount } from "./judge-account.js";
import { writeTextAtomic } from "./state.js";
import type { AccountFailure } from "./types.js";

/**
 * Write the health envelope atomically (via writeTextAtomic): a crashed
 * run never leaves a partial file. Throws fail-visible — the flush
 * wrappers own the best-effort policy.
 */
export async function writeHealthAtomic(
  file: HealthFile,
  filePath: string = JUDGE_HEALTH_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(file, null, 2)}\n`;
  try {
    await writeTextAtomic(filePath, jsonContent, now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`health: atomic write failed for ${filePath}: ${message}`);
  }
}
```

### src/judge-shared.ts:13 — MODIFY
Read cap value from leaf; `buildFailuresFromLedger` import from health stays.

```ts
 * The seam pair (sleep/SleepFn) does NOT live here: it is cross-domain
 * (fetch-threads.ts and src/index.ts import it), so it moved to src/sleep.ts.
 * judge-rotation.ts never imports this module; its only runtime edge is
 * the judge-cap.ts leaf. The other one-way runtime edges run into
 * rotation (the blocked-pick policy in judge-exhaustion.ts composes
 * rotation primitives).

import { HARD_FAIL_TICKS_TO_CAP } from "./judge-cap.js";
import { buildFailuresFromLedger } from "./judge-health.js";
```

### src/judge.ts:19,209 — MODIFY
Read cap value from leaf for pool width.

```ts
import { HARD_FAIL_TICKS_TO_CAP } from "./judge-cap.js";
import { type TickOutcomes, readTickOutcomes } from "./judge-health.js";
```

### src/judge-rotation.ts:38-44,68,212,265 — MODIFY
Delete twin `HEALTH_CAP_STREAK`; read leaf value. Sole new runtime edge points into the leaf.

```ts
 * Health circuit (the provider-health boundary): the state carries the
 * health marks, the per-tick probe ledger, and the outcome ledger as plain
 * fields — the outcome shape is a plain inline union structurally equal to
 * the judge-health module's AccountTickOutcome, and NO runtime import of
 * that module exists. The pick applies the cap and the half-open probe
 * INLINE as plain field reads; the cap threshold is the shared
 * HARD_FAIL_TICKS_TO_CAP from the judge-cap.ts leaf.

// Type-only imports (D5): verbatimModuleSyntax erases them, so judge.ts and
// judge-dispatch.ts can import this module's runtime symbols with no runtime
// cycle. SleepFn moved to judge-dispatch.ts with judgePost (N042a) — the
// default `sleepFn: SleepFn = sleep` lives there now. N092: LlmAccount
// comes from the judge-account.ts leaf. The sole runtime import is the
// judge-cap.ts leaf (F006): no ./judge.js or ./judge-health.js runtime
// edge remains, type-only edges aside.
import { HARD_FAIL_TICKS_TO_CAP } from "./judge-cap.js";

    const capped = (state.healthMarks.get(index) ?? 0) >= HARD_FAIL_TICKS_TO_CAP;

  if ((state.healthMarks.get(accountIndex) ?? 0) >= HARD_FAIL_TICKS_TO_CAP) {
```

### src/judge-parse.ts:16-94 — MODIFY
`unknown` guard before narrowing at both parse sites; `readVerdict` shape reused.

```ts
export function parseVerdict(content: string): JudgeVerdict | null {
  try {
    const cleaned = content
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      return null;
    }

    const jsonStr = cleaned.slice(start, end + 1);
    const parsed: unknown = JSON.parse(jsonStr);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return readVerdict(parsed);
  } catch {
    return null;
  }
}

/** Validate one unknown bulk item as a JudgeVerdict; null when malformed. */
function readVerdict(item: unknown): JudgeVerdict | null {
  if (item === null || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }
  const record = item as Record<string, unknown>;
  if (typeof record.relevant === "boolean" && typeof record.locationOk === "boolean") {
    return { relevant: record.relevant, locationOk: record.locationOk };
  }
  return null;
}

// parseBulkVerdicts container site (src/judge-parse.ts:86-89) — replace the
// widening cast with an : unknown annotation; the existing guard and the
// Object.entries dispatch below it stay unchanged:
    const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
```

### src/state.ts:237-272 — MODIFY
Add `writeTextAtomic(path, text, nowMs)`; `writeStateAtomic` rides it and keeps the `state:` prefix.

```ts
export async function writeTextAtomic(
  filePath: string,
  text: string,
  nowMs: number = Date.now(),
): Promise<void> {
  const dir = dirname(filePath);
  const tempPath = stateTempPath(dir, nowMs);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tempPath, text, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch {
      // Best-effort cleanup of temp file
    }
    throw error;
  }
}

export async function writeStateAtomic(
  state: AppState,
  filePath: string = STATE_PATH,
  nowMs: number = Date.now(),
): Promise<void> {
  const jsonContent = `${JSON.stringify(state, null, 2)}\n`;
  try {
    await writeTextAtomic(filePath, jsonContent, nowMs);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`state: atomic write failed for ${filePath}: ${message}`);
  }
}
```

### src/judge-ceilings.ts:130-151 — MODIFY
Writer rides helper; serialization and `ceilings:` prefix stay.

```ts
import { readFile } from "node:fs/promises";
import { JUDGE_CEILINGS_PATH } from "./config.js";
import type { LlmAccount } from "./judge-account.js";
import { writeTextAtomic } from "./state.js";

export async function writeCeilingsAtomic(
  entries: CeilingsFile,
  filePath: string = JUDGE_CEILINGS_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(entries, null, 2)}\n`;
  try {
    await writeTextAtomic(filePath, jsonContent, now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`ceilings: atomic write failed for ${filePath}: ${message}`);
  }
}
```

### src/glints-leg.ts:136-157 — MODIFY
Writer rides helper; serialization and `glints:` prefix stay.

```ts
import { readFile } from "node:fs/promises";
import { GLINTS_LEG_PATH } from "./config.js";
import { writeTextAtomic } from "./state.js";

export async function writeGlintsLegAtomic(
  file: GlintsLegFile,
  filePath: string = GLINTS_LEG_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const jsonContent = `${JSON.stringify(file, null, 2)}\n`;
  try {
    await writeTextAtomic(filePath, jsonContent, now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`glints: atomic write failed for ${filePath}: ${message}`);
  }
}
```

### src/linkedin-payload.ts:120-145 — MODIFY
Writer rides helper; envelope built before the write; `payload:` prefix stays.

```ts
import { readFile } from "node:fs/promises";
import { writeTextAtomic } from "./state.js";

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
  try {
    await writeTextAtomic(filePath, `${JSON.stringify(envelope, null, 2)}\n`, now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`payload: atomic write failed for ${filePath}: ${message}`);
  }
}
```

### src/linkedin-capture.ts:159-228 — MODIFY
Full merged final file (Slice 6 rewrites the Slice 4 snippet fence): the factory collapses to a capture-core wrapper; the atomic write rides `writeTextAtomic` inside `src/capture-core.ts`.

```ts
/**
 * The LinkedIn raw-body capture sink (capture-first precondition, design
 * 2026-11-13): every intercepted flagship-web response body lands as ONE
 * atomic JSON file under captures/<UTC session stamp>/<padded ordinal>-<keyword-slug>.json
 * so scripts/replay-linkedin.ts can re-analyze the walk offline.
 *
 * Contract, in order:
 * - The sink WRITES; it never decides policy. A failed write rejects with
 *   the target named — the walk's captureOnce call owns the failure
 *   policy.
 * - captureOnce is the fire-and-forget seam the listener arms use: a sink
 *   rejection NEVER rejects the walk. The first failure per surface walk
 *   warns once; later failures stay quiet.
 * - The session stamp mints LAZILY on the first capture, so a walk whose
 *   pages fire no bodies creates no directory at all.
 *
 * Shared core (F002): the sink mechanics live in src/capture-core.ts
 * (makeCaptureSink / captureOnceCore / sessionStamp / surfaceSlug);
 * this module keeps the LinkedIn record shape, slug prefix, kill
 * switch, and warn/error prefixes and delegates. Record bytes are
 * unchanged: the core writes the record compact + trailing newline
 * through writeTextAtomic.
 *
 * Testability: the sink is a plain injectable closure — the offline suite
 * passes a tmp root (mkdtemp) or a recording fake; production builds it
 * once per tick/probe from LINKEDIN_CAPTURES_ROOT (src/config.ts). A
 * sink-less walk captures nothing, so npm test never writes into the repo.
 *
 * exactOptionalPropertyTypes: the matched-only envelope fields (minted,
 * fresh) are OMITTED via conditional spread — never undefined-assigned
 * (the surfaces-stamp precedent, src/types.ts:28).
 */
import { readdir } from "node:fs/promises";
import { LINKEDIN_CAPTURES_ROOT } from "./config.js";
import {
  captureOnceCore,
  makeCaptureSink,
  surfaceSlug as surfaceSlugWithPrefix,
} from "./capture-core.js";

export {
  CAPTURE_KEEP_SESSIONS,
  CAPTURE_MAX_BODY_BYTES,
  CAPTURE_SCHEMA_VERSION,
  sessionStamp,
} from "./capture-core.js";

/**
 * The metadata envelope INSIDE each capture file: the walk's facts at the
 * moment the body landed. `url` is FULL — only the unmatched arm's LOG
 * LINE truncates to 80 chars (src/linkedin-fetch.ts), never the record.
 */
export interface CaptureRecord {
  /** Envelope version (CAPTURE_SCHEMA_VERSION), independent of PAYLOAD_VERSION. */
  schemaVersion: number;
  /** ISO instant of the capture (the injected walk clock). */
  capturedAt: string;
  /** The walk label, "linkedin/<keyword>" — the keyword is the slug material. */
  label: string;
  /** 1-based per-walk ordinal, incremented synchronously in the listener. */
  ordinal: number;
  /** Matched-body count at capture time (liveness context; matched arm only). */
  received: number;
  /** FULL response URL. */
  url: string;
  /** HTTP status (the walk captures 200 matched bodies; unmatched can be any). */
  status: number;
  /** LINKEDIN_RESPONSE_RE match — the mint arm (true) vs the diagnostic arm (false). */
  matched: boolean;
  /** The verbatim response body. */
  body: string;
  /** Matched arm only: posts the parser minted (conditional spread — omitted when unmatched). */
  minted?: number;
  /** Matched arm only: posts that were NEW after urn dedupe (conditional spread). */
  fresh?: number;
}

/**
 * The sink seam the walk receives. A sink MAY reject — captureOnce turns
 * that into the warn-once policy; it must never be awaited by the walk.
 */
export type CaptureSink = (record: CaptureRecord) => Promise<void>;

/**
 * Warn-once state for one surface walk: the page-local unit that owns the
 * listener. Created per walkLinkedInSurface invocation.
 */
export interface CaptureWarnState {
  warned: boolean;
}

/**
 * Filename slug from a walk label's KEYWORD: the "linkedin/" prefix is
 * stripped first, then lowercase, non-alphanumeric runs fold to one hyphen,
 * trimmed, capped at 40 chars (re-trimmed), empty -> "surface". A keyword
 * like "#hiring indonesia" reads "hiring-indonesia"; a degenerate keyword
 * (pure emoji or CJK text sanitizes to nothing) reads "surface" — reachable
 * and collision-safe, because the padded ordinal keeps names unique within
 * the session stamp.
 */
export function surfaceSlug(label: string): string {
  return surfaceSlugWithPrefix(label, "linkedin/");
}

/**
 * The production sink, delegating to the shared capture core
 * (src/capture-core.ts) with the LinkedIn parameters. The session
 * stamp mints on the FIRST capture; retention prunes session-stamp
 * directories beyond the newest CAPTURE_KEEP_SESSIONS after every
 * successful write, best-effort. LINKEDIN_CAPTURE=off (N088 kill
 * switch) returns a no-op sink — a bare opt-in env read, deliberately
 * NOT an ENV_NAMES member (the documented default is capture ON).
 */
export function makeFsCaptureSink(
  root: string = LINKEDIN_CAPTURES_ROOT,
  now: () => number = Date.now,
  // Testability (the best-effort-prune pin): inject a throwing readdir to
  // prove a failed prune never fails the capture that just landed — the
  // ESM namespace cannot be monkey-patched (non-configurable properties).
  readdirFn: (path: string) => Promise<string[]> = readdir,
  env: Record<string, string | undefined> = process.env,
): CaptureSink {
  return makeCaptureSink<CaptureRecord>({
    root,
    now,
    readdirFn,
    env,
    killSwitchName: "LINKEDIN_CAPTURE",
    labelPrefix: "linkedin/",
    logPrefix: "linkedin-capture",
    errorPrefix: "capture",
  });
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy: the
 * sink's rejection NEVER propagates. The first rejection warns once
 * naming the error; later rejections stay quiet. Delegates to
 * captureOnceCore (src/capture-core.ts) with the LinkedIn log prefix.
 */
export function captureOnce(
  sink: CaptureSink,
  record: CaptureRecord,
  state: CaptureWarnState,
): void {
  captureOnceCore(sink, record, state, "linkedin-capture");
}
```

### src/glints-capture.ts:183-254 — MODIFY
Full merged final file (Slice 6 rewrites the Slice 4 snippet fence): the factory collapses to a capture-core wrapper; the atomic write rides `writeTextAtomic` inside `src/capture-core.ts`.

```ts
/**
 * The Glints raw-body capture sink (design 2026-12-05, Slice 3; the
 * capture-first precondition, lesson 6 — the harness ships WITH the
 * fetcher): every body the hosted walk acquires — one searchJobsV3
 * response per surface (the evaluate arm OR the explore-capture
 * fallback arm) and each enriched detail-page document — lands as ONE
 * atomic JSON file under
 * captures/<UTC session stamp>/<padded ordinal>-<keyword-slug>.json so
 * scripts/replay-glints.ts can re-run the parsers offline.
 *
 * Shared core (F002): the sink mechanics are shared with
 * src/linkedin-capture.ts through src/capture-core.ts — one core,
 * thin per-platform wrappers. This module keeps the Glints record
 * shape, slug prefix, kill switch, and warn/error prefixes. The
 * deliberate divergences from the LinkedIn envelope, all forced by the
 * hosted walk's own call shape:
 * - `kind` replaces `matched`. The LinkedIn listener flags
 *   regex-matched bodies amid the SSR firehose; the glints walk ISSUES
 *   its own calls, so there is no matched-vs-diagnostic arm to flag —
 *   and the replay must pick between the two parsers (parseSearchJobs
 *   over "search"/"fallback", parseJobPosting over "detail"), so the
 *   parser discriminator belongs on the record itself. The matched-
 *   arm-only fields (received, minted, fresh) have no analog for the
 *   same reason and are simply absent.
 * - "fallback" is its own kind, not a boolean: a body the
 *   explore-capture arm captured is the one deliberate robots
 *   departure (D2), leg-visible in the capture too, so an offline
 *   replay of a challenge event can tell the departure arm's bodies
 *   from the steady state's.
 *
 * Contract, in order (the LinkedIn shape):
 * - The sink WRITES; it never decides policy. A failed write rejects
 *   with the target named — the walk's captureOnce call owns the
 *   failure policy.
 * - captureOnce is the fire-and-forget seam the walk arms use: a sink
 *   rejection NEVER rejects the walk. The first failure per walk warns
 *   once; later failures stay quiet.
 * - The session stamp mints LAZILY on the first capture, so a walk
 *   whose calls fire no bodies creates no directory at all.
 *
 * Root: the captures tree is shared with the LinkedIn sink (the
 * .gitignore line covers both) and the one-writing-leg-per-checkout
 * invariant holds by construction — the PC leg runs from its dedicated
 * clone, the hosted glints walk runs on the Actions runner (fresh tree
 * every tick; the probe workflow uploads the session as an artifact)
 * or a local npm start — so the two sinks' session stamps never share
 * a directory.
 *
 * Testability: the sink is a plain injectable closure — the offline
 * suite passes a tmp root (mkdtemp); production builds it once per
 * walk. A sink-less walk captures nothing, so npm test never writes
 * into the repo.
 */
import { readdir } from "node:fs/promises";
import {
  captureOnceCore,
  makeCaptureSink,
  surfaceSlug as surfaceSlugWithPrefix,
} from "./capture-core.js";

export {
  CAPTURE_KEEP_SESSIONS,
  CAPTURE_MAX_BODY_BYTES,
  CAPTURE_SCHEMA_VERSION,
  sessionStamp,
} from "./capture-core.js";

/**
 * The captures root, shared with the LinkedIn sink (both write
 * captures/<stamp>/; see the module header's
 * one-writing-leg-per-checkout invariant). Gitignored scratch, NOT
 * committed state: the one-writer-per-file doctrine does not apply —
 * the hosted run's captures are ephemeral on the runner, and the probe
 * workflow uploads the session as an artifact for offline replay.
 */
const GLINTS_CAPTURES_ROOT = "captures";

/**
 * The metadata envelope INSIDE each capture file: the walk's facts at
 * the moment the body landed. `url` is FULL — the GraphQL endpoint for
 * search/fallback bodies, the detail-page URL for detail bodies.
 */
export interface GlintsCaptureRecord {
  /** Envelope version (CAPTURE_SCHEMA_VERSION). */
  schemaVersion: number;
  /** ISO instant of the capture (the injected walk clock). */
  capturedAt: string;
  /** The walk label, "glints/<value>" — the value is the slug material. */
  label: string;
  /** 1-based per-walk ordinal, incremented synchronously at the call site. */
  ordinal: number;
  /** Which parser the replay runs over the body (see the module header). */
  kind: "search" | "fallback" | "detail";
  /** FULL response URL: the GraphQL endpoint (search/fallback) or the detail page (detail). */
  url: string;
  /** HTTP status the call returned (the detail pages ride a 200 or fail the walk). */
  status: number;
  /** The verbatim response body (JSON for search/fallback, HTML for detail). */
  body: string;
}

/**
 * The sink seam the walk receives. A sink MAY reject — captureOnce
 * turns that into the warn-once policy; it must never be awaited by
 * the walk.
 */
export type GlintsCaptureSink = (record: GlintsCaptureRecord) => Promise<void>;

/**
 * Warn-once state for one walk arm: the page-local unit that owns the
 * call. Created per walk/enricher invocation.
 */
export interface GlintsCaptureWarnState {
  warned: boolean;
}

/**
 * Filename slug from a walk label's VALUE: the "glints/" prefix is
 * stripped first, then lowercase, non-alphanumeric runs fold to one
 * hyphen, trimmed, capped at 40 chars (re-trimmed), empty -> "surface".
 * A value like "react jakarta" reads "react-jakarta"; the reserved
 * main-board value "all" (D6) reads "all"; a degenerate value (pure
 * emoji sanitizes to nothing) reads "surface" — reachable and
 * collision-safe, because the padded ordinal keeps names unique within
 * the session stamp.
 */
export function surfaceSlug(label: string): string {
  return surfaceSlugWithPrefix(label, "glints/");
}

/**
 * The production sink, delegating to the shared capture core
 * (src/capture-core.ts) with the Glints parameters. The session
 * stamp mints on the FIRST capture; retention prunes session-stamp
 * directories beyond the newest CAPTURE_KEEP_SESSIONS after every
 * successful write, best-effort. GLINTS_CAPTURE=off (the N088 mirror
 * kill switch) returns a no-op sink — a bare opt-in env read,
 * deliberately NOT an ENV_NAMES member (the documented default is
 * capture ON).
 */
export function makeGlintsCaptureSink(
  root: string = GLINTS_CAPTURES_ROOT,
  now: () => number = Date.now,
  // Testability (the best-effort-prune pin): inject a throwing readdir to
  // prove a failed prune never fails the capture that just landed —
  // the ESM namespace cannot be monkey-patched (non-configurable
  // properties).
  readdirFn: (path: string) => Promise<string[]> = readdir,
  env: Record<string, string | undefined> = process.env,
): GlintsCaptureSink {
  return makeCaptureSink<GlintsCaptureRecord>({
    root,
    now,
    readdirFn,
    env,
    killSwitchName: "GLINTS_CAPTURE",
    labelPrefix: "glints/",
    logPrefix: "glints-capture",
    errorPrefix: "glints-capture",
  });
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy:
 * the sink's rejection NEVER propagates. The first rejection warns once
 * naming the error; later rejections stay quiet. Delegates to
 * captureOnceCore (src/capture-core.ts) with the Glints log prefix.
 */
export function captureOnce(
  sink: GlintsCaptureSink,
  record: GlintsCaptureRecord,
  state: GlintsCaptureWarnState,
): void {
  captureOnceCore(sink, record, state, "glints-capture");
}
```

### scripts/fetch-linkedin.ts:49,173-189 — MODIFY
`writeFlagAtomic` rides helper; first-write-wins check stays outside. Doc comment updated to name `writeTextAtomic`.

```ts
import { readFile, rm } from "node:fs/promises";
import { readSeenIdSet, writeTextAtomic } from "../src/state.js";

async function writeFlagAtomic(path: string, content: string, now: () => number): Promise<void> {
  try {
    await writeTextAtomic(path, content, now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`fetch-linkedin: atomic flag write failed for ${path}: ${message}`);
  }
}
```

### scripts/login-linkedin.ts:92-118 — MODIFY
`writeCookieFile` rides helper; cookie prefix stays verbatim (no test pin exists). Duplicate stub comment above it deleted.

```ts
import { join } from "node:path";
import { writeTextAtomic } from "../src/state.js";

export async function writeCookieFile(
  pair: LinkedInCookiePair,
  filePath: string,
  harvestedAt: string,
): Promise<void> {
  try {
    await writeTextAtomic(filePath, `${JSON.stringify({ ...pair, harvestedAt }, null, 2)}\n`, Date.now());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`login-linkedin: cookie write failed for ${filePath}: ${message}`);
  }
}
```

### tests/state.test.ts — MODIFY
Direct `writeTextAtomic` tests (Slice 4 scope addition, advisor-directed): exact bytes, rename-failure preservation + raw-error contract, mkdir-failure preservation. Names are slice-unique in the shared suite temp dir.

```ts
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import {
  // ...existing imports unchanged, plus:
  writeTextAtomic,
} from "../src/state.js";

describe("writeTextAtomic", () => {
  it("writes the exact text bytes and leaves no temp file", async () => {
    const path = await tempStateFile("text-atomic.txt");
    await writeTextAtomic(path, "hello\n", NOW);
    assert.equal(await readFile(path, "utf8"), "hello\n");
    const leftovers = (await readdir(dirname(path))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []);
  });

  it("leaves the existing target untouched and removes the temp when rename fails", async () => {
    const seeded = await tempStateFile("text-rename-fail.txt");
    const base = dirname(seeded);
    const target = join(base, "text-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail
    await assert.rejects(
      () => writeTextAtomic(target, "hello\n", NOW),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        // Raw-error contract: the helper rethrows the original error;
        // the per-writer prefix is the CALLER's job (writeStateAtomic).
        assert.doesNotMatch(error.message, /^state: atomic write failed/);
        return true;
      },
    );
    assert.ok((await stat(target)).isDirectory()); // target untouched
    const leftovers = (await readdir(base)).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });

  it("preserves a seeded sibling file when the target directory cannot be created", async () => {
    const seeded = await tempStateFile("text-mkdir-fail.txt");
    const base = dirname(seeded);
    const blockedDir = join(base, "text-blocked-file");
    await writeFile(blockedDir, "a file, not a directory", "utf8");
    const target = join(blockedDir, "text.txt");
    await assert.rejects(() => writeTextAtomic(target, "hello\n", NOW));
    assert.equal(await readFile(blockedDir, "utf8"), "a file, not a directory");
  });
});
```

### src/env-file.ts:83-104 — MODIFY
Line 101 routes through helper. No-change early return stays first.

```ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeTextAtomic } from "./state.js";

// upsertDotEnvLine tail — the no-change early return stays before the write:
  if (index >= 0 && lines[index] === line) return false;
  if (index >= 0) lines[index] = line;
  else lines.push(line);
  await writeTextAtomic(filePath, `${lines.join("\n")}\n`);
  return true;
```

### src/capture-core.ts — NEW
Shared sink core (Slice 6, F002): constants, `sessionStamp`, `surfaceSlug`, `makeCaptureSink`, `captureOnceCore`. Both capture wrappers delegate here; records pass to `JSON.stringify` untouched.

```ts
/**
 * The shared raw-body capture core (F002): the sink mechanics both
 * platform capture modules used to duplicate — the lazy UTC session
 * stamp, the 8 MiB byte bound, the atomic compact-JSON write, and the
 * keep-newest retention prune — parameterized by root, slug prefix,
 * kill-switch name, and warn/error prefixes. The per-platform modules
 * (src/linkedin-capture.ts, src/glints-capture.ts) keep their record
 * shapes and export surfaces and delegate here; each record reaches
 * JSON.stringify untouched, so capture bytes stay byte-compatible
 * across the extraction (both replay suites pin this).
 *
 * Every export has an importer in this slice: the two wrapper modules
 * (knip runs per slice). Nothing here decides policy — a failed write
 * rejects with the caller's error prefix named, and captureOnceCore
 * owns the warn-once policy for the sink seam.
 */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { writeTextAtomic } from "./state.js";

/** Envelope schema for one captured body. Bumped on a shape change. */
export const CAPTURE_SCHEMA_VERSION = 1;

/**
 * Retention for the captures root: after each write the sink prunes
 * session-stamp directories beyond the newest N. The measured LinkedIn
 * session (2026-11-13: one surface, 54 bodies) ran ~85 MB per walk, so
 * the DISK bound is keep-N x ~85 MB (~1.7 GB steady-state at 20); the
 * Glints hosted tick writes roughly 14 MB (one small body per surface
 * plus up to ENRICHMENT_CAP detail pages), so keep-20 binds local runs
 * only (~280 MB steady state). The per-platform kill switches
 * (LINKEDIN_CAPTURE / GLINTS_CAPTURE) are the disk-pressure escapes.
 */
export const CAPTURE_KEEP_SESSIONS = 20;

/**
 * Outlier bound for one captured body (N051, both platforms): 8 MB
 * skips only the rare outlier — a body that would dominate the
 * session's bytes on its own. Measured in UTF-8 BYTES, not
 * String.length: length counts UTF-16 code units, so a body of
 * multi-byte characters under-reports by up to 4x. The guard SKIPS the
 * write; it never truncates — the replay reads verbatim bodies, and
 * the round-trip pins deep-equal the parsed record, so a truncated
 * body would fail them.
 */
export const CAPTURE_MAX_BODY_BYTES = 8 * 1024 * 1024;

/** Session-stamp directory shape (sessionStamp's output). */
const SESSION_DIR_RE = /^\d{8}T\d{6}Z$/;

/**
 * UTC session stamp for the captures directory: 2026-11-13T04:24:35.000Z
 * reads 20261113T042435Z — Windows-safe (no colon), sorts lexically.
 */
export function sessionStamp(now: () => number = Date.now): string {
  return new Date(now())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * Filename slug from a walk label: the platform prefix is stripped
 * first, then lowercase, non-alphanumeric runs fold to one hyphen,
 * trimmed, capped at 40 chars (re-trimmed), empty -> "surface".
 */
export function surfaceSlug(label: string, prefix: string): string {
  const keyword = label.startsWith(prefix) ? label.slice(prefix.length) : label;
  const slug = keyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug.length > 0 ? slug : "surface";
}

/**
 * The shared production sink: atomic whole-file writes (via
 * writeTextAtomic, the Slice 4 helper) under
 * <root>/<session stamp>/<padded ordinal>-<slug>.json. The ordinal
 * pads to 3 digits so lexical order IS arrival order past 10 files.
 * The session stamp mints on the FIRST capture — a body-less walk
 * creates no directory. After every successful write the sink prunes
 * session-stamp directories beyond the newest CAPTURE_KEEP_SESSIONS —
 * best-effort; a failed prune never fails the capture that just
 * landed. A failed write rejects naming the target with the caller's
 * error prefix; captureOnceCore owns the warn policy.
 */
export function makeCaptureSink<TRecord extends { label: string; ordinal: number; body: string }>(options: {
  root: string;
  now: () => number;
  readdirFn: (path: string) => Promise<string[]>;
  env: Record<string, string | undefined>;
  killSwitchName: string;
  labelPrefix: string;
  logPrefix: string;
  errorPrefix: string;
}): (record: TRecord) => Promise<void> {
  if (options.env[options.killSwitchName] === "off") {
    return async () => {};
  }
  let session: string | undefined;
  let skippedWarned = false;
  return async (record: TRecord): Promise<void> => {
    // The bound runs BEFORE the lazy session stamp and before the
    // write: a fully-skipped walk creates no directory at all, and an
    // over-bound body costs one byteLength call. One warn per sink
    // (the captureOnce policy): a walk whose every body is an outlier
    // must not spam the log.
    const bodyBytes = Buffer.byteLength(record.body, "utf8");
    if (bodyBytes > CAPTURE_MAX_BODY_BYTES) {
      if (!skippedWarned) {
        skippedWarned = true;
        console.warn(
          `${options.logPrefix}: skipped ${record.label} body ${record.ordinal} — ${bodyBytes} bytes exceeds the ${CAPTURE_MAX_BODY_BYTES}-byte bound (further skips stay quiet)`,
        );
      }
      return;
    }
    session ??= sessionStamp(options.now);
    const dir = join(options.root, session);
    const target = join(
      dir,
      `${String(record.ordinal).padStart(3, "0")}-${surfaceSlug(record.label, options.labelPrefix)}.json`,
    );
    try {
      await writeTextAtomic(target, `${JSON.stringify(record)}\n`, options.now());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${options.errorPrefix}: atomic write failed for ${target}: ${message}`);
    }
    // Retention: keep only the newest CAPTURE_KEEP_SESSIONS session
    // stamps. A failed prune NEVER fails the capture — the write
    // already landed (the best-effort temp-cleanup idiom); the next
    // successful prune cleans up.
    try {
      const stale = (await options.readdirFn(options.root))
        .filter((name) => SESSION_DIR_RE.test(name))
        .sort()
        .slice(0, -CAPTURE_KEEP_SESSIONS);
      for (const name of stale) {
        await rm(join(options.root, name), { recursive: true, force: true });
      }
    } catch {
      // best-effort: never converts a landed capture into a sink failure
    }
  };
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy: the
 * sink's rejection NEVER propagates (the walk arms' catches stay the
 * only swallows in the walk). The first rejection warns once, prefixed
 * with the caller's log prefix, naming the error; later rejections
 * stay quiet — a persistently broken sink must not spam every body,
 * and a fully silent sink would void the capture precondition
 * invisibly (the replay would find nothing).
 */
export function captureOnceCore<TRecord>(
  sink: (record: TRecord) => Promise<void>,
  record: TRecord,
  state: { warned: boolean },
  logPrefix: string,
): void {
  void sink(record).catch((error: unknown) => {
    if (state.warned) return;
    state.warned = true;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `${logPrefix}: sink failed (first this walk; further failures stay quiet) — ${message}`,
    );
  });
}
```

### tests/judge-shared.test.ts — NEW
Direct pins for `allAvailabilityBlocked` (`src/judge-shared.ts:56`) and `exhaustionRecord` (`src/judge-shared.ts:146`).

```ts
/**
 * Direct suite for the judge-shared predicates (F015): allAvailabilityBlocked
 * and exhaustionRecord were previously exercised only indirectly through the
 * dispatch and exhaustion suites, so a predicate regression surfaced as a
 * nonlocal judge failure. These pins lock the mask/health semantics at the
 * seam: the blocked mask is terminal per seat, a capped seat blocks the pool
 * only once its half-open probe is spent and nothing is in flight, and the
 * exhaustion record merges ledger, blocked, and capped sources in pool order
 * with earlier sources winning per account. Fixtures ride the canonical
 * freshState (tests/judge-helpers.ts); the cap threshold comes from the
 * judge-cap leaf (Slice 2), never a local literal.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import { HARD_FAIL_TICKS_TO_CAP } from "../src/judge-cap.js";
import { allAvailabilityBlocked, exhaustionRecord } from "../src/judge-shared.js";
import { freshState } from "./judge-helpers.js";

const ACCOUNTS: LlmAccount[] = [
  { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  { baseUrl: "https://four.api/v1", apiKey: "k4", model: "m4" },
];

const TWO = ACCOUNTS.slice(0, 2);

describe("allAvailabilityBlocked", () => {
  it("is false for a healthy pool with no mask and no health marks", () => {
    assert.equal(allAvailabilityBlocked(freshState(TWO)), false);
  });

  it("is true when every seat sits in the blocked mask, in-flight counts aside", () => {
    const state = freshState(
      TWO,
      new Map(),
      new Map([
        [0, "HTTP 401 — key dead"],
        [1, "HTTP 403 — key dead"],
      ]),
    );
    state.inFlight.set(0, 1);
    state.inFlight.set(1, 2);
    assert.equal(allAvailabilityBlocked(state), true);
  });

  it("is false while any uncapped seat can still progress", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is false while a capped seat has not spent its half-open probe", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is false while a capped, probed seat still has a call in flight", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.probedThisTick.add(1);
    state.inFlight.set(1, 1);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is true when the only unblocked seat is capped, probed, and idle", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), true);
  });

  it("treats one mark below the cap threshold as uncapped", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP - 1);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("treats a streak past the cap threshold as capped", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP + 2);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), true);
  });
});

describe("exhaustionRecord", () => {
  it("carries each hard-failed ledger cause in pool order", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.outcomeLedger.set(1, { kind: "hard-failed", reason: "HTTP 503" });
    state.outcomeLedger.set(0, { kind: "hard-failed", reason: "HTTP 500" });
    state.outcomeLedger.set(2, { kind: "ok" });
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 500" },
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 503" },
    ]);
  });

  it("names a cooling-only account with the 429 cause", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.cooldownUntil.set(2, 60_000);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 3, baseUrl: "https://three.api/v1", reason: "HTTP 429" },
    ]);
  });

  it("appends an availability-refused seat with its refusal reason verbatim", () => {
    const state = freshState(
      ACCOUNTS.slice(0, 3),
      new Map(),
      new Map([[1, "HTTP 401 — key dead"]]),
    );
    assert.deepEqual(exhaustionRecord(state), [
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 401 — key dead" },
    ]);
  });

  it("appends a capped account neither source explained", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "capped by provider health" },
    ]);
  });

  it("merges all sources in pool order with the ledger winning per account", () => {
    const state = freshState(
      ACCOUNTS,
      new Map(),
      new Map([
        [0, "HTTP 401 — key dead"],
        [1, "HTTP 403 — key dead"],
      ]),
    );
    state.outcomeLedger.set(0, { kind: "hard-failed", reason: "HTTP 503" });
    state.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP);
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.healthMarks.set(2, HARD_FAIL_TICKS_TO_CAP + 1);
    state.cooldownUntil.set(3, 60_000);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 503" },
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 403 — key dead" },
      { account: 3, baseUrl: "https://three.api/v1", reason: "capped by provider health" },
      { account: 4, baseUrl: "https://four.api/v1", reason: "HTTP 429" },
    ]);
  });

  it("is empty when no source names any account", () => {
    assert.deepEqual(exhaustionRecord(freshState(TWO)), []);
  });
});
```

### tests/linkedin-walk.test.ts — NEW
Staged-page-double walk test; pins fire-time mint and fire order.

```ts
/**
 * Direct suite for the LinkedIn surface walk (F015): walkLinkedInSurface was
 * previously exercised only through fetchLinkedInPosts, so a walk-local
 * regression surfaced inside the orchestration suite. This pin drives the
 * walk itself with a staged PageLike double whose response.text() promises
 * park until the settle wait releases them in REVERSE fire order — the
 * stream-order sequence minted synchronously at fire time (before the text
 * await) is the only thing that keeps the seen-stop fold in fire order, so
 * the click transcript proves the mint point: fire order fresh, seen, seen,
 * seen folds to a streak of 3 and stops after round 1, while a completion-
 * order mint would end the fold on the fresh body (streak 0) and click on.
 * Zero network, zero real sleeps, no Playwright import (the fetch-threads
 * suite idiom); card bodies reuse the linkedin-fetch suite shape.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LinkedinSurface } from "../src/config-file.js";
import type { ContextLike, LocatorLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import { buildContentSearchUrl } from "../src/linkedin-parser.js";
import {
  DOM_PROBE_JS,
  LINKEDIN_SETTLE_MS,
  SCROLL_JS,
} from "../src/linkedin-walk-static.js";
import { walkLinkedInSurface } from "../src/linkedin-walk.js";

const FLAGSHIP_SEARCH_URL = "https://www.linkedin.com/flagship-web/search/results/content/";

/** Capture-shaped ids: BigInt(epochMs) << 22n — the parser clock inverse. */
const BASE_MS = Date.UTC(2026, 10, 11, 8, 0, 0);
const idAt = (n: number): string => (BigInt(BASE_MS + n * 60_000) << 22n).toString();
const postText = (n: number): string => `hiring post ${n} — Jakarta`;
const urnAt = (n: number): string => `urn:li:activity:${idAt(n)}`;

/** One flight line. */
const row = (id: string, payload: unknown): string => `${id}:${JSON.stringify(payload)}`;

let cardSeq = 0;

/** One capture-shaped card: the id row carries the urn, the marker $-refs it. */
const cardBody = (id: string, text: string): string => {
  const n = (cardSeq += 1) * 10;
  return [
    row(String(n), { tracking: { activityUrn: { urn: `urn:li:activity:${id}` } } }),
    row(String(n + 1), [
      "$",
      "$Lmark",
      null,
      {
        viewTrackingSpecs: { viewName: "feed-commentary", legacyControlName: "commentary_text" },
        children: ["$", "$Ldiv", null, { textProps: { children: [text] } }],
        interactionTypes: `$${n}`,
      },
    ]),
  ].join("\n");
};

/** Drain the walk's async body reads: one setImmediate tick per flush. */
const flush = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));

/** One parked response body: text() resolves only when the test releases it. */
interface StagedBody {
  body: string;
  promise: Promise<string>;
  resolve: (body: string) => void;
}

function deferredBody(body: string): StagedBody {
  let resolve!: (body: string) => void;
  const promise = new Promise<string>((r) => {
    resolve = r;
  });
  return { body, promise, resolve };
}

/**
 * The staged context: goto fires every staged response synchronously in
 * array (fire) order; the round-1 settle wait releases the parked text()
 * promises in reverse and flushes, so completion order is the exact
 * reverse of fire order before the walk next observes the map.
 */
function stagedContext(bodies: readonly StagedBody[]): {
  context: ContextLike;
  gotos: string[];
  clicks: number[];
  closed: { value: boolean };
} {
  const listeners: Array<(response: ResponseLike) => void> = [];
  const gotos: string[] = [];
  const clicks: number[] = [];
  const closed = { value: false };
  let currentUrl = "";
  let released = false;
  const releaseReverse = (): void => {
    if (released) return;
    released = true;
    for (let index = bodies.length - 1; index >= 0; index -= 1) {
      const staged = bodies[index];
      if (staged !== undefined) staged.resolve(staged.body);
    }
  };
  const page: PageLike = {
    url: () => (currentUrl === "" ? "about:blank" : currentUrl),
    goto: async (url) => {
      gotos.push(url);
      currentUrl = url;
      for (const staged of bodies) {
        const response: ResponseLike = {
          url: () => FLAGSHIP_SEARCH_URL,
          status: () => 200,
          text: () => staged.promise,
        };
        for (const listener of listeners) listener(response);
      }
      return undefined;
    },
    waitForFunction: async () => undefined,
    content: async () => "<html></html>",
    on: (_event, listener) => {
      listeners.push(listener);
      return undefined;
    },
    locator: () => {
      const handle: LocatorLike = {
        first: () => handle,
        waitFor: async () => undefined,
        click: async () => {
          clicks.push(clicks.length + 1);
        },
      };
      return handle;
    },
    evaluate: async (script: string) => {
      // The probe/scroll snippets answer with a report string; the only
      // other evaluate the walk makes is the liveness post count.
      if (script === DOM_PROBE_JS || script === SCROLL_JS) return "{}";
      return 1;
    },
    waitForTimeout: async (ms: number) => {
      if (ms === LINKEDIN_SETTLE_MS) releaseReverse();
      await flush();
      await flush();
    },
    close: async () => {
      closed.value = true;
    },
  };
  const context: ContextLike = {
    newPage: async (): Promise<PageLike> => page,
    addInitScript: async () => undefined,
    close: async () => undefined,
  };
  return { context, gotos, clicks, closed };
}

describe("walkLinkedInSurface", () => {
  it("folds the seen streak in fire order when bodies complete in reverse (N046)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    // Fire order: body 1 fresh, bodies 2-4 seen. Reverse completion would
    // fold seen, seen, seen, fresh (streak 0, no stop) if the sequence were
    // minted at completion; fire-time minting folds fresh, seen, seen, seen
    // (streak 3) and the seen-stop breaks after round 1.
    const bodies: StagedBody[] = [
      deferredBody(cardBody(idAt(1), postText(1))),
      deferredBody(cardBody(idAt(2), postText(2))),
      deferredBody(cardBody(idAt(3), postText(3))),
      deferredBody(cardBody(idAt(4), postText(4))),
    ];
    const seenIds = new Set([2, 3, 4].map(urnAt));
    const { context, gotos, clicks, closed } = stagedContext(bodies);
    const surface: LinkedinSurface = { type: "linkedin", value: "#race" };
    const posts = await walkLinkedInSurface(context, surface, {
      scrollRounds: 3,
      seenIds,
      captureOrdinal: { value: 0 },
    });
    assert.deepEqual(gotos, [buildContentSearchUrl("#race")]);
    assert.deepEqual(clicks, [1]); // the seen-stop broke after round 1 — no round 2 click
    assert.deepEqual(
      posts.map((post) => post.id),
      [4, 3, 2, 1].map(urnAt), // arrival (completion) order in the returned map
    );
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: ${urnAt(4)}`)));
    assert.equal(
      lines.some((line) => line.endsWith(`seen-stop: ${urnAt(2)}`)),
      false,
    );
    assert.ok(
      lines.some((line) => /OK — 4 post\(s\) from 4 response\(s\).*1 click\(s\) fired/.test(line)),
    );
    assert.equal(closed.value, true); // teardown on the seen-stop path
  });
});
```

### src/linkedin-walk.ts:183,230-233 — MODIFY
Listener helper registers at the current attach point, before navigation; mint stays synchronous.

```ts
  // Attach before navigation: the initial results stream through the
  // page's first flagship-web response. The parser never throws, so the
  // one catch guards only the body read racing the page close.
  const attachLinkedInResponseListener = (): void => {
    page.on("response", (response) => {
      const url = response.url();
      const matched = LINKEDIN_RESPONSE_RE.test(url) && response.status() === 200;
      // Diagnostic (live rehearsal 2026-11-11): an UNMATCHED flagship-web body
      // is read once and named with what it carries. A headed run failed LEG
      // DEAD while the page fired five flagship responses — the results were
      // arriving on an endpoint LINKEDIN_RESPONSE_RE does not match, and
      // nothing said so. This line makes that visible instead of silent.
      if (!matched && /flagship-web/i.test(url)) {
        void (async () => {
          try {
            const body = await response.text();
            // Capture-first (design 2026-11-13): the diagnostic arm records
            // the body too — the SSR firehose (ids=0, markers=0) is a REAL
            // response, and the replay needs it (commit 9fa2a7e).
            if (captureSink !== undefined) {
              captureOrdinal.value += 1;
              captureOnce(
                captureSink,
                {
                  schemaVersion: CAPTURE_SCHEMA_VERSION,
                  capturedAt: new Date(nowFn()).toISOString(),
                  label,
                  ordinal: captureOrdinal.value,
                  received,
                  url,
                  status: response.status(),
                  matched: false,
                  body,
                },
                captureWarn,
              );
            }
            const ids = new Set([...body.matchAll(ACTIVITY_ID_RE)].map((m) => m[1])).size;
            const markers = (body.match(/legacyControlName":"commentary_text/g) || []).length;
            console.log(
              `fetch: ${label} flagship (unmatched): ${response.status()} ids=${ids} markers=${markers} ${url.slice(0, 80)}`,
            );
          } catch (error) {
            // The body read can race the page close — that class stays
            // silent. Anything else is a real fault: warn once per walk.
            if (!isPageCloseRace(error)) warnBodyFault("unmatched", error);
          }
        })();
        return;
      }
      if (!matched) return;
      // Mint the stream-order sequence SYNCHRONOUSLY, before the try and
      // before the await: this is the body's FIRE order, not its completion
      // order (N046).
      const seq = (seenSeq += 1);
      void (async () => {
        try {
          const body = await response.text();
          received += 1;
          const minted = collectLinkedInPosts(body);
          let fresh = 0;
          for (const post of minted) {
            if (posts.has(post.id)) continue; // first-wins by urn
            posts.set(post.id, post);
            // The entry carries the PRE-AWAIT seq: id and seen only exist
            // after the parse, but the order is the fire order.
            seenEntries.push({ seq, id: post.id, seen: seenIds.has(post.id) });
            fresh += 1;
          }
          // Fold in seq order, not completion order (N046).
          if (fresh > 0) foldSeenStreak();
          if (minted.length > 0) parsed += 1;
          // Extensive logging (live rehearsal 2026-11-11): every body names
          // its size, its mint count, and how many were NEW. Without this,
          // "no body arrived" and "body arrived, all duplicates" look alike.
          console.log(
            `fetch: ${label} body ${received}: ${body.length}B — ${minted.length} minted, ${fresh} new, ${minted.length - fresh} dup (total ${posts.size})`,
          );
          // Capture-first (design 2026-11-13): the matched arm adds minted/
          // fresh to the envelope — the replay names the mint decision per
          // row against these facts.
          if (captureSink !== undefined) {
            captureOrdinal.value += 1;
            captureOnce(
              captureSink,
              {
                schemaVersion: CAPTURE_SCHEMA_VERSION,
                capturedAt: new Date(nowFn()).toISOString(),
                label,
                ordinal: captureOrdinal.value,
                received,
                url,
                status: response.status(),
                matched: true,
                body,
                minted: minted.length,
                fresh,
              },
              captureWarn,
            );
          }
        } catch (error) {
          // The body read can race the page close — that class stays silent.
          if (!isPageCloseRace(error)) warnBodyFault("matched", error);
        }
      })();
    });
  };
  attachLinkedInResponseListener();
```

### src/fetch-threads.ts:412 — MODIFY
Listener helper at the direct attach point; forwarder at `:169` unchanged.

```ts
  // Attach before navigation: the logged-in feed streams post data through
  // graphql XHR responses, not the initial data-sjs blobs.
  const attachThreadsResponseListener = (): void => {
    page.on("response", (response) => {
      if (posts.size >= MAX_POSTS_PER_SURFACE) return;
      if (!/graphql/i.test(response.url()) || response.status() !== 200) return;
      void (async () => {
        try {
          const body = await response.text();
          if (!body.includes("thread_items")) return;
          xhrBodies += 1;
          const items: unknown[] = [];
          collectThreadItems(JSON.parse(body), items);
          for (const item of items) {
            const post = normalizeThreadItem(item);
            if (post !== null) posts.set(post.id, post);
          }
        } catch (error) {
          // The page-close race stays silent; a real body fault warns once
          // per walk (N071) instead of vanishing next to the designed swallow.
          if (!isPageCloseRace(error)) warnBodyFault("graphql", error);
        }
      })();
    });
  };
  attachThreadsResponseListener();
```

### src/glints-walk.ts:404 — MODIFY
Listener helper at the direct attach point, before gate and navigation.

```ts
  // Attach before navigation: the app's own XHR can fire during the load.
  const attachGlintsFallbackListener = (): void => {
    page.on("response", (response) => {
      if (capture !== undefined) return;
      if (!isGlintsGraphqlUrl(response.url())) return;
      const status = response.status();
      if (status === 200) {
        void (async () => {
          const body = await response.text();
          if (!body.includes("searchJobsV3")) return;
          capture = { status, body };
        })();
        return;
      }
      // A non-200 on the page's own graphql request is the firewall signal.
      void (async () => {
        const body = await response.text();
        capture = { status, body };
      })();
    });
  };
  attachGlintsFallbackListener();
```

### scripts/replay-skeleton.ts — NEW
Shared replay gate, default reader, and { reports } assembly (F016). Per-script walks supply parsing and printing; envelope validation and CLI tails stay script-local.

```ts
/**
 * The shared replay skeleton (F016): the mechanics both replay scripts
 * duplicated — the tagged zero-argv gate, the default capture-file
 * reader, and the { reports } assembly — parameterized only by the
 * usage line (each script's gate message carries its own evidence
 * lifecycle) and the input walk. Everything evidence-shaped stays
 * script-local: each replay keeps its envelope guard, parser calls,
 * print lines, and (Glints) session verdict in its own module, so the
 * printed evidence and every failure message stay byte-identical to
 * the pre-extraction scripts. The walk receives the resolved argv and
 * the read function and returns its analyses in input order; gate
 * failures THROW (the tagged gate), so the caller-owned CLI wrapper in
 * each script still owns the exit, and importing this module runs
 * nothing.
 */
import { readFile } from "node:fs/promises";

// --- the tagged zero-argv gate (name constant + factory + guard),
//     shared because both replays define the same failure mode; the
//     usage message stays per-script ---

export const REPLAY_NO_INPUT = "ReplayNoInputError";

/** Thrown when a replay receives no input (zero argv). */
export interface ReplayNoInput extends Error {
  name: string;
}

export function makeReplayNoInput(usage: string): ReplayNoInput {
  const error = new Error(usage) as ReplayNoInput;
  error.name = REPLAY_NO_INPUT;
  return error;
}

export function isReplayNoInput(error: unknown): error is ReplayNoInput {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REPLAY_NO_INPUT
  );
}

/** Reads one capture file as UTF-8 text. Default: readFile(path, "utf8"). */
type ReplayReadText = (path: string) => Promise<string>;

/**
 * Run one replay over its inputs: resolve argv (default
 * process.argv.slice(2)), throw the tagged gate on zero inputs, then
 * hand the walk the argv and the read function (default: readFile as
 * UTF-8) and resolve with the walk's analyses as { reports }, in input
 * order. The walk owns every read/parse/print step, so every failure
 * keeps its script-local message for the FAILED wrapper.
 */
export async function runReplaySkeleton<TAnalysis>(
  usage: string,
  deps: {
    argv?: readonly string[];
    readText?: ReplayReadText;
  },
  walk: (argv: readonly string[], readText: ReplayReadText) => Promise<TAnalysis[]>,
): Promise<{ reports: TAnalysis[] }> {
  const argv = deps.argv ?? process.argv.slice(2);
  if (argv.length === 0) throw makeReplayNoInput(usage);
  const readText = deps.readText ?? (async (path: string) => readFile(path, "utf8"));
  const reports = await walk(argv, readText);
  return { reports };
}
```

### scripts/replay-linkedin.ts:663-698 — MODIFY
`runReplay` rides skeleton; argv walk and `analyzeBody` stay local.

```ts
import { pathToFileURL } from "node:url";
import { CAPTURE_SCHEMA_VERSION, type CaptureRecord } from "../src/linkedin-capture.js";
import {
  type CardJoin,
  GRAPH_PATH_RE,
  GRAPH_WHOLE_RE,
  URN_ANYWHERE_RE,
  joinCards,
  parseFlightRows,
} from "../src/linkedin-parser.js";
import {
  type ReplayNoInput,
  isReplayNoInput,
  makeReplayNoInput,
  runReplaySkeleton,
} from "./replay-skeleton.js";

// --- the tagged zero-argv gate (name constant + factory + guard),
//     shared via scripts/replay-skeleton.ts (F016); local to this file
//     only in its usage line, because the gate message carries the
//     retention window this replay's evidence rolls off under ---

export { REPLAY_NO_INPUT, type ReplayNoInput, isReplayNoInput } from "./replay-skeleton.js";

/** Thrown when runReplay receives no capture path. */
export function replayNoInput(): ReplayNoInput {
  return makeReplayNoInput(USAGE);
}

/**
 * Run the replay over one or more capture files: read, validate,
 * analyze, print each body's evidence block, and resolve with the
 * per-body analyses. Gate failures THROW (the fetchTick model): the
 * zero-argv gate is tagged, every read/parse/shape failure keeps its
 * own message for the FAILED wrapper.
 */
export async function runReplay(deps: ReplayDeps = {}): Promise<ReplayResult> {
  return runReplaySkeleton(USAGE, deps, async (argv, readText) => {
    const reports: BodyAnalysis[] = [];
    for (const path of argv) {
      const analysis = analyzeBody(await readCapture(path, readText));
      printBodyAnalysis(analysis);
      reports.push(analysis);
    }
    return reports;
  });
}
```

### scripts/replay-glints.ts:226-293 — MODIFY
`runReplay` rides skeleton; session-dir walk and `analyzeRecord` stay local. New file joins lint and format lists.

```ts
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CAPTURE_SCHEMA_VERSION, type GlintsCaptureRecord } from "../src/glints-capture.js";
import { type JobPostingFacts, parseJobPosting, parseSearchJobs } from "../src/glints-parser.js";
import {
  type ReplayNoInput,
  isReplayNoInput,
  makeReplayNoInput,
  runReplaySkeleton,
} from "./replay-skeleton.js";

// --- the tagged zero-argv gate (name constant + factory + guard),
//     shared via scripts/replay-skeleton.ts (F016); local to this file
//     only in its usage line, because the gate message carries the
//     evidence lifecycle of this replay's captures ---

export { REPLAY_NO_INPUT, type ReplayNoInput, isReplayNoInput } from "./replay-skeleton.js";

/** Thrown when runReplay receives no session directory. */
export function replayNoInput(): ReplayNoInput {
  return makeReplayNoInput(USAGE);
}

/**
 * Run the replay over one or more capture session directories: read
 * each session's capture files in filename-lexical order (the sink's
 * padded ordinals make it arrival order), validate each envelope,
 * re-run the parser per the record's kind, print the evidence block,
 * and resolve with the per-body analyses. Gate failures THROW (the
 * replay-linkedin model): the zero-argv gate is tagged, every
 * read/parse/shape failure keeps its own message for the FAILED
 * wrapper. An empty session directory is a reported no-op.
 */
export async function runReplay(deps: ReplayDeps = {}): Promise<ReplayResult> {
  return runReplaySkeleton(USAGE, deps, async (argv, readText) => {
    const listDir = deps.readdir ?? readdir;
    const reports: BodyAnalysis[] = [];
    for (const sessionDir of argv) {
      // The sink names files <padded ordinal>-<slug>.json, so lexical
      // order IS arrival order; anything not .json is operator noise and
      // stays unread.
      const names = (await listDir(sessionDir)).filter((name) => name.endsWith(".json")).sort();
      console.log(`replay: session ${sessionDir} — ${names.length} capture file(s)`);
      if (names.length === 0) continue; // the reported no-op (defb8af)
      const session: BodyAnalysis[] = [];
      for (const name of names) {
        const analysis = analyzeRecord(await readCapture(join(sessionDir, name), readText));
        printBodyAnalysis(analysis);
        session.push(analysis);
      }
      printSessionVerdict(session);
      reports.push(...session);
    }
    return reports;
  });
}
```

### src/watcher-acquisition.ts — NEW
Extracted acquisition span from `runWatcher`: fetch arms only. Partition and `timeStage` stay in `runWatcher` (D10 governs over the former summary line).

```ts
/**
 * The watcher acquisition stage (F003, design D10): the per-platform
 * fetch arms move here verbatim out of runWatcher (src/index.ts) —
 * the Threads session resolve and its finally cleanup, the
 * authenticated and logged-out Threads arms, the LinkedIn payload
 * read with its degrade catch, and the hosted Glints arm with its
 * tagged blocked/faulted catches. The platform partition, the
 * timeStage timing wrapper, dedupe/recency, and every funnel gate
 * stay in runWatcher; this module imports no runtime symbol from
 * src/index.ts, so the edge stays one-way (index -> acquisition).
 * Extractions move code verbatim and change no behavior: log lines,
 * leg lines, and catch vocabulary are byte-identical to the span
 * they replace.
 */
import type { Transporter } from "nodemailer";
import type { GlintsSurface, LinkedinSurface, ResolvedSurface } from "./config-file.js";
import { LINKEDIN_PAYLOAD_PATH } from "./config.js";
import { extractPosts } from "./extract.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  isGlintsAllFaulted,
  isGlintsBlocked,
} from "./fetch-glints.js";
import { type ContextFactory, fetchSurfaces, fetchSurfacesAuthenticated } from "./fetch-threads.js";
import type { GlintsLegLine } from "./glints-leg.js";
import type { LegLine, PayloadRead } from "./linkedin-payload.js";
import { cleanupSessionDir, resolveSession } from "./threads-session.js";
import type { Post } from "./types.js";

/** Dependencies for one acquisition run; defaults already resolved by the caller. */
interface WatcherAcquisitionDeps {
  /** Resolved Threads surfaces (the partition stays in runWatcher, D10). */
  readonly surfaces: readonly ResolvedSurface[];
  /** Raw LinkedIn keyword records, emptied by the caller when the platform is off. */
  readonly linkedinSurfaces: readonly LinkedinSurface[];
  /** Raw Glints keyword records, emptied by the caller when the platform is off. */
  readonly glintsSurfaces: readonly GlintsSurface[];
  /** Threads scroll depth from watcher.config.json. */
  readonly scrollRounds: number;
  /** Environment for the Threads session resolve and the Glints alarm. */
  readonly env: Record<string, string | undefined>;
  /** Clock for the payload staleness read and the Glints walk. */
  readonly now: () => number;
  /** Browser-context factory for the Threads and Glints walks. */
  readonly contextFactory: ContextFactory | undefined;
  /** LinkedIn payload reader (default already applied by the caller). */
  readonly linkedinFetch: (payloadPath: string, now: () => number) => Promise<PayloadRead>;
  /** Hosted Glints walk (default already applied by the caller). */
  readonly glintsFetch: (
    surfaces: readonly GlintsSurface[],
    deps: FetchGlintsDeps,
  ) => Promise<GlintsFetchResult>;
  /** SMTP transport for the Glints blocked alarm. */
  readonly transport: Transporter | undefined;
}

/** One acquisition outcome: the collected posts plus the two leg lines. */
interface WatcherAcquisition {
  /** Threads, LinkedIn, and Glints posts concatenated in arm order, pre-dedupe. */
  readonly collected: Post[];
  /** LinkedIn leg line; undefined when the LinkedIn arm never ran. */
  readonly linkedinLeg: LegLine | undefined;
  /** Glints leg line; undefined when the Glints arm never ran. */
  readonly glintsLeg: GlintsLegLine | undefined;
}

export async function acquireWatcherPosts(
  deps: WatcherAcquisitionDeps,
): Promise<WatcherAcquisition> {
  const {
    surfaces,
    linkedinSurfaces,
    glintsSurfaces,
    scrollRounds,
    env,
    contextFactory,
    linkedinFetch,
    glintsFetch,
    transport,
    now,
  } = deps;
  let linkedinLeg: LegLine | undefined;
  let glintsLeg: GlintsLegLine | undefined;
  const threadsSessionPath = await resolveSession(env);
  try {
    let threadsPosts: Post[] = [];
    // An empty threads partition never reaches the walker: its all-fail
    // gate throws on zero surfaces (fetch-threads.ts:397-409). D13 keeps
    // the LinkedIn arm alive regardless of the Threads partition shape.
    if (threadsSessionPath !== null && surfaces.length > 0) {
      threadsPosts = await fetchSurfacesAuthenticated(
        surfaces,
        threadsSessionPath,
        contextFactory,
        { scrollRounds },
      );
    } else if (threadsSessionPath === null && surfaces.length > 0) {
      threadsPosts = await fetchLoggedOutPosts(surfaces, contextFactory);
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
        console.warn(`fetch: linkedin payload FAILED — ${message}`);
        linkedinLeg = { status: "malformed", detail: message };
      }
    }
    // D13: ONE return. The old early returns (empty-pool guard, logged-out
    // arm) silently dropped LinkedIn posts on a linkedin-only config with
    // a Threads secret.
    let glintsPosts: Post[] = [];
    if (glintsSurfaces.length > 0) {
      // The hosted anonymous walk (design Slice 9): the module owns the
      // episode sequence (D5 — the blocked alarm and the committed bit
      // fire INSIDE fetchGlintsPosts before the tagged error propagates),
      // so this arm only catches the tagged vocabulary into the leg line:
      // FR-8, a dark leg degrades the run, never fails it. Every other
      // fault stays fail-visible (the D12 mirror) — the raw propagate is
      // the hosted arm's belt business, not a silent swallow.
      try {
        const read = await glintsFetch(glintsSurfaces, {
          contextFactory,
          env,
          transport,
          now,
        });
        glintsPosts = read.posts;
        glintsLeg = read.leg;
      } catch (error) {
        if (isGlintsBlocked(error)) {
          glintsLeg = { status: "blocked", detail: error.reason };
        } else if (isGlintsAllFaulted(error)) {
          glintsLeg = { status: "faulted", detail: error.message };
        } else {
          throw error;
        }
      }
    }
    return {
      collected: [...threadsPosts, ...linkedinPosts, ...glintsPosts],
      linkedinLeg,
      glintsLeg,
    };
  } finally {
    // F019 pairing: the Threads session dir dies with the run. The
    // payload reader keeps no session dir (cookies ride the PC leg).
    if (threadsSessionPath !== null) await cleanupSessionDir(threadsSessionPath);
  }
}

/** Logged-out path: blob extraction per surface, in input order. */
async function fetchLoggedOutPosts(
  surfaces: readonly ResolvedSurface[],
  contextFactory?: ContextFactory,
): Promise<Post[]> {
  const fetched = await fetchSurfaces(surfaces, contextFactory);
  const posts: Post[] = [];
  for (const page of fetched) {
    // Stamp from the page own pair (design D2): the successes filter
    // compacted the slot list, so the page carries the only identity left.
    const extracted = extractPosts(page.html).map((post) => ({
      ...post,
      surfaces: [{ type: page.type, value: page.value }],
    }));
    console.log(`extract: ${page.label}: ${extracted.length} post(s)`);
    posts.push(...extracted);
  }
  return posts;
}
```

### src/index.ts:250-613 — MODIFY
`runWatcher` calls the acquisition helper inside the retained `timeStage` wrapper. Import deletions and the `fetchLoggedOutPosts` deletion are named in the fence comments. All gate order stays.

```ts
// Import edits in src/index.ts (prose deletions: LINKEDIN_PAYLOAD_PATH from the ./config.js import; type ResolvedSurface from ./config-file.js; the ./extract.js import line; isGlintsAllFaulted and isGlintsBlocked from ./fetch-glints.js; LegLine from ./linkedin-payload.js; the ./glints-leg.js type import and the ./threads-session.js import whole):
import { STATE_PATH, isHeartbeatEnabled, runUrlFromEnv } from "./config.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  fetchGlintsPosts,
} from "./fetch-glints.js";
import type { ContextFactory } from "./fetch-threads.js";
import { type PayloadRead, readPayloadPosts } from "./linkedin-payload.js";
import type { AccountFailure, Post } from "./types.js";
import { acquireWatcherPosts } from "./watcher-acquisition.js";

// runWatcher acquisition replacement (partition and startup logs above stay unchanged; the timeStage wrapper stays here):
  // Acquisition stage (D4): the per-platform fetches timed as one span.
  // Extraction happens inside the walk; the dedupe count logs right after
  // the duration line. Threads keeps its Playwright walks; LinkedIn reads
  // the PC leg's pushed payload (D6/D13 — the reader is total, absent and
  // stale degrade to a logged threads-only run).
  const { value: acquired, durationMs: fetchMs } = await timeStage(() =>
    acquireWatcherPosts({
      surfaces,
      linkedinSurfaces,
      glintsSurfaces,
      scrollRounds: config.scrollRounds,
      env,
      now,
      contextFactory: deps.contextFactory,
      linkedinFetch,
      glintsFetch,
      transport: deps.transport,
    }),
  );
  const { collected, linkedinLeg, glintsLeg } = acquired;
  console.log(`timing: fetch ${fetchMs}ms`);
  const posts = dedupePosts(collected);

// Deletion: fetchLoggedOutPosts is removed from src/index.ts whole (moved verbatim into src/watcher-acquisition.ts above; its sole caller was the acquisition span).
```

### tests/index.test.ts:378-399,401-2024 — MODIFY
Full final file — Slice 11 writes it whole: preamble pruned to the staying describes' closure, the notify/glints/health describes moved out byte-identical, temp dir stays `"lw-index-"` with one `after()`.

```ts
/**
 * Offline pipeline suite for the Gate 2 unit seam (Slice 6, D7-D9), split
 * in F014: this file keeps the runWatcher describe plus the timeStage and
 * dedupePosts suites; the per-surface notify loop lives in
 * tests/index-notify.test.ts, the glints wiring in
 * tests/index-glints.test.ts, and the provider-health and availability
 * describes in tests/index-health.test.ts. runWatcher takes every I/O
 * boundary as an injection — env literal, context-factory double, fetch
 * double, transport double, temp state file, pinned clock — so a full
 * pipeline run executes with zero network, zero browser, and zero writes
 * inside the repo. Covers: the zero-match run persisting judged ids
 * (Gate 2), the all-seen Gate 1 byte-identity, heartbeat-disabled
 * persistence, judge-skip persistence (D3), the budget-death exhaustion
 * record, the payload-seam mixed run, the absent-payload and belt
 * degrades (D13), the D13/D14 acquisition-shape pins, the parked run,
 * the timeStage duration measurement, and the dedupePosts union merge.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { Surface, WatcherConfig } from "../src/config-file.js";
import { LINKEDIN_PAYLOAD_PATH } from "../src/config.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import { runWatcher, timeStage } from "../src/index.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import { isRotationExhausted } from "../src/judge-rotation.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import { dedupePosts } from "../src/pipeline-helpers.js";
import type { AppState } from "../src/state.js";
import type { JudgeVerdict, Post } from "../src/types.js";

// Pinned clock (UTC): 2026-10-26T09:14:00.000Z — every stage reads it
// through deps.now; the tests never touch the system clock.
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const CONFIG: WatcherConfig = {
  keywords: ["hiring"],
  candidateTerms: ["hiring", "loker"],
  negativeKeywords: [],
  surfaces: [{ type: "tag", value: "hiring" }],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
  reasoningEffort: "medium",
  scrollRounds: 8,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

/** Mixed-platform config: the tag surface plus one linkedin surface. */
const MIXED_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
  ],
};

const BASE_ENV: Record<string, string | undefined> = {
  THREADS_SESSION_STATE: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x" }] }),
  ).toString("base64"),
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
  GMAIL_USER: "alerts@example.com",
  GMAIL_APP_PASSWORD: "app-password",
};

/** 19-digit post id, mirroring the judge tests' helper. */
const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

/** Minimal graphql capture body: one thread_item per post, 1h old. */
const graphqlBody = (entries: ReadonlyArray<{ id: string; text: string }>): string =>
  JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: `author-${entry.id.slice(-2)}` },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  });

/** Response double the walk's graphql filter accepts. */
const graphqlResponse = (body: string): ResponseLike => ({
  url: () => "https://www.threads.com/api/graphql",
  status: () => 200,
  text: async () => body,
});

/** LinkedIn activity id whose embedded epoch ms equals the pinned NOW. */
const linkedinIdNow = (BigInt(NOW) << 22n).toString();

/**
 * One normalized LinkedIn post for the injected payload-reader double. The
 * optional stamps mirror a v2 payload row: the PC leg stamps rows with its
 * configured linkedin surface (Slice 2), so a payload post joins a surface
 * email only when its stamps name a configured surface (D3) — unstamped
 * legacy-shaped rows come back as orphans.
 */
const linkedinPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "linkedin",
  id: `urn:li:activity:${id}`,
  text: `LinkedIn hiring post ${id}`,
  author: "linkedin-member",
  permalink: `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The MIXED_CONFIG linkedin surface, stamped as the PC leg stamps rows. */
const stampedLinkedinPost = (id: string): Post =>
  linkedinPost(id, [{ type: "linkedin", value: "#hiring" }]);

/** Build a PayloadRead for the re-keyed linkedinFetch double (D6). */
const payloadRead = (posts: Post[], leg: PayloadRead["leg"], detail?: string): PayloadRead =>
  detail !== undefined ? { posts, leg, detail } : { posts, leg };

/** Minimal logged-out tag page: one data-sjs blob carrying the thread items. */
const tagPageHtml = (
  entries: ReadonlyArray<{ id: string; text: string; author: string }>,
): string =>
  `<html><head><script type="application/json" data-sjs="">${JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: entry.author },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  })}</script></head><body>hydrated</body></html>`;

/** Recent-tab locator that never becomes visible (both walks tolerate it). */
const missingTab = (): LocatorLike => {
  const tab: LocatorLike = {
    first: () => tab,
    waitFor: async () => {
      throw new Error("locator not found");
    },
    click: async () => undefined,
  };
  return tab;
};

/**
 * Context factory double for the authenticated walk: one page whose goto
 * fires the response listener with the given graphql capture.
 */
function singlePageContextFactory(capture: string): ContextFactory {
  return async () => {
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async () => {
            const response = graphqlResponse(capture);
            for (const listener of listeners) listener(response);
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/**
 * Context-factory double for the platform-split acquisition (Phase 4):
 * each page dispatches on its goto URL — threads URLs fire the graphql
 * capture (authenticated walk) or deliver threadsHtml via content()
 * (logged-out walk). Records every requested URL and every storage-state
 * path so a test can pin which surfaces were walked and that the session
 * temp dir was cleaned. (The LinkedIn leg rides the pushed payload since
 * slice 5 — no linkedin URL is ever walked.)
 */
function dualPlatformContextFactory(options: {
  threadsCapture: string;
  /** Page HTML for the logged-out Threads walk; absent = bare hydrated page. */
  threadsHtml?: string;
  urls?: string[];
  sessionPaths?: string[];
}): ContextFactory {
  return async (storageStatePath?: string) => {
    options.sessionPaths?.push(storageStatePath ?? "");
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async (url: string) => {
            options.urls?.push(url);
            for (const listener of listeners) listener(graphqlResponse(options.threadsCapture));
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => options.threadsHtml ?? "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/** Chat-completions 200 response carrying one message. */
const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

/**
 * Chat-completions double: bulk calls answer every listed id with the given
 * verdict; single-post fallbacks answer the plain verdict object.
 */
function judgeFetch(verdict: JudgeVerdict): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = verdict;
      return ok(JSON.stringify(answer));
    }
    return ok(JSON.stringify(verdict));
  }) as unknown as typeof fetch;
}

/**
 * Bulk answers exactly the ids present in the verdict map (missing ids stay
 * absent — the post falls back); single-post retries fail with a 500 so the
 * fallback exhausts and the post is skipped (D3). The 500 shape and its
 * bounded backoff are the same pin the judge suite already ships.
 */
function partialBulkThenFailFetch(verdicts: Record<string, JudgeVerdict>): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) {
        const verdict = verdicts[id];
        if (verdict !== undefined) answer[id] = verdict;
      }
      return ok(JSON.stringify(answer));
    }
    return new Response("Internal Server Error", { status: 500 });
  }) as unknown as typeof fetch;
}

/** Transport double recording subject lines and plain-text bodies. */
function recordingTransport() {
  const subjects: string[] = [];
  const texts: string[] = [];
  const transport = {
    sendMail: async (options: { subject: string; text: string }) => {
      subjects.push(options.subject);
      texts.push(options.text);
      return { messageId: "msg-1" };
    },
  } as unknown as Transporter;
  return { transport, subjects, texts };
}

/**
 * Pass-all availability double (D10): every judge-stage test injects it.
 * The DEFAULT checker would probe the judge fetch doubles — a 429/500
 * answer would mis-mark accounts unavailable, and the all-down skip
 * branch would flip mid-run exhaustion tests into green skip runs.
 */
const availabilityPassAll = async (): Promise<AvailabilityResult> => ({
  failures: [],
  degraded: false,
});

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

describe("runWatcher", () => {
  it("persists judged ids on a zero-match run and still sends the heartbeat (Gate 2)", async () => {
    const posts = [
      { id: id19(1), text: "Looking for work as a frontend developer" },
      { id: id19(2), text: "Selling an ergonomic chair, barely used" },
    ];
    const statePath = await tempStatePath("gate2-zero-match.json");
    const { transport, subjects } = recordingTransport();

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

    assert.deepEqual(run, { judged: 2, matches: 0, skipped: 0, saved: true });
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.equal(stored.version, 2);
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [id19(1), id19(2)]);
    assert.equal(subjects.length, 1); // Gate 2 skips neither email nor write
    assert.match(subjects[0] ?? "", /0 new matches/);
  });

  it("sends the digest and persists judged ids when posts match", async () => {
    const posts = [
      { id: id19(3), text: "Hiring: senior backend engineer, remote in Indonesia" },
      { id: id19(4), text: "Hiring: frontend developer in Jakarta" },
    ];
    const statePath = await tempStatePath("match-digest.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `2 new job posts — tag: "hiring"`);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [id19(3), id19(4)]);
  });

  it("digest-excludes a vetoed post: config negativeKeywords rides the judge prompt", async () => {
    const posts = [{ id: id19(7), text: "Hiring: frontend developer. Internship track included." }];
    const statePath = await tempStatePath("negative-veto-digest.json");
    const { transport, subjects } = recordingTransport();
    const systems: string[] = [];
    const fetchFn = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      systems.push(body.messages[0]?.content ?? "");
      const content = body.messages[1]?.content ?? "";
      if (content.includes("Judge each post below")) {
        const ids = content.match(/\b\d{16,}\b/g) ?? [];
        const answer: Record<string, JudgeVerdict> = {};
        for (const id of ids) answer[id] = { relevant: false, locationOk: true };
        return ok(JSON.stringify(answer));
      }
      return ok(JSON.stringify({ relevant: false, locationOk: true }));
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: BASE_ENV,
      config: { ...CONFIG, negativeKeywords: ["internship"] },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(systems.length, 1); // the bulk answered every id — no fallback
    assert.match(systems[0] ?? "", /negative keywords: \["internship"\]/);
    assert.equal(subjects.length, 1); // zero matches -> the heartbeat
    assert.match(subjects[0] ?? "", /0 new matches/);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(7)]);
  });

  it("leaves the state file byte-identical when everything is already seen (Gate 1) and still sends the heartbeat", async () => {
    const posts = [
      { id: id19(5), text: "Hiring: react developer, bandung on-site" },
      { id: id19(6), text: "Hiring: data analyst, remote" },
    ];
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(5)]: iso(NOW - HOUR), [id19(6)]: iso(NOW - HOUR) },
    };
    const statePath = await tempStatePath("gate1-all-seen.json", seed);
    const before = await readFile(statePath, "utf8");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(await readFile(statePath, "utf8"), before);
    assert.equal(subjects.length, 1); // Gate 1 still notifies
    assert.match(subjects[0] ?? "", /0 new matches/);
  });

  it("still persists judged ids when the heartbeat is disabled", async () => {
    const posts = [{ id: id19(7), text: "Junior QA engineer opening in Surabaya" }];
    const statePath = await tempStatePath("heartbeat-off.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: { ...BASE_ENV, HEARTBEAT_ENABLED: "false" },
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 0); // disabled — yet the state write still ran
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(7)]);
  });

  it("keeps judge-skipped ids unseen while persisting the judged rest (D3)", async () => {
    const posts = [
      { id: id19(8), text: "Hiring: golang engineer, remote" },
      { id: id19(9), text: "Hiring: vue developer in Bali" },
    ];
    const statePath = await tempStatePath("skip-d3.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: partialBulkThenFailFetch({ [id19(8)]: { relevant: true, locationOk: true } }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 2, matches: 1, skipped: 1, saved: true });
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(8)]); // the skipped id stays unseen
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
  });

  it("rejects with the complete pool-ordered exhaustion record and never touches state at budget death", async () => {
    const posts = [{ id: id19(10), text: "Hiring: rust engineer, remote" }];
    const statePath = await tempStatePath("budget-death.json");
    const { transport, subjects } = recordingTransport();
    // Hand-stepped clock + inert park: three cooldown parks drain the
    // 3-minute budget instantly.
    let tick = 0;
    const now = (): number => tick;
    const sleepFn = (ms: number): Promise<void> => {
      tick += ms;
      return Promise.resolve();
    };
    const all429 = (async (): Promise<Response> =>
      new Response("Too Many Requests", { status: 429 })) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await runWatcher({
        env: BASE_ENV,
        config: CONFIG,
        contextFactory: singlePageContextFactory(graphqlBody(posts)),
        fetchFn: all429,
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now,
        sleepFn,
      });
    } catch (error) {
      caught = error;
    }

    // The entry guard's contract: the tagged error with the complete
    // record — it turns that into exactly one exhaustion email + exit 1.
    assert.ok(isRotationExhausted(caught));
    assert.deepEqual(
      (caught as { failures: Array<{ account: number }> }).failures.map((f) => f.account),
      [1],
    );
    // The judge throw happened before any notification or persistence:
    // no email fired, and the state file was never written.
    assert.deepEqual(subjects, []);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("walks a mixed run: Threads through its session, LinkedIn through the pushed payload, and cleans the session dir", async () => {
    const urls: string[] = [];
    const sessionPaths: string[] = [];
    const linkedinCalls: Array<{ path: string; nowMs: number }> = [];
    const statePath = await tempStatePath("mixed-platform.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([
          { id: id19(11), text: "Hiring: python developer, jakarta remote" },
          { id: id19(12), text: "Hiring: devops engineer, bandung on-site" },
        ]),
        urls,
        sessionPaths,
      }),
      linkedinFetch: async (path, nowFn) => {
        linkedinCalls.push({ path, nowMs: nowFn() });
        return payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok", "payload 0 min old");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    // One email per surface, in config order (D6): the tag email first, the
    // linkedin email second — the combined Threads+LinkedIn subject form
    // is gone.
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `2 new job posts — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    // The reader got the fixed repo payload path and the injected clock.
    assert.deepEqual(linkedinCalls, [{ path: LINKEDIN_PAYLOAD_PATH, nowMs: NOW }]);
    // The Playwright walk never drove a linkedin URL...
    assert.ok(urls.every((url) => !url.includes("linkedin.com")));
    // ...the tag email carries only the threads posts (no [linkedin] token),
    // the linkedin email carries the payload post with its token, and an ok
    // leg renders no rider line on either email (D13)...
    assert.ok(texts[0]?.includes("1. Hiring: python developer, jakarta remote"));
    assert.ok(!texts[0]?.includes("[linkedin]"));
    assert.ok(texts[1]?.includes("1. [linkedin] LinkedIn hiring post"));
    assert.ok(!texts[0]?.includes("LinkedIn leg:"));
    assert.ok(!texts[1]?.includes("LinkedIn leg:"));
    // ...both platform id forms reached the state file...
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [
      id19(11),
      id19(12),
      `urn:li:activity:${linkedinIdNow}`,
    ]);
    // ...and the Threads session temp file died with the run (F019; the
    // payload reader keeps no session dir — cookies ride the PC leg).
    assert.equal(sessionPaths.length, 1);
    for (const path of sessionPaths) {
      await assert.rejects(() => readFile(path, "utf8"), /ENOENT/);
    }
  });

  it("completes threads-only when the payload is absent, rendering the absent leg on the heartbeat", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const urls: string[] = [];
    const statePath = await tempStatePath("linkedin-payload-absent.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([{ id: id19(13), text: "Hiring: react developer, remote" }]),
        urls,
      }),
      linkedinFetch: async () => payloadRead([], "absent"),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The absent payload is the PC-off NORMAL (D13): a green threads-only
    // run, zero linkedin warns (the reader logs one quiet line instead).
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.ok(urls.every((url) => !url.includes("linkedin.com")));
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.every((line) => !/linkedin/.test(line)));
    // The Gate 2 heartbeat renders the absent leg line — a threads-only run
    // is permanently quiet, so the heartbeat is where the dark leg shows.
    assert.equal(subjects.length, 1);
    assert.ok(texts[0]?.includes("LinkedIn leg: absent — no payload file"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(13)]);
  });

  it("degrades a linkedin-only config with an absent payload to a quiet threads-only heartbeat (Gate 1)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("linkedin-only-absent.json");
    const { transport, subjects, texts } = recordingTransport();
    let linkedinCalls = 0;

    const run = await runWatcher({
      env: BASE_ENV,
      config: { ...CONFIG, surfaces: [{ type: "linkedin", value: "#hiring" }] },
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: no threads surfaces
      linkedinFetch: async () => {
        linkedinCalls += 1;
        return payloadRead([], "absent");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(linkedinCalls, 1, "the reader runs whenever linkedin surfaces are configured");
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.every((line) => !/linkedin/.test(line))); // absent is a quiet log, never a warn
    assert.equal(subjects.length, 1); // the Gate 1 heartbeat still fires
    assert.ok(texts[0]?.includes("LinkedIn leg: absent — no payload file"));
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // nothing persisted
  });

  it("keeps Threads results when the payload read faults at run time (acceptance 1, the D12 belt)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("linkedin-payload-throws.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: { ...BASE_ENV, THREADS_SESSION_STATE: undefined }, // logged-out Threads walk
      config: MIXED_CONFIG,
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([]), // unused: the Threads walk is logged-out
        threadsHtml: tagPageHtml([
          { id: id19(14), text: "Hiring: kotlin developer, jakarta", author: "techco" },
        ]),
      }),
      linkedinFetch: async () => {
        throw new Error("payload io exploded");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The belt degrades the fault to a warn + a malformed leg; the
    // logged-out Threads posts survive and the run completes (exit 0 shape).
    // The logged-out walk stamps from the page's own pair (D2), so the
    // match joins the tag surface email.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /linkedin payload FAILED — payload io exploded/.test(line)));
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    // The not-ok leg rides the digest (D13).
    assert.ok(texts[0]?.includes("LinkedIn leg: malformed — payload io exploded"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(14)]);
  });

  it("renders the stale leg line on a match-run digest even when the leg contributed no posts (D13)", async () => {
    const statePath = await tempStatePath("stale-leg-digest.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(16), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "stale", "payload 3h old"),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // One threads match; the stale leg rides the surface email so a dark
    // leg stays visible on a match run too.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.ok(!texts[0]?.includes("[linkedin]")); // the stale leg contributed no posts
    assert.ok(texts[0]?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
  });

  it("keeps LinkedIn posts on a linkedin-only config when a Threads session exists (D13 single return)", async () => {
    const statePath = await tempStatePath("linkedin-only-with-threads-session.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV, // THREADS_SESSION_STATE present
      config: { ...CONFIG, surfaces: [{ type: "linkedin", value: "#hiring" }] },
      contextFactory: singlePageContextFactory(graphqlBody([])), // never driven: zero threads surfaces
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    // The old empty-pool guard returned [] before the LinkedIn arm ran;
    // the single return keeps the LinkedIn posts (D13).
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — linkedin: "#hiring"`);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [`urn:li:activity:${linkedinIdNow}`]);
  });

  it("logs every surface from the raw config partition in the startup line (D14)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const statePath = await tempStatePath("startup-surface-line.json");
    const { transport } = recordingTransport();

    await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: dualPlatformContextFactory({
        // A real post: an EMPTY authenticated capture trips the kept
        // all-fail gate and the run dies before the startup line is logged.
        threadsCapture: graphqlBody([{ id: id19(15), text: "Hiring: golang developer, remote" }]),
      }),
      linkedinFetch: async () => payloadRead([], "absent"),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /watch: surfaces: tag\/hiring, linkedin\/#hiring/.test(line)));
  });

  it("threads off: LinkedIn posts flow through the payload and no Threads walk runs", async () => {
    const statePath = await tempStatePath("threads-off.json");
    const { transport, subjects, texts } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: { ...MIXED_CONFIG, platforms: { linkedin: true, threads: false, glints: false } },
      contextFactory: async () => {
        throw new Error("the Threads walker must not run while platforms.threads is false");
      },
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 1);
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — linkedin: "#hiring"`);
    assert.doesNotMatch(subjects[0] ?? "", /Threads/);
    assert.ok(texts[0]?.includes("LinkedIn hiring post"));
  });

  it("both on: a LinkedIn-only match renders a LinkedIn-only subject", async () => {
    const statePath = await tempStatePath("linkedin-only-subject.json", {
      version: 2,
      seenPostIds: { [id19(41)]: iso(NOW - HOUR) }, // the Threads post is already seen — it never reaches the judge
    });
    const { transport, subjects } = recordingTransport();
    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(41), text: "Hiring: golang developer, remote" }]),
      ), // the Threads walk is healthy; everything it captured is already seen
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — linkedin: "#hiring"`);
    assert.doesNotMatch(subjects[0] ?? "", /Threads/);
  });

  it("linkedin off: the payload reader is never called and the Threads walk still runs", async () => {
    const posts = [{ id: id19(31), text: "Hiring: svelte developer, remote" }];
    const statePath = await tempStatePath("linkedin-off.json");
    const { transport, subjects } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: { ...MIXED_CONFIG, platforms: { linkedin: false, threads: true, glints: false } },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([], "absent");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 0);
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.doesNotMatch(subjects[0] ?? "", /LinkedIn/);
  });

  it("both off: the parked run fetches nothing, emails nothing, and never touches state", async () => {
    const statePath = await tempStatePath("both-off.json");
    const { transport, subjects } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: { ...MIXED_CONFIG, platforms: { linkedin: false, threads: false, glints: false } },
      contextFactory: async () => {
        throw new Error("no fetch stage work may run while both platforms are off");
      },
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([], "absent");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 0);
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(subjects.length, 0); // no heartbeat, no digest
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // never read, never written
  });
});

describe("timeStage", () => {
  it("returns the stage value and its duration under an injected clock", async () => {
    let tick = 100;
    const { value, durationMs } = await timeStage(
      async () => {
        tick += 50;
        return "done";
      },
      () => tick,
    );
    assert.equal(value, "done");
    assert.equal(durationMs, 50);
  });

  it("never reports a negative duration when the clock steps back", async () => {
    let tick = 100;
    const { durationMs } = await timeStage(
      async () => {
        tick -= 5;
        return undefined;
      },
      () => tick,
    );
    assert.equal(durationMs, 0);
  });
});

// --- Plan Review blocker row: the non-aliasing pin (design Verification Notes §3) ---
describe("dedupePosts (email-per-surface union merge)", () => {
  it("merges stamps into a fresh array and never mutates the input posts", () => {
    const stampA: Surface[] = [{ type: "tag", value: "hiring" }];
    const stampB: Surface[] = [{ type: "tag", value: "loker" }];
    const first: Post = {
      platform: "threads",
      id: id19(60),
      text: "Hiring: unity developer, remote",
      author: "author",
      permalink: "https://www.threads.com/@author/post/60",
      timestamp: iso(NOW),
      surfaces: stampA,
    };
    const duplicate: Post = { ...first, surfaces: stampB };

    const merged = dedupePosts([first, duplicate]);

    assert.equal(merged.length, 1);
    // Inputs untouched: kept keeps stampA only; stampB was never appended to it.
    assert.deepEqual(first.surfaces, stampA);
    // Fresh array: the merged stamps are never aliased onto an input's array.
    assert.notEqual(first.surfaces, merged[0]?.surfaces);
    assert.deepEqual(merged[0]?.surfaces, [
      { type: "tag", value: "hiring" },
      { type: "tag", value: "loker" },
    ]);
  });
});
```

### tests/index-notify.test.ts — NEW
Per-surface notify loop describe, moved verbatim in Slice 11.

```ts
/**
 * Per-surface notify loop suite, moved verbatim out of
 * tests/index.test.ts in F014: the describe body is byte-identical; only
 * the header, imports, pruned preamble, and temp-dir prefix differ.
 * Covers email-per-surface: FR2 cross-surface rides, FR5 once per body,
 * FR7 all-or-nothing before persist, FR8 one timing pair, FR9 riders on
 * every surface email, D3 orphan skips, and the D7 duplicate-surface
 * collapse. Every I/O boundary is an injection — env literal,
 * context-factory double, fetch double, transport double, temp state
 * file, pinned clock — so the runs execute with zero network, zero
 * browser, and zero writes inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { Surface, WatcherConfig } from "../src/config-file.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import { runWatcher } from "../src/index.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import type { AppState } from "../src/state.js";
import type { JudgeVerdict, Post } from "../src/types.js";

// Pinned clock (UTC): 2026-10-26T09:14:00.000Z — every stage reads it
// through deps.now; the tests never touch the system clock.
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const CONFIG: WatcherConfig = {
  keywords: ["hiring"],
  candidateTerms: ["hiring", "loker"],
  negativeKeywords: [],
  surfaces: [{ type: "tag", value: "hiring" }],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
  reasoningEffort: "medium",
  scrollRounds: 8,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

/** Mixed-platform config: the tag surface plus one linkedin surface. */
const MIXED_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
  ],
};

const BASE_ENV: Record<string, string | undefined> = {
  THREADS_SESSION_STATE: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x" }] }),
  ).toString("base64"),
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
  GMAIL_USER: "alerts@example.com",
  GMAIL_APP_PASSWORD: "app-password",
};

/** 19-digit post id, mirroring the judge tests' helper. */
const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

/** Minimal graphql capture body: one thread_item per post, 1h old. */
const graphqlBody = (entries: ReadonlyArray<{ id: string; text: string }>): string =>
  JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: `author-${entry.id.slice(-2)}` },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  });

/** Response double the walk's graphql filter accepts. */
const graphqlResponse = (body: string): ResponseLike => ({
  url: () => "https://www.threads.com/api/graphql",
  status: () => 200,
  text: async () => body,
});

/** LinkedIn activity id whose embedded epoch ms equals the pinned NOW. */
const linkedinIdNow = (BigInt(NOW) << 22n).toString();

/**
 * One normalized LinkedIn post for the injected payload-reader double. The
 * optional stamps mirror a v2 payload row: the PC leg stamps rows with its
 * configured linkedin surface (Slice 2), so a payload post joins a surface
 * email only when its stamps name a configured surface (D3) — unstamped
 * legacy-shaped rows come back as orphans.
 */
const linkedinPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "linkedin",
  id: `urn:li:activity:${id}`,
  text: `LinkedIn hiring post ${id}`,
  author: "linkedin-member",
  permalink: `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The MIXED_CONFIG linkedin surface, stamped as the PC leg stamps rows. */
const stampedLinkedinPost = (id: string): Post =>
  linkedinPost(id, [{ type: "linkedin", value: "#hiring" }]);

/** Build a PayloadRead for the re-keyed linkedinFetch double (D6). */
const payloadRead = (posts: Post[], leg: PayloadRead["leg"], detail?: string): PayloadRead =>
  detail !== undefined ? { posts, leg, detail } : { posts, leg };

/** Recent-tab locator that never becomes visible (both walks tolerate it). */
const missingTab = (): LocatorLike => {
  const tab: LocatorLike = {
    first: () => tab,
    waitFor: async () => {
      throw new Error("locator not found");
    },
    click: async () => undefined,
  };
  return tab;
};

/**
 * Context factory double for the authenticated walk: one page whose goto
 * fires the response listener with the given graphql capture.
 */
function singlePageContextFactory(capture: string): ContextFactory {
  return async () => {
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async () => {
            const response = graphqlResponse(capture);
            for (const listener of listeners) listener(response);
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/** Chat-completions 200 response carrying one message. */
const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

/**
 * Chat-completions double: bulk calls answer every listed id with the given
 * verdict; single-post fallbacks answer the plain verdict object.
 */
function judgeFetch(verdict: JudgeVerdict): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = verdict;
      return ok(JSON.stringify(answer));
    }
    return ok(JSON.stringify(verdict));
  }) as unknown as typeof fetch;
}

/** Transport double recording subject lines and plain-text bodies. */
function recordingTransport() {
  const subjects: string[] = [];
  const texts: string[] = [];
  const transport = {
    sendMail: async (options: { subject: string; text: string }) => {
      subjects.push(options.subject);
      texts.push(options.text);
      return { messageId: "msg-1" };
    },
  } as unknown as Transporter;
  return { transport, subjects, texts };
}

/**
 * Pass-all availability double (D10): every judge-stage test injects it.
 * The DEFAULT checker would probe the judge fetch doubles — a 429/500
 * answer would mis-mark accounts unavailable, and the all-down skip
 * branch would flip mid-run exhaustion tests into green skip runs.
 */
const availabilityPassAll = async (): Promise<AvailabilityResult> => ({
  failures: [],
  degraded: false,
});

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-notify-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

describe("per-surface notify loop (email-per-surface)", () => {
  it("a post collected by two surfaces rides both surface emails, once per body (FR2, FR5, FR8)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [
      { id: id19(42), text: "Hiring: senior backend engineer, remote in Indonesia" },
      { id: id19(43), text: "Hiring: frontend developer in Jakarta" },
    ];
    const statePath = await tempStatePath("fr2-ride.json");
    const { transport, subjects, texts } = recordingTransport();

    // Both tag walks capture the same two posts: the dedupe union merge
    // (D5) keeps first-seen order and unions the stamps, so each post
    // carries both surface stamps and joins both groups.
    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [
          { type: "tag", value: "hiring" },
          { type: "tag", value: "loker" },
        ],
      },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    // One email per surface, config order (D6) — two surfaces, two emails.
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `2 new job posts — tag: "hiring"`);
    assert.equal(subjects[1], `2 new job posts — tag: "loker"`);
    // FR2: the shared post rides both bodies...
    for (const text of texts) {
      assert.ok(text?.includes("Hiring: senior backend engineer, remote in Indonesia"));
      assert.ok(text?.includes("Hiring: frontend developer in Jakarta"));
    }
    // ...FR5: exactly once per body — no duplicate render inside one email.
    const shared = texts[0] ?? "";
    assert.equal(
      shared.indexOf("Hiring: senior backend engineer"),
      shared.lastIndexOf("Hiring: senior backend engineer"),
    );
    // FR8: one timing pair for the whole loop, one sent-line per email.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.filter((line) => line.startsWith("timing: notify")).length, 1);
    assert.equal(lines.filter((line) => line.includes("email: sent digest for")).length, 2);
    // The state write still landed (notify-before-persist held for both).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [id19(42), id19(43)]);
  });

  it("collapses duplicate configured surfaces to one email (D7)", async () => {
    const posts = [{ id: id19(44), text: "Hiring: embedded c developer, bandung" }];
    const statePath = await tempStatePath("d7-collapse.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [
          { type: "tag", value: "hiring" },
          { type: "tag", value: "hiring" },
        ],
      },
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The load-time warn lives in readSurfaces (config-file suite); the run
    // itself groups on the type|value key, so the duplicate collapses to
    // one group and one email.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.ok(texts[0]?.includes("Hiring: embedded c developer, bandung"));
  });

  it("skips matches whose stamps name no configured surface, with one loud warn each (D3)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("d3-orphans.json");
    const { transport, subjects } = recordingTransport();
    const retiredId = (BigInt(NOW - HOUR) << 22n).toString();

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(45), text: "Hiring: react developer, remote" }]),
      ),
      linkedinFetch: async () =>
        payloadRead(
          [
            // A row stamped by a surface that left the config...
            linkedinPost(linkedinIdNow, [{ type: "linkedin", value: "retired-query" }]),
            // ...and a legacy-shaped row with no stamps at all.
            linkedinPost(retiredId),
          ],
          "ok",
        ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Three matches judged; only the threads post joins an email.
    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    // One loud warn per orphan, naming id + stamps or no-stamps + its remedy.
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match urn:li:activity:${linkedinIdNow} carries no configured surface (linkedin/retired-query)`,
        ),
      ),
    );
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match urn:li:activity:${retiredId} carries no surface stamp — the payload row predates stamping; update the PC loop's clone of main (git pull) and restart watch-linkedin so rows carry stamps`,
        ),
      ),
    );
    // The orphans were still JUDGED — persistJudged marks every judged id,
    // so the next run never re-judges them (the loss is loud, not silent).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(45), `urn:li:activity:${linkedinIdNow}`, `urn:li:activity:${retiredId}`].sort(),
    );
  });

  it("a failed surface email rejects the run before persist; the earlier email is already out (FR7)", async () => {
    const posts = [
      { id: id19(46), text: "Hiring: rails developer, remote" },
      { id: id19(47), text: "Hiring: django developer, jakarta" },
    ];
    const statePath = await tempStatePath("fr7-mid-loop.json");
    const subjects: string[] = [];
    let sendCount = 0;
    const transport = {
      sendMail: async (options: { subject: string }) => {
        sendCount += 1;
        if (sendCount === 1) {
          subjects.push(options.subject);
          return { messageId: "msg-1" };
        }
        throw new Error("smtp died mid-loop");
      },
    } as unknown as Transporter;

    // Two tag surfaces, same capture: both match, the SECOND surface's
    // email is the one that fails.
    let caught: unknown;
    try {
      await runWatcher({
        env: BASE_ENV,
        config: {
          ...CONFIG,
          surfaces: [
            { type: "tag", value: "hiring" },
            { type: "tag", value: "loker" },
          ],
        },
        contextFactory: singlePageContextFactory(graphqlBody(posts)),
        fetchFn: judgeFetch({ relevant: true, locationOk: true }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
    } catch (error) {
      caught = error;
    }

    // sendText wraps the transport error fail-visibly; the run rejects...
    assert.match((caught as Error).message, /email: failed to send: smtp died mid-loop/);
    // ...the FIRST surface email was already out and the second never
    // rendered...
    assert.deepEqual(subjects, [`2 new job posts — tag: "hiring"`]);
    assert.equal(sendCount, 2);
    // ...and state was never reached: the next run re-judges and re-sends
    // both surfaces whole (F021's accepted duplicate is the failure
    // currency).
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("the leg and degraded riders ride EVERY surface email when present (FR9)", async () => {
    const statePath = await tempStatePath("fr9-riders.json");
    const { transport, subjects, texts } = recordingTransport();
    const DEGRADED = "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick";

    const run = await runWatcher({
      env: BASE_ENV,
      config: MIXED_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(48), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () =>
        payloadRead([stampedLinkedinPost(linkedinIdNow)], "stale", "payload 3h old"),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
    });

    // Two matches, two emails; the not-ok leg AND the degraded line ride
    // both (FR9 — riders are per-email, not per-run).
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    for (const text of texts) {
      assert.ok(text?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
      assert.ok(text?.includes(DEGRADED));
    }
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [id19(48), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
  });
});
```

### tests/index-glints.test.ts — NEW
Glints wiring describe, moved verbatim in Slice 11.

```ts
/**
 * Glints wiring suite, moved verbatim out of tests/index.test.ts in
 * F014: the describe body is byte-identical; only the header, imports,
 * pruned preamble, and temp-dir prefix differ. Covers the third
 * acquisition arm: the partition regression, the three-platform walk
 * with one email per surface, the notify loop three-way filter (FR9),
 * glints off, the all-off parked run, the blocked and all-faulted leg
 * degrades (FR-8), the raw unanticipated-fault propagate (the D12
 * mirror), and the ok leg line on the Gate-2 heartbeat. Every I/O
 * boundary is an injection — env literal, context-factory double,
 * fetch double, transport double, temp state file, pinned clock — so
 * the runs execute with zero network, zero browser, and zero writes
 * inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { GlintsSurface, Surface, WatcherConfig } from "../src/config-file.js";
import { type GlintsFetchResult, glintsAllFaulted, glintsBlocked } from "../src/fetch-glints.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import { runWatcher } from "../src/index.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import type { AppState } from "../src/state.js";
import type { JudgeVerdict, Post } from "../src/types.js";

// Pinned clock (UTC): 2026-10-26T09:14:00.000Z — every stage reads it
// through deps.now; the tests never touch the system clock.
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const CONFIG: WatcherConfig = {
  keywords: ["hiring"],
  candidateTerms: ["hiring", "loker"],
  negativeKeywords: [],
  surfaces: [{ type: "tag", value: "hiring" }],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
  reasoningEffort: "medium",
  scrollRounds: 8,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

/** Mixed-platform config: the tag surface plus one linkedin surface. */
const MIXED_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
  ],
};

/** The three-platform shape: the tag surface, one linkedin surface, one glints surface. */
const GLINTS_CONFIG: WatcherConfig = {
  ...CONFIG,
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "#hiring" },
    { type: "glints", value: "react jakarta" },
  ],
  platforms: { linkedin: true, threads: true, glints: true },
};

const BASE_ENV: Record<string, string | undefined> = {
  THREADS_SESSION_STATE: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x" }] }),
  ).toString("base64"),
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
  GMAIL_USER: "alerts@example.com",
  GMAIL_APP_PASSWORD: "app-password",
};

/** 19-digit post id, mirroring the judge tests' helper. */
const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

/** Minimal graphql capture body: one thread_item per post, 1h old. */
const graphqlBody = (entries: ReadonlyArray<{ id: string; text: string }>): string =>
  JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: `author-${entry.id.slice(-2)}` },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  });

/** Response double the walk's graphql filter accepts. */
const graphqlResponse = (body: string): ResponseLike => ({
  url: () => "https://www.threads.com/api/graphql",
  status: () => 200,
  text: async () => body,
});

/** LinkedIn activity id whose embedded epoch ms equals the pinned NOW. */
const linkedinIdNow = (BigInt(NOW) << 22n).toString();

/**
 * One normalized LinkedIn post for the injected payload-reader double. The
 * optional stamps mirror a v2 payload row: the PC leg stamps rows with its
 * configured linkedin surface (Slice 2), so a payload post joins a surface
 * email only when its stamps name a configured surface (D3) — unstamped
 * legacy-shaped rows come back as orphans.
 */
const linkedinPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "linkedin",
  id: `urn:li:activity:${id}`,
  text: `LinkedIn hiring post ${id}`,
  author: "linkedin-member",
  permalink: `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The MIXED_CONFIG linkedin surface, stamped as the PC leg stamps rows. */
const stampedLinkedinPost = (id: string): Post =>
  linkedinPost(id, [{ type: "linkedin", value: "#hiring" }]);

/** Build a PayloadRead for the re-keyed linkedinFetch double (D6). */
const payloadRead = (posts: Post[], leg: PayloadRead["leg"], detail?: string): PayloadRead =>
  detail !== undefined ? { posts, leg, detail } : { posts, leg };

/** A UUID-shaped glints job id (cross-slice consistent with the glints suites' fixture ids). */
const GLINTS_ID = "cc9fa0b2-3661-4094-bf6c-1a081f2ce124";

/** One glints post (the hosted walk's minted shape): UUID id, company
 *  author, slugless detail permalink. The optional stamps mirror the
 *  walk's stamp-at-slot-write — a glints post joins a surface email only
 *  when its stamp names a configured surface (D3). */
const glintsPost = (id: string, surfaces?: Surface[]): Post => ({
  platform: "glints",
  id,
  text: `Glints hiring post ${id}`,
  author: "PT Example",
  permalink: `https://glints.com/id/opportunities/jobs/${id}`,
  timestamp: iso(NOW),
  ...(surfaces !== undefined ? { surfaces } : {}),
});

/** The glints test surface, stamped as the walk stamps at slot write. */
const stampedGlintsPost = (id: string): Post =>
  glintsPost(id, [{ type: "glints", value: "react jakarta" }]);

/** A glintsFetch double (the linkedinFetch seam shape): records the
 *  surfaces it received so a test can pin the partition. */
function recordingGlintsFetch(
  result: GlintsFetchResult,
  calls: GlintsSurface[] = [],
): (surfaces: readonly GlintsSurface[]) => Promise<GlintsFetchResult> {
  return async (surfaces) => {
    calls.push(...surfaces);
    return result;
  };
}

/** Recent-tab locator that never becomes visible (both walks tolerate it). */
const missingTab = (): LocatorLike => {
  const tab: LocatorLike = {
    first: () => tab,
    waitFor: async () => {
      throw new Error("locator not found");
    },
    click: async () => undefined,
  };
  return tab;
};

/**
 * Context factory double for the authenticated walk: one page whose goto
 * fires the response listener with the given graphql capture.
 */
function singlePageContextFactory(capture: string): ContextFactory {
  return async () => {
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async () => {
            const response = graphqlResponse(capture);
            for (const listener of listeners) listener(response);
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/**
 * Context-factory double for the platform-split acquisition (Phase 4):
 * each page dispatches on its goto URL — threads URLs fire the graphql
 * capture (authenticated walk) or deliver threadsHtml via content()
 * (logged-out walk). Records every requested URL and every storage-state
 * path so a test can pin which surfaces were walked and that the session
 * temp dir was cleaned. (The LinkedIn leg rides the pushed payload since
 * slice 5 — no linkedin URL is ever walked.)
 */
function dualPlatformContextFactory(options: {
  threadsCapture: string;
  /** Page HTML for the logged-out Threads walk; absent = bare hydrated page. */
  threadsHtml?: string;
  urls?: string[];
  sessionPaths?: string[];
}): ContextFactory {
  return async (storageStatePath?: string) => {
    options.sessionPaths?.push(storageStatePath ?? "");
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async (url: string) => {
            options.urls?.push(url);
            for (const listener of listeners) listener(graphqlResponse(options.threadsCapture));
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => options.threadsHtml ?? "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/** Chat-completions 200 response carrying one message. */
const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

/**
 * Chat-completions double: bulk calls answer every listed id with the given
 * verdict; single-post fallbacks answer the plain verdict object.
 */
function judgeFetch(verdict: JudgeVerdict): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = verdict;
      return ok(JSON.stringify(answer));
    }
    return ok(JSON.stringify(verdict));
  }) as unknown as typeof fetch;
}

/** Transport double recording subject lines and plain-text bodies. */
function recordingTransport() {
  const subjects: string[] = [];
  const texts: string[] = [];
  const transport = {
    sendMail: async (options: { subject: string; text: string }) => {
      subjects.push(options.subject);
      texts.push(options.text);
      return { messageId: "msg-1" };
    },
  } as unknown as Transporter;
  return { transport, subjects, texts };
}

/**
 * Pass-all availability double (D10): every judge-stage test injects it.
 * The DEFAULT checker would probe the judge fetch doubles — a 429/500
 * answer would mis-mark accounts unavailable, and the all-down skip
 * branch would flip mid-run exhaustion tests into green skip runs.
 */
const availabilityPassAll = async (): Promise<AvailabilityResult> => ({
  failures: [],
  degraded: false,
});

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-glints-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

describe("glints wiring (the third acquisition arm)", () => {
  it("routes glints surfaces to the hosted walk, never to resolveSurfaces (the partition regression)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const urls: string[] = [];
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-partition.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: dualPlatformContextFactory({
        threadsCapture: graphqlBody([{ id: id19(50), text: "Hiring: react developer, remote" }]),
        urls,
      }),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The glints surface reached the hosted walk (never resolveSurfaces —
    // the negative partition once let it fall into the threads bucket and
    // mis-resolve through the url fall-through; the guard is the backstop,
    // the partition is the fix).
    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.ok(urls.every((url) => !url.includes("glints.com")));
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // The startup lines render the three-way platform state and the raw
    // D14 surface mirror (glints included, flag on).
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /watch: platforms: linkedin=on, threads=on, glints=on/.test(line)),
    );
    assert.ok(
      lines.some((line) => /watch: surfaces: tag\/hiring, glints\/react jakarta/.test(line)),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(50)].sort());
  });

  it("walks all three platforms: threads + the linkedin payload + the hosted glints walk, one email per surface in config order", async () => {
    const glintsCalls: GlintsSurface[] = [];
    const statePath = await tempStatePath("glints-third-arm.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(51), text: "Hiring: python developer, jakarta remote" }]),
      ),
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      glintsFetch: recordingGlintsFetch(
        {
          posts: [stampedGlintsPost(GLINTS_ID)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        },
        glintsCalls,
      ),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(glintsCalls, [{ type: "glints", value: "react jakarta" }]);
    assert.deepEqual(run, { judged: 3, matches: 3, skipped: 0, saved: true });
    // One email per surface, config order (D6): tag, linkedin, glints.
    assert.equal(subjects.length, 3);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — linkedin: "#hiring"`);
    assert.equal(subjects[2], `1 new job post — glints: "react jakarta"`);
    // The glints email carries the [glints] token (D10) and the slugless
    // detail permalink...
    assert.ok(texts[2]?.includes("1. [glints] Glints hiring post"));
    assert.ok(texts[2]?.includes(`https://glints.com/id/opportunities/jobs/${GLINTS_ID}`));
    // ...and an ok linkedin leg renders no rider on any email (D13).
    assert.ok(!texts[2]?.includes("LinkedIn leg:"));
    // All three platform id forms reached the state file (the id-collision
    // contract's three disjoint sets in one commit).
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(
      Object.keys(stored.seenPostIds).sort(),
      [GLINTS_ID, id19(51), `urn:li:activity:${linkedinIdNow}`].sort(),
    );
  });

  it("the notify loop's three-way filter: a glints match joins the glints email, and the not-ok linkedin leg rider rides it (FR9)", async () => {
    const statePath = await tempStatePath("glints-notify-three-way.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(53), text: "Hiring: scala developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "stale", "payload 3h old"),
      glintsFetch: recordingGlintsFetch({
        posts: [stampedGlintsPost(GLINTS_ID)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The stale linkedin leg contributed no posts; the tag and glints
    // matches each join their own surface email...
    assert.deepEqual(run, { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(subjects.length, 2);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    assert.equal(subjects[1], `1 new job post — glints: "react jakarta"`);
    // ...and the not-ok leg rider rides EVERY surface email, the glints
    // one included (FR9 — riders are per-email, not per-run).
    for (const text of texts) {
      assert.ok(text?.includes("\n\nLinkedIn leg: stale — payload 3h old\n"));
    }
    assert.ok(texts[1]?.includes("1. [glints] Glints hiring post"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds).sort(), [GLINTS_ID, id19(53)].sort());
  });

  it("glints off: the hosted walk never runs and the glints surface stays out of the notify loop", async () => {
    const statePath = await tempStatePath("glints-off.json");
    const { transport, subjects } = recordingTransport();
    let glintsCalls = 0;

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: false },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(54), text: "Hiring: vue developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        glintsCalls += 1;
        return { posts: [], leg: undefined };
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The flag emptied the arm (the parked-arm precedent): the walk never
    // ran, no glints email exists, and the threads match flowed through.
    assert.equal(glintsCalls, 0);
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(54)]);
  });

  it("all three platforms off: the parked run fetches nothing, emails nothing, and never touches state", async () => {
    const statePath = await tempStatePath("glints-parked.json");
    const { transport, subjects } = recordingTransport();
    let payloadReads = 0;
    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...MIXED_CONFIG,
        surfaces: [...MIXED_CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: false, threads: false, glints: false },
      },
      contextFactory: async () => {
        throw new Error("no fetch stage work may run while every platform is off");
      },
      linkedinFetch: async () => {
        payloadReads += 1;
        return payloadRead([], "absent");
      },
      glintsFetch: async () => {
        throw new Error("the glints walk must not run while every platform is off");
      },
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
    });

    assert.equal(payloadReads, 0);
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(subjects.length, 0); // no heartbeat, no digest
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // never read, never written
  });

  it("degrades a blocked glints leg: no glints posts, the run stays green, and the leg line rides the heartbeat (FR-8)", async () => {
    const statePath = await tempStatePath("glints-blocked-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(55), text: "Hiring: golang developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsBlocked("HTTP 403 — the firewall page");
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // The tagged error degraded to a leg line (the episode sequence — the
    // alarm and the committed bit — fired inside the walk before the
    // throw): the threads post judged, the run completed green, and the
    // Gate-2 heartbeat carries the blocked glints leg.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(texts[0]?.includes("Glints leg: BLOCKED — HTTP 403 — the firewall page"));
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(55)]);
  });

  it("degrades an all-faulted glints leg the same way — the schema-break signature stays alarm-free", async () => {
    const statePath = await tempStatePath("glints-faulted-degrade.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(56), text: "Hiring: rust developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: async () => {
        throw glintsAllFaulted(1);
      },
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // Faulted is alarm-free (D11): the leg line renders, the run stays
    // green, and no episode bit opens (a different failure is not a
    // recovery — the walk's own sequence owns that distinction).
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes(
        "Glints leg: faulted — glints-walk: all 1 surface(s) faulted — nothing fetched",
      ),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(56)]);
  });

  it("propagates an unanticipated glints fault raw — no silent swallow, no state write (the D12 mirror)", async () => {
    const statePath = await tempStatePath("glints-raw-propagate.json");
    const { transport } = recordingTransport();
    let caught: unknown;

    try {
      await runWatcher({
        env: BASE_ENV,
        config: {
          ...CONFIG,
          surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
          platforms: { linkedin: true, threads: true, glints: true },
        },
        // AMENDMENT (Slice 11's merged-tree verification): a non-empty
        // graphql body — the threads all-fail gate (src/fetch-threads.ts,
        // results.length === 0) throws before the glints arm runs, so the
        // empty body never let the glints fault surface.
        contextFactory: singlePageContextFactory(
          graphqlBody([{ id: id19(58), text: "Hiring: ruby developer, remote" }]),
        ),
        linkedinFetch: async () => payloadRead([], "absent"),
        glintsFetch: async () => {
          throw new Error("browser launch exploded");
        },
        fetchFn: judgeFetch({ relevant: true, locationOk: true }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
    } catch (error) {
      caught = error;
    }

    // Only the tagged vocabulary is the designated cross-module signal:
    // every other fault stays fail-visible (the raw propagate is the
    // hosted arm's belt business).
    assert.match((caught as Error).message, /browser launch exploded/);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("renders the ok glints leg line on the Gate-2 heartbeat (the walk's counts ride the funnel block)", async () => {
    const statePath = await tempStatePath("glints-ok-heartbeat.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [...CONFIG.surfaces, { type: "glints", value: "react jakarta" }],
        platforms: { linkedin: true, threads: true, glints: true },
      },
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(57), text: "Hiring: elm developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [],
        leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 0 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: false, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    // A zero-candidate glints surface is success (defb8af): the leg line
    // renders ok with the walk's counts on the Gate-2 heartbeat.
    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(
      texts[0]?.includes("Glints leg: ok — 1 surface(s) walked, 0 enriched of 0 candidates"),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [id19(57)]);
  });
});
```

### tests/index-health.test.ts — NEW
Provider health and availability describes, moved verbatim in Slice 11.

```ts
/**
 * Provider-health and availability entry-wiring suites, moved verbatim
 * out of tests/index.test.ts in F014: the describe bodies are
 * byte-identical; only the header, imports, pruned preamble, and
 * temp-dir prefix differ. Covers the health flush lifecycle (hard-fail
 * streak, second-tick cap, probe-success clear; the degraded-accounts
 * line on the Gate 1 heartbeat; no flush on Gate 1, FR7) and the
 * availability pre-check (the default checker over deps.fetchFn, FR4;
 * some-pass refusals; the all-down skip alarm; two consecutive skips
 * preserving marks; the degraded-checker pass-through; the alarm
 * helper pool size, D8/D9). Every I/O boundary is an injection — env
 * literal, fetch double, transport double, temp state and health
 * files, pinned clock — so the runs execute with zero network, zero
 * browser, and zero writes inside the repo.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { Transporter } from "nodemailer";
import type { WatcherConfig } from "../src/config-file.js";
import type {
  ContextFactory,
  ContextLike,
  LocatorLike,
  PageLike,
  ResponseLike,
} from "../src/fetch-threads.js";
import { flushAndSendExhaustionAlarm, runWatcher } from "../src/index.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { AvailabilityResult } from "../src/judge-availability.js";
import { type HealthFile, loadAccountHealth } from "../src/judge-health.js";
import type { AppState } from "../src/state.js";
import type { AccountFailure, JudgeVerdict } from "../src/types.js";

// Pinned clock (UTC): 2026-10-26T09:14:00.000Z — every stage reads it
// through deps.now; the tests never touch the system clock.
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const CONFIG: WatcherConfig = {
  keywords: ["hiring"],
  candidateTerms: ["hiring", "loker"],
  negativeKeywords: [],
  surfaces: [{ type: "tag", value: "hiring" }],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
  reasoningEffort: "medium",
  scrollRounds: 8,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

const BASE_ENV: Record<string, string | undefined> = {
  THREADS_SESSION_STATE: Buffer.from(
    JSON.stringify({ cookies: [{ name: "session", value: "x" }] }),
  ).toString("base64"),
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
  GMAIL_USER: "alerts@example.com",
  GMAIL_APP_PASSWORD: "app-password",
};

/** 19-digit post id, mirroring the judge tests' helper. */
const id19 = (n: number): string => `722463891274392${String(n).padStart(4, "0")}`;

/** Minimal graphql capture body: one thread_item per post, 1h old. */
const graphqlBody = (entries: ReadonlyArray<{ id: string; text: string }>): string =>
  JSON.stringify({
    data: {
      thread_items: entries.map((entry) => ({
        post: {
          pk: entry.id,
          caption: { text: entry.text },
          user: { username: `author-${entry.id.slice(-2)}` },
          taken_at: Math.floor((NOW - HOUR) / 1000),
        },
      })),
    },
  });

/** Response double the walk's graphql filter accepts. */
const graphqlResponse = (body: string): ResponseLike => ({
  url: () => "https://www.threads.com/api/graphql",
  status: () => 200,
  text: async () => body,
});

/** Recent-tab locator that never becomes visible (both walks tolerate it). */
const missingTab = (): LocatorLike => {
  const tab: LocatorLike = {
    first: () => tab,
    waitFor: async () => {
      throw new Error("locator not found");
    },
    click: async () => undefined,
  };
  return tab;
};

/**
 * Context factory double for the authenticated walk: one page whose goto
 * fires the response listener with the given graphql capture.
 */
function singlePageContextFactory(capture: string): ContextFactory {
  return async () => {
    const context: ContextLike = {
      newPage: async (): Promise<PageLike> => {
        const listeners: Array<(response: ResponseLike) => void> = [];
        return {
          goto: async () => {
            const response = graphqlResponse(capture);
            for (const listener of listeners) listener(response);
            return undefined;
          },
          waitForFunction: async () => undefined,
          content: async () => "<html><body>hydrated</body></html>",
          on: (_event, listener) => {
            listeners.push(listener);
            return undefined;
          },
          locator: () => missingTab(),
          evaluate: async () => undefined,
          waitForTimeout: async () => undefined,
          close: async () => undefined,
        };
      },
      addInitScript: async () => undefined,
      close: async () => undefined,
    };
    return context;
  };
}

/** Chat-completions 200 response carrying one message. */
const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

/**
 * Chat-completions double: bulk calls answer every listed id with the given
 * verdict; single-post fallbacks answer the plain verdict object.
 */
function judgeFetch(verdict: JudgeVerdict): typeof fetch {
  return (async (_url: unknown, options?: unknown): Promise<Response> => {
    const body = JSON.parse((options as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    const content = body.messages[1]?.content ?? "";
    if (content.includes("Judge each post below")) {
      const ids = content.match(/\b(?:urn:li:activity:)?\d{16,}\b/g) ?? [];
      const answer: Record<string, JudgeVerdict> = {};
      for (const id of ids) answer[id] = verdict;
      return ok(JSON.stringify(answer));
    }
    return ok(JSON.stringify(verdict));
  }) as unknown as typeof fetch;
}

/** Transport double recording subject lines and plain-text bodies. */
function recordingTransport() {
  const subjects: string[] = [];
  const texts: string[] = [];
  const transport = {
    sendMail: async (options: { subject: string; text: string }) => {
      subjects.push(options.subject);
      texts.push(options.text);
      return { messageId: "msg-1" };
    },
  } as unknown as Transporter;
  return { transport, subjects, texts };
}

/**
 * Pass-all availability double (D10): every judge-stage test injects it.
 * The DEFAULT checker would probe the judge fetch doubles — a 429/500
 * answer would mis-mark accounts unavailable, and the all-down skip
 * branch would flip mid-run exhaustion tests into green skip runs.
 */
const availabilityPassAll = async (): Promise<AvailabilityResult> => ({
  failures: [],
  degraded: false,
});

/** Three-account pool for the some-pass, all-down, and degrade scenarios. */
const THREE_ACCOUNT_ENV: Record<string, string | undefined> = {
  ...BASE_ENV,
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
    { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
    { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  ]),
};

const threeAccounts: LlmAccount[] = [
  { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
];

// Temp state files (offline rule: OS temp only, cleaned up once).
let dir: string | undefined;
after(async () => {
  if (dir !== undefined) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Temp state file path; seeds the file with a state document when given. */
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-health-"));
  const path = join(dir, name);
  if (seed !== undefined) {
    await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
  }
  return path;
}

/** Temp health-file path for the flush assertions (same lazy dir). */
async function tempHealthPath(name: string): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-health-"));
  return join(dir, name);
}

// Provider health (the entry wiring): the resolve above Gate 1, the marks
// arg into judgePosts, the success-path flush, and the Gate-1 no-flush pin.
describe("provider health (the entry wiring)", () => {
  it("acceptance: hard-fail builds a streak, the second tick caps, and a probe success clears and rejoins", async () => {
    const posts = [
      { id: id19(20), text: "Hiring: elixir developer, remote" },
      { id: id19(21), text: "Hiring: react native developer, jakarta" },
    ];
    const statePath = await tempStatePath("acceptance-state.json");
    const healthPath = await tempHealthPath("acceptance-health.json");
    const { transport, subjects, texts } = recordingTransport();
    let accountOneOk = false;
    const auths: string[] = [];
    const fetchFn = (async (url: unknown): Promise<Response> => {
      auths.push(new URL(String(url)).host);
      if (!accountOneOk) {
        return new Response("Service Unavailable", { status: 503 });
      }
      // The recovered endpoint answers the whole batch in one call.
      return ok(
        JSON.stringify({
          [id19(20)]: { relevant: true, locationOk: true },
          [id19(21)]: { relevant: true, locationOk: true },
        }),
      );
    }) as unknown as typeof fetch;
    const runOnce = async (): Promise<{
      judged: number;
      matches: number;
      skipped: number;
      saved: boolean;
    }> =>
      runWatcher({
        env: BASE_ENV,
        config: CONFIG,
        contextFactory: singlePageContextFactory(graphqlBody(posts)),
        fetchFn,
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
        sleepFn: () => Promise.resolve(), // inert: the 503 backoffs never wait
        judgeHealth: (accounts) => loadAccountHealth(accounts, healthPath),
        judgeHealthPath: healthPath,
      });

    // Tick 1: the 503 stamps a hard failure — the streak builds to 1 (not yet capped).
    assert.deepEqual(await runOnce(), { judged: 2, matches: 0, skipped: 2, saved: false });
    assert.equal(auths.length, 4); // the terminal attempt + the three same-account backoffs
    let stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.marks["https://mock.api/v1"], 1);

    // Tick 2: the second hard-failed tick — the streak reaches the cap threshold.
    assert.deepEqual(await runOnce(), { judged: 2, matches: 0, skipped: 2, saved: false });
    stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.marks["https://mock.api/v1"], 2);

    // Tick 3: capped at 1 request/tick — the probe. The endpoint recovered:
    // the success clears the mark in-run and the batch answers in that call.
    auths.length = 0;
    accountOneOk = true;
    assert.deepEqual(await runOnce(), { judged: 2, matches: 2, skipped: 0, saved: true });
    assert.equal(auths.length, 1); // exactly the probe dispatch — half-open
    // Three emails: two Gate-2 heartbeats, then the match digest — which
    // still renders the degraded line (the load-time marks were capped).
    assert.equal(subjects.length, 3);
    assert.equal(subjects[2], `2 new job posts — tag: "hiring"`);
    assert.ok(
      texts[2]?.includes(
        "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick",
      ),
    );
    // The flush cleared the mark (the success reset the streak).
    stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.deepEqual(stored.marks, {});
    assert.equal(stored.outageOpen, false);
  });

  it("renders the degraded-accounts line on the Gate 1 heartbeat — marks load above the gate", async () => {
    const posts = [{ id: id19(22), text: "Hiring: pragma developer, remote" }];
    const seed: AppState = {
      version: 2,
      seenPostIds: { [id19(22)]: iso(NOW - HOUR) },
    };
    const statePath = await tempStatePath("gate1-degraded.json", seed);
    const before = await readFile(statePath, "utf8");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
    });

    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 0, saved: false });
    assert.equal(await readFile(statePath, "utf8"), before); // Gate 1: state untouched
    assert.equal(subjects.length, 1); // the Gate 1 heartbeat still fires
    assert.ok(
      texts[0]?.includes(
        "Degraded LLM account(s): #1 https://mock.api/v1 — capped at 1 request/tick",
      ),
    );
  });

  it("never flushes health on Gate 1 — zero dispatches cannot clear marks (FR7)", async () => {
    const posts = [{ id: id19(23), text: "Hiring: elm developer, remote" }];
    const seed: AppState = { version: 2, seenPostIds: { [id19(23)]: iso(NOW - HOUR) } };
    const statePath = await tempStatePath("gate1-no-flush.json", seed);
    const healthPath = await tempHealthPath("gate1-no-flush-health.json");
    const { transport } = recordingTransport();

    await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: judgeFetch({ relevant: true, locationOk: true }),
      transport,
      statePath,
      now: () => NOW,
      judgeHealth: async () => ({
        marks: new Map([[0, 2]]),
        file: { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
      }),
      judgeHealthPath: healthPath,
    });

    await assert.rejects(() => readFile(healthPath, "utf8"), /ENOENT/);
  });
});

describe("availability pre-check (the entry wiring)", () => {
  it("runs the default checker over deps.fetchFn — an all-pass pool behaves exactly as today (FR4)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [{ id: id19(30), text: "Hiring: ruby developer, remote" }];
    const statePath = await tempStatePath("availability-all-pass.json");
    const { transport, subjects } = recordingTransport();
    const bodies: string[] = [];
    const judgeDouble = judgeFetch({ relevant: true, locationOk: true }) as (
      url: unknown,
      options?: unknown,
    ) => Promise<Response>;
    const probingFetch = (async (url: unknown, options?: unknown): Promise<Response> => {
      bodies.push((options as { body: string }).body);
      return judgeDouble(url, options);
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: probingFetch,
      transport,
      statePath,
      now: () => NOW,
    });

    // FR4: same digest, same persistence — the only additions are the
    // availability log lines.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], `1 new job post — tag: "hiring"`);
    // One tiny probe per account rode the same production fetch default,
    // then the judged batch.
    const probeBodies = bodies.filter((body) => body.includes("Reply with the single word"));
    assert.equal(probeBodies.length, 3);
    assert.equal(bodies.length - probeBodies.length, 1);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /availability: 3 of 3 account\(s\) available/.test(line)));
  });

  it("some-pass: refused accounts sit out with their reason and only survivors dispatch", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [{ id: id19(31), text: "Hiring: swift developer, remote" }];
    const statePath = await tempStatePath("availability-some-pass.json");
    const { transport, subjects } = recordingTransport();
    const judgeHosts: string[] = [];
    const fetchFn = (async (url: unknown): Promise<Response> => {
      judgeHosts.push(new URL(String(url)).host);
      return ok(JSON.stringify({ [id19(31)]: { relevant: true, locationOk: true } }));
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [
          { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
          { account: 3, baseUrl: "https://three.api/v1", reason: "HTTP 503" },
        ],
        degraded: false,
      }),
    });

    // The run completed on the survivors and the digest went out.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    // The refused seats never dispatched: only the survivor's host called.
    assert.ok(judgeHosts.length > 0);
    assert.ok(judgeHosts.every((host) => host === "two.api"));
    // The sit-out lines name each refused account with its real reason.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) => /account 1 \(https:\/\/one\.api\/v1\) sits out — HTTP 429/.test(line)),
    );
    assert.ok(
      lines.some((line) => /account 3 \(https:\/\/three\.api\/v1\) sits out — HTTP 503/.test(line)),
    );
    assert.ok(lines.some((line) => /availability: 1 of 3 account\(s\) available/.test(line)));
  });

  it("all-down: no judge call, ids stay unseen, one alarm reads 3 of 3, exit-0 run shape", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const posts = [
      { id: id19(32), text: "Hiring: php developer, remote" },
      { id: id19(33), text: "Hiring: laravel developer, bandung" },
    ];
    const statePath = await tempStatePath("availability-all-down.json");
    const healthPath = await tempHealthPath("availability-all-down-health.json");
    const { transport, subjects, texts } = recordingTransport();
    let judgeCalls = 0;
    const fetchFn = (async (): Promise<Response> => {
      judgeCalls += 1;
      return ok("{}");
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [
          { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
          { account: 2, baseUrl: "https://two.api/v1", reason: "network error: socket hang up" },
          {
            account: 3,
            baseUrl: "https://three.api/v1",
            reason: "unusable answer: missing message content",
          },
        ],
        degraded: false,
      }),
      judgeHealth: (accounts) => loadAccountHealth(accounts, healthPath),
      judgeHealthPath: healthPath,
    });

    // FR5: the honest skip run — exit 0 by resolution, nothing judged,
    // nothing persisted, the alarm the only mail (no heartbeat on skip).
    assert.deepEqual(run, { judged: 0, matches: 0, skipped: 2, saved: false });
    assert.equal(judgeCalls, 0); // no judge call reached the dead pool
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/); // ids stay unseen
    assert.equal(subjects.length, 1); // the alarm, not the heartbeat
    assert.match(subjects[0] ?? "", /LLM judge pool exhausted \(3 of 3 accounts failed\)/);
    assert.ok(texts[0]?.includes("1. account 1 (https://one.api/v1) — HTTP 429"));
    assert.ok(!texts[0]?.includes("Still working")); // no survivors line
    // The run log names 0 of N: the counts line and the skip line.
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /availability: 0 of 3 account\(s\) available/.test(line)));
    assert.ok(lines.some((line) => /skipping the judge stage/.test(line)));
    // The skip flush flipped the episode bit and preserved every mark
    // (empty outcomes — pre-check 429s never reach the marks merge).
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
    assert.deepEqual(stored.marks, {});
  });

  it("two consecutive skips alarm once and preserve marks: the skip flush passes empty outcomes", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const posts = [{ id: id19(34), text: "Hiring: go developer, remote" }];
    const statePath = await tempStatePath("availability-dedup-state.json");
    const healthPath = await tempHealthPath("availability-dedup-health.json");
    // Seed: one account mid-streak, no open episode — the skip flushes
    // must not touch the mark (a pre-check refusal is NOT a provider
    // health failure) and the second tick must not re-alarm.
    await writeFile(
      healthPath,
      `${JSON.stringify(
        { version: 1, marks: { "https://mock.api/v1": 2 }, outageOpen: false },
        null,
        2,
      )}\n`,
      "utf8",
    );
    const { transport, subjects } = recordingTransport();
    const deps = {
      env: BASE_ENV, // the single-account pool
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn: (async (): Promise<Response> => {
        throw new Error("judge must never dispatch on a skip run");
      }) as unknown as typeof fetch,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({
        failures: [{ account: 1, baseUrl: "https://mock.api/v1", reason: "HTTP 429" }],
        degraded: false,
      }),
      judgeHealth: (accounts: readonly LlmAccount[]) => loadAccountHealth(accounts, healthPath),
      judgeHealthPath: healthPath,
    };

    // Tick 1: the episode opens and the alarm fires.
    assert.deepEqual(await runWatcher(deps), { judged: 0, matches: 0, skipped: 1, saved: false });
    assert.equal(subjects.length, 1);
    // Tick 2: same pool, same refusal — the open bit suppresses.
    assert.deepEqual(await runWatcher(deps), { judged: 0, matches: 0, skipped: 1, saved: false });
    assert.equal(subjects.length, 1); // one alarm per episode
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => /outage episode already open/.test(line)));
    // The seeded mark survived both skip flushes verbatim; the bit is open.
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.deepEqual(stored.marks, { "https://mock.api/v1": 2 });
    assert.equal(stored.outageOpen, true);
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });

  it("a degraded checker result runs the stage unfiltered — the tick never crashes on the pre-check", async () => {
    const posts = [{ id: id19(35), text: "Hiring: kotlin developer, remote" }];
    const statePath = await tempStatePath("availability-degraded.json");
    const { transport, subjects } = recordingTransport();
    let judgeCalls = 0;
    const fetchFn = (async (): Promise<Response> => {
      judgeCalls += 1;
      return ok(JSON.stringify({ [id19(35)]: { relevant: true, locationOk: true } }));
    }) as unknown as typeof fetch;

    const run = await runWatcher({
      env: THREE_ACCOUNT_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(graphqlBody(posts)),
      fetchFn,
      transport,
      statePath,
      now: () => NOW,
      judgeAvailability: async () => ({ failures: [], degraded: true }),
    });

    // Degraded = all-available: the judge dispatched, the run completed.
    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(judgeCalls >= 1);
  });

  it("the extracted alarm helper passes the pool size: a mid-run record reads 2 of 3 (D8/D9)", async () => {
    const healthPath = await tempHealthPath("availability-wording-health.json");
    const { transport, subjects, texts } = recordingTransport();
    const alarmDeps = {
      accounts: threeAccounts,
      health: { marks: new Map<number, number>(), file: undefined },
      outcomes: { ok: [] as number[], failed: new Map<number, string>() },
      failures: [
        { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 429" },
        { account: 2, baseUrl: "https://two.api/v1", reason: "network error: socket hang up" },
      ] as AccountFailure[],
      env: BASE_ENV,
      transport,
      judgeHealthPath: healthPath,
    };

    await flushAndSendExhaustionAlarm(alarmDeps);

    assert.equal(subjects.length, 1);
    assert.equal(subjects[0], "LLM judge pool exhausted (2 of 3 accounts failed)");
    assert.ok(
      texts[0]?.includes("The LLM judge pool is exhausted — 2 of 3 LLM_ACCOUNTS accounts failed."),
    );
    assert.ok(texts[0]?.includes("Still working this run: account 3."));
    // The flush ran through the injected path and opened the episode bit.
    const stored = JSON.parse(await readFile(healthPath, "utf8")) as HealthFile;
    assert.equal(stored.outageOpen, true);
    // A second episode call on the same file suppresses (one per episode):
    // the helper reads its PRE-FLUSH snapshot, so the caller re-resolves
    // the read from disk exactly like the entry catch does per invocation.
    const reloaded = await loadAccountHealth(threeAccounts, healthPath);
    await flushAndSendExhaustionAlarm({ ...alarmDeps, health: reloaded });
    assert.equal(subjects.length, 1);
  });
});
```

### README.md:3-16,18-85,138-149,407-411,459-466,469-470 — MODIFY
Replace each labeled span; all other README.md content is unchanged (Requirements, Configure table, Smoke run, External cron, Threads session refresh, LinkedIn leg protocol steps, Glints spike steps, Local run blocks, Maintenance).

**Replace lines 3-16 (intro paragraph) with:**

```md
Threads + LinkedIn + Glints #hiring Indonesia job alerts. A GitHub Actions
workflow runs every 10 minutes, judges posts against `watcher.config.json`,
and emails new matches as a plain-text digest. LinkedIn posts ride an
always-on PC loop; Glints posts ride a hosted anonymous walk in the same run.

Project overview, pipeline stages, state files and writers, and the canonical
command reference live in the architecture guidance — see
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md) (state
files, capture retention, commands) and
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md)
(pipeline stages and module map). This README keeps the operator procedures:
setup, configuration, and the two platform legs.
```

**Replace lines 18-85 (## Pipeline section) with:**

```md
## Pipeline

1. Fetch every configured surface: Threads in the browser, LinkedIn from the
   PC leg payload, and Glints through a hosted anonymous walk. Each leg
   degrades independently (a dark LinkedIn leg or a blocked Glints leg logs
   one line and the run continues without it).
2. Deduplicate posts across surfaces and platforms.
3. Drop posts older than `recencyHours`.
4. Drop posts already in `state/seen-posts.json`.
5. Judge survivors in ~10-post bulk calls against `keywords`; a batch the
   endpoint does not answer is deferred whole and stays unseen for the next
   run. Judge pooling, cooldowns, ceilings, and provider health are
   canonical in [`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md);
   operator-visible effects only: an exhausted pool sends one alarm email
   and fails the run.
6. Email new relevant + located posts as one digest per configured surface.
   Zero-match runs email the heartbeat status digest instead (one email per
   run; `HEARTBEAT_ENABLED=false` turns it off), and the status email
   renders the LinkedIn and Glints leg lines when those legs ran.
7. On match runs, commit the state file back as `github-actions[bot]`.
```

**Replace lines 138-149 (Setup step 2 provider-health and Glints-leg paragraphs; keep lines 150-152, the rollback sentences, unchanged) with:**

```md
   `state/judge-health.json` is absent until the first live run creates it;
   `state/glints-leg.json` is absent until the first blocked tick writes it
   (the flush is change-gated: blocked or recovery only). A missing or
   malformed copy of either file never fails a run. Writers, commit-back, and
   degrade behavior are canonical in the
   [state table](./.rpiv/guidance/architecture.md).
```

**Replace lines 407-411 (LinkedIn capture-retention bullets; keep lines 412-413, the purge-by-hand bullet, unchanged) with:**

```md
- Retention: see Capture retention in
  [`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md).
```

**Replace lines 459-466 (Glints capture-retention paragraph) with:**

```md
Capture writing follows the same retention as the LinkedIn leg — canonical
in [`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md);
`GLINTS_CAPTURE=off` in the environment disables capture writing entirely.
The `captures/` root is shared with the LinkedIn leg's sink; each leg writes
from its own checkout, so the two never share a session directory.
```

**Insert after line 469 (blank line following ## Local run, before the code fence at line 470) with:**

```md
Command meanings and exit contracts are canonical in the Commands table in
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md); the
blocks below are the operator run order.
```
### AGENTS.md:5-29,30-79,80-243,258-262 — MODIFY
Replace each labeled section; Conventions and non-negotiables (lines 244-257) are unchanged.

**Replace lines 5-29 (## What this project is) with:**

```md
## What this project is

loker-watcher watches Indonesian job-hunting surfaces on Threads, LinkedIn,
and Glints. Project overview, pipeline stages, state files and writers, and
the canonical command reference live in
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md); the
module map lives in
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md).
This file keeps only agent conventions that guidance does not carry.
```

**Replace lines 30-79 (## Commands list) with:**

```md
## Commands

Canonical command reference (meaning, env needs, exit contracts):
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md).
Operator run order for the PC and Glints legs: [`README.md`](./README.md)
(Local run). The completion gates below are the commands to run before
calling work done.
```

**Replace lines 80-243 (## Architecture module catalogue) with:**

```md
## Architecture

Pipeline entry point is `src/index.ts`: fetch surfaces, dedupe posts, drop
stale posts, drop seen posts, LLM judge, email digest, commit state. The
canonical module map and funnel-gate ordering live in
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md);
script contracts live in
[`.rpiv/guidance/scripts/architecture.md`](./.rpiv/guidance/scripts/architecture.md),
test layout in
[`.rpiv/guidance/tests/architecture.md`](./.rpiv/guidance/tests/architecture.md),
and workflow wiring in
[`.rpiv/guidance/.github/workflows/architecture.md`](./.rpiv/guidance/.github/workflows/architecture.md).
```

**Replace lines 258-262 (## Before you call it done) with:**

```md
## Before you call it done

1. Run `npm run typecheck`.
2. Run `npm run lint`.
3. Run `npm test`.
4. Run `npm run knip`.
5. Run `npm run check-circular`.
6. Run `npm run check-deps`.
```
### .rpiv/guidance/architecture.md:3-9,41,71 — MODIFY
Plus two insertions labeled below. All other guidance-root content is unchanged.

**In lines 3-9 (## Project Overview paragraph): keep the lead sentences through "...plain-text digest."; replace the committed-state enumeration (from "Committed state is four files" through the `state/linkedin-posts.json` sentence) with:**

```md
Committed state is four files with one hosted writer each, plus a fifth file
written by the PC loop. This table is the canonical state reference; README
and AGENTS link here instead of restating it.

| File | Writer | Committed back by | Absent or malformed |
|---|---|---|---|
| `state/seen-posts.json` | watch run, after match runs | watch job Commit state step | absent starts fresh; a bad schema version fails visibly |
| `state/judge-ceilings.json` | probe job | probe job | degrade: every account floors at ceiling 1 with one warning |
| `state/judge-health.json` | watch run flush (success path; best-effort on exhaustion) | watch job (Commit state step on success, Commit health step on failure) | reads as everything healthy, never fails a run |
| `state/glints-leg.json` | watch run fetch stage, change-gated | watch job Commit state step | reads as no episode open, never fails a run |
| `state/linkedin-posts.json` | always-on PC loop, dedicated clone of main (hosted run only reads it) | PC loop push | absent or stale degrades to a threads-only run with one log line |
```

**Replace line 41 (knip Commands-table row) with, and insert the two gate rows immediately after it:**

```md
| `npm run knip` | unused-export check (CI gate; runs on defaults, no config file; `check-circular` and `check-deps` run after it) |
| `npm run check-circular` | `madge --circular src` (CI step after knip; fails the job on a cycle) |
| `npm run check-deps` | `depcheck` (CI step after knip; fails the job on an unused dependency) |
```

**Replace line 71 (pipeline-stage important-if Gates line) with:**

```md
3. Gates: `npm run typecheck && npm run lint && npm test` locally; CI adds knip, `npm run check-circular`, and `npm run check-deps` after them
```

**Insert after line 57 (end of ## Business Context, before ## State history policy at line 58) with:**

```md
## Capture retention (canonical)

Both capture sinks share one policy: keep the newest 20 session stamps under
`captures/` and prune the rest after every write; a body over 8 MB (measured
in UTF-8 bytes) is skipped whole with one warning, never truncated. At the
measured ~85 MB per LinkedIn walk, 20 sessions is ~1.7 GB steady state on the
PC; the hosted Glints runner is ephemeral (fresh tree every tick), so
retention binds local runs only. README runbooks link here instead of
restating the numbers.
```

**Append after line 66 (last N043 bullet, before the blank line and <important> block at line 68) with:**

```md
F001 gc record: baseline measured 2026-12-09 in the feature worktree —
`git count-objects -v` reported `count: 7103`, `size: 826246` (KiB loose,
greater than the 150 MiB trigger above), `in-pack: 14220`, `packs: 19`. The
operator `git gc --aggressive` from a full clone (never a shallow clone,
never the shared worktree) had not run yet at design time. After it runs,
append the execution date and the post-gc `git count-objects -v` output here.
```

## Slices

### Slice 1: Package gates (F004, F008, F009, F018)

**Files**: `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `tests/package-gates.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Guard test passes: `npx tsx --test tests/package-gates.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Lockfile in sync with package.json: `npm ci`
- [ ] cross-spawn advisory cleared (installed version at or past 7.1.1, inside execa ^7.0.3 range): `npm audit`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`

#### Manual Verification:
- [ ] F008 guard goes red on omission: remove "scripts/hooks" from the format script, run `npx tsx --test tests/package-gates.test.ts`, confirm failure, restore the line.
- [ ] F009 proof: create tests/probe-sub/probe.test.ts with one passing assert, run `npm test`, confirm the probe runs, delete the probe directory.
- [ ] CI steps sit after the knip step and fail the job (no continue-on-error).

### Slice 2: Judge cap leaf (F006)

**Files**: `src/judge-cap.ts`, `src/judge-health.ts`, `src/judge-shared.ts`, `src/judge.ts`, `src/judge-rotation.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Twin deleted in src: `rg -n "HEALTH_CAP_STREAK" src` returns no matches
- [ ] Single cap definition in leaf: `rg -n "export const HARD_FAIL_TICKS_TO_CAP" src` returns exactly one match, in `src/judge-cap.ts`

#### Manual Verification:
- [ ] Open `src/judge-cap.ts` and confirm the file has zero imports (leaf shape of `src/judge-account.ts:1-11`).
- [ ] Confirm `src/judge-rotation.ts` imports `HARD_FAIL_TICKS_TO_CAP` from `./judge-cap.js` and contains no local cap constant.

### Slice 3: Verdict parse guards (F013)

**Files**: `src/judge-parse.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused parser suite passes: `npx tsx --test tests/judge-parse.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] No cast on either JSON.parse result: `rg -n "JSON\.parse.*as (Record|unknown)" src/judge-parse.ts` returns no matches

#### Manual Verification:
- [ ] Open `src/judge-parse.ts` and confirm both parse sites annotate `unknown` and guard non-null/non-array before use (`parseVerdict` at the former :31 cast, `parseBulkVerdicts` at :86), and `readVerdict` excludes arrays before its `Record` cast.
- [ ] Confirm the existing pins still describe the contract: empty Map (not null) for a valid container with no valid items, malformed items dropped without failing the batch, and `__proto__` kept as Map data (`tests/judge-parse.test.ts`).

### Slice 4: Atomic-write helper (F005)

**Files**: `src/state.ts`, `src/judge-ceilings.ts`, `src/judge-health.ts`, `src/glints-leg.ts`, `src/linkedin-payload.ts`, `src/linkedin-capture.ts`, `src/glints-capture.ts`, `scripts/fetch-linkedin.ts`, `scripts/login-linkedin.ts`, `tests/state.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused state suite passes: `npx tsx --test tests/state.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] Nine prefixes verbatim, one per writer: `rg -n "atomic write failed|atomic flag write failed|cookie write failed" src scripts` returns exactly 9 matches
- [ ] Single temp+rename body in the migrated writers: `rg -n "rename\(tempPath" src/state.ts src/judge-ceilings.ts src/judge-health.ts src/glints-leg.ts src/linkedin-payload.ts src/linkedin-capture.ts src/glints-capture.ts scripts/fetch-linkedin.ts scripts/login-linkedin.ts` returns exactly 1 match, in `src/state.ts`
- [ ] No migrated writer mints its own temp: `rg -n "stateTempPath\(" src/judge-ceilings.ts src/judge-health.ts src/glints-leg.ts src/linkedin-payload.ts src/linkedin-capture.ts src/glints-capture.ts scripts/fetch-linkedin.ts scripts/login-linkedin.ts` returns no matches

#### Manual Verification:
- [ ] Open `src/judge-health.ts` and confirm the merged fence holds: `HARD_FAIL_TICKS_TO_CAP` imported from `./judge-cap.js`, no local cap constant, and `writeHealthAtomic` rides `writeTextAtomic` (Slice 2 + Slice 4 merged, no duplicated imports).
- [ ] Open `src/linkedin-payload.ts` and confirm `now()` is still called twice in `writePayloadAtomic` (writtenAt stamp, then the helper temp-path argument).
- [ ] Open `scripts/login-linkedin.ts` and confirm `writeCookieFile` still passes `Date.now()` for the temp path (no injected clock) and records `harvestedAt` verbatim.
- [ ] Confirm the raw-error contract: a direct `writeTextAtomic` failure carries the original OS error with no per-writer prefix (pinned by the new `tests/state.test.ts` rename-failure case); the `state:`/`ceilings:`/`health:`/`glints:` prefixes stay pinned by their existing suites under `npm test`.
- [ ] Confirm capture bytes are unchanged: both capture sinks still write compact `${JSON.stringify(record)}\n` and the retention prune still runs after the write (their suites pass under `npm test`).

### Slice 5: Env writer atomic (F011)

**Files**: `src/env-file.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused env suite passes: `npx tsx --test tests/env-file.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] No direct write left in env writer: `rg -n "writeFile" src/env-file.ts` returns no matches
- [ ] Atomic helper routes the write: `rg -n "writeTextAtomic" src/env-file.ts` returns exactly 2 matches (import + call)

#### Manual Verification:
- [ ] Open `src/env-file.ts` and confirm the unchanged-value early return (`return false`) still sits before the `writeTextAtomic` call, so a no-change upsert performs no write (pinned by `tests/env-file.test.ts`).
- [ ] Confirm missing-parent creation is the accepted new behavior (helper mkdir recursive, D9; helper pinned in Slice 4 `tests/state.test.ts`).
- [ ] Confirm the caller is unchanged: `scripts/login-linkedin.ts` still awaits `upsertDotEnvLine` with no try/catch and no new error prefix — failures propagate raw, as before.

### Slice 6: Capture core (F002)

**Files**: `src/capture-core.ts`, `src/linkedin-capture.ts`, `src/glints-capture.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] Focused LinkedIn capture suite passes: `npx tsx --test tests/linkedin-capture.test.ts`
- [ ] Focused Glints capture suite passes: `npx tsx --test tests/glints-capture.test.ts`
- [ ] Replay byte-compatibility (LinkedIn): `npx tsx --test tests/replay-linkedin.test.ts`
- [ ] Replay byte-compatibility (Glints): `npx tsx --test tests/replay-glints.test.ts`
- [ ] No temp/rename writer remains in the capture modules: `rg -n "stateTempPath|writeFile\(|rename\(" src/capture-core.ts src/linkedin-capture.ts src/glints-capture.ts` returns no matches
- [ ] Single core definitions: `rg -n "export const CAPTURE_(SCHEMA_VERSION|KEEP_SESSIONS|MAX_BODY_BYTES)" src` returns exactly 3 matches, all in `src/capture-core.ts`

#### Manual Verification:
- [ ] Open `src/capture-core.ts` and confirm the byte bound runs before the lazy session stamp, the original record goes to `JSON.stringify(record)` compact with the trailing newline, and retention runs after the successful write with a silently-swallowed prune failure.
- [ ] Confirm the prefixes stay verbatim at the wrapper call sites: LinkedIn passes `logPrefix: "linkedin-capture"` and `errorPrefix: "capture"`; Glints passes both as `"glints-capture"` (the existing suites pin `/^capture: atomic write failed/` and `/^glints-capture: atomic write failed/` under `npm test`).
- [ ] Confirm clock-call order is preserved: the first landed capture calls `now()` for the session stamp and again for the `writeTextAtomic` temp argument; later captures call `now()` once (temp argument only).
- [ ] Confirm the wrapper export surfaces are unchanged (record/sink/warn types, the three CAPTURE_* constants, `sessionStamp`, `surfaceSlug`, the factory, and `captureOnce` per module), so tests and replay scripts need no import edits and no new test file is added — the existing capture and replay suites cover the core through both wrappers.

### Slice 7: Direct tests (F015)

**Files**: `tests/judge-shared.test.ts`, `tests/linkedin-walk.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused judge-shared suite passes: `npx tsx --test tests/judge-shared.test.ts`
- [ ] Focused linkedin-walk suite passes: `npx tsx --test tests/linkedin-walk.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] Direct imports land in the new suites: `rg -n "allAvailabilityBlocked|exhaustionRecord" tests/judge-shared.test.ts` returns matches and `rg -n "walkLinkedInSurface" tests/linkedin-walk.test.ts` returns matches

#### Manual Verification:
- [ ] Open `tests/linkedin-walk.test.ts` and confirm the staging proof: goto fires fresh, seen, seen, seen in that order with parked `text()` promises, the settle wait releases them in reverse (seen-4 first, fresh last), and the assertions hold `clicks` at `[1]` under `scrollRounds: 3` with the seen-stop line naming body 4's urn — that transcript is only possible when the sequence mints synchronously at fire time (`src/linkedin-walk.ts` listener, before the `text()` await; N046), not at completion.
- [ ] Open `tests/judge-shared.test.ts` and confirm the threshold pins derive from the imported `HARD_FAIL_TICKS_TO_CAP` (Slice 2 leaf `src/judge-cap.ts`): the `CAP - 1` case reads uncapped and the `CAP` / `CAP + 2` cases read capped, with no local threshold literal.
- [ ] Confirm Slice 7 changes no `src/` file: only `tests/judge-shared.test.ts` and `tests/linkedin-walk.test.ts` are added, so Slice 8 (listener helpers) lands against this direct pin unchanged.

### Slice 8: Listener helpers (F017)

**Files**: `src/linkedin-walk.ts`, `src/fetch-threads.ts`, `src/glints-walk.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused LinkedIn walk suite passes: `npx tsx --test tests/linkedin-walk.test.ts`
- [ ] Focused Threads suite passes: `npx tsx --test tests/fetch-threads.test.ts`
- [ ] Focused Glints walk suite passes: `npx tsx --test tests/glints-walk.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] One attach helper definition and call per walk file: `rg -n "attachLinkedInResponseListener|attachThreadsResponseListener|attachGlintsFallbackListener" src/linkedin-walk.ts src/fetch-threads.ts src/glints-walk.ts` returns exactly 6 matches
- [ ] No anonymous callback remains at a registration site: `rg -n 'page\.on\("response", \(' src/linkedin-walk.ts src/fetch-threads.ts src/glints-walk.ts` returns exactly 3 matches, each inside its named attach helper

#### Manual Verification:
- [ ] Open `src/linkedin-walk.ts` and confirm the seq mint `const seq = (seenSeq += 1);` stays in the synchronous callback prefix outside the async block, before the try and before `await response.text()` (N046 fire order, pinned by `tests/linkedin-walk.test.ts`), and the `attachLinkedInResponseListener()` call sits at the former attach point before `page.goto`.
- [ ] Open `src/fetch-threads.ts` and confirm the post-cap and graphql/status synchronous prefix stays outside the async block, the `attachThreadsResponseListener()` call sits before `page.goto`, and the forwarder adapter at `src/fetch-threads.ts:169` is unchanged.
- [ ] Open `src/glints-walk.ts` and confirm the first-wins guard (`if (capture !== undefined) return;`) and `isGlintsGraphqlUrl` filter stay in the synchronous callback prefix before both async arms, and the `attachGlintsFallbackListener()` call sits before `deps.gate.wait()` and the fallback `page.goto`.
- [ ] Confirm no state moved: `posts`, `received`, `parsed`, `seenSeq`, `seenStreak`, `lastSeenId`, `seenEntries`, `xhrBodies`, `capture`, both `warnBodyFault` closures, both capture warn states, and every `captureOrdinal` increment stay at their current points inside the verbatim bodies; `src/linkedin-context.ts` is untouched.

### Slice 9: Replay skeleton (F016)

**Files**: `scripts/replay-skeleton.ts`, `scripts/replay-linkedin.ts`, `scripts/replay-glints.ts`, `package.json`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused LinkedIn replay suite passes: `npx tsx --test tests/replay-linkedin.test.ts`
- [ ] Focused Glints replay suite passes: `npx tsx --test tests/replay-glints.test.ts`
- [ ] Package-gates guard passes: `npx tsx --test tests/package-gates.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] One skeleton definition plus one import and call per replay script: `rg -n "runReplaySkeleton" scripts/replay-skeleton.ts scripts/replay-linkedin.ts scripts/replay-glints.ts` returns exactly 5 matches
- [ ] Skeleton listed in both gate operand lists: `rg -n "replay-skeleton" package.json` returns exactly 2 matches

#### Manual Verification:
- [ ] Open both replay scripts and confirm the public surfaces are unchanged (`REPLAY_NO_INPUT`, `ReplayNoInput`, zero-argument `replayNoInput()`, `isReplayNoInput`, `ReplayDeps`, `ReplayResult`, `runReplay`) and the CLI tail blocks are byte-unchanged; the zero-argv gate pins in both replay suites pass under `npm test`.
- [ ] Confirm the script-local evidence paths did not move: envelope guards and `readCapture` error messages, `analyzeBody`/`analyzeRecord`, both `printBodyAnalysis` functions, and Glints `printSessionVerdict` stay in their own modules; only imports, the gate trio, and the `runReplay` bodies change.
- [ ] Confirm walk order and the empty-session no-op in Glints: the session header prints before the `names.length === 0` continue, the verdict prints only for a non-empty session, and reports flatten in argv order — pinned by `tests/replay-glints.test.ts` (empty session, multi-session) and `tests/replay-linkedin.test.ts` (input order) under `npm test`.

### Slice 10: RunWatcher acquisition extraction (F003)

**Files**: `src/watcher-acquisition.ts`, `src/index.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused watcher suite passes: `npx tsx --test tests/index.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] One definition, one import, one call: `rg -n "acquireWatcherPosts" src/watcher-acquisition.ts src/index.ts` returns exactly 3 matches
- [ ] Logged-out helper moved, single definition plus its one call: `rg -n "fetchLoggedOutPosts" src/watcher-acquisition.ts` returns exactly 2 matches and `rg -n "fetchLoggedOutPosts" src/index.ts` returns no matches
- [ ] No back-edge to the entry module: `rg -n 'from "./index.js"' src/watcher-acquisition.ts` returns no matches
- [ ] Moved acquisition symbols gone from the entry: `rg -n "fetchSurfacesAuthenticated|cleanupSessionDir|isGlintsBlocked" src/index.ts` returns no matches

#### Manual Verification:
- [ ] Open `src/index.ts` and confirm the startup logs and the platform partition (`linkedinSurfaces`, `glintsSurfaces`, the `resolveSurfaces` threads partition) still sit in `runWatcher` before the acquisition call, and `timeStage` still wraps the call with the `timing: fetch` line and the extract count line unchanged after it (D10).
- [ ] Open `src/watcher-acquisition.ts` and confirm the moves are verbatim: the `finally` session cleanup, the LinkedIn payload FAILED warn with the malformed leg line, and the Glints blocked/faulted catches with every other fault rethrown.
- [ ] Confirm dedupe/recency, the judge config and health resolve, the parked return, Gate 1/Gate 2, and the notify loop are unchanged in `runWatcher`, and `tests/index.test.ts` is untouched in this slice (its pins cover parked, heartbeat, glints partition, and leg degrade paths).

### Slice 11: Test split (F014)

**Files**: `tests/index.test.ts`, `tests/index-notify.test.ts`, `tests/index-glints.test.ts`, `tests/index-health.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Focused index suites pass: `npx tsx --test tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/index-health.test.ts`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] Test count unchanged (44 `it(` in the original `tests/index.test.ts`; 21 + 5 + 9 + 9 across the four files): `rg -c "^\s+it\(" tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/index-health.test.ts` totals 44
- [ ] One temp-dir owner per file with unique prefixes: `rg -n "lw-index" tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/index-health.test.ts` returns exactly 5 matches (`"lw-index-"` x1 in `tests/index.test.ts`, `"lw-index-notify-"` x1, `"lw-index-glints-"` x1, `"lw-index-health-"` x2 for the state and health paths sharing one dir)
- [ ] One after() cleanup per file: `rg -n "^after\(" tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/index-health.test.ts` returns exactly 4 matches
- [ ] Each moved describe title lives in exactly one file: `rg -n '^describe\("(per-surface notify loop|glints wiring|provider health|availability pre-check)' tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/index-health.test.ts` returns exactly 4 matches, none in `tests/index.test.ts`

#### Manual Verification:
- [ ] Open each new file and confirm it owns exactly one lazy temp dir (one `let dir`, one `after()` cleanup, unique `lw-index-*` prefix) and that no import registers cleanup at import time; `tests/index.test.ts` keeps the `"lw-index-"` prefix for its remaining describes.
- [ ] Confirm the moved describe bodies are byte-identical to the baseline: the `git diff` against the pre-split `tests/index.test.ts` shows only header, import, preamble-prune, and temp-prefix changes outside the moved blocks — no logic edit rides this extraction slice.
- [ ] Confirm the staying suites: the `runWatcher`, `timeStage`, and `dedupePosts` describes remain in `tests/index.test.ts`; the health file keeps both `tempStatePath` and `tempHealthPath` on its one shared dir; the other three files carry no `tempHealthPath`.
- [ ] Confirm the pruned preambles: each file retains only the preamble helpers its describes close over (no retained block is unreferenced, no referenced helper is missing, and no file imports a symbol it never references).

### Slice 12: Docs dedupe (F007) and F001 record

**Files**: `README.md`, `AGENTS.md`, `.rpiv/guidance/architecture.md`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Full test suite passes: `npm test`
- [ ] Unused exports clean: `npm run knip`
- [ ] Circular check clean: `npm run check-circular`
- [ ] Dependency check clean: `npm run check-deps`
- [ ] Canonical guidance linked from both entry docs: `rg -n "guidance/architecture.md" README.md AGENTS.md` returns matches in both files
- [ ] Restated state enumeration deleted: `rg -n "four committed state files|Committed state is four files, one writer each" README.md AGENTS.md` returns no matches
- [ ] AGENTS catalogues deleted: `rg -n "headed LinkedIn login helper: the operator logs in by hand|detail-page enrichment walk: the cross-surface dedupe" AGENTS.md` returns no matches
- [ ] README retention restatement deleted: `rg -n "keeps the newest 20 session stamps and prunes the rest" README.md` returns no matches
- [ ] Canonical retention and F001 baseline present: `rg -n "Capture retention (canonical)|826246" .rpiv/guidance/architecture.md` returns matches
- [ ] New gate rows canonical in both homes: `rg -n "check-circular|check-deps" .rpiv/guidance/architecture.md AGENTS.md` returns matches in both files
- [ ] Stale final-gate wording deleted: `rg -n "final gate" .rpiv/guidance/architecture.md` returns no matches
- [ ] Operator procedures retained: `rg -n "cron-job.org|THREADS_SESSION_STATE|probe-glints|linkedin-chain" README.md` returns matches
- [ ] Agent conventions retained: `rg -n "Fail visible|State writes stay atomic" AGENTS.md` returns matches

#### Manual Verification:
- [ ] Open `README.md` and confirm every operator procedure survives: secrets table, probe dispatch, watcher.config.json table, smoke run, external cron token steps, Threads session refresh, LinkedIn chain steps, Glints spike steps, Local run blocks, and Maintenance. Only restated overview/pipeline/state/retention prose became links.
- [ ] Open `AGENTS.md` and confirm it keeps the heading orientation, Conventions and non-negotiables unchanged, and the six completion gates; the Commands list and module catalogue are gone, replaced by guidance links.
- [ ] Open `.rpiv/guidance/architecture.md` and confirm the state table (5 rows), the two gate rows, Capture retention (canonical), and the F001 record are present; the F001 text records the 826246 KiB baseline and pending operator gc, with no invented completion date or post-gc size.
- [ ] F001 operator step (manual, full clone only): from a full clone — never a shallow clone, never the shared worktree — run `git gc --aggressive`, then `git count-objects -v`; append the execution date and post-gc loose size to the F001 record in the N043 section.
- [ ] Confirm every relative link added in Slice 12 resolves to a file that exists (`.rpiv/guidance/architecture.md`, `.rpiv/guidance/src/architecture.md`, `.rpiv/guidance/scripts/architecture.md`, `.rpiv/guidance/tests/architecture.md`, `.rpiv/guidance/.github/workflows/architecture.md`, `README.md`).

## Desired End State

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run knip
npx madge --circular src   # zero cycles
npx depcheck               # clean
```

```ts
import { HARD_FAIL_TICKS_TO_CAP } from "./judge-cap.js";
import { writeTextAtomic } from "./state.js";
await writeTextAtomic(path, text, now());
```

## File Map

```text
tests/package-gates.test.ts  # NEW — F008/F009 guard test
package.json  # MODIFY — gate strings, devDependencies
package-lock.json  # MODIFY — regenerated by npm
.github/workflows/ci.yml  # MODIFY — madge and depcheck steps
src/judge-cap.ts  # NEW — cap leaf (F006)
src/judge-health.ts  # MODIFY — leaf import; writer migration
src/judge-shared.ts  # MODIFY — leaf import
src/judge.ts  # MODIFY — leaf import
src/judge-rotation.ts  # MODIFY — twin deleted
src/judge-parse.ts  # MODIFY — unknown guards (F013)
src/state.ts  # MODIFY — writeTextAtomic home (F005)
src/judge-ceilings.ts  # MODIFY — writer migration
src/glints-leg.ts  # MODIFY — writer migration
src/linkedin-payload.ts  # MODIFY — writer migration
src/linkedin-capture.ts  # MODIFY — writer migration; core wrapper
src/glints-capture.ts  # MODIFY — writer migration; core wrapper
scripts/fetch-linkedin.ts  # MODIFY — flag writer migration
scripts/login-linkedin.ts  # MODIFY — cookie writer migration
tests/state.test.ts  # MODIFY — writeTextAtomic direct tests (F005)
src/env-file.ts  # MODIFY — atomic swap (F011)
src/capture-core.ts  # NEW — shared capture core (F002)
tests/judge-shared.test.ts  # NEW — direct pick tests (F015)
tests/linkedin-walk.test.ts  # NEW — staged-page walk test (F015)
src/linkedin-walk.ts  # MODIFY — listener helper (F017)
src/fetch-threads.ts  # MODIFY — listener helper (F017)
src/glints-walk.ts  # MODIFY — listener helper (F017)
scripts/replay-skeleton.ts  # NEW — shared replay mechanics (F016)
scripts/replay-linkedin.ts  # MODIFY — skeleton callbacks
scripts/replay-glints.ts  # MODIFY — skeleton callbacks
src/watcher-acquisition.ts  # NEW — acquisition span (F003)
src/index.ts  # MODIFY — runWatcher calls helper
tests/index.test.ts  # MODIFY — shrinks (F014)
tests/index-notify.test.ts  # NEW — moved describe
tests/index-glints.test.ts  # NEW — moved describe
tests/index-health.test.ts  # NEW — moved describes
README.md  # MODIFY — dedupe links (F007)
AGENTS.md  # MODIFY — dedupe links (F007)
.rpiv/guidance/architecture.md  # MODIFY — single source; F001 record
```

## Ordering Constraints

- Slices run sequentially 1 to 12. No parallel slices.
- Slice 4 before Slices 5 and 6. Slice 6 before Slice 9. Slice 7 before Slice 8.
- Slice 1 before Slice 2: the madge gate proves the leaf acyclic in its own slice.
- Slice 10 before Slice 11: the test split pins the extracted surface.
- F001 manual step runs in parallel at any time. It needs a full clone. Record lands in Slice 12.
- Files touched by two slices merge in Architecture: `src/judge-health.ts` (2, 4), `src/linkedin-capture.ts` (4, 6), `src/glints-capture.ts` (4, 6), `package.json` (1, 9). The later slice rewrites the whole fence.

## Verification Notes

- Per slice: `npm run typecheck`, `npm run lint`, `npm test`, `npm run knip` all pass before the next slice starts. CI adds `npm ci` (`.github/workflows/ci.yml:28-40`).
- F005 pins that must not move: `tests/judge-ceilings.test.ts:219` (`ceilings:`), `tests/judge-health.test.ts:316` (`health:`), `tests/glints-leg.test.ts:116` (`glints:`), `tests/state.test.ts:291,311` (`state:`). Verify with grep on each prefix after Slice 4.
- F002 byte check: `tests/replay-linkedin.test.ts` and `tests/replay-glints.test.ts` pass against captures from the new core before Slice 9 starts.
- F008 guard must fail on omission: remove `scripts/hooks` from the format list in a scratch copy and confirm `tests/package-gates.test.ts` goes red.
- F013 pins: `tests/judge-parse.test.ts` (empty Map not null, hostile keys, malformed container).
- F015: staged-page-double test fires responses out of order and pins fire-time minting.
- F003: unchanged `tests/index.test.ts` pins pass (parked, heartbeat, glints partition, leg degrade).
- F001 manual: `git count-objects -v` after gc; record date and loose size in `.rpiv/guidance/architecture.md:58-66`.
- Precedent lesson (run-1 split `f14d9f9`, live fix `2338274` ten days later): no logic edit rides an extraction slice.
- Precedent lesson (`60271da`): docs lag code. Slice 12 is last, not optional.

## Performance Considerations

No runtime path changes speed. The helper adds no I/O. Capture core keeps the 8 MiB byte-length bound before any write. Listener helpers keep the synchronous filter prefix outside the async block, so fire order and mint order stay identical.

## Migration Notes

No persisted schema changes. `state/judge-ceilings.json`, `state/judge-health.json`, `state/glints-leg.json`, and capture records keep their bytes. Rollback is per-slice revert: each slice lands green alone, so reverting one slice restores the prior green state. `package-lock.json` rollback rides the Slice 1 revert plus `npm ci`.

## Pattern References

- `src/judge-account.ts:1-11` — zero-import leaf shape for Slice 2.
- `src/judge-shared.ts:4-5` — verbatim-move header convention for extraction slices.
- `src/judge-parse.ts:51-61` — `unknown` validator shape for Slice 3.
- `src/state.ts:237-272` — temp-path seam and canonical writer for Slice 4.
- `tests/format-on-edit.test.ts:16-17` — URL-relative path idiom for the Slice 1 guard test.
- `tests/judge-helpers.ts:1-10` — pure helper module precedent for Slice 11.
- `scripts/replay-glints.ts:26-30` — declared template relationship for Slice 9.
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118` — gated slice delivery precedent.

## Developer Context

Step 4 questions, exactly as asked, with answers:

- Directional batch (4 questions, gated slices / cap leaf / verbatim moves / shared cores, each Follow vs Moving off): answer on all four: "ask advisor".
- Advisor call 1 with fabricated `context` argument: advisor corrected the call shape, named the skipped Step 2 agents, and barred decomposition until directions resolve.
- Advisor call 2 with `{}`: text returned was "No result provided". No verdict invented.
- Step 2 agents then ran: pattern-finder `2c0515ad-4805-449`, analyzer `0eee17b5-d98f-49c`, integration-scanner `f0d829a0-ec78-4c8`, precedent-locator `655c8cb2-3203-410`. All completed. Analyzer found the 9th writer and prefix-pin corrections recorded under Key Discoveries.
- Proceed question: "Proceed with the 4 evidence-backed directions (gated slices, one cap leaf file, verbatim extraction moves, shared cores with thin wrappers), or pause the design here?" — Answer: "Proceed (Recommended)".
- ❓ Question: "Found 9 atomic writers, not 8. The artifacts list 8 (src/state.ts:250 canonical, six src copies, scripts/fetch-linkedin.ts:173-189). The 9th is writeCookieFile at scripts/login-linkedin.ts:92-118, prefix at :116, no test pin on that prefix. Include it in F005, or leave it as a copy?" — Answer: "Include cookie writer (Recommended)".
- ❓ Question: "16 findings land in how many slices? Per-finding gives 16 slices (run-6 grouped 3 findings in phase 1: cd2297f). File-shared grouping avoids editing package.json and package-lock.json 4 times for F004/F008/F009/F018 (package.json:11-15). Which granularity?" — Answer: "Hybrid, 12 slices (Recommended)".
- ❓ Question: "F018 pins madge and depcheck as devDependencies (package.json:36-44) with CI steps after knip (.github/workflows/ci.yml:40). src/judge-account.ts:1-11 already claims madge --circular reads zero cycles over src. Which scope and failure behavior should the steps use?" — Answer: "Src only, fail job (Recommended)".
- Design summary confirm: "Design summary above: 12 gated slices for 16 findings, F001 manual, decisions as listed. Ready to proceed to decomposition?" — Answer: "Proceed (Recommended)".
- Decomposition confirm: "12 slices for tech-debt remediation. Slice 1: package gates (foundation). Slices 2-12: cap leaf, parse guards, atomic helper, env writer, capture core, direct tests, listener helpers, replay skeleton, runWatcher extraction, test split, docs dedupe. Approve decomposition?" — Answer: "Approve (Recommended)".
- Slice 1 micro-checkpoint: slice-verifier dispatch 1 returned Decisions VIOLATION (criteria omitted `npm test` and `npm run knip` against artifact `:509`); criteria fixed in place; re-dispatch returned OK / OK / OK. Developer answer: "Approve (Recommended)".
- Slice 2 micro-checkpoint (resume session): slice-verifier returned OK / OK / OK on first dispatch (Decisions/Cross-slice/Research). Developer answer: "Approve (Recommended)".
- Slice 3 micro-checkpoint (resume session): advisor returned the minimal-guard plan (unknown + non-null/non-array guard at both sites, readVerdict reused, no behavior/Map/export change); slice-verifier returned OK / OK / OK on first dispatch (Decisions/Cross-slice/Research). Developer answer: "Approve (Recommended)".
- Slice 4 micro-checkpoint (resume session): advisor returned the raw-error helper plan (helper rethrows the original error, wrappers own prefixes; `tests/state.test.ts` added as MODIFY; Slice 2 merged into the `src/judge-health.ts` fence); slice-verifier dispatch 1 returned Decisions OK / Cross-slice VIOLATION (new rename-failure case reused `target-is-a-directory` in the shared mkdtemp dir — second `mkdir` throws EEXIST) / Research OK; test names made slice-unique and `stat` added to the top import; re-dispatch returned OK / OK / OK. Developer answer: "Approve (Recommended)".
- Slice 5 micro-checkpoint (resume session): advisor returned the minimal swap plan (2-arg `writeTextAtomic` call, helper default clock, no wrapper, prefix, export, or test-file change); slice-verifier returned OK / OK / OK on first dispatch (Decisions/Cross-slice/Research). Developer answer: "Approve (Recommended)".
- Slice 6 micro-checkpoint (resume session): advisor returned the shared-core plan (generic `makeCaptureSink` with root/kill-switch/prefix options, wrappers keep exports, Slice 4 `writeTextAtomic` contract, no new test file); graph check confirmed project `C-Users-utama-orca-workspaces-loker-watcher-feature-add-support-for-glints`, both factories and inbound callers, coverage clean (5 paths, best-effort); slice-verifier dispatch 1 returned VIOLATION x2 + WARNING (GlintsCaptureRecord dropped `ordinal`); ordinal and kind doc restored, constants switched to direct re-export, re-dispatch returned OK / OK / OK. Developer answer: "Approve (Recommended)".
- Slice 7 micro-checkpoint (resume session): advisor returned the direct-test plan (`freshState` + Slice 2 cap leaf; deferred `text()` staged double fired in one order and released in reverse); slice-verifier dispatch 1 returned Decisions VIOLATION (walk test imports `linkedin-walk.js` before `linkedin-walk-static.js`) / Cross-slice OK / Research OK; import order fixed to biome byte order and re-dispatch returned OK/OK/OK. Developer answer: "Approve (Recommended)".
- Slice 8 micro-checkpoint (resume session): advisor returned the walk-local closure plan (no state-object refactor, sync prefixes intact); slice-verifier returned OK / OK / OK on first dispatch (Decisions/Cross-slice/Research). Developer answer: "Approve (Recommended)".
- Slice 9 micro-checkpoint (resume session): advisor returned the minimal-skeleton plan (gate + default readFile + `{reports}` assembly only; walks/envelope/verdicts script-local; package.json merged from the Slice 1 fence, not disk); slice-verifier dispatch 1 returned VIOLATION x2 (mangled Glints session-log template line in generated text; `runReplaySkeleton` grep count 3 vs actual 5), both fixed in place and re-dispatched OK/OK/OK. Developer answer: "Approve (Recommended)".
- Slice 10 micro-checkpoint (resume session): advisor plan text returned the D10-boundary shape (partition and `timeStage` stay in `runWatcher`; only the acquisition body plus `fetchLoggedOutPosts` move; required-with-undefined deps fields; footer noted no result provided, so the boundary rests on locked D10 itself); slice-verifier returned OK/OK/OK on first dispatch (Decisions/Cross-slice/Research). Developer answer: "Approve (Recommended)".
- Slice 11 micro-checkpoint (resume session): advisor returned the 4-file no-helper plan (pruned preamble per file, byte-identical describe moves, unique temp prefix + one after() each; 44 its unchanged); coverage clean (3 paths, best-effort); slice-verifier dispatch 1 returned Decisions/Cross-slice VIOLATION (tempHealthPath closing line sliced off; provider-health section comment stranded at glints EOF), generator fixed (closing-line search + preceding-comment blocks) and re-dispatch returned OK/OK/OK. Developer answer: "Approve (Recommended)".
- Slice 12 micro-checkpoint (resume session): advisor returned the minimal single-source plan (root guidance canonical for state/commands/capture/F001; README operator procedures only; AGENTS conventions+gates only); slice-verifier dispatch 1 returned Decisions OK / Cross-slice OK / Research WARNING (knip final-gate wording at guidance:41,71; README Glints-leg absence sentence vs change-gated flush at src/fetch-glints.ts:411-416), both fixed and re-dispatched OK/OK/OK. Developer answer: "Approve (Recommended)".
- Slice 12 post-lock correction (resume session): a pre-done advisor check directed the MODIFY entries to carry file:line-range headings and labeled anchored blocks (status flipped back to in-progress); slice-verifier dispatch 3 returned OK/OK/OK with every anchor disk-verified (README spans incl. kept rollback lines 150-152 and purge bullet 412-413, AGENTS Conventions kept 244-257, guidance insertions after lines 57 and 66). Developer re-answer: "Approve (Recommended)".
- Inherited research decisions (never re-asked): F006 leaf supersedes FRD placement; F005 includes script writers; madge and depcheck pinned, knip kept; order quick wins first, F003/F014/F007 last; F001 date unknown, measured 826246 KiB loose.
- Kernel diagnosis (developer-flagged loop, tested directly): `echo: 2`, `piRead: function`, `globalNative: undefined`. Failures sat in advisor/Agent argument shapes, not in `fabric_exec`. `Agent` needs `run_in_background: false` for synchronous runs.

## Design History

- Slice 1: Package gates (F004, F008, F009, F018) — approved as generated (verifier violation on missing `npm test`/`npm run knip` criteria fixed and re-verified OK; developer micro-checkpoint: Approve)
- Slice 2: Judge cap leaf (F006) — approved as generated (slice-verifier OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 3: Verdict parse guards (F013) — approved as generated (slice-verifier OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 4: Atomic-write helper (F005) — approved as generated (slice-verifier violation on shared-dir test name collision fixed and re-verified OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 5: Env writer atomic (F011) — approved as generated (slice-verifier OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 6: Capture core (F002) — approved as generated (slice-verifier dispatch 1 flagged the dropped Glints `ordinal` field; fixed and re-verified OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 7: Direct tests (F015) — approved as generated (slice-verifier dispatch 1 flagged import order in the walk test; fixed to biome byte order and re-verified OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 8: Listener helpers (F017) — approved as generated (slice-verifier OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 9: Replay skeleton (F016) — approved as generated (slice-verifier dispatch 1 flagged mangled Glints session-log line and grep count 3 vs 5; fixed and re-verified OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 10: RunWatcher acquisition extraction (F003) — approved as generated (slice-verifier OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 11: Test split (F014) — approved as generated (slice-verifier dispatch 1 flagged dropped tempHealthPath close + stranded provider-health comment; generator fixed and re-verified OK/OK/OK; developer micro-checkpoint: Approve)
- Slice 12: Docs dedupe (F007) and F001 record — approved as generated (slice-verifier dispatch 1 flagged stale knip final-gate wording and the Glints-leg absence sentence; fixed and re-verified OK/OK/OK; post-lock advisor correction rewrote the entries into anchored labeled blocks with line-range headings, slice-verifier dispatch 3 OK/OK/OK, developer re-approved the rewrite)

## References

- `.rpiv/artifacts/solutions/2026-12-09_10-52-12_tech-debt-remediation-sequencing.md` — parent solutions artifact, Option 1 selected.
- `.rpiv/artifacts/research/2026-12-09_10-42-56_validate-fix-tech-debt.md` — source research, all 16 findings with file:line evidence.
- `.rpiv/artifacts/discover/2026-12-09_10-40-12_validate-fix-tech-debt.md` — source FRD.
- `.rpiv/artifacts/plans/2026-11-13_20-40-20_tech-debt-run6-remediation.md:29,118-126` — run-6 gated-slice precedent.
- Commit `60271da` — 45-file mega-refactor precedent; three follow-up commits.
- `.rpiv/guidance/architecture.md:58-66` — N043 gc policy.
- Graph evidence (Tier Verify, generation `2026-12-09T03:26:59Z`): `writeStateAtomic` `src/state.ts:250-272`, `makeFsCaptureSink` `src/linkedin-capture.ts:159-228`, `makeGlintsCaptureSink` `src/glints-capture.ts:183-254`, `runWatcher` `src/index.ts:250-613`, `walkLinkedInSurface` `src/linkedin-walk.ts:118-449`. Coverage: 6 paths checked, no recorded issue, best-effort signal.
