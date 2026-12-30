# .github/workflows/ — CI gate + scheduled production run

## Responsibility
Four workflows: `ci.yml` verifies changes (typecheck, lint, test — read-only, no secrets); `watch.yml` runs the pipeline every 10 minutes with secrets, then commits `state/seen-posts.json` (+ the health file + the glints leg file) back as `github-actions[bot]`; `probe.yml` runs the standalone daily LLM account probe at 07:00 Jakarta, accepts manual `force`, owns the CAS lock, commits complete ceilings state after success or failure, and verifies the intended blob; `probe-glints.yml` is the dispatch-only Glints transport spike, now the AUTHENTICATED gate (Slice 3): no cron, no state write — it REQUIRES the `GLINTS_SESSION_STATE` secret (a preflight step exits 1 when it is unset; local `npm run probe-glints` keeps the anonymous path, D8), runs the authenticated 'all' walk the hosted leg will use, and uploads `captures/` as an artifact.

## Sync points (break these and the workflow silently misbehaves)
- Step `env:` keys ↔ `ENV_NAMES` in `src/config.ts` — watch.yml maps 6 of the 8 ENV_NAMES (`HEARTBEAT_ENABLED` via `vars.` — the one non-secret knob; `GLINTS_SESSION_STATE` via `secrets.` — Slice 5 production enable, unset degrades to the anonymous walk, D8); the LinkedIn names (`LINKEDIN_COOKIES_FILE`, `LINKEDIN_PROFILE_DIR`) are deliberately NOT mapped — PC-only, never enter Actions; unset means enabled
- `jq '.seenPostIds | length'` ↔ `AppState.seenPostIds` in `src/state.ts` — renaming the field would silently read as "0 new"; jq `length` counts KEYS, so it is shape-agnostic across the v2 map (and v1 arrays)
- `node-version: 22` ↔ `engines.node` in package.json
- `state/judge-ceilings.json` keys ↔ the pool's account `id`s (`parseLlmAccounts` trims and de-duplicates ids; the strict watcher requires one record per canonical account; twins on one baseUrl no longer share a reading)
- `state/judge-ceilings.json`'s per-account `probedAt` ↔ the probe selector: exactly 86,400 seconds is fresh, older or future timestamps are stale, and a timeout reuses the record without refreshing it
- `inputs.force` ↔ the typed `workflow_dispatch` input name in probe.yml — the eligibility and probe steps read the literal through an env var
- `fetch-depth: 0` sits in BOTH commit-back workflows (watch.yml and probe.yml) — a shallow clone cannot find the merge base and add/add-conflicts the whole tree

## Structure
```
ci.yml      # push(main, paths-ignore: state/** — the bot's data commits are not code and
            #   must not re-run the gate)+PRs+dispatch | permissions: contents: read | timeout 10
            #   checkout → setup-node (node 22, npm cache) → npm ci → typecheck → lint → test → coverage
            #   (non-gating) → knip → check-circular → check-deps → the madge cycles assertion (a nonzero
            #   "Processed N files" count; .madgerc skipTypeImports) → npm audit --audit-level=critical
            #   (dev deps included — the F017 chain is dev-only)
watch.yml   # cron */10 + dispatch (no probe input, no probe job, no probe dependency)
            # | permissions: contents: write | concurrency: watch (cancel)
            # job watch: independent of probe.yml; timeout 8 (< the 10-min cron)
            #   → npm ci (checkout fetch-depth: 0)
            #   → ms-playwright cache (lockfile hash, -full suffix) → playwright install chromium (the FULL
            #   build — the hardened Glints factory launches channel "chromium"; run 48935006517 proved the
            #   headless shell cannot serve it; --with-deps still not needed)
            #   → Run watcher (step-scoped secrets) → Commit health (failure path) → Commit state
probe.yml   # cron 0 0 * * * (07:00 Jakarta) + dispatch (typed force input)
            # | permissions: contents: write | no workflow concurrency; CAS lock is the overlap gate
            # job probe: timeout 15 → checkout fetch-depth 0 → setup-node 22 → npm ci
            #   → read-only eligibility → CAS lock → fetch/reset → eligibility under lock
            #   → probe (continue-on-error) → commit complete state (always after probe)
            #   → verify intended local/remote blob → release lock (always) → re-fail on probe failure
```

