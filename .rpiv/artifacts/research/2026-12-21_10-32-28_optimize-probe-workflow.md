---
date: 2026-12-21T10:32:28+0700
author: Yogiswara Utama
commit: 72c0c2e0
branch: ukind/feature/optimize-probe
repository: feature-optimize-probe
topic: "Optimize probe workflow"
tags: [research, codebase, probe, account-pool, github-actions, state, watcher]
status: ready
last_updated: 2026-12-21T10:32:28+0700
last_updated_by: Yogiswara Utama
---

# Research: Optimize probe workflow

## Research Question

How must the codebase separate the daily LLM account probe from the watcher and probe only stale or changed accounts? How must it reuse prior results after 60-second timeouts and save healthy results on failure? How must it skip disabled accounts and preserve fail-visible state and the existing exhaustion alarm?

## Summary

- The current probe is a dispatch-only job inside `.github/workflows/watch.yml`. It uses an 8-hour global freshness gate. The watcher depends on this job on manual dispatches (`.github/workflows/watch.yml:26-120`).
- The current probe checks every account on every invocation. Accounts run concurrently. Each account runs three sequential preflight calls and a cold 2→32 ramp (`scripts/probe-judge.ts:134-180`, `scripts/probe-judge.ts:231-233`, `src/judge-ramp.ts:136-159`).
- Probe calls time out after 120 seconds. A timeout becomes a generic failed outcome. The production judge uses 60 seconds (`src/judge-ramp.ts:56-90`, `src/judge-dispatch.ts:57-60`).
- The committed ceilings file is a flat account-id-to-number map plus one global `probedAt`. The watcher floors missing or malformed state to ceiling 1 (`src/judge-ceilings.ts:31-122`, `state/judge-ceilings.json:2-9`).
- The target state needs a versioned per-account record. Each record needs a ceiling, timestamp, fingerprint, and enabled flag. The probe migrates flat state. The watcher rejects missing or malformed state.
- The target probe selects missing, stale, fingerprint-changed, disabled, or forced accounts. Fresh unchanged accounts cause no LLM calls and no state write.
- The target watcher keeps the canonical account array. It masks disabled accounts through the existing blocked-index mechanism. This preserves health keys, width math, and 1-based alarm positions.
- The all-disabled condition must fail before Gate 1. The developer chose this behavior for heartbeat-only ticks also.
- The four-minute target is not a worst-case guarantee under the fixed ramp rules. Cold network time can reach 480 seconds. Warm bracketing can reach 300 seconds. The developer chose to keep the rules and measure live runs.
- Strict overlap skip needs an atomic mechanism. Normal GitHub concurrency queues a second run. The developer chose strict skip.

## Detailed Findings

### 1. Current workflow topology

The watcher runs every 10 minutes. It also supports manual dispatch with a `force` input (`.github/workflows/watch.yml:3-11`). Workflow-level concurrency cancels the active run when a newer run starts (`.github/workflows/watch.yml:13-23`).

The embedded probe job runs only on manual dispatch. It has a 10-minute timeout and full-history checkout (`.github/workflows/watch.yml:26-57`). Its shell gate treats `probedAt` as fresh for 28,800 seconds. The `force` input resets that gate (`.github/workflows/watch.yml:59-79`).

The watcher declares `needs: [probe]`. Scheduled ticks continue when the probe is skipped. Manual ticks continue only when the probe succeeds (`.github/workflows/watch.yml:118-120`). This coupling must disappear.

The target topology is a standalone `probe.yml` with cron `0 0 * * *` and manual `force`. The watcher keeps its 10-minute schedule and has no probe input, job, or result condition.

Normal GitHub concurrency with `cancel-in-progress: false` queues pending work. It does not skip the new run. The developer requires strict skip. The design must use an atomic lock or an equivalent compare-and-swap mechanism. A job-level concurrency group can remain as a safety backstop.

Probe and watcher commits own different state files. Both reuse `scripts/commit-state-rebase.sh`. The script rebases onto the checkout branch remote, uses a lease push, and retries once (`scripts/commit-state-rebase.sh:68-136`). There is no cross-workflow happens-before guarantee. A watcher can use the previous committed ceilings while a probe commits newer ceilings.

The commit script can exit 0 after it skips a local ceilings commit. The existing test pins this accepted behavior (`tests/commit-state-rebase.test.ts:335-365`). The new probe workflow must check that the intended ceilings blob reached local and remote HEAD after commit-back.

### 2. Current probe and ramp behavior

`probeAccount()` runs a minimal call, a production-shaped bulk call, a second bulk call, and then the ramp. These legs are sequential within one account (`scripts/probe-judge.ts:134-180`).

`main()` starts all accounts through `Promise.allSettled()`. Wall time is the slowest account path. Ramp levels remain sequential within each account (`scripts/probe-judge.ts:209-233`).

