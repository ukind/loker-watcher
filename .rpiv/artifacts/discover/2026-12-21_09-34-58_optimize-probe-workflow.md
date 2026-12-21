---
date: 2026-12-21T09:34:58+0700
author: Yogiswara Utama
commit: 72c0c2e0
branch: ukind/feature/optimize-probe
repository: feature-optimize-probe
topic: "Optimize probe workflow"
tags: [intent, frd, probe, account-pool, github-actions, runner-cost]
status: ready
last_updated: 2026-12-21T09:34:58+0700
last_updated_by: Yogiswara Utama
---

# FRD: Optimize probe workflow

## Summary

Separate the LLM account probe from the watcher workflow. Run the probe daily, check only stale or changed accounts, and keep the watcher independent of probe freshness. Use per-account state, a 60-second call limit, and prior results to reduce runner time while preserving fail-visible behavior.

## Problem & Intent

The developer reported: "the proble workflow is very long to run: https://github.com/ukind/loker-watcher/actions/runs/50714975547/job/156493921705 . it because of the amount of accounnt i have. i need you to optimize the workflow. assume unlimited dev resources and 12 months. use many tokens, be ambitious. let it rip".

The selected impact was "Runner cost". The developer later said: "idk i want fastest way possible".

The developer also said: "yes, so the watcher implicitely does not care the condition of the freshness probe".

The linked run probed seven accounts. The probe step ran for 183 seconds and exited 1. Account 1 recorded "ramp L2 — 120001ms — FAILED: The operation was aborted due to timeout". It then recorded "broken concurrency ramp (ceiling 0)".

## Goals

- Reduce probe runner time.
- Run the probe independently each day at 00:00 UTC.
- Check only stale or changed accounts, except during a forced probe.
- Keep the watcher independent of the probe result.
- Disable failed accounts and re-enable them after a successful probe.
- Preserve fail-visible behavior for invalid keys and unusable state.
- Meet the selected whole-job time targets.

## Non-Goals

- Change the watcher's 10-minute schedule.
- Change watcher fetch, judge, email, or commit behavior beyond account disabling.
- Use a rotating account sample.
- Store per-account freshness in a separate state file.
- Remove the manual `force` control.
- Cancel a running probe when a new probe starts.

## Functional Requirements

1. The system must run the probe in a separate workflow from the watcher.
2. The probe workflow must run daily at `0 0 * * *` UTC.
3. The probe workflow must support manual dispatch with a `force` input.
4. The watcher must not depend on the probe job result.
5. The probe must check an account when it has no result, its result is older than 24 hours, its fingerprint changed, it is disabled, or `force` is true.
6. The account fingerprint must cover the base URL, model, and a one-way hash of the API key.
7. The state file must not contain the API key or other secrets.
8. Fresh unchanged accounts must cause no LLM requests.
9. If all accounts are fresh and unchanged, the probe must exit 0 without a state write.
10. A required probe must start from the last successful ceiling when one exists.
11. A required probe must test the boundary above and below the starting ceiling when needed.
12. A cold probe must start at concurrency 2.
13. Each probe call must time out after 60 seconds.
14. A timeout must reuse the account's last successful result.
15. A timeout without a last successful result must fail the account.
16. An invalid API key must fail the probe and disable the account.
17. A failed ramp level must wait for all peer calls to finish.
18. The probe must save healthy account results before it exits nonzero.
19. The state file must store a schema version and a per-account record.
20. Each per-account record must store the ceiling, timestamp, fingerprint, and enabled or disabled status.
21. The watcher must skip disabled accounts.
22. The next successful probe must re-enable a disabled account.
23. If all accounts are disabled, the watcher must fail with the existing exhaustion alarm.
24. A missing state file must stop the watcher with a named error.
25. A malformed state file must stop the watcher with a named error.
26. The existing flat state file must trigger one full re-probe to initialize per-account metadata.
27. The probe log must show counts and reasons for probed, skipped, reused, disabled, and failed accounts.
28. A new probe run must skip when another probe run is active.
29. The `force` input must check every account, regardless of freshness.
30. The watcher must continue on the last committed ceilings when the separate probe fails.

## Non-Functional Requirements

