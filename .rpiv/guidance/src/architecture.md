# src/ — the watcher pipeline

## Responsibility
The entire application: a single-shot CLI pipeline that fetches job posts from Threads, LinkedIn, and Glints surfaces, filters them, judges candidates in bulk against the configured keywords through an OpenAI-compatible LLM, emails matches, and persists judged post ids. One exported unit seam — `runWatcher(deps)` — no server, no daemon.

## Dependencies and consumers
- **playwright**: THREE dynamic-import quarantine sites — the chromium ContextFactory in fetch-threads.ts, the LinkedIn-local headed persistent-profile context factory in linkedin-context.ts (own `await import("playwright")`), AND the login helper's headed `launchPersistentContext` in scripts/login-linkedin.ts; no new runtime dep. The hosted glints walk rides the SHARED factories from fetch-threads.ts (the anonymous zero-arg call shape, or hardenedChromiumContextFactory when a session resolved) — no fourth site
- **nodemailer**: single creation site in email.ts (heartbeat + exhaustion + leg-dead/halt alarms ride `sendText`); **the LLM client is raw `fetch` + `AbortSignal.timeout`** — no SDK
- **Consumers**: watch.yml runs `npx tsx src/index.ts` on the cron then commits state back; tests/ drive the seams offline; scripts/probe-judge.ts imports buildBulkMessages, resolveJudgeConfig, loadWatcherConfig

## Module Structure (role groups; imports point downward only)
```
index.ts                                 # ENTRY: runWatcher(deps) / WatcherDeps / timeStage; guarded CLI bootstrap | pipeline-helpers.ts (N075 pure helpers), judge-ramp.ts (N080 ramp), judge-tasks.ts (per-surface pair resolver), logger.ts (F007 log seam)
types.ts, config.ts, config-file.ts,     # LEAVES + CONFIG: contracts | ENV_NAMES, paths | watcher.config.json |
sleep.ts                                 #   the sleep seam (N060)
judge-cap.ts, judge-ceilings.ts,         #   the cap-threshold leaf (F006: HARD_FAIL_TICKS_TO_CAP, zero imports, the
judge-health.ts                          #   single definition) | validation (closed ALLOWED_KEYS incl. candidateTerms,
                                         #   scrollRounds, reasoningEffort) | the committed judge ceilings + provider health reader/writer
env-file.ts                              # PC-script support: <cwd>/.env auto-load (fills ONLY unset keys, real env wins)
                                         #   + the shared .env line writer upsertDotEnvLine (hoisted here Phase 9;
                                         #   login-linkedin imports it)
threads-session.ts, fetch-threads.ts,    # ACQUISITION: session secret → storageState | Threads walker + *Like seam +
watcher-acquisition.ts,                  #   contextFactory | the acquisition stage itself (F003 D10: the per-platform
linkedin-*.ts, glints-*.ts, extract.ts,  #   arms moved VERBATIM out of runWatcher — one-way edge, no runtime import
capture-core.ts                          #   back into index; resolves the glints session for the 'all' arm) | the
                                         #   PC-leg linkedin family (parser/session/fetch/context/walk/behavior/
                                         #   capture/payload) | the hosted glints family (parser/walk/enrich/leg/
                                         #   capture + the fetch-glints orchestration) | data-sjs walk | the shared
                                         #   capture sink core (F002)
recency.ts, judge-account.ts, judge.ts, judge-prompts.ts,  # FUNNEL: window filter | judge orchestration + prompts + dispatch core |
judge-dispatch.ts, judge-availability.ts,#   the pre-dispatch availability check | rotation | parsers |
judge-rotation.ts, judge-parse.ts,       #   bounded shared runPool (zero imports) |
judge-shared.ts, judge-exhaustion.ts     #   the shared wire vocabulary + the blocked-pick policy (N060)
pool.ts
email.ts, heartbeat.ts, state.ts         # NOTIFY + PERSIST: digest/alarm/heartbeat via sendText | v3 atomic save (seenPostIds + judgedPairs)
```