`probeFetch()` uses `AbortSignal.timeout(120_000)`. Fetch errors and timeouts enter the same catch and become `{ kind: "failed" }` (`src/judge-ramp.ts:56-90`).

`rampLevel()` starts all calls for one level and waits for all of them through `Promise.all()` (`src/judge-ramp.ts:106-125`). This already satisfies the rule that a failed level waits for all peers.

`findConcurrencyCeiling()` starts at 2 and doubles through 32. Any failed call returns 0. A non-clean level without a failure returns the previous level (`src/judge-ramp.ts:136-159`).

The target probe uses a 60-second timeout. It starts from the last successful ceiling when one exists. It tests the boundary below and above that ceiling. A cold probe starts at 2.

The target timeout outcome is distinct from auth refusal, 429, malformed success, and network failure. A timeout reuses the whole prior successful account record. It does not refresh the timestamp or fingerprint. A timeout without prior success disables the account.

The current seven ceilings sum to 121. Warm bracketing produces at most 164 requests across the pool and five sequential waits per interior account. Cold discovery produces 455 requests and eight sequential waits. At 60 seconds per wait, cold network time can reach 480 seconds. Warm network time can reach 300 seconds. The developer chose to keep the fixed rules and use live runs for timing evidence.

### 3. State schema and migration

The current type is `CeilingsFile = Record<string, number>`. The committed file has seven account keys and one top-level `probedAt` (`src/judge-ceilings.ts:31-34`, `state/judge-ceilings.json:2-9`).

`resolveCeilings()` skips `probedAt`, trims keys, accepts positive integers, and floors missing or invalid entries to 1 (`src/judge-ceilings.ts:57-84`). `loadAccountCeilings()` treats missing, unreadable, malformed, and non-object state as absent (`src/judge-ceilings.ts:93-122`).

The target file is a versioned envelope with an account map. Each account record contains the ceiling, epoch-seconds timestamp, fingerprint, and enabled flag. The `HealthFile` envelope is the structural precedent (`src/judge-health.ts:53-58`, `src/judge-health.ts:131-174`).

The probe and watcher need different read policies:

| State | Probe | Watcher |
|---|---|---|
| Missing file | Cold start. Select every account. | Throw a named missing-state error. |
| Valid versioned envelope | Apply per-account selection. | Resolve ceilings and disabled indexes. |
| Valid flat legacy object | Select every account once for migration. | Throw a named legacy-state error. |
| Malformed JSON or non-object | Throw before probing or writing. | Throw a named malformed-state error. |
| Wrong version | Throw. Do not treat it as legacy. | Throw a named unsupported-version error. |
| Partial account record | Throw. Do not overwrite it. | Throw a named malformed-record error. |

Legacy recognition must be exact. An object without `version` or `accounts` is legacy only when every non-`probedAt` own value is a positive safe-integer ceiling. A damaged versioned envelope must not be overwritten as legacy state.

The strict watcher read must move immediately after account resolution at `src/index.ts:362`. It must run before health resolution, the parked-platform return, and Gate 1 at `src/index.ts:464-486`. This placement makes missing or malformed state fail every tick.

Atomic writes continue through `writeCeilingsAtomic()` and `writeAtomicText()`. The helper writes a unique sibling temp file and renames it over the target (`src/judge-ceilings.ts:133-145`, `src/state.ts:338-362`).

### 4. Account identity and fingerprints

`LlmAccount` contains `id`, `baseUrl`, `apiKey`, and `model` (`src/judge-account.ts:10-22`). `parseLlmAccounts()` trims all fields, requires unique ids, and reserves the literal `probedAt` (`src/judge.ts:72-124`).

The account id is the state key. Account reordering changes display position but not state identity. The versioned envelope removes the top-level `probedAt` collision. The parser reserve is no longer required.

The fingerprint covers the normalized request endpoint, model, and a one-way API-key hash. `normalizeEndpoint()` is the canonical request URL helper (`src/judge-shared.ts:23-29`). The developer chose a plain SHA-256 construction with no new secret.

The fingerprint detects key rotation, model changes, and endpoint changes. Equivalent trailing-slash or explicit `/chat/completions` spellings produce the same normalized endpoint. The state stores only the final digest. It stores no raw key, raw base URL, model, or bearer header.

The duplicate-tuple check remains separate from fingerprinting. It compares exact trimmed `(baseUrl, apiKey, model)` tuples in memory. Errors name only account labels (`scripts/probe-judge.ts:263-281`). The existing no-secret and `__proto__` tests must remain valid inside the versioned envelope (`tests/probe-judge.test.ts:151-222`).

### 5. Selection and probe orchestration

The target selection predicate uses one primary reason with this precedence:

1. Forced.
2. Missing record.
3. Fingerprint changed.
4. Disabled.
5. Stale.

A result is stale when its age is greater than 86,400 seconds. Exactly 24 hours remains fresh. A future timestamp is stale. The clock remains milliseconds at the entry and converts once to epoch seconds.

When every account is fresh, unchanged, and enabled, the probe makes zero LLM calls and zero writes. It logs skip reasons and returns 0 unless a pool-level configuration gate fails.

For a mixed pool, the probe starts with untouched fresh records. It probes only selected accounts. It preserves original pool indexes for labels and result correlation. It replaces selected records by outcome, omits removed accounts, and performs one atomic write.

`ProbeJudgeDeps` needs a prior-state reader, fingerprint function, force input, and a per-account result that distinguishes new success, timeout reuse, and hard failure (`scripts/probe-judge.ts:182-195`).

The log must report counts and reasons for probed, skipped, reused, disabled, and failed accounts. `probed + skipped` must equal the account count. `disabled` is a state count and can overlap `failed`.

### 6. Failure persistence and workflow commit

The current script writes the whole flat file before its dead-account gate (`scripts/probe-judge.ts:294-305`). The current workflow skips `Commit ceilings` after a failed probe because the step has no failure-aware condition (`.github/workflows/watch.yml:96-116`). A local write is not a committed write.

The target probe builds one complete versioned state. The state contains fresh untouched records, new healthy records, reused records, and disabled records. The script awaits the atomic write before it returns nonzero.

The target workflow runs the commit step after a completed probe success or failure. The no-op guard handles an all-fresh run. The job remains failed when the probe step fails.

Terminal account-health failures disable the account. These failures include auth rejection, failed legs, broken ramps, crashes, and timeout without prior success. Timeout with prior success reuses the record. Duplicate tuples fail the pool configuration gate but do not disable otherwise healthy accounts.

The phrase "remove the account" means removal from the active pool. The versioned record remains so the next probe can retry it. A successful probe sets `enabled: true`.

The workflow must capture the intended ceilings blob after the local commit. After `commit-state-rebase.sh` returns, it must compare that blob with local and remote HEAD. A skipped ceilings commit must fail the probe workflow even though the watcher continues on the last committed state.

### 7. Watcher admission and exhaustion

The current watcher resolves the canonical account array at `src/index.ts:362`. It resolves health against the same array at `src/index.ts:366-375`. Gate 1 returns before any ceiling or availability work (`src/index.ts:464-486`).

The current availability check probes every account passed to it (`src/judge-availability.ts:77-130`). The current ceilings read occurs later, inside the judge closure (`src/index.ts:535-554`). This ordering cannot prevent requests to disabled accounts.

The target resolver returns admission metadata as well as ceilings. Disabled accounts stay in the canonical array. They enter the blocked-index mask with a stable reason. They do not enter the availability input.

Availability numbers are local to its input. The watcher must remap local failures back to canonical indexes before it merges them with disabled entries (`src/judge-availability.ts:90-97`, `src/index.ts:531-534`).

The full canonical array remains the health and rotation boundary. `judgePosts()` copies the blocked map into `RotationState` (`src/judge.ts:236-253`). Width excludes blocked indexes (`src/judge.ts:296-319`). `pickEligibleAccount()` skips blocked indexes (`src/judge-rotation.ts:184-217`). Claim and release use canonical indexes (`src/judge-rotation.ts:251-281`).

The all-disabled pool follows the existing exhaustion path. Every index is blocked. Availability makes zero calls. Width has a floor of 1 so the worker can reach the terminal. `resolveBlockedPick()` returns false through `allAvailabilityBlocked()` (`src/judge-exhaustion.ts:29-69`, `src/judge-shared.ts:75-84`). `judgePosts()` drains and throws `rotationExhausted()` (`src/judge.ts:338-342`).

`exhaustionRecord()` appends blocked accounts with canonical 1-based positions (`src/judge-shared.ts:165-193`). `buildExhaustionText()` renders the pool-truthful alarm and no false survivor line (`src/email.ts:267-298`). The developer chose this failure behavior for every all-disabled tick, including Gate 1.

Missing or malformed state follows the plain bootstrap-error path. `handleBootstrapFailure()` logs the named error and exits 1 without an exhaustion email (`src/index.ts:724-781`). Tagged exhaustion keeps the existing best-effort health flush and alarm path.

### 8. Tests and rollout

The existing offline seams remain useful. `ProbeJudgeDeps` injects config, accounts, the whole-account prober, writer, and clock. `WatcherDeps` injects ceilings, health, availability, fetch, transport, paths, clock, sleep, and logger.

