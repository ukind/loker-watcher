---
date: 2026-12-21T11:11:56+0700
author: Yogiswara Utama
commit: 72c0c2e0
branch: ukind/feature/optimize-probe
repository: feature-optimize-probe
topic: "Optimize probe workflow"
confidence: high
complexity: high
status: ready
verdict: pass
tags: [solutions, probe, account-pool, github-actions, state, watcher]
last_updated: 2026-12-21T11:11:56+0700
last_updated_by: Yogiswara Utama
---

# Solution Analysis: Optimize probe workflow

**Date**: 2026-12-21T11:11:56+0700  
**Author**: Yogiswara Utama  
**Commit**: 72c0c2e0  
**Branch**: ukind/feature/optimize-probe  
**Repository**: feature-optimize-probe

## Research Question

- How must the codebase separate the daily LLM account probe from the watcher?
- How must the probe select only stale or changed accounts?
- How must the probe reuse prior results after 60-second timeouts?
- How must the probe save healthy results on failure?
- How must the watcher skip disabled accounts and preserve fail-visible state?
- How must the watcher preserve the existing exhaustion alarm?

## Summary

**Problem**: The embedded probe tests every account under a global 8-hour gate. It uses 120-second timeouts and flat state. The watcher degrades missing state and can call disabled accounts.

**Recommended**: Option 1 - standalone `probe.yml` plus a shared `src/judge-ceilings.ts` state module.

**Effort**: High (~4 days)

**Confidence**: High

## Problem Statement

**Requirements:**

1. **Workflow topology**
   - Add a standalone `probe.yml` workflow.
   - Run the probe daily at 07:00 Jakarta time.
   - Move manual `force` input to the probe workflow.
   - Keep the watcher independent of probe results.
2. **Account selection**
   - Probe only forced, missing, changed, disabled, or stale accounts.
   - Treat records older than 86,400 seconds as stale.
   - When all records are fresh, unchanged, and enabled, make zero LLM calls and zero writes.
3. **Probe behavior**
   - Use a 60-second timeout for each probe call.
   - Reuse the whole prior record after a timeout.
   - Start warm ramps from the last successful ceiling.
   - Let all calls at one ramp level finish after one call fails.
   - Save healthy results before a nonzero exit.
4. **State contract**
   - Store a versioned envelope with one record per account.
   - Store ceiling, epoch-seconds timestamp, fingerprint, and enabled flag in each record.
   - Migrate valid flat state once.
   - Reject missing, malformed, partial, legacy, or unsupported state in the watcher.
   - Keep all writes atomic.
5. **Watcher admission and operations**
   - Keep disabled accounts in the canonical array.
   - Exclude disabled accounts through the blocked-index mask.
   - Remap availability failures to canonical indexes.
   - When every account is disabled, fail with the existing exhaustion alarm.
   - Commit complete probe state after success or failure.
   - After commit-back, verify the intended blob.
   - When another probe holds the atomic lock, skip the new probe.

**Constraints:**

- Node >= 22, ESM, and strict TypeScript remain mandatory.
- No new runtime dependency is permitted without a stated need.
- `LLM_ACCOUNTS` remains a GitHub Actions secret.
- `scripts/commit-state-rebase.sh` remains the only commit-back body.
- The probe remains the only hosted writer of `state/judge-ceilings.json`.
- The fixed ramp rules remain unchanged.
- The four-minute target is empirical. Cold network time can reach 480 seconds. Warm network time can reach 300 seconds.

**Success criteria:**

- A fresh-skip run makes zero LLM calls and leaves state byte-identical.
- A forced run probes every account and saves complete state.
- A timeout reuses the full prior record without refreshing timestamp or fingerprint.
- A failed account becomes disabled while healthy accounts keep their new results.
- If state is missing or malformed, the watcher stops before Gate 1.
- An all-disabled pool produces the existing canonical exhaustion alarm.
- A second overlapping probe skips before network calls or state writes.
- One live fresh-skip run takes less than 3 minutes.
- One live forced run takes less than 4 minutes. If it exceeds 4 minutes, document the measured overrun.

## Current State

**Existing implementation:**

The watcher runs every 10 minutes. It also supports manual dispatch with `force`. When a newer run starts, workflow-level concurrency cancels the active run (`.github/workflows/watch.yml:3-23`).

The embedded probe runs only on manual dispatch. It has a 10-minute timeout and full-history clone. Its shell gate treats `probedAt` as fresh for 28,800 seconds (`.github/workflows/watch.yml:26-79`).

The watcher declares `needs: [probe]`. When the probe is skipped, scheduled ticks continue. The probe must succeed before a manual tick continues (`.github/workflows/watch.yml:118-120`).