## Funnel gates fix the ordering (the correctness invariant)
```typescript
// The ORDER is the argument (src/index.ts runWatcher). Acquisition runs as ONE timeStage span —
// acquireWatcherPosts (src/watcher-acquisition.ts, F003 D10: the arms moved out VERBATIM, one-way edge,
// no runtime import back into index). BEFORE Gate 1 the health resolve runs — hoisted so the
// degraded-accounts line rides EVERY email; the recorded trade: malformed LLM_ACCOUNTS now exit-1s even
// a Gate-1 tick. Strict ceilings admission now runs immediately after account resolution and before
// health, parked return, or Gate 1. Missing, legacy, malformed, partial, or unsupported state fails the
// run. Candidate selection is TASK-AWARE (src/judge-tasks.ts): resolveJudgeTasks joins each
// post's surface stamps to the raw config surfaces — one task per distinct EFFECTIVE keyword pair;
// pendingJudgeTasks drops pairs state records as judged, so a seen post with an unjudged pair re-enters.
// skipped counts PENDING PAIRS, never posts. The tick health flush runs right after the judge stage.
if (admission.ceilings.size === 0 && disabledFailures.length === judgeAccounts.length) {
  throw rotationExhausted(disabledFailures, undefined, judgeAccounts.length);
}
if (!platforms.threads && !platforms.linkedin && !platforms.glints) {   // parked run: all three platform flags false
  return { judged: 0, matches: 0, skipped: 0, saved: false };   // AFTER admission + health, BEFORE Gate 1
}
if (candidatePosts.length === 0) {   // Gate 1: no pending pair — heartbeat(stats, riders…) fires (best-effort), NO disk write
  return { judged: 0, matches: 0, skipped: 0, saved: false };   // state stays byte-identical
}
if (enabledAccounts.length > 0 && !availability.degraded && availabilityFailures.length === enabledAccounts.length) {
  // all-down skip: EVERY enabled account refused availability — ONE exhaustion alarm, still a
  const exhaustionFailures = [...disabledFailures, ...availabilityFailures].sort(
    (left, right) => left.account - right.account,
  );
  await flushAndSendExhaustionAlarm({
    accounts: judgeAccounts,
    health,
    outcomes: { ok: [], failed: new Map<number, string>() },
    failures: exhaustionFailures,
    env,
    transport: deps.transport,
    judgeHealthPath,
    logger,
  });   // GREEN exit 0, nothing persisted
  return { judged: 0, matches: 0, skipped: pendingTasks.length, saved: false };
}
if (matches.length === 0) {          // Gate 2: judged, zero matches — heartbeat, THEN persist (finishAfterJudge:
  return finishAfterJudge(heartbeat, state, judged, judgedPairs, statePath, now);   // timeStage(notify) → persistJudged — zero-match runs still mark seen)
}
// match path: groupMatchesBySurface → sendSurfaceDigest per configured surface group (FR2/FR5/FR6/FR7/FR8/FR9 —
// one timing pair, riders on every email, orphan matches warn with the remedy), then finishAfterJudge persists —
// notify BEFORE persist: a failed send exits 1; state untouched: next run re-judges + re-sends
```
Every stage is wrapped in `timeStage` and logs one stable pair: `timing: <stage> <N>ms` then `<stage>: <counts>`.

## Dependency injection: WatcherDeps is the unit seam
```typescript
// WatcherDeps (runWatcher(deps = {})) — every field optional, production default inline (15 fields):
env?: Record<string, string | undefined>;  config?: WatcherConfig;   // process.env | loadWatcherConfig()
contextFactory?: ContextFactory;           // chromiumContextFactory — the Threads factory (Playwright rides
                                           //   the dynamic-import quarantine, never a test-time import)
fetchFn?: typeof fetch;  transport?: Transporter;  statePath?: string;   // fetch | nodemailer | STATE_PATH
now?: () => number;  sleepFn?: (ms: number) => Promise<void>;          // Date.now | judge sleep
linkedinFetch?: (payloadPath, now) => Promise<PayloadRead>;  judgeCeilings?;  judgeHealth?;  judgeAvailability?;
judgeHealthPath?: string;  // PC-leg payload read | strict ceilings admission; health/availability degrade |
                           //   the health flush target — default dirname(statePath)/judge-health.json
glintsFetch?: FetchGlintsFn;  logger?: Logger;  // the hosted glints walk (the episode + tagged errors fire INSIDE;
                           //   a dark leg degrades the run, never fails it) | the F007 log seam (default: defaultLogger)
```
Function-level idiom: I/O is an optional trailing param with the production default — judgePost, sendText, saveState, filterRecent.

