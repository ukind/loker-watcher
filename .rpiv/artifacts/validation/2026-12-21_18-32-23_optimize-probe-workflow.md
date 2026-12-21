---
date: 2026-12-21T18:32:23+0700
author: Yogiswara Utama
commit: 72c0c2e0
branch: ukind/feature/optimize-probe
repository: feature-optimize-probe
topic: "Validation of Optimize probe workflow"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-21_15-55-35_optimize-probe-workflow.md"
tags: [validation, plan, probe, account-pool, github-actions, state, watcher]
last_updated: 2026-12-21T18:32:23+0700
---

## Validation Report: Optimize probe workflow

### Implementation Status

- ✓ Phase 1: Ceilings state contract — Fully implemented.
- ✓ Phase 2: Ramp timeout and warm bracketing — Fully implemented.
- ✓ Phase 3: Probe selection and complete-state saves — Fully implemented.
- ✓ Phase 4: Watcher admission and disabled masking — Fully implemented.
- ✓ Phase 5: Workflow, lock, publication, and docs — Fully implemented. Live Actions checks remain pending.

### Automated Verification Results

- ✓ Type checking: \`npm run typecheck\` — exit 0.
- ✓ Phase 1 tests: \`npx tsx --test tests/judge-ceilings.test.ts tests/judge.test.ts\` — 82 passed, 0 failed.
- ✓ Phase 1 lint: \`npx biome check src/judge-ceilings.ts src/config.ts src/judge.ts src/judge-account.ts tests/judge-ceilings.test.ts tests/judge.test.ts\` — 6 files checked, no fixes.
- ✓ Phase 2 tests: \`npx tsx --test tests/judge-ramp.test.ts\` — 25 passed, 0 failed.
- ✓ Phase 2 lint: \`npx biome check src/judge-ramp.ts tests/judge-ramp.test.ts\` — 2 files checked, no fixes.
- ✓ Phase 3 tests: \`npx tsx --test tests/probe-judge.test.ts\` — 36 passed, 0 failed.
- ✓ Phase 3 lint: \`npx biome check scripts/probe-judge.ts tests/probe-judge.test.ts\` — 2 files checked, no fixes.
- ✓ Phase 4 tests: \`npx tsx --test tests/index-health.test.ts tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts tests/judge-availability.test.ts\` — 75 passed, 0 failed.
- ✓ Phase 4 lint: \`npx biome check src/index.ts tests/index-health.test.ts tests/index.test.ts tests/index-notify.test.ts tests/index-glints.test.ts\` — 5 files checked, no fixes.
- ✓ Availability timeout: \`npx tsx --test tests/judge-availability.test.ts\` — 13 passed, 0 failed.
- ✓ Full lint: \`npm run lint\` — 122 files checked, no fixes.
- ✓ Full tests: \`npm test\` — 1,142 passed, 0 failed, 1 skipped. The skip is the POSIX mode test on Windows.
- ✓ Unused exports: \`npm run knip\` — exit 0.
- ✓ Circular dependencies: \`npm run check-circular\` — 48 files processed, no cycle found.
- ✓ Dependencies: \`npm run check-deps\` — no issue found.
- ✓ Workflow tests: \`npx tsx --test tests/probe-workflow.test.ts\` — 10 passed, 0 failed.
- ✓ No regressions detected in the offline suite.

### Code Review Findings

#### Matches Plan:

- \`src/judge-ceilings.ts:114-157\` implements exact versioned and legacy recognition. Unknown fields are ignored. Malformed known fields are rejected.
- \`src/judge-ceilings.ts:185-215\` implements strict watcher admission. Missing, legacy, invalid, and incomplete records fail before judge use.
- \`src/judge-ceilings.ts:226-265\` implements normalized fingerprints and canonical probe selection. The 24-hour boundary and future timestamps match the plan.
- \`src/judge-ceilings.ts:304-321\` implements canonical no-op detection. Atomic writes preserve byte identity when content does not change.
- \`src/judge-ramp.ts:59-102\` implements the 60-second probe timeout. Timeout identity requires \`TimeoutError\` or an aborted \`AbortError\`.
- \`src/judge-ramp.ts:227-296\` implements warm bracketing and the cold 2-to-32 ramp. Each level drains all peers before classification.
- \`scripts/probe-judge.ts:330-542\` implements selection, concurrent probes, complete-state assembly, and write-before-failure. Timeout reuse preserves the complete prior record.
- \`src/index.ts:393-406\` reads admission once before health and the all-disabled check. The all-disabled error precedes the parked return and Gate 1.
- \`src/index.ts:522-557\` removes disabled accounts from availability input. Availability failures remap to canonical account numbers. Disabled and availability failures merge for the alarm.
- \`.github/workflows/probe.yml:36-220\` implements eligibility, CAS lock, recheck, probe, commit, blob proof, lock release, and final failure enforcement in the planned order.

#### Deviations from Plan:

- None. The implementation matches the plan. Live Actions procedures remain pending under Manual Testing Required.

#### Potential Issues:

- \`.rpiv/guidance/.github/workflows/architecture.md:109,130\` still uses the old step name \`Commit ceilings\`. The actual workflow step is \`Commit complete probe state\` at \`.github/workflows/probe.yml:162\`. This is a documentation-only issue and does not affect the verdict.

### Manual Testing Required:

Offline manual verification completed:

1. State and selection behavior:
   - [x] Versioned shape matches D1, D2, and D4.
   - [x] Unknown fields are ignored. Malformed known fields are rejected.
   - [x] Hostile \`__proto__\` ids remain own keys.
   - [x] Account ids and record fields keep deterministic order.
   - [x] Key, model, and normalized endpoint changes alter the fingerprint.
   - [x] Raw keys, endpoints, models, and bearer values stay out of state and logs.
   - [x] Exactly 24 hours is fresh. Older and future timestamps are stale.
   - [x] Mixed selection preserves canonical account indexes.

2. Probe behavior:
   - [x] Fresh skip makes zero probe calls and zero writer calls.
   - [x] Timeout reuse preserves timestamp, fingerprint, and enabled state.
   - [x] Hard failure keeps a prior measurement only when the fingerprint matches.
   - [x] One failed account is disabled while healthy peer results persist before exit 1.
   - [x] Warm prior ceiling 4 runs L4, then L8 when clean or L2 when L4 refuses.
   - [x] Ramp logs identify each level and omit API keys.

3. Watcher behavior:
   - [x] Admission runs once before health, parked return, and Gate 1.
   - [x] A disabled middle account is absent from availability input.
   - [x] Local availability account 2 remaps to canonical account 3.
   - [x] All-disabled failure occurs after health and before parked return or Gate 1.
   - [x] All-disabled runs make zero availability calls and write no seen state.
   - [x] The all-disabled alarm reports \`3 of 3 accounts failed\`.

4. Workflow behavior:
   - [x] Static review confirms eligibility, lock, recheck, probe, commit, verify, release, and enforce order.
   - [x] Static tests confirm no watcher dependency and no queueing concurrency group.
   - [x] Static tests confirm commit-on-failure and intended local and remote blob proof.

Live Actions verification pending:

1. Deployment prerequisites:
   - [ ] Commit and push \`.github/workflows/probe.yml\`.
   - [ ] Confirm \`gh workflow list --all\` includes \`probe\`.
   - [ ] Run the checks in a same-day remediation window.

2. Live probe procedures:
   - [ ] Run one fresh-skip dispatch. Require zero LLM calls, zero state writes, and duration below 3 minutes.
   - [ ] Run one forced dispatch. Require every account to run and the intended blob at remote HEAD. Require duration below 4 minutes, or record the overrun.
   - [ ] Inject one account failure. Require healthy results to persist, the failed account to be disabled, and the complete blob to reach remote HEAD before exit 1.
   - [ ] Start a second probe during a live probe. Require strict skip and no state mutation.
   - [ ] Deploy the probe first. Verify the remote versioned blob. Deploy the strict watcher reader last.

Live procedures could not run in this session. \`gh workflow list --all\` returned only \`ci\`, \`probe-glints\`, and \`watch\`. The remote branch has no head. \`.github/workflows/probe.yml\` is uncommitted. \`LLM_ACCOUNTS\` is unset. The safety net blocked the \`.env\` presence check, and no workaround was attempted.

### Recommendations:

- Ready to commit. The implementation is complete and passes all offline gates.
- Run the live Actions checklist after the probe workflow is deployed.
- Update the two stale \`Commit ceilings\` documentation references to \`Commit complete probe state\`.