- **Performance**: A fresh-account skip run must finish in less than 3 minutes. A forced full probe must finish in less than 4 minutes.
- **Performance**: Each LLM probe call must use a 60-second timeout.
- **Security**: API keys must remain in GitHub Actions secrets and must not enter state files or logs.
- **Security**: Key change detection must use a one-way fingerprint.
- **UX / Accessibility**: The probe must report plain-text counts, reasons, and account names.
- **Reliability**: State writes must stay atomic.
- **Reliability**: A failed account must not discard healthy account results.
- **Reliability**: The watcher must remain independent of probe success or failure.
- **Observability**: The log must distinguish probed, skipped, reused, disabled, and failed accounts.

## Constraints & Assumptions

- Node.js 22 or later, ESM, and the strict TypeScript flags remain mandatory.
- No new runtime dependency is allowed without a stated need.
- Tests must stay offline and use `node:test` with `tsx`.
- State writes must remain atomic.
- Account-level concurrency stays unchanged as an explicit assumption. The final confirmation question timed out. Research must validate any proposed change to this model.
- The rollout order is probe first, watcher second.
- The existing state file has a flat shape and no per-account timestamps or fingerprints.
- The daily probe time is 00:00 UTC, which is 07:00 Jakarta time.
- The watcher schedule remains every 10 minutes.
- The developer assumes unlimited development resources and a 12-month horizon.

## Acceptance Criteria

- [ ] `npm run typecheck` exits 0.
- [ ] `npm run lint` exits 0.
- [ ] `npm test` exits 0.
- [ ] `npm run knip` exits 0.
- [ ] `npm run check-circular` exits 0.
- [ ] `npm run check-deps` exits 0.
- [ ] A separate probe workflow exists and runs daily at `0 0 * * *`.
- [ ] A watcher dispatch does not wait for a probe job.
- [ ] A normal probe with all accounts fresh makes zero LLM requests and exits 0.
- [ ] A normal probe with stale or changed accounts checks only those accounts.
- [ ] `force` checks every account.
- [ ] A 60-second timeout reuses the last result. A timeout without a prior result fails the account.
- [ ] An invalid key fails the probe, saves healthy results, and disables the failed account.
- [ ] The watcher skips a disabled account.
- [ ] The next successful probe re-enables a disabled account.
- [ ] An all-disabled pool causes the watcher exhaustion alarm.
- [ ] A missing or malformed state file stops the watcher with a named error.
- [ ] One live Actions run shows a fresh-skip job in less than 3 minutes.
- [ ] One live forced run shows a full probe job in less than 4 minutes.
- [ ] The probe log includes counts and reasons for each account outcome.

## Recommended Approach

Add a standalone `probe.yml` workflow and a versioned per-account record in `state/judge-ceilings.json`. Update the probe, ramp, ceiling reader, and watcher selection to implement freshness, bracketing, timeout reuse, partial saves, and account disabling.

## Decisions

### Primary impact
**Question**: What problem does the long probe workflow cause for you today, and who feels it most?
**Recommended**: n/a — `intent` question
**Chosen**: Runner cost
**Rationale**: The developer selected GitHub Actions runner cost as the main impact.

### Account-level concurrency assumption
**Question**: The probe runs all accounts concurrently. Wall time is the slowest account's sequential calls and ramp levels (`scripts/probe-judge.ts:225-233`, `src/judge-ramp.ts:136-159`). Keep this model?
**Recommended**: Keep
**Chosen**: Not confirmed. Keep the current model as an assumption for research.
**Rationale**: The developer said "idk i want fastest way possible". The final confirmation question timed out.

### Timeout contract replacement
**Question**: Each probe call has a 120-second timeout. A timeout counts as failed and produces `ceiling=0` (`src/judge-ramp.ts:56-90`, `src/judge-ramp.ts:147-155`). Keep this failure contract?
**Recommended**: Keep
**Chosen**: Change
**Rationale**: The developer later selected a 60-second limit and reuse of the last successful result.

### Write-before-gate clarification
**Question**: The probe writes all ceilings before it fails on any dead account (`scripts/probe-judge.ts:283-305`). Keep this write-before-gate behavior?
**Recommended**: Keep
**Chosen**: Save healthy results before a nonzero exit
**Rationale**: The developer did not understand the first wording, then chose to save healthy results when one account fails.