The current tests pin obsolete behavior. Probe tests expect every account to run and every run to write a flat file (`tests/probe-judge.test.ts:68-241`). Ceiling tests expect missing and malformed state to degrade (`tests/judge-ceilings.test.ts:20-370`). Ramp tests pin the cold 120-second path (`tests/judge-ramp.test.ts:30-113`).

New tests must cover each eligibility reason and exact freshness boundary. They must cover fingerprint rotation and no-secret state and logs. They must cover legacy migration and strict watcher errors. They must cover timeout reuse and arbitrary bracketing. They must cover peer draining and partial saves. They must cover disabled numbering and all-disabled alarms. They must cover strict overlap skip and fresh-skip zero-write behavior.

The ramp layer needs injected clock and signal-factory seams. The current `Date.now()` and `AbortSignal.timeout()` calls are ambient (`src/judge-ramp.ts:56-125`). Timeout tests must use an aborted signal and deferred fetch promises. They must not wait 60 real seconds.

YAML requirements need static workflow tests. The existing file-pin pattern in `tests/package-gates.test.ts:8-52` is the template. Static tests prove wiring. Live Actions runs prove timing and runtime behavior.

Rollout order is probe first and watcher second. The new probe migrates state. The team verifies the remote versioned blob. Then the watcher reader and disabled masking deploy. An old probe can overwrite versioned state with flat state. A new strict watcher must stop if that happens.

Rollback reverses the dependency order. Revert the watcher before the probe if both must roll back. The old reader ignores disabled metadata and can re-enable accounts at ceiling 1. Do not run the old flat writer while the strict watcher is active.

## Code References

- `.github/workflows/watch.yml:3-25` — Watcher triggers, force input, and cancellation.
- `.github/workflows/watch.yml:26-117` — Embedded dispatch-only probe and 8-hour gate.
- `.github/workflows/watch.yml:118-120` — Watcher dependency on probe result.
- `scripts/probe-judge.ts:94-123` — Account probe record and dead classification.
- `scripts/probe-judge.ts:134-180` — Sequential per-account probe legs.
- `scripts/probe-judge.ts:182-195` — Probe dependency-injection contract.
- `scripts/probe-judge.ts:209-309` — Concurrent account walk, whole-file write, and dead gate.
- `src/judge-ramp.ts:23-26` — Current probe outcome union.
- `src/judge-ramp.ts:56-90` — 120-second probe call and generic failure catch.
- `src/judge-ramp.ts:99-125` — Ramp cap and parallel level executor.
- `src/judge-ramp.ts:136-159` — Cold doubling ramp.
- `src/judge-ceilings.ts:31-84` — Flat state type and ceiling resolver.
- `src/judge-ceilings.ts:93-145` — Degrading reader and atomic writer.
- `src/judge-account.ts:10-22` — Account identity contract.
- `src/judge.ts:72-124` — Account parser and `probedAt` reserve.
- `src/judge.ts:236-253` — Rotation state construction.
- `src/judge.ts:296-319` — Sum-of-ceilings worker width.
- `src/judge.ts:338-342` — Drain-then-throw exhaustion.
- `src/judge-dispatch.ts:57-60` — Production 60-second request timeout.
- `src/judge-dispatch.ts:144-308` — Account pick, claim, cooldown, retry, and release.
- `src/index.ts:362-375` — Canonical account and health resolution.
- `src/index.ts:464-486` — Gate 1 heartbeat return.
- `src/index.ts:487-554` — Availability, blocked mask, and judge call.
- `src/index.ts:724-781` — Bootstrap failure and exhaustion alarm handling.
- `src/judge-rotation.ts:73-121` — Rotation state contract.
- `src/judge-rotation.ts:184-217` — Eligible-account predicate.
- `src/judge-rotation.ts:251-281` — Canonical claim and release.
- `src/judge-exhaustion.ts:29-69` — Blocked-pick policy.
- `src/judge-shared.ts:23-29` — Endpoint normalization.
- `src/judge-shared.ts:75-84` — All-blocked predicate.
- `src/judge-shared.ts:165-193` — Exhaustion record construction.
- `src/email.ts:267-298` — Pool-truthful exhaustion text.
- `src/judge-health.ts:53-58` — Versioned state envelope precedent.
- `src/judge-health.ts:131-174` — Exact-version envelope reader.
- `src/state.ts:338-362` — Shared atomic write primitive.
- `scripts/commit-state-rebase.sh:68-136` — Branch-aware rebase, lease push, and retry.
- `tests/probe-judge.test.ts:68-241` — Current probe entry contract.
- `tests/judge-ceilings.test.ts:20-370` — Current flat-state and degrade contract.
- `tests/judge-ramp.test.ts:30-113` — Current response and cold-ramp contract.
- `tests/judge-exhaustion.test.ts:44-93` — Blocked-pick flavor tests.
- `tests/judge-rotation.test.ts:317-689` — Rotation, exhaustion, and width tests.
- `tests/index-health.test.ts:457-514` — Current green all-availability-refused path.
- `tests/index-health.test.ts:658-726` — Bootstrap error and exhaustion alarm tests.
- `tests/commit-state-rebase.test.ts:335-365` — Accepted ceilings-conflict skip.
- `tests/package-gates.test.ts:8-52` — Static workflow and package pin pattern.
- `package.json:11-18` — Test, typecheck, lint, knip, cycle, and dependency gates.
- `state/judge-ceilings.json:2-9` — Current committed flat state.

