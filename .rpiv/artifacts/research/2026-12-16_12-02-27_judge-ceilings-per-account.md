---
date: 2026-12-16T12:02:27+0700
author: Yogiswara Utama
commit: 022a96fe
branch: ukind/feature/fix-LLM-ceiiling
repository: feature-fix-LLM-ceiiling
topic: "Per-account judge ceilings"
tags: [research, codebase, judge-ceilings, probe-judge, llm-account]
status: ready
last_updated: 2026-12-16T12:02:27+0700
last_updated_by: Yogiswara Utama
---

# Research: Per-account judge ceilings

## Research Question

The probe must commit one ceiling for each distinct LLM account, and the watch run must apply that ceiling to that account only. Today the probe writes one entry per trimmed baseUrl at `scripts/probe-judge.ts:238` and the reader matches by trimmed baseUrl at `src/judge-ceilings.ts:71`. The operator secret holds 7 entries on 3 baseUrls, so the committed file holds 3 ceiling keys and the last twin on each baseUrl wins.

The discover artifact recommends this shape: add a required `id` field to `LlmAccount` in `src/judge-account.ts`, validate `id` in `parseLlmAccounts` at `src/judge.ts:68`, write one entry per `id` in the probe, and resolve by `id` in the reader. The file shape stays `Record<string, number>` plus a top-level `probedAt` stamp.

Eight research questions were traced: (1) required `id` through the parser, (2) reader key derivation, (3) warning contract, (4) probe write path and exact-tuple duplicates, (5) downstream consumption, (6) `probedAt` freshness contract, (7) test pins, (8) required-field blast radius.

## Summary

- The collapse sits at two key derivations only: the writer at `scripts/probe-judge.ts:238` and the reader lookup at `src/judge-ceilings.ts:71`. Measurement is already per seat: every entry is probed (`scripts/probe-judge.ts:124`) and ramped individually (`src/judge-ramp.ts:136`).
- `LlmAccount` today has three required string fields and no `id` (`src/judge-account.ts:10`). The only production construction site is the push inside `parseLlmAccounts` (`src/judge.ts:104`). `resolveJudgeConfig` is a pure delegate (`src/judge.ts:151`).
- The file contract does not change shape: `CeilingsFile` is `Record<string, number>` (`src/judge-ceilings.ts:33`), the probe stamps `probedAt` (`scripts/probe-judge.ts:256`), the reader skips that key (`src/judge-ceilings.ts:63`), and the workflow gate reads it with jq (`.github/workflows/watch.yml:67`).
- The reader never throws. A missing or unusable entry floors the seat at ceiling 1 with exactly one warning (`src/judge-ceilings.ts:73`). The warning today names only the trimmed baseUrl key.
- Downstream of the resolver nothing changes: the seam returns an index-keyed map (`src/index.ts:202`), the watch run passes it to `judgePosts` (`src/index.ts:540`), pool width sums it (`src/judge.ts:287`), and rotation enforces it per index (`src/judge-rotation.ts:208`).
- Health marks are a separate baseUrl-keyed system on both sides (`src/judge-health.ts:118`, `src/judge-health.ts:248`). The checkpoint decision keeps health by address. Only ceilings move to `id`.
- The strict typecheck covers src, tests, and scripts, so a required `id` breaks every typed `LlmAccount` literal until swept. Env-JSON fixtures are invisible to the compiler and fail only when the parser re-reads them at runtime.

## Detailed Findings

### Account identity and the parser