`probeAccount()` runs three sequential preflight calls and a cold 2-to-32 ramp. `main()` starts all accounts through `Promise.allSettled()`. Ramp levels remain sequential within each account (`scripts/probe-judge.ts:134-180`, `scripts/probe-judge.ts:209-233`).

`probeFetch()` uses `AbortSignal.timeout(120_000)`. Fetch errors and timeouts enter the same catch and become a generic failed outcome (`src/judge-ramp.ts:56-90`).

The committed ceilings file is a flat account-id-to-number map plus one global `probedAt`. The watcher floors missing or malformed state to ceiling 1 (`src/judge-ceilings.ts:31-34`, `src/judge-ceilings.ts:57-122`, `state/judge-ceilings.json:2-9`).

The watcher resolves accounts and health before Gate 1. It runs availability before it reads ceilings inside the judge closure (`src/index.ts:362-375`, `src/index.ts:464-554`).

**Relevant patterns:**

- **Versioned state envelope**: `src/judge-health.ts:53-59` - one direct precedent. The reader verifies the envelope separately from account resolution (`src/judge-health.ts:131-174`).
- **Atomic state writes**: `src/state.ts:338-363` - nine production callers. The callers include state, health, ceilings, Glints leg, LinkedIn payload, capture, env-file, and PC scripts.
- **Standalone probe workflow**: `.github/workflows/probe-glints.yml:1-45` - one direct precedent. It separates the probe from the watcher.
- **Blocked-index admission**: `src/judge.ts:236-253`, `src/judge-rotation.ts:184-217`, `src/judge-exhaustion.ts:29-69` - one mechanism with three consumers. It excludes dispatch, width, and eligibility while canonical indexes remain stable.
- **Availability input-local numbering**: `src/judge-availability.ts:77-102` - one production caller in `src/index.ts`. The watcher must remap failures before it merges the blocked mask.

**Integration points:**

- `.github/workflows/watch.yml:26-120` - remove the embedded probe, `force` input, freshness gate, and watcher dependency.
- `scripts/probe-judge.ts:182-309` - add prior-state reads, selection, fingerprints, timeout reuse, partial state assembly, and result logging.
- `src/judge-ceilings.ts:31-145` - replace flat state with the versioned envelope and separate probe and watcher read policies.
- `src/index.ts:362-375` - read strict admission state immediately after account resolution.
- `src/index.ts:464-554` - keep Gate 1 after strict admission, mask disabled accounts, remap availability failures, and pass ceilings to `judgePosts()`.
- `src/judge-ramp.ts:56-159` - add a 60-second timeout outcome and warm bracketing.
- `.github/workflows/probe.yml` - own the daily schedule, manual force, strict lock, failure-aware commit, and blob verification.

## Solution Options

### Option 1: Standalone probe + shared ceilings module

**How it works:**

Add `probe.yml` as the only hosted probe workflow. Extend `src/judge-ceilings.ts` with the versioned envelope, exact legacy recognition, fingerprinting, probe selection, and strict watcher resolution. Keep pure verification separate from the two read policies. The watcher keeps the canonical account array and masks disabled indexes.

**Pros:**

- One module owns the state schema, parser, verifier, and atomic writer.
- The existing module already owns ceiling resolution and persistence (`src/judge-ceilings.ts:57-145`).
- The `HealthFile` envelope supplies a local verification precedent (`src/judge-health.ts:53-59`, `src/judge-health.ts:131-174`).
- The design adds no new runtime dependency and no new source module.
- Separate functions keep probe policy out of watcher control flow.

**Cons:**

- The module must hold two different read policies. The probe permits cold start and migration. The watcher rejects those states.
- Probe selection and fingerprint logic increase the module size.
- A shared schema requires strict tests to prevent probe and watcher verification drift.

**Complexity:** High (~4 days)

- Files to create: 2 (~180 lines)
- Files to modify: 13 (~850 lines)
- Risk level: Medium

### Option 2: Standalone probe + dedicated probe-state module

**How it works:**

Add `probe.yml` and a new `src/judge-probe-state.ts`. The new module owns the envelope, legacy recognition, migration, selection, fingerprints, and probe writes. `src/judge-ceilings.ts` becomes the strict watcher resolver over the same file.

**Pros:**

- Probe policy and watcher policy have separate module boundaries.
- The `HealthFile` reader/resolver split is a direct local precedent.
- Probe tests can target state policy without watcher admission concerns.
- The watcher module stays small.

**Cons:**

- Two modules share one on-disk schema and can drift.
- Verification or conversion logic can be duplicated unless carefully factored.
- The change adds a source module, import edges, and cycle tests.
- The extra boundary does not remove the required watcher ordering changes.

**Complexity:** High (~4.5 days)