## Fail-visible contracts: config errors kill the run; parsers never throw
```typescript
throw new Error(`config: \${filePath} has unknown key "\${key}" — allowed: \${ALLOWED_KEYS.join(", ")}`);
// Env resolvers: required → throw naming the var; optional-with-default → THROW when malformed; degradable → null + warn.
// Payload: unknown → T | null at every edge (ids stay strings; Map for verdict keys).
```

## Judge rotation: dispatch dial + per-account ceilings; 429 cools the account; cooldown parks stay budget-bounded
```typescript
const state: RotationState = { accounts, cooldownUntil: new Map(), ceilings, inFlight: new Map(),
  dispatchCounter: 0, ceilingWaiters: [], waitBudgetRemainingMs: WAIT_BUDGET_MS };
// NO sticky pointer — every dispatch scans FROM the dial (dispatchCounter % poolSize), skipping cooling AND
// at-ceiling accounts; a claim moves the dial just past the claimed account, so consecutive claims land on
// consecutive hosts (the first N dispatches of a run hit N distinct accounts). claim/release brackets every
// HTTP attempt; release runs in the attempt's finally, so every exit path frees its slot exactly once.
// coolAccount(state, i, now) sets cooldownUntil[i] = now + 60s, first-write-wins; a FRESH stamp also wakes
// parked ceiling waiters (capacity shrank). An all-at-ceiling pick (nothing cooling) parks on the
// release-waiter queue at ZERO budget charge; ONLY cooldown parks draw the 180s budget (parkUntilEligible:
// charge-before-sleep, wake at earliest active expiry + 500ms jitter, false when spent) and can convert to
// the exhaustion alarm. 429 → cool + rewind (no backoff); 5xx → same account [1s,2s,4s] via the frame-local
// pinnedStart seat (the backoff sleep runs with the slot released); transport error → batch deferred whole.
// Pool width = Σ per-account ceilings (a health-capped account counts 1 until its probe rejoins it). The
// The ceilings come from state/judge-ceilings.json — the strict admission reader (src/judge-ceilings.ts
// loadWatcherAdmission). It returns enabled canonical indexes and disabled canonical indexes from one
// read. Missing, legacy, malformed, partial, or unsupported state fails before Gate 1. Disabled accounts
// stay in the canonical array and enter the blocked-index mask.
// Terminal RETURNED, never thrown in the core; judgePosts drains, then throws AFTER Promise.all: ONE alarm email, exit(1).

Health circuit (the provider-health boundary): RotationState carries healthMarks / probedThisTick /
outcomeLedger as plain fields; the pick applies the cap and the half-open probe INLINE (a capped account runs
at effective ceiling 1 until its probe claims it; a success deletes the mark AND the probe slot, rejoining at
the committed ceiling for the rest of the tick). The dispatch core stamps the ledger at the four branch sites
(429 never counts; the mid-backoff branch never stamps; a parse-miss resolve stamps nothing — a model failure
is not an account outcome). An all-health-blocked pick with no active cooldown exhausts immediately (an
uncapped account never blocks — the zero-charge ceiling wait survives). judge-rotation stays acyclic: it RUNTIME-imports the zero-import judge-cap.ts leaf (F006:
HARD_FAIL_TICKS_TO_CAP lives there — the single definition; the former paired local copy is deleted, and
judge-health, judge-shared, and judge import the same leaf) while its ONLY judge-health edge is TYPE-ONLY
(erased by verbatimModuleSyntax, invisible to madge under .madgerc skipTypeImports — the ci.yml cycles
gate asserts a nonzero Processed count). Flushing is CHANGE-GATED — flushHealthIfChanged
canonicalizes the envelope (sorted keys) and writes only on a content difference, so no-op ticks keep the
committed file byte-identical: the tick flush rides the success path (after the judge stage), the exhaustion
flush rides main's entry-module catch (episode OPEN, best-effort, never masking exit 1), and the alarm gates
on the PRE-FLUSH episodeAlarmDue read (a duplicate alarm costs one email; a suppressed one costs the outage).
RotationExhausted carries .health (TickOutcomes) to the catch for that flush.
```

## linkedin-*.ts: the second platform is a PC-local browser walk (2026-11-11)