## One lane per pipeline; the timeout dies before the next tick
```yaml
on:
  schedule:
    - cron: "*/10 * * * *"     # UTC; every duration below is sized against this interval
  workflow_dispatch:
    inputs:
      # No probe input. The probe workflow owns force.
permissions:
  contents: write              # ci.yml gets contents: read — the gate never writes
concurrency:
  group: watch
  cancel-in-progress: true     # a run parked on judge cooldowns can hold the whole 8-minute cap, and
                               # queueing every 10-minute tick behind it backs the schedule up without
                               # bound. Cancel keeps at most one run alive — which still serializes the
                               # state read-modify-write (the in-flight run is dead, never concurrent).
                               # The PC loop writes state/linkedin-posts.json via its own rebase+retry
                               # push — never this workflow.
      # (job-level) timeout-minutes: 8 — a hung run dies BEFORE the next */10 tick (cancel drops a superseded run instead of queueing it)
```
README documents an external cron dispatching watch.yml by filename — a wrong-but-valid filename still answers 204 and starts the WRONG workflow.

## Step-scoped secrets, 1:1 names; the literal goes first with its evidence
```yaml
- name: Run watcher
  env:
    HEARTBEAT_ENABLED: ${{ vars.HEARTBEAT_ENABLED }}   # the one non-secret knob: vars., not secrets.; unset = enabled
    THREADS_SESSION_STATE: ${{ secrets.THREADS_SESSION_STATE }}
    GLINTS_SESSION_STATE: ${{ secrets.GLINTS_SESSION_STATE }}   # Slice 5 (D9): unset maps to an empty string,
    #   resolveSession reads null, the run falls back to the anonymous walk (D8) — no fail preflight here
    #   (that gate lives in probe-glints.yml)
    # no LinkedIn secret: the PC loop pushes state/linkedin-posts.json and
    # this job reads it from the checkout — an absent/stale payload
    # degrades to a threads-only run (src/linkedin-payload.ts, D13)
    LLM_ACCOUNTS: ${{ secrets.LLM_ACCOUNTS }}
    GMAIL_USER: ${{ secrets.GMAIL_USER }}
    GMAIL_APP_PASSWORD: ${{ secrets.GMAIL_APP_PASSWORD }}
  run: npx tsx src/index.ts  # a non-zero exit fails the step → the commit step is skipped
```
Secrets exist only inside this step; the commit-back steps run secret-free. Playwright installs the FULL chromium build — the hardened Glints factory launches channel "chromium", and run 48935006517 proved the headless shell cannot serve it; the runner image carries the chromium shared libs, so --with-deps is still not needed. The `ms-playwright` cache step (lockfile-hash key, `-full` suffix so shell-only entries cannot hit) sits ahead of the install, which stays UNCONDITIONAL: a miss self-heals, a hit is a fast no-op.

