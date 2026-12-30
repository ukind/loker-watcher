---
date: 2026-12-16T12:20:39+0700
author: Yogiswara Utama
commit: 022a96fe
branch: ukind/feature/fix-LLM-ceiiling
repository: feature-fix-LLM-ceiiling
topic: "Per-account judge ceilings"
confidence: high
complexity: medium
status: ready
verdict: pass
tags: [solutions, judge-ceilings, probe-judge, llm-account]
last_updated: 2026-12-16T12:20:39+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Per-account judge ceilings

**Date**: 2026-12-16T12:20:39+0700
**Author**: Yogiswara Utama
**Commit**: 022a96fe
**Branch**: ukind/feature/fix-LLM-ceiiling
**Repository**: feature-fix-LLM-ceiiling

## Research Question

The probe must commit one ceiling for each distinct LLM account, and the watch run must apply that ceiling to that account only. Today the probe writes one entry per trimmed baseUrl and the reader matches by trimmed baseUrl, so the operator's 7 accounts on 3 baseUrls collapse to 3 committed ceiling keys. Which identity shape gives one stable key per account, with no credential material in the committed file?

Governing inputs, read in full before any candidate was scored:

- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` (FRD: FR-1 to FR-11, decisions D1 to D9, acceptance criteria)
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` (secondary research; every load-bearing line re-verified against current source during fit scoring)

## Summary
**Problem**: Ceilings are keyed by trimmed baseUrl at the only writer (`scripts/probe-judge.ts:238`) and the only reader lookup (`src/judge-ceilings.ts:71`). Twins on one baseUrl share one reading, last write wins, and pool width sums the collapsed values once per twin seat.
**Recommended**: Required `id` field - one stable, unique, operator-supplied label per `LLM_ACCOUNTS` entry; the parser validates it and reserves `probedAt`; the probe writes and the reader resolves by `id`; the file shape stays `Record<string, number>` plus `probedAt`.
**Effort**: Medium (~0.5-1 day of code and test work; the operator secret edit and the first green dispatch probe are separate manual steps)
**Confidence**: High

## Problem Statement

**Requirements:**

- FR-1: The probe writes one entry for each distinct account identity.
- FR-2: Each `LLM_ACCOUNTS` entry carries one required non-empty `id` string.
- FR-3: `parseLlmAccounts` rejects a missing, blank, or duplicate `id` with an error naming `LLM_ACCOUNTS` and the entry index.
- FR-4: The committed file holds one `id` key per account plus `probedAt`, and no raw apiKey value.
- FR-5: The reader resolves each account seat by its account `id`.
- FR-6: A missing or unusable entry floors that seat at ceiling 1 with one warning.
- FR-7: That warning names account `id`, account index, baseUrl, and model. It never names the apiKey.
- FR-8: Old baseUrl keys never match an `id` key. No fallback applies.
- FR-9: The probe exits 1 and names the duplicate when two entries share baseUrl, model, and apiKey.
- FR-10: The probe log states the distinct `id` count written, excluding `probedAt`.
- FR-11: The top-level `probedAt` key keeps epoch seconds for the freshness gate.

**Constraints:**

- Hard: no raw apiKey in `state/judge-ceilings.json`, in logs, or in warnings (FRD non-goal, D3). No ceiling values move into the secret (identity and credentials only).
- Hard: `src/judge-ceilings.ts:33` keeps the `Record<string, number>` file type. Only key derivation changes.
- Hard: the `probedAt` jq read at `.github/workflows/watch.yml:67` keeps the same top-level key.
- Hard: the probe keeps its write-before-gate order. Live-only whole-file write at `scripts/probe-judge.ts:257` (verified fresh) precedes the dead gate return at `scripts/probe-judge.ts:261-266`.
- Hard: repo rules - Node >= 22, ESM, strict TypeScript, `node:` imports, no new runtime dependency, atomic state writes.
- Hard (research checkpoint, clarification 1): the trimmed literal `probedAt` is not a legal `id`. The parser reserves it (see Integration-risk in the fit grid).
- Hard (research checkpoint, clarification 2): a duplicate exact tuple fails the probe after readings are written, then exit 1 naming the duplicate pair. A red run commits nothing.
- Scope freeze: health marks stay keyed by baseUrl (`src/judge-health.ts:118` read, `:254-266` write). Only the ceilings file changes keys. Rotation, cooldown waits, and park policy do not change.

