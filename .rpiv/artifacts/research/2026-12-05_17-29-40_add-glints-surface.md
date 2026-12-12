---
date: 2026-12-05T17:29:40+0700
author: Yogiswara Utama
commit: d0f5496
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Add Glints as a watched platform surface"
tags: [research, glints, fetcher, config, judge, email, hosted-walk, cloudflare]
status: ready
last_updated: 2026-12-05T17:29:40+0700
last_updated_by: Yogiswara Utama
---

# Research: Add Glints as a watched platform surface

## Research Question
How does a third platform leg (Glints) plug into the watcher's config, fetch, judge, digest, and failure seams — and which walk host does the Glints leg run on? The discover FRD (.rpiv/artifacts/discover/2026-12-05_17-02-11_add-glints-surface.md) deferred the walk host (hosted cron walk on the Threads-model seam vs PC-leg payload push on the LinkedIn-model seam) pending a probe of Glints's login requirements, page structure, id scheme, and bot defenses. This research answers that probe — partly from the live web, partly first-hand in the operator's logged-in browser — and traces every code seam a Glints leg must extend.

## Summary
The discover FRD's load-bearing assumption — "Glints REQUIRES login" — is **falsified by first-hand evidence**: Glints serves job search results and job detail pages to anonymous browsers, fully server-rendered, with no login wall. The operator chose the **hosted anonymous walk** (the Threads model): a new `src/fetch-glints.ts` on the `ContextLike` seam, no session secret. Three further checkpoint decisions landed: enrichment keeps the every-candidate-before-judging shape but caps at the pacing budget (overflow retries next tick); the config's ≥1-linkedin rule becomes "each enabled platform must list ≥1 surface"; and the walk-host open question is closed.

