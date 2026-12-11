---
date: 2026-12-09T10:55:52+0700
author: Yogiswara Utama
commit: 216a904
branch: ukind/feature/split-watcher-config-per-keyword
repository: feature-split-watcher-config-per-keyword
topic: "Fix and validate all tech debt in TECH_DEBT_AUDIT.md"
tags: [research, codebase, techdebt, judge, linkedin, state]
status: ready
last_updated: 2026-12-09T10:55:52+0700
last_updated_by: Yogiswara Utama
---

# Research: Fix and validate all tech debt in TECH_DEBT_AUDIT.md

## Research Question

Validate the discover shape against the codebase: land one finding per slice in risk order, add missing pins before each code move, and run typecheck, lint, and test after each slice. The findings are F001 to F031 in TECH_DEBT_AUDIT.md at commit 216a904. Research must trace each seam, name the pins that must land first, and resolve or carry each audit open question with code evidence.

## Summary

- The slice shape holds. Run-6 precedent proves phased, gated slices (Precedents below). One mega-commit produced doc drift and red tests. One finding per slice stays the delivery shape.
- F001 is safe only with a new pin first. Gate 2 differs from the match path: a failed heartbeat does not block persist. The heartbeat helper swallows send errors by doctrine at src/index.ts:66-94. A shared finish helper must call persist after notify with no helper-level catch. The pin must assert persist-despite-failed-heartbeat and saved:true.
- F004 pilot order changes by checkpoint decision. The audit names the LinkedIn walk first. That walk carries a shuffle and halt latches at src/linkedin-fetch.ts:236-310. The Threads authenticated fetch at src/fetch-threads.ts:323 has plain side arrays and no latches. The developer chose Threads first.
- F010 premise facts are wrong at HEAD. Non-null assertions exist today at src/email.ts:46-48,287 and src/linkedin-fetch.ts:239-240. Only one assign-in-while exists, at src/extract.ts:40. src/linkedin-parser.ts:138 is a declaration, not an assignment expression. The developer chose refactor-then-enable.
- F008 attaches to parseVerdict at src/judge-parse.ts:16. The audit name parseSingleVerdict matches no symbol in src. The cast at src/judge-parse.ts:31 needs unknown narrowing that mirrors parseBulkVerdicts.
- F024 job map in the question was mislabeled. No LinkedIn commit exists in watch.yml. The PC loop pushes the payload. Job-scoped contents: write works for both jobs. persist-credentials: false breaks commit-back as-is. The developer chose job-scope only.
- F013, F014, F018, and F020 already exist on side branches and never merged. Check ancestry before any slice reimplements them.
- Missing pins must land before code moves: Gate 2 heartbeat-failure order, walker drop reasons per reason, unlink-on-error for five writers, twin equality, and probe write-then-exit order.

## Detailed Findings

### F001, F004, F030 — runWatcher funnel, settled pool, bootstrap env

- Entry resolves deps once at src/index.ts:233-246: env at :234, config via loadWatcherConfig at :235, now at :236, sleepFn at :237, statePath at :238, judgeHealthPath derived at :244. WatcherDeps sits at src/index.ts:173.
- Startup platform and surface-label lines use the raw config partition. They sit at src/index.ts:246-254 with the D14 comment at :250-253. An extracted helper must not log labels after partition. Platform-off configs change content then.
- Partitions compute in the caller: linkedinSurfaces at src/index.ts:260-263, resolved non-LinkedIn surfaces at :264-266. resolveSurfaces throws on a leaked LinkedIn entry at src/config-file.ts:441-446.
- The movable acquisition unit is the whole timeStage closure at src/index.ts:268-320. The authenticated guard (session non-null and surfaces non-empty) at :283 is load-bearing. The walker builds a context eagerly and throws on zero surfaces at src/fetch-threads.ts:330-331. Logged-out fallback stamps surface labels at src/index.ts:620-623. LinkedIn arm calls linkedinFetch at src/index.ts:299.
- Gate 1 at src/index.ts:406-414 sends a timed heartbeat, returns saved:false, and writes no state. The parked run at src/index.ts:361-365 sends no heartbeat and reads no state. Do not merge either variant into a finish helper.
- Gate 2 at src/index.ts:514-531 runs heartbeat, timing log, persistJudged, then the no-new-matches log. Match path at src/index.ts:533-586 runs one timeStage closure at :543-577 with per-surface digest sends at :570-576, then persistJudged at :579. persistJudged itself sits at src/index.ts:597-608 and logs the state line at :606.
- Asymmetry is the key finding. A failed digest throws through sendText at src/email.ts:190-196 and blocks persist. Pinned at tests/index.test.ts:1067-1120. A failed heartbeat is swallowed inside the helper at src/index.ts:90-93 per the docblock at :66-72. Gate 2 still persists. No test exercises the catch branch today. Success pins exist at tests/index.test.ts:358-383 and tests/index.test.ts:481-500.
- A finish helper may own only the timeStage wrap, the timing: notify line, the persistJudged call with a post-notify now() reading, and return-shape construction. Both notify closures stay verbatim at call sites. resolveEmailConfig stays inside the match closure at src/index.ts:568. Gate 2 log order is timing, state, no-new-matches. timeStage uses default Date.now at src/index.ts:156-164, not deps.now. Passing the injected clock changes reported durations under test clocks.
- F004 pool contract: void return, one synchronous claim window at src/pool.ts:40-46, width clamped at src/pool.ts:33-52. A judge consumer carries indices at src/judge.ts:367-369, so a settled variant must be additive. A new export needs a live importer or knip fails.
- Threads pilot site: fetchSurfacesAuthenticated at src/fetch-threads.ts:323-381 holds side arrays at :335-337, slot-stamps at :343-349, formats failures at :354-357. Settled results arrive in input order. The per-surface FAILED warn fires at failure time today. Post-join reconstruction reorders warns. Warn-capturing tests sit at tests/fetch-threads.test.ts:499-571.
- LinkedIn site is the worst pilot. Inputs are shuffled pairs at src/linkedin-fetch.ts:236-242. Halt and leg-dead latches use first-wins at :246-247 with drain checks at :257-261. Join priority halt, leg-dead, all-faulted sits at :301-310. A settled pool has no cancellation predicate and no skipped sentinel. Latches stay in workers regardless.
- F030 bootstrap catch at src/index.ts:634-680 re-reads process.env at :644, :651, :667 and calls loadAccountHealth pathless at :645. Threading env alone proves nothing in tests. Testability needs an extracted handler with injected env, logger, transport, health path, and exit. Precedent exists: flushAndSendExhaustionAlarm at src/index.ts:118-148, tested at tests/index.test.ts:1545-1562.