**Success criteria:**

- A seven-seat fixture with fake ids and the current tuple pattern resolves seats 0 to 6 with seven distinct ceilings and zero warnings.
- An old-format fixture with baseUrl keys only resolves every seat at ceiling 1 with one warning per seat.
- Missing, blank, duplicate, and `probedAt` ids make `parseLlmAccounts` throw with `LLM_ACCOUNTS[i].id` in the message.
- A duplicate-tuple fixture makes the probe return exit 1 and name the duplicate identity, after the write.
- A written fixture file contains no fake apiKey substring and contains `probedAt`.
- Reordering the secret entries leaves each `id` with its own ceiling.
- `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds.
- `npm run typecheck && npm run lint && npm test && npm run knip && npm run check-circular && npm run check-deps` exits 0.
- The next green Actions probe job log states the committed count 7 for the current secret.

## Current State

**Existing implementation:**

- `LlmAccount` is a zero-import leaf interface: doctrine at `src/judge-account.ts:1-7`, fields `baseUrl`, `apiKey`, `model` at `src/judge-account.ts:10-14` (fresh-verified by the fit analyzer). A plain `id: string` addition keeps the leaf import-free, so the circular-import gate (`madge --circular`, `package.json` check-circular) stays at zero cycles.
- `parseLlmAccounts` at `src/judge.ts:68` is the sole production constructor. Fresh read: per-entry `read()` helper at `src/judge.ts:97-102` rejects a non-string or blank-after-trim value and returns the trimmed string (`src/judge.ts:102`); the sole push is at `src/judge.ts:104`. The object-shape error at `src/judge.ts:93` hard-codes the three-field list. `resolveJudgeConfig` at `src/judge.ts:151` is a pure delegate. Both entry points share this one gate: watch at `src/index.ts:362`, probe default at `scripts/probe-judge.ts:202` with the catch at `:206-212` returning 1 before any probing or writing.
- The collapse sits at exactly two key derivations. Writer: `ceilings[account.baseUrl.trim()] = ceiling` at `scripts/probe-judge.ts:238` (fresh-verified), inside the settled-results loop; the comment at `:235-237` states the last-write-wins doctrine. Reader: file keys stored trimmed at `src/judge-ceilings.ts:65` (fresh-verified; see the correction note under Open Questions), account lookup key `account.baseUrl.trim()` at `src/judge-ceilings.ts:71` (fresh-verified).
- Reader contract: `CeilingsFile` is `Record<string, number>` at `src/judge-ceilings.ts:33`; the exact key `probedAt` is skipped before trimming at `src/judge-ceilings.ts:63` (fresh-verified); a miss floors the seat at 1 with exactly one warning at `src/judge-ceilings.ts:73-77` (fresh-verified). The resolver never throws; `loadAccountCeilings` prints each returned warning once.
- Probe write order (fresh-verified `scripts/probe-judge.ts:238-266`): stamp `ceilings.probedAt` at `:256`, whole-file write at `:257`, committed-count log (keys minus 1) at `:258-259`, dead gate at `:261-266`. The doctrine comment at `:245-255` pins live-only persistence before the dead gate; a red probe commits nothing because the Commit ceilings step at `.github/workflows/watch.yml:96-115` has no `always()` condition.
- Downstream of the resolver nothing keys by account fields: the seam returns an index-keyed `Map<number, number>` (`src/judge-ceilings.ts:36-37`), `src/index.ts:540-547` passes it to `judgePosts`, pool width sums it at `src/judge.ts:287-294`, and rotation enforces it per index at `src/judge-rotation.ts:208`. Identity matters only at the file boundary.
- Freshness gate: `.github/workflows/watch.yml:67` reads `jq -r '.probedAt // 0'`; the window is 28800 seconds at `:61`. File contract is documented at `src/config.ts:100-109` (single writer, flat map plus stamp).
- Health marks are a separate baseUrl-keyed system on both sides (`src/judge-health.ts:118`, `src/judge-health.ts:254-266`), with a twin-share pin at `tests/judge-health.test.ts:69`. Deliberately unchanged by this work.

**Relevant patterns:**

- Sole-constructor validation: one parser gate feeds both probe and watch - `src/judge.ts:68-104`, used by 2 entry points.
- Degrade-never-throws reader: pure resolver plus one-warning floor 1 - `src/judge-ceilings.ts:52-83`, `src/judge-ceilings.ts:86-121`.
- Write-before-gate probe: whole live-only file, then exit code - `scripts/probe-judge.ts:245-266`, pinned by `tests/probe-judge.test.ts:96`.
- Probe-measured committed data: ceilings plus `probedAt` ride as data, not env knobs - `state/judge-ceilings.json`, `src/config.ts:100-109`.
- Index-keyed in-memory maps: ceilings and health both resolve per seat index - `src/judge-ceilings.ts:36`, `src/judge-rotation.ts:80`.

**Integration points:**

- `src/judge-account.ts:10-14` - add required `id: string` to the leaf interface.
- `src/judge.ts:68-104` - read and trim `id`; reserve trimmed `probedAt`; reject duplicate `id` post-trim; update the field-list error at `:93` and the doc block at `:62-66`.
- `scripts/probe-judge.ts:238` - write `ceilings[account.id]`; labels carry `id`.
- `scripts/probe-judge.ts:256-266` - keep stamp, write, count; duplicate-tuple detection reports through the after-write gate that returns 1.
- `src/judge-ceilings.ts:71` - resolve by `account.id`; warning text names `id`, index, baseUrl, model.
- `src/judge-ceilings.ts:63-65` - `probedAt` skip and file-key trim stay unchanged.
- `.github/workflows/watch.yml:67` - no change; the gate keeps reading `probedAt`.
- Operator secret `LLM_ACCOUNTS` - add one unique `id` per entry (7 entries today). One edit feeds both jobs (`watch.yml:93` probe env, `:209` watch env).

## Solution Options

Checkpoint note: the confirmed candidate set held one candidate. Three identity shapes were screened out before fit dispatch because each violates a stated FRD rule; they are recorded here so the rejection stays auditable. They were not scored.

- Derived credential fingerprint (hash of account fields): rejected by D6. A hash of the apiKey in public git is a credential verifier; D3 and FR-4 forbid credential material in the committed file.
- Composite `baseUrl + model` key: rejected by the FRD seat table. Seats 2 and 3 share baseUrl and model and differ only by apiKey, so the composite key preserves the exact collapse at `scripts/probe-judge.ts:238` and `src/judge-ceilings.ts:71`.
- Positional index key: rejected by the acceptance criteria. Reordering the secret must leave each account with its own ceiling; an index key binds the ceiling to position, not to the account.

### Option 1: Required `id` field

**How it works:**
Add `id: string` to `LlmAccount` (`src/judge-account.ts:10-14`). `parseLlmAccounts` reads `id` through the existing trimmed `read()` helper (`src/judge.ts:97-102`), rejects the reserved trimmed literal `probedAt`, and rejects a duplicate `id` after trimming, with errors naming `LLM_ACCOUNTS[i].id`. The probe writer keys by `account.id` at `scripts/probe-judge.ts:238`; the reader keys by `account.id` at `src/judge-ceilings.ts:71` while file keys keep the existing trim at `src/judge-ceilings.ts:65`. The file shape, the `probedAt` stamp, the freshness gate, and every downstream index-keyed map stay unchanged. A duplicate exact tuple (baseUrl, apiKey, model) with distinct ids passes the parser, is written like every other reading, and then fails the probe after the write with exit 1 naming the duplicate.

**Pros:**

- One ceiling per account by construction: the key is unique per seat, so seats 2 and 3 (same baseUrl and model, different apiKey) and seats 4 to 7 (one baseUrl, one shared apiKey, four models) each carry their own entry in the committed file.
- Stable across secret reorder: the `id` travels with the entry, which satisfies the reorder acceptance criterion directly. Downstream maps stay index-keyed, so no rotation, width, or park code changes.
- No credential material in git: the `id` is a plain label. The committed file, logs, and warnings hold no apiKey and no credential-derived value (D3, FR-4, FR-7).
- Single validation site: the parser is the sole production constructor (`src/judge.ts:104`, fresh-verified) feeding both the probe (`scripts/probe-judge.ts:202`) and the watch run (`src/index.ts:362`). Missing, blank, duplicate, and reserved ids fail visibly before any probing or judging.
- Existing seams reused: trimmed-key matching already exists on both sides (`src/judge.ts:102`, `src/judge-ceilings.ts:65`); the whole-file write and dead gate already exist at `scripts/probe-judge.ts:256-266`; offline probe and resolver seams already exist for tests.

**Cons:**

- The operator must edit the `LLM_ACCOUNTS` secret once (add 7 ids) and dispatch a green probe before the watch run sees id keys. Until that first green rewrite, every seat floors at 1 with one warning per seat. Accepted by FR-8/D7 (no fallback), but it is a real one-time degraded window.
- A required field breaks every typed `LlmAccount` literal under strict typecheck: the fit analyzer counted 44 typed literals plus 1 inferred literal across 11 test files, and 12 valid env-JSON fixture entries in 5 files that fail only at runtime. Bounded and mechanical, but it is the bulk of the work.
- Health asymmetry persists on purpose: twins get distinct ceilings but one shared health streak, because health stays baseUrl-keyed (`src/judge-health.ts:118`, `:254-266`). This is a recorded scope boundary, not a defect introduced here.
- The `id` namespace gains one reserved literal (`probedAt`, trimmed). An operator who picks it gets a parse error naming `LLM_ACCOUNTS[i].id`; the rule is small but must be stated in the error and the docs.

**Complexity:** Medium (~0.5-1 day)
- Files to create: 0
- Files to modify: 3 production (`src/judge-account.ts`, `src/judge.ts`, `src/judge-ceilings.ts`), 1 script (`scripts/probe-judge.ts`), ~11 test files, ~7 doc/comment sites (~90 lines production and docs; test fixture sweep dominates)
- Risk level: Low for code (two key-derivation sites change); Medium for rollout sequencing (secret edit plus first green probe must land before the benefit appears, and the gap floors every seat at 1)

## Comparison

| Criteria | Option 1: Required `id` field |
|----------|------------------------------|
| Approach shape | Strong fit: mechanical rekey at 2 sites; parser owns identity validity |
| Precedent fit | Clear: sole-constructor parser, leaf type, index-keyed downstream all pre-exist |
| Integration risk | Clear with pinned rules: parser reserves `probedAt`; duplicate tuple writes, then exit 1 |
| Migration cost | Bounded: ~44 typed + 12 env fixture entries, ~7 doc sites, 1 secret edit, 1 forced first probe |
| Verification cost | Clear: exact, offline test deltas on existing seams; 6 project gates |

Fit filter: the candidate clears. No kept dimension surfaces a blocking concern once the two decided rules are pinned as requirements (see Recommendation). The analyzer's initial BLOCKING marks on integration-risk were a framing error: both items were already decided in the FRD and the research checkpoint. They are requirements of the design, not open questions, so they do not produce a no-fit verdict.

## Recommendation

**Selected:** Option 1 (Required `id` field)

**Rationale:**

- It is the only identity shape that satisfies FR-2, FR-4, FR-5, and the reorder acceptance criterion at once: a required, stable, unique label per entry, resolved identically by writer and reader, with no credential material (`src/judge.ts:68-104`, `scripts/probe-judge.ts:238`, `src/judge-ceilings.ts:71`).
- Precedent-fit is clear (analyzer Verdict 1): the leaf type at `src/judge-account.ts:1-14` takes a plain string field with zero import or cycle risk across its 9 type-only production importers, and the sole production constructor at `src/judge.ts:104` (fresh-verified) means one validation site covers both entry points. Downstream index-keyed maps (`src/judge-ceilings.ts:36`, `src/judge.ts:287-294`, `src/judge-rotation.ts:208`) need no change.
- Approach-shape is strong (orchestrator score): this is a mechanical rekey, not a new subsystem. Identity validity lives in the parser, key derivation changes at one writer line and one reader line, and the file shape, stamp, freshness gate, and degrade contract all survive untouched.
- Integration-risk is clear with the decided rules pinned (corrected analyzer Verdict 2): the parser rejects trimmed `id === "probedAt"` after `read("id")` returns (`src/judge.ts:97-102`), which closes the writer-overwrite at `scripts/probe-judge.ts:256` and the reader-skip at `src/judge-ceilings.ts:63` before either can occur; the duplicate-tuple rule writes then exits 1 (`scripts/probe-judge.ts:256-266`), matching FR-9, D8, and the write-before-gate doctrine at `:245-255`.
- Migration-cost is bounded (analyzer Verdict 3): ~44 typed literals plus 1 inferred literal in 11 test files, 12 valid env-JSON entries in 5 files invisible to the compiler, ~7 doc/comment sites, one secret edit, one forced first probe. Incumbent removal is 2 code sites plus 1 twin comment.
- Verification-cost is clear (analyzer Verdict 4): every test delta sits on existing offline seams (probe deps at `scripts/probe-judge.ts:178-204`, pure resolver at `src/judge-ceilings.ts:56`), and the 6 project gates cover the sweep (`package.json:11-18`).

**Why not alternatives:**

- Derived credential fingerprint: violates D6 and FR-4. An apiKey hash in a public committed file is a credential verifier, and the reader can never recompute it without the credential material the file must not carry.
- Composite `baseUrl + model` key: preserves the bug. FRD seats 2 and 3 differ only by apiKey, so the key still collapses them at `scripts/probe-judge.ts:238` and `src/judge-ceilings.ts:71`.
- Positional index key: violates the reorder acceptance criterion. A secret reorder would silently reassign ceilings to different accounts.

**Trade-offs:**

- Accepting a one-time degraded window (every seat floors at 1 with warnings until the first green probe commits id keys) for a permanent per-account identity with no fallback ambiguity (FR-8/D7).
- Accepting a one-time fixture sweep (~56 test entries) for a compile-visible required field that makes future identity mistakes fail at typecheck or parse time instead of silently sharing ceilings.
- Accepting the health asymmetry (distinct ceilings, shared health streak per baseUrl) for a scope that touches only the ceilings file, as frozen in the research checkpoint.

**Conditions that would change this recommendation:**

- If the operator cannot edit the secret to add ids, no candidate in the screened set is viable and the question must be re-scoped; padding the set with a non-compliant key would reintroduce the collapse.
- If shared health streaks for twins become unacceptable, health must move to `id` in a separate scope (reader `src/judge-health.ts:118`, writer `:254-266`, plus its twin pin). That is a new decision, not a blocker for ceilings.

**Implementation approach:**

1. Type and parser - add `id: string` at `src/judge-account.ts:10-14`; in `parseLlmAccounts` (`src/judge.ts:68-104`) read `id` via the trimmed `read()` helper, reserve trimmed `probedAt`, reject post-trim duplicate ids, and update the field-list error (`:93`) and doc block (`:62-66`). Errors name `LLM_ACCOUNTS[i].id` and never the value.
2. Writer rekey - at `scripts/probe-judge.ts:238` write `ceilings[account.id]`; carry `id` in probe labels; after collection, detect duplicate `(baseUrl, apiKey, model)` tuples and report them through the after-write gate so the run stamps (`:256`), writes (`:257`), logs the count (`:258-259`), then returns 1 naming the duplicate (`:261-266`).
3. Reader rekey - at `src/judge-ceilings.ts:71` resolve by `account.id` (trimmed, mirroring the file-side trim at `:65`); keep the `probedAt` skip at `:63`; warning text names `id`, index, baseUrl, and model, never the apiKey (FR-7).
4. Test sweep - update all typed and env-JSON fixtures with ids; reverse the twin-share pin; add the new pins listed under Testing Strategy.
5. Operator rollout - add one unique `id` to each of the 7 secret entries; dispatch the probe; confirm the log count is 7 and `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds; the green probe rewrites the file wholesale, ending the floor-1 gap.