- `LlmAccount` is a leaf interface with zero imports. The header at `src/judge-account.ts:1` states the leaf doctrine: importers point into the module, so no runtime or type cycle forms. Fields today: `baseUrl`, `apiKey`, `model` (`src/judge-account.ts:11`).
- `parseLlmAccounts` (`src/judge.ts:68`) is the sole production constructor. Pre-loop gates fail naming the variable: missing or blank raw value, invalid JSON, non-array, empty array (`src/judge.ts:69`).
- The per-entry loop starts at `src/judge.ts:89`. The local `read()` helper at `src/judge.ts:97` rejects a non-string or blank-after-trim value and returns the trimmed string. The error interpolates the env name, the entry index, and the field name. It never interpolates the value.
- The loop body has no cross-entry state today. Only the `accounts` array is declared before the loop (`src/judge.ts:89`). No uniqueness check of any kind exists in the parser.
- The object-shape error hard-codes its field list: an item must be an object with "baseUrl", "apiKey", and "model" (`src/judge.ts:93`). The list is a literal string. It does not derive from the interface.
- The doc block above the parser also names the three-field JSON shape (`src/judge.ts:62`).
- `resolveJudgeConfig` (`src/judge.ts:151`) adds no validation. It returns `parseLlmAccounts(env)` directly.
- Both consumers share this one gate. The watch run resolves the pool once at `src/index.ts:362`. The probe defaults account resolution to `resolveJudgeConfig` (`scripts/probe-judge.ts:202`) and catches a throw at `scripts/probe-judge.ts:207`.
- Parser pins in `tests/judge.test.ts:81` use multi-defect fixtures. The missing-field fixture lacks `model` and asserts the `.model` name in the error. The blank-field fixture has a blank `apiKey` and asserts the `.apiKey` name. Both fixtures would also lack a future `id` field.
- The valid-pool pin at `tests/judge.test.ts:40` asserts padded inputs trim to exact objects. The resolved-pool pin at `tests/judge.test.ts:23` asserts the full object shape.

### Reader: key derivation, flooring, and the warning contract

- `CeilingsFile` at `src/judge-ceilings.ts:33` is `Record<string, number>`. The type carries no key derivation. The doc comment above it names the current derivation.
- `ResolvedCeilings` at `src/judge-ceilings.ts:36` carries an index-keyed `Map<number, number>` plus a readonly warnings array.
- `usableCeiling` at `src/judge-ceilings.ts:42` accepts only a positive integer. Zero, fractional, negative, and string values drop out in the first pass and read as missing in the second pass.
- `resolveCeilings` pass one builds `byKey` from the parsed object (`src/judge-ceilings.ts:60`). The exact key `probedAt` is skipped before any trimming (`src/judge-ceilings.ts:63`). Surviving values store under the trimmed key (`src/judge-ceilings.ts:65`).
- Pass two enumerates the pool by index (`src/judge-ceilings.ts:70`). The lookup key is `account.baseUrl.trim()` (`src/judge-ceilings.ts:71`). A hit sets the ceiling silently, even when twins share the key. A miss sets ceiling 1 and pushes exactly one warning (`src/judge-ceilings.ts:73`).
- The warning text at `src/judge-ceilings.ts:75` interpolates only the trimmed key: no usable ceiling for the key, capping at 1, slow waves until the probe commits the ceilings path. No index and no model appear in the string.
- The resolver returns warnings and never prints them. `loadAccountCeilings` prints each returned warning once (`src/judge-ceilings.ts:116`).
- `loadAccountCeilings` (`src/judge-ceilings.ts:92`) never throws. A non-object JSON value warns and reads as absent (`src/judge-ceilings.ts:100`). A read or parse failure warns with the reason, except ENOENT which is silent (`src/judge-ceilings.ts:112`). Both paths resolve with an undefined file, so every seat floors at 1 with one warning each.
- There is no fallback branch in the resolver. Matching is exact trimmed-key equality between the stored key and the lookup key. An old-format file with baseUrl keys matches nothing once the lookup key is `id`, so every seat floors at 1 until the next probe rewrites the whole file.
- Trimming runs on both sides. File keys trim at store time (`src/judge-ceilings.ts:65`) and the account key trims at lookup time (`src/judge-ceilings.ts:71`). The parser already trims env-sourced values, but hand-built literals in tests bypass the parser. The trim pin sits at `tests/judge-ceilings.test.ts:95`.
- The skip test uses the raw file key. A padded file key with spaces around `probedAt` is not skipped and stores under the trimmed name `probedAt`.
- The module doc argues `probedAt` can never collide with an account because lookups are baseUrl-keyed (`src/judge-ceilings.ts:16`). That safety is practical, not enforced. Nothing in the parser rejects the literal today.

### Probe writer: measurement, the collapse, and write order

