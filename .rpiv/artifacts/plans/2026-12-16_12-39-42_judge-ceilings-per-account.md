---
date: 2026-12-16T12:39:42+0700
author: Yogiswara Utama
commit: 022a96fe
branch: ukind/feature/fix-LLM-ceiiling
repository: feature-fix-LLM-ceiiling
topic: judge-ceilings-per-account
tags: [plan, judge-ceilings, probe-judge, llm-account, id-rekey]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-16_12-20-39_judge-ceilings-per-account.md
phase_count: 5
phases:
  - { n: 1, title: Type and parser, files: [src/judge-account.ts, src/judge.ts, tests/judge.test.ts], depends_on: [] }
  - { n: 2, title: Reader rekey, files: [src/judge-ceilings.ts, tests/judge-ceilings.test.ts], depends_on: [1] }
  - { n: 3, title: Writer rekey, files: [scripts/probe-judge.ts, tests/probe-judge.test.ts], depends_on: [1] }
  - { n: 4, title: Fixture sweep, files: [tests/judge-helpers.ts, tests/judge.test.ts, tests/judge-rotation.test.ts, tests/judge-health.test.ts, tests/judge-shared.test.ts, tests/index-health.test.ts, tests/index.test.ts, tests/judge-availability.test.ts, tests/judge-exhaustion.test.ts, tests/judge-ramp.test.ts, tests/index-glints.test.ts, tests/index-notify.test.ts], depends_on: [1, 2, 3] }
  - { n: 5, title: Docs and gates, files: [src/config.ts, README.md, .rpiv/guidance/src/architecture.md, .rpiv/guidance/scripts/architecture.md, .rpiv/guidance/.github/workflows/architecture.md], depends_on: [4] }
unresolved_phase_count: 0
last_updated: 2026-12-16T12:39:42+0700
last_updated_by: Yogiswara Utama
---

# Per-account judge ceilings (required account id) — Implementation Plan

## Overview

Give every LLM_ACCOUNTS entry a stable operator-supplied identity so the probe commits one ceiling per account and the watch run applies it to that seat only. The probe writer keys the committed file by `account.id` (built with `Object.fromEntries`, safe for exotic ids), the parser owns identity validity, and the reader resolves by `id` with the degrade contract unchanged. File shape stays `Record<string, number>` plus `probedAt`; health marks stay baseUrl-keyed.

## Requirements

- FR-1: The probe writes one entry for each distinct account identity.
- FR-2: Each `LLM_ACCOUNTS` entry carries one required non-empty `id` string.
- FR-3: `parseLlmAccounts` rejects a missing, blank, or duplicate `id` with an error naming `LLM_ACCOUNTS` and the entry index.
- FR-4: The committed file holds one `id` key per account plus `probedAt`, and no raw apiKey value.
- FR-5: The reader resolves each account seat by its account `id`.
- FR-6: A missing or unusable entry floors that seat at ceiling 1 with one warning.
- FR-7: That warning names account id, account index, baseUrl, and model. It never names the apiKey.
- FR-8: Old baseUrl keys never match an id key. No fallback applies.
- FR-9: The probe exits 1 and names the duplicate when two entries share baseUrl, model, and apiKey.
- FR-10: The probe log states the distinct id count written, excluding `probedAt`.
- FR-11: The top-level `probedAt` key keeps epoch seconds for the freshness gate.

## Current State Analysis

The collapse sits at exactly two key derivations: the writer `ceilings[account.baseUrl.trim()] = ceiling` (`scripts/probe-judge.ts:238`) and the reader lookup `account.baseUrl.trim()` (`src/judge-ceilings.ts:71`). The operator secret holds 7 accounts on 3 baseUrls, so the committed file collapses to 3 keys and last-write-wins.

### Key Discoveries

- `LlmAccount` is a zero-import leaf (`src/judge-account.ts:1-14`); a plain `id: string` addition cannot create a cycle (`madge --circular` stays at zero).
- `parseLlmAccounts` (`src/judge.ts:68-104`) is the sole production constructor; the trimmed `read()` helper at `src/judge.ts:97-102` already returns trimmed strings; the shape error at `src/judge.ts:93` hard-codes the three-field list; the push at `src/judge.ts:104` is the only construction site. Both entry points share this gate: watch `src/index.ts:362`, probe `scripts/probe-judge.ts:202` with the catch returning 1 at `:206-212`.
- Reader contract: `CeilingsFile = Record<string, number>` (`src/judge-ceilings.ts:33`); `probedAt` exact-key skip at `:63`; file-key trim at `:65`; lookup at `:71`; floor-1 plus exactly one warning at `:73-77`. The resolver never throws; `loadAccountCeilings` prints each warning once.
- Probe write order is load-bearing: stamp `ceilings.probedAt` (`scripts/probe-judge.ts:256`), whole-file write (`:257`), committed-count log = keys minus 1 (`:258-259`), dead gate return 1 (`:261-266`). A red run commits nothing (Commit ceilings step has no `always()`, `.github/workflows/watch.yml:96-115`).
- Freshness gate reads `jq -r '.probedAt // 0'` (`.github/workflows/watch.yml:67`, window 28800 s at `:61`) — unchanged by this plan.
- Downstream of the resolver everything is index-keyed: seam returns `Map<number, number>` (`src/judge-ceilings.ts:36-37`), width sums it (`src/judge.ts:287-294`), rotation enforces per index (`src/judge-rotation.ts:208`). Identity matters only at the file boundary.
- Health marks are a separate baseUrl-keyed system (`src/judge-health.ts:118`, `:254-266`; twin pin `tests/judge-health.test.ts:69`). Frozen out of scope.
- Plain-object assignment `ceilings["__proto__"] = x` invokes the inherited setter — no own key, undercount, silent floor-1. `Object.fromEntries` uses CreateDataProperty and creates a real own key.
- Strict typecheck covers src, tests, and scripts: the required field breaks ~44 typed literals + 1 inferred literal in 11 test files, plus 12 compiler-invisible env-JSON entries in 5 files.

## Desired End State

```jsonc
// state/judge-ceilings.json after the first green probe:
{
  "openrouter-main": 32,
  "zai-key-a": 8,
  "zai-key-b": 8,
  "surplus-deepseek-1017": 16,
  "surplus-deepseek": 16,
  "surplus-gpt62": 4,
  "surplus-glm53": 1,
  "probedAt": 1765860000
}
```

```bash
# secret entry shape (LLM_ACCOUNTS):
[{"id":"openrouter-main","baseUrl":"https://openrouter.ai/api/v1","apiKey":"sk-...","model":"..."}, ...]
# rollout: dispatch the probe job with force=true (a legacy fresh probedAt would skip it)
jq -r '.probedAt // 0' state/judge-ceilings.json   # epoch seconds — gate unchanged
```

Each seat resolves its own ceiling; twins on one baseUrl get distinct ceilings; reordering the secret changes nothing.

## What We're NOT Doing

- No health-by-id migration (`src/judge-health.ts:118`, `:254-266` stay baseUrl-keyed; twins keep one shared streak — recorded asymmetry).
- No fallback from old baseUrl keys (FR-8): old-format files floor every seat at 1 until the next green probe.
- No change to the ramp, rotation, cooldown waits, park policy, or availability checks.
- No charset, length, or case rule for `id` beyond: non-empty after trim, unique post-trim, not the reserved literal `probedAt`.
- No hand edit of `state/judge-ceilings.json` — the first green probe rewrites it wholesale.
- No workflow file changes (`.github/workflows/watch.yml:67` keeps reading `probedAt`); `force` already exists.
- No ceiling values in the secret; no credential material (raw or derived) in the committed file, logs, or warnings.

## Decisions

### D1 — Required free-form id (design confirmed 2026-12-16)
Ambiguity: unrestricted ids meet the `__proto__` setter trap at the plain-object writer; FRD sets no charset rule. Explored: slug pattern (undocumented operator migration rule, rejects valid labels), null-prototype record (injected writers and strict deepEqual observe a different prototype), reserve `__proto__` (second reserved literal). Decision: free-form id (non-empty trimmed, unique post-trim, ≠ `probedAt`) + writer builds entries with `Object.fromEntries` (CreateDataProperty — own `__proto__` key safe, `Record<string, number>` shape preserved). Developer picked "Free-form + fromEntries".

### D2 — Parser owns identity validity (research checkpoint, clarification 1)
`parseLlmAccounts` (`src/judge.ts:97-104`) reads `id` through the existing trimmed `read()` helper, rejects the reserved trimmed literal `probedAt` after the read, and rejects post-trim duplicate ids via a Set. Errors name `LLM_ACCOUNTS[i].id` and never interpolate the value. The shape error at `src/judge.ts:93` and the doc block at `:62-66` gain the fourth field. A reader-only or writer-only rule fires too late (reader never throws; writer at `:256` already overwrote).

### D3 — Writer rekey via collected pairs + fromEntries
`main` collects `Array<[string, number]>` pairs in the settled loop (`ceilingPairs.push([account.id, ceiling])`), then `const ceilings: Record<string, number> = Object.fromEntries(ceilingPairs)`; the `probedAt` stamp, whole-file write, and keys-minus-1 count stay byte-identical in order (`scripts/probe-judge.ts:256-259`). Duplicate-id secrets are unreachable from production (D2), so last-write-wins collapses are gone.

### D4 — Duplicate exact tuple: write, then exit 1 (research checkpoint, clarification 2)
After the settled loop, detect two entries sharing (baseUrl, apiKey, model); record the duplicate in `dead` so the run stamps (`:256`), writes (`:257`), logs the count (`:258-259`), then returns 1. The report names both seat LABELS (id, 1-based index, baseUrl, model) — never the tuple values, because the tuple contains the apiKey.