**Integration points:**

- `src/judge-account.ts:10-14` - required `id` field on the leaf.
- `src/judge.ts:97-104` - `read("id")`, `probedAt` reserve, duplicate-`id` set, sole push gains `id`.
- `scripts/probe-judge.ts:238` - writer key becomes `account.id`.
- `scripts/probe-judge.ts:256-266` - stamp, write, count, then duplicate-tuple exit 1.
- `src/judge-ceilings.ts:71` - reader lookup key becomes `account.id`.
- `src/judge-ceilings.ts:75-77` - warning interpolates id, index, baseUrl, model.
- `state/judge-ceilings.json` - rewritten wholesale by the first green probe; no hand edit.

**Patterns to follow:**

- Sole-constructor validation: `src/judge.ts:68-104`.
- Degrade-never-throws reader with floor 1 plus one warning: `src/judge-ceilings.ts:52-83`.
- Write-before-gate probe persistence: `scripts/probe-judge.ts:245-266`.
- Trim both sides of a file key: `src/judge.ts:102` and `src/judge-ceilings.ts:65`.

**Risks:**

- `id === "probedAt"` overwrites at `scripts/probe-judge.ts:256` and is skipped at `src/judge-ceilings.ts:63`, flooring that seat silently: Mitigation - parser rejects the trimmed reserved literal, naming `LLM_ACCOUNTS[i].id`.
- Duplicate `id` (including post-trim collisions such as `" a "` vs `"a"`): Mitigation - parser post-trim uniqueness set; writer last-wins and reader silent sharing become unreachable from production secrets.
- Old baseUrl-keyed file floors every seat at 1 until the first green probe: Mitigation - accepted migration risk (FR-8/D7); rollout step 5 closes the gap; the freshness gate keeps the old stamp readable meanwhile (`.github/workflows/watch.yml:67`).
- Secret deployed before code (or code before secret): Mitigation - rollout order is code first, then secret edit, then dispatch probe; a missing `id` fails visibly at parse (`src/index.ts:362`, `scripts/probe-judge.ts:206-212`) instead of degrading silently.
- Env-JSON fixtures pass typecheck and fail only at runtime: Mitigation - the runtime gate `npm test` is in the required chain; the sweep list in Testing Strategy names all 5 files.