- `main` at `scripts/probe-judge.ts:199` returns its exit code through an injectable deps seam (`scripts/probe-judge.ts:172`). The entry guard maps the return to process exit (`scripts/probe-judge.ts:273`).
- Account resolution sits inside a try at `scripts/probe-judge.ts:207`. On throw, the message logs and `main` returns 1 before any probing or writing. Config load rejection propagates out of `main` uncaught.
- All accounts probe concurrently through `Promise.allSettled` (`scripts/probe-judge.ts:221`). Ramp levels stay sequential within one account. `probeAccount` (`scripts/probe-judge.ts:124`) runs a minimal leg, a bulk leg, a bulk-again leg, then the ramp.
- The ramp doubles 2 to 32 (`src/judge-ramp.ts:99`, `src/judge-ramp.ts:136`). A failed call returns ceiling 0. A refused level returns the level below it. A fully clean ramp returns 32.
- `classifyDead` (`scripts/probe-judge.ts:100`) marks a seat dead on a failed leg, on an auth refusal, or on a ceiling below 1. A refused leg with status 429 reads as busy, not dead.
- The collection loop at `scripts/probe-judge.ts:226` folds settled results in pool order. A crashed seat pushes a dead cause and writes no entry. A fulfilled seat writes `ceilings[account.baseUrl.trim()] = ceiling` at `scripts/probe-judge.ts:238`. The comment above the assignment states the current doctrine: twins sharing a baseUrl share one reading, last write wins.
- Labels today carry index and baseUrl only (`scripts/probe-judge.ts:129`, `scripts/probe-judge.ts:227`). No observed log line prints the apiKey. The probe script never reads `account.apiKey` outside the doc example. The writer stringifies only the record entries (`src/judge-ceilings.ts:137`).
- After the loop, the probe stamps `probedAt` in epoch seconds (`scripts/probe-judge.ts:256`), awaits the whole-file write (`scripts/probe-judge.ts:257`), and logs a committed count derived as key count minus 1 (`scripts/probe-judge.ts:258`). Only then does the dead gate return 1 (`scripts/probe-judge.ts:261`).
- The write-before-gate order is documented in the script at `scripts/probe-judge.ts:245` and pinned by `tests/probe-judge.test.ts:96`, which holds the write open with a gated promise and asserts the gate cannot fire first.
- No exact-tuple duplicate detection exists anywhere on the probe path today. Two identical entries probe twice, collapse to one file key, and exit 0 when both legs verify.
- Two return-1 sites sit at opposite ends of the write. Resolution failure returns before probing (`scripts/probe-judge.ts:209`). Dead accounts return after the write (`scripts/probe-judge.ts:266`).

### Downstream: the index-keyed contract

- The watch run resolves the pool once, hoisted above the gates (`src/index.ts:362`). The parser preserves secret order, so array index is seat identity everywhere downstream.
- The ceilings seam on `WatcherDeps` is typed at `src/index.ts:202` and defaults to `loadAccountCeilings`. The call sits inside the judge stage at `src/index.ts:540`, and the map passes as the sixth argument to `judgePosts` (`src/index.ts:547`).
- `judgePosts` accepts the map at `src/judge.ts:210` and stores it into rotation state (`src/judge.ts:222`). The field doc at `src/judge-rotation.ts:77` states the contract: index to probe-measured ceiling, read-only during the run.
- Pool width sums the map values (`src/judge.ts:287`). Blocked seats contribute 0. Health-capped seats contribute 1. The sum drives both run pools (`src/judge.ts:302`, `src/judge.ts:372`). Today the collapse inflates width: one shared reading counts once per twin seat.
- The rotation pick reads the ceiling by index (`src/judge-rotation.ts:208`) and skips seats at or past the ceiling (`src/judge-rotation.ts:209`). `claimAccount` (`src/judge-rotation.ts:251`), `releaseAccount` (`src/judge-rotation.ts:271`), and `waitCeilingSlot` (`src/judge-rotation.ts:289`) complete the index-only enforcement surface.
- Nothing downstream reads account fields from the ceilings map. Identity matters only at resolution time, where the file key selects the value stamped at each index.

### File contract and the freshness gate

- `JUDGE_CEILINGS_PATH` is the single path constant (`src/config.ts:109`). The doctrine doc at `src/config.ts:100` records: probe job only writer, watch run only reader, flat map plus `probedAt` epoch-seconds stamp.
- The probe is the only writer and writes the whole file with no merge and no read-back (`scripts/probe-judge.ts:245`). The next green probe therefore replaces baseUrl keys with id keys wholesale.
- The freshness gate at `.github/workflows/watch.yml:59` reads the stamp with `jq -r '.probedAt // 0'` (`.github/workflows/watch.yml:67`). Missing file, malformed JSON, and missing key all read as 0. The window is a hard-coded 28800 seconds in the workflow (`watch.yml:61`).
- The Commit ceilings step at `.github/workflows/watch.yml:96` adds only the ceilings file (`watch.yml:109`), no-ops when unchanged, then commits through the shared commit-back script (`watch.yml:116`). A step condition without a status function requires prior success, so a red probe commits nothing and never starts a freshness window.
- The committed stamp advances only on a green probe, even though a red local run stamps its runner-local file. The watch job needs the probe job on dispatch runs (`.github/workflows/watch.yml:119`).
- Three sites hard-code the literal `probedAt` independently: the writer stamp (`scripts/probe-judge.ts:256`), the resolver skip (`src/judge-ceilings.ts:63`), and the workflow jq read (`.github/workflows/watch.yml:67`). The committed-count arithmetic also assumes exactly one non-ceiling key (`scripts/probe-judge.ts:258`).
- Doc sites still describe the old key shape: the doctrine at `src/config.ts:100`, the type doc at `src/judge-ceilings.ts:31`, and the usage example at `scripts/probe-judge.ts:37`. The type `Record<string, number>` itself is shape-agnostic.