## Integration Points

### Inbound References

- `.github/workflows/watch.yml:81-94` invokes `scripts/probe-judge.ts` with `LLM_ACCOUNTS`.
- `.github/workflows/watch.yml:164-169` invokes the watcher through `src/index.ts`.
- `src/index.ts:535-554` calls the ceilings reader before `judgePosts()`.
- `src/index.ts:487-534` calls availability and builds the blocked mask.
- `src/judge.ts:236-253` receives ceilings, health marks, and blocked indexes.
- `src/judge-dispatch.ts:144-308` consumes rotation state for every LLM attempt.
- `src/index.ts:724-781` consumes tagged exhaustion errors for the alarm path.

### Outbound Dependencies

- `scripts/probe-judge.ts` depends on config loading, account resolution, prompt construction, ramp execution, and the ceilings writer.
- `src/judge-ramp.ts` depends on account identity, endpoint normalization, and response parsing.
- `src/judge-ceilings.ts` depends on account identity and the shared atomic writer.
- `src/index.ts` depends on ceilings, health, availability, judge orchestration, email, and state persistence.
- `src/judge-dispatch.ts` depends on rotation, exhaustion policy, shared response helpers, and sleep.

### Infrastructure Wiring

- `.github/workflows/watch.yml:5` owns the 10-minute watcher cron.
- The new probe workflow must own the `0 0 * * *` cron and manual `force` input.
- `LLM_ACCOUNTS` remains a GitHub Actions secret. It must stay scoped to the probe and watcher steps that need it.
- `state/judge-ceilings.json` has one hosted writer. The probe workflow owns the file. The watcher only reads it.
- `scripts/commit-state-rebase.sh` remains the only commit-back body. The probe workflow must check the resulting blob.

## Architecture Insights

- The versioned `HealthFile` envelope is the closest state precedent. The ceilings reader must copy its validation discipline but not its warn-and-degrade policy.
- Disabled accounts require masking, not array filtering. The canonical array carries numbering, health alignment, pool size, and dispatch identity.
- Strict state reads must run before Gate 1. The developer chose all-disabled failure for heartbeat-only ticks also.
- The existing blocked map already provides dispatch exclusion, width exclusion, and exhaustion-record inclusion. It is the correct disable mechanism.
- Timeout reuse is a whole-record operation. It must not refresh the timestamp, fingerprint, or enabled state.
- Commit-on-failure needs two safeguards. The state must be complete before the write. The workflow must prove the committed blob survived rebase.
- Normal GitHub concurrency cannot provide strict skip. The developer selected an atomic overlap mechanism.
- The four-minute target is empirical under the fixed rules. Worst-case arithmetic exceeds it. Live runner evidence is mandatory.

## Precedents & Lessons

7 similar past changes analyzed.

### Precedent: Per-account id-keyed ceiling state
**Commit(s)**: `807df42d` — "judge: per-account id-keyed ceilings" (2026-12-17)
**Blast radius**: 6 files across 3 layers.
**Follow-up fixes**: No code follow-up through 2026-12-21. Later probe commits are state-only.
**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` — Endpoint identity is not seat identity. The earlier decision rejected an API-key hash in public state as a credential verifier.
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` — Writer, reader, and `probedAt` handling must change together.
- `.rpiv/artifacts/validation/2026-12-17_09-11-05_judge-ceilings-per-account.md` — Rollout needed `force=true` to avoid a fresh legacy timestamp skipping migration.
**Takeaway**: Reconcile the new SHA-256 change detector with the earlier security concern. Migrate writer, reader, workflow, and tests together.

### Precedent: Probe gating and freshness policy
**Commit(s)**: `1a61bf93` — "feat: per-batch LLM account rotation with cooldown park and gating probe" (2026-10-28). `ddbb26dd` — "probe: probedAt stamp; 8h dispatch freshness gate on watch" (2026-11-08).
**Blast radius**: 17 files across 6 layers, then 4 files across 4 layers.
**Follow-up fixes**: `9e2413c3` exported `main(deps)` and pinned write-before-gate order. `d8760ff7` exists only on a side branch and is not in HEAD.
**Lessons from docs**:
- `.rpiv/artifacts/validation/2026-10-27_12-39-16_fast-workflow-runtime.md` — A dead primary account reddened the run while the watcher still worked.
- `.rpiv/artifacts/validation/2026-11-08_08-41-24_provider-health-module-boundary.md` — The 8-hour gate used `probedAt`, `force`, and four guarded producer steps.
**Takeaway**: Probe gating has changed direction before. The new watcher independence must be pinned so `needs: probe` does not return.