### Slow-account policy
**Question**: Today, one slow call can wait 120 seconds (`src/judge-ramp.ts:71`). What should happen when an account is too slow?
**Recommended**: Stop after 30 seconds
**Chosen**: Requested a recommendation
**Rationale**: The developer replied "what do you suggest".

### Reuse last result on timeout
**Question**: If an account times out, I suggest keeping its last successful result. If no result exists, the account still fails. Is that acceptable?
**Recommended**: Yes, keep it
**Chosen**: Yes, keep it
**Rationale**: This keeps repeat runs fast and avoids false failures for slow valid accounts.

### Account coverage
**Question**: Today, a probe checks every account (`scripts/probe-judge.ts:225-233`). Which accounts should a probe check?
**Recommended**: Only stale or changed accounts
**Chosen**: Only stale or changed accounts
**Rationale**: Fresh unchanged accounts do not need new network requests.

### Result age
**Question**: How old can a successful account result be before the probe checks that account again? Changed accounts always re-probe immediately.
**Recommended**: 24 hours
**Chosen**: 24 hours
**Rationale**: This balances fresh readings and fewer probe runs.

### Ramp starting point
**Question**: Today, the ramp always starts at 2 (`src/judge-ramp.ts:136-159`). Where should a required probe start?
**Recommended**: Start from last result
**Chosen**: Start from last result
**Rationale**: This optimizes repeat-run speed and accepts the need for boundary tests.

### Per-call time limit
**Question**: How long should one probe call wait before it uses the account's last result? Production calls time out after 60 seconds (`src/judge-dispatch.ts:60`).
**Recommended**: 60 seconds
**Chosen**: 60 seconds
**Rationale**: This matches the production timeout and bounds each call.

### Forced probe behavior
**Question**: The workflow has a `force` option that re-probes inside the freshness window (`.github/workflows/watch.yml`). What should `force` do after this optimization?
**Recommended**: Check every account
**Chosen**: Check every account
**Rationale**: This preserves the manual full-check override.

### All-fresh behavior
**Question**: If every account has a fresh, unchanged result, what should the probe do?
**Recommended**: Skip network calls
**Chosen**: Skip network calls
**Rationale**: This is the fastest no-op path and avoids an unnecessary state write.

### Failed ramp level
**Question**: At one test level, we send 8 requests at once. If 1 fails and 7 are still running, should we cancel the 7?
**Recommended**: Cancel the rest
**Chosen**: Let the 7 run
**Rationale**: The developer chose complete counts and easier diagnosis over fail-fast speed.

### Invalid-key policy
**Question**: If an account says its key is invalid, what should happen? Today, a dead account fails the probe (`scripts/probe-judge.ts:110-123`).
**Recommended**: Fail the probe
**Chosen**: Fail the probe
**Rationale**: This shows the broken key immediately.

### Initial scope boundary
**Question**: Which part of the workflow should this feature change?
**Recommended**: Probe job only
**Chosen**: Probe job only
**Rationale**: This limited the initial blast radius. Later decisions added the workflow split and watcher disabling.

### Whole-job time targets
**Question**: Are those time targets good?
**Recommended**: Full check under 3 minutes. Fresh-account skip under 2 minutes.
**Chosen**: Slower targets
**Rationale**: The developer selected a full check under 4 minutes and a fresh-account skip under 3 minutes.

### Probe logging
**Question**: What should the probe log show after the optimization?
**Recommended**: Counts and reasons
**Chosen**: Counts and reasons
**Rationale**: This gives useful diagnostics without full per-request noise.

### State shape
**Question**: The current ceilings file stores one number per account plus `probedAt` (`src/judge-ceilings.ts`). Where should per-account freshness and change data live?
**Recommended**: Extend the current file
**Chosen**: Extend the current file
**Rationale**: This keeps one atomic state write and accepts compatibility tests.

### Key fingerprint
**Question**: To detect a changed key without storing the key, we can store a one-way fingerprint. Is that acceptable?
**Recommended**: Yes, store a fingerprint
**Chosen**: Yes, store a fingerprint
**Rationale**: This detects key changes without storing the secret.

### State migration
**Question**: Should the first optimized run test every account one time?
**Recommended**: Yes, test all once
**Chosen**: Yes, test all once
**Rationale**: This initializes dates and fingerprints before normal freshness skips begin.