The Glints data shape is traced end to end. Job ids are UUIDv4 strings carried in the URL (`/opportunities/jobs/<slug>/<uuid>`) with **no encoded timestamp** — the LinkedIn `BigInt(id) >> 22n` trick does not transfer, and the timestamp comes from a served field (`datePosted` in the detail page's JSON-LD `JobPosting`, `createdAt` in the search payload). The detail page's server HTML carries salary, requirements, skills, education, experience, location, and benefits as structured JSON-LD — the enrichment phase parses it from `page.content()`, no client-side waits. Anonymous access is bounded: the SSR web page honors `sortBy=LATEST` (most-recent first) but **does not paginate** (`?page=2` is empty); the anonymous GraphQL API is degraded the same way. A logged-in session lifts both limits, and the session artifact is an httpOnly+secure Iron-encrypted `session` cookie — harvestable as a Playwright storageState if the hybrid ever becomes attractive.

Every code seam is mapped with the exact lines to change: the config discriminator, the four binary platform-flag consumers that must become three-way, the closed literal guards duplicated in two files, the binary `platformToken` render, and the id-collision contract the funnel imposes. The repo's #1 precedent lesson — bot defense forced 4 LinkedIn transport rewrites in 2 weeks — names the one remaining unverified risk: GitHub datacenter-IP behavior under Cloudflare, which needs a live spike from an Actions runner before the first hosted run.

## Detailed Findings

### The Glints site (external, first-hand verified)
Verified live in the operator's browser on 2026-12-05 (bladebro session; anonymous state, logged-in state, and an anonymous simulation via `credentials: 'omit'`):

- **No login wall.** The explore/search page and job detail pages render fully with zero cookies. The only "login" text on the page is the nav-bar Login button. Login-walled surfaces are the personalized ones (`/opportunities/jobs/recommended`, `/bookmarked`, `/settings`, applications) — none of which the watcher needs.
- **Job board (anonymous, SSR)**: job cards carry title, salary (`Rp 3.5-4.5Mio` or `Not Disclosed` when the employer hides it), company, location, employment type, experience range, education minimum, and a skills count. `sortBy=LATEST` is honored by the SSR page — the first card's `datePosted` was `2026-12-05T11:12:12.475345Z` (the same timestamp the logged-in GraphQL LATEST sort returned).
- **Pagination (anonymous)**: `?page=2` returns **zero** cards. The anonymous GraphQL API behaves the same way — the `page` variable is ignored (page 2 returns the identical result set) and `sortBy: LATEST` is not honored. **Anonymous access is most-recent page 1 only, per surface.**
- **Logged-in session**: the GraphQL API paginates (page 2 verified, distinct results) and honors `sortBy: LATEST` (first result = today). The web UI's infinite scroll loaded 210+ cards; the URL pagination reached `?page=7`. The session artifact is an **httpOnly + secure `session` cookie in Fe26.2\*\* Iron-encrypted format** — not a localStorage JWT. Login flow: Google OAuth or email/password (login page verified: "Sign in with Google atau Masuk dengan Email"); 2FA is documented only for employer accounts.
- **Detail page (anonymous, SSR)**: the server HTML carries a JSON-LD `JobPosting` block with `title`, `description` (HTML), `datePosted` (ISO 8601 UTC), `validThrough`, `baseSalary` (currency + min/max + unitText), `jobLocation` (postal address + geo), `employmentType`, `skills`, `educationRequirements`, `experienceRequirements` (`monthsOfExperience`), `jobBenefits`, `industry`, and `occupationalCategory`. A `BreadcrumbList` JSON-LD rides alongside.
- **Id scheme**: UUIDv4, carried in the URL `/opportunities/jobs/<slug>/<uuid>` (e.g. `cc9fa0b2-3661-4094-bf6c-1a081f2ce124`). A slugless form (`/opportunities/jobs/<uuid>`) also resolves. **Correction to the second-hand probe**: the JSON-LD `identifier.value` is the **company** UUID, not the job id — the job id is only in the URL. Company ids and location ids are UUIDs too.
- **Timestamp source**: `datePosted` / `createdAt` are served fields. UUIDv4 encodes no time. Documented quirk (scraper corpus): `datePosted` is the listing **creation** date, not a refresh/repost date — a re-shared job can look months old.
- **Bot defenses**: Cloudflare is confirmed in front (`/cdn-cgi/trace` returns the standard payload). Probes from an Indonesian IP with a bot user-agent passed unchallenged at low volume. Production scrapers use TLS-fingerprint impersonation (curl_cffi `chrome131`) and jittered delays — a signal that plain HTTP clients get fingerprinted. **GitHub datacenter-IP behavior is untested** (the probe's stated gap; needs a live spike from an Actions runner).
- **Sitemap**: `https://glints.com/sitemap_index.xml` indexes sharded `sitemap_job_id_*.xml` (~650-800 shards, ~100k job URLs) — a public whole-board index that the "main board" surface could draw from.

### Config seam — surface type + platform flag
- The `Surface` union (`src/config-file.ts:16-19`) is the hinge contract. Its literal set is duplicated in **two closed guards** that must move in lockstep: `readSurfaces`'s discriminator (`src/config-file.ts:197-201`, rejects `{type:"glints"}` today) and the payload stamp validator `isValidStamp` (`src/linkedin-payload.ts:86-95`, would drop glints-stamped rows). There is no shared constant between them.
- `readPlatforms` (`src/config-file.ts:265-294`) requires a boolean member per platform and ignores extra members — so a `platforms.glints: true` today loads fine but is silently inert, and `PlatformFlags` (`src/config-file.ts:43-48`) has no field for it.
- The ≥1-linkedin rule (`src/config-file.ts:221-233`) is **flag-blind** (`readSurfaces` runs before `readPlatforms` and receives no flags). A threads+glints config with zero linkedin surfaces dies there today. The operator's checkpoint decision re-shapes it into a flag-aware relational check.
- `WatcherConfig` (`src/config-file.ts:51-76`) and `ALLOWED_KEYS` (`src/config-file.ts:67-78): no top-level key change is needed for the platform flag itself (the `platforms` key is already allowed); new top-level glints knobs would follow the `linkedinWake*Minutes` precedent.

### Platform dispatch — four binary flag consumers must become three-way
1. **The startup log** (`src/index.ts:243-245`) — a template line to extend.
2. **The surface partition** (`src/index.ts:258-264`) — the load-bearing one. The threads arm is a *negative* partition (`surface.type !== "linkedin"`), so a glints surface silently falls into the threads bucket and then **silently mis-resolves** through `resolveSurfaces`' url fall-through (`src/config-file.ts:386-407`) as a threads URL whose `url` is a raw keyword — a wiring bug the type system will not flag. The partition must exclude glints the way linkedin is excluded, and `resolveSurfaces` needs an explicit glints guard mirroring its linkedin wiring-bug throw.
3. **The parked-run gate** (`src/index.ts:354-362`) — a two-term conjunction; a glints-only config would park today.
4. **The notify filter** (`src/index.ts:506-508`) — a ternary over surface type; a glints surface falls to the threads branch, so `platforms.threads: false` would silently drop glints surfaces from every email even with `platforms.glints: true`.

### Post contract, rendering, and the id-collision argument
- `Post.platform` (`src/types.ts:15`) is a separate, parallel contract from the Surface union. Its doc comment records the dedup-safety argument: `dedupePosts` (`src/pipeline-helpers.ts:29-37`) keys by `post.id` alone, so a Glints id must provably not collide with `urn:li:activity:...` (colons) or pure-digit Threads ids. **UUIDv4 satisfies this by construction** — but the argument must be written into the doc comment when the literal is widened.
- `platformToken` (`src/email.ts:136`) is a **binary** render (`platform === "threads" ? "" : "[linkedin] "`). Once the union gains `"glints"`, a glints post renders `[linkedin] ` — wrong, and TypeScript will not catch it (the ternary's false branch is the complement of `"threads"`). Must become a three-way render.
- `renderSurface` / `buildSurfaceSubject` (`src/email.ts:58-71`) are **generic** over surface type — a glints surface renders `glints: "react jakarta"` in the subject with no code change. `surfaceLabel` (`src/pipeline-helpers.ts:16-20`) has explicit branches only for linkedin and tag; a glints stamp renders as its **bare value** in the orphan warning and the startup surfaces log.
- `groupMatchesBySurface` (`src/email.ts:82-121`) routes by **Surface stamp equality**, never platform — a glints post reaches the glints group iff its fetcher stamped it. The orphan-warning branch (`src/index.ts:510-524`) is fully generic and needs no change.
- The heartbeat renders **no platform token** in candidate lines (`src/heartbeat.ts:117-152`); the only platform-named heartbeat content is `linkedinLegLine` (`src/heartbeat.ts:121-129`).

### The hosted seam the walk rides (the chosen shape)
- `ContextLike` / `ContextFactory` (`src/fetch-threads.ts:124-136`) is the narrowed browser-context interface; the single dynamic `await import("playwright")` site (`src/fetch-threads.ts:149`) keeps every offline test Playwright-free. A `src/fetch-glints.ts` imports the seam, never Playwright (the documented recipe at `.rpiv/guidance/src/architecture.md`).
- `resolveSession(env, envName)` (`src/threads-session.ts:35-62`) is the base64-storageState-secret resolver with the trailing-name parameter that exists for exactly a new platform. **Under the anonymous walk it stays unused** — the optional-session hybrid was not chosen. The resolver is the silent-null model (null + warn, never throws).
- The 8-minute Actions envelope (`.github/workflows/watch.yml:154`) leaves ~320-360s of fetch budget after the setup prologue. **The hosted Threads walk has no pacing gate** (`FETCH_CONCURRENCY = 4` parallelism with settle windows); the 5-15s gate (`src/linkedin-fetch.ts:53` `PACE_MIN_MS`, `:61` `PACE_MAX_MS`, `:143-171` `makePacingGate`) is a PC-leg-only invention. A hosted Glints walk that wants LinkedIn-style pacing mints its own gate — and the enrichment cap (the operator's checkpoint decision) is what keeps that gate inside the envelope.
- `ENV_NAMES` (`src/config.ts:14-33`) is the closed registry of variable names; a `glintsSession` key joins only if the hybrid is ever taken.

### Enrichment, the walk, and the judge
- The enrichment phase is genuinely new: no existing walk does per-candidate navigation. The LinkedIn walk's only per-candidate work is parsing an already-arrived body; its Load-more clicks are pagination. For Glints: N candidates → N detail-page loads, each a paced navigation, then parse the JSON-LD `JobPosting` from `page.content()` (no client-side waits — the data is in the server HTML).
- The pacing gate's reserve-before-sleep design (`src/linkedin-fetch.ts:143-171`) makes the global navigation rate pacing-bound, not width-bound. At the 5-15s band, one detail page costs a mean ~10s of gate-held wall-clock — the budget arithmetic behind the operator's enrichment-cap decision.
- The timestamp source decides the recency gate: `filterRecent` (`src/recency.ts:13-22`) parses `new Date(post.timestamp)` and **silently drops** posts with an unparseable timestamp. A Glints parser must emit ISO 8601 from the served `datePosted`/`createdAt` — never from the id.
- The judge is platform-agnostic by construction: `judgePosts` (`src/judge.ts:157`) batches `BATCH_SIZE = 10` with no platform partitioning, and the prompts (`src/judge-prompts.ts:71-91` `buildBulkMessages`) serialize exactly `id`, `author`, `text`. Merging detail-page facts into `post.text` is the **only** way those facts reach the model — which is why the enrichment decision targets `text`.
- `AUTHOR_PLACEHOLDER` (`src/linkedin-parser.ts:69`) is the precedent for sources that cannot join an author; Glints cards carry the company name, so a Glints parser likely joins a real author (the judge prompt renders it).

### Failure policy — and the hosted-shape gap
- The tagged-error families (`src/linkedin-context.ts:21-95`): `legDead` (a dead session self-heals) is deliberately separate from `halt` (a checkpoint/login wall — the operator-cleared latch). The drain-then-throw join (`src/linkedin-fetch.ts:251-310`) with precedence halt > leg-dead > all-faulted.
- The one-alarm-per-episode machinery (`scripts/fetch-linkedin.ts:204-248`): a repo-local marker file beside the payload, written only **after** a successful send (N063), cleared on the healthy zero-post tick and after a successful write+push.
- **The two halves of the policy live in different processes**: the alarm at the fault's origin (the PC leg), the degrade + leg line at the hosted reader (`src/index.ts:289-311` → `linkedinLegLine`). Under the **hosted** shape there is no PC process — the hosted run becomes the fault's origin and must own both halves. The in-repo precedent for a hosted episode marker is the judge-health episode bit (`episodeAlarmDue` read before the flush that opens it, `src/index.ts:101-137`), with the `Commit health` step's `always() && failure()` shape.
- **FR-7's "blocked" leg state has no hosted precedent.** The LinkedIn halt latch is PC-local and invisible to the hosted reader (a latched leg simply ages out to "stale"). The `LegStatus` vocabulary (`ok | stale | absent | malformed`, `src/linkedin-payload.ts:33`) is payload-shaped — a hosted direct-fetch walk has different states and must re-derive its leg-line vocabulary.

### Funnel and state (rides unchanged)
- The merge is one concatenation return (`src/index.ts:311`); a glints arm joins as a third summand with no per-platform branching. `dedupePosts` (`src/pipeline-helpers.ts:29-37`), `filterRecent` (`src/recency.ts:13-22`), `diffNew` (`src/state.ts:207-213`), and the judge prompts are all platform-blind.
- The seen-state (`src/state.ts`) is one shared map keyed by the id namespace — no per-platform partition. The PC walk's seen-stop (`src/linkedin-walk.ts:333-336`) is a scroll-budget optimization, not a correctness filter; the hosted `diffNew` is the net.
- Single-writer-per-state-file discipline (`src/config.ts:67` doc comment): under the hosted shape the Glints leg owns **nothing** in `state/` except possibly a hosted episode bit (the judge-health precedent). No `state/glints-posts.json` is created — that file belongs to the PC-leg shape that was not chosen.

## Code References
- `src/config-file.ts:16-19` — the `Surface` union, the hinge contract for both config and rendering
- `src/config-file.ts:197-201` — the closed type discriminator that rejects `{type:"glints"}` today
- `src/config-file.ts:221-233` — the flag-blind ≥1-linkedin rule to be re-shaped
- `src/config-file.ts:265-294` — `readPlatforms`, required-boolean per platform, extra members ignored
- `src/config-file.ts:386-407` — `resolveSurfaces`' url fall-through, where a mis-partitioned glints surface silently mis-resolves
- `src/types.ts:15` — the `Post.platform` union + the id-collision doc comment a glints literal must join
- `src/index.ts:258-264` — the surface partition (the dangerous negative-partition site)
- `src/index.ts:271-317` — the acquisition stage and the single concatenation return at `:311`
- `src/index.ts:354-362` — the parked-run gate (two-term conjunction)
- `src/index.ts:506-533` — the notify filter (fourth binary flag site) and the per-surface send loop
- `src/email.ts:58-71` — `renderSurface` / `buildSurfaceSubject` (generic over surface type)
- `src/email.ts:82-121` — `groupMatchesBySurface` (stamp-routing, not platform-routing)
- `src/email.ts:126-149` — `buildSurfaceDigest` and the binary `platformToken` at `:136`
- `src/pipeline-helpers.ts:16-20` — `surfaceLabel` (glints falls through as bare value)
- `src/pipeline-helpers.ts:29-37` — `dedupePosts` (id-keyed, platform-blind, stamp-union on duplicates)
- `src/recency.ts:13-22` — `filterRecent` (the silent-drop timestamp gate)
- `src/heartbeat.ts:31-41`,`121-129` — `HeartbeatStats` and `linkedinLegLine` (the leg-line precedent)
- `src/fetch-threads.ts:124-136` — `ContextLike` / `ContextFactory`, the seam the hosted walk rides
- `src/threads-session.ts:35-62` — `resolveSession` with the trailing `envName` (inert under the anonymous walk)
- `src/linkedin-fetch.ts:53`,`:61`,`:143-171` — the 5-15s pacing-gate precedent
- `src/linkedin-context.ts:21-95` — the tagged-error families (`legDead` / `halt` / `allSurfacesFaulted`)
- `src/linkedin-context.ts:117` — `LinkedInContextFactory` (the PC-leg seam not chosen)
- `src/linkedin-payload.ts:33`,`:43`,`:86-95` — `LegStatus`, `PAYLOAD_MAX_AGE_MS`, the second closed literal guard
- `src/state.ts:207-213`,`:250-271` — `diffNew` and the atomic-write precedent
- `src/judge-prompts.ts:71-91` — `buildBulkMessages` (the text-only judge contract)
- `src/linkedin-parser.ts:231-260` — `timestampFromId` / `mintPost` (the id-clock that does not transfer)
- `scripts/fetch-linkedin.ts:204-248` — `handleLegDeadEpisode` (the marker-file episode policy)
- `.github/workflows/watch.yml:154`,`:190-197` — the 8-minute envelope and the secret mapping block
- `.rpiv/guidance/src/architecture.md` — the 7-step "Adding a New Platform Fetcher" recipe (the checklist)

## Integration Points

### Inbound References
- `src/index.ts:238` — `runWatcher` resolves `deps.config ?? loadWatcherConfig()`; every config throw becomes a nonzero exit at the CLI guard (`src/index.ts:573`)
- `src/index.ts:276-310` — the fetch-stage arms a glints leg joins (its own partition variable, length guard, and fetcher; the `deps.linkedinFetch` injection seam at `src/index.ts:186-188` is the shape to copy)
- `src/email.ts:82-121` — grouping consumes the glints Surface stamps a fetcher must write
- `src/heartbeat.ts:117-152` — the heartbeat funnel block a glints leg line would join

### Outbound Dependencies
- `src/fetch-threads.ts:124-136` — `ContextLike` / `PageLike` (the optional `PageLike.url()` is the ready-made login-wall/challenge detector hook)
- `src/config.ts:14-33` — `ENV_NAMES` (a `glintsSession` key only under the hybrid)
- `src/pipeline-helpers.ts`,`src/recency.ts`,`src/state.ts`,`src/judge.ts` — the platform-blind funnel, ridden unchanged

### Infrastructure Wiring
- `.github/workflows/watch.yml:154` — the 8-minute timeout bounding the paced walk + enrichment
- `.github/workflows/watch.yml:190-197` — the env block where a `GLINTS_SESSION_STATE` mapping would land (only under the hybrid)
- `.github/workflows/watch.yml:213-233` — the Commit state step (adds only `state/seen-posts.json` + the guarded `state/judge-health.json`; a hosted glints episode bit would join this set)
- `watcher.config.json` — the glints surface entries + `platforms.glints` flag the operator edits
- `scripts/commit-state-rebase.sh` — the rebase skip set (no new entry needed: the hosted run never commits a glints payload)

## Architecture Insights
- **Stamp-routing, not platform-routing**: email group membership is decided by Surface stamp equality; the platform literal decides only the inline token. Two independent fields, two independent extension sites — and the stamp validator's closed literal guard is the silent row-dropper.
- **Generic-vs-enumerative rendering split**: subject rendering is generic over surface type (glints works for free); token and label rendering enumerates explicitly and must be edited. The closed literal set is duplicated in two files with no shared constant.
- **The id-namespace contract is the funnel's one hard requirement**: `dedupePosts` keys by `post.id` alone across platforms. UUIDv4 satisfies it; the doc comment at `src/types.ts:15` is where the argument must be recorded.
- **The timestamp source is a hard gate, not a cosmetic detail**: an unparseable `timestamp` silently drops a post at `filterRecent`. The LinkedIn id-clock does not transfer to UUIDv4; the served `datePosted`/`createdAt` is the source.
- **Pacing-vs-budget asymmetry**: the PC leg has no wall-clock cap (politeness only); the hosted run has a hard 480s cap and no pacing gate in its walk. The enrichment cap is the operator-accepted resolution.
- **The failure policy splits across processes**: alarm at the fault's origin, degrade at the hosted reader. The hosted shape collapses the two — the episode edge must ride committed state (the judge-health episode-bit precedent), not a PC-local flag file.
- **Anonymous access is most-recent page 1 only**: the SSR page honors `sortBy=LATEST` but not `?page=2`. For a 10-minute cadence + 72h recency window this is defensible (new postings land on page 1 of a LATEST sort), but it is the anonymous walk's coverage bound.
- **Judge prompt prose is control flow in tests**: the FRD correctly keeps the judge unchanged; rewording prompts silently reroutes mock-dispatch sites across suites.

## Precedents & Lessons
3 similar past changes analyzed.

### Precedent: LinkedIn added as a second watched platform surface (closest match)
**Commit(s)**: `68c1e2d` — "feat: linkedin second surface with configurable scroll rounds" (2026-10-31)
**Blast radius**: 27 files across 7 layers, +1707/-87 (config-file, the fetcher, types, email, watch.yml, watcher.config.json, 9 test suites)
**Follow-up fixes** (337 LinkedIn-named commits in 5 weeks — the dominant signal):
- `defb8af` — "treat an empty linkedin search window as zero results" (2026-11-01) — an empty result window was treated as a failure
- `7558747` — "Add LinkedIn humanlike fetch behavior" (2026-11-10) — the account got flagged
- `8e8f22b` — "Migrate the LinkedIn leg to a browser walk" (2026-11-11) — the account was restricted again; the voyager HTTP leg was deleted outright
- `20c5f28` — "pair digest permalinks by the card-root urn join" (2026-11-15) — digest links opened the WRONG posts (positional text↔id pairing)
- `14ccec5` — "add capture/replay harness for raw bodies" (2026-11-13) — the parser had to be pinned against live bodies
- `22a6324` — "config surface-count >= 1" (2026-11-16) — a hard-coded exact-5-surface cap blocked config edits
**Takeaway**: the LinkedIn fetch transport was rewritten ~4 times in 2 weeks, each forced by account restriction. Pick the most human-looking transport (browser walk) for Glints on the first pass, and budget a capture/replay harness from day one.

### Precedent: Threads initial pipeline (the original surface)
**Commit(s)**: `1a9e353` — "feat: threads #hiring indonesia job alert pipeline (v1)" (2026-10-25)
**Follow-up fixes**: `9e1c8ef` (login wall forced a session-secret seam, same day); `93a3f38` (the first live runs forced a major retune, +1729/-214); `7cc7250` (8-wide judge bursts tripped the endpoint limiter)
**Takeaway**: first live runs always force a retune commit — do not over-tune constants before a real capture; keep cadence knobs in config.

### Precedent: A new surface/config key is a closed-set cross-cutting change
**Commit(s)**: `b050436` (json config as source of truth), `d8fc15b` (reasoning effort knob)
**Blast radius**: 12 / 7 files — the whitelist, the error message, and the union must move in one commit
**Takeaway**: a new surface type is a ~10-27 file change, not a single-module add; budget the test suite as first-class surface area.

### Composite Lessons
1. **Bot defense is the #1 recurring failure driver** (`7558747`, `8e8f22b`) — favor the browser-walk seam, and probe Glints's Cloudflare behavior from a GitHub runner before the first hosted run (the one remaining unverified risk).
2. **Sessions die routinely — design degrade-first** — LinkedIn sessions were revoked server-side mid-capture; treat empty results as a valid state (`defb8af`), not a failure.
3. **Never pair text↔id↔detail-facts by position** (`20c5f28`) — Glints's enrichment must join facts to the post via the UUID from the card link, with drop+count on ambiguity.
4. **Never strip platform ids to bare digits** — collision in `dedupePosts` is structurally possible; keep the UUID form (satisfied by construction for Glints).
5. **Do not hard-pin operator-editable config values in tests** (N089, 6th recurrence) — shape-assert only; avoid hard-coded surface-count caps (`22a6324`).
6. **Pin the parser against captured live bodies early** (`14ccec5` arrived 2 weeks late) — build the capture/replay harness with the fetcher, not after.
7. **Follow the documented 7-step recipe** (`.rpiv/guidance/src/architecture.md`) — it encodes all the LinkedIn lessons.
8. **Expect a post-launch retune commit** — every precedent needed measured revision after first live runs.

## Historical Context (from `.rpiv/artifacts/`)
- `.rpiv/artifacts/discover/2026-12-05_17-02-11_add-glints-surface.md` — the discover FRD this research chains from (8 decisions, the deferred walk-host question, the login assumption this research falsifies)
- `.rpiv/artifacts/research/2026-10-31_08-01-06_linkedin-second-surface-and-scroll-rounds.md` — the LinkedIn second-surface pre-mortem (session-expiry-is-routine, id-collision, prompt-prose-as-control-flow warnings)
- `.rpiv/artifacts/discover/2026-11-09_17-29-56_linkedin-humanlike-fetch-behavior.md` — "no request rate makes LinkedIn automation compliant; reduced volume only lowers detection odds"
- `.rpiv/artifacts/discover/2026-11-14_07-15-07_linkedin-permalink-card-join.md` — the wrong-permalink bug that destroyed digest-link trust
- `.rpiv/artifacts/TECH_DEBT_AUDIT.md` — the N089 config-pinning and N091 cross-key coupling findings
- `.rpiv/guidance/src/architecture.md` — the 7-step "Adding a New Platform Fetcher" and 5-step "Adding a New Surface Type or Config Key" recipes

## Developer Context

**Q (discover: Greenfield build): From the probe: the repo has zero existing glints references anywhere (repo-wide grep, zero matches) — the platform is built from scratch with nothing to reuse. Keep this reading, or do you know of existing Glints wiring I missed?**
A: Keep — build fresh

**Q (discover: Judge reuse): From the probe: the judge is platform-agnostic — it judges post text only, so Glints posts ride the same bulk judge with zero prompt changes (src/judge-prompts.ts). Keep this, or does Glints text need its own judge treatment?**
A: Keep — same judge

**Q (discover: Funnel merge): From the probe: the funnel merges platforms by simple concatenation then id-dedupe, and the recency window and seen-state are platform-blind (src/index.ts, src/pipeline-helpers.ts). Keep — Glints rides the same funnel — or change?**
A: Keep — same funnel

**Q (discover: Post platform marking): From the probe: every post carries platform: "threads" | "linkedin", and the digest marks non-threads posts with a bracketed token like [linkedin] (src/types.ts:15, src/email.ts:58). Keep — extend the pattern with a "glints" literal + [glints] token — or change?**
A: Keep — extend pattern

**Q (discover: Scope boundary: richer postings): What does success look like for the Glints leg, and what stays out of scope?**
A: Digest + richer postings — the developer wants the judge and the digest to carry detail-page facts (salary, requirements, location), not just card text; the page-load cost is accepted

**Q (discover: Surfaces watched): Which Glints surfaces should watcher.config.json list?**
A: Both — keyword searches target the configured queries AND the main board catches what the queries miss

**Q (discover: Enrichment timing): When does the detail-page visit happen?**
A: Every candidate, before judging — the verdict improves with the richer text

**Q (discover: Leg failure policy): When the Glints leg goes dark — session expired, login wall, or a block — what should the run do?**
A: Degrade + one alarm per episode

**Q (research checkpoint, walk host): The probe found Glints needs NO login to read job data, so the PC-leg shape loses its main justification. But GitHub datacenter-IP behavior under Cloudflare is untested, and the repo's #1 precedent lesson says probe bot defenses before committing to a hosted walk. Which host should the Glints leg run on?**
A: Hosted anonymous walk — `src/fetch-glints.ts` on the `ContextLike` seam in the GitHub Actions cron, no session secret. A live spike from a GitHub runner must confirm Cloudflare passes first. (This resolves the FRD's deferred walk-host open question.)

**Q (research checkpoint, enrichment shape): The discover decision "every candidate's detail page before judging" collides with the hosted budget — ~21-72 paced navigations per tick at the 5-15s gate. But the search payload already carries salary/company/location, and detail pages are SSR HTML with a JSON-LD JobPosting. How should the enrichment phase work?**
A: Wait for the next run — open detail pages for the newest candidates first, stop when the budget is hit; the jobs that did not fit stay unseen and retry on the next run, 10 minutes later. (Keeps the discover decision; adds the per-tick cap.)

**Q (research checkpoint, config rule): Today watcher.config.json must list at least 1 linkedin surface or the run fails, even when the linkedin platform switch is off (src/config-file.ts:227-231). Once Glints exists, a threads+glints config with zero linkedin surfaces is legitimate. How should the rule change?**
A: Each enabled platform needs a surface — a platform switched ON in `platforms` must list at least 1 surface of its type, or the run fails naming the platform. (The flag-aware relational check, moved into `validateConfig` where both surfaces and platforms are in scope.)

**Live verification (2026-12-05, the operator's browser)** — the operator logged into Glints so the research could compare states first-hand. Confirmed: anonymous reading of search + detail pages (no wall anywhere); `sortBy=LATEST` honored by the anonymous SSR page; anonymous pagination does NOT work (web or API); the logged-in session lifts pagination and the LATEST sort; the session artifact is an httpOnly+secure Iron-encrypted `session` cookie; the JSON-LD `identifier.value` is the company UUID, not the job id (the job id is URL-only).

## Related Research
- `.rpiv/artifacts/research/2026-10-31_08-01-06_linkedin-second-surface-and-scroll-rounds.md` — the LinkedIn second-surface research (the closest precedent: session expiry, id collision, prompt-prose warnings)
- `.rpiv/artifacts/research/2026-11-10_19-56-45_linkedin-browser-walk-migration.md` — the browser-walk migration (the transport-rewrite precedent)
- `.rpiv/artifacts/research/2026-11-08_16-53-59_platform-toggle.md` — the platform-toggle research (the `platforms` flags' origin)

## Open Questions
- **Walk host (deferred by the developer, from the discover FRD, verbatim)**: "hosted cron walk (Threads model: src/fetch-glints.ts on the ContextLike seam, session state in a GitHub Actions secret) vs PC leg (LinkedIn model: headed persistent profile on the operator's PC, state/glints-posts.json pushed from a dedicated clone). The developer asked for investigation to find 'the most optimal and accurate' approach given Glints requires login. Research must probe: does Glints serve logged-in search and detail pages to a GitHub datacenter IP? What do the page bodies look like (server-rendered HTML, JSON API, Flight stream)? What is the stable id scheme for dedupe? What bot defenses (Cloudflare, rate limits) does Glints run? The answer picks the seam." — **RESOLVED during checkpoint**: hosted anonymous walk (see Developer Context). The "given Glints requires login" premise is falsified; the datacenter-IP sub-question remains open below.
- **GitHub datacenter-IP behavior under Cloudflare**: untested by any probe (Indonesian residential/egress IPs passed unchallenged). Needs a live spike from an actual Actions runner before the first hosted run — the precedent lesson (`7558747`, `8e8f22b`) names this as the #1 risk.
- **The hosted leg-state vocabulary**: FR-7 asks the heartbeat to render "ok / absent / stale / blocked", but `LegStatus` (`src/linkedin-payload.ts:33`) is payload-shaped and "blocked" has no hosted precedent (the LinkedIn halt latch is PC-local). What states does a hosted direct-fetch Glints walk render, and where does its episode marker live (the judge-health episode-bit precedent is the in-repo shape)?
- **Anonymous page-1-only coverage**: is most-recent page 1 per surface enough for the main-board surface? The recency window + 10-minute cadence suggest yes (new postings land on page 1 of a LATEST sort), but the main board's volume may need more. If not, the optional-session hybrid (a `GLINTS_SESSION_STATE` storageState secret, harvested from the Iron-encrypted `session` cookie) is the documented escalation.
- **The "Not Disclosed" salary cards**: when an employer hides salary, the card and the JSON-LD both omit it — the judge sees "Not Disclosed" in place of a range. Acceptable as-is, or should the enrichment note the absence explicitly?
- **The createdAt-not-reposted quirk**: Glints' `datePosted` is the listing creation date, not a refresh date. A re-shared job can look months old and fall outside the recency window. Does the watcher need a repost signal?