### F002, F005 — parser walker sharing and replay report split

- Parser walker textFromChildren at src/linkedin-parser.ts:157 keeps per-call state at :158-160. resolve at :161-178 caches successful resolutions only (memo set at :175). Whole-ref branch at :181-188 uses one compound guard at :184. Missing row and seen row share one silent return at :187. That conflation is why the mirror exists.
- Path-ref branch at src/linkedin-parser.ts:190-193 walks resolve output unconditionally. A dead path yields undefined and walk(undefined) does nothing. WHOLE_REF_RE sits at src/linkedin-parser.ts:94 and PATH_REF_RE at :95. Sole ship caller is harvestTexts at :309, call at :324, reached from joinCards at :519.
- Replay mirror at scripts/replay-linkedin.ts:215 duplicates the walk rule-for-rule. Its only additions are drop counts: missing at :246, seen at :250, pathMiss at :260. TextDrops type sits at scripts/replay-linkedin.ts:109-116. junkCause consumes counts at :188. Harvest consumes the walker at :417 and computes cause at :447.
- Duplicate refTargets also exists: parser at src/linkedin-parser.ts:266, replay at scripts/replay-linkedin.ts:296. Text forms are dollar-optional. Graph forms are dollar-strict. Do not conflate them.
- Hook determination: an optional drop callback with reason union missing, seen, pathMiss keeps the private 2-arg wrapper output byte-identical. Replay then deletes the mirror. Acceptance probe grep -c textFromChildrenInstrumented scripts/replay-linkedin.ts prints 0.
- Per-reason pins must land before the move. Replay-level fixtures alone cannot detect label swaps because drop sums hide swaps. A direct attribution pin belongs beside the phantom-edge pin at tests/linkedin-parser.test.ts:214, in addition to replay-level pins.
- F005 layout: analyzeBody at scripts/replay-linkedin.ts:458-558 is pure over record.body and record.ordinal. It calls parseFlightRows at :459 and joinCards at :465-473. It touches no console and no IO. Presentation builders sit at :560-626: rowClassification :560-565, rowLine :567-578, probeLine :580-586, trackingLine :588-597, markersLine :599-603, verdictLine :605-612, printBodyAnalysis :614-626.
- Boundary: the whole :560-626 block moves to scripts/replay-report.ts. junkCause and TextDrops stay analysis-side; they compute causes, they do not format. runReplay composes analyze then print at scripts/replay-linkedin.ts:688-689. Entry guard stays in replay-linkedin.ts at :695-707.
- Test surface at tests/replay-linkedin.test.ts:21-26 imports BodyAnalysis type, REPLAY_NO_INPUT, isReplayNoInput, and runReplay. Only BodyAnalysis is at risk in the split. Byte-exact line pins at tests/replay-linkedin.test.ts:230-359 make the move regression-safe with no new tests.
- Knip discipline: export only printBodyAnalysis from the new module. Exported builders create dead exports. Type home for BodyAnalysis and RowCensus is an open decision (re-export from replay-linkedin.ts either way).
- Tooling risk: package.json:13 and package.json:15 enumerate scripts by hand. A new scripts/replay-report.ts is invisible to lint and format until listed, or until F011 lands first.

### F003, F023 — writeAtomicText and cookie mode

- Canonical body: stateTempPath at src/state.ts:310-313 mints distinct sibling temps. writeStateAtomic at src/state.ts:323-345 does mkdir, writeFile, rename, unlink-on-error, then rethrows a prefixed error at :343. Content builds before the try at :330.
- Seven bodies share that shape with six distinct error prefixes: state at src/state.ts:343, ceilings at src/judge-ceilings.ts:149, health at src/judge-health.ts:327, capture at src/linkedin-capture.ts:210, payload at src/linkedin-payload.ts:140, flag at scripts/fetch-linkedin.ts:187, cookie at scripts/login-linkedin.ts:116. Cookie prefix drops the word atomic. Tests anchor prefixes at tests/state.test.ts:305,325, tests/judge-ceilings.test.ts:219, tests/judge-health.test.ts:316, tests/linkedin-capture.test.ts:253.
- Serialization stays in each wrapper. Capture, payload, and cookie stringify inside their try today. Moving construction to wrappers lets a stringify fault escape unwrapped. Only circular or BigInt payloads reach that path.
- Signature determination: filePath, content, optional nowMs, plus an options field with mode and errorPrefix. The audit triple alone cannot carry F023 mode or the six prefixes. Cookie writer has no clock at scripts/login-linkedin.ts:99. env writer has no clock at src/env-file.ts:83-87. Both need the nowMs default from src/state.ts:310.
- Mode applies at temp creation. Rename carries the inode mode. A post-rename chmod leaves a default-mode window. Other writers pass no mode and keep current defaults.
- Logic that stays outside the helper: capture session stamp and retention prune at src/linkedin-capture.ts:192,212-226; payload envelope at src/linkedin-payload.ts:120-124; health change gate at src/judge-health.ts:352,369-372.
- Flag writer checks stay outside the rename window. Episode check at scripts/fetch-linkedin.ts:210 and latch check at :269 are policy reads. The helper stays a dumb unconditional rename. Node has no rename-noreplace.
- env writer goes last. upsertDotEnvLine at src/env-file.ts:83-103 returns false with no write on exact-line match at :98. The false gate stays before any helper call. Migration adds mkdir creation, inode swap, and mode reset. Catch-all read at :90-94 can destroy other keys after migration if an unreadable file gets replaced by a one-line document. Narrowing that catch to ENOENT is a separable decision.
- Pins today: real rename-failure pins exist only for state (tests/state.test.ts:295-312) and the flag writer (tests/fetch-linkedin.test.ts:838-859). Ceilings, health, and capture pins fail at mkdir and never exercise unlink (tests/judge-ceilings.test.ts:212-222, tests/judge-health.test.ts:310-320, tests/linkedin-capture.test.ts:242-259). Payload, cookie, and env have no failure pin. Rename-failure pins (target is a directory, zero tmp remains) must land before those five migrate.
- F023 mode assert: CI runs ubuntu at .github/workflows/ci.yml:18, where a POSIX mode equality pin works. Windows Node maps modes weakly, so gate the assert off win32. True Windows protection is the cookie directory ACL. Node stdlib has no ACL API and the repo has no icacls use. Skip-on-win32 versus icacls spawn stays open.

### F006, F008, F009, F013 — judge dispatch core