## Scope Boundaries

- Building: required `id` on `LlmAccount`; parser validation including the `probedAt` reserve and duplicate-`id` rejection; writer and reader rekeyed by `id`; duplicate-tuple probe failure after the write; warning text naming id, index, baseUrl, model; full fixture sweep; docs updated to the 4-field shape.
- NOT building: health-by-`id` migration; any fallback from old baseUrl keys; any change to the ramp, rotation, cooldown park, or ceiling waits; any charset, length, or case rule for `id` beyond non-empty after trim, unique, and not `probedAt`; any hand edit of `state/judge-ceilings.json`.

## Testing Strategy

**Unit tests:**

- `tests/judge.test.ts`: happy paths (`:23-33`, `:40-49`) gain ids including a trimmed-id expectation; field-error cases (`:81-86`) extend to missing-id, blank-id, duplicate-id (including post-trim), and `probedAt` id (including padded `" probedAt "`), asserting `/LLM_ACCOUNTS\[i\]\.id/`; the `:82,84` fixtures gain valid ids so `.model`/`.apiKey` expectations still target the intended field.
- `tests/judge-ceilings.test.ts`: `ACCOUNTS` (`:15-18`) gains ids; twin-share pin (`:79-93`) reverses - same baseUrl, distinct ids, distinct ceilings, zero warnings; trim pin (`:95-103`) re-pins with padded id keys; `probedAt` skip pin (`:105-119`) stays, plus a defense-in-depth floor pin for a hand-built `id="probedAt"` literal; warning pins (`:36-44`, `:167`, `:207-211`) move to the decided text; round-trips (`:135-150`, `:242-248`) gain ids; new 7-seat distinct-ceiling fixture, reorder-stability pin (ceilings follow ids), and old-format floor pin (baseUrl-only file, all seats 1, one warning per seat).
- `tests/probe-judge.test.ts`: `ACCOUNT` (`:18-22`) gains an `id`; written-shape pins (`:125`, `:144`) expect `{<id>: n, probedAt: 1700000000}`; write-before-gate pin (`:96-128`) and resolution-failure pin (`:68-94`) stay; new duplicate-tuple pin - both id entries written, then exit 1 naming the duplicate.
- Fixture sweep (typed literals, 44 + 1 inferred): `tests/judge-helpers.ts:21,27`, `tests/judge.test.ts:774,951,958,1154`, `tests/judge-rotation.test.ts:41,50`, `tests/judge-ceilings.test.ts:15,80`, `tests/judge-health.test.ts:27,70`, `tests/judge-shared.test.ts:20`, `tests/index-health.test.ts:199`, `tests/index.test.ts:350`, `tests/judge-availability.test.ts:154`, `tests/judge-exhaustion.test.ts:19`, `tests/probe-judge.test.ts:18`, inferred `tests/judge-ramp.test.ts:17`. Each gains a distinct id; shared pools use per-seat ids so distinctness holds by fixture design, not by parser policing.
- Env-JSON sweep (12 valid entries, compiler-invisible): `tests/index-glints.test.ts:86-88`, `tests/index-health.test.ts:62-64` and `:192-196`, `tests/index-notify.test.ts:67-69`, `tests/index.test.ts:75-77` and `:343-347`, `tests/judge.test.ts:25-27,42-44`.