```typescript
// SPEC OF RECORD: the live content-search page (capture 2026-11-11) — the walk opens the
// canonical search URL, clicks "Load more" up to scrollRounds times, and parses the
// pagination Flight responses the page itself makes (page JSON is dead: no data-sjs).
// linkedin-parser.ts: PURE core — the LINKEDIN_RESPONSE_RE response filter, the Flight row
// splitter, the $-ref commentary_text walker (longest text per row — the hashtag chip is a
// second commentary component), buildContentSearchUrl (keywords → the content-search URL),
// and the guarded mintPost (drop+count, never throws). Timestamp = BigInt(id)>>22n,
// ms<=0n rejected. Pairing: the card join — each commentary marker row seeds a card and
// climbs $-reference parents to the outermost ancestor holding exactly one card seed; the
// card's text is the longest commentary in the closure, its single forward urn is Post.id,
// and a zero/many/rejected-urn or empty-text card drops with a count. Every call logs ONE
// pairing-oracle line naming each minted id ↔ text head — the stream carries no id↔text
// link, so that line is the only mis-pair detector that exists.
// linkedin-session.ts: LINKEDIN_COOKIES_FILE resolver (fail-visible D4 — the stricter contrast to
// silent-null resolveSession); quote asymmetry canonicalized once (header quoted+last §10/§14.5;
// csrf stripped §3; storageState re-quotes).
// linkedin-context.ts: the LinkedIn-local LinkedInContextFactory (~120 lines duplicated from the
// shared factory: widening breaks the 3 doubles under strictFunctionTypes) + the three tagged-error
// families (leg-dead, all-faulted, halt). browser-constants.ts carries the UA string and the webdriver
// patch both factories share (N059). HEADED persistent-profile Chromium (launchPersistentContext,
// msedge channel, viewport null — the session rides the PROFILE; the harvested cookie pair is only the
// resolver's fail-visible gate, never a synthesized document), own dynamic-import quarantine, locale
// en-US pins the Load-more text selector.
// linkedin-walk.ts: walkLinkedInSurface (its statics live in linkedin-walk-static.ts, N060). The pacing
// gate does NOT live here — fetchLinkedInPosts awaits gate.wait() and only then calls the walk.
// linkedin-fetch.ts: the orchestration — shuffle, runPool, pacing gate, drain arms, join priority,
// stamp-at-slot-write — plus the eight-symbol re-export facade (removal note: run #7). Each surface:
// one paced navigation (shared per-walk
// 5-15s gate, makePacingGate RESERVES
// the slot BEFORE the await so width-2 workers never compute the same wake time; per-walk closure,
// ticks never inherit stamps) plus up to scrollRounds Load-more clicks (LOAD_MORE_SELECTOR =
// button:has-text("Load more") — no aria-label, no id, deploy-hashed classes; ~2.5s settle window;
// dry-round exit); every interception whose URL matches LINKEDIN_RESPONSE_RE with status 200 parses
// through linkedin-parser.ts; parsed-body counter (N008); first-wins urn dedupe across bodies;
// context + page close on every path. Fault vocabulary: a checkpoint/login/authwall page URL
// (post-goto, every liveness poll tick, post-click-settle) throws the tagged
// HaltError(HALT_CHECKPOINT_REASON) — the operator-cleared latch, NEVER leg-dead; no flagship-web 200
// inside the 30s liveness window throws the tagged LegDeadError (one alarm per episode); a results
// page with zero posts is SUCCESS (the OK — 0 post(s) log, defb8af); anything else is a per-surface
// fault (warn + skip). The kept skeleton rides unchanged — runPool RETURNS VOID: side arrays by claim
// index (fetchSurfacesAuthenticated idiom), worker total for surface faults, leg-dead drain-then-throw
// (judgePosts D11 shape); FR-5 shuffle; join priority halt > leg-dead > all-faulted;
// stamp-at-slot-write; the rate is pacing-bound, not width-bound.
// linkedin-payload.ts: {version, writtenAt, posts}; writePayloadAtomic (temp+rename); readPayloadPosts
// NEVER THROWS (D13): ENOENT→quiet absent; >PAYLOAD_MAX_AGE_MS(40min)→stale+age; non-ENOENT unreadable→
// malformed; bad envelope→malformed; bad rows→drop+count. {posts, leg} feeds HeartbeatStats.linkedinLeg
// (heartbeat line ALWAYS; digest line when not ok).
// index.ts arm: linkedinFetch re-keyed to (payloadPath, now) => PayloadRead; no token gate — absence
// is the PC-off normal; the D12 belt catch remains for unanticipated faults only.
// The PC scripts themselves live in scripts/ (tick, loop, gate, login, chain) — see
// .rpiv/guidance/scripts/architecture.md; env-file.ts merges <cwd>/.env UNDER the real env for every
// PC script (missing .env = quiet normal).
```