### D5 — Probe labels carry id, 1-based number, baseUrl, model (developer directive 2026-12-16)
Label construction changes at both sites (`scripts/probe-judge.ts:129` probeAccount, `:227` collection loop) to `account ${index + 1} [${account.id}] (${account.baseUrl}, model ${account.model})`. FRD UX requirement: probe lines identify the seat in plain text.

### D6 — Warning text pinned, 1-based index (developer directive 2026-12-16)
`src/judge-ceilings.ts:75-77` becomes:
`judge: no usable ceiling for account ${index + 1} [${key}] (${account.baseUrl}, model ${account.model}) — capping at 1 (slow waves until the probe commits ${JUDGE_CEILINGS_PATH})` — where `key = account.id.trim()` (the trimmed lookup, matching the fence literal; identical for production secrets because the parser pre-trims)
1-based matches repo convention (`src/types.ts:46` "1-based position", probe labels, alarm records, email degraded line). Never apiKey.

### D7 — Reader resolves by trimmed id; everything else unchanged
Lookup key `account.id` at `src/judge-ceilings.ts:71` (mirroring the file-side trim at `:65`); `probedAt` skip at `:63`, floor-1+one-warning, `CeilingsFile` type, and `loadAccountCeilings` degrade wrapper stay untouched.

### D8 — Rollout dispatches probe with force=true (developer directive 2026-12-16)
A legacy committed file can carry a fresh `probedAt`; without `force` the freshness gate skips the probe and every seat floors at 1 for a full window. Operator order: land code, add ids to the secret, dispatch probe with force=true, verify the committed count.

### D9 — `__proto__` safety is pinned by tests (developer directive 2026-12-16)
Probe-side: an account with `id: "__proto__"` writes an own key (`Object.hasOwn`), the committed count includes it, and `JSON.stringify`/`JSON.parse` round-trip it. Reader-side: a hand-built parsed file whose computed key `["__proto__"]` resolves the seat. Test literals must use COMPUTED `['__proto__']:` keys — BOTH the quoted `"__proto__":` and the unquoted `__proto__:` literal forms invoke the prototype setter and create no own key (slice-verifier correction, 2026-12-16). Writer and JSON.parse paths create own keys by construction (`CreateDataProperty`).

### D10 — Docs sweep includes the guidance shadow tree (developer directive 2026-12-16)
Update `src/config.ts:100-109` doctrine, `README.md:33` + `:58` examples, `.rpiv/guidance/src/architecture.md:96-99` + `:287`, `.rpiv/guidance/scripts/architecture.md:93-101` + `:172-177`, and `.rpiv/guidance/.github/workflows/architecture.md:10` (sync point) to the id-keyed shape.

### D11 — Health stays baseUrl-keyed (research checkpoint)
Twins get distinct ceilings but one shared health streak. New decision required to move health; not a blocker here.

### D12 — No fallback for old keys (FRD D7)
Old baseUrl keys match nothing once the lookup is id-keyed. Accepted one-time degraded window; D8 closes it.

## Phase 1: Type and parser

### Overview
Add the required `id` field to the leaf interface and teach the sole production constructor its three rules (presence, uniqueness post-trim, reserved literal). Foundation for Phases 2 and 3; no dependency.

### Changes Required:

#### 1. src/judge-account.ts
**File**: src/judge-account.ts
**Changes**: MODIFY — add required `id: string` to `LlmAccount`; note the ceilings-file key role in the doc comment.

```ts
/** One LLM account from the LLM_ACCOUNTS pool (ordered; index 0 is tried first). */
export interface LlmAccount {
  /**
   * Stable operator label and the committed ceilings-file key
   * (state/judge-ceilings.json): one ceiling per id. Validated by
   * parseLlmAccounts: non-empty after trim, unique post-trim across the
   * pool, never the reserved literal "probedAt" (the freshness stamp key
   * the ceilings reader skips).
   */
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}
```

#### 2. src/judge.ts
**File**: src/judge.ts
**Changes**: MODIFY — parser doc block (`:62-66`), shape error (`:93`), `read("id")` + reserved `probedAt` + post-trim duplicate rejection + push gains `id` (`:89-104`).

```ts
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
```

#### 3. tests/judge.test.ts
**File**: tests/judge.test.ts
**Changes**: MODIFY — parser describe block only (resolver pins `:23-33`, trim pin `:40-49`, error pins `:81-86`): fixtures gain ids; new rejects for missing/blank/duplicate/post-trim/reserved ids. (Later literals in this file are Phase 4.)

```ts
  it("returns the parsed account pool from LLM_ACCOUNTS", () => {
    const accounts = resolveJudgeConfig({
      LLM_ACCOUNTS: JSON.stringify([
        { id: "openrouter-main", baseUrl: "https://api.openai.com/v1", apiKey: "secret-key", model: "gpt-4o-mini" },
      ]),
    });
    assert.deepEqual(accounts, [
      { id: "openrouter-main", baseUrl: "https://api.openai.com/v1", apiKey: "secret-key", model: "gpt-4o-mini" },
    ]);
  });
```

```ts
  it("parses a valid pool in order, trimming fields", () => {
    const accounts = parseLlmAccounts({
      LLM_ACCOUNTS: JSON.stringify([
        { id: " acct-a ", baseUrl: " https://api.a.com/v1 ", apiKey: " key-a ", model: " model-a " },
      ]),
    });
    assert.deepEqual(accounts, [
      { id: "acct-a", baseUrl: "https://api.a.com/v1", apiKey: "key-a", model: "model-a" },
    ]);
  });
```

```ts
  it("throws naming the index and field for a missing or blank field", () => {
    const missing = JSON.stringify([{ id: "a", baseUrl: "https://a", apiKey: "k" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: missing }), /LLM_ACCOUNTS\[0\]\.model/);
    const blank = JSON.stringify([{ id: "a", baseUrl: "https://a", apiKey: "  ", model: "m" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: blank }), /LLM_ACCOUNTS\[0\]\.apiKey/);
  });

  it("throws naming the id field when id is missing or blank", () => {
    const missing = JSON.stringify([{ baseUrl: "https://a", apiKey: "k", model: "m" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: missing }), /LLM_ACCOUNTS\[0\]\.id/);
    const blank = JSON.stringify([{ id: "   ", baseUrl: "https://a", apiKey: "k", model: "m" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: blank }), /LLM_ACCOUNTS\[0\]\.id/);
  });

  it("throws naming the id field when two entries share an id after trimming", () => {
    const dup = JSON.stringify([
      { id: "acct-a", baseUrl: "https://a", apiKey: "k1", model: "m1" },
      { id: " acct-a ", baseUrl: "https://b", apiKey: "k2", model: "m2" },
    ]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: dup }), /LLM_ACCOUNTS\[1\]\.id/);
  });

  it("throws naming the id field when id is the reserved probedAt literal", () => {
    const reserved = JSON.stringify([{ id: "probedAt", baseUrl: "https://a", apiKey: "k", model: "m" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: reserved }), /LLM_ACCOUNTS\[0\]\.id/);
    const padded = JSON.stringify([{ id: " probedAt ", baseUrl: "https://a", apiKey: "k", model: "m" }]);
    assert.throws(() => parseLlmAccounts({ LLM_ACCOUNTS: padded }), /LLM_ACCOUNTS\[0\]\.id/);
  });

  it("keeps two same-tuple entries apart when only their ids differ", () => {
    const twins = JSON.stringify([
      { id: "acct-a", baseUrl: "https://a", apiKey: "k", model: "m" },
      { id: "acct-b", baseUrl: "https://a", apiKey: "k", model: "m" },
    ]);
    const accounts = parseLlmAccounts({ LLM_ACCOUNTS: twins });
    assert.deepEqual(accounts.map((account) => account.id), ["acct-a", "acct-b"]);
  });
```

### Success Criteria:

#### Automated Verification:
- [x] `npx tsx --test tests/judge.test.ts` exits 0 (scoped to this phase's suite; whole-tree typecheck intentionally deferred to Phase 5 — other suites' literals are swept in Phase 4)
- [x] The reserved-literal rule is asserted by the suite itself (portable, no grep): pin `throws naming the id field when id is the reserved probedAt literal` passes inside `npx tsx --test tests/judge.test.ts` for both the exact and the padded " probedAt " fixture

#### Manual Verification:
- [x] An `LLM_ACCOUNTS` entry without `id` makes a watch or probe start exit 1 naming `LLM_ACCOUNTS[0].id`

## Phase 2: Reader rekey

### Overview
Switch the resolver lookup to `account.id`, pin the new warning text, and reverse the twin-share pin. Depends on Phase 1; parallel with Phase 3.

### Changes Required:

#### 1. src/judge-ceilings.ts — hunk 1: module doc (lines 1-24)
**File**: src/judge-ceilings.ts
**Changes**: MODIFY — doctrine doc becomes id-keyed; the writer-paragraph rationale (lines 20-24) is preserved verbatim.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/**
 * Probe-measured per-account judge ceilings: the flat {baseUrl: ceiling}
 * map the probe job commits to state/judge-ceilings.json, resolved into
 * the index-keyed ceilings the rotation state enforces.
 *
 * Reader doctrine — a fourth kind between loadState (ENOENT-only degrade)
 * and readPayloadPosts (degrade-everything): a COMMITTED measured-data
 * file whose absence or corruption must never fail a run. Every account
 * without a usable entry is floored at ceiling 1 with exactly one warning
 * naming its baseUrl; the judged output is unchanged. Pool entries that
 * share one baseUrl share one ceiling silently — warnings are for missing
 * data, not for endpoint identity. File keys are trimmed before matching
 * because parseLlmAccounts trims baseUrl and a
 * stray-space key must not silently miss into the default.
 *
 * The committed file carries one non-ceiling key: probedAt (epoch seconds
 * of the last successful probe - the watch.yml freshness gate's clock).
 * The resolver skips it; lookups are baseUrl-keyed, so it can never
 * collide with an account.
 *
 * The writer lives here (not in scripts/) so the write path is
 * unit-testable: the probe script has no test suite, and this module is
 * its only automated coverage (the writeStateAtomic precedent).
 */
