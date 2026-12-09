---
template_version: 1
date: 2026-12-09T10:24:41+0700
author: Yogiswara Utama
commit: d0f5496
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validation of add-glints-surface"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-08_16-16-41_add-glints-surface.md"
tags: [validation, plan, glints, fetcher, graphql, enrichment, capture, hosted-walk, cloudflare]
last_updated: 2026-12-09T10:24:41+0700
---

## Validation Report: add-glints-surface

### Implementation Status

- ✓ Phase 1: Config closed set — Fully implemented
- ✓ Phase 2: Pure parser — Fully implemented
- ✓ Phase 3: Capture sink — Fully implemented
- ✓ Phase 4: Enrichment walk — Fully implemented
- ✓ Phase 5: Leg state + episode — Fully implemented
- ✓ Phase 6: Surface walk — Fully implemented
- ✓ Phase 7: Fetch orchestration — Fully implemented
- ✓ Phase 8: Rendering — Fully implemented
- ✓ Phase 9: Pipeline wiring — Fully implemented
- ✓ Phase 10: Probe spike — Fully implemented
- ✓ Phase 11: Replay — Fully implemented
- ✓ Phase 12: Docs lockstep — Fully implemented

### Automated Verification Results

- ✓ Typecheck: `npm run typecheck` — exit 0, no errors
- ✓ Lint: `npm run lint` — exit 0, 102 files checked, no fixes applied
- ✓ Full suite: `npm test` — 919 pass, 0 fail, 212 suites (matches the Phase 11 and Phase 12 counts)
- ✓ Knip: `npm run knip` — exit 0
- ✓ Literal grep criteria, phases 2 to 12: all hits match the plan (specimens under Matches Plan; one count exception under Deviations)
- ✓ No regressions detected: every per-phase suite is a subset of the full 919-test run

### Code Review Findings

#### Matches Plan:

- src/linkedin-payload.ts:81 — the stamp closed set admits "glints"
- watcher.config.json:185 — platforms.glints is false (the spike gate holds); the manual config load prints 3 glints surfaces, 30 surfaces total
- src/glints-parser.ts:179 — the shapeFault arm of SearchJobsResult; src/glints-parser.ts:202 returns it (the schema-break tripwire)
- src/glints-walk.ts:347 — the primary arm rides page.evaluate; src/glints-walk.ts:404 attaches the fallback listener; src/glints-walk.ts:456 writes kind "fallback"; src/glints-walk.ts:137 defines GlintsBlocked
- src/fetch-glints.ts:392 — sendGlintsBlockedAlarm call sits above flushGlintsLeg at src/fetch-glints.ts:416 (send-then-flush, D5); graph locates fetchGlintsPosts at src/fetch-glints.ts:244-423 with caller scripts/probe-glints.ts runProbe
- src/index.ts:265 — the three-way startup platforms log; src/index.ts:272 — the raw surfaces line; src/index.ts:304 and src/index.ts:361-366 — glintsLeg catch assignments; config.platforms.glints count is 4 (log, partition, parked gate, notify filter)
- src/glints-leg.ts:236 — glintsEpisodeAlarmDue reads the pre-write snapshot (one alarm per episode)
- scripts/commit-state-rebase.sh:100 — the conflict-skip case arm carries state/glints-leg.json; .github/workflows/watch.yml:252-253 — the guarded Commit state add
- src/email.ts:137 — the [glints] platform token; src/pipeline-helpers.ts:18 — the glints/ surface label; src/heartbeat.ts:141 — the Glints leg line
- scripts/replay-glints.ts:131 and scripts/replay-glints.ts:118 — both parsers ride the replay dispatch; writeFile count is 0 (read-only)
- All 48 files declared across the 12 phases exist in the working tree; the dirty set is those files plus the 5 run artifacts only

#### Deviations from Plan:

- scripts/probe-glints.ts — grep -c "env: {}" returns 2, and the Phase 10 criterion counts 1 (hits: 132: // env: {} is the read-only posture: resolveEmailConfig({}) throws 136: env: {},). One hit is the doc comment at line 132; the code hit at line 136 passes an empty env, so the blocked alarm still cannot send. Count drift only. No action required.
- .github/workflows/probe-glints.yml and scripts/probe-glints.ts — grep counts for "cron" (2) and "state/glints-leg.json" (2) exceed the criterion lead numbers (0), and both hits are doc comments. The Phase 10 bullets already acknowledge these hits. No action required.

#### Pattern Conformance:

- ✓ Module headers, seam deps objects, and tagged-error placement mirror the LinkedIn siblings (src/glints-parser.ts against src/linkedin-parser.ts; src/fetch-glints.ts against src/linkedin-fetch.ts)
- ✓ Atomic writes ride the shared stateTempPath helper (src/glints-capture.ts:56, src/glints-leg.ts:51)
- ✓ Pure modules import no Playwright: grep -c "playwright" returns 0 for glints-capture, glints-enrich, glints-walk, and fetch-glints
- ✓ Test suites sit 1:1 with module names under tests/ and stay offline inside the 919-test run

### Manual Testing Required:

1. Actions spike:
   - [ ] Push the branch and dispatch probe-glints from GitHub Actions. Confirm a green run and the glints-captures artifact.
   - [ ] Download the artifact. Run npx tsx scripts/replay-glints.ts captures/<stamp>/ on the extracted session.
2. Flag flip:
   - [ ] Set platforms.glints to true in watcher.config.json only after step 1 passes. The committed value stays false until then (watcher.config.json:185).
3. First hosted run:
   - [ ] Confirm the run finishes inside the time envelope with the glints leg on.
   - [ ] Confirm a real glints match digest carries the [glints] token and the detail facts.
   - [ ] Confirm a forced dark leg degrades the run and sends one alarm only. (The offline suites already pin this behavior.)

Verified manually in this validation session (completed, not pending):

- Live local probe: `npm run probe-glints` exited 0. Literal verdict line: `probe: all checks passed`. Leg detail: 3 surface(s) walked, 3 enriched of 87 candidates. state/glints-leg.json stayed absent.
- Manual config load: glintsCount=3, flag=false, totalSurfaces=30. watcher.config.json parses as valid JSON.
- Replay checks: the bare invocation exits 1 with the usage line; an empty session exits 0 with 0 capture files.
- Local probe capture replayed clean (captures/20261209T032915Z/): the replay command exited 0 and re-ran both parsers over the recorded bodies. Probe captures were deleted after the replay.

### Recommendations:

- Ready to commit. Implementation is complete and validated. Group the working tree into atomic commits next (the changes are still uncommitted at d0f5496).
- Do not flip platforms.glints before a green Actions dispatch (Manual Testing Required, step 1).
- Optional cosmetic fix: update the Phase 10 env count in the plan record from 1 to 2.