### Health marks: the neighboring baseUrl-keyed system

- `resolveAccountHealth` (`src/judge-health.ts:104`) builds a trimmed-key map and looks up `account.baseUrl.trim()` per index (`src/judge-health.ts:118`). Twins share one streak silently.
- The write side mirrors the read side: `nextHealthFile` (`src/judge-health.ts:248`) prunes by trimmed baseUrl pool keys (`src/judge-health.ts:254`), deletes on success, and increments on hard failure.
- The twin pin sits at `tests/judge-health.test.ts:69`: twins sharing one baseUrl receive the same streak, entries 0 and 1 both at 2.
- Both modules import the same leaf type, but no code couples their file keys. Changing the ceilings derivation does not by itself change health resolution.
- The discover scope assigns `id` to the probe writer and the ceilings reader only. The non-goals freeze rotation, cooldown waits, and park policy, all of which health marks feed. The checkpoint decision records health staying by address.

### Test pins that encode current behavior

- Fixture `ACCOUNTS` at `tests/judge-ceilings.test.ts:15` carries no `id` field. The basic mapping pin at `tests/judge-ceilings.test.ts:21` keys the file by full baseUrls.
- The warning pin at `tests/judge-ceilings.test.ts:36` asserts exactly one warning matching the baseUrl text. Warning counts in the load-degradation cases survive a rekey. The text regex does not.
- The twin-share pin at `tests/judge-ceilings.test.ts:79` expects two seats on one baseUrl to resolve one shared ceiling with zero warnings. This is the direct opposite of the required behavior.
- The trim pin at `tests/judge-ceilings.test.ts:95` asserts a padded file key still matches. The `probedAt` skip pin at `tests/judge-ceilings.test.ts:105` asserts the stamp resolves no account and warns about none.
- The round-trip pin at `tests/judge-ceilings.test.ts:135` writes baseUrl keys and loads them back. The writer round-trip pin for `probedAt` sits at `tests/judge-ceilings.test.ts:242`.
- Probe-side pins: resolution failure returns 1 with zero probes and zero writes (`tests/probe-judge.test.ts:68`). Write-before-gate ordering holds (`tests/probe-judge.test.ts:96`), with the exact written shape asserted at `tests/probe-judge.test.ts:125` and `tests/probe-judge.test.ts:144`. The exact-object assertions also pin that no extra key enters the file. No test asserts the committed-count log line.
- The padded-baseUrl fixture at `tests/probe-judge.test.ts:17` pins the trimmed writer key. The multi-seat seam exists: the fake probe scripts a distinct ceiling per account (`tests/probe-judge.test.ts:41`), but only single-account cases exercise it today.
- Shared fixtures needing the new field: `singleAccount` and `fiveAccounts` at `tests/judge-helpers.ts:21`. Typed inline pools also occur in `tests/judge-rotation.test.ts`, `tests/index.test.ts`, `tests/index-health.test.ts`, `tests/judge-availability.test.ts`, `tests/judge-exhaustion.test.ts`, and `tests/judge-shared.test.ts`.
- Env-JSON fixtures carry `any`-typed objects inside `JSON.stringify`, so the compiler cannot see them. They occur in `tests/index.test.ts`, `tests/index-health.test.ts`, `tests/index-notify.test.ts`, and `tests/index-glints.test.ts`, plus the parser fixtures in `tests/judge.test.ts:23`.
- No existing pin covers distinct ceilings for same-baseUrl seats, an old-format file flooring every seat, reorder stability, or any duplicate case.

### Blast radius of a required field

