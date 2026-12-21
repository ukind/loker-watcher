# loker-watcher

First run: do [Quick start](#quick-start). Time: about 2 minutes.

loker-watcher emails new Indonesian tech job posts from Threads, LinkedIn, and Glints.
A scheduled GitHub Actions run fetches posts every 10 minutes.
An LLM judge matches posts to `watcher.config.json` keywords.
Matches go out as one plain-text email digest.

## Start here

1. Test locally: do [Quick start](#quick-start).
2. Run hosted: do [Hosted setup](#hosted-setup).
3. Need LinkedIn posts: do [LinkedIn PC leg](#linkedin-pc-leg).

## Quick links

- [Architecture, state table, commands](./.rpiv/guidance/architecture.md) — canonical reference.
- [Pipeline guidance](./.rpiv/guidance/src/architecture.md) — funnel gates and fetchers.
- [Watcher config](./watcher.config.json)
- [Watch workflow](./.github/workflows/watch.yml)
- [Probe workflow](./.github/workflows/probe.yml)
- [Probe Glints workflow](./.github/workflows/probe-glints.yml)

## Quick start

Need Node 22 or more.

1. Install packages: `npm install`. Expected: `package-lock.json` exists.
2. Install browser: `npx playwright install chromium`
3. Set shell variables:

   ```bash
   export LLM_ACCOUNTS='[{"id":"my-account-1","baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]'
   export GMAIL_USER=you@gmail.com GMAIL_APP_PASSWORD=your-app-password
   ```

4. Run the probe once: `npx tsx scripts/probe-judge.ts`. Expected: `state/judge-ceilings.json` has the versioned envelope.
5. Start watcher: `npm start`. Expected: log shows per-surface counts. Match sends digest email. Zero match sends status digest.

Note: absent or stale `state/linkedin-posts.json` changes run to Threads only. Log shows one line.

## How a run works

1. Fetch posts. Threads and Glints in hosted run. LinkedIn from PC payload.
2. Dedupe posts across surfaces. Drop posts older than `recencyHours`.
3. Drop seen posts. Drop judged keyword pairs.
4. Judge pending tasks. About 10 posts per LLM call. One keyword pair per call.
5. Email matches. Commit state. Zero match sends status digest if heartbeat is on.

Deep detail: [pipeline guidance](./.rpiv/guidance/src/architecture.md).

## Hosted setup

1. Push repo as **public**. Private repo at this cadence burns about 11,000 paid minutes per month.
2. Add secrets: **Settings → Secrets and variables → Actions**.

| Name | Example value | Purpose |
|---|---|---|
| `LLM_ACCOUNTS` | `[{"id":"my-account-1","baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]` | Judge account pool. See Judge pool below. |
| `GMAIL_USER` | `you@gmail.com` | Sender and recipient. |
| `GMAIL_APP_PASSWORD` | `your-app-password` | Gmail SMTP password. App password needs 2FA. |
| `THREADS_SESSION_STATE` | base64 storageState | Threads login session. See Refresh below. |

3. Edit `watcher.config.json`. See [Configuration](#configuration). Commit. Push.
4. Commit `package-lock.json`. Workflow step `npm ci` needs file.
5. Enable Actions. Native schedule `*/10 * * * *` runs best-effort.

LinkedIn leg needs no GitHub secret. Cookies stay on PC. Glints leg needs no secret. Glints walk is anonymous.

### Judge pool: no tuning

- Run **Actions → probe → Run workflow** once. The probe writes and commits `state/judge-ceilings.json`.
- The probe runs daily at 07:00 Jakarta. It selects only forced, missing, changed, disabled, or stale accounts.
- Fresh, unchanged, enabled records cause zero LLM calls and zero state writes. Use `force` after key rotation.
- The watcher rejects missing, legacy, malformed, partial, or unsupported ceilings state. Run the probe before the watcher.
- `HTTP 429` cools account for 60 seconds. All accounts cool: calls wait up to shared 3-minute budget. Pool exhausted: one alarm email. Run fails.
- Hard failure marks account in `state/judge-health.json`. Hard failure means HTTP 5xx after retries, HTTP 401/403, or network error. Never HTTP 429. Two consecutive bad runs cap account at 1 request per run. Digest shows `Degraded LLM account(s):` line while account is capped.

### Smoke run

1. Dispatch **Actions → probe → Run workflow** once. Wait for the ceilings commit and blob verification.
2. Dispatch **Actions → watch → Run workflow**.
3. Check log. Expected line per surface: `extract: tag/hiring: N post(s)`
4. Match run: digest email arrives. Bot commits `state: N new seen post ids` as `github-actions[bot]`.
5. Run again now. Expected: log shows `no new matches`. Status digest email arrives.

Status digest shows funnel counts. Status digest lists at most 10 closest candidates with permalinks.
Too many status emails? Set `HEARTBEAT_ENABLED=false`. Default is on.

No posts from Actions IPs? Threads blocks datacenter traffic. Escalate browser hardening (design decision D2) before other fixes.

### Refresh Threads session

Session equals account access. Treat session as password. Keep session in secret only. Never commit session file.

1. Log in to threads.com in Firefox. Export `.threads.com` cookies. Keep cookies: `sessionid`, `ds_user_id`, `csrftoken`, `mid`, `ig_did`.
2. Convert export to storageState. **Raw export is not storageState. Raw export fails.** Map every `sameSite` value: `unspecified` and `lax` become `Lax`. `strict` becomes `Strict`. `no_restriction` becomes `None`. Wrap array as `{"cookies": [...], "origins": []}`. Base64-encode result.
3. Set secret: `gh secret set THREADS_SESSION_STATE < storage-state.json.b64`

Session lasts about 1 year. Log shows logged-out warning? Counts fall to about 19 per tag? Repeat steps. Secret unset or invalid: watcher uses logged-out fetch. Run continues.

### External cron (cron-job.org)

Native schedule is best-effort. GitHub can delay or skip runs. External cron makes clock explicit. Workflow accepts API triggers (see `watch.yml` lines 4 to 6). Setup needs no repo file change.

Token can start runs on your behalf. Treat token as password. Keep token out of repo.

1. Create fine-grained token: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Repository access: **Only select repositories**. Select this repo. Permissions: **Actions** = **Read and write**. Metadata read-only adds automatically. Set expiry. Rotate token at expiry.
2. Test token from terminal. Expected output: `204`.

   ```bash
   export PAT=PASTE-YOUR-TOKEN-HERE
   curl -s -o /dev/null -w '%{http_code}\n' -X POST \
     -H "Accept: application/vnd.github+json" \
     -H "Authorization: Bearer $PAT" \
     -H "Content-Type: application/json" \
     -d '{"ref":"main"}' \
     https://api.github.com/repos/ukind/loker-watcher/actions/workflows/watch.yml/dispatches
   ```

   Check **Actions → watch**: new run appears. Event: `workflow_dispatch`. Fork? Replace `ukind/loker-watcher` with your `owner/repo` in steps 2 and 3.
3. Put real token in cron line. cron-job.org does not expand variables.

   ```
   */10 * * * * curl -X POST -H "Accept: application/vnd.github+json" -H "Authorization: Bearer PASTE-YOUR-TOKEN-HERE" -H "Content-Type: application/json" -d '{"ref":"main"}' https://api.github.com/repos/ukind/loker-watcher/actions/workflows/watch.yml/dispatches
   ```

4. Create job: **Cronjobs → Create cronjob**. Open **Import from cURL** at bottom of job editor. Paste line. Expected filled fields: URL, POST method, both headers, `{"ref":"main"}` body, every-10-minutes schedule. Dialog gone or mis-parses? Enter fields by hand from same line.
5. Save job. Trigger job once from dashboard. Expected: `204` in cron-job.org execution history. Run under **Actions → watch** reaches Commit state step.

#### Status codes

| Status | Meaning | Fix |
|---|---|---|
| `401` | Token missing or wrong | Regenerate token. Re-run pre-flight. Update cron-job.org header. |
| `403` | Token lacks Actions write | Set Actions permission to **Read and write** (step 1). |
| `404` | Wrong repo slug or filename | Filename must be `watch.yml`. Check URL names your repo. |
| `422` | Bad ref or malformed body | Body must equal `{"ref":"main"}` exactly. Use your default branch if different. |

Two traps:

- Filename matters. Wrong filename can still answer `204`. Filename `ci.yml` starts CI run. Run must appear under **watch**.
- Native schedule stays on by default. Both clocks share one concurrency group (`watch.yml` lines 11 to 13). Overlap cancels older run. Two clocks double status emails: set `HEARTBEAT_ENABLED=false` if too many. Turn on cron-job.org failure notifications.

## State files

Five files. One writer each. Canonical table: [architecture guidance](./.rpiv/guidance/architecture.md).

| File | Writer | Committed back by | Absent or malformed |
|---|---|---|---|
| `state/seen-posts.json` (schema v3: `seenPostIds` maps post id to first-seen instant; `judgedPairs` records judged pairs per post) | Watch run, after match runs | Watch job, Commit state step | Absent: fresh start. Bad schema version: run fails visibly. |
| `state/judge-ceilings.json` | Standalone probe workflow | Probe workflow | Missing, legacy, malformed, partial, or unsupported state fails the watcher before Gate 1. |
| `state/judge-health.json` | Watch run flush (success path; best-effort on exhaustion) | Watch job: Commit state on success, Commit health on failure | Reads as everything healthy. Never fails run. |
| `state/glints-leg.json` | Watch run fetch stage, change-gated | Watch job, Commit state step | Reads as no episode open. Never fails run. |
| `state/linkedin-posts.json` | PC loop, dedicated clone of `main` | PC loop push | Absent or stale: Threads-only run. One log line. Hosted run only reads file. |

## LinkedIn PC leg

Real browser on developer PC. Always-on loop walks LinkedIn content-search page per surface. Walk signs in with harvested cookie session.

Loop writes only `state/linkedin-posts.json`. Loop pushes only that file to `main`.
Hosted run only reads file. Loop never touches Threads, judge, digest, or seen-state.
Checkpoint wall: leg halts. One alarm email. Operator clears wall. Dead session: one alarm per episode. Loop keeps running.

### Start the loop

1. Clone `main`. Use dedicated clean clone only. Set clone identity: `git config user.name` and `git config user.email`. Push commits as you. No identity: tick fails loudly. Tick pushes nothing.
2. Run `npm run linkedin-chain` in real terminal. Order: login hold, then probe, then exactly one fetch tick. Press Enter to close browser. Browser rests on feed before close. Feed rest keeps session alive.
3. Check result. Probe passes. Tick pushes `state/linkedin-posts.json`.
4. Run `npm run watch-linkedin`. Leave console open. Loop ticks, then sleeps in wake band. Default sleep: 60 minutes flat. Wake keys: [Configuration](#configuration).

### Run steps by hand

Order matches `npm run linkedin-chain` sequence:

1. `npm run login-linkedin`: headed browser on persistent msedge-channel profile. Log in by hand. Include 2FA. Tool waits for session. Tool writes cookie file. Tool adds `LINKEDIN_COOKIES_FILE` line to `.env`. Browser stays open. Press Enter in terminal to close. Flag `--auto-close` gives fire-and-close. Feed rest before close keeps session alive. Session dead? Re-run command. Profile persists. Tool harvests signed-in jar. Next tick heals. No restart needed. Manual fallback: export devtools cookies as `{"liAt": "...", "jsessionid": "ajax:..."}`. Point `LINKEDIN_COOKIES_FILE` at file. No headless re-login exists. 2FA blocks automated login.
2. `npm run probe-linkedin`: stored cookies only. Run twice. Space runs at least 6 hours apart. Walk tests linkedin keywords in config order. First walk over floor wins. Walk is read-only. Exit 1 cases: checkpoint wall (`probe: HALT`), dead session (`probe: LEG DEAD`), faulted walk (`probe: FAILED`), fewer than 10 posts. Re-run probe after every `login-linkedin` harvest.
3. `npm run fetch-linkedin`: one tick only. Walk, payload, push. Exit 1 on dead leg.

```bash
npm run linkedin-chain   # login hold -> probe -> exactly one tick, in order (real terminal)
npm run login-linkedin   # headed login: writes cookie file + .env line
npm run probe-linkedin   # browser-walk gate: exit 1 on wall / dead / short walk
npm run fetch-linkedin   # one tick: walk, payload, push
npm run watch-linkedin   # always-on loop: tick + configurable wake band
npm run replay-linkedin  # re-run parser over captures/ session, offline
npm run reset-linkedin   # delete cookie file, browser profile, halt latch
```

PC scripts read `.env` beside clone root. Shell variable wins. `.env` fills unset keys only.
Upgrade from pre-walk checkout: delete two old `.env` lines (transport picker, curl binary path). Lines are inert. Delete orphaned `state/linkedin-get-budget.json`. Keep or delete old local tools folder. Ignore rule stays: clone with old file fails clean-tree preflight.

Capture retention:

- PC walk saves bodies under `captures/<UTC stamp>/`. Bodies contain post text verbatim. Bodies contain member identifiers verbatim. Treat folder as personal data at rest.
- Retention policy: [Capture retention](./.rpiv/guidance/architecture.md#capture-retention-canonical). Purge by hand: `rm -rf captures/`. Folder is gitignored. Folder never commits. Deleting folder costs replay history only.

Hosted side: cron reads payload from checkout. Hosted run merges, judges, emails as usual. Digest and heartbeat render `LinkedIn leg:` line: `ok`, `DARK — payload N h old`, `absent`, or `malformed`. Dark leg stays visible while PC is off.

## Glints leg

Hosted anonymous walk. Same Actions run as Threads. No PC loop. No session secret.

One page loads `glints.com/id/lowongan-kerja`. Each glints surface sends `searchJobsV3` GraphQL POST from inside page. Newest posts open detail pages. Detail pages add salary, requirements, location. Per-tick cap applies. Capped-out posts drop entirely. Dropped posts retry next tick.

Blocked leg or all-fault walk: run degrades. One log line. One alarm per episode. Episode bit lives in `state/glints-leg.json`. Run never fails from Glints leg. First good walk clears bit. No restart exists. No daemon exists.
Fallback arm engages only when GraphQL POST answers Cloudflare 403. Fallback captures explore pages. Captured bodies land under `captures/` with arm kind.

### Spike protocol

Run spike before first hosted Glints run. Run spike again on suspected break.

1. Dispatch **Actions → probe-glints → Run workflow**. Walk is read-only. Walk writes no state. Captures upload as `glints-captures` artifact. Exit 1 names gate: `BLOCKED` means challenge stands. `FAULTED` means every surface faulted. `FAULTED` signs schema break.
2. Replay captures offline: `npm run replay-glints captures/<stamp>/` Command re-runs both parsers over recorded bodies.
3. Set `platforms.glints` to `true` in `watcher.config.json`. Commit. Push.

Keep `platforms.glints` at `false` until spike passes green. `false` empties arm. Walk opens no browser.

```bash
npm run probe-glints    # live spike: read-only walk, exit 1 naming gate
npm run replay-glints   # re-run parsers over captures/ session, offline
```

Capture writing matches LinkedIn leg retention: [Capture retention](./.rpiv/guidance/architecture.md#capture-retention-canonical). Set `GLINTS_CAPTURE=off` to disable capture writing. `captures/` root shared between legs. Each leg writes from own checkout. Session folders never collide.

## Configuration

Edit `watcher.config.json`. Commit. Push. No code change needed. No Actions variable needed.
Typo stops run. Error names problem. Watcher never silently falls back to built-in list.

Watch:

| Key | What it does |
|---|---|
| `surfaces` | Sample list. Tag entry: `{"type":"tag","value":"hiring"}` builds `threads.com/tag/<value>`. URL entry: `{"type":"url","value":"https://www.threads.com/@someone"}` used verbatim. URL must start `https://www.threads.com/...`. LinkedIn entry: `{"type":"linkedin","value":"#hiring ..."}` feeds keywords string to PC search walk. Glints entry: `{"type":"glints","value":"react jakarta"}` feeds keyword string to hosted GraphQL walk. Glints `"all"` watches main board. LinkedIn and Glints entries need no GitHub secret. Entry can carry own `keywords` and `negativeKeywords`. See below. |
| `platforms` | `{"linkedin": true, "threads": true, "glints": true}`. All members required. Absent block, missing member, or non-boolean member: run fails. Error names key. `false` skips fetch, judge, digest rows for platform. All `false`: run parks. Exit 0. No email. No state read or write. PC LinkedIn leg keeps fetching. |
| `keywords` | Judge relevance criterion. Post matches only genuine job opening related to at least one keyword. |
| `candidateTerms` | Wider net. Picks closest candidates for zero-match status email. |
| `negativeKeywords` | Veto terms. Absent or `[]` means no veto. |

Judge and fetch:

| Key | What it does |
|---|---|
| `recencyHours` | Max post age. Required. Missing or non-positive value fails run. |
| `reasoningEffort` | Judge reasoning level: `"low"`, `"medium"`, or `"high"`. Absent defaults to `"medium"`. |
| `scrollRounds` | Max scroll rounds per Threads walk. Max Load more clicks per LinkedIn walk. Whole number >= 1. Absent defaults to `8`. |
| `linkedinWakeMinMinutes` | PC loop wake floor in minutes (`npm run watch-linkedin`). Whole number >= 1. Absent defaults to `60`. |
| `linkedinWakeMaxMinutes` | PC loop wake ceiling in minutes, exclusive. Whole number >= 1. Absent defaults to `60`. Equal values give fixed cadence. |

Per-surface judge lists: surface `keywords` replaces top-level `keywords` for posts from surface. Surface `negativeKeywords` replaces top-level veto list. Fallback works per key: absent or empty `[]` surface list uses top-level list for that key only. Post collected by several surfaces: judge once per distinct effective pair. Relevant verdict emails digests of surfaces sharing that pair only.

Wake band: each wake delay draws uniformly from [`linkedinWakeMinMinutes`, `linkedinWakeMaxMinutes`) minutes. Equal values mean fixed cadence. Absent keys mean flat 60-minute wake. `min > max` stops loop at startup. Error names both keys. Hosted run and probes stay green. Hosted 40-minute payload freshness rule stays separate.

Add profile or search URL (same edit as tag):

```json
{ "type": "url", "value": "https://www.threads.com/search?q=frontend&serp_type=deeplink&filter=recent" }
```

Add LinkedIn search (keywords string, not URL):

```json
{ "type": "linkedin", "value": "#hiring frontend developer indonesia" }
```

Add Glints search (keyword string for `searchJobsV3`, not URL):

```json
{ "type": "glints", "value": "react jakarta" }
```

Watch Glints main board with reserved value `"all"` (empty search term):

```json
{ "type": "glints", "value": "all" }
```

Missing file, typo in key, unknown surface `type`, or non-threads.com URL stops run. Error names problem.

## Troubleshooting

Match symptom. Do fix.

| Symptom | Cause | Fix |
|---|---|---|
| Run stops. Error names config key. | Missing, typo, or wrong type in `watcher.config.json`. Missing `recencyHours` also stops run. | Fix named key. Commit. Push. |
| `unsupported schema version: 3` | Code rolled back past v3. Seen state stays v3. | Revert `state/seen-posts.json` in same commit as code rollback. |
| Logged-out warning. Counts fall to about 19 per tag. | Threads session expired or invalid. | [Refresh Threads session](#refresh-threads-session). |
| Zero posts from Actions IPs. Session fresh. | Threads blocks datacenter traffic. | Escalate browser hardening (decision D2). Do this before other fixes. |
| Zero-match status email each run. | Heartbeat on by default. Two clocks can double emails. | Set `HEARTBEAT_ENABLED=false` if too many. |
| Cron pre-flight: `401`, `403`, `404`, or `422` | Token, permission, slug, filename, or body wrong. | Fix by status: [Status codes](#status-codes). |
| `git: rebase failed` or `git: payload push failed twice` | PC tick ran in dirty or non-dedicated clone. | Use dedicated clean clone of `main`. Re-run `npm run login-linkedin` inside clone. Each clone carries own `.env` line. Preflight names branch or dirty paths before fetch. |
| Digest shows `LinkedIn leg: DARK` or `absent` | PC loop off. Payload stale or missing. | Start `npm run watch-linkedin` in dedicated clone. Test leg: `npm run probe-linkedin`. |
| Probe-glints exits `BLOCKED` | Cloudflare challenge stands. | Keep `platforms.glints` at `false`. Retry spike later. Replay artifact offline first. |
| Probe-glints exits `FAULTED` | Every surface faulted. Schema break likely. | Replay captures offline. Fix parser. Re-run spike. Enable leg last. |

## Maintenance

1. Keep schedules alive. Public repos auto-disable schedules after 60 days without repo activity. State commit-backs usually count as activity. Long quiet stretch: run manual dispatch. External cron helps too: cron runs commit state on matches.
2. Rollback bad run: `git revert` state commit. State writes stay atomic. Crashed run leaves no partial file. Rollback past v3: revert `state/seen-posts.json` in same commit. See [Troubleshooting](#troubleshooting).
3. Rotate on time. Rotate cron PAT at expiry. Refresh Threads session at about 1 year. Rotate judge keys, then dispatch probe with `force`.
