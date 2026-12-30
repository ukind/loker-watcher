# tests/ — offline unit test suite

## Responsibility
Full-pipeline offline verification of src/ (plus every scripts/ CLI entry — commit-state-rebase.sh through the replay pair — and the two Claude hooks in scripts/hooks/) via `node:test` + `tsx` (`tsx --test "tests/**/*.test.ts"` — the recursive glob; test-layout.test.ts pins the literal and keeps every suite flat). Zero network, zero browser, zero writes inside the repo, zero mocking libraries — every double is a hand-written literal. The bash-spawning suite resolves bash once at module scope (MINGW/MSYS gate + `git --exec-path` fallback) and skips EXPLICITLY — naming the problem — when none resolves; `npm test` still exits 0. Per-test conditional skips use `t.skip("reason")` inside the one it() that needs a real binary (read-only probes only).

## Dependencies
- **node:test + node:assert/strict**, run via tsx — the only runner/assertion stack
- nodemailer contributes types only (fake transports); Playwright is never imported at test time (structural `*Like` doubles); the linkedin walk is exercised through scripted `PageLike` doubles — fake interception events drive the response join
- Consumers: `npm test` (the `tests/*.test.ts` glob auto-picks new files; CI's final gate); watch.yml does NOT run tests — merge gate only

## Coverage map (the 1:1 mirror rule, today)
```
config.ts, types.ts   — config.test.ts covers the two pure resolvers (heartbeat kill switch, run URL);
#                       types.ts stays pure-types (no test)
config-file.ts     → config-file.test.ts
email.ts, heartbeat.ts → email.test.ts, heartbeat.test.ts
extract.ts         → extract.test.ts         # fixture-driven: tests/fixture/tag-page.html, graphql-response.json
linkedin-parser.ts → linkedin-parser.test.ts     # response-filter matrix, $-ref text walk (chip = longest
#                                              #   per row), guarded id clock, URL builder pin,
#                                              #   timestamp-zip pairing 3/3, mismatch warn + prefix
linkedin-session.ts → linkedin-session.test.ts   # resolver reject matrix (all name LINKEDIN_COOKIES_FILE), quote asymmetry, storageState
linkedin-fetch.ts → linkedin-fetch.test.ts        # orchestration: shuffle, pacing, drain arms, join priority
linkedin-context.ts / linkedin-walk.ts            # the tagged-error guards + the factory seam + the walk,
#                                              #   through fetchLinkedInPosts (transcript, dry-round exit,
#                                              #   first-wins urn dedupe, pacing spacing, teardown every path)
linkedin-behavior.ts → linkedin-behavior.test.ts  # pure wake-band math + rng sampler + halt reason vocabulary
linkedin-capture.ts → linkedin-capture.test.ts    # the capture sink: atomic bodies, session stamps, warn-once
linkedin-payload.ts → linkedin-payload.test.ts    # all four failure classes + atomic round trip
glints-parser.ts → glints-parser.test.ts        # the variables builder, the payload parser matrix + drop+count +
#                                              #   the shapeFault tripwire, the JSON-LD parser, the text builder,
#                                              #   the mint (fixtures: glints-search-response.json,
#                                              #   glints-detail-page.html — schema-shaped synths until the
#                                              #   spike lands a real capture)
glints-capture.ts → glints-capture.test.ts      # the mirrored sink: atomic bodies, session stamps, warn-once,
#                                              #   retention, the kind discriminator, the off switch
glints-enrich.ts → glints-enrich.test.ts        # the cap boundary + the under-return pin, the cross-surface
#                                              #   dedupe + sort, the text merge, the no-block degradation,
#                                              #   the gate seam
glints-leg.ts → glints-leg.test.ts              # the reader degrade matrix, the writer round-trip, the
#                                              #   next-state matrix, the change-gated flush, the episode gate
glints-walk.ts → glints-walk.test.ts            # the evaluate arm, the fallback arm (scripted XHR doubles —
#                                              #   the listener attaches BEFORE the navigation), the tagged
#                                              #   errors, the pacing seam
fetch-glints.ts → fetch-glints.test.ts          # the orchestration: pacing spacing, merge/sort, stamp, join
#                                              #   priority, teardown, the episode sequence
probe-glints.ts → probe-glints.test.ts          # the entry-guard pin, the floor gates, the tagged-arm
#                                              #   propagation, the read-only posture
replay-glints.ts → replay-glints.test.ts        # offline replay: the schema pin, the USAGE gate, never writes
env-file.ts        → env-file.test.ts            # parser pins + merge contract (fills ONLY unset keys; real env
                                                 #   wins; missing = quiet no-op) + the hoisted upsertDotEnvLine writer pins
login-linkedin.ts (core) → login-linkedin.test.ts  # context seam injected, sleeps/clock injected — no headed Chromium in tests
fetch-threads.ts   → fetch-threads.test.ts   # structural PageLike/ContextLike doubles
index.ts           → index.test.ts           # full offline runWatcher runs via WatcherDeps doubles (the residual:
#                                              #   runWatcher core + timeStage + dedupePosts) + the F014 verbatim-move
#                                              #   splits: index-glints.test.ts (the third acquisition arm, the notify
#                                              #   three-way filter, the leg degrades), index-health.test.ts (the health
#                                              #   flush lifecycle + the availability pre-check), index-notify.test.ts
#                                              #   (email-per-surface, FR2/FR5/FR7/FR8/FR9, orphan skips)
judge.ts           → judge.test.ts           # residual: env parsing, pools/pipeline, payload pins
judge-prompts.ts   → judge.test.ts           # covered through judge.ts's facade (buildBulkMessages)
judge-dispatch.ts  → judge.test.ts, judge-rotation.test.ts   # covered through judge.ts's facade
#                                              #   (judgePost) and the rotation suite's integration cases
judge-availability.ts → judge-availability.test.ts
judge-parse.ts     → judge-parse.test.ts     # verdict parsers — pure string-in/string-out
judge-rotation.ts  → judge-rotation.test.ts  # cooldown, park budget, exhaustion suites
judge-ceilings.ts  → judge-ceilings.test.ts  # versioned envelope, exact legacy recognition, strict watcher
#                                              #   admission, fingerprints, selection, atomic no-op writer
judge-health.ts    → judge-health.test.ts    # committed health: reader degrade matrix, tick-merge matrix,
#                                              #   byte-stability gate, episode lifecycle, one-alarm gate
judge-tasks.ts     → judge-tasks.test.ts     # the pair resolver: effective-pair fallback, stamp-order tasks,
#                                              #   duplicate-configured first-wins, the pending drop
judge-shared.ts    → judge-shared.test.ts    # F015 direct predicate suite: allAvailabilityBlocked + exhaustionRecord
#                                              #   (the cap threshold imported from the judge-cap leaf, never a local
#                                              #   literal)
watcher-acquisition.ts → watcher-acquisition.test.ts  # Slice 5: the glints session/'all' forwarding and the
#                                              #   session-cleanup contracts (offline doubles)
judge-helpers.ts   — shared fixtures + canonical freshState + the fakeFetch/recordingSleep factories (not
#                      *.test.ts, never executed directly; consumed by the judge suites)
pool.ts            → pool.test.ts             # claim order, width clamp, empty/zero-width no-ops, rejecting worker
judge-exhaustion.ts → judge-exhaustion.test.ts # resolveBlockedPick flavor split over fake RotationState fixtures
judge-ramp.ts      → judge-ramp.test.ts       # classifyResponse N065 gate, rampLevel tallies, ceiling verdicts
pipeline-helpers.ts → index.test.ts covers dedupePosts (surfaceLabel rides the funnel logs; mergeSurfaceStamps
#                                              #   stays module-private)
recency.ts         → recency.test.ts
state.ts           → state.test.ts           # v2 schema, migration, prune, atomic write
threads-session.ts → session.test.ts         # GRANDFATHERED name drift — new files mirror <module>.test.ts
browser-constants.ts — no test (two string constants, exercised transitively by both factory suites)
capture-core.ts, logger.ts, judge-cap.ts — no direct suites: covered transitively (capture-core through
#                       both capture suites; logger through every suite's console spies, F014; judge-cap
#                       through judge-shared's imported leaf)
replay-report.ts, replay-skeleton.ts — covered through both replay suites (the F005/F016 extractions)
scripts/fetch-linkedin.ts → fetch-linkedin.test.ts   # CLI suite: scriptGit argv-transcript doubles (the transcript IS
#                                              #   the oracle), contextFactory pass-through, parked deferred() flush,
#                                              #   marker-file episode edges (preflight, rebase/retry, leg-dead)
watch-linkedin.ts  → watch-linkedin.test.ts   # cadence transcript (band-injected + flat default, never the old 600 s),
#                                              #   tick-before-sleep order, cap 0, both fault arms, the
#                                              #   entry-guard pin (importing starts no loop) — the suite
#                                              #   deliberately supersedes the old NO-TESTS-BY-DESIGN line
scripts/probe-judge.ts → probe-judge.test.ts  # the entry-seam suite: main(deps) RETURNS its exit code (ProbeJudgeDeps
#                                              #   injects probeAccount + the ceilings writer), so selection, timeout
#                                              #   reuse, complete-state saves, and write-before-gate run offline; the ramp
#                                              #   decision engine stays in src/judge-ramp.ts (suite above)
probe.yml / watch.yml → probe-workflow.test.ts # static topology, CAS lock, failure-aware commit, intended-blob
#                                              #   proof, lock release, and removal of the embedded probe
probe-linkedin.ts  → probe-linkedin.test.ts   # the runProbe rewrite: entry-guard import pin, pass path under
#                                             #   a pinned clock, the 10-post floor, the TAGGED local gates
#                                             #   (floor, no-surfaces) disjoint from the walk's halt/leg-dead/
#                                             #   all-faulted propagation, cookie preflight BEFORE any browser
linkedin-chain.ts  → linkedin-chain.test.ts   # the recording-legs transcript: login -> probe -> EXACTLY one
#                                             #   tick, abort arms by IDENTITY, the D2 cookiePath forwarding
#                                             #   (env never mutated), the D3 quiet-zero noop vs written outcome
replay-linkedin.ts → replay-linkedin.test.ts  # offline replay: pure printer over capture files (schemaVersion
#                                             #   pin), USAGE bare-print gate, never writes anything
reset-linkedin.ts  → reset-linkedin.test.ts   # idempotent deletes: cookie file → profile → halt latch in order,
#                                             #   removed/absent outcomes, failure throws naming the path
scripts/hooks/*    → gate-destructive.test.ts, format-on-edit.test.ts   # black-box spawnSync; import no src code
test-layout.test.ts                            # the layout pins: every suite flat (the recursive glob reaches them),
#                                              #   the package.json test literal, a >= 37-suite floor
package-gates.test.ts                          # F008/F009/F018: lint and format operand lists stay equal, the recursive
#                                              #   test glob, the madge/depcheck pins + their CI steps (reads
#                                              #   package.json + ci.yml by URL-relative path, never cwd)
scripts/commit-state-rebase.sh → commit-state-rebase.test.ts   # black-box scratch-repo git scenarios; bash gate + explicit skip
```

## File skeleton (strict assert; .js specifiers; titles are behavior specs)
```typescript
import assert from "node:assert/strict";          // ALWAYS strict — never bare node:assert
import { after, describe, it } from "node:test";  // after only when files are written
import { filterRecent } from "../src/recency.js"; // .js extension REQUIRED (NodeNext)
// describe per exported function, it per behavior — titles are observable outcomes, not method names
```

## Doubles are literals; BOTH idioms are acceptable (developer-confirmed)
```typescript
// Idiom A — inline literal, capture in a closure (email/heartbeat suites):
let captured: unknown = null;
const mockTransport = { sendMail: async (o: unknown) => { captured = o; return { messageId: "m1" }; },
} as unknown as Transporter;                        // exactly ONE double-cast, at construction
// Idiom B — named factory returning { double, captures } — the closure IS the test oracle.
// mockFetch returns real Response objects; branch on request CONTENT (prompt token, URL host), never on call
// order in POOLED contexts. Plain *Like doubles need NO cast; an inline mockFetch casts at the call site.
// scripts/ CLIs: scriptGit scripts a process double PER SUBCOMMAND — arrays script retries, the full argv
// transcript is the oracle (assert.deepEqual(git.calls, [["add",…],["diff","--cached","--quiet"],…])).
// Pooled concurrency: park responses in deferred<T>() promises, resolve in explicit order, drain with
// const flush = () => new Promise(r => setImmediate(r)); before each assertion (linkedin-fetch suite).
```

## Clock and env are parameters — pinned, never ambient
```typescript
const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);        // month is 0-based; never Date.now()
await runWatcher({ env: BASE_ENV, now: () => NOW, /* ... */ });   // env literal, not process.env
// Structured env values inline (LLM_ACCOUNTS: JSON.stringify([...])); a real Date.now passed AS the
// injected now is the sanctioned variant; ambient reads are the forbidden thing. Clock and env are
// parameters — pinned, never ambient. N077 removed the suite's last wall-clock assertion: the 429
// "no backoff" case now injects recordingSleep() and asserts the zero-sleep transcript directly.
```

## Temp files: lazy mkdtemp + one after(); hook suites use per-test mkdtemp + try/finally
```typescript
let dir: string | undefined;                        // undefined = no test needed a dir yet
after(async () => { if (dir !== undefined) await rm(dir, { recursive: true, force: true }); });
async function tempStatePath(name: string, seed?: AppState): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-index-"));   // prefix per suite: lw-config-, lw-state-, lw-index-
  return join(dir, name);
}
// Absence: assert.rejects(() => readFile(path), /ENOENT/) proves no write happened. Gate 1 contract: read
// before/after — byte-identical IS the assertion. Episode edges: the marker FILE's content is the oracle.
```

## Error messages are API (thunk + regex; validator form; domain predicates)
```typescript
await assert.rejects(() => loadWatcherConfig(p), /unknown key "keyword"/);   // async THUNK; regexes pin the discriminating fragment (/LLM_ACCOUNTS[0].model/), never whole sentences
await assert.rejects(() => writeStateAtomic(STATE, dirTarget), (error: unknown) => {
  assert.match((error as Error).message, /^state: atomic write failed for /); return true;   // multi-part: return true
});
await assert.rejects(() => judgePost(/* pool 429s out */), (e: unknown) => isRotationExhausted(e));   // tagged errors
// Tagged error WITH payload — catch-then-assert (predicate first, then inspect the carried data):
let caught: unknown;
try { await judgePost(/* pool 429s out */); } catch (error) { caught = error; }
assert.ok(isRotationExhausted(caught));
assert.deepEqual((caught as RotationExhausted).failures.map((f) => f.account), [1, 2]);
```

## Fixtures: trimmed real captures, numbered edges, mutation variants
```typescript
// Header comment (comment-capable formats only — HTML, not JSON): origin, date, trim policy, every planted
// edge. JSON fixtures cannot carry comments: their provenance lives in the LOADING TEST's titles instead.
const fixture = readFileSync(join(here, "fixture", "tag-page.html"), "utf8");   // import.meta.url, never cwd
// Variants by MUTATION of the fixture string (e.g. break the data-sjs JSON) — tolerance = equivalence:
// assert.deepEqual(extractPosts(mutated), extractPosts(fixture));
```
No keyword-agreement rule: fixture text stays verbatim-realistic to the capture (a former "must agree with keywords" rule was dropped — nothing enforced it and no fixture contains a shipped keyword).

## Architectural Boundaries
- **Offline only**: browser/SMTP/LLM faked via injection; importing src never loads Playwright (dynamic import)
- **Never touch `process.env` or repo files** — writes go to OS temp only; console access is call-through spies only (`t.mock.method(console, "log"/"warn", console.log.bind(console))` — F014 walk-log discrimination), never a silencing stub
- **No mock libraries**; the ONE shared-helpers exception is `tests/judge-helpers.ts` (the pure fixtures + the canonical `freshState` (N079) + the shared typed `fakeFetch` factory and `recordingSleep` (N078) — the repo's single fetch double-cast lives in the factory)
- **Hooks are black-box subprocesses** (`spawnSync(process.execPath, [hook], { input })` — no import, no mocking; `process.execPath` because the shebang is inert on Windows); full-pipeline oracles are layered: `WatcherRun` → disk state → captured subjects

<important if="you are adding a test for a new src module">
## Adding a Test for a New src Module
1. File: `tests/<module>.test.ts` (mirror the name; do NOT "fix" the grandfathered session.test.ts)
2. Find the injection seam in src — if the boundary is not injectable, add the optional trailing parameter to src FIRST
3. Build doubles per boundary: env literal, Response-based mockFetch, capture-closure transport, pinned NOW, mkdtemp files
4. Per exported function: happy path (deepEqual), gate/no-op case (called flag or ENOENT), failure case (thunk + message regex)
5. Concurrency behavior: measure with an inFlight/peak counter double; out-of-order completion with parked resolvers resolved last-first
6. Gates in order: `npm run typecheck` → `npm run lint` → `npm test`
</important if>

<important if="you are adding a test for a scripts/ CLI entry point">
## Adding a Test for a scripts/ CLI Entry Point
1. File: `tests/<script>.test.ts` (mirror the scripts/ name — fetch-linkedin, login-linkedin)
2. Ensure the injection seam FIRST: a deps object on the exported core function (`git`, `contextFactory`, `env`, `markerPath`, `now`, `sleepFn`) with lazy production defaults; keep the `import.meta.url === pathToFileURL(process.argv[1]).href` main-guard so importing never runs the CLI
3. Script external processes per subcommand (`scriptGit({ diff: 1, push: [1, 0] })` — push fails once, then succeeds); real-binary probes are read-only and guarded by an in-test `t.skip`
4. Pin the argv/sleep transcript with `assert.deepEqual(calls, [...])`, not just return values — ordering IS the contract; zero calls on an early return is also an assertion
5. Concurrency flows: parked `deferred` responses + a `setImmediate` flush between resolution steps
6. Files: lazy mkdtemp + one `after()` (prefix `lw-<script>-`); absence-oracles prove nothing was written; marker-file content pins episode edges across a simulated restart
7. Every failure message carries the child tool's own output (`/git said: fatal: …/`) plus aftermath pins (no push, payload untouched); pass `env: {}` literals to prove resolvers never touch ambient env
8. Gates in order: `npm run typecheck` → `npm run lint` → `npm test`
</important if>

<important if="you are adding a fixture">
## Adding a Fixture
1. Trim a REAL capture; if the format allows comments, add the header (origin, date, drops, numbered edges) — for JSON, put provenance in the loading test's titles instead
2. Locate edges by id/pk in assertions, not by position; each numbered edge named in at least one it() title
3. Load via `import.meta.url` + `readFileSync` at module scope
4. Assert byte-real values; recompute derived expectations explicitly (`new Date(1792755976 * 1000).toISOString()`)
5. Prefer in-test mutation for variants; a second FILE only when shape, not content, differs
</important if>

<important if="you are adding a test for a scripts/hooks file">
## Adding a Test for a Hook Script
1. Black-box only: resolve the hook path via `fileURLToPath(new URL("../scripts/hooks/<name>.js", import.meta.url))`
2. Drive it with `spawnSync(process.execPath, [HOOK], { input: JSON.stringify(event), encoding: "utf8" })`
3. Pin the exit-code contract: gate → 2 denies (stderr names the rule), 0 allows, 0 on unreadable stdin; formatter → always 0
4. For side-effect hooks, content mutation is the honest observable (the hook sets stdio:"ignore" and ignores the child's exit)
5. Pre-create any file a hostile-path pin needs, or an earlier existsSync gate fires and the assertion passes vacuously
</important if>