- The typecheck is strict and covers src, tests, and scripts (`tsconfig.json:8`, `tsconfig.json:16`). A required field on the leaf interface turns every typed literal without it into a compile error.
- In src, the parser push at `src/judge.ts:104` is the only production construction found by analysis. All other src consumers read existing fields: availability reads baseUrl, apiKey, and model (`src/judge-availability.ts:116`), the ramp reads baseUrl and apiKey (`src/judge-ramp.ts:64`), the dispatch core reads baseUrl and apiKey (`src/judge-dispatch.ts:204`), and model wrappers read model (`src/judge-dispatch.ts:353`). Rotation reads no account fields. Health reads baseUrl only.
- Adding a plain string field introduces no import and no new module edge. The leaf header doctrine at `src/judge-account.ts:1` stays intact, and the circular-import check reads zero cycles.
- Hand-built test pools bypass the parser, so parser validation does not police fixture ids. Distinctness in fixtures holds by convention only.
- The probe usage example at `scripts/probe-judge.ts:37` shows the three-field JSON shape. Workflows pass the secret through verbatim, so no workflow literal changes.

## Code References

- `src/judge-account.ts:1-14` — leaf header doctrine and the three-field `LlmAccount` interface
- `src/judge.ts:62-107` — parser doc, pre-loop gates, per-entry loop, `read()` helper, sole push
- `src/judge.ts:151-155` — `resolveJudgeConfig` delegate
- `src/judge.ts:206-222` — `judgePosts` signature and rotation state build
- `src/judge.ts:279-294` — pool width sum over the ceilings map
- `src/judge.ts:302` — bulk pool width use
- `src/judge.ts:372` — fallback pool width use
- `src/judge-ceilings.ts:1-33` — module doctrine and `CeilingsFile` type
- `src/judge-ceilings.ts:36-47` — `ResolvedCeilings` and `usableCeiling`
- `src/judge-ceilings.ts:50-83` — `resolveCeilings` two-pass resolver and warning push
- `src/judge-ceilings.ts:86-121` — `loadAccountCeilings` degrade wrapper and warning printing
- `src/judge-ceilings.ts:124-145` — `writeCeilingsAtomic` entries stringify and atomic write
- `src/judge-ramp.ts:56-72` — `probeFetch` account field reads
- `src/judge-ramp.ts:99-155` — `RAMP_MAX`, `rampLevel`, `findConcurrencyCeiling`
- `src/judge-availability.ts:77-130` — availability seam and per-account probe reads
- `src/judge-dispatch.ts:149` — `buildPayload` account parameter type
- `src/judge-dispatch.ts:204-208` — dispatch core endpoint and credential reads
- `src/judge-dispatch.ts:353` — bulk payload model read
- `src/judge-dispatch.ts:450` — single-post payload model read
- `src/judge-health.ts:104-122` — `resolveAccountHealth` baseUrl-keyed read
- `src/judge-health.ts:248-269` — `nextHealthFile` baseUrl-keyed write side
- `src/index.ts:198-202` — `WatcherDeps.judgeCeilings` seam type
- `src/index.ts:362` — pool resolution hoist in `runWatcher`
- `src/index.ts:531-547` — blocked mask, ceilings call, and `judgePosts` arguments
- `src/judge-rotation.ts:77-80` — ceilings field contract on rotation state
- `src/judge-rotation.ts:208-209` — pick-time ceiling resolution and cap check
- `src/judge-rotation.ts:251-289` — claim, release, and ceiling-wait functions
- `src/config.ts:34` — `ENV_NAMES.llmAccounts`
- `src/config.ts:100-109` — single-writer doctrine and `JUDGE_CEILINGS_PATH`
- `scripts/probe-judge.ts:37` — usage example with the three-field JSON shape
- `scripts/probe-judge.ts:100-171` — `classifyDead` and `probeAccount` legs
- `scripts/probe-judge.ts:172-212` — deps seam, defaults, and resolution catch
- `scripts/probe-judge.ts:221-270` — concurrent probe, collection loop, stamp, write, dead gate
- `scripts/probe-judge.ts:273` — entry guard
- `.github/workflows/watch.yml:59-79` — freshness gate and 28800-second window
- `.github/workflows/watch.yml:96-116` — Commit ceilings step
- `tests/judge-ceilings.test.ts:15-21` — fixture and basic mapping pin
- `tests/judge-ceilings.test.ts:36-43` — missing-entry warning pin
- `tests/judge-ceilings.test.ts:79-88` — twin-share pin
- `tests/judge-ceilings.test.ts:105-121` — `probedAt` skip pin
- `tests/judge.test.ts:40-48` — parser trim pin
- `tests/judge.test.ts:81-86` — missing and blank field pins
- `tests/probe-judge.test.ts:68-91` — resolution-failure pin
- `tests/probe-judge.test.ts:96-129` — write-before-gate pin
- `tests/judge-helpers.ts:21-33` — shared one-account and five-account pools
- `tests/judge-health.test.ts:69-74` — health twin-share pin