```

**Replacement (newText):**
```ts
/**
 * Probe-measured per-account judge ceilings: the flat {id: ceiling} map
 * the probe job commits to state/judge-ceilings.json (one key per account
 * id), resolved into the index-keyed ceilings the rotation state enforces.
 *
 * Reader doctrine — a fourth kind between loadState (ENOENT-only degrade)
 * and readPayloadPosts (degrade-everything): a COMMITTED measured-data
 * file whose absence or corruption must never fail a run. Every account
 * without a usable entry is floored at ceiling 1 with exactly one warning
 * naming its id, index, baseUrl, and model; the judged output is
 * unchanged. File keys are trimmed before matching because
 * parseLlmAccounts trims ids and a stray-space key must not silently miss
 * into the default. Old baseUrl-keyed files match nothing (no fallback,
 * FR-8) — every seat floors at 1 until the next green probe rewrites the
 * file wholesale.
 *
 * The committed file carries one non-ceiling key: probedAt (epoch seconds
 * of the last successful probe - the watch.yml freshness gate's clock).
 * The resolver skips it; account ids may never take that literal (the
 * parser reserves it).
 *
 * The writer lives here (not in scripts/) so the write path is
 * unit-testable: the probe script has no test suite, and this module is
 * its only automated coverage (the writeStateAtomic precedent).
 */
```

#### 2. src/judge-ceilings.ts — hunk 2: CeilingsFile doc (lines 30-33)
**File**: src/judge-ceilings.ts
**Changes**: MODIFY — doc comment only; the `Record<string, number>` type stays identical.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/** The committed file shape: trimmed baseUrl -> positive integer ceiling.
 *  One non-ceiling key rides along: probedAt, the freshness clock the
 *  resolver skips (see resolveCeilings). */
export type CeilingsFile = Record<string, number>;
```

**Replacement (newText):**
```ts
/** The committed file shape: trimmed account id -> positive integer ceiling.
 *  One non-ceiling key rides along: probedAt, the freshness clock the
 *  resolver skips (see resolveCeilings). */
export type CeilingsFile = Record<string, number>;
```

#### 3. src/judge-ceilings.ts — hunk 3: resolver pass two (lines 70-83)
**File**: src/judge-ceilings.ts
**Changes**: MODIFY — lookup key becomes the trimmed `account.id`; warning text becomes the pinned D6 string. Pass one (the `probedAt` exact-key skip at `:63` and the file-key trim at `:65`), `loadAccountCeilings`, and `writeCeilingsAtomic` are untouched.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  const ceilings = new Map<number, number>();
  const warnings: string[] = [];
  for (const [index, account] of accounts.entries()) {
    const key = account.baseUrl.trim();
    const ceiling = byKey.get(key);
    if (ceiling === undefined) {
      ceilings.set(index, 1);
      warnings.push(
        `judge: no usable ceiling for ${key} — capping at 1 (slow waves until the probe commits ${JUDGE_CEILINGS_PATH})`,
      );
    } else {
      ceilings.set(index, ceiling);
    }
  }
  return { ceilings, warnings };
```

**Replacement (newText):**
```ts
  const ceilings = new Map<number, number>();
  const warnings: string[] = [];
  for (const [index, account] of accounts.entries()) {
    const key = account.id.trim();
    const ceiling = byKey.get(key);
    if (ceiling === undefined) {
      ceilings.set(index, 1);
      warnings.push(
        `judge: no usable ceiling for account ${index + 1} [${key}] (${account.baseUrl}, model ${account.model}) — capping at 1 (slow waves until the probe commits ${JUDGE_CEILINGS_PATH})`,
      );
    } else {
      ceilings.set(index, ceiling);
    }
  }
  return { ceilings, warnings };
```

#### 4. tests/judge-ceilings.test.ts
**File**: tests/judge-ceilings.test.ts
**Changes**: MODIFY — ACCOUNTS gain ids; twin-share pin reversed (distinct ids, distinct ceilings, zero warnings); trim pin re-pinned with padded ids; probedAt skip stays + defense-in-depth floor pin for id `probedAt`; warning pins move to the D6 text; round-trips gain ids; NEW 7-seat distinct pin, reorder-stability pin, old-format floor pin, computed-key `["__proto__"]` reader pin. More than 70% of lines change, so this fence carries the FULL updated file (same imports, same describe structure as on disk).

```ts
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type CeilingsFile,
  loadAccountCeilings,
  resolveCeilings,
  writeCeilingsAtomic,
} from "../src/judge-ceilings.js";

/** Two accounts with distinct hosts and ids — the missing-entry case needs one. */
const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
];

