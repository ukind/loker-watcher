# scripts/ — production commit-back script, endpoint probe + agent hooks

## Responsibility
Fifteen files, deliberately separate from src/ (the production watcher): `commit-state-rebase.sh` is PRODUCTION RUNTIME — the body of ALL THREE commit-back steps; `probe-judge.ts` measures the LLM endpoint's latency and per-account ceiling, then writes them to `state/judge-ceilings.json`; `fetch-linkedin.ts` + `watch-linkedin.ts` + `probe-linkedin.ts` + `linkedin-chain.ts` are the PC-local LinkedIn leg (tick, loop, gate, chain); `login-linkedin.ts` is the headed cookie harvest; `reset-linkedin.ts` is the operator reset; `replay-linkedin.ts` re-analyzes a capture session offline; `probe-glints.ts` is the Glints transport spike (the live Actions-runner gate) and `replay-glints.ts` replays a glints capture session; `replay-skeleton.ts` (F016) is the shared replay skeleton both replay CLIs ride — the tagged zero-argv gate, the default reader, the { reports } assembly — and `replay-report.ts` (F005) is replay-linkedin's split-out presentation half (`printBodyAnalysis`); `hooks/gate-destructive.js` and `hooks/format-on-edit.js` are Claude Code stdin hooks. Nothing here is imported by src/ — the arrow points one way: scripts → src (the probe is a "zero-edit site" of `judge-prompts.ts`'s API, measuring the EXACT production prompt).

## Invokers
- **commit-state-rebase.sh**: THREE invokers, one call each — watch.yml's Commit state step, probe.yml's Commit complete probe state step, and watch.yml's Commit health step (`bash scripts/commit-state-rebase.sh`, the bare last line; bot identity + the no-op guard stay in YAML). The single retry lives inside the script
- **probe-judge.ts**: the standalone `probe` workflow in probe.yml, or locally `npx tsx scripts/probe-judge.ts` (needs `LLM_ACCOUNTS`; loads `watcher.config.json` at startup, so run from the repo root). `--check-only` is the read-only eligibility gate.
- **fetch-linkedin.ts / watch-linkedin.ts / probe-linkedin.ts / login-linkedin.ts**: run via `npm run fetch-linkedin` / `watch-linkedin` / `probe-linkedin` / `login-linkedin` from a DEDICATED clone of main; exit contracts: tick = leg-dead exits 1 after the episode alarm (an all-faulted walk is a tagged no-op exit 0, payload untouched), loop = never exits on leg-dead, probe = gate exit 1, login = exit 1 on timeout/no session; keep-open is the DEFAULT at the CLI — the helper holds for Enter and closes the browser (--auto-close restores fire-and-close)
- **linkedin-chain.ts**: run via `npm run linkedin-chain` from a DEDICATED clone of main (stage 3's guardCheckout enforces branch main + a clean tree BEFORE any fetch — the chain code itself must be committed first); exit contract: 0 when all three stages ran — a quiet-zero tick (halt latch, halt trip, all-faulted walk, zero surfaces) is a REPORTED NO-OP, still exit 0 (the defb8af rule) — and 1 when any stage throws (the wrapper prints `linkedin-chain: FAILED — <gate and remedy>`); INTERACTIVE: the login hold reads Enter, so a real TTY is required
- **probe-glints.ts**: the dispatch-only `spike` job in probe-glints.yml (Actions → probe-glints → Run workflow — no cron, no state write, REQUIRES the `GLINTS_SESSION_STATE` secret: the preflight exits 1 when it is unset; the captures upload as an artifact), or locally `npm run probe-glints` (anonymous: no secrets needed; read-only for tracked state — the leg file lands in os.tmpdir(), the blocked alarm cannot send under an empty env)
- **replay-glints.ts**: `npm run replay-glints captures/<stamp>/` — offline, anywhere; the kind discriminator on each record dispatches the parser (search/fallback → parseSearchJobs, detail → parseJobPosting)
- **hooks/**: `.claude/settings.json` only — PreToolUse matcher `Bash` → gate, PostToolUse matcher `Edit|Write` → formatter. NOT husky: husky runs only `lint-staged`

## Structure
```
commit-state-rebase.sh       # bash, set -e self-owned; OUTSIDE typecheck + lint + lint-staged
                             #   (biome never sees .sh); LF-pinned by .gitattributes; offline
                             #   spawnSync-tested by tests/commit-state-rebase.test.ts; conflict
                             #   skips = set membership over the four committed state files, bounded
                             #   by a hard-coded 50-skip runaway guard that ABORTS the rebase and exits 1 on exhaustion (N062: the former fall-through pushed the partial replay); a detached HEAD exits 1 before any rebase work (N084);
                             #   rebases onto the CHECKOUT BRANCH's own remote head (branch --show-current,
                             #   NOT origin/main — run 885: a dispatched non-main branch must commit back
                             #   onto its own remote head or its push fights the sibling job's push)
probe-judge.ts               # .ts, top-level await; imports loadWatcherConfig, buildBulkMessages,
                             #   resolveJudgeConfig, and the shared judge-ceilings policy. Selects forced,
                             #   missing, changed, disabled, or stale accounts in canonical order. Probes
                             #   selected accounts concurrently and writes one complete versioned envelope.
                             #   Timeout reuses the whole prior record. Hard failure disables the account.
                             #   Healthy results persist before a nonzero health result. --check-only returns
                             #   0 for no work, 2 for work, and 1 for an error without probing or writing.
                             #   exports main + ProbeJudgeDeps; tests/probe-judge.test.ts pins the order offline.
                             #   INSIDE typecheck + lint + lint-staged + format
fetch-linkedin.ts            # .ts, entry-guarded (imports fetchTick side-effect free); exports fetchTick /
                             #   pushPayload / handleLegDeadEpisode / guardCheckout; tick = preflight
                             #   (the checkpoint latch, then guardCheckout:
                             #   branch main + clean porcelain, BEFORE the cookie gate or any fetch)
                             #   → fetch → payload → add ONLY state/linkedin-posts.json
                             #   → commit → pull --rebase → push, ONE retry (realGit injectable; every
                             #   failure carries git's own merged output); INSIDE typecheck + lint + lint-staged
watch-linkedin.ts            # .ts, always-on loop: one tick + a sleep from the configured wake band; leg-dead →
                             #   ONE alarm per episode
                             #   (repo-local marker beside the payload) + continue; INSIDE typecheck + lint
probe-linkedin.ts            # .ts, entry-guarded (importing stays side-effect free — the import IS the pin);
                             #   exports runProbe / ProbeDeps / ProbeResult + the two TAGGED local gates
                             #   (probeFloor / probeNoSurfaces + isProbe* guards): resolve config, pick the
                             #   configured linkedin keywords in CONFIG ORDER (first to clear the floor), preflight the cookie file (resolveLinkedInCookies
                             #   — presence/parse only; the browser rides the PROFILE), then the HEADED
                             #   persistent-profile production walk READ-ONLY — config.scrollRounds as the
                             #   click bound, PROBE_MIN_CLICKS=5 as the click floor, PROBE_MIN_POSTS=10 as
                             #   the gate; gate failures THROW (halt / leg-dead / all-faulted keep their
                             #   tags, the local gates carry theirs — the caller owns the exit); no payload
                             #   write, no push, no latch, no episode-marker write;
                             #   INSIDE typecheck + lint + lint-staged
login-linkedin.ts            # .ts, entry-guarded (imports runLoginHelper side-effect free); exports runLoginHelper /
                             #   findSessionCookies / writeCookieFile / keepOpenForArgv; HEADED persistent-profile
                             #   login assist (INTERACTIVE — the operator logs in by hand; no headless re-login);
                             #   writes the cookie file atomically + the .env line (upsertDotEnvLine imported
                             #   from src/env-file.ts since the Phase 9 hoist); the CLI then HOLDS
                             #   (keep-open default): Enter closes the browser, --auto-close restores
                             #   fire-and-close; INSIDE typecheck + lint + lint-staged
replay-linkedin.ts           # .ts, entry-guarded; reads captures/<stamp>/ and re-runs the parser over
                             #   every recorded body; INSIDE typecheck + lint + lint-staged
probe-glints.ts              # .ts, entry-guarded (imports runProbe side-effect free); the LIVE transport spike: a read-only
                             #   walk over the configured glints surfaces through the SAME function the pipeline calls
                             #   (fetchGlintsPosts — the exact transport the hosted leg will use); exit 1 naming the gate
                             #   (BLOCKED — the challenge stands; FAULTED — every surface faulted, the schema-break
                             #   signature); read-only for tracked state; INSIDE typecheck + lint + lint-staged
replay-glints.ts             # .ts, entry-guarded; reads captures/<stamp>/ and re-runs BOTH glints parsers over every
                             #   recorded body (the kind discriminator dispatches); INSIDE typecheck + lint + lint-staged
replay-skeleton.ts           # .ts, INTERNAL helper — no npm script (both replay CLIs import it and re-export the
                             #   ReplayNoInput gate trio): the tagged zero-argv gate, the default capture reader,
                             #   runReplaySkeleton's { reports } assembly; gate failures THROW so each CLI's wrapper
                             #   owns the exit; importing runs nothing; INSIDE typecheck + lint + lint-staged + format
replay-report.ts             # .ts, INTERNAL helper — no npm script (replay-linkedin imports printBodyAnalysis): the
                             #   row/probe/tracking/marker/verdict line builders moved verbatim (F005); the
                             #   BodyAnalysis/RowCensus imports are TYPE-ONLY, so the back-edge erases at runtime
                             #   (the cycles gate sees nothing); INSIDE typecheck + lint + lint-staged + format
reset-linkedin.ts            # .ts, entry-guarded; deletes the cookie file, the browser profile, and the
                             #   halt latch, in that order; idempotent (a missing path lands in absent);
                             #   INSIDE typecheck + lint + lint-staged
linkedin-chain.ts            # .ts, entry-guarded (imports the three legs side-effect free); exports
                             #   runLinkedInChain / ChainDeps / ChainResult; ONE command: login hold ->
                             #   runProbe -> exactly one fetchTick; the merged env resolves ONCE (D2) and
                             #   the login's harvested cookiePath joins it for stages 2-3 when the env
                             #   lacks LINKEDIN_COOKIES_FILE; a quiet-zero tick is a reported no-op, exit 0
                             #   (defb8af); INTERACTIVE (the login hold reads Enter);
                             #   INSIDE typecheck + lint + lint-staged
hooks/gate-destructive.js    # plain .js for bare node (instant start, no tsx); INSIDE lint AND format (biome runs
hooks/format-on-edit.js      #   over "src tests scripts" wholesale — scripts/hooks included; package-gates.test.ts
                             #   pins the lint/format operand lists equal, F008); lint-staged's *.ts glob never
                             #   matches .js; hooks are covered by npm run lint + their own tests
```

## Probe: per-account selection and complete-state publication
```typescript
type ProbeSelectionReason = "forced" | "missing" | "changed" | "disabled" | "stale";
// Selection precedence is forced, missing, changed, disabled, then stale. Exactly 86,400 seconds is
// fresh. A future timestamp is stale. Canonical account indexes never change.
const selections = selectProbeAccounts(accounts, records, nowSeconds, force);
// Selected accounts run concurrently. Ramp levels stay sequential within one account. A warm ramp starts
// at the last successful ceiling and tests one adjacent boundary. A cold ramp keeps 2→4→8→16→32.
const settled = await Promise.allSettled(selections.map((selection) => probeAccount(selection, config)));
// Timeout reuses the whole prior record without refreshing timestamp or fingerprint. Hard failure disables
// the account and keeps a prior measurement only when the fingerprint still matches. Healthy peers persist.
const next: JudgeCeilingsFile = { version: JUDGE_CEILINGS_VERSION, accounts: Object.fromEntries(pairs) };
await flushCeilingsIfChanged(next, JUDGE_CEILINGS_PATH);
// The writer completes before main returns a nonzero account-health result. The workflow commits the
// complete file after success or failure, then proves the intended blob at local and remote HEAD.
```

## Exit-code contracts are the interface
```
commit-state-rebase.sh      exit 0 = pushed; exit 1 = a conflict outside the committed state set
                            (state/seen-posts.json, state/judge-ceilings.json, state/judge-health.json,
                            state/glints-leg.json) or a second push
                            failure — ALL THREE invokers' step shells consume it with no wrapper; the rebase target is
                            the checkout branch's own remote head
probe-judge.ts              exit 1 on any failed leg, auth-dead 401/403, or invalid ceiling — the complete state write happens BEFORE the gate; --check-only exits 0 for no work, 2 for work, and 1 for an error without probing or writing
fetch-linkedin.ts           exit 1 on a mis-homed checkout (branch ≠ main or dirty tree — guardCheckout, BEFORE
                            any fetch), on leg-dead (after the ONE episode alarm), or a failed push — the one-off entry;
                            an all-faulted walk is a tagged no-op exit 0 (payload untouched, alarm-free)
watch entries               watch-linkedin.ts never exits on leg-dead; probe-linkedin.ts exits 1 on a checkpoint
                            wall (probe: HALT), a dead session (probe: LEG DEAD), a faulted walk (probe: FAILED),
                            or fewer than 10 posts (gate)
linkedin-chain.ts           exit 0 when all three stages ran — a quiet-zero tick (halt latch, halt trip,
                            all-faulted walk, zero surfaces) is a REPORTED NO-OP, still
                            exit 0 (defb8af); exit 1 when any stage throws — the wrapper prints
                            `linkedin-chain: FAILED — <gate>`; INTERACTIVE (real TTY for the login hold)
login-linkedin.ts           exit 1 on timeout (no session within the budget) or a failed poll/context — one alarm-free operator gate; keep-open DEFAULT at the CLI — Enter closes the browser (--auto-close = fire-and-close)
replay-linkedin.ts          exit 1 on a missing capture root or an unreadable session dir
replay-skeleton.ts /        internal helpers, no CLI of their own: the skeleton's gate failures THROW and each
replay-report.ts            replay CLI's wrapper owns the exit; never invoked directly
probe-glints.ts              exit 1 naming the gate on a challenge (BLOCKED — the walk is challenged and the
                             fallback cannot recover) or every surface faulted (FAULTED — the schema-break
                             signature); read-only for tracked state (the leg file lands in os.tmpdir() scratch)
replay-glints.ts             exit 1 on a missing capture root, an unreadable session dir, or a non-record envelope;
                             the USAGE gate prints bare on zero argv
reset-linkedin.ts           exit 1 when a deletion truly fails (naming the path); a missing path is
                            reported as absent, never an error
gate-destructive.js         exit 2 = DENY the tool call (reason on stderr); unreadable stdin → exit 0 (fail-open, never block)
format-on-edit.js           ALWAYS exit 0 — post-edit feedback only, can never veto an edit
```

## Hooks: one stdin JSON event, registered in .claude/settings.json
```javascript
// scripts/hooks/gate-destructive.js — PreToolUse, matcher "Bash"
const event = JSON.parse(readFileSync(0, "utf8"));   // try/catch: parse failure → exit 0 (fail-open)
const command = String(event?.tool_input?.command ?? "");
for (const [pattern, why] of RULES) {         // [regex, reason] pairs — includes state/seen-posts.json truncation
  if (pattern.test(command)) { console.error(`Blocked by gate-destructive hook: ${why}. Ask the user before running this.`); process.exit(2); }
}
process.exit(0);                              // allow
// format-on-edit.js (PostToolUse, "Edit|Write"): extension + existsSync gate, then a charset-allowlist gate
// (^[A-Za-z0-9 _.()/\\:+-]+$ — hostile path → one-line warn, exit 0, NO spawn; kept as defense-in-depth
// since N072 went shell-less, and its test pin depends on it), then a NO-SHELL spawn:
const biomeJsBin = fileURLToPath(new URL("../../node_modules/@biomejs/biome/bin/biome", import.meta.url));
const result = spawnSync(process.execPath, [biomeJsBin, "format", "--write", file], { stdio: "ignore" });
// npx is npx.cmd on Windows and Node >= 22 refuses .cmd targets without a shell (EINVAL, the CVE-2024-27980
// mitigation) — so the spawn targets process.execPath + Biome's JS launcher directly. ALWAYS exit 0;
// result.error AND a nonzero child status each print one stderr warn, never veto the edit.
```

**Caveats:**
- The probe walks only selected `LLM_ACCOUNTS` entries. A forced or cold run can fire ~62 calls per account.
- Response gate: a 2xx body must parse as JSON and carry chat-completions choices (JSON-plus-`choices`).
- Gate regexes are a seatbelt, not a sandbox: `git push -f` evades, `--force-with-lease` is caught, `tee` evades the state-file rule (`truncate` caught since N086, 2026-11-17)

<important if="you are running the judge probe or changing judge ceilings">
## Running the Judge Probe and Applying the Reading
1. Env: `LLM_ACCOUNTS` = JSON array of `{id, baseUrl, apiKey, model}`. The probe selects only accounts that need work.
2. Run: **Actions → probe → Run workflow**. The schedule runs daily at 07:00 Jakarta. Check `force` to probe every account. Local eligibility: `npx tsx scripts/probe-judge.ts --check-only`. Local probe: `npx tsx scripts/probe-judge.ts`.
3. The workflow checks eligibility before it creates the lock. A fresh result makes zero LLM calls and zero writes. If work remains, the workflow acquires the CAS lock and checks eligibility again against the latest state.
4. The probe measures each selected account with a minimal call, two production-shape bulk calls, and a warm or cold ramp. A timeout reuses the complete prior record. A hard failure disables the account. Healthy results persist before exit 1.
5. The workflow commits `state/judge-ceilings.json` after success or failure. It captures the intended blob with `git hash-object`, calls `scripts/commit-state-rebase.sh` once, and compares the intended blob with local and remote HEAD.
6. The watcher uses strict admission. Missing, legacy, malformed, partial, or unsupported state fails before Gate 1. Deploy the probe first and verify the remote versioned blob. Roll back the watcher before the probe.
</important if>

<important if="you are adding a new PC-local script">
## Adding a PC-local Script
1. Create `scripts/<name>.ts` (TS ESM, imports `../src/*.js`) — it lands inside typecheck automatically (`tsconfig.json` includes src, tests, scripts)
2. Export the logic, not a side effect: a deps object (`FetchTickDeps` / `LoginHelperDeps` shapes) lets tests inject fakes; default deps resolve lazily (`deps.env ?? envWithDotEnv()`)
3. Entry guard at the bottom: `if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href)` — importing the module must open no browser and spawn no git
4. Env = merged `.env`: `envWithDotEnv()` fills only unset keys, the shell wins (`fetchTick({ env: envWithDotEnv() })`)
5. Exit contract up front: a catch-all wrapper prints `FAILED — <message>` and `process.exit(1)`; domain gates (leg-dead, halt, timeout) throw and the wrapper owns the exit
6. Alarm policy = best-effort, never masks the exit code (`handleLegDeadEpisode` try/catches the mailer and warns); one alarm per episode via a repo-local marker beside the payload, not OS temp — and the marker is written only AFTER a successful send (N063: marker-first would let one SMTP hiccup suppress the whole episode's alarm)
7. Atomic writes: temp + rename via `stateTempPath`; every failure message names the remedy/escape hatch
8. Wire it: add `"name": "tsx scripts/<name>.ts"` to package.json — lint and format already cover `scripts` wholesale (biome check src tests scripts; tsconfig includes scripts too; no list to append); add a black-box `tests/<name>.test.ts` (see `.rpiv/guidance/tests/architecture.md`, "Adding a Test for a scripts/ CLI Entry Point")
</important if>

<important if="you are adding a hook script">
## Adding a Hook Script
1. Create `scripts/hooks/<name>.js` — plain .js run by bare `node`; import `readFileSync` from `node:fs`
2. Read ONE JSON event on stdin (`JSON.parse(readFileSync(0, "utf8"))`); on parse failure exit 0 — fail-open, never block
3. Pull the field defensively: `String(event?.tool_input?.<field> ?? "")` — `command` for Bash events, `file_path` for Edit/Write
4. Decide the exit-code contract up front: gating (PreToolUse) → exit 2 denies, 0 allows; feedback (PostToolUse) → always 0
5. Side effects need a guard chain first: extension/existence gate, then a charset allowlist; then spawn WITHOUT a shell — `spawnSync(process.execPath, [<real js launcher>, …])` (npx is npx.cmd on Windows; Node >= 22 refuses .cmd targets without a shell — N072); a child failure warns and never changes the hook's own exit
6. Register in `.claude/settings.json` under the right event with a matcher regex and `"command": "node scripts/hooks/<name>.js"`
7. Add a black-box test `tests/<name>.test.ts` (spawnSync, exit-code pins — see `.rpiv/guidance/tests/architecture.md`) and keep `npm run lint` green (lint-staged never runs on hooks)
8. Sanity-test by piping a fake event: `echo '{"tool_input":{"command":"rm -rf /"}}' | node scripts/hooks/<name>.js`
</important if>