- Loop trace: pick at src/judge-dispatch.ts:138, claim at :157, nested attempt at :158-241, release in finally at :241, directive acts after release gate at :246-268. 429 cools and rewinds at :172-180 and :253. Retryable 5xx backs off at :182-191, sleeps after release at :257, then pins at :263. Terminal stamps at :199. Transport throw stamps at :236.
- F006 extraction may own only pure classification: ok versus non-ok, 429 membership, retryable set at src/judge-dispatch.ts:65, terminal status, extracted rawContent. Headers carry nothing today; no Retry-After read exists. Cooldown stays flat 60s at src/judge-rotation.ts:53. A headers parameter is inert unless Retry-After semantics land, which changes behavior.
- Pin, rewind, stamp, delay selection at :189, and sleepFn stay in the loop. Both onContent callbacks stay in wrappers: batch at src/judge-dispatch.ts:345, post at :435. Warn builders stay byte-identical at :326-343 and :421-432. Order is load-bearing: cool at :172 before warn at :173; warn at :193 before stamp at :199; warn at :235 before stamp at :236; backoff warn at :190 before sleep at :257.
- Classify must consult content only on the ok path. Parsing error bodies can throw into the transport catch and stamp spuriously.
- F009 cast at src/judge-dispatch.ts:206-210 asserts a choices shape. Non-object bodies degrade to undefined content and hit typeof guards at :346 and :436 with no stamp. Exception: a top-level null body throws on .choices access, lands in the transport catch at :231, and stamps a network error at :236. Narrowing null to undefined changes stamping semantics. That choice stays open.
- Ramp counterpart classifyResponse at src/judge-ramp.ts:35 parses at :38 and gates on choices !== undefined at :39. Any non-undefined choices passes, including null and empty array. Dispatch requires a string content. Share only the low-level guard chain. Keep each caller acceptance predicate distinct. Unifying predicates tightens ramp ceilings or loosens dispatch.
- F008: parseVerdict at src/judge-parse.ts:16 casts JSON.parse output at :31 before its object guard at :33-37. The brace slice at :24-30 makes runtime safe today; the cast is a type-level lie. Safe pattern exists in-file: parseBulkVerdicts parses unknown at :86 with guard at :87-89; readVerdict guards before cast at :51-55. parseVerdict can delegate to readVerdict after the unknown guard. Both parsers stay total inside try blocks at :38-45 and :92-94.
- F013 twins: HEALTH_CAP_STREAK at src/judge-rotation.ts:68 (uses :212, :265) and HARD_FAIL_TICKS_TO_CAP at src/judge-health.ts:47. Both doc sites demand equality. Drift splits consumers: rotation pick uses the local twin, while src/judge-shared.ts:59 and :157 use the health constant, consumed via src/judge-exhaustion.ts:61. Degraded-line rendering reads health at src/judge-health.ts:285.
- Existing test at tests/judge-rotation.test.ts:866 names the streak but hardcodes values and imports neither constant. It pins only threshold greater than one. Mechanism options: export HEALTH_CAP_STREAK and dual-import equality in the test, or a behavioral pin driving value and value-minus-one against HARD_FAIL_TICKS_TO_CAP. A shared production constant breaks zero-runtime-import identity at src/judge-rotation.ts:37-46. Export without a test importer fails knip.

### F014 — probe entry injection

- main at scripts/probe-judge.ts:172 loads config at :174 (uncaught), resolves accounts at :177, exits 1 at :181 before any write. probeAccount runs per account at :124 via allSettled at :190-192. classifyDead sits at :100-112. probedAt stamps at :225. writeCeilingsAtomic awaits at :226. Dead gate exits 1 at :235. Success returns void at :238; no explicit exit 0 exists.
- Order is load-bearing. The watch freshness gate reads probedAt at .github/workflows/watch.yml:68. Commit-ceilings runs only on green at watch.yml:97. A red probe write never commits and never starts the window. Pins must assert script-level awaited-write-before-exit, not commit behavior.
- Injection needs more than the audit trio. Inject account resolution (or env record), config load at :174, the probe leg, the write function or path at :226, clock at :225, and exit. The write seam is mandatory: the live path writes state/judge-ceilings.json (src/config.ts:96).
- Probe leg level is open: inject whole probeAccount at :124, or thread fetchFn through calls at :132,150,155,157 to src/judge-ramp.ts:60 and :140. Resolve-plus-exit injection alone still hits the network through real probeAccount.
- Exit seam shape is open: a never-returning exit with a throwing test double, or a returned code mapped in the entry guard at scripts/probe-judge.ts:240-242. House pattern is return-or-throw with guard mapping (scripts/probe-linkedin.ts:162,249-278).
- Import safety holds today: guard at :240-242 is false under tsx --test. No test imports probe-judge (grep over tests returns zero). A new suite lands via the flat glob at package.json:11. Export main plus deps types knip-safe when the suite imports them (ChainDeps precedent at scripts/linkedin-chain.ts:48,68).
- Pin shape: shared recording stubs. Resolve failure gives exit:1 only. Dead account gives write, then exit:1. Success gives write only with probedAt present.

### F007, F031 — logger seam and config warnings

- Sites: 32 console calls in src/index.ts (lines :83,92,132,146,246,254,307,321,323,331,354,363,411,412,415,425,427,431,445,487,510,523,525,555,561,578,606,624,641,659,671,677), about 180 across src and scripts. Every site passes one pre-prefixed string. No multi-arg calls exist in src.
- Logger shape: log, warn, error taking one string. Default wraps console at call time with arrow functions, not captured references. Call-time wrapping keeps t.mock.method(console, ...) tests working (tests/index.test.ts:638,673,702,1010,1452; tests/config-file.test.ts:488,503,523). The default adds no prefix or timestamp, so workflow log lines stay byte-identical.
- Injection: optional logger field on WatcherDeps at src/index.ts:173, resolved before loadWatcherConfig at :235. Helpers without deps receive logger as a parameter: heartbeat :83,92; flushAndSendExhaustionAlarm :132,146 (exported, tested; new field optional at :118-126); persistJudged :606; fetchLoggedOutPosts :624.
- New src/logger.ts exports Logger type and one default. Both need importers or knip fails. A factory with no test importer is a dead export.
- Migration order: src/index.ts first (bootstrap catch at :641,659,671,677 uses the default), then scripts with deps objects (scripts/fetch-linkedin.ts:84, scripts/probe-linkedin.ts:108, scripts/watch-linkedin.ts:35,62, chain, login, reset, replay deps), then leaf modules with trailing optional logger parameters (src/fetch-threads.ts:206,297; src/email.ts senders; src/heartbeat.ts:191; judge family).
- Transition risk: an injected fake logger does not capture callee logs until callees migrate. Tests must not convert console-mock assertions before their callees migrate.
- F031 flow: loadWatcherConfig at src/config-file.ts:103, validateConfig :128, readSurfaces call :145, warnDuplicateSurfaces call :301, definition :303-316, console.warn at :314. All other validation is pure and throw-shaped. Tests capture console.warn at tests/config-file.test.ts:486-528.
- Checkpoint decision: warn-only stands. Recommended shape: validator returns warnings as data internally; loader boundary prints through a sink defaulting to console.warn. Precedent is the pure-core plus console-wrapper split at src/judge-ceilings.ts:55,119. Five production callers print: src/index.ts:235, scripts/fetch-linkedin.ts:380, scripts/probe-judge.ts:174, scripts/probe-linkedin.ts:163, scripts/watch-linkedin.ts:137. A warnings field on WatcherConfig pollutes every injected deps.config literal. A {config, warnings} return breaks five callers and about 50 test sites.
- Duplicates collapse downstream today: judge tasks first-wins at src/judge-tasks.ts:75-81, email groups dedupe at src/email.ts:95-102. Fetch walks both entries, so the message is true for judge and email only.