## glints-*.ts: the third platform is a hosted anonymous-or-authenticated walk (2026-12-05; the authenticated 'all' arm, Slice 5)

```typescript
// SPEC OF RECORD: the no-auth searchJobsV3 GraphQL endpoint (confirmed
// first-hand 2026-12-05 — search and detail pages render fully to
// anonymous browsers). fetch-glints.ts: the ORCHESTRATION — the
// committed episode read, ONE shared browser context (the ANONYMOUS
// fetch-threads ContextFactory without a session; the HARDENED
// hardenedChromiumContextFactory with one — deps.sessionStatePath,
// resolved by watcher-acquisition from GLINTS_SESSION_STATE; unset
// degrades to the anonymous walk, D8; a session unlocks the 'all'
// surface: paced pages up to AUTHENTICATED_ALL_MAX_PAGES (16,
// glints-walk.ts) with the pagination-summary sidecar; index.ts renders
// the target/actual/shortfall evidence lines), ONE paced origin
// navigation to the allowed main board, the runPool surface walk, the
// JOIN (a 403 anywhere = the
// IP-level Cloudflare challenge → drain the pool, throw the tagged
// GlintsBlocked; every surface faulted without a challenge → the tagged
// GlintsAllFaulted, the schema-break signature; a partial fault
// publishes the survivors), the cross-surface merge + the newest-first
// enrichment, stamp-at-slot-write, and send-then-flush
// (notify-before-persist — the deliberate divergence from the
// exhaustion path's flush-first: this leg degrades and continues, so
// the alarm fires first).
// glints-walk.ts: one surface's acquisition — the evaluate-primary arm
// (a same-origin searchJobsV3 POST from the shared origin page via
// page.evaluate: cookies, origin, referer, and the TLS fingerprint ride
// the call by construction) and the explore-capture fallback arm (only
// on the 403 challenge: a fresh page, the response listener attached
// BEFORE the navigation, capture the page's OWN XHR within the
// liveness window — the one deliberate robots departure, leg-visible
// in the capture kind "fallback"). The tagged errors live HERE, not
// the orchestration, because both halves need them — the walk throws
// glintsBlocked while the orchestration imports the walk, so defining
// them in the orchestration forces a cycle (the linkedin-context.ts
// layering: the lower layer defines, both halves import).
// glints-enrich.ts: dedupe first-wins by id, sort newest-first by the
// payload's createdAt, keep the first ENRICHMENT_CAP, one paced detail
// navigation each under the SHARED gate (the orchestration mints one
// gate per walk and passes it to both halves — the rate is
// pacing-bound, not width-bound); the JSON-LD JobPosting facts merge
// into post.text (the only path to the judge); a faulted or
// JSON-LD-less page DEGRADES to the card facts, never drops the post;
// capped-out candidates drop ENTIRELY (the under-return contract — no
// repo precedent for a fetcher deliberately under-returning, pinned by
// a regression test).
// glints-leg.ts: the committed state/glints-leg.json —
// {version, blockedEpisodeOpen}, no timestamp (byte-stable); ok closes
// the episode, blocked opens it, faulted preserves it (a different
// failure is not a recovery); the alarm gates on the PRE-WRITE
// snapshot (one alarm per episode — the fresh-VM rule: the hosted
// runner is a fresh VM every 10 minutes, so a repo-local flag cannot
// survive between ticks); the flush is change-gated (no-op ticks mint
// no commit).
// glints-capture.ts: the mirrored capture sink (the linkedin-capture
// shape) — kind: search | fallback | detail (the parser discriminator
// rides the record; the fallback kind is the robots-departure marker);
// GLINTS_CAPTURE=off is the disk-pressure escape.
// glints-parser.ts: PURE — the query + variables builder (the
// career-ops-hq reference field set, kept verbatim), the search-payload
// parser (an EMPTY jobsInPage is success, defb8af; a 200 body whose
// data.searchJobsV3.jobsInPage is missing entirely is the shape FAULT),
// the JSON-LD JobPosting parser (picks the JobPosting block, never the
// first ld+json block), and the judged-text builder ("Salary: Not
// Disclosed" when the employer hides it). UUID-shaped ids only — the
// id-collision contract. Timestamps: the served createdAt (ms-truncated)
// — the BigInt(id)>>22n clock does not transfer (UUIDv4 encodes no
// time).
```