### Precedent: Probe persistence and concurrent account probing
**Commit(s)**: `522395a4` — "judge: spread dispatch across the pool under probe-measured per-account ceilings" (2026-11-06). `3e7e38ce` — "probe: write and commit state/judge-ceilings.json from the dispatch-only gate" (2026-11-06). `2ca27dd9` — "probe: walk accounts concurrently; ramp lines carry the account label" (2026-11-07).
**Blast radius**: 9 files across 2 layers, 4 files across 3 layers, then 3 files across 2 layers.
**Follow-up fixes**: `98c9c1f3` fixed same-run checkout visibility. `da2997f5` fixed branch-remote rebasing. `2338274f` fixed false exhaustion while healthy capacity remained.
**Lessons from docs**:
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md` — Sibling jobs checkout the dispatch SHA. A combined conflicted commit can drop both state deltas.
- `.rpiv/artifacts/validation/2026-11-07_06-44-20_llm-account-spread-judge.md` — The 62-call ramp can hit the job cap before the write.
**Takeaway**: Write-before-gate is insufficient in CI. Partial saves need a failure-path commit policy and branch-aware race handling.

### Precedent: State commit-back hardening
**Commit(s)**: `510ff2a2` — "ci: cache the Playwright browser and rebase state pushes" (2026-10-30). `b779ff78` — "ci: extract the state commit-back into scripts/commit-state-rebase.sh" (2026-11-01).
**Blast radius**: 3 files across 2 layers, then 4 files across 4 layers. Five one-file workflow fixes landed on 2026-10-31.
**Follow-up fixes**: `da2997f5` corrected the rebase target. `9b142444` fixed partial-replay force-push and detached-HEAD behavior.
**Lessons from docs**:
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md` — N062 records the partial-replay fix. N084 records the detached-HEAD guard.
**Takeaway**: A new daily state writer inherits full-history checkout, lease push, bounded skips, and blob-loss risk.