### F010, F011, F015, F016, F017, F018, F019, F020 — tooling and CI chain

- Gates at package.json:11-15. CI gates at .github/workflows/ci.yml:28-40: npm ci, typecheck :31, lint :34, test :37, knip :40. Common failure class: vacuous gates that exit 0 while covering nothing.
- F018 first, in its own commit: biome ^1.9.4 at package.json:35, schema pin at biome.json:2. Upgrade churn includes files.ignore migration at biome.json:4-11 and organizeImports at :12-14. Write F010 overrides and F011 scope against the new schema once. A side branch holds a Biome 2 landing (f33c9e1, Precedents).
- F010 corrected facts: noNonNullAssertion off at biome.json:26; noAssignInExpressions off at :27. Enabling the first turns lint red on src/email.ts:46-48,287 and src/linkedin-fetch.ts:239-240, plus test sites (tests/linkedin-fetch.test.ts:1583-1588; definite-assignment forms at tests/judge-rotation.test.ts:682,988). Whether definite-assignment flags varies by Biome version. Sole assign-in-while: src/extract.ts:40 over a fresh global regex at :38. src/linkedin-parser.ts:138 is a const declaration. An override for the parser file would be a dead exemption. Checkpoint decision: refactor src sites first, then enable repo-wide. For extract.ts, either a file-scoped override or a matchAll refactor deletes the exemption.
- F011: lint and format enumerate eight scripts files at package.json:13,15. Biome skips traversed .sh files; the repo asserts this at tests/commit-state-rebase.test.ts:13. Directory traversal is proven in-tree via scripts/hooks at package.json:13. Asymmetry: lint includes scripts/hooks, format excludes hooks at package.json:15. Directory format pulls hooks into --write scope silently. Alternatives: directory args both gates, or a lint-scope test pinning every scripts/*.ts file in both lists. AGENTS.md lint enumeration must move with either fix. tsconfig include at tsconfig.json:17 already typechecks missed scripts; loss is style-only.
- F016: test script at package.json:11 is a bare flat glob over 37 suites. Windows cmd does no glob expansion; tsx and Node 22 expand it. CI bash expands it. Two expanders, same result today. Quoted recursive glob forces Node expansion everywhere; risks are zero-segment ** matching and quote survival through npm cmd wrapper. Flat-layout assertion test freezes layout with zero glob change. Either way, verification is executed-test count, never exit code alone. Baseline counts feed F015.
- F017 chain: lint-staged ^15.3.0 at package.json:39 (resolved 15.5.2) to execa 8.0.1 to cross-spawn 7.0.6, dev-only. No child_process in src. Shipped spawns use arg arrays at scripts/fetch-linkedin.ts:60 and scripts/hooks/format-on-edit.js:35. Resolved 7.0.6 already exceeds the CVE-2024-21538 fix; read the operative fix line from a fresh npm audit. Paths: lockfile-only audit fix, or lint-staged major to execa 9. Fresh audit confirms; audit-fix success alone does not.
- F020 audit step: npm audit --audit-level=critical after npm ci at .github/workflows/ci.yml:28. Include dev dependencies; --omit=dev misses the exact F017 recurrence (side-branch precedent ae4e55c shipped advisory omit-dev, which cannot catch it). Gate and F017 fix land together or fix first; gate-first turns main red.
- F020 madge: absent from devDependencies at package.json:34-41, no config, no CI step. Bare madge --circular processes 0 files: sources are .ts and specifiers are ESM .js. Leaf doctrine records the gap at src/judge-account.ts:1-7 and src/linkedin-walk-static.ts:145-152. A prior configured run found 9 type-only cycles. Configure TS ESM madge with a processed-count assertion, or drop the claim. Knip detects unused files, not cycles; dropping leaves that gap explicit.
- F019: seven mutable uses: actions/checkout@v4 at .github/workflows/ci.yml:21 and .github/workflows/watch.yml:52,156; actions/setup-node@v4 at ci.yml:23 and watch.yml:82,163; actions/cache@v4 at watch.yml:176. The cache use is absent from the FRD list; inclusion stays open. No dependabot.yml exists under .github. Add github-actions ecosystem updates with the pinning. Validate pinning together with F024 on a dispatch run; checkout defines credential persistence behavior.
- F015: no coverage tool in devDependencies (package.json:34-41) and no CI step. Five modules have zero direct test imports: browser-constants, judge-shared, linkedin-walk, linkedin-walk-static, sleep. Importers are transitive (src/fetch-threads.ts:29,33,35; src/linkedin-context.ts:17; src/judge-dispatch.ts:50,51; src/linkedin-fetch.ts:42). src/sleep.ts:13-14 is bypassed by injected sleepFn recorders by design. Mechanism open: Node 22 built-in V8 coverage (no dep, tsx source-map fidelity risk) versus c8 (devDep, then itself under the F020 audit gate). Subprocess suites miss in-process coverage. Publish non-gating readings first; gate only after two stable readings taken after the F016 decision.

### F022, F024 — browser orphan and workflow permissions

- F022 mechanism: makeChromiumContextFactory at src/fetch-threads.ts:147 launches at :150, opens context at :151-156, adds init script at :157, with no try block. browser.close exists only on the returned handle at :189-192. Consumers await the factory before their try blocks (src/fetch-threads.ts:232, :331) with finally-close at :261-262 and :374-375. A setup throw orphans Chromium. Getters: single-shot CLI exit usually reaps it; nothing guarantees reaping.
- Determination: wrap exactly newContext plus addInitScript after launch. browser.close is authoritative; it closes all contexts. Each cleanup step gets its own guard so one close failure cannot skip the other. Rethrow the original setup error unmasked. A finally-close shape replaces the original error whenever close rejects. Trap pattern exists at src/state.ts:338-341.
- LinkedIn factory scope: deliberately out of F022. src/linkedin-context.ts:9-14 and :100-109 record the duplication rationale: shared factory widening breaks three doubles under strictFunctionTypes; re-exporting the private factory reintroduces knip dead-export N012 (src/browser-constants.ts:14). Mirroring the guard there stays an open decision.
- F024 mechanism: contents: write at .github/workflows/watch.yml:13-14 governs every job from :28. No job-level permissions exist. No persist-credentials key exists anywhere in .github/workflows. Committing invokers of scripts/commit-state-rebase.sh: exactly three. Probe ceilings commit at watch.yml:117 (freshness gate :106, file :111). Watch health failure-path commit at :226 (file :219). Watch state commit at :256 (files :239,245). No read-only job exists in watch.yml; ci.yml runs contents: read at .github/workflows/ci.yml:13-14.
- Correction: watch.yml:256 is the watch job Commit state step, not a LinkedIn commit. The PC loop pushes state/linkedin-posts.json via pushPayload at scripts/fetch-linkedin.ts:330-380 with writePayloadAtomic at :484. watch.yml:24-25 confirms the workflow only reads that file.
- Determination: job-scoped write works unchanged. The script authenticates implicitly through persisted checkout credentials: pull --rebase at scripts/commit-state-rebase.sh:82, push --force-with-lease at :122. No token, helper, or remote injection exists in workflow heads or script. persist-credentials: false breaks pull auth, mislabels the failure as a rebase conflict at :82-83, loses the ephemeral-runner commit, and risks a duplicate digest next tick. Checkpoint decision: scope write to probe and watch jobs; keep credential persistence.

### F012, F021, F025, F026, F027, F028, F029 — docs and config drift

- Ground truth: AppState v3 at src/state.ts:27-31 (seenPostIds stamped map :29, judgedPairs :30), CURRENT_STATE_VERSION 3 at :40, migration :119-155, save gate on fresh id or landing pair at :380-387. Four committed files exist. One writer per file: seen and health by watch job, ceilings by probe job, linkedin-posts by PC loop.
- F025: README.md:10-13 says three files and seen ids. Required: four files named with writer each, schema v3 shape, one-writer rule. README.md:305-308 already states one-writer correctly; mirror .rpiv/guidance/architecture.md:5-10 framing so the workflow never implies it writes the payload.
- F026 step 5 at README.md:31 is false. Shipped flow resolves pending pairs at src/index.ts:389-409; pendingJudgeTasks at src/judge-tasks.ts:110-125 keeps legacy seen posts done for the global pair only. A seen post with a new custom pair re-enters judging. Step 6 at README.md:32 is false twice: pairKey is exact JSON at src/judge-tasks.ts:37-39, tasks group by pair before slicing at src/judge.ts:248-265 (BATCH_SIZE 10 at :28), and skipped pairs stay pending at src/judge.ts:423-428. Fallback sentence: absent or empty per-surface list falls back to the top-level list for that key only (src/config-file.ts:266-289, return :288; src/judge-tasks.ts:44-57). README.md:149 already states it; steps 5-6 must stop contradicting it.
- F027: candidate term at watcher.config.json:34 can never fire. Matching is substring at src/heartbeat.ts:64-66, used at :87. Term developer at watcher.config.json:22 masks the misspelling. Correctly spelled web developer at watcher.config.json:6 sits in the judge keywords list, a separate net with zero judge impact from this fix. Determination: reject the duplicate-term check in readStringArray at src/config-file.ts:175-195. It would not catch a misspelling, it would reject previously valid configs, it would miss per-surface lists that bypass readStringArray via readSurfaceList, and it would invert the warn-only duplicate doctrine in the same file. Delete versus respell stays open; both are functionally neutral.
- F028: 51 ticket-prefixed references. Families: N numbers, D decisions, FR requirements, Phase numbers. Sites near src/browser-constants.ts:2,14 already gloss codes in prose. Determination: one prefix glossary in AGENTS.md Conventions (AGENTS.md:197), references kept verbatim. Per-file first-use expansion duplicates definitions and guarantees drift. Per-prefix versus per-number list stays open; audit wording supports per-prefix.
- F029: guidance line at .rpiv/guidance/src/architecture.md:29 moves v2 to v3 with judgedPairs beside seenPostIds. Companion stale lines in the same file: migration summary at :177 and save-gate summary at :183. Update all three or the State section keeps misdirecting the next change.
- F012: tests/session.test.ts:6 imports src/threads-session.ts. Guidance grandfathers the name at .rpiv/guidance/tests/architecture.md:54 and forbids fixing it at :157. Acceptance pin: old name and import stay unchanged.
- F021: operator step only. Policy at .rpiv/guidance/architecture.md:59-63; stale baseline at :57. Audit measurement: 7103 loose objects, 806.88 MiB loose versus 67.67 MiB pack, about five times the 150 MiB trigger. One git gc --aggressive from a full clone after explicit go. Record new baseline and date in guidance strictly after the run. No scheduled gc.

## Code References

- src/index.ts:173-254 — WatcherDeps seam, dep resolution, raw-config log lines
- src/index.ts:268-320 — acquisition timeStage closure (F001 movable unit)
- src/index.ts:361-414 — parked run and Gate 1 exits
- src/index.ts:514-608 — Gate 2 tail, match tail, persistJudged
- src/index.ts:634-680 — bootstrap catch, ambient env reads (F030)
- src/index.ts:66-94 — heartbeat helper swallow doctrine
- src/fetch-threads.ts:147-192 — Threads context factory, unguarded setup (F022)
- src/fetch-threads.ts:323-381 — fetchSurfacesAuthenticated side arrays (F004 pilot)
- src/linkedin-fetch.ts:236-310 — shuffle, latches, join priority (F004 hard site)
- src/linkedin-parser.ts:157-225 — textFromChildren walker (F002)
- src/linkedin-parser.ts:266 — parser refTargets
- scripts/replay-linkedin.ts:215-294 — instrumented mirror walker (F002 delete target)
- scripts/replay-linkedin.ts:296-321 — replay refTargets duplicate
- scripts/replay-linkedin.ts:458-558 — analyzeBody, pure (F005 stays)
- scripts/replay-linkedin.ts:560-626 — six report builders plus printer (F005 moves)
- scripts/replay-linkedin.ts:663-707 — ReplayDeps, runReplay, entry guard
- src/state.ts:310-345 — stateTempPath and writeStateAtomic (F003 canonical body)
- src/state.ts:27-40 — AppState v3 schema (F025, F029 ground truth)
- src/judge-ceilings.ts:130-149 — ceilings writer body
- src/judge-health.ts:308-327 — health writer body
- src/judge-health.ts:47 — HARD_FAIL_TICKS_TO_CAP (F013 twin)
- src/judge-rotation.ts:68 — HEALTH_CAP_STREAK (F013 twin)
- src/judge-rotation.ts:212,265 — twin use sites in pick and claim
- src/judge-shared.ts:59,157 — health-constant consumers
- src/linkedin-capture.ts:159-226 — capture sink writer and prune
- src/linkedin-payload.ts:117-140 — payload writer body
- scripts/fetch-linkedin.ts:173-189 — flag writer body
- scripts/fetch-linkedin.ts:330-380 — pushPayload (PC commit path)
- scripts/login-linkedin.ts:93-116 — cookie writer (F023 mode site :102)
- src/env-file.ts:83-103 — upsertDotEnvLine contract (F003 last)
- src/judge-dispatch.ts:100-268 — dispatchLlmCall attempt loop (F006, F009)
- src/judge-dispatch.ts:206-213 — response.json cast (F009)
- src/judge-dispatch.ts:308,405 — wrapper entry points; onContent at :345,435
- src/judge-parse.ts:16-45 — parseVerdict cast (F008)
- src/judge-parse.ts:51-96 — readVerdict and parseBulkVerdicts safe pattern
- src/judge-ramp.ts:35-44 — classifyResponse weak gate (F009 counterpart)
- src/pool.ts:33-52 — runPool void contract (F004)
- src/config-file.ts:103-316 — load, validate, duplicate warn (F031)
- src/config-file.ts:175-195 — readStringArray (F027 rejected check site)
- src/config-file.ts:266-289 — readSurfaceList fallback collapse (F026)
- src/judge-tasks.ts:37-125 — pairKey, effectivePair, pendingJudgeTasks (F026)
- scripts/probe-judge.ts:172-242 — main, write-then-exit order, entry guard (F014)
- src/extract.ts:38-40 — sole assign-in-while (F010)
- src/email.ts:46-48,287 — non-null sites (F010 corrected premise)
- src/linkedin-fetch.ts:239-240 — shuffle non-null sites (F010)
- package.json:11-15 — test, lint, format gate definitions (F011, F016)
- package.json:35,39 — biome and lint-staged versions (F017, F018)
- biome.json:26-27 — disabled rules (F010)
- .github/workflows/ci.yml:21-40 — action tags and four gates (F019, F020)
- .github/workflows/watch.yml:13-14 — workflow-level contents: write (F024)
- .github/workflows/watch.yml:52,82,156,163,176 — mutable action tags (F019)
- .github/workflows/watch.yml:106-117 — freshness gate and ceilings commit
- .github/workflows/watch.yml:214-256 — health and state commits
- scripts/commit-state-rebase.sh:82,122 — implicit-auth pull and push (F024)
- src/fetch-threads.ts:150-157 — launch, newContext, addInitScript (F022)
- src/linkedin-context.ts:9-14,100-109 — duplicated factory rationale
- README.md:10-13,31-33 — stale state paragraph and steps (F025, F026)
- watcher.config.json:34 — dead candidate term (F027)
- src/heartbeat.ts:64-66 — substring candidate matching (F027)

## Integration Points

### Inbound References
- src/index.ts:634 — entry guard runs runWatcher with no deps; watch.yml runs npx tsx src/index.ts on cron
- src/index.ts:235 — runWatcher loads config; five script callers load it too (scripts/fetch-linkedin.ts:380, scripts/probe-judge.ts:174, scripts/probe-linkedin.ts:163, scripts/watch-linkedin.ts:137)
- scripts/probe-judge.ts:240-242 — entry guard; watch.yml:95 runs the probe step
- scripts/commit-state-rebase.sh:82,122 — invoked only from watch.yml:117,226,256 commit steps
- scripts/replay-linkedin.ts:695-707 — entry guard; npm script at package.json:22
- tests/index.test.ts:358,451,481,1067 — funnel gate pins (success, Gate 1, disabled heartbeat, digest failure)
- tests/replay-linkedin.test.ts:21-26 — replay public surface imports
- tests/state.test.ts:295-325 — sole real unlink pin today

### Outbound Dependencies
- src/index.ts:283,291,299 — Threads authenticated, logged-out, and LinkedIn payload arms
- src/index.ts:597-608 to src/state.ts:361-421 — persistJudged to saveState
- src/judge-dispatch.ts:138,157 — pick and claim into src/judge-rotation.ts
- src/judge-dispatch.ts:30,442 — parseVerdict import and call
- src/config-file.ts:301,314 — warnings currently printed inside validation
- src/judge-ceilings.ts:55,119 — pure-core plus console-wrapper precedent for F031 sink
- scripts/probe-judge.ts:132-157 — probeFetch and ramp calls into src/judge-ramp.ts:56-60,136-140
- scripts/fetch-linkedin.ts:330-380 — PC pushPayload commit path
- package.json:13,15 — lint and format enumeration gates over every script
- .github/workflows/ci.yml:28-40 — CI gate chain consuming package.json scripts

### Infrastructure Wiring
- src/index.ts:173 — WatcherDeps is the single DI seam; F007 logger and F031 sink join it
- package.json:11 — flat test glob feeds F015 coverage denominator and F016 decision
- tsconfig.json:16-17 — typecheck includes src and scripts wholesale
- .github/workflows/watch.yml:13-28 — one permissions block governs both committing jobs (F024)
- .github/workflows/watch.yml:68,97 — freshness gate reads probedAt; commit step green-only (F014 order)
- .husky/pre-commit:1 — npx lint-staged entry for the F017 chain
- scripts/hooks/format-on-edit.js:35 — direct biome bin spawn, path-stable across F018 upgrade

## Architecture Insights

- Notify-before-persist is the single load-bearing order. Digest failure blocks persist; heartbeat failure does not. Any shared finish helper must preserve that asymmetry inside the notify closures, never in helper-level catch logic.
- Parsers stay total. Narrowing from unknown must sit inside existing try blocks. Hostile bodies degrade to parse miss, except the null-body path that stamps as transport error today.
- Zero-runtime-import identity in src/judge-rotation.ts excludes shared production constants. Twin-value pins live test-side only: dual-import equality or a behavioral pin.
- Pure-core plus console-wrapper is the house split (src/judge-ceilings.ts:55,119). F031 warnings-as-data follows it: validator returns data, loader boundary prints through a sink.
- Every gate must print a count. Tests run, files linted, madge files processed, coverage percent. Exit code zero with zero work is the failure class behind F011, F016, and F020.
- Exports are knip surface. New exports (logger default, HEALTH_CAP_STREAK, probe main, replay-report printer) land with their importers in the same slice. Verify knip per slice, not only at the end.
- Byte-verbatim moves, logic edits in separate commits. Run-6 doctrine; the one violation shipped a behavioral bug (2338274).
- Docs ride with the slice that changes the model. README and guidance in the same slice as schema or flow changes. Measured counts only, never remembered totals.

## Precedents & Lessons

9 similar past changes analyzed.

### Precedent: Run-6 tech-debt remediation — phased gated slices
**Commit(s)**: cd2297f, aa852b5, 6c6fa92, f93bfb4, 02719c6, f50067d (2026-11-14); trim 0badab4 (2026-11-14)
**Blast radius**: 2-25 files per phase across 4 layers
  src/ — judge split, LinkedIn split, shared stateTempPath
  scripts/ — tick call sites re-pointed
  tests/ — per-phase suites
  docs — README, guidance, AGENTS sync in phase 6 only

**Follow-up fixes**:
- 2338274 — judge park bug after a logic edit rode inside a move

**Lessons from docs**:
- .rpiv/artifacts/solutions/2026-11-13_19-51-54_tech-debt-run6-remediation.md — byte-verbatim moves; new CI gates break on first land, budget a fix window

**Takeaway**: This is the proven shape for F001-F031, including its known first-land breakage.

### Precedent: Run-7 mega-refactor — the anti-pattern
**Commit(s)**: 60271da (2026-11-19)
**Blast radius**: 45 files across 5 layers in one commit
  src/ — judge and pipeline internals, new judge-ramp and pipeline-helpers
  scripts/ — five PC scripts touched
  tests/ — 15 suites reshaped

**Follow-up fixes**:
- 053af8e — guidance and README catch-up, same day
- 9b14244 — separate high-severity cluster outside the refactor

**Lessons from docs**:
- .rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md — red test at branch tip; probe-judge ran main at import time

**Takeaway**: One finding per slice exists because this commit immediately produced doc drift and red tests.

### Precedent: Health-cap pin F013 — solved twice, never merged
**Commit(s)**: cd1a561 (2026-11-10, ukind/fix-tech-debt); 44dafd7 (2026-11-16, origin/ukind/feature-auto-login-threads)
**Blast radius**: 2 files and 13 files across 2 layers
  src/judge-rotation.ts — one branch exports HEALTH_CAP_STREAK, the other keeps it private
  tests/ — equality test versus behavioral seed test

**Follow-up fixes**: none; neither branch merged. The constant stays private at src/judge-rotation.ts:68 today.

**Takeaway**: Pick the mechanism consciously and check ancestry before reimplementing branch work.

### Precedent: Probe entry guard F014 — side branch plus on-HEAD sibling seam
**Commit(s)**: d8760ff (2026-11-16, not ancestor); e624cec runProbe seam (2026-11-12, ancestor)
**Blast radius**: 2 files (probe) and 15 files (runProbe seam) across 3 layers

**Follow-up fixes**: 60271da extracted judge-ramp on HEAD and left the F014 gap in place.

**Takeaway**: Entry guard plus deps injection lands before any offline probe test. Copy the runProbe seam at scripts/probe-linkedin.ts:162.

### Precedent: Judge extraction F001/F006/F008/F009 — done twice
**Commit(s)**: f14d9f9 (2026-10-30); 0cc8f3f (2026-11-10, not ancestor); f93bfb4 (2026-11-14, ancestor re-do)
**Blast radius**: 15, 10, and 7 files across 3 layers

**Follow-up fixes**:
- 0badab4 — extraction overshoot trim
- 44dafd7 — facade deletion in a separate atomic commit

**Takeaway**: Extract byte-verbatim, delete facades in the same commit, budget an overshoot trim.

### Precedent: Atomic state writes F003
**Commit(s)**: 93a3f38 (2026-10-27); f50067d phase 6 (2026-11-14)
**Blast radius**: 12 and 25 files across 4 layers
  src/state.ts — shared temp naming landed; write bodies stayed duplicated in five modules

**Follow-up fixes**: none for the write body; duplication survived two audits.

**Takeaway**: Land gitignore and self-cleaning rules with the helper; pin unlink per writer first.

### Precedent: CI and tooling gates F010/F011/F015-F020
**Commit(s)**: 0c06f27 knip gate (2026-11-18, ancestor); f33c9e1 Biome 2 (2026-11-16, not ancestor); ae4e55c madge plus advisory audit (2026-11-16, not ancestor)
**Blast radius**: 2, 21, and 3 files

**Follow-up fixes**:
- dd7820d — main CI red at the knip gate itself
- bee3fac — ledger test count corrected to the measured count

**Lessons from docs**: ae4e55c body — madge without config fails on 9 type-only cycles; its audit step was omit-dev advisory and cannot catch F017.

**Takeaway**: New gates break CI on first land. Pin versions in devDependencies, never npx. Decide advisory versus failing explicitly.

### Precedent: Workflow commit-back extraction F019/F024
**Commit(s)**: b779ff7 (2026-11-01)
**Blast radius**: 4 files across 3 layers
  scripts/commit-state-rebase.sh — new commit-back body
  tests/commit-state-rebase.test.ts — new suite

**Follow-up fixes**:
- da2997f — dispatch-branch rebase race fix
- bc760cb, 2e28916 — skip-loop hardening

**Takeaway**: F024 must regression-test the da2997f dispatch shape. No precedent exists for SHA pinning; treat F019 as novel.

### Precedent: Replay mirror and doc drift F002/F005/F025-F029
**Commit(s)**: 14ccec5 (2026-11-13); 20c5f28 (2026-11-15); 22231bb per-surface pairs (2026-12-09)
**Blast radius**: 13 and 17 files across 4 layers

**Follow-up fixes**: e7446e3 (2026-11-16, not ancestor) — trivial import sort churn.

**Takeaway**: Every parser rule change touched replay in lockstep. F002 removes that coupling. Include README and guidance in the same slice as any model change; 22231bb did not.

### Composite Lessons
- Check ancestry first: F013 (cd1a561, 44dafd7), F014 (d8760ff), F018 (f33c9e1), and F020 (ae4e55c) exist unmerged. Cherry-picks risk conflicts with 22231bb and daily state commits.
- Pins first, byte-verbatim moves, logic edits separate. The f14d9f9 to 2338274 lesson forbids conflating move and logic.
- One finding per slice beats mega-commits. Per-slice gates are the run-6 norm.
- New CI gates break on first land (0c06f27, 42b8cf8). Pin tool versions; budget a same-day fix window.
- Exports are knip surface. Verify knip after F007, F013, and F014 export changes in the same slice.
- No precedent exists for a logger seam or SHA-pinned actions. Closest patterns are deps-object injection (e624cec, 60271da judge-ramp).

## Historical Context (from .rpiv/artifacts/)
- .rpiv/artifacts/discover/2026-12-09_10-51-00_fix-techdebt-audit-findings.md — FRD: goals, F001-F031 requirements, decisions, deferred questions
- TECH_DEBT_AUDIT.md — audit listing findings F001-F031 at commit 216a904
- .rpiv/artifacts/TECH_DEBT_AUDIT.md — duplicate copy of the audit
- .rpiv/artifacts/solutions/2026-11-13_19-51-54_tech-debt-run6-remediation.md — run-6 slice doctrine and first-land gate lessons
- .rpiv/artifacts/plans/2026-11-19_13-14-31_tech-debt-full-ledger-remediation.md — run-7 ledger plan and cost record

## Developer Context
**Q (discover: Intent: maintainer): What problem does fixing the tech debt in TECH_DEBT_AUDIT.md solve, and who hits that problem today? What does success look like for that person?**
A: Maintainer

**Q (discover: F001 seam changes): Pre-resolved from codebase evidence — confirmed in Step 4**
A: Change it (evidence: src/index.ts:233 runWatcher)

**Q (discover: F002 seam changes): Pre-resolved from codebase evidence — confirmed in Step 4**
A: Change it (evidence: src/linkedin-parser.ts:157, scripts/replay-linkedin.ts:215)

**Q (discover: F003 seam changes): Pre-resolved from codebase evidence — confirmed in Step 4**
A: Change it (evidence: src/state.ts:310; seven writers repeat the temp-file body)

**Q (discover: F013 seam changes): Pre-resolved from codebase evidence — confirmed in Step 4**
A: Change it (evidence: src/judge-rotation.ts:68, src/judge-health.ts:47; no test checks equality)

**Q (discover: Scope: all 31 findings): Which findings does this work cover?**
A: All 31 findings

**Q (discover: F021 handling): How does this work treat F021, the git gc item in TECH_DEBT_AUDIT.md?**
A: Separate operator step

**Q (discover: Delivery shape: slice per finding): How does the work land? Each finding lands alone in a slice, or all findings land in one large change?**
A: Slice per finding

**Q (discover: Behavior stays the same): May this work change shipped behavior, or must behavior stay the same except where a finding prescribes a fix?**
A: Same behavior

**Q (discover: Pins land first): The probe found seams with no test pin. Add pins before code moves, or rely on tests that exist?**
A: Add pins first

**Q (discover: F012 keeps the old name): The audit says rename tests/session.test.ts to match the module name. Test guidance says grandfathered. Rename, or keep?**
A: Keep old name

**Q (discover: Audit open questions deferred): The audit ends with six questions for the maintainer. Decide now, or defer to research?**
A: Defer to research

**Q (research checkpoint, src/config-file.ts:303-314): Duplicate surfaces warn once and the run continues. Keep warn-only, or fail the run?**
A: Keep warn-only. F031 builds the warnings-as-data channel with a loader-boundary sink.

**Q (research checkpoint, .github/workflows/watch.yml:13-14): Scope contents: write to committing jobs, or also set persist-credentials: false?**
A: Job-scope write only. Credential persistence stays; the rebase script depends on it (scripts/commit-state-rebase.sh:82,122).

**Q (research checkpoint, src/linkedin-fetch.ts:251 vs src/fetch-threads.ts:323): Settled pool migrates LinkedIn first per audit, or Threads first?**
A: Threads fetch first. This overrides audit order and FRD requirement 4. LinkedIn migrates later with latches intact.

**Q (research checkpoint, biome.json:26; src/email.ts:46-48): Refactor non-null sites then enable, or scope overrides per file?**
A: Refactor sites, then enable repo-wide.

## Related Research
- .rpiv/artifacts/discover/2026-12-09_10-51-00_fix-techdebt-audit-findings.md — upstream FRD for this research

## Open Questions

Carried verbatim from the discover artifact, minus the two items resolved at checkpoint (duplicate surfaces; job-scoped credentials with persistence off — answered: job-scope yes, persistence off no):

- Is a madge circular-import gate wanted in CI? TS ESM config must come first.
- Guidance says a pinned test reads DOM_PROBE_JS and SCROLL_JS. Is that pin stale documentation?
- Should .rpiv/artifacts/ leave the graph index while the files stay tracked?
- What drift check covers the duplicated context factories when one factory changes shared values?

Research-surfaced, still open for design:

- F001: finish-helper clock — keep timeStage default Date.now, or pass injected now? (src/index.ts:156-164)
- F002: hook form (bare callback versus hooks object) and scope — also export parser refTargets and WHOLE_REF_RE? (src/linkedin-parser.ts:266; scripts/replay-linkedin.ts:296)
- F003: cookie error prefix preserved verbatim or normalized? env catch narrowed to ENOENT in the same move? (scripts/login-linkedin.ts:116; src/env-file.ts:90-94)
- F003/F023: Windows mode proof — platform-gated POSIX assert only, or icacls ACL check? (scripts/login-linkedin.ts:102)
- F005: type home for BodyAnalysis and RowCensus; printBodyAnalysis re-export shim or not?
- F006/F009: headers parameter dropped, inert, or Retry-After semantics? Null body stamps as transport error or degrades to parse miss? Ramp choices gate tightened or kept weak? (src/judge-dispatch.ts:210,236; src/judge-ramp.ts:39)
- F013: direct equality via export, or behavioral pin with no new export? (src/judge-rotation.ts:68)
- F014: whole-probeAccount injection versus fetchFn threading; exit-as-never versus return-code; config, write, and clock seams join the trio? (scripts/probe-judge.ts:124,174,226)
- F016: quoted recursive glob versus flat-layout assertion test? (package.json:11)
- F011: directory args both gates, or lint-scope test? Is hooks exclusion from format load-bearing? (package.json:13,15)
- F015: Node V8 coverage versus c8; single instrumented run versus second run; lines versus branches? (package.json:11)
- F017: lockfile-only audit fix versus lint-staged major bump? (package.json:39)
- F019: include actions/cache@v4 at watch.yml:176 in SHA pinning? Dependabot cadence and grouping?
- F022: mirror the setup-throw guard in the LinkedIn factory, or accept the PC-loop residual? (src/linkedin-context.ts:147-154)
- F027: delete web devoper or respell to web developer? (watcher.config.json:34)
- F028: per-prefix glossary or per-number list in AGENTS.md?
- F030: comment-only documentation, or extracted bootstrap handler with injected env, logger, transport, and exit? (src/index.ts:644,651,667)