## State: load → migrate → prune → gated atomic save
```typescript
return pruneState(migrateState(parsed, nowMs), recencyHours, nowMs);  // ENOENT ⇒ fresh; anything else throws
// migrateState: v1 id[] → v3 seenPostIds stamped from the INJECTED clock; v2 gains empty judgedPairs; v3 round-trips; bad version throws.
// pruneState: keeps firstSeenAt >= now - window; unset/non-positive window keeps everything.
function stateTempPath(dir: string, nowMs = Date.now()): string {
  return join(dir, `.\${nowMs}.<random>.tmp`);  // unique sibling temp — never a shared literal, never os.tmpdir
}
// writeAtomicText (F003): THE one atomic primitive — unique sibling temp + rename + an errorPrefix
// option naming the caller; writeStateAtomic and six module writers (capture-core, env-file, glints-leg,
// judge-ceilings, judge-health, linkedin-payload) delegate to it. The probe writes a complete versioned
// ceilings envelope and flushes only on a content change. saveState gate: no new ids and no new
// pair records ⇒ {saved:false}, file untouched.
```

## Architectural Boundaries
- **No silent fallbacks**: config/state/optional-env faults exit non-zero naming the problem; the only sanctioned best-effort calls are heartbeat, the exhaustion alarm, and temp cleanup
- **Pipeline shape lives only in `index.ts`** (the acquisition span in `watcher-acquisition.ts` (F003 D10) and the pure dedupe/label helpers in `pipeline-helpers.ts` (N075); the probe's ramp decision machinery lives in `judge-ramp.ts` (N080); stages never import each other); **every atomic file write — `state/`, `captures/`, and `.env` — goes through ONE primitive: `writeAtomicText` (F003) in state.ts (temp + rename + a caller-named errorPrefix); every writer keeps one file each** (state.ts seen-posts, judge-ceilings.ts ceilings, judge-health.ts health, glints-leg.ts the glints episode bit, linkedin-payload.ts payload, env-file's .env line, capture-core's capture bodies under captures/, and fetch-linkedin.ts's two flag writers: the episode marker and the halt latch); the workflow is the git committer
- **Secrets are env-only** (names in `ENV_NAMES`); **no classes** — tagged errors = name constant + factory + type guard (`rotationExhausted` / `isRotationExhausted`)

<important if="you are adding a new pipeline stage">
## Adding a New Pipeline Stage
1. Create `src/<stage>.ts`: pure functions, `readonly Post[]` in → new array out; never mutate, never throw on data; inject I/O as optional trailing params with production defaults
2. Wire into `runWatcher` inside `timeStage`; destructure `{ value, durationMs }`
3. Log the pair in order: `timing: <stage> \${durationMs}ms`, then one `<stage>: <counts>` line
4. Decide gate semantics: zero output short-circuits like Gate 1 (`saved: false`, heartbeat still fires) or like Gate 2 (persist judged ids, then return) — never persist before notification
5. Update `HeartbeatStats` / `WatcherRun` if the funnel counts or summary shape changed
6. Tests in `tests/<stage>.test.ts` — see `.rpiv/guidance/tests/architecture.md`
7. Gates: `npm run typecheck && npm run lint && npm test`
</important if>

<important if="you are adding a new surface type or config key">
## Adding a New Surface Type or Config Key
1. Add the key to `ALLOWED_KEYS` in `config-file.ts` AND to the `WatcherConfig` type — forgetting the closed set fails every valid file
2. Write a `read<Key>(value, key, filePath)` validator; the error must contain the file path + key; reject bad values, never floor them
3. Decide the emptiness policy up front (keywords: non-empty; candidateTerms: may be [])
4. New surface type: extend the `Surface` union + `readSurfaces` + a `resolveSurfaces` arm + the platform dispatch in index.ts/fetch-threads.ts + email marking in email.ts
5. Set the value in `watcher.config.json`; add valid + rejection tests in `tests/config-file.test.ts`
</important if>

