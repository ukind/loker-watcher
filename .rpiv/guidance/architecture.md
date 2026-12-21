# Project Overview

loker-watcher: a TypeScript ESM pipeline (Node >= 22, strict TS) that watches Indonesian job-hunting surfaces on Threads, LinkedIn, and Glints every 10 minutes from GitHub Actions, judges candidates in bulk against the configured keywords through an OpenAI-compatible LLM (an account pool where a 429 cools the account and calls park past cooldowns on a shared wait budget), and emails new matches as a plain-text digest. Committed state is four files with one hosted writer each, plus a fifth file
written by the PC loop. This table is the canonical state reference; README
and AGENTS link here instead of restating it.

| File | Writer | Committed back by | Absent or malformed |
|---|---|---|---|
| `state/seen-posts.json` | watch run, after match runs | watch job Commit state step | absent starts fresh; a bad schema version fails visibly |
| `state/judge-ceilings.json` | standalone probe workflow | probe workflow | missing, legacy, malformed, partial, or unsupported state fails the watcher before Gate 1 |
| `state/judge-health.json` | watch run flush (success path; best-effort on exhaustion) | watch job (Commit state step on success, Commit health step on failure) | reads as everything healthy, never fails a run |
| `state/glints-leg.json` | watch run fetch stage, change-gated | watch job Commit state step | reads as no episode open, never fails a run |
| `state/linkedin-posts.json` | always-on PC loop, dedicated clone of main (hosted run only reads it) | PC loop push | absent or stale degrades to a threads-only run with one log line |

## Architecture

```
.github/workflows/  # ci.yml gate + watch.yml: cron */10 → npx tsx src/index.ts → state commit-back via scripts/commit-state-rebase.sh + probe.yml (standalone daily probe at 07:00 Jakarta, manual force, CAS lock, failure-aware commit, intended-blob proof) + probe-glints.yml (dispatch-only transport spike: no cron, no state write, requires the GLINTS_SESSION_STATE secret — the authenticated gate; captures uploaded as an artifact)
src/                # the pipeline: fetch (threads Playwright walks + the PC-linked linkedin payload read + the hosted glints walk — anonymous by default, authenticated 'all' when GLINTS_SESSION_STATE resolves: a page-issued searchJobsV3 GraphQL POST per surface + the detail-page enrichment; the acquisition span lives in watcher-acquisition.ts, pair tasks in judge-tasks.ts, the shared capture core in capture-core.ts, the log seam in logger.ts) →
                    #   extract → dedupe → recency → seen → judge (orchestration + prompts + dispatch) →
                    #   notify → persist
tests/              # offline unit suite (node:test via tsx), ~1:1 with src module names + script/hook subprocess tests
scripts/            # commit-state-rebase.sh (commit-back body for ALL FOUR state files: rebase + skip + push + one internal retry), probe-judge.ts (LLM endpoint gate → state/judge-ceilings.json), the PC-local LinkedIn leg (fetch/watch/probe/login/chain), the glints pair (probe-glints.ts the live spike, replay-glints.ts the offline replay) + the internal replay pair (replay-skeleton.ts, replay-report.ts — no npm scripts), + Claude Code hooks
.claude/, .cursor/, # agent meta: hook registration + agents/commands/skills | editor rules | husky pre-commit
.husky/             #   (lint-staged)
biome.json, .madgerc, # lint+format scope (biome runs over src tests scripts wholesale) | the madge
TECH_DEBT_AUDIT.md #   type-import skip | the root tech-debt audit ledger (the F-numbers' owning artifact)
state/              # runtime state only: seen-posts.json (watch job) + judge-ceilings.json (probe job) + judge-health.json (watch job) + glints-leg.json (watch job, the fetch stage) + linkedin-posts.json (PC loop, its own clone of main — the hosted run only reads it)
```

Untracked by decision: `.rpiv/tmp/` scratch and `.codebase-memory/graph.db.zst` (the local graph index, rewritten on reindex) must not be re-added. `.rpiv/artifacts/` stays tracked.

Detailed guidance:
- `.rpiv/guidance/src/architecture.md` — pipeline stages, funnel gates and ordering, DI seams, judge cooldown+park + health circuit, platform fetchers
- `.rpiv/guidance/tests/architecture.md` — offline suite rules, doubles idioms, coverage map
- `.rpiv/guidance/.github/workflows/architecture.md` — triggers, permissions, secret mapping, standalone probe topology, CAS lock, intended-blob proof, state commit-back (script invocation)
- `.rpiv/guidance/scripts/architecture.md` — the probe workflow, PC-local scripts, and hook exit-code contracts

