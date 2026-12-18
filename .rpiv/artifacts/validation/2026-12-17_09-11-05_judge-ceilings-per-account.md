---
date: 2026-12-17T09:11:05+0700
author: Yogiswara Utama
commit: 022a96fe
branch: ukind/feature/fix-LLM-ceiiling
repository: feature-fix-LLM-ceiiling
topic: "Validation of Per-account judge ceilings (required account id)"
status: ready
verdict: pass
parent: ".rpiv/artifacts/plans/2026-12-16_12-39-42_judge-ceilings-per-account.md"
tags: [validation, plan, judge-ceilings, probe-judge, llm-account, id-rekey]
last_updated: 2026-12-17T09:11:05+0700
---

## Validation Report: Per-account judge ceilings (required account id)

### Implementation Status

- ✓ Phase 1: Type and parser — Fully implemented
- ✓ Phase 2: Reader rekey — Fully implemented
- ✓ Phase 3: Writer rekey — Fully implemented
- ✓ Phase 4: Fixture sweep — Fully implemented
- ✓ Phase 5: Docs and gates — Fully implemented

### Automated Verification Results

- ✓ Whole-plan typecheck: `npm run typecheck` — exit 0 (`tsc --noEmit` over src, tests, scripts)
- ✓ Whole-plan lint: `npm run lint` — exit 0 (Biome, "Checked 121 files in 83ms. No fixes applied.")
- ✓ Whole-plan test suite: `npm test` — exit 0 (1088 tests: 1087 pass, 0 fail, 1 skipped)
- ✓ Unused-export gate: `npm run knip` — exit 0
- ✓ Cycle gate: `npm run check-circular` — exit 0 ("No circular dependency found!", 48 files)
- ✓ Dependency gate: `npm run check-deps` — exit 0 ("No depcheck issue")
- ✓ No regressions detected. The 1 skipped test is a pre-existing conditional skip (`tests/login-linkedin.test.ts:114` — "POSIX mode bits are not enforced on win32"); unrelated to this plan's files.
- ✓ Working-tree scope: `git diff --stat HEAD` touches exactly the plan's declared files (24 files, 659 insertions, 142 deletions) plus the workflow's own artifacts (discover/plan/research/solutions). No out-of-scope code writes.

Manual verifications executed this run (per user request, all from the repo root):

- ✓ Phase 1 manual — an `LLM_ACCOUNTS` entry without `id`: `LLM_ACCOUNTS='[{"baseUrl":"https://api.example.com/v1","apiKey":"key","model":"model"}]' npx tsx scripts/probe-judge.ts` prints `probe: judge: LLM_ACCOUNTS[0].id must be a non-empty string` and exits 1.
- ✓ Phase 2 manual — legacy baseUrl-keyed ceilings file (temp copy, two synthetic accounts): logs exactly one `judge: no usable ceiling for account N [id] (baseUrl, model model) — capping at 1 (...)` warning per seat, both seats resolve to ceiling 1, and the load completes (`[[0,1],[1,1]]`).
- ✓ Phase 3 manual — seat-label shape: pinned by the suite itself in `tests/probe-judge.test.ts:224` (`account 1 [probe-acct] ( https://probe.api/v1 , model model)` dead-gate label) and the `committed N ceiling(s) + probedAt` log pin (the `__proto__` test); the live network probe run folds into the rollout item below.
- ✓ Phase 4 manual — `tests/judge-helpers.ts:28-32`: `fiveAccounts` carries five distinct per-seat ids (acct-one…acct-five).
- ✓ Phase 5 manual scan — the plan's portable stale-shape scan: `node -e "…baseUrl: ceiling|trimmed baseUrl…"` prints `clean` and exits 0.
- ✗ Phase 5 rollout — NOT executed; requires the GitHub secret edit and a workflow dispatch (see Manual Testing Required).

### Code Review Findings

#### Matches Plan:

- `src/judge-account.ts:9-17` — required `id: string` on the zero-import leaf, with the ceilings-file-key doc comment verbatim from the plan.
- `src/judge.ts:68-118` — parser owns identity validity (D2): `read("id")` through the trimmed helper, reserved `probedAt` literal rejection, post-trim duplicate rejection via `seenIds` Set, four-field shape error, updated doc block.
- `src/judge-ceilings.ts:62-77` — reader rekey (D6/D7): lookup on `account.id.trim()`, `probedAt` exact-key skip, file-key trim, floor-1 with the pinned warning naming id, 1-based index, baseUrl, and model — never the apiKey; module and `CeilingsFile` docs updated to the id-keyed doctrine.
- `scripts/probe-judge.ts:50-57` — the 2026-12-16 per-account-identity revision note; `:61` usage example carries `id`.
- `scripts/probe-judge.ts:131` and `:227` — both seat labels are `account N [id] (baseUrl, model model)` (D5).
- `scripts/probe-judge.ts:223-261` — writer rekey (D3/D4): `ceilingPairs` collected in the settled loop, `Object.fromEntries` build (own `__proto__` key safe), duplicate exact tuples detected via a JSON-encoded collision-free key and reported by seat label, write-before-gate order preserved (stamp → write → count log → dead gate).
- `tests/probe-judge.test.ts:151,167,194,224` — the four new pins (id-key shape with no baseUrl leak, duplicate-tuple write-then-exit-1 never printing the apiKey, hostile `__proto__` own key + committed count + JSON round-trip, dead-gate label) and the hunk-9 rekeyed `legReturning` fixture label (`:49`).
- `tests/judge-ceilings.test.ts:43,83,152,170,186,212,229,239` — reversed twin pin, seven-seat pin with `probedAt` in-file, reorder pin, old-format floor pin (no fallback), `probedAt` freshness skip, hand-built `probedAt` id defense, computed-key `["__proto__"]` reader pin.
- `src/config.ts:101-110` — JUDGE_CEILINGS_PATH doctrine rewritten to the `{id: ceiling}` map with the parser reserve note.
- `README.md:33,58` — both examples carry `{"id":"my-account-1",...}`.
- Guidance trio (`.rpiv/guidance/{src,scripts,.github/workflows}/architecture.md`) — all nine Phase 5 hunks landed: id-keyed warning fields in the rotation doctrine, `{id, baseUrl, apiKey, model}` secret shape in the Add-LLM-Account steps, the ceilingPairs/Object.fromEntries all-comment sketch with placement labels, the rekeyed probe read-out and apply steps, and the reversed twin-share sync point.
- Drift scan: no stale `of {baseUrl,` / `baseUrl: ceiling` / old `account N (<baseUrl>)` label references remain anywhere in src, scripts, README, or the guidance tree.

#### Deviations from Plan:

None. Implementation is a faithful realization of the plan.

#### Pattern Conformance:

- ✓ Test literals use computed `['__proto__']:` keys per D9 (`tests/judge-ceilings.test.ts:243`, `tests/probe-judge.test.ts:213`) — both the quoted and unquoted literal forms would trip the prototype setter.
- ✓ Offline doubles idioms preserved: `legReturning` fake probeAccount, `t.mock.method(console, ...)` capture, temp-dir write tests, deps-injected `main()` returning exit codes.
- ✓ Fail-visible and degrade-never-throws contracts unchanged: the parser throws naming `LLM_ACCOUNTS[i].id`; the reader floors with one warning; the probe writes before its gate.

#### Potential Issues:

- `state/judge-ceilings.json` is still legacy baseUrl-keyed on disk (3 keys, `probedAt: 1797396234`). From merge until the first green id-keyed probe, every seat floors at ceiling 1 with one warning per seat — the accepted FR-8/D12 degraded window; the D8 `force=true` dispatch closes it. Not a code defect; it is the rollout step below.

### Manual Testing Required:

1. Rollout (the plan's one unchecked manual item, operator-owned):
   - [ ] Add one unique `id` to each of the 7 `LLM_ACCOUNTS` secret entries (GitHub → Settings → Secrets; shape `{"id":"openrouter-main","baseUrl":...,"apiKey":...,"model":...}`)
   - [ ] Commit and push this change first (the probe reads the code from the dispatched branch)
   - [ ] Actions → watch → Run workflow with `force` checked (a fresh legacy `probedAt` would otherwise skip the probe for the 8h window)
   - [ ] Verify the probe log states `committed 7 ceiling(s) + probedAt` and the run exits 0
   - [ ] Verify `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds after the Commit ceilings step
   - [ ] Verify the next watch run shows zero missing-ceiling warnings

### Recommendations:

- Ready to commit — implementation is complete and validated.
- Run the rollout above after the commit lands; until then every seat runs at ceiling 1 (throughput only, never correctness).