### Precedent: Runtime, concurrency, and timeout tuning
**Commit(s)**: `73d6786e` — "feat: probe judge latency and raise the watch job budget" (2026-10-26). `5f6a3289` — "feat: ramp concurrent calls in the judge probe" (2026-10-26). `93a3f38b` — "feat: cut watch runtime with judge/fetch pools, state v2, and an eight-minute budget" (2026-10-27).
**Blast radius**: 5 files across 4 layers, 1 file across 1 layer, then 12 files across 5 layers.
**Follow-up fixes**: `7cc72500` reduced width after 8-wide bursts drew 429s. `1c8a68cc` made the probe non-gating and trimmed browser install cost.
**Lessons from docs**:
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md` — Local fixtures under-measured runner latency by 5.2×.
- `.rpiv/artifacts/validation/2026-10-27_12-39-16_fast-workflow-runtime.md` — Width 8 drew a 429 while width 4 stayed clean.
**Takeaway**: The 60-second reuse rule reverses older timeout behavior. The time targets need production-runner proof.

### Precedent: Account health, disabling, and recovery
**Commit(s)**: `89cbd42a` — "judge: provider health circuit, one exhaustion alarm per outage episode" (2026-11-07). `154c4730` — "judge: availability pre-check; pool-truthful exhaustion wording" (2026-11-09).
**Blast radius**: 16 files across 4 layers, then 10 files across 2 layers.
**Follow-up fixes**: `2338274f` fixed release-queue parking. `9b142444` fixed alarm marker ordering.
**Lessons from docs**:
- `.rpiv/artifacts/discover/2026-11-07_07-13-17_provider-health-circuit.md` — The established recovery pattern was cap-at-1, success-clears, and one alarm per episode.
- `.rpiv/artifacts/solutions/2026-11-08_13-32-27_account-availability-check.md` — Filtering the account array misrouted ceilings and health marks. Ceiling 0 can hang and lose the alarm.
**Takeaway**: Preserve canonical indexes. Handle the zero-enabled pool before dispatch. The new all-disabled policy intentionally reverses the old green skip.

### Precedent: Separate dispatch-only probe workflow
**Commit(s)**: `934455fa` — "Add Glints as a third platform surface" (2026-12-09).
**Blast radius**: 39 files across 7 layers.
**Follow-up fixes**: `de9180aa` installed full Chromium for the hardened factory.
**Lessons from docs**:
- `.rpiv/artifacts/designs/2026-12-05_20-13-17_add-glints-surface.md` — The Glints probe used a separate workflow with no watcher gating. Its concurrency group queued overlapping runs.
**Takeaway**: Copy the independent-workflow topology, not the queue semantics. The developer requires strict skip.

### Composite Lessons

- Several requirements reverse settled precedents. Missing state now fails. Timeouts reuse prior results. All-disabled now fails. Disabled accounts stay excluded. The watcher ignores probe freshness.
- CI git plumbing fails in clusters. Full history, lease push, branch-aware rebase, bounded skips, and blob verification are all required.
- Offline green is not runner-safe. Live runs caught 429 width, timeout cancellation, dispatch-SHA races, false exhaustion, and browser-install mismatch.
- Freshness and commit semantics must agree. A failed probe can write locally but commit nothing. Reuse must not advance freshness.
- Budget the worst case. The fixed ramp rules can exceed the four-minute target. The developer chose live measurement instead of a semantic change.

## Historical Context

- `.rpiv/artifacts/discover/2026-12-21_09-34-58_optimize-probe-workflow.md` — Source FRD.
- `.rpiv/artifacts/discover/2026-12-16_11-48-26_judge-ceilings-per-account.md` — Per-account ceiling discovery.
- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md` — Per-account ceiling research.
- `.rpiv/artifacts/validation/2026-12-17_09-11-05_judge-ceilings-per-account.md` — Per-account ceiling validation.
- `.rpiv/artifacts/discover/2026-11-06_09-41-50_llm-account-spread-judge.md` — Account-spread discovery.
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md` — Account-spread research.
- `.rpiv/artifacts/validation/2026-11-06_20-06-06_llm-account-spread-judge.md` — Account-spread validation.
- `.rpiv/artifacts/validation/2026-11-07_06-44-20_llm-account-spread-judge.md` — Deep-ramp validation.
- `.rpiv/artifacts/discover/2026-11-07_07-13-17_provider-health-circuit.md` — Provider-health discovery.
- `.rpiv/artifacts/research/2026-11-08_12-45-40_account-availability-check.md` — Availability research.
- `.rpiv/artifacts/solutions/2026-11-08_13-32-27_account-availability-check.md` — Availability solution.
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md` — Runtime research.
- `.rpiv/artifacts/validation/2026-10-27_12-39-16_fast-workflow-runtime.md` — Runtime validation.
- `.rpiv/artifacts/designs/2026-12-05_20-13-17_add-glints-surface.md` — Separate probe-workflow precedent.
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md` — N062 and N084 ledger entries.

## Developer Context

**Q (discover: Primary impact): What problem does the long probe workflow cause for you today, and who feels it most?**
A: Runner cost

**Q (discover: Account-level concurrency assumption): The probe runs all accounts concurrently. Wall time is the slowest account's sequential calls and ramp levels (`scripts/probe-judge.ts:225-233`, `src/judge-ramp.ts:136-159`). Keep this model?**
A: Not confirmed. Keep the current model as an assumption for research.

**Q (discover: Timeout contract replacement): Each probe call has a 120-second timeout. A timeout counts as failed and produces `ceiling=0` (`src/judge-ramp.ts:56-90`, `src/judge-ramp.ts:147-155`). Keep this failure contract?**
A: Change

**Q (discover: Write-before-gate clarification): The probe writes all ceilings before it fails on any dead account (`scripts/probe-judge.ts:283-305`). Keep this write-before-gate behavior?**
A: Save healthy results before a nonzero exit

**Q (discover: Slow-account policy): Today, one slow call can wait 120 seconds (`src/judge-ramp.ts:71`). What should happen when an account is too slow?**
A: Requested a recommendation

**Q (discover: Reuse last result on timeout): If an account times out, I suggest keeping its last successful result. If no result exists, the account still fails. Is that acceptable?**
A: Yes, keep it

**Q (discover: Account coverage): Today, a probe checks every account (`scripts/probe-judge.ts:225-233`). Which accounts should a probe check?**
A: Only stale or changed accounts

**Q (discover: Result age): How old can a successful account result be before the probe checks that account again? Changed accounts always re-probe immediately.**
A: 24 hours

**Q (discover: Ramp starting point): Today, the ramp always starts at 2 (`src/judge-ramp.ts:136-159`). Where should a required probe start?**
A: Start from last result

**Q (discover: Per-call time limit): How long should one probe call wait before it uses the account's last result? Production calls time out after 60 seconds (`src/judge-dispatch.ts:60`).**
A: 60 seconds

**Q (discover: Forced probe behavior): The workflow has a `force` option that re-probes inside the freshness window (`.github/workflows/watch.yml`). What should `force` do after this optimization?**
A: Check every account

**Q (discover: All-fresh behavior): If every account has a fresh, unchanged result, what should the probe do?**
A: Skip network calls

**Q (discover: Failed ramp level): At one test level, we send 8 requests at once. If 1 fails and 7 are still running, should we cancel the 7?**
A: Let the 7 run

**Q (discover: Invalid-key policy): If an account says its key is invalid, what should happen? Today, a dead account fails the probe (`scripts/probe-judge.ts:110-123`).**
A: Fail the probe

**Q (discover: Initial scope boundary): Which part of the workflow should this feature change?**
A: Probe job only

**Q (discover: Whole-job time targets): Are those time targets good?**
A: Slower targets

**Q (discover: Probe logging): What should the probe log show after the optimization?**
A: Counts and reasons

**Q (discover: State shape): The current ceilings file stores one number per account plus `probedAt` (`src/judge-ceilings.ts`). Where should per-account freshness and change data live?**
A: Extend the current file

**Q (discover: Key fingerprint): To detect a changed key without storing the key, we can store a one-way fingerprint. Is that acceptable?**
A: Yes, store a fingerprint

**Q (discover: State migration): Should the first optimized run test every account one time?**
A: Yes, test all once

**Q (discover: Completion evidence): What proof should be required before this feature is done?**
A: Tests plus one live run

**Q (discover: Workflow split): Should this feature move the probe into a separate workflow? Today, the watcher waits for the probe on manual dispatches (`.github/workflows/watch.yml:119-120`).**
A: Yes, so the watcher implicitly does not care the condition of the freshness probe

**Q (discover: Probe frequency): How often should only the probe run?**
A: Every day

**Q (discover: Probe time): What time should the daily probe run?**
A: 07:00 Jakarta time

**Q (discover: Watcher behavior after probe failure): If the separate probe fails, what should the watcher do?**
A: Keep running

**Q (discover: Force control location): After the split, where should the manual `force` option live?**
A: Move it to probe

**Q (discover: Overlapping probes): If a probe is already running, what should a new probe do?**
A: Skip the new run

**Q (discover: Partial save on failure): If one account has an invalid key, the probe fails. Should it still save new results for the healthy accounts?**
A: Yes, save good results

**Q (discover: Failed-account state): If an account fails, what should the saved ceilings file say for that account?**
A: Remove the account

**Q (discover: Watcher disabling scope): A missing ceiling currently caps the account at 1 (`src/judge-ceilings.ts:70-80`). To truly remove it, the watcher must skip disabled accounts. Include that watcher change?**
A: Yes, disable failed accounts

**Q (discover: Disabled-account recovery): After an account is disabled, how should it return to the watcher pool?**
A: Next successful probe

**Q (discover: All-disabled pool): If every account is disabled, what should the watcher do?**
A: Fail with alarm

**Q (discover: Damaged state): If the new ceilings state is damaged, what should the watcher do?**
A: Stop the watcher

**Q (discover: Missing state): If the ceilings file is missing, what should the watcher do?**
A: Stop the watcher

**Q (discover: Rollout order): The old file format will not match the new reader. How should rollout avoid stopping the watcher?**
A: Probe first, then watcher

**Q (`src/judge-ramp.ts:136-159`, `scripts/probe-judge.ts:142-167`): Cold probes can take 480 seconds. Warm bracketing can take 300 seconds. Both exceed the four-minute target before setup. Which constraint wins?**
A: Keep rules, measure (Recommended)

**Q (`tests/probe-judge.test.ts:151-165`, precedent `807df42d`): Which fingerprint design must the plan use?**
A: SHA-256 (Recommended)

**Q (`src/index.ts:464-486`): When every LLM account is disabled, must a no-post heartbeat tick fail too?**
A: Always fail (Recommended)

**Q (`.github/workflows/watch.yml:13-24`): If two probes start at the same second, can one wait and run next?**
A: Must skip

**Q (scan gate): Scan complete — write the doc, or adjust first?**
A: Write the doc (Recommended)

## Related Research

- `.rpiv/artifacts/research/2026-12-16_12-02-27_judge-ceilings-per-account.md`
- `.rpiv/artifacts/research/2026-11-06_10-12-16_llm-account-spread-judge.md`
- `.rpiv/artifacts/research/2026-11-08_12-45-40_account-availability-check.md`
- `.rpiv/artifacts/research/2026-10-26_14-51-03_fast-workflow-runtime.md`
- `.rpiv/artifacts/research/2026-10-29_12-15-34_tech-debt-audit-remediation.md`

## Open Questions

- The developer selected strict overlap skip. The design must choose the atomic lock or compare-and-swap mechanism. Normal Actions concurrency is not sufficient.
- The developer selected fixed ramp rules and live measurement. One live fresh-skip run under 3 minutes and one live forced run under 4 minutes remain required. Worst-case arithmetic does not guarantee the forced target.