describe("resolveCeilings", () => {
  it("maps each account's committed ceiling by index", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, {
      "acct-one": 4,
      "acct-two": 2,
    });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors a missing account at ceiling 1 with exactly one warning naming id, index, baseUrl, and model", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, { "acct-one": 4 });
    assert.equal(ceilings.get(0), 4);
    assert.equal(ceilings.get(1), 1);
    assert.equal(warnings.length, 1);
    assert.match(
      warnings[0] ?? "",
      /no usable ceiling for account 2 \[acct-two\] \(https:\/\/account-two\.api\/v1, model model-2\)/,
    );
    assert.doesNotMatch(warnings[0] ?? "", /key-2/); // never the apiKey
  });

  it("treats an undefined file as every account missing", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, undefined);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2);
  });

  it("treats zero, fractional, and non-numeric entries as missing", () => {
    const parsed = {
      "acct-one": 0,
      "acct-two": "4",
    } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2);
  });

  it("treats a fractional ceiling as missing", () => {
    const parsed = { "acct-one": 2.5 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.equal(ceilings.get(0), 1);
    assert.equal(warnings.length, 2); // acct-one floors; acct-two was never present
  });

  it("resolves twins on one baseUrl to DISTINCT ceilings by id — the old collapse is reversed", () => {
    const twins: LlmAccount[] = [
      { id: "twin-a", baseUrl: "https://twin.api/v1", apiKey: "key-a", model: "model-a" },
      { id: "twin-b", baseUrl: "https://twin.api/v1", apiKey: "key-b", model: "model-b" },
    ];
    const { ceilings, warnings } = resolveCeilings(twins, { "twin-a": 2, "twin-b": 8 });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 2],
        [1, 8],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("resolves seven seats on the FRD tuple pattern to seven distinct ceilings and zero warnings", () => {
    const pool: LlmAccount[] = [
      { id: "openrouter-main", baseUrl: "https://openrouter.ai/api/v1", apiKey: "k1", model: "nemotron" },
      { id: "zai-key-a", baseUrl: "https://api.z.ai/api/coding/paas/v4", apiKey: "ka", model: "glm-5.3-flash" },
      { id: "zai-key-b", baseUrl: "https://api.z.ai/api/coding/paas/v4", apiKey: "kb", model: "glm-5.3-flash" },
      { id: "surplus-ds-1017", baseUrl: "https://api.surplusintelligence.ai/v1", apiKey: "ks", model: "deepseek-v4.1-flash-1017" },
      { id: "surplus-ds", baseUrl: "https://api.surplusintelligence.ai/v1", apiKey: "ks", model: "deepseek-v4.1-flash" },
      { id: "surplus-gpt62", baseUrl: "https://api.surplusintelligence.ai/v1", apiKey: "ks", model: "gpt-6.2-sol" },
      { id: "surplus-glm53", baseUrl: "https://api.surplusintelligence.ai/v1", apiKey: "ks", model: "glm-5.3-flash" },
    ];
    const file: CeilingsFile = {
      "openrouter-main": 32,
      "zai-key-a": 8,
      "zai-key-b": 6,
      "surplus-ds-1017": 16,
      "surplus-ds": 12,
      "surplus-gpt62": 4,
      "surplus-glm53": 2,
      probedAt: 1765860000,
    };
    const { ceilings, warnings } = resolveCeilings(pool, file);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 32],
        [1, 8],
        [2, 6],
        [3, 16],
        [4, 12],
        [5, 4],
        [6, 2],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("keeps each id's ceiling when the secret order changes (reorder stability)", () => {
    const reordered: LlmAccount[] = [
      { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
      { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    ];
    const { ceilings, warnings } = resolveCeilings(reordered, { "acct-one": 4, "acct-two": 2 });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 2], // acct-two now sits at index 0 and keeps its own ceiling
        [1, 4],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors every seat when the file still carries old baseUrl keys (no fallback)", () => {
    const oldFormat: CeilingsFile = {
      "https://account-one.api/v1": 4,
      "https://account-two.api/v1": 2,
    };
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, oldFormat);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2); // exactly one warning per seat
  });

  it("matches keys after trimming on both sides", () => {
    const parsed = { " acct-one ": 4 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.equal(ceilings.get(0), 4);
    assert.deepEqual(
      warnings.filter((warning) => warning.includes("acct-one")),
      [],
    );
  });

  it("ignores the probedAt freshness key - only account keys resolve", () => {
    const parsed = {
      "acct-one": 8,
      "acct-two": 4,
      probedAt: 1730000000,
    };
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 8],
        [1, 4],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors a hand-built id 'probedAt' at 1 — defense in depth behind the parser reserve", () => {
    const hostile: LlmAccount[] = [
      { id: "probedAt", baseUrl: "https://a.api/v1", apiKey: "k", model: "m" },
    ];
    const parsed = { probedAt: 9 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(hostile, parsed);
    assert.deepEqual([...ceilings.entries()], [[0, 1]]);
    assert.equal(warnings.length, 1);
  });

  it("resolves an account whose id is '__proto__' from a computed own key", () => {
    const hostile: LlmAccount[] = [
      { id: "__proto__", baseUrl: "https://a.api/v1", apiKey: "k", model: "m" },
    ];
    const parsed: CeilingsFile = { ["__proto__"]: 3 };
    const { ceilings, warnings } = resolveCeilings(hostile, parsed);
    assert.deepEqual([...ceilings.entries()], [[0, 3]]);
    assert.deepEqual(warnings, []);
  });
});

describe("writeCeilingsAtomic + loadAccountCeilings", () => {
  let dir: string | undefined;
  after(async () => {
    if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  });

  /** Lazy temp dir, one per suite (tests/state.test.ts idiom). */
  const path = async (name: string): Promise<string> => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-judge-ceilings-"));
    return join(dir, name);
  };

  it("round-trips: write then load resolves the committed ceilings", async () => {
    const target = await path("round-trip.json");
    await writeCeilingsAtomic({ "acct-one": 4, "acct-two": 2 }, target);
    const stored = JSON.parse(await readFile(target, "utf8")) as CeilingsFile;
    assert.deepEqual(stored, { "acct-one": 4, "acct-two": 2 });
    assert.deepEqual(
      [...(await loadAccountCeilings(ACCOUNTS, target)).entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
  });

  it("an absent file floors every account at ceiling 1 — quiet, no reason warn", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const ceilings = await loadAccountCeilings(ACCOUNTS, await path("absent.json"));
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 2); // one floor warning per account, no file-reason line
    assert.match(lines[0] ?? "", /no usable ceiling for account 1 \[acct-one\]/);
  });

  it("a malformed file degrades to ceiling 1 with a reason warning", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("malformed.json");
    await writeFile(target, "{not json", "utf8");
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.match(lines[0] ?? "", /unreadable/);
    assert.equal(lines.length, 3); // reason + one floor warning per account
  });

  it("a non-object file (an array) degrades to ceiling 1", async () => {
    const target = await path("array.json");
    await writeFile(target, "[1, 2]", "utf8");
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
  });

  it("prints exactly one warning per missing account when the file carries only some", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("partial.json");
    await writeCeilingsAtomic({ "acct-one": 4 }, target);
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.equal(ceilings.get(0), 4);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    const floors = lines.filter((line) => line.includes("no usable ceiling"));
    assert.equal(floors.length, 1);
    assert.match(floors[0] ?? "", /account 2 \[acct-two\]/);
  });

  it("a failed write names the target", async () => {
    const blocker = await path("blocker");
    await writeFile(blocker, "occupies the directory slot", "utf8");
    await assert.rejects(
      () =>
        writeCeilingsAtomic({ "acct-one": 1 }, join(blocker, "ceilings.json")),
      (error: unknown) => {
        assert.match((error as Error).message, /^ceilings: atomic write failed for /);
        return true;
      },
    );
  });

  it("removes the temp file and names the target when rename fails", async () => {
    const target = await path("rename-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => writeCeilingsAtomic({ "acct-one": 1 }, target),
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

  it("writeCeilingsAtomic round-trips a file that carries probedAt", async () => {
    const target = await path("ceilings-probed-at.json");
    await writeCeilingsAtomic({ "acct-one": 8, probedAt: 1730000000 }, target);
    const back = JSON.parse(await readFile(target, "utf8")) as Record<string, number>;
    assert.equal(back.probedAt, 1730000000);
    assert.equal(back["acct-one"], 8);
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] `npx tsx --test tests/judge-ceilings.test.ts` exits 0 (includes the reversed twin pin, the 7-seat pin, the reorder pin, the old-format floor pin, the probedAt defense pin, and the computed-key `["__proto__"]` reader pin)
- [x] `npx tsx --test tests/judge.test.ts` still exits 0 (Phase 1 pins unaffected)

#### Manual Verification:
- [x] A legacy baseUrl-keyed `state/judge-ceilings.json` on disk logs one `no usable ceiling for account N [...]` warning per seat and the run proceeds at floor 1

## Phase 3: Writer rekey

### Overview
Rekey the probe write through collected pairs + `Object.fromEntries`, carry id in labels, and fail duplicate exact tuples after the write. Depends on Phase 1; parallel with Phase 2.

### Changes Required:

#### 1. scripts/probe-judge.ts — hunk 1: usage example (header doc, line 37)
**File**: scripts/probe-judge.ts
**Changes**: MODIFY — the example secret gains the required id field.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
 *   LLM_ACCOUNTS='[{"baseUrl":"https://api.example.com/v1","apiKey":"key","model":"model"}]' npx tsx scripts/probe-judge.ts
```
**Replacement (newText):**
```ts
 *   LLM_ACCOUNTS='[{"id":"acct-1","baseUrl":"https://api.example.com/v1","apiKey":"key","model":"model"}]' npx tsx scripts/probe-judge.ts
```

#### 2. scripts/probe-judge.ts — hunk 2: revision history paragraph (before Usage:)
**File**: scripts/probe-judge.ts
**Changes**: MODIFY — insert the per-account-identity revision note.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
 * Revision 2026-11-07 (freshness gate): the write stamps probedAt (epoch
 * seconds) - the dispatch probe job skips itself for 8h after a success; a
 * failed probe never starts the window.
 *
 * Usage:
```
**Replacement (newText):**
```ts
 * Revision 2026-11-07 (freshness gate): the write stamps probedAt (epoch
 * seconds) - the dispatch probe job skips itself for 8h after a success; a
 * failed probe never starts the window.
 *
 * Revision 2026-12-16 (per-account identity): entries key by the account's
 * required id (parseLlmAccounts validates presence, post-trim uniqueness,
 * and the reserved "probedAt" literal). The record builds through
 * Object.fromEntries over [id, ceiling] pairs, so an exotic id like
 * "__proto__" still lands as an own key (a plain-object assignment would
 * silently drop it). Probe lines carry the seat label: id, 1-based number,
 * baseUrl, and model. An exact duplicate tuple (baseUrl, apiKey, model)
 * writes its readings, then fails the gate naming both seats — never the
 * tuple values (the tuple contains the apiKey).
 *
 * Usage:
```

#### 3. scripts/probe-judge.ts — hunk 3: probeAccount label (line 129)
**File**: scripts/probe-judge.ts
**Changes**: MODIFY — the seat label carries id, 1-based number, baseUrl, and model.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  const label = `account ${index + 1} (${account.baseUrl})`;
  console.log(`probe: === ${label} ===`);
```
**Replacement (newText):**
```ts
  const label = `account ${index + 1} [${account.id}] (${account.baseUrl}, model ${account.model})`;
  console.log(`probe: === ${label} ===`);
```

#### 4. scripts/probe-judge.ts — hunk 4: collection loop through the count log (lines 224-259)
**File**: scripts/probe-judge.ts
**Changes**: MODIFY — the span starts at the `const ceilings = {};` declaration (the verifier-flagged off-by-one): entries collect as [id, ceiling] pairs, the record builds through Object.fromEntries (own `__proto__` key safe), duplicate exact tuples are detected with a collision-free JSON-encoded key and reported by seat label through the unchanged after-write gate.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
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
```
**Replacement (newText):**
```ts
  // Pool-order collector: settled[index] matches accounts[index]. Entries
  // collect as [id, ceiling] pairs and build the record through
  // Object.fromEntries (CreateDataProperty), so even a hostile id like
  // "__proto__" lands as a real own key instead of tripping the inherited
  // setter (a plain-object assignment would drop it, undercount the file,
  // and silently floor that seat at 1 in the reader).
  const ceilingPairs: Array<[string, number]> = [];
  const dead: string[] = [];
  const labels = new Map<number, string>();
  for (const [index, account] of accounts.entries()) {
    const label = `account ${index + 1} [${account.id}] (${account.baseUrl}, model ${account.model})`;
    labels.set(index, label);
    const outcome = settled[index];
    if (outcome?.status !== "fulfilled") {
      const reason = outcome?.status === "rejected" ? String(outcome.reason) : "missing result";
      dead.push(`${label} — probe crashed: ${reason}`);
      continue;
    }
    const { probe, ceiling } = outcome.value;
    // File key = the account id (the parser trims and de-duplicates; the
    // reader trims both sides). One entry per account — the per-account
    // identity the FRD requires.
    ceilingPairs.push([account.id, ceiling]);
    const cause = classifyDead(probe);
    if (cause !== null) {
      dead.push(`${label} — ${cause}`);
    }
  }

  // Duplicate exact tuples (same baseUrl, apiKey, model) are secret
  // authoring errors (FRD D8): detected here, reported through the
  // after-write gate below — write-before-gate is load-bearing, so the
  // readings still land before the run fails. The tuple key is the
  // JSON-encoded triple: collision-free for any field values (a |-joined
  // key could collide when a field contains a |), and it is never logged
  // (it carries the apiKey) — the report names the two seat LABELS.
  const tupleSeen = new Map<string, number>();
  for (const [index, account] of accounts.entries()) {
    const tuple = JSON.stringify([account.baseUrl, account.apiKey, account.model]);
    const first = tupleSeen.get(tuple);
    if (first !== undefined) {
      dead.push(
        `duplicate account tuple — ${labels.get(first) ?? "account ?"} and ${labels.get(index) ?? "account ?"} share baseUrl, apiKey, and model; remove the duplicate entry or correct its credentials/model`,
      );
    } else {
      tupleSeen.set(tuple, index);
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
  const ceilings: Record<string, number> = Object.fromEntries(ceilingPairs);
  ceilings.probedAt = Math.floor(now() / 1000);
  await writeCeilings(ceilings, JUDGE_CEILINGS_PATH, now);
  const ceilingCount = Object.keys(ceilings).length - 1; // minus probedAt
  console.log(`probe: committed ${ceilingCount} ceiling(s) + probedAt to ${JUDGE_CEILINGS_PATH}`);
```

#### 5. tests/probe-judge.test.ts — hunk 5: ACCOUNT fixture (lines 17-22)
**File**: tests/probe-judge.test.ts
**Changes**: MODIFY — the fixture gains an id; the comment updates to the id-key reality.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/** One account; the padded baseUrl pins the trimmed ceilings-file key. */
const ACCOUNT: LlmAccount = {
  baseUrl: " https://probe.api/v1 ",
  apiKey: "key",
  model: "model",
};
```
**Replacement (newText):**
```ts
/** One account; the id keys the committed ceilings file. */
const ACCOUNT: LlmAccount = {
  id: "probe-acct",
  baseUrl: " https://probe.api/v1 ",
  apiKey: "key",
  model: "model",
};
```

#### 6. tests/probe-judge.test.ts — hunk 6: write-before-gate pin shape (line ~125)
**File**: tests/probe-judge.test.ts
**Changes**: MODIFY — the written shape expects the id key. The pin's ordering contract is unchanged.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
    assert.deepEqual(written[0], { "https://probe.api/v1": 4, probedAt: 1_700_000_000 });
```
**Replacement (newText):**
```ts
    assert.deepEqual(written[0], { "probe-acct": 4, probedAt: 1_700_000_000 });
```

#### 7. tests/probe-judge.test.ts — hunk 7: verify-pin shape (line ~144)
**File**: tests/probe-judge.test.ts
**Changes**: MODIFY — same rekey for the green-path shape pin.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
    assert.deepEqual(written, [{ "https://probe.api/v1": 8, probedAt: 1_700_000_000 }]);
```
**Replacement (newText):**
```ts
    assert.deepEqual(written, [{ "probe-acct": 8, probedAt: 1_700_000_000 }]);
```

#### 8. tests/probe-judge.test.ts — hunk 8: four new tests appended before the describe's closing brace
**File**: tests/probe-judge.test.ts
**Changes**: MODIFY — new pins: id keys with no baseUrl leak; duplicate exact tuple (write both, then exit 1 naming labels, never the apiKey); hostile `__proto__` id (own key via Object.hasOwn, counted, JSON round-trip); dead-gate seat label format.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
    assert.ok(
      logs.mock.calls.some((call) => call.arguments.join(" ").includes("all accounts verified")),
    );
  });
});
```
**Replacement (newText):**
```ts
    assert.ok(
      logs.mock.calls.some((call) => call.arguments.join(" ").includes("all accounts verified")),
    );
  });

  it("keys the file by account id, not baseUrl — the baseUrl never leaks into the file", async () => {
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
    assert.deepEqual(Object.keys(written[0] ?? {}), ["probe-acct", "probedAt"]);
    assert.ok(!JSON.stringify(written).includes("probe.api")); // no baseUrl in the file
  });

  it("writes every id entry, then returns 1 naming the duplicate exact tuple — never the tuple values", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const written: CeilingsFile[] = [];
    const twins: LlmAccount[] = [
      { id: "twin-a", baseUrl: "https://twin.api/v1", apiKey: "secret-a", model: "m" },
      { id: "twin-b", baseUrl: "https://twin.api/v1", apiKey: "secret-a", model: "m" },
    ];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => twins,
      probeAccount: legReturning({ kind: "ok" }, 4),
      writeCeilings: async (entries) => {
        written.push(entries);
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    // write-before-gate: BOTH readings landed before the gate fired
    assert.deepEqual(written[0], { "twin-a": 4, "twin-b": 4, probedAt: 1_700_000_000 });
    const lines = errors.mock.calls.map((call) => call.arguments.join(" "));
    const duplicate = lines.find((line) => line.includes("duplicate account tuple"));
    assert.ok(duplicate !== undefined);
    assert.match(duplicate, /account 1 \[twin-a\]/);
    assert.match(duplicate, /account 2 \[twin-b\]/);
    assert.ok(!JSON.stringify(lines).includes("secret-a")); // never the apiKey
  });

  it("lands a hostile '__proto__' id as a real own key, counted and JSON-round-trippable", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const written: CeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [{ id: "__proto__", baseUrl: "https://proto.api/v1", apiKey: "k", model: "m" }],
      probeAccount: legReturning({ kind: "ok" }, 7),
      writeCeilings: async (entries) => {
        written.push(entries);
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    const record = written[0] as Record<string, number>;
    assert.ok(Object.hasOwn(record, "__proto__")); // own data property, not the prototype
    assert.equal(record["__proto__"], 7);
    const roundTripped = JSON.parse(JSON.stringify(record)) as Record<string, number>;
    assert.equal(roundTripped["__proto__"], 7); // survives the stringify/parse round trip
    const committed = logs.mock.calls
      .map((call) => call.arguments.join(" "))
      .find((line) => line.includes("committed"));
    assert.match(committed ?? "", /committed 1 ceiling\(s\)/); // the count includes the hostile key
  });

  it("carries id, 1-based number, baseUrl, and model in the dead-gate seat label", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      probeAccount: legReturning({ kind: "refused", status: 401 }, 4),
      writeCeilings: async () => {},
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    const lines = errors.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes("account 1 [probe-acct] ( https://probe.api/v1 , model model) — auth-dead: HTTP 401"),
      ),
    );
  });
});
```

#### 9. tests/probe-judge.test.ts — hunk 9: legReturning fixture label (Step 8 S2 applied)
**File**: tests/probe-judge.test.ts
**Changes**: MODIFY — the fake probeAccount's label mirrors the production id/model format (nothing asserts probe.label today; the fixture stops modeling a shape the code no longer emits).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
      label: `account ${index + 1} (${account.baseUrl})`,
```
**Replacement (newText):**
```ts
      label: `account ${index + 1} [${account.id}] (${account.baseUrl}, model ${account.model})`,
```

### Success Criteria:

#### Automated Verification:
- [x] `npx tsx --test tests/probe-judge.test.ts` exits 0 (write-before-gate and resolution-failure pins keep their contracts; new id-key-shape, duplicate-tuple, `__proto__` own-key/count/round-trip, and label pins)
- [x] `npx tsx --test tests/judge-ceilings.test.ts` exits 0 (the writer feeds the Phase 2 reader fixtures)

#### Manual Verification:
- [x] A probe run prints seat labels shaped like `account N [id] (baseUrl, model model)` and `probe: committed N ceiling(s) + probedAt to ...`

## Phase 4: Fixture sweep

### Overview
Add ids to every remaining typed literal and compiler-invisible env-JSON entry so the whole tree typechecks and every suite passes by fixture design. Depends on Phases 1-3.

### Changes Required:

#### 1. tests/judge-helpers.ts — hunks for singleAccount and fiveAccounts
**File**: tests/judge-helpers.ts
**Changes**: MODIFY — per-seat ids; no signature changes.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/** A healthy one-account pool for tests that never touch rotation. */
export const singleAccount: LlmAccount[] = [
  { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
];
```
**Replacement (newText):**
```ts
/** A healthy one-account pool for tests that never touch rotation. */
export const singleAccount: LlmAccount[] = [
  { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
];
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
export const fiveAccounts: LlmAccount[] = [
  { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
  { baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
  { baseUrl: "https://account-four.api/v1", apiKey: "key-4", model: "model-4" },
  { baseUrl: "https://account-five.api/v1", apiKey: "key-5", model: "model-5" },
];
```
**Replacement (newText):**
```ts
export const fiveAccounts: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
  { id: "acct-three", baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
  { id: "acct-four", baseUrl: "https://account-four.api/v1", apiKey: "key-4", model: "model-4" },
  { id: "acct-five", baseUrl: "https://account-five.api/v1", apiKey: "key-5", model: "model-5" },
];
```

#### 2. tests/judge.test.ts — hunks for the three late pools (parser region untouched)
**File**: tests/judge.test.ts
**Changes**: MODIFY — health-ledger, blocked-mask, and release-park pools gain per-seat ids (verifier-confirmed zero overlap with Phase 1's parser region).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
describe("health ledger stamps (the four branch sites)", () => {
  function twoAccounts(): LlmAccount[] {
    return [
      { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    ];
  }
```
**Replacement (newText):**
```ts
describe("health ledger stamps (the four branch sites)", () => {
  function twoAccounts(): LlmAccount[] {
    return [
      { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    ];
  }
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
describe("judgePosts blocked mask (availability pre-check refusals)", () => {
  function twoAccounts(): LlmAccount[] {
    return [
      { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    ];
  }

  function threeAccounts(): LlmAccount[] {
    return [
      { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
      { baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
    ];
  }
```
**Replacement (newText):**
```ts
describe("judgePosts blocked mask (availability pre-check refusals)", () => {
  function twoAccounts(): LlmAccount[] {
    return [
      { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    ];
  }

  function threeAccounts(): LlmAccount[] {
    return [
      { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
      { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
      { id: "acct-three", baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
    ];
  }
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
    const accounts: LlmAccount[] = [
      { baseUrl: "https://rate-limited.api/v1", apiKey: "k0", model: "m0" },
      { baseUrl: "https://healthy-one.api/v1", apiKey: "k1", model: "m1" },
      { baseUrl: "https://healthy-two.api/v1", apiKey: "k2", model: "m2" },
    ];
```
**Replacement (newText):**
```ts
    const accounts: LlmAccount[] = [
      { id: "rate-limited", baseUrl: "https://rate-limited.api/v1", apiKey: "k0", model: "m0" },
      { id: "healthy-one", baseUrl: "https://healthy-one.api/v1", apiKey: "k1", model: "m1" },
      { id: "healthy-two", baseUrl: "https://healthy-two.api/v1", apiKey: "k2", model: "m2" },
    ];
```

#### 3. tests/judge-rotation.test.ts — both pool functions (doc comments kept)
**File**: tests/judge-rotation.test.ts
**Changes**: MODIFY — per-seat ids.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/** Two-account pool with distinct hosts — tests branch on URL, never call order. */
function twoAccounts(): LlmAccount[] {
  return [
    { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
  ];
}

/** Three-account pool — the scan-dedup test needs a third rung so a vacuous
 * scan (which cascades the pool through one worker) is exposed. */
function threeAccounts(): LlmAccount[] {
  return [
    { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    { baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
  ];
}
```
**Replacement (newText):**
```ts
/** Two-account pool with distinct hosts — tests branch on URL, never call order. */
function twoAccounts(): LlmAccount[] {
  return [
    { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
  ];
}

/** Three-account pool — the scan-dedup test needs a third rung so a vacuous
 * scan (which cascades the pool through one worker) is exposed. */
function threeAccounts(): LlmAccount[] {
  return [
    { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
    { id: "acct-three", baseUrl: "https://account-three.api/v1", apiKey: "key-3", model: "model-3" },
  ];
}
```

#### 4. tests/judge-health.test.ts — ACCOUNTS + twin fixture (health keys stay baseUrl, D11)
**File**: tests/judge-health.test.ts
**Changes**: MODIFY — ids added; the twin it() title is byte-identical; the marks key stays the baseUrl.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/** Two accounts with distinct hosts — the capped/streak cases need both. */
const ACCOUNTS: LlmAccount[] = [
  { baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
];
```
**Replacement (newText):**
```ts
/** Two accounts with distinct hosts — the capped/streak cases need both. */
const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
];
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  it("gives twin accounts sharing one baseUrl the same streak silently", () => {
    const twins: LlmAccount[] = [
      { baseUrl: "https://twin.api/v1", apiKey: "key-a", model: "model-a" },
      { baseUrl: "https://twin.api/v1", apiKey: "key-b", model: "model-b" },
    ];
```
**Replacement (newText):**
```ts
  it("gives twin accounts sharing one baseUrl the same streak silently", () => {
    const twins: LlmAccount[] = [
      { id: "twin-a", baseUrl: "https://twin.api/v1", apiKey: "key-a", model: "model-a" },
      { id: "twin-b", baseUrl: "https://twin.api/v1", apiKey: "key-b", model: "model-b" },
    ];
```

#### 5. tests/judge-shared.test.ts — the four-seat pool
**File**: tests/judge-shared.test.ts
**Changes**: MODIFY — per-seat ids.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
const ACCOUNTS: LlmAccount[] = [
  { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  { baseUrl: "https://four.api/v1", apiKey: "k4", model: "m4" },
];
```
**Replacement (newText):**
```ts
const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  { id: "acct-four", baseUrl: "https://four.api/v1", apiKey: "k4", model: "m4" },
];
```

#### 6. tests/index-health.test.ts — BASE_ENV entry + THREE_ACCOUNT_ENV and its typed pool
**File**: tests/index-health.test.ts
**Changes**: MODIFY — ids in both the JSON strings and the typed pool (compiler-invisible JSON gains runtime parseability).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```
**Replacement (newText):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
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
```
**Replacement (newText):**
```ts
const THREE_ACCOUNT_ENV: Record<string, string | undefined> = {
  ...BASE_ENV,
  LLM_ACCOUNTS: JSON.stringify([
    { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
    { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
    { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  ]),
};

const threeAccounts: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
];
```

#### 7. tests/index.test.ts — BASE_ENV entry + the underscore-prefixed three-account pair
**File**: tests/index.test.ts
**Changes**: MODIFY — ids in both the JSON strings and the typed pool (names keep their leading underscores, verifier-verified).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```
**Replacement (newText):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
const _THREE_ACCOUNT_ENV: Record<string, string | undefined> = {
  ...BASE_ENV,
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
    { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
    { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  ]),
};

const _threeAccounts: LlmAccount[] = [
  { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
];
```
**Replacement (newText):**
```ts
const _THREE_ACCOUNT_ENV: Record<string, string | undefined> = {
  ...BASE_ENV,
  LLM_ACCOUNTS: JSON.stringify([
    { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
    { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
    { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  ]),
};

const _threeAccounts: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
];
```

#### 8. tests/judge-availability.test.ts — URL-normalization pool (full-endpoint baseUrl preserved)
**File**: tests/judge-availability.test.ts
**Changes**: MODIFY — ids only; the second baseUrl stays the full chat/completions endpoint (that is the pin).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
    const accounts: LlmAccount[] = [
      { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
      { baseUrl: "https://two.api/v1/chat/completions", apiKey: "k2", model: "m2" },
    ];
```
**Replacement (newText):**
```ts
    const accounts: LlmAccount[] = [
      { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
      { id: "acct-two", baseUrl: "https://two.api/v1/chat/completions", apiKey: "k2", model: "m2" },
    ];
```

#### 9. tests/judge-exhaustion.test.ts — ACCOUNTS
**File**: tests/judge-exhaustion.test.ts
**Changes**: MODIFY — per-seat ids.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
const ACCOUNTS: LlmAccount[] = [
  { baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
];
```
**Replacement (newText):**
```ts
const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
];
```

#### 10. tests/judge-ramp.test.ts — inferred ACCOUNT literal
**File**: tests/judge-ramp.test.ts
**Changes**: MODIFY — id field added; NO type annotation or import (inference covers the required field).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
const ACCOUNT = { baseUrl: "https://one.api/v1", apiKey: "k", model: "m" };
```
**Replacement (newText):**
```ts
const ACCOUNT = { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k", model: "m" };
```

#### 11. tests/index-glints.test.ts — BASE_ENV entry
**File**: tests/index-glints.test.ts
**Changes**: MODIFY — the JSON entry gains an id (runtime-parseable).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```
**Replacement (newText):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```

#### 12. tests/index-notify.test.ts — BASE_ENV entry
**File**: tests/index-notify.test.ts
**Changes**: MODIFY — the JSON entry gains an id (runtime-parseable).

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```
**Replacement (newText):**
```ts
  LLM_ACCOUNTS: JSON.stringify([
    { id: "mock-single", baseUrl: "https://mock.api/v1", apiKey: "test-key", model: "test-model" },
  ]),
```

### Success Criteria:

#### Automated Verification:
- [x] `npx tsx --test tests/judge.test.ts tests/judge-rotation.test.ts tests/judge-health.test.ts tests/judge-shared.test.ts tests/index-health.test.ts tests/index.test.ts tests/judge-availability.test.ts tests/judge-exhaustion.test.ts tests/judge-ramp.test.ts tests/index-glints.test.ts tests/index-notify.test.ts` exits 0 (scoped to this phase's 12 swept files; the repo-wide `npm test` baseline is the terminal phase's gate)

#### Manual Verification:
- [x] Spot-check `tests/judge-helpers.ts`: `fiveAccounts` carries five distinct per-seat ids (distinctness holds by fixture design)

## Phase 5: Docs and gates

### Overview
Point every doc site at the id-keyed shape and run the full project gate chain. Terminal phase; depends on Phase 4.

### Changes Required:

#### 1. src/config.ts — HUNK 1: JUDGE_CEILINGS_PATH doctrine
**File**: src/config.ts
**Changes**: MODIFY — the doctrine describes the id-keyed map and the parser reserve.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
/**
 * Probe-measured per-account judge ceilings (single-writer doctrine, the
 * LINKEDIN_PAYLOAD_PATH shape): the probe job is the ONLY writer — it
 * commits live-only readings before its dead-account gate — and the watch
 * run is the only reader (src/judge-ceilings.ts). A flat {baseUrl: ceiling}
 * map plus a `probedAt` epoch-seconds stamp: the probe runs dispatch-only,
 * so readings legitimately age for days, and the 429 rotation remains the
 * correctness net (a stale optimistic ceiling costs throughput, never
 * correctness). The watch.yml Freshness gate (8h) reads `probedAt` with
 * `jq -r '.probedAt // 0'`; the resolver skips the key when matching
 * accounts. A missing entry floors that account at ceiling 1 with one
 * warning; the file never fails a run (src/judge-ceilings.ts).
 */
```
**Replacement (newText):**
```ts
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
```

#### 2. README.md — HUNK 2: local-run example (line 33)
**File**: README.md
**Changes**: MODIFY — the example secret gains the id field.

**Anchor (oldText — replace verbatim; matches exactly once):**
```bash
   export LLM_ACCOUNTS='[{"baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]'
```
**Replacement (newText):**
```bash
   export LLM_ACCOUNTS='[{"id":"my-account-1","baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]'
```

#### 3. README.md — HUNK 3: hosted-setup table row (line 58)
**File**: README.md
**Changes**: MODIFY — the table example gains the id field.

**Anchor (oldText — replace verbatim; matches exactly once):**
```md
| `LLM_ACCOUNTS` | `[{"baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]` | Judge account pool. See Judge pool below. |
```
**Replacement (newText):**
```md
| `LLM_ACCOUNTS` | `[{"id":"my-account-1","baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]` | Judge account pool. See Judge pool below. |
```

#### 4. .rpiv/guidance/src/architecture.md — HUNK 4: rotation doctrine (lines 96-99)
**File**: .rpiv/guidance/src/architecture.md
**Changes**: MODIFY — the warning description carries the D6 field list.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
// Pool width = Σ per-account ceilings (a health-capped account counts 1 until its probe rejoins it). The
// ceilings come from state/judge-ceilings.json — the committed, degrade-everything reader (src/judge-ceilings.ts
// loadAccountCeilings: absent/malformed floors every account at ceiling 1 with one warning naming the baseUrl;
// it never fails a run, and it skips the probedAt freshness key).
```
**Replacement (newText):**
```ts
// Pool width = Σ per-account ceilings (a health-capped account counts 1 until its probe rejoins it). The
// ceilings come from state/judge-ceilings.json — the committed, degrade-everything reader (src/judge-ceilings.ts
// loadAccountCeilings: absent/malformed floors every account at ceiling 1 with one warning naming the account
// id, its 1-based index, baseUrl, and model; it never fails a run, and it skips the probedAt freshness key).
```

#### 5. .rpiv/guidance/src/architecture.md — HUNK 5: Adding-an-LLM-Account steps 1-2 (lines 287-288)
**File**: .rpiv/guidance/src/architecture.md
**Changes**: MODIFY — the secret shape gains id and the parser id rules; steps 3-4 follow unchanged.

**Anchor (oldText — replace verbatim; matches exactly once):**
```md
1. Edit the `LLM_ACCOUNTS` GitHub secret: JSON array of `{baseUrl, apiKey, model}` — the dispatch dial starts each call at the next account, so pool order is a starting seat, not a trial order
2. No code change: `parseLlmAccounts` validates shape fail-visibly (`LLM_ACCOUNTS[i].<field>` in the error); rotation picks the pool up automatically; a new account without a committed reading is capped at ceiling 1 until the next probe
```
**Replacement (newText):**
```md
1. Edit the `LLM_ACCOUNTS` GitHub secret: JSON array of `{id, baseUrl, apiKey, model}` — `id` is the account's stable label and the committed ceilings-file key (non-empty, unique after trimming, never the reserved literal `probedAt`); the dispatch dial starts each call at the next account, so pool order is a starting seat, not a trial order
2. No code change: `parseLlmAccounts` validates shape fail-visibly (`LLM_ACCOUNTS[i].<field>` in the error, including the id rules); rotation picks the pool up automatically; a new account without a committed reading is capped at ceiling 1 until the next probe
```

#### 6. .rpiv/guidance/scripts/architecture.md — HUNK 6: probe snippet label example (lines 93-95)
**File**: .rpiv/guidance/scripts/architecture.md
**Changes**: MODIFY — the label example carries id and model; the stale line citation drops to the file name.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
  /* per account: a `probe: === ${label} ===` header, the ramp lines `${label} ramp L${level}`, then
     probe: account N (<baseUrl>) — minimal=ok bulk=ok bulkAgain=ok ceiling=8     (probe-judge.ts:166) */
```
**Replacement (newText):**
```ts
  /* per account: a `probe: === ${label} ===` header, the ramp lines `${label} ramp L${level}`, then
     probe: account N [id] (<baseUrl>, model <model>) — minimal=ok bulk=ok bulkAgain=ok ceiling=8     (probe-judge.ts) */
```

#### 7. .rpiv/guidance/scripts/architecture.md — HUNK 7: probe snippet file-key lines (lines 100-101)
**File**: .rpiv/guidance/scripts/architecture.md
**Changes**: MODIFY — the sketch becomes self-coherent: ceilingPairs declared, populated, and rebuilt through Object.fromEntries; the sketch's later `ceilings.probedAt` / `writeCeilingsAtomic(ceilings, …)` lines bind to the new declaration.

**Anchor (oldText — replace verbatim; matches exactly once):**
```ts
// per account, after the ramp: the file key is the trimmed baseUrl (resolveCeilings trims both sides)
ceilings[account.baseUrl.trim()] = ceiling;
```
**Replacement (newText — an explicitly labeled flow: every statement is a comment naming its exact placement; the sketch's own `return RAMP_MAX` above is top-level, so no fake loop-scope code is emitted):**
```ts
// per account, INSIDE the settled-results loop above: collect one pair per seat —
//   ceilingPairs.push([account.id, ceiling]);
// after the loop, BEFORE the freshness stamp: build the whole record —
//   const ceilings: Record<string, number> = Object.fromEntries(ceilingPairs);
// the file key is the account id (the parser trims + de-duplicates ids; resolveCeilings trims both sides);
// an exotic id like "__proto__" still lands as a real own key (a plain-object assignment would drop it)
```

#### 8. .rpiv/guidance/scripts/architecture.md — HUNK 8: Running-the-Judge-Probe list (lines 172-177)
**File**: .rpiv/guidance/scripts/architecture.md
**Changes**: MODIFY — steps 1/4/5 carry the shape, label, and warning-field updates; steps 2/3/6 byte-identical.

**Anchor (oldText — replace verbatim; matches exactly once):**
```md
1. Env: `LLM_ACCOUNTS` = JSON array of `{baseUrl, apiKey, model}` (every account is walked; each must pass)
2. Run: Actions → watch → Run workflow (dispatch runs the probe job; check `force` to re-probe inside the 8-hour window), or locally `npx tsx scripts/probe-judge.ts` from the repo root (it loads `watcher.config.json` at startup)
3. It measures per account: a minimal call, a 10-post bulk call twice (variance; production `buildBulkMessages` + real keywords + reasoningEffort), then the doubling ramp 2→32 (~6–62 calls, stopping at the first refused level) — all accounts are probed concurrently, so wall time is the slowest account, and every ramp line carries the account label
4. Read each account's output: a `probe: === account N (<baseUrl>) ===` header, the ramp lines, then the summary `probe: account N (<baseUrl>) — minimal=ok bulk=ok bulkAgain=ok ceiling=N` — no floor; a failed, auth-dead (401/403), or broken-ramp (ceiling 0) account exits 1 under `probe: DEAD account(s) — failing the gating probe:`; 429-refused legs are busy, not dead; exit 0 ends with `probe: all accounts verified — gating probe passed`
5. Apply: nothing to paste — the probe writes `state/judge-ceilings.json` (whole file + `probedAt`, before the gate; it logs `probe: committed N ceiling(s) + probedAt to …`) and the Commit ceilings step pushes it; a missing entry floors that account at ceiling 1 with one warning
6. Semantics downstream: `resolveCeilings` trims both sides when matching keys; a red-gate probe skips the commit, so the file keeps the last green reading; the file never fails a run
```
**Replacement (newText):**
```md
1. Env: `LLM_ACCOUNTS` = JSON array of `{id, baseUrl, apiKey, model}` (every account is walked; each must pass)
2. Run: Actions → watch → Run workflow (dispatch runs the probe job; check `force` to re-probe inside the 8-hour window), or locally `npx tsx scripts/probe-judge.ts` from the repo root (it loads `watcher.config.json` at startup)
3. It measures per account: a minimal call, a 10-post bulk call twice (variance; production `buildBulkMessages` + real keywords + reasoningEffort), then the doubling ramp 2→32 (~6–62 calls, stopping at the first refused level) — all accounts are probed concurrently, so wall time is the slowest account, and every ramp line carries the account label
4. Read each account's output: a `probe: === account N [id] (<baseUrl>, model <model>) ===` header, the ramp lines, then the summary `probe: account N [id] (<baseUrl>, model <model>) — minimal=ok bulk=ok bulkAgain=ok ceiling=N` — no floor; a failed, auth-dead (401/403), or broken-ramp (ceiling 0) account exits 1 under `probe: DEAD account(s) — failing the gating probe:`; 429-refused legs are busy, not dead; exit 0 ends with `probe: all accounts verified — gating probe passed`
5. Apply: nothing to paste — the probe writes `state/judge-ceilings.json` (whole file + `probedAt`, before the gate; it logs `probe: committed N ceiling(s) + probedAt to …`) and the Commit ceilings step pushes it; a missing entry floors that account at ceiling 1 with one warning naming its id, 1-based index, baseUrl, and model
6. Semantics downstream: `resolveCeilings` trims both sides when matching keys; a red-gate probe skips the commit, so the file keeps the last green reading; the file never fails a run
```

#### 9. .rpiv/guidance/.github/workflows/architecture.md — HUNK 9: sync point (line 10)
**File**: .rpiv/guidance/.github/workflows/architecture.md
**Changes**: MODIFY — the ceilings sync point names account ids; the twin-share claim reverses.

**Anchor (oldText — replace verbatim; matches exactly once):**
```md
- `state/judge-ceilings.json` keys ↔ the pool's trimmed `baseUrl`s (`resolveCeilings` trims both sides; twin accounts sharing one baseUrl share one reading)
```
**Replacement (newText):**
```md
- `state/judge-ceilings.json` keys ↔ the pool's account `id`s (`parseLlmAccounts` trims and de-duplicates ids; `resolveCeilings` trims both sides; twins on one baseUrl no longer share a reading)
```

### Success Criteria:

#### Automated Verification:
- [x] `npm run typecheck` exits 0 (whole-plan gate; this terminal phase owns it)
- [x] `npm run lint` exits 0
- [x] `npm test` exits 0
- [x] `npm run knip` exits 0
- [x] `npm run check-circular` exits 0
- [x] `npm run check-deps` exits 0

#### Manual Verification:
- [x] Portable stale-shape scan (no grep; node runs identically on Windows): `node -e "const fs=require('fs');const files=['src/config.ts','README.md','.rpiv/guidance/src/architecture.md','.rpiv/guidance/scripts/architecture.md','.rpiv/guidance/.github/workflows/architecture.md'];const hits=files.filter((f)=>/baseUrl: ceiling|trimmed baseUrl/.test(fs.readFileSync(f,'utf8')));console.log(hits.length?'STALE: '+hits.join(','):'clean');process.exit(hits.length?1:0)"` exits 0
- [ ] Rollout: add one unique id to each of the 7 secret entries; dispatch the probe job with force=true; the committed-count log states 7; `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds; the next watch run shows zero missing-ceiling warnings

## Ordering Constraints

- Phase 1 is the foundation: the required field breaks every typed literal, so it lands first.
- Phase 2 (reader) and Phase 3 (writer) both depend only on Phase 1 and share no files — they can run in parallel.
- Phase 4 depends on 1-3 (the field must exist and the suites it joins must be settled).
- Phase 5 is terminal: the full gate chain (typecheck over src+tests+scripts) only passes after the Phase 4 sweep, so whole-repo gates live here, not in earlier phases.
- Per-phase Automated Verification is scoped to that phase's own test files (read-only, no wider writes); the terminal phase owns the whole-plan gates for `validate`.

## Verification Notes

- Full chain exits 0: `npm run typecheck && npm run lint && npm test && npm run knip && npm run check-circular && npm run check-deps` (terminal phase).
- Seven-seat fixture with fake ids resolves seats 0-6 with seven distinct ceilings and zero warnings.
- Old-format fixture (baseUrl keys only) resolves every seat at ceiling 1 with exactly one warning per seat — no fallback.
- Missing, blank, duplicate (incl. post-trim " a "/" a "), and `probedAt` (incl. padded " probedAt ") ids throw with `LLM_ACCOUNTS[i].id` in the message.
- Duplicate-tuple fixture: probe writes both readings, then returns 1 naming the duplicate seats — tuple values never printed (apiKey safety).
- Written fixture contains no fake apiKey substring and contains `probedAt`.
- Reordering the secret leaves each id with its own ceiling.
- `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds (gate unchanged).
- `__proto__` pins: written record has own key (`Object.hasOwn`), committed count includes it, JSON round-trip preserves it, reader resolves it. Test expectation literals use computed `['__proto__']:` keys (literal quoted/unquoted forms set the prototype instead).
- Probe log states the distinct id count excluding `probedAt` (FR-10).
- Manual: add one unique id per secret entry; dispatch probe with force=true; committed count 7; next watch run shows zero missing-ceiling warnings.

## Performance Considerations

- No probe ramp, concurrency, or width change: measurement is already per seat; only the file key derivation changes.
- Parser duplicate detection is one Set over pool size; reader lookup is one Map get per seat. Both O(n), n = pool size (7).

## Migration Notes

- Deploy code first, then add ids to the LLM_ACCOUNTS secret (7 entries), then dispatch the probe job with force=true. A missing id fails visibly at parse (`src/index.ts:362`, `scripts/probe-judge.ts:206-212`) — never silently.
- Until the first green id-keyed probe commits, every seat floors at ceiling 1 with one warning per seat (FR-8/D7 accepted window). The legacy `probedAt` stamp keeps the freshness gate readable; `force=true` skips the stale-window risk (D8).
- The first green probe rewrites the file wholesale (live-only, no merge) — no hand edit, no migration script.
- Rollback = revert the code commit; the committed id-keyed file floors every seat at 1 with warnings (visible, never fatal) until the next probe on reverted code restores baseUrl keys.

## Pattern References

- Sole-constructor validation: `src/judge.ts:68-104` (one parser gate feeds probe + watch).
- Degrade-never-throws reader: `src/judge-ceilings.ts:52-83`, `:86-121`.
- Write-before-gate probe persistence: `scripts/probe-judge.ts:245-266` (pinned `tests/probe-judge.test.ts:96`).
- Trim both sides of a file key: `src/judge.ts:102`, `src/judge-ceilings.ts:65`.
- Offline probe deps seam: `scripts/probe-judge.ts:178-204`; pure resolver returning warnings: `src/judge-ceilings.ts:56`.

## Developer Context

- Step 4 Q (ID contract): "The parser would accept any non-empty trimmed id, but the writer uses a normal {}. Assigning ceilings['__proto__'] invokes the inherited setter — undercount + silent floor-1. Which id contract?" → **"Free-form + fromEntries"** (developer picked the recommended option).
- Developer directives (2026-12-16, pre-Phase-1): labels carry id+number+baseUrl+model; pin exact warning text with 1-based index; rollout uses force=true; add __proto__ test pins; sweep the guidance trio + README examples. All recorded as D5, D6, D8, D9, D10.
- Research checkpoint inherited decisions: parser reserves trimmed `probedAt` (clarification 1); duplicate exact tuple fails after the write (clarification 2); health stays by baseUrl; no fallback for old keys. Inherited from `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` Developer Context (discover D1-D9 answered there; never re-asked).
- Design summary + 5-slice decomposition approved via ask_user_question (Design: Proceed; Slices: Approve).
- Micro-checkpoint correction (2026-12-16): the developer overruled a slice-verifier OK on the Phase 5 HUNK 7 sketch — the declare-and-rebuild form placed `ceilingPairs.push` after `return RAMP_MAX`, outside any loop (unreachable, `account`/`ceiling` out of scope). Lesson recorded: sketch snippets in guidance docs must carry explicit placement labels; verifier OKs on prose-style hunks need placement scrutiny. Phase 4's repo-wide `npm test` AV line was likewise moved to the terminal phase (Blueprint write-scope/baseline rule).

## Plan History

- Phase 1: Type and parser — approved as generated
- Phase 2: Reader rekey — approved as generated; revised post-approval (2026-12-16): the bundled src fence split into three per-anchor Anchor/Replacement hunks for direct implement applicability (no code change); test subsection renumbered to #### 4.
- Phase 3: Writer rekey — approved as generated; revised during verification: duplicate-tuple key JSON-encoded (collision-free), message corrected (entries already carry distinct ids), hunk 4 span starts at the :224 declaration (verifier VIOLATION fixed and re-verified 3x OK); Step 8 S2 applied: hunk 9 rekeys legReturning's fixture label
- Phase 4: Fixture sweep — approved as generated; item 10 reconciled pre-approval (no type annotation — verifier finding, artifact prose updated to match H16)
- Phase 5: Docs and gates — approved as generated; HUNK 7 revised twice pre-approval: (1) declare-and-rebuild version rejected by the developer as unreachable sketch code (the push sat after `return RAMP_MAX`, outside any loop — the focused verifier's OK there was a false positive), (2) final form is an explicitly labeled all-comment flow marking exact placement (inside the settled-results loop / after the loop before the freshness stamp); Phase 4 `npm test` moved to the terminal phase per the Blueprint baseline rule (Phase 4 AV scoped to its 12 swept files)

## Plan Review (Step 8)

_Independent post-finalization review by artifact-code-reviewer and artifact-coverage-reviewer subagents. Findings triaged at Step 9. Coverage review returned zero findings — every Verification Notes entry, Migration Note, Pattern Reference, and Decision D1-D12 verified as HIT in criteria or code mirrors._

| source | plan-loc | codebase-loc | severity | dimension | finding | recommendation | resolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| code | Phase 2 §3 (judge-ceilings.ts) | <n/a> | suggestion | actionability | Hunk 3's replacement pins the D6 warning as `[${key}]` (the trimmed id) while decision D6 quotes the exact text as `[${account.id}]` — identical only because the parser pre-trims, so the pinned text is not single-source | Align D6's quoted literal to the fence's `[${key}]` form (or add a note that key = account.id.trim()) | applied: D6 prose aligned to the fence literal [${key}] with the key = account.id.trim() note — pinned text now single-source |
| code | Phase 3 (tests/probe-judge.test.ts) | tests/probe-judge.test.ts:48 | suggestion | codebase-fit | No hunk rekeys `legReturning`'s fixture label, which still builds the retired format `account ${index + 1} (${account.baseUrl})` while Phase 3 §3 changes production `probeAccount` (`scripts/probe-judge.ts:129`) to the id/model format — no assertion reads `probe.label`, so the suite stays green but the fixture models a shape the code no longer emits | Extend `legReturning`'s label to `account ${index + 1} [${account.id}] (${account.baseUrl}, model ${account.model})` in the same slice | applied: Phase 3 hunk 9 added — legReturning label extended to the id/model format |

## References

- `.rpiv/artifacts/solutions/2026-12-16_12-20-39_judge-ceilings-per-account.md` — governing solutions artifact (Option 1 selected; fit grid fresh-verified)
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` — research with checkpoint clarifications
- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` — FRD (FR-1..11, D1..D9)
- `src/judge-account.ts:1-14`, `src/judge.ts:62-107`, `src/judge-ceilings.ts:1-145`, `scripts/probe-judge.ts:27-273`, `.github/workflows/watch.yml:59-116`, `src/config.ts:100-109`