## Commit-back: three invokers (Commit state, Commit complete probe state, Commit health); bot identity, no-op guard, deltas, state-set rebase skips, lease push
```yaml
- name: Commit state
  run: |
    git config user.name "github-actions[bot]"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    git add state/seen-posts.json                                  # the jq-delta subject file
    # The health file and the glints leg file join the success-path
    # commit set — guarded: a Gate-1 tick (nothing unseen) never flushes
    # the health file, and a tick whose glints leg never opened an
    # episode leaves the leg file absent until the first live blocked
    # tick; an unconditional add of an absent pathspec is fatal under
    # the step's implicit bash -e.
    if [ -f state/judge-health.json ]; then
      git add state/judge-health.json
    fi
    if [ -f state/glints-leg.json ]; then
      git add state/glints-leg.json
    fi
    if git diff --cached --quiet; then echo "state unchanged; nothing to commit"; exit 0; fi
    PREV=$(git show HEAD:state/seen-posts.json | jq '.seenPostIds | length' 2>/dev/null || echo 0)
    CURR=$(jq '.seenPostIds | length' state/seen-posts.json)
    git commit -m "state: $((CURR - PREV)) new seen post ids"      # greppable delta history
    bash scripts/commit-state-rebase.sh   # one of the THREE invocations — rebase (onto the checkout
                                          # branch's own remote head), committed-state conflict skips
                                          # (bounded), lease push, and the single retry all live inside the script
```

```yaml
- name: Commit ceilings
  # The F021 head shape from Commit state, minus the jq delta (the ceilings write is whole-file);
  # the [-f] guard covers a probe that died before its write (the probe step already failed the job).
  run: |
    git config user.name "github-actions[bot]"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    if [ -f state/judge-ceilings.json ]; then
      git add state/judge-ceilings.json
    fi
    if git diff --cached --quiet; then
      echo "ceilings unchanged; nothing to commit"
      exit 0
    fi
    git commit -m "judge: probe-measured ceilings"
    bash scripts/commit-state-rebase.sh   # second invocation — same body, no jq delta
```
The standalone probe uses the same head shape in probe.yml. Its step runs after success or failure because the probe step has `continue-on-error: true`. A final step re-fails the job when the probe failed.

```yaml
- name: Commit health
  # The FR7 failure-path commit: the exhaustion exit skips every later step, so this one rides
  # `always() && failure()` — the Commit ceilings head shape (bot identity, the -f-guarded add of
  # ONLY state/judge-health.json, the no-op guard, the fixed message "judge: provider health marks",
  # then the tested script). The [-f] guard covers a run that died before the flush (the file is
  # absent from every checkout until the first live run commits it).
  if: always() && failure()
  run: |
    git config user.name "github-actions[bot]"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    if [ -f state/judge-health.json ]; then
      git add state/judge-health.json
    fi
    if git diff --cached --quiet; then
      echo "health unchanged; nothing to commit"
      exit 0
    fi
    git commit -m "judge: provider health marks"
    bash scripts/commit-state-rebase.sh   # third invocation — same body, no jq delta
```
The skip-set grows to the four committed state files
(`state/seen-posts.json`, `state/judge-ceilings.json`, `state/judge-health.json`, `state/glints-leg.json`).

The script re-establishes errexit itself and exits 0 on push, 1 on a conflict outside the committed state set (`state/seen-posts.json`, `state/judge-ceilings.json`, `state/judge-health.json`, `state/glints-leg.json`) or a second push failure. Each invoker calls it once; the single retry lives inside it. The rebase target is the CHECKOUT BRANCH's own remote head (`git branch --show-current`), not origin/main — a dispatch of a non-main branch must land its commit-back on its own remote head, or its push fights the sibling job's push (run 885). Any conflicted path outside that set aborts the run loudly.
Accepted cost (F021): a skipped state conflict means the next run re-judges — or the next green probe overwrites the ceilings; the audit tolerates one duplicate digest or one stale-ceiling stretch. The commit-back steps are the only HOSTED commit-back writers to `state/` (the PC loop writes `state/linkedin-posts.json` through its own rebase+retry push): the watch job owns `state/seen-posts.json`, `state/judge-health.json`, AND `state/glints-leg.json` (the success-path Commit state step + the guarded failure-path Commit health step), the probe job owns `state/judge-ceilings.json`.

State history growth: superseded by the root policy — N043, "gc once, document, no schedule" (see `.rpiv/guidance/architecture.md`, "State history policy" and the F001 gc record there). The revisit trigger (150 MiB loose objects or a 30 s checkout) and the escalation options (periodic squash of state/ commits via git-filter-repo, or moving seen-state out of git) live there too.

