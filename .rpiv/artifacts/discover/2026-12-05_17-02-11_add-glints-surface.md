---
date: 2026-12-05T17:02:11+0700
author: Yogiswara Utama
commit: d0f5496
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Add Glints as a watched platform surface"
tags: [intent, frd, glints, fetcher, config, judge, email]
status: ready
last_updated: 2026-12-05T17:02:11+0700
last_updated_by: Yogiswara Utama
---

# FRD: Add Glints as a watched platform surface

## Summary
Glints (glints.com) joins Threads and LinkedIn as a third watched platform. A new Glints leg fetches postings from configured keyword searches plus the main job board, follows each candidate to its detail page for salary, requirements, and location, and feeds the enriched text through the existing platform-agnostic judge. New matches appear in the regular digest email marked [glints]. The walk host (hosted cron walk vs PC leg) is deferred to research because Glints requires login and the choice depends on Glints's actual bot defenses.

## Problem & Intent
The developer's own words: "glints have my job offer that not available in linkedin or thread". Glints carries job postings that never appear on the two currently watched surfaces, so the watcher misses roles by construction. The person hit by this is the developer themselves — the digest is their own job-hunting instrument, and a whole platform of offers is invisible to it.

## Goals
- Glints postings reach the digest email, judged against the same configured keywords as Threads and LinkedIn
- Each candidate is enriched from its Glints detail page (salary, requirements, location) BEFORE judging, so the verdict and the digest both carry the richer text
- Both keyword search surfaces and the main Glints job board are watched
- A dark Glints leg (expired session, login wall, block) degrades the run, never fails it, and alarms once per episode

## Non-Goals
- No applying to jobs, no form submission, no write actions on Glints
- No separate Glints-only alert channel — matches ride the existing digest
- No judge prompt changes — the judge stays platform-agnostic
- No separate dedupe/recency/seen-state treatment — Glints rides the existing funnel

## Functional Requirements
1. The system SHALL accept a new surface type in watcher.config.json whose entries name Glints search queries, validated by readSurfaces with the file path + key in the error, and a platforms.glints boolean flag validated by readPlatforms.
2. The system SHALL mint Post rows with platform: "glints", a stable dedup-safe id, text, author, permalink, timestamp, and per-surface stamps, following the existing Post contract (src/types.ts).
3. The system SHALL fetch Glints postings from the configured search surfaces and the main job board each tick, using the operator's Glints session (login required; the operator logs in by hand in a headed harvest step).
4. The system SHALL visit each candidate's Glints detail page before judging and merge the captured salary, requirements, and location into the post text the judge and the digest see.
5. The system SHALL pass Glints posts through the existing bulk judge unchanged (same keywords, same negativeKeywords, same verdict shape).
6. The system SHALL render Glints matches in the digest with a [glints] platform token and a subject suffix rule matching the LinkedIn convention (suffix rides only when at least 1 Glints match).
7. The system SHALL render the Glints leg status in the heartbeat (ok / absent / stale / blocked) alongside the LinkedIn leg line.
8. The system SHALL degrade to a threads+linkedin run when the Glints leg is dark, log one line naming the cause, and send exactly one alarm email per episode for a persistent session death.
9. The system SHALL provide a login-harvest step (headed browser, operator logs in by hand, 2FA included) that captures the Glints session into storage OUTSIDE the repo — a cookie/storage file on the PC or a GitHub Actions secret, per the walk-host decision — never committed.