## Commands

| Command | What it does |
|---|---|
| `npm test` | unit tests (node:test via tsx; offline and deterministic) |
| `npm run typecheck` | `tsc --noEmit` over src, tests, and scripts/ |
| `npm run lint` | Biome check over src, tests, and the enumerated scripts/ entries + hooks |
| `npm run format` | `biome format --write` in place over the enumerated lint scope (src, tests, and the scripts list — see package.json) |
| `npx biome check --write <path>` | scoped check+fix for the given files (the lint-staged form) |
| `npm run knip` | unused-export check (CI gate; runs on defaults, no config file; `check-circular` and `check-deps` run after it) |
| `npm run check-circular` | `madge --circular src` (CI step after knip; fails the job on a cycle) |
| `npm run check-deps` | `depcheck` (CI step after knip; fails the job on an unused dependency) |
| `npm run coverage` | non-gating coverage report (ci.yml runs it with `continue-on-error: true`) |
| `npm start` | run the watcher locally (needs LLM_* and GMAIL_* env vars; an absent or stale `state/linkedin-posts.json` degrades to a threads-only run with one log line) |
| `npx tsx scripts/probe-judge.ts` | select forced, missing, changed, disabled, or stale accounts; write complete versioned state; exit 1 on a dead account (needs LLM_ACCOUNTS) |
| `npx tsx scripts/probe-judge.ts --check-only` | read-only eligibility gate: exit 0 for no work, 2 for work, 1 for an error |
| `npm run fetch-linkedin` / `watch-linkedin` | PC leg: one LinkedIn fetch tick / the always-on loop (tick + wake band from `watcher.config.json`, 60 min default) from a dedicated clone of main |
| `npm run probe-linkedin` | gate the LinkedIn browser walk: a read-only walk over the configured linkedin keywords in config order until one clears the floor; exit 1 on a checkpoint wall, a dead session, a faulted walk, or fewer than 10 posts |
| `npm run reset-linkedin` | the operator reset: deletes the cookie file, the browser profile, and the halt latch, in that order |
| `npm run replay-linkedin` | offline replay of a capture session: re-runs the parser over every recorded body |
| `npm run probe-glints` | the Glints transport spike: a read-only walk over the configured glints surfaces through the same function the pipeline calls (`fetchGlintsPosts`); exit 1 naming the gate on a challenge (`BLOCKED`) or every surface faulted (`FAULTED`); dispatch it from the probe-glints workflow or run it locally |
| `npm run replay-glints` | offline replay of a glints capture session: re-runs both parsers over every recorded body under `captures/<stamp>/` |
| `npm run login-linkedin` | headed cookie harvest: the operator logs in by hand; writes the cookie file + the `.env` line |
| `npm run linkedin-chain` | one-command operator chain: login hold -> probe -> exactly one fetch tick, in order, from a dedicated clone of main; a quiet-zero tick is a reported no-op (exit 0); any stage failure exits 1 naming the gate (real TTY for the login hold) |
| `npx playwright install chromium` | one-time browser install for local runs |

## Business Context

A scheduled GitHub Actions run is the only hosted runtime. Zero-match runs email a status digest (the heartbeat) instead — `HEARTBEAT_ENABLED` unset means enabled. A dark LinkedIn leg (absent or stale `state/linkedin-posts.json` — the PC loop is off) degrades to a threads-only run with one log line; the heartbeat still fires and renders the leg state. A blocked Glints leg (the Cloudflare challenge — the walk is challenged and the explore-capture fallback cannot recover) degrades the run the same way and sends ONE alarm per episode (the committed `state/glints-leg.json` bit; the heartbeat renders the leg line). The first hosted run that turns `platforms.glints` on waits for a green probe-glints dispatch (the live spike, now the AUTHENTICATED gate — it requires the `GLINTS_SESSION_STATE` secret; the hosted run maps the same secret and falls back to the anonymous walk while it is unset); until then the flag stays false and the arm stays empty. Operator configuration lives in `watcher.config.json`; a typo stops the run with an error that names the problem. Repo doctrine: probe-measured values are committed data, not env knobs (per-account judge ceilings in `state/judge-ceilings.json`, per-account freshness stamped with `probedAt`); the operator-configurable keys live in `watcher.config.json` (`keywords`, `surfaces`, `platforms`, `recencyHours`, `reasoningEffort`, `scrollRounds`, `linkedinWakeMinMinutes` / `linkedinWakeMaxMinutes`); the remaining tuning values are hard-coded module constants (`ENRICHMENT_CAP`, `AUTHENTICATED_ALL_MAX_PAGES`, `WAIT_BUDGET_MS`, the 86400-second per-account stale window).