## Integration Points

### Inbound References
- `scripts/probe-judge.ts:199` — `main` is the only writer of the committed ceilings file
- `src/index.ts:540` — the watch run is the only production reader, through the `judgeCeilings` seam
- `src/index.ts:362` — pool resolution feeds health, availability, ceilings, and judging from one array
- `tests/probe-judge.test.ts:96` — offline pin of the write-before-gate order through the deps seam
- `tests/judge-ceilings.test.ts:36` — pin of resolver warning count and text

### Outbound Dependencies
- `src/config.ts:109` — `JUDGE_CEILINGS_PATH` feeds the writer argument, the reader default, and the floor warning text
- `src/config.ts:34` — `ENV_NAMES.llmAccounts` names the secret in every parser error
- `src/state.ts` — the atomic write helper reached through `writeCeilingsAtomic` (`src/judge-ceilings.ts:132`)
- `src/judge-ramp.ts:136` — the doubling ramp behind each per-seat measurement
- `src/judge-rotation.ts:208` — per-seat enforcement of the resolved map

### Infrastructure Wiring
- `.github/workflows/watch.yml:67` — freshness gate reads the top-level `probedAt` stamp
- `.github/workflows/watch.yml:96` — Commit ceilings lands the probe-written file on green runs only
- `.github/workflows/watch.yml:116` — shared commit-back script invocation for the ceilings file
- `.github/workflows/watch.yml:119` — watch job needs the probe job on dispatch runs
- `scripts/probe-judge.ts:93` — workflow maps the `LLM_ACCOUNTS` secret into the probe step env

## Architecture Insights

- Identity is positional in memory and named only at the file boundary. The in-memory map keys by index; the file keys by string. The bug and the fix both live at that translation.
- Opposing doctrines meet at the file. The parser and the probe fail visible with named errors. The reader degrades every failure to floor 1 with warnings and never fails a run.
- The resolver is pure and the wrapper owns printing. Warnings return in an array from `resolveCeilings` (`src/judge-ceilings.ts:56`) and print once in `loadAccountCeilings` (`src/judge-ceilings.ts:116`).
- The probe returns its exit code through a deps seam (`scripts/probe-judge.ts:199`). That seam makes the write-before-gate order testable offline, although the script itself has no live-endpoint suite by design.
- Single-writer committed files carry their clock inside the file. `probedAt` rides beside the ceilings as data, not as a separate workflow output, so the freshness gate reads committed state.
- A green-only commit separates runner-local truth from committed truth. A red run can stamp and write its local file while the committed file keeps the last green reading.
- The leaf type carries no behavior. `src/judge-account.ts:1` holds zero imports, so field additions there never create a cycle. Validation lives in the parser, the sole constructor.

## Precedents & Lessons

4 similar past changes analyzed.

### Precedent: Probe-measured ceilings land with the baseUrl file key
**Commit(s)**: `522395a4` — "judge: spread dispatch across the pool under probe-measured per-account ceilings" (2026-11-06); `3e7e38ce` — "probe: write and commit state/judge-ceilings.json from the dispatch-only gate" (2026-11-06); merged via `c647e0f8` PR #8 (2026-11-07)
**Blast radius**: `522395a4` touched 9 files; `3e7e38ce` touched 4 files; the merged PR touched 27 files across 6 layers
  src/ — new ceilings module with the flat baseUrl map, trim-both-sides matching, floor-1 plus one warning; rotation state gained ceilings and in-flight tracking
  scripts/ — probe records one entry per trimmed baseUrl and writes the whole file before the dead gate
  tests/ — new ceilings suite plus heavy rotation and judge rewrites
  .github/workflows/ — probe job commits the ceilings file