<important if="you are adding a new environment variable or external service client">
## Adding a New Env Var or Service Client
1. Add the name to `ENV_NAMES` in `config.ts` (names only, never values)
2. Write a resolver with one of the three contracts (required / optional-with-default / degradable) — see the fail-visible contracts pattern
3. Inject the I/O seam as an optional trailing default parameter; no SDK unless unavoidable (the LLM client is raw `fetch`)
4. Anything ordered BEFORE `persistJudged` in `runWatcher` joins the notify-before-persist contract — re-read the funnel-gates section
5. Map the secret in `.github/workflows/watch.yml` — see `.rpiv/guidance/.github/workflows/architecture.md`
</important if>

<important if="you are adding an LLM account to the judge pool">
## Adding an LLM Account
1. Edit the `LLM_ACCOUNTS` GitHub secret: JSON array of `{id, baseUrl, apiKey, model}` — `id` is the account's stable label and the committed ceilings-file key (non-empty, unique after trimming, never `probedAt`, `version`, or `accounts`); the dispatch dial starts each call at the next account, so pool order is a starting seat, not a trial order
2. No code change: `parseLlmAccounts` validates shape fail-visibly (`LLM_ACCOUNTS[i].<field>` in the error, including the id rules); rotation picks the pool up automatically
3. Run the standalone probe before the watcher. The strict watcher rejects a pool with no committed record for an account (see `.rpiv/guidance/scripts/architecture.md`, "Running the Judge Probe and Applying the Reading")
4. Failure signature: the exhaustion alarm lists a dead account as `account N (<baseUrl>)` (1-based position)
</important if>

<important if="you are adding a new platform fetcher">
## Adding a New Platform Fetcher
1. Extend `Post.platform` in types.ts with the new literal; note id-collision reasoning in the doc comment
2. Add `ENV_NAMES.<platform>Session`; reuse `resolveSession(env, ENV_NAMES.<platform>Session)` — the trailing-name param exists for exactly this. ANONYMOUS platform (no session secret, the glints precedent)? Skip this step: ride the zero-arg `contextFactory()` (src/fetch-threads.ts) and issue the platform's own API calls from inside a shared origin page via `page.evaluate` — same-origin, so cookies and fingerprint ride by construction
3. Create `src/fetch-<platform>.ts`: pure parser exports (`string → Post[]`) + one walk taking `ContextLike` from fetch-threads.ts — import the seam, never Playwright
4. Derive body-absent facts from ids with provenance comments; placeholder author if sources cannot join; module-top measured-constants block
5. Wire dispatch: a `resolveSurfaces` arm; platform filter + null-session skip-with-warn in index.ts; optional rider on `AuthenticatedFetchOptions`; runPool worker arm in `fetchSurfacesAuthenticated`
6. Email: platform token in `buildDigest` + subject suffix rule in `buildSubject` (suffix rides only when ≥1 match of the new platform)
7. Tests: `tests/fetch-<platform>.test.ts` with a staged-response `fakeContext`; mirror the `(BigInt(NOW) << 22n).toString()` trick if ids encode time. Detail-page enrichment (the glints shape)? Sort candidates client-side by the payload's timestamp, cap the detail navigations per tick, and drop capped-out candidates ENTIRELY (never judged, never seen — they retry next tick); a committed leg-state file carries the one-alarm-per-episode bit (the fresh-VM rule)
</important if>

<important if="you are adding an email variant">
## Adding an Email Variant
1. Pure `buildX(...)` builders in email.ts/heartbeat.ts — `string | null`, null means "nothing to send"; the sanctioned exceptions are builders that always have content (`buildLegDeadAlarmText`, `buildHaltAlarmText`, `buildHeartbeatSubject` return plain `string`)
2. Thin `sendX(..., config, transport?)` wrapper: gate → build → sendText → prefix log; never call nodemailer directly
3. The caller sets the failure policy in index.ts: digest = fail the run; status/alarm = best-effort try/catch + warn
4. Tests: builders assert exact strings (incl. the null case); senders use a fake Transporter recording sendMail args
</important if>