## The probe workflow: selection, lock, publication, and proof
```yaml
on:
  schedule:
    - cron: "0 0 * * *"   # 07:00 Asia/Jakarta
  workflow_dispatch:
    inputs:
      force:
        type: boolean
        default: false

# 1. Read-only eligibility before the lock. Exit 0 means no work. Exit 2 means work.
# 2. Acquire refs/loker-watcher/probe-lock with an empty-value lease:
#      git push --force-with-lease="$LOCK_REF:" origin "$lock_commit:$LOCK_REF"
# 3. Fetch/reset to the latest branch head and repeat eligibility under the lock.
# 4. Run the probe with continue-on-error so complete state can publish after exit 1.
# 5. Capture the intended blob, commit only ceilings, and call commit-state-rebase.sh once.
# 6. Compare the intended blob with local HEAD and fetched remote HEAD.
# 7. Release the exact lock commit with always() and an explicit lease.
# 8. Re-fail the job when the probe step failed.
```

## Architectural Boundaries
- **No build step**: TS runs via tsx; `tsc --noEmit` is typecheck-only
- **`npm ci`, never `npm install`**; only official `actions/*` — watch.yml and ci.yml pin by commit SHA with a `# vX.Y.Z` comment; probe-glints.yml still rides `@v4` tags
- **ci.yml ignores `state/**` pushes** — the bot's ~10 data commits a day never re-run the gate
- **Measured-evidence comments** (run ids, dates, timings) defend every non-obvious constant — update them when the value changes

<important if="you are adding a secret or environment variable">
## Adding a Secret or Env Var
1. Add the name to `ENV_NAMES` in `src/config.ts` — the single source of truth
2. Write or extend a resolver with one of the three contracts — see `.rpiv/guidance/src/architecture.md`
3. GitHub: Settings → Secrets and variables → Actions, exact-case name (non-secret knobs go to repo variables)
4. Map it in the step-scoped `env:` of the exact step that needs it, keeping the 1:1 `NAME: \${{ secrets.NAME }}` mirroring; literals go first, quoted, with an evidence comment
5. Optional toggle with a resolver default? Map it anyway (cf. `HEARTBEAT_ENABLED` via `vars.`) — an unmapped knob is a no-op in the only production runtime
6. Never interpolate secret values into `run:` scripts via \${{ }}
7. Verify with a manual dispatch; a missing secret surfaces as the resolver's named error
</important if>

<important if="you are adding a new scheduled job">
## Adding a New Scheduled Job
1. Clone the watch.yml skeleton: triggers → permissions → concurrency → job (timeout + setup prologue) → steps
2. Pick the cron interval first — everything else is sized against it; always pair with `workflow_dispatch`
3. Permissions: `contents: read` by default; `write` only if the job commits back (a watch.yml clone needs write)
4. Shared state or a rate-limited API with strict-skip semantics ⇒ use a CAS lock without queueing concurrency. Use concurrency only when queueing is the intended behavior.
5. `timeout-minutes` strictly below the cron interval, with the envelope-arithmetic comment
5b. Job reads committed measured data? Add a boolean `workflow_dispatch` input (`force`), a first-step `--check-only` eligibility gate, a CAS lock, and a second eligibility check under the lock. A skipped window must leave the job GREEN.
6. Setup prologue: checkout → setup-node (22, npm cache) → `npm ci`; add `fetch-depth: 0` only when a later step rebases or pushes; add `playwright install chromium` (lockfile-hash cache ahead, `-full` key suffix) only if a browser is driven — the full build whenever a channel needs it (the Glints precedent)
7. Pushing state? Keep the YAML head (bot identity, state-file-only add, no-op guard, jq delta commit) and invoke `scripts/commit-state-rebase.sh` exactly once — the single retry lives inside the script; keep the jq path in sync with `AppState`
8. Verify with a manual dispatch before trusting the cron
</important if>