**Integration tests:**

- Full project gates: `npm run typecheck && npm run lint && npm test && npm run knip && npm run check-circular && npm run check-deps` exits 0 (`package.json:11-18`).
- Offline probe round-trip through the deps seam (`scripts/probe-judge.ts:178-204`): fake ceilings per account, asserted written shape contains ids plus `probedAt` and no fake apiKey substring.

**Manual verification:**

- [ ] Add one unique `id` to each of the 7 `LLM_ACCOUNTS` entries in the GitHub secret.
- [ ] Dispatch the probe job; log states 7 committed ceilings plus `probedAt` (`scripts/probe-judge.ts:258-259`).
- [ ] `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds.
- [ ] Committed `state/judge-ceilings.json` holds 7 id keys plus `probedAt` and no apiKey substring.
- [ ] A watch run after the rewrite shows zero missing-ceiling warnings for the 7 seats.

## Open Questions

**Resolved during research:**

- Which lines carry the trim? Fresh orchestrator read of `src/judge-ceilings.ts:60-77` settles it: the file-key trim is at `:65` (`byKey.set(key.trim(), usable)`), the `probedAt` skip is at `:63`, the lookup key is at `:71`, the warning push spans `:73-77`. The analyzer cited `:64` for the trim; `:64` is the `usableCeiling(value)` line. The `:65` citation is the verified one and is used throughout this document.
- Where must `probedAt` be reserved? In the parser, after the trimmed `read("id")` (`src/judge.ts:97-102`). The parser is the sole constructor feeding both entry points; a reader-only rule would break the never-throws contract, and a writer-only rule fires after `:256` has already overwritten the value. Decided in the research checkpoint (clarification 1 of 2).
- Where does a duplicate exact tuple fail? After the stamp, write, and count (`scripts/probe-judge.ts:256-259`), at the gate that returns 1 (`:261-266`), naming the duplicate. Readings are saved; a red run commits nothing. Decided in the research checkpoint (clarification 2 of 2), consistent with FR-9 and D8.
- Does health move to `id`? No. Health stays by baseUrl (`src/judge-health.ts:118`, `:254-266`); only the ceilings file changes keys. Decided in the research checkpoint.
- Does the old file get a fallback? No. Old baseUrl keys match nothing; every seat floors at 1 with one warning until the next green probe rewrites the file (FR-8, D7).

**Requires user input:**

- `id` charset or length limits: none are decided. Default assumption for planning: any non-empty trimmed string except the reserved literal `probedAt` is legal; no charset, length, or case rule. Design may pin a stricter rule, but nothing in the FRD requires one.
- Exact warning string shape: FR-7 fixes the content (id, index, baseUrl, model; never apiKey). Default assumption: keep the current sentence shape and prefix (`src/judge-ceilings.ts:75-77`), substituting the id-led seat naming; the exact string is pinned by the updated warning tests in design/implementation.

**Blockers:**

- None. Both former analyzer blockers are decided requirements above; neither blocks design.

## References

- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` - governing FRD (FR-1 to FR-11, D1 to D9)
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` - research artifact; checkpoint clarifications 1 and 2 recorded in Developer Context
- `src/judge-account.ts:1-14` - leaf doctrine and the 3-field interface (gains `id`)
- `src/judge.ts:68-104` - `parseLlmAccounts`, `read()` trim at `:102`, sole push at `:104` (fresh-verified)
- `src/judge-ceilings.ts:33` - `Record<string, number>` file type; `:63` skip, `:65` trim, `:71` lookup, `:73-77` floor plus warning (fresh-verified)
- `scripts/probe-judge.ts:238` - writer key; `:256-266` - stamp, write, count, dead gate (fresh-verified)
- `src/judge-health.ts:118` - health stays baseUrl-keyed (out of scope)
- `src/config.ts:100-109` - single-writer file doctrine, `JUDGE_CEILINGS_PATH`
- `.github/workflows/watch.yml:67` - `probedAt` freshness read; `:96-115` - green-only Commit ceilings step
- `tests/judge-ceilings.test.ts:79-93` - twin-share pin to reverse
- `tests/probe-judge.test.ts:96-128` - write-before-gate pin to keep