### Completion evidence
**Question**: What proof should be required before this feature is done?
**Recommended**: Tests plus one live run
**Chosen**: Tests plus one live run
**Rationale**: This combines deterministic offline tests with real Actions timing evidence.

### Workflow split
**Question**: Should this feature move the probe into a separate workflow? Today, the watcher waits for the probe on manual dispatches (`.github/workflows/watch.yml:119-120`).
**Recommended**: Separate daily probe
**Chosen**: Yes, so the watcher implicitly does not care the condition of the freshness probe
**Rationale**: The developer wants the watcher decoupled from probe freshness and failure.

### Probe frequency
**Question**: How often should only the probe run?
**Recommended**: Every day
**Chosen**: Every day
**Rationale**: This matches the selected 24-hour result age.

### Probe time
**Question**: What time should the daily probe run?
**Recommended**: 09:00 Jakarta time
**Chosen**: 07:00 Jakarta time
**Rationale**: This sets the cron time to 00:00 UTC.

### Watcher behavior after probe failure
**Question**: If the separate probe fails, what should the watcher do?
**Recommended**: Keep running
**Chosen**: Keep running
**Rationale**: The watcher uses the last committed ceilings and ignores probe failure.

### Force control location
**Question**: After the split, where should the manual `force` option live?
**Recommended**: Move it to probe
**Chosen**: Move it to probe
**Rationale**: A watcher dispatch starts only the watcher. A probe dispatch can force all accounts.

### Overlapping probes
**Question**: If a probe is already running, what should a new probe do?
**Recommended**: Skip the new run
**Chosen**: Skip the new run
**Rationale**: This avoids overlapping API load and state writes.

### Partial save on failure
**Question**: If one account has an invalid key, the probe fails. Should it still save new results for the healthy accounts?
**Recommended**: Yes, save good results
**Chosen**: Yes, save good results
**Rationale**: The watcher gets fresh ceilings for healthy accounts while the probe still fails.

### Failed-account state
**Question**: If an account fails, what should the saved ceilings file say for that account?
**Recommended**: Save ceiling 0
**Chosen**: Remove the account
**Rationale**: The developer wants the failed account out of the active pool.

### Watcher disabling scope
**Question**: A missing ceiling currently caps the account at 1 (`src/judge-ceilings.ts:70-80`). To truly remove it, the watcher must skip disabled accounts. Include that watcher change?
**Recommended**: Yes, disable failed accounts
**Chosen**: Yes, disable failed accounts
**Rationale**: This change is required to match the selected failed-account behavior.

### Disabled-account recovery
**Question**: After an account is disabled, how should it return to the watcher pool?
**Recommended**: Next successful probe
**Chosen**: Next successful probe
**Rationale**: This gives disabled accounts an automatic recovery path.

### All-disabled pool
**Question**: If every account is disabled, what should the watcher do?
**Recommended**: Fail with alarm
**Chosen**: Fail with alarm
**Rationale**: This prevents a silent fallback and uses the existing exhaustion alarm.

### Damaged state
**Question**: If the new ceilings state is damaged, what should the watcher do?
**Recommended**: Use all at ceiling 1
**Chosen**: Stop the watcher
**Rationale**: The developer selected fail-visible behavior.

### Missing state
**Question**: If the ceilings file is missing, what should the watcher do?
**Recommended**: Stop the watcher
**Chosen**: Stop the watcher
**Rationale**: This matches the selected damaged-state behavior.

### Rollout order
**Question**: The old file format will not match the new reader. How should rollout avoid stopping the watcher?
**Recommended**: Probe first, then watcher
**Chosen**: Probe first, then watcher
**Rationale**: The probe migrates the file before the new watcher reader starts.

## Open Questions

None.

## Suggested Follow-ups

None identified.

## References

- https://github.com/ukind/loker-watcher/actions/runs/50714975547/job/156493921705
- `.github/workflows/watch.yml`
- `scripts/probe-judge.ts`
- `src/judge-ramp.ts`
- `src/judge-ceilings.ts`
- `src/judge-dispatch.ts`
- `tests/probe-judge.test.ts`
- `.rpiv/guidance/scripts/architecture.md`
- `.rpiv/guidance/.github/workflows/architecture.md`