## Non-Functional Requirements
- **Performance**: detail-page enrichment adds one paced page load per candidate per tick; pacing must keep the run inside the GitHub Actions window and stay polite to Glints (the repo's precedent is a 5-15s shared pacing gate, src/linkedin-fetch.ts:53-61).
- **Security**: the Glints session is the operator's own credentials; storage stays outside the repo (a PC file under C:/loker-secrets or a GitHub Actions secret). Never commit credentials, cookies, or browser storage state. No write actions on Glints.
- **UX / Accessibility**: no UI; the operator-facing surfaces are the digest email, the heartbeat, and the alarm.
- **Reliability**: parsers never throw (drop+count, the guarded mintPost doctrine); a dark leg never fails the run; one alarm per episode, not per tick.

## Constraints & Assumptions
- Node >= 22, ESM, strict TS flags on (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax) — the new code must pass npm run typecheck, npm run lint, npm test, and knip.
- No new runtime dependency without a stated need in the PR description; Playwright is already present (three dynamic-import quarantine sites).
- Glints REQUIRES login (operator stated; the operator offered their own credentials and will log in by hand).
- ASSUMPTION (research must verify): Glints postings and detail pages are reachable to a logged-in browser walk; the id scheme, page structure, and bot defenses are unknown until probed.
- Single-writer-per-state-file discipline: a Glints payload (if the PC-leg shape wins) needs its own state file with its own writer, never sharing the seen-posts/ceilings/health writers.

## Acceptance Criteria
- [ ] watcher.config.json carries valid glints surface entries and platforms.glints: true; an invalid entry exits nonzero with an error naming the file and key
- [ ] npm test passes with a new tests/fetch-glints.test.ts (or glints-*.test.ts) covering the parser and the enrichment merge, offline with staged fixtures
- [ ] npm run typecheck and npm run lint pass
- [ ] A staged Glints body parses to Post rows with platform "glints", non-empty text/author/permalink, parseable timestamps, and per-surface stamps; bad rows drop with a count, never a throw
- [ ] Enriched candidates carry detail-page facts (salary, requirements, location) in the text the judge consumes and the digest renders
- [ ] The digest shows Glints matches with a [glints] token; the subject suffix rides only when at least 1 Glints match
- [ ] The heartbeat renders the Glints leg status line
- [ ] A dark Glints leg (absent/stale/blocked) yields a threads+linkedin run with one log line, and a persistent session death sends exactly one alarm per episode
- [ ] No Glints credentials, cookies, or browser storage state are committed to the repo

## Recommended Approach
A new Glints leg built as the third platform alongside threads and linkedin: a "glints" surface type + platforms.glints flag in config-file.ts, a platform: "glints" literal on Post, a pure parser plus a walk with a per-candidate detail-page enrichment phase, the existing platform-agnostic judge reused unchanged, a [glints] digest token, and a degrade+one-alarm failure policy. The walk host — a hosted cron walk on the Threads-model seam (src/fetch-glints.ts on the ContextLike factory, session in a GitHub secret) vs a PC-leg payload push on the LinkedIn-model seam (headed persistent profile, state/glints-posts.json) — is the deferred open question; research must probe Glints's login requirements, page structure, id scheme, and bot defenses to settle it.

## Decisions

### Greenfield build
**Question**: From the probe: the repo has zero existing glints references anywhere (repo-wide grep, zero matches) — the platform is built from scratch with nothing to reuse. Keep this reading, or do you know of existing Glints wiring I missed?
**Recommended**: Keep — build fresh
**Chosen**: Keep — build fresh
**Rationale**: evidence: repo-wide case-insensitive grep for "glints" returned zero matches + confirmed

### Judge reuse
**Question**: From the probe: the judge is platform-agnostic — it judges post text only, so Glints posts ride the same bulk judge with zero prompt changes (src/judge-prompts.ts). Keep this, or does Glints text need its own judge treatment?
**Recommended**: Keep — same judge
**Chosen**: Keep — same judge
**Rationale**: evidence: src/judge-prompts.ts systemMessage knows only keywords + negativeKeywords + confirmed

### Funnel merge
**Question**: From the probe: the funnel merges platforms by simple concatenation then id-dedupe, and the recency window and seen-state are platform-blind (src/index.ts, src/pipeline-helpers.ts). Keep — Glints rides the same funnel — or change?
**Recommended**: Keep — same funnel
**Chosen**: Keep — same funnel
**Rationale**: evidence: src/index.ts acquisition stage concatenates then dedupePosts; recency.ts and state.ts are platform-blind + confirmed

### Post platform marking
**Question**: From the probe: every post carries platform: "threads" | "linkedin", and the digest marks non-threads posts with a bracketed token like [linkedin] (src/types.ts:15, src/email.ts:58). Keep — extend the pattern with a "glints" literal + [glints] token — or change?
**Recommended**: Keep — extend pattern
**Chosen**: Keep — extend pattern
**Rationale**: evidence: src/types.ts:15 Post.platform union + src/email.ts:58 platformToken + confirmed

### Scope boundary: richer postings
**Question**: What does success look like for the Glints leg, and what stays out of scope?
**Recommended**: Matches in the digest only
**Chosen**: Digest + richer postings
**Rationale**: the developer wants the judge and the digest to carry detail-page facts (salary, requirements, location), not just card text — worth the extra page loads

### Surfaces watched
**Question**: Which Glints surfaces should watcher.config.json list?
**Recommended**: Keyword search surfaces
**Chosen**: Both
**Rationale**: widest net — keyword searches target the configured queries AND the main board catches what the queries miss; the cost is more page loads per tick

### Enrichment timing
**Question**: When does the detail-page visit happen?
**Recommended**: Every candidate, before judging
**Chosen**: Every candidate, before judging
**Rationale**: the verdict improves with the richer text (salary, requirements, location reach the judge), which serves the stated intent of not missing Glints-only offers; the page-load cost is accepted

### Leg failure policy
**Question**: When the Glints leg goes dark — session expired, login wall, or a block — what should the run do?
**Recommended**: Degrade + one alarm per episode
**Chosen**: Degrade + one alarm per episode
**Rationale**: matches the repo's leg doctrine (a dark leg never fails the run; one alarm per episode, src/linkedin-context.ts tagged errors) and the operator needs to know when to re-login without the run dying

## Open Questions
- **Walk host (deferred by the developer)**: hosted cron walk (Threads model: src/fetch-glints.ts on the ContextLike seam, session state in a GitHub Actions secret) vs PC leg (LinkedIn model: headed persistent profile on the operator's PC, state/glints-posts.json pushed from a dedicated clone). The developer asked for investigation to find "the most optimal and accurate" approach given Glints requires login. Research must probe: does Glints serve logged-in search and detail pages to a GitHub datacenter IP? What do the page bodies look like (server-rendered HTML, JSON API, Flight stream)? What is the stable id scheme for dedupe? What bot defenses (Cloudflare, rate limits) does Glints run? The answer picks the seam.

## Suggested Follow-ups
- The probe surfaced the documented 7-step "Adding a New Platform Fetcher" recipe (.rpiv/guidance/src/architecture.md:229) — follow it as the checklist when the hosted shape wins
- The LinkedIn leg's login-harvest machinery (scripts/login-linkedin.ts, cookie file outside the repo, harvestedAt stamp gate) is the precedent for the Glints login step if the PC-leg shape wins
- The 40-min payload staleness gate (src/linkedin-payload.ts:43) is the number to revisit if a Glints payload leg's cadence differs from the LinkedIn wake band

## References
- Branch ukind/feature/add-support-for-glints, commit d0f5496
- watcher.config.json (live surfaces + platforms blocks)
- .rpiv/guidance/src/architecture.md — "Adding a New Platform Fetcher", "Adding a New Surface Type or Config Key"
- Probe agents: codebase-locator (surface seam map) + codebase-analyzer (LinkedIn leg precedent), 2026-12-05