## Capture retention (canonical)

Both capture sinks share one policy, implemented once in `src/capture-core.ts` (F002 — both platform capture modules delegate to it): keep the newest 20 session stamps under
`captures/` and prune the rest after every write; a body over 8 MB (measured
in UTF-8 bytes) is skipped whole with one warning, never truncated. At the
measured ~85 MB per LinkedIn walk, 20 sessions is ~1.7 GB steady state on the
PC; the hosted Glints runner is ephemeral (fresh tree every tick), so
retention binds local runs only. README runbooks link here instead of
restating the numbers.

## State history policy (N043, decided 2026-11-13)

`state/seen-posts.json` is rewritten and committed on every match run (1273 commits at the run-6 audit). `.git` measured 189 MB, of which 172 MB was loose objects (`size-pack` 12.4 MiB).

The policy is **gc once, document, no schedule**:

- One `git gc --aggressive` reclaims the loose objects. Run it from a full clone, never from a shallow one.
- No scheduled gc. A cron job that rewrites `.git` on a public repo is a new failure mode for a cost that grows slowly.
- Revisit trigger: re-gc at 150 MiB loose or 30 s checkout. The options then are a periodic squash of `state/` commits via `git-filter-repo`, or moving seen-state out of git (cache/artifact — a redesign).

F001 gc record: baseline measured 2026-12-09 in the feature worktree —
`git count-objects -v` reported `count: 7103`, `size: 826246` (KiB loose,
greater than the 150 MiB trigger above), `in-pack: 14220`, `packs: 19`. The
operator `git gc --aggressive` from a full clone (never a shallow clone,
never the shared worktree) had not run yet at design time. After it runs,
append the execution date and the post-gc `git count-objects -v` output here.
Executed 2026-12-09: `git gc --aggressive` ran in a fresh full local clone
(`git clone --no-local`, `is-shallow-repository: false`) made from the feature
worktree. The shared repository was not gc'd. Source loose size at execution:
`count: 7255`, `size: 854464` KiB. Post-gc `git count-objects -v` in the clone:
`count: 0`, `size: 0`, `in-pack: 19942`, `packs: 1`, `size-pack: 77069`,
`prune-packable: 0`, `garbage: 0`, `size-garbage: 0`. Loose size after gc:
0 KiB. The clone was deleted after capture. Run gc in the operator full clone
to reclaim the shared repository loose objects.

<important if="you are adding a new pipeline stage end-to-end">
1. Stage code and funnel wiring — see `.rpiv/guidance/src/architecture.md` ("Adding a New Pipeline Stage")
2. Tests — see `.rpiv/guidance/tests/architecture.md` ("Adding a Test for a New src Module")
3. Gates: `npm run typecheck && npm run lint && npm test` locally; CI adds knip, `npm run check-circular`, and `npm run check-deps` after them
</important if>

<important if="you are adding a new platform surface">
1. Fetcher, parser, and session policy — see `.rpiv/guidance/src/architecture.md` ("Adding a New Platform Fetcher")
2. Config key or surface type — see `.rpiv/guidance/src/architecture.md` ("Adding a New Surface Type or Config Key")
3. Secret/env mapping — see `.rpiv/guidance/.github/workflows/architecture.md` ("Adding a Secret or Env Var")
</important if>

<important if="you are adding or changing environment variables or secrets">
1. `ENV_NAMES` and the resolver contracts — see `.rpiv/guidance/src/architecture.md` ("Adding a New Env Var or Service Client")
2. `watch.yml` env mapping and GitHub secret setup — see `.rpiv/guidance/.github/workflows/architecture.md` ("Adding a Secret or Env Var")
</important if>

<important if="you are adding a PC-local script">
1. Script shape, entry guard, exit contract, alarm policy — see `.rpiv/guidance/scripts/architecture.md` ("Adding a PC-local Script")
2. Its offline test — see `.rpiv/guidance/tests/architecture.md` ("Adding a Test for a scripts/ CLI Entry Point")
</important if>

<important if="you are running the judge probe or changing judge ceilings">
1. Run the probe — the standalone probe workflow commits the readings itself — see `.rpiv/guidance/scripts/architecture.md` ("Running the Judge Probe and Applying the Reading")
2. Where the ceilings commit lands, the CAS lock, and the intended-blob proof — see `.rpiv/guidance/.github/workflows/architecture.md` ("The probe workflow: selection, lock, publication, and proof")
</important if>