**Follow-up fixes**:
- `98c9c1f3` (2026-11-07) — probe and watch ran in parallel, so the watch checkout never saw same-run ceilings; serialization plus a deeper ramp fixed it
- `da2997f5` (2026-11-07) — commit-back rebased onto the wrong remote head on dispatch runs
- `2ca27dd9` (2026-11-07) — accounts probe concurrently with per-account labels
- `ddbb26dd` (2026-11-08) — `probedAt` stamp plus the 8-hour freshness gate added
- `2338274f` (2026-11-09) — all-at-ceiling waits misrouted onto the paid cooldown park; 11 false exhaustion exits
- `d8760ff7` (2026-11-16) — probe success check tightened to require the answer envelope

**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-11-06_09-41-50_llm-account-spread-judge.md` — baseUrl key chosen with the assumption stated verbatim: distinct baseUrl values identify distinct accounts
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md` — baseUrl is display identity; index is operational identity; shared-baseUrl entries share one ceiling silently

**Takeaway**: The baseUrl key was a deliberate choice resting on an explicit assumption. The current secret falsifies that assumption, so writer, reader, and twin-share pins must change together.

### Precedent: Per-batch rotation with cooldown park and gating probe
**Commit(s)**: `869feed8` — "feat: rotate llm accounts to avoid the rate limit" (2026-10-26); `1a61bf93` — "feat: per-batch LLM account rotation with cooldown park and gating probe" (2026-10-28); `7cc72500` — "fix: drop JUDGE_CONCURRENCY to the probe reading of 4" (2026-10-27)
**Blast radius**: `1a61bf93` touched 17 files across 5 layers
  src/ — batch-local pool scan, shared cooldown map, injectable clock and sleep seams
  scripts/ — probe becomes gating and walks every account
  tests/ — large judge and index suite additions

**Follow-up fixes**:
- `f14d9f92` (2026-10-30) — judge split into pool, rotation, and parse modules after `judge.ts` grew past 700 lines in two days

**Takeaway**: Width comes from probe measurement, never from a guessed constant.

### Precedent: LlmAccount extracted to a zero-import leaf module
**Commit(s)**: `60271dab` — "Refactor judge and pipeline internals per tech-debt ledger" (2026-11-19)
**Blast radius**: 45 files across 6 layers in a sweeping refactor; the relevant hunks moved the type to `src/judge-account.ts` and repointed importers

**Follow-up fixes**:
- `9e2413c3` (2026-12-11) — preserved the zero-runtime-import identity of the leaf while pinning the health-cap constant pair behaviorally

**Lessons from docs**:
- `.rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md` — N092 rationale: the leaf home deletes the back-edge family that formed when the type lived in `judge.ts`

**Takeaway**: The leaf module stays import-free. A plain string field addition is cycle-safe; validation logic does not belong in the leaf.

### Precedent: Probe entry seam pinned with the trimmed-baseUrl key
**Commit(s)**: `9e2413c3` — "judge: tighten dispatch and parsing, and pin the probe entry seam" (2026-12-11)
**Blast radius**: 16 files across 4 layers
  scripts/ — `main(deps)` exported and returning the exit code, with the entry guard mapping it to process exit
  tests/ — new probe suite pinning write-before-gate order, the trimmed baseUrl key, `probedAt`, and exit 1 with zero writes on resolution failure

**Follow-up fixes**:
- None yet. This is the most recent ceilings commit, and the key pin it cemented is the one this change rewrites.

**Takeaway**: The deps seam makes probe ordering testable offline. New key and duplicate pins belong on the same seam.

### Composite Lessons
- Endpoint identity is not seat identity. The baseUrl key (`522395a4`), the silent reader share, and two test pins cement one collapse in three layers. All three sites change together or the collapse survives in one layer.
- Measurement quality is watch-run safety for a full freshness window. A guessed width tripped the limiter (`7cc72500`) and a weak success check inflated committed ceilings (`d8760ff7`).
- All-at-ceiling is the normal steady state, not exhaustion. Within three days of ceilings landing, paid-park misrouting produced 11 consecutive false exhaustion exits (`2338274f`).
- A red probe still records readings locally and commits nothing. The invariants are: whole-file write before the dead gate (`3e7e38ce`, pinned `9e2413c3`), top-level `probedAt` in epoch seconds (`ddbb26dd`), and the count log excluding `probedAt`.
- The degrade-never-throws floor survives every precedent. Absent or malformed ceilings floor every seat at 1 with warnings. Fail-visible behavior belongs at secret-parse time and at the probe gate, never in the reader.
- Filter automation noise in this history. Hundreds of bot commits titled "judge: probe-measured ceilings" touch only the state file, and several real patches exist as duplicate hashes on parallel branches. Deduplicate by patch content, not by message.