- Files to create: 3 (~300 lines)
- Files to modify: 12 (~800 lines)
- Risk level: Medium

### Option 3: Single-workflow scheduled probe job

**How it works:**

Keep `.github/workflows/watch.yml`. Add a daily schedule and event-routed probe job. Remove the watcher dependency on the probe. Do not add a standalone probe workflow.

**Pros:**

- One workflow file owns both schedules.
- The current file already contains probe and watcher jobs.
- The TypeScript probe entry remains reusable.

**Cons:**

- The option violates the selected standalone-workflow requirement.
- Two schedules need explicit event routing.
- Manual `force` input can route to the wrong job without strict conditions.
- A workflow-level concurrency group can affect the watcher.
- A rollback can restore the old watcher-probe coupling.
- The option still requires all state, admission, timeout, and test changes.

**Complexity:** High (~4 days)

- Files to create: 0
- Files to modify: 13 (~850 lines)
- Risk level: High

## Comparison

- **Approach shape**: Option 1 uses a shared state and policy module. Option 2 splits probe and watcher policy modules. Option 3 uses event-routed jobs in one workflow.
- **Complexity**: High for all options.
- **Codebase fit**: Option 1 high. Option 2 high. Option 3 low.
- **Integration risk**: Option 1 medium. Option 2 medium. Option 3 high.
- **Migration cost**: Option 1 medium. Option 2 medium-high. Option 3 medium-high.
- **Verification cost**: High for all options.
- **Locked requirement fit**: Option 1 pass. Option 2 pass. Option 3 fail.

## Recommendation

**Selected:** Option 1

**Rationale:**

- `src/judge-ceilings.ts` already owns the schema, resolver, and atomic writer (`src/judge-ceilings.ts:31-145`).
- One schema owner reduces drift between probe writes and watcher reads.
- The `HealthFile` envelope supplies a local verification pattern (`src/judge-health.ts:53-59`, `src/judge-health.ts:131-174`).
- The option meets the standalone-workflow requirement without a new source module.
- Separate functions inside the module address the dual-policy concern.

**Why not alternatives:**

- Option 2: The extra module separates policies but duplicates schema ownership and adds import and test surface.
- Option 3: The option fails the selected standalone-workflow requirement and adds event-routing risk.

**Trade-offs:**

- Accept a larger `judge-ceilings.ts` to keep one state-schema owner.
- Accept high verification effort to prove strict admission, failure commits, overlap skip, and live timing.
- Accept that the four-minute target is not a worst-case guarantee under the fixed ramp rules.

**Implementation approach:**

1. **State module** - Add the versioned envelope, exact parser, legacy recognizer, fingerprint helper, probe selector, strict watcher resolver, and atomic writer.
2. **Probe runtime** - Add prior-state reads, selection precedence, warm bracketing, 60-second timeout reuse, complete state assembly, and count-based logging.
3. **Watcher admission** - Move strict state resolution before health, parked return, and Gate 1. Add disabled indexes to the blocked mask. Remap availability failures.
4. **Workflow and publication** - Add `probe.yml`. Remove the embedded probe from `watch.yml`. Add a git-ref compare-and-swap lock, failure-aware commit, and local/remote blob verification.
5. **Rollout and proof** - Run the probe first. Verify the remote versioned blob. Deploy the watcher reader. Run offline gates and the two required live probes.

**Integration points:**

- `src/judge-ceilings.ts:31-145` - Own the envelope and both read policies.
- `scripts/probe-judge.ts:182-309` - Select accounts and assemble complete state.
- `src/judge-ramp.ts:56-159` - Classify timeouts and bracket from the prior ceiling.
- `src/index.ts:362-554` - Enforce strict admission and canonical blocked indexes.
- `.github/workflows/probe.yml` - Own schedule, force, lock, commit-on-failure, and blob proof.

**Patterns to follow:**

- **Versioned envelope**: `src/judge-health.ts:53-59`
- **Atomic write**: `src/state.ts:338-363`
- **Standalone probe workflow**: `.github/workflows/probe-glints.yml:1-45`
- **Canonical blocked indexes**: `src/judge.ts:236-253`, `src/judge-exhaustion.ts:29-69`
- **Failure-aware state commit**: `.github/workflows/watch.yml` Commit health step

**Risks:**

- **Old flat writer overwrites versioned state**: Deploy the probe first. Revert the watcher before the probe during rollback.
- **Commit-back skips the ceilings blob**: Capture the intended blob and compare it with local and remote HEAD after the script returns.
- **Availability numbering drifts**: Keep disabled accounts in the canonical array. Remap input-local failures before the blocked-map merge.
- **All-disabled pool returns green**: Put strict admission before Gate 1 and route the all-blocked state through the existing exhaustion path.
- **Overlap lock becomes stale**: Store run identity and timestamp in the lock ref. After the timeout plus grace period, use lease-based deletion.
- **Live forced run exceeds four minutes**: Keep the fixed rules. Record the measured duration and cause.

