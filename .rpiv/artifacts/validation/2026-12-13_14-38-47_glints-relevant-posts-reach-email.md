---
template_version: 1
date: 2026-12-13T14:38:47+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Validation of Glints relevant posts reach email"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-13_13-51-54_glints-relevant-posts-reach-email.md"
tags: [validation, plan, glints, judge, email, index]
last_updated: 2026-12-13T14:38:47+0700
---

## Validation Report: Glints relevant posts reach email

### Implementation Status

- ✓ Phase 1: Parallel email collection + focused test matrix — Fully implemented

### Automated Verification Results

- ✓ Type checking passes: `npm run typecheck` — no errors
- ✓ Lint passes: `npm run lint` — 121 files checked, no fixes applied
- ✓ Tests pass: `npm test` — 1073 pass, 0 fail, 1 skipped
- ✓ Unused-export check passes: `npm run knip` — no unused-export findings
- ✓ Circular-dependency check passes: `npm run check-circular` — no circular dependency in 48 files
- ✓ Dependency check passes: `npm run check-deps` — no depcheck issue
- ✓ Sole-Glints relevant-only pin present: `Select-String -Path tests/index-glints.test.ts -SimpleMatch '0 relevant+located'` — count 2
- ✓ Email collection wired at all three consumers: `Select-String -Path src/index.ts -SimpleMatch 'emailMatches'` — count 5, and `Select-String -Path src/index.ts -SimpleMatch 'emailRecords'` — count 3
- ✓ No regressions detected

### Code Review Findings

#### Matches Plan:

- `src/index.ts:239` — `WatcherRun.matches` doc now states the email-eligible meaning per Hunk 1
- `src/index.ts:563-590` — `relevantLocatedRecords` and `emailRecords` are parallel collections filtered from `judged`. The email filter keys on `post.platform === "glints"`, not on stamps. Both distinct loops mirror the plan text
- `src/index.ts:563-690` — stats and the judge log read `relevantLocatedMatches`. Gate 2 reads `emailMatches.length`. Grouping reads `emailRecords`. The return reads `emailMatches.length`. All three consumers moved together
- `tests/index-glints.test.ts:737-995` — the new `glints relevant-only email eligibility` describe holds 7 cases. The sole Glints case asserts `matches: 1`, the exact subject, the `[glints]` body token, the `0 relevant+located` log line, and the saved state id. Threads and LinkedIn relevant-only cases take the Gate 2 heartbeat. `relevant=false` cases take the heartbeat at both location verdicts. The orphan, two-pair, and failed-send cases match the plan matrix
- Working tree scope — only the two declared phase files are modified. `git diff HEAD --stat` shows `src/index.ts` and `tests/index-glints.test.ts` only
- Manual capture replay executed during validation — see Manual Testing Required item 1

#### Deviations from Plan:

- `.rpiv/guidance/src/architecture.md:49` and `.rpiv/guidance/src/architecture.md:55` — non-blocking documentation drift. The funnel snippet still shows `if (matches.length === 0)` and `await sendDigest(matches, …)`. The shipped code reads `emailMatches` and sends per-surface digests. The remedy is documentation text only. The guidance file sits outside the plan write-set. This deviation does not force a fail verdict
- No other deviation. The `relevantRecords` name has no match in `src/`, `tests/`, or `.rpiv/guidance/`. The old Gate 2 `matches` flow has no match in `src/`

#### Pattern Conformance:

- ✓ The two distinct loops in `src/index.ts:563-590` mirror the `candidatePosts` / `candidateSeen` loop above them — same first-wins `Set` shape, same comment role for count units
- ✓ The platform-keyed email filter mirrors the notify platform filter form already in `runWatcher` — `post.platform` decides eligibility, stamps decide routing only
- ✓ The two-pair test mirrors `verdictByPair` in `tests/index-notify.test.ts:522-540` — system-message keyword discrimination, never call order
- ✓ The orphan test mirrors the D3 orphan pin shape in `tests/index-notify.test.ts:328-378` — one `console.warn` capture, exact warn text, state still saved
- ✓ The failed-send test mirrors the FR7 shape in `tests/index-notify.test.ts:380-432` — throwing transport, `/email: failed to send/` reject, state file absent after the reject
- ✓ The two-pair distinct-count test mirrors `tests/index-notify.test.ts:655-685` — two records, one post, `matches: 1`

### Manual Testing Required:

1. Deterministic capture replay (local only, never `npm test`):
   - [x] Executed during validation in `.rpiv/tmp/` against `captures/20261212T043135Z/003-all.json` — candidate `9daa71d2-3725-4637-9842-293089fe8119`, `createdAt=2026-12-11T06:31:17.134Z`, pinned `now` one hour after `createdAt` (inside the 72h recency window). Forced verdict `{relevant:true, locationOk:false}`. The bulk call ran once with `bulkRegexIds=0` (the 16+ digit regex finds no UUID), then the single-post fallback branch ran once (`fallbackCalls=1`) and returned the forced verdict. Result: `run={"judged":1,"matches":1,"skipped":0,"saved":true}`, subject `1 new job post — glints: "all"`, one `[glints]` body item with the real candidate title, judge log `0 relevant+located`, state file contains the candidate id. Scratch harness, state file, and health file in `.rpiv/tmp/` were deleted after the run and confirmed absent
2. Bounded live run after deploy:
   - [ ] First completed `watch.yml` run logs the Glints leg lines. Leg lines only — not bypass proof. Claim live bypass only against a known relevant-only fixture or capture. Not executed. No live verification is claimed

### Recommendations:

- Ready to commit — implementation is complete and validated
- Update the stale funnel snippet in `.rpiv/guidance/src/architecture.md:49-55` in a separate documentation edit (`emailMatches` Gate 2, per-surface digest send). Non-blocking
- After deploy, dispatch `watch.yml` and check the first completed run for the Glints leg lines. Keep the live item unchecked until a known relevant-only fixture proves the bypass live