## Historical Context (from `.rpiv/artifacts/`)
- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` — current FRD with requirements and decisions D1 to D9
- `.rpiv/artifacts/discover/2026-11-06_09-41-50_llm-account-spread-judge.md` — origin of the baseUrl key decision
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md` — account spread research behind the ceilings design
- `.rpiv/artifacts/research/2026-10-26_14-47-19_llm-account-rotation.md` — rotation antecedent research
- `.rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md` — ledger plan moving `LlmAccount` to its leaf home

## Developer Context
**Q (discover: D1 — Collapse point is the bug): From the probe: the probe writes one ceiling per baseUrl and the last account wins (scripts/probe-judge.ts:235-238). The reader matches by baseUrl (src/judge-ceilings.ts:57-84). Keep this as the bug to fix?**
A: Keep (Recommended)

**Q (discover: D2 — Missing ceiling floors at 1): From the probe: a missing ceiling floors the account at 1 with one warning (src/judge-ceilings.ts:93-122). The file never fails a run. Keep that rule?**
A: Keep (Recommended)

**Q (discover: D3 — No raw apiKey in committed file): From the probe: state/judge-ceilings.json is committed to git in public. Keep this rule: no raw apiKey goes in that file?**
A: Keep (Recommended)

**Q (discover: D4 — Account fields limit): From the probe: an account has only baseUrl, apiKey, and model (src/judge-account.ts:11-15). No name or id field exists. Keep that limit for this work?**
A: "idk"
Note: Deferred at discover Step 4. D6 resolves the deferral with a required id field.

**Q (discover: D5 — Ceiling count follows account count): What must the fix guarantee for your 7 accounts? Today the probe keeps one ceiling per baseUrl (scripts/probe-judge.ts:238).**
A: "depends on how many account added . for that case 7 accounts"

**Q (discover: D6 — Fingerprint identity): How should the probe and the watch run tell your accounts apart? Today both use baseUrl only (scripts/probe-judge.ts:238, src/judge-ceilings.ts:57-84).**
A: "idk. use best practice approach"
Note: FRD rationale rejects an apiKey hash in public git as a credential verifier and records a stable required id as the chosen identity shape.

**Q (discover: D7 — Old file gets no fallback): The old ceilings file uses baseUrl keys. Until the next probe writes id keys, what does the watch run do?**
A: No fallback (Recommended)

**Q (discover: D8 — Exact duplicate fails the probe): What if the secret lists the exact same account twice (same baseUrl, apiKey, and model)?**
A: Fail the probe

**Q (discover: D9 — Warning names id, index, and model): A missing-ceiling warning must name the account. Today it names baseUrl only (src/judge-ceilings.ts:57-84). That cannot tell your surplus twins apart.**
A: Index + model (Recommended), plus id per D6

**Q (`src/judge-ceilings.ts:63`): The reader skips the exact key probedAt before trimming, and the probe stamps that same key at scripts/probe-judge.ts:256. With free-form account ids, an id of probedAt would be overwritten on write and skipped on read, flooring that seat at 1 forever with no diagnostic. Reserve the literal?**
A: Reserve it. Block that one name (research checkpoint, clarification 1 of 2).

**Q (`scripts/probe-judge.ts:256`): Two exit-1 sites sit at opposite ends of the write: account resolution returns 1 before probing (scripts/probe-judge.ts:207), and the dead gate returns 1 after the write (scripts/probe-judge.ts:261). Where does an exact-tuple duplicate fail?**
A: After readings are saved. The probe saves readings, then exits 1 naming the duplicate pair. A red run commits nothing (research checkpoint, clarification 2 of 2).

**Q (`src/judge-health.ts:118`): Health marks match accounts by trimmed baseUrl on read and write. Ceilings move to id. Does health move too?**
A: Keep health by address. Only the ceilings file changes keys (research checkpoint).

## Related Research
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md`
- `.rpiv/artifacts/research/2026-10-26_14-47-19_llm-account-rotation.md`

## Open Questions
- None open. The D4 deferral was resolved by the D6 shape decision. No field addition enters scope.

Research-open items for design, with no rule in code today:
- Id format limits. No charset, length, or case rule exists in the codebase. Constraints surfaced by research: non-empty after trim, unique across the pool, and the reserved literal probedAt. Whether more rules exist is a design decision.
- Exact warning wording. The FRD requires the warning to name id, index, baseUrl, and model, and to never contain the apiKey. The exact string shape is a design and test decision.