## Scope Boundaries

**In scope:**

- Standalone daily probe workflow.
- Versioned per-account ceilings state and one-time migration.
- Per-account freshness, fingerprints, selection, and timeout reuse.
- Strict watcher admission and disabled-account masking.
- Failure-state publication, blob verification, and strict overlap skip.
- Offline tests and two live probe runs.

**Out of scope:**

- Changes to the production 60-second judge timeout.
- Changes to the 2-to-32 ramp cap or concurrency rules.
- A new external lock service.
- A new secrets manager or credential store.
- Changes to Threads, LinkedIn, or Glints acquisition.
- A scheduled `git gc` policy.

## Testing Strategy

**Unit tests:**

- **State verification**: Cover exact legacy recognition, wrong version, malformed JSON, partial records, unsafe integers, and unknown fields.
- **Selection**: Cover each reason, precedence order, exact 24-hour boundary, future timestamps, removed accounts, and all-fresh zero-write behavior.
- **Fingerprint and secrets**: Cover endpoint normalization, key rotation, model changes, no raw secrets in state, and no secrets in logs.
- **Probe outcomes**: Cover new success, timeout reuse, hard failure, disabled transition, peer draining, and complete partial saves.
- **Watcher admission**: Cover missing, malformed, legacy, and unsupported state before Gate 1. Cover disabled numbering, availability remapping, and all-disabled alarms.

**Integration tests:**

- Run the probe with mixed fresh, stale, changed, disabled, and missing records.
- Run a failed probe and prove that the complete state blob is committed.
- Run two probes against the same lock and prove that the second skips before network or state writes.
- Run the watcher with all accounts disabled and prove the canonical exhaustion alarm.

**Manual verification:**

- [ ] Run one live fresh-skip probe. Verify zero LLM calls, zero state writes, and duration below 3 minutes.
- [ ] Run one live forced probe. Verify every account runs and complete state reaches remote HEAD.
- [ ] Inject one account failure. Verify healthy results persist and the failed account is disabled.
- [ ] Start a second probe during a live probe. Verify strict skip and no state mutation.

## Open Questions

**Resolved during research:**

- **Module boundary**: Use one shared `src/judge-ceilings.ts` module with separate pure verification, probe policy, and watcher policy functions.
- **Strict overlap mechanism**: Use a git-ref compare-and-swap lock. Keep GitHub Actions concurrency only as a backstop.
- **Fingerprint construction**: Use SHA-256 over normalized endpoint, model, and API key. Store only the digest.
- **Rollout order**: Deploy the probe first, verify remote state, then deploy the strict watcher reader.
- **Timing target**: Keep the fixed ramp rules. Use live runs for timing evidence.

**Requires user input:**

- None for the selected option.

**Blockers:**

- None for design. Live timing evidence remains a release gate after implementation.

## References

- `.rpiv/artifacts/research/2026-12-21_10-32-28_optimize-probe-workflow.md` - Source research and locked requirements.
- `.github/workflows/watch.yml:3-120` - Current embedded probe and watcher dependency.
- `.github/workflows/probe-glints.yml:1-45` - Standalone probe workflow precedent.
- `scripts/probe-judge.ts:182-309` - Current probe orchestration and write-before-gate behavior.
- `src/judge-ramp.ts:56-159` - Current 120-second timeout and cold ramp.
- `src/judge-ceilings.ts:31-145` - Current flat state, degrading reader, and atomic writer.
- `src/judge-health.ts:53-59` - Versioned envelope precedent.
- `src/index.ts:362-554` - Account resolution, Gate 1, availability, blocked mask, and ceilings read.
- `src/judge-availability.ts:77-102` - Input-local availability numbering.
- `src/judge.ts:236-253` - Rotation state and blocked indexes.
- `src/judge-exhaustion.ts:29-69` - Blocked-pick and exhaustion policy.
- `src/state.ts:338-363` - Shared atomic write primitive.
- `scripts/commit-state-rebase.sh:68-136` - Rebase, lease push, retry, and accepted state-conflict skip.
- `tests/probe-judge.test.ts:68-241` - Current probe contract tests.
- `tests/judge-ceilings.test.ts:20-370` - Current flat-state and degradation tests.
- `tests/judge-ramp.test.ts:30-113` - Current cold-ramp tests.
- `tests/commit-state-rebase.test.ts:335-365` - Accepted ceilings-conflict skip.
- `tests/package-gates.test.ts:8-52` - Static workflow test pattern.
