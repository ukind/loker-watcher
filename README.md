# loker-watcher

Threads + LinkedIn + Glints #hiring Indonesia job alerts. A GitHub Actions workflow
loads the Threads surfaces listed in `watcher.config.json` every 10 minutes,
asks an LLM to judge posts against the configured keywords (Indonesia or remote
roles), and emails new matches as a plain-text digest. LinkedIn posts ride a
separate always-on loop on the developer's PC: a real browser walks the
LinkedIn content-search page for each surface and pushes
`state/linkedin-posts.json`, which the hosted run reads. Glints posts ride
a hosted anonymous walk in the same run through the no-auth
`searchJobsV3` GraphQL endpoint; a blocked Glints leg degrades the run
with one log line (and one alarm per episode). No
web UI; persistence is five committed state files, one writer each:
`state/seen-posts.json` (schema v3: `seenPostIds` maps each post id to its
first-seen ISO instant, and `judgedPairs` records the keyword pairs already
judged per post; committed back by the watch job),
`state/judge-ceilings.json` (the judge's per-account ceilings, committed by
the probe job), `state/judge-health.json` (per-account provider health:
hard-failure streaks and the outage-episode bit, committed back by the watch
job), `state/glints-leg.json` (the Glints leg episode bit, written by the
watch run fetch stage and committed back by the watch job; absent reads
as no episode open), and `state/linkedin-posts.json` (written and pushed
by the always-on PC loop; the hosted run only reads it).

Project overview, pipeline stages, state files and writers, and the
canonical command reference live in the architecture guidance — see
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md) and
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md).
This README keeps the operator procedures.

## Pipeline

1. Playwright loads every Threads surface listed in `watcher.config.json`:
   tag pages, profile pages and search URLs. With `THREADS_SESSION_STATE`
   set it signs in, clicks the **Recent** tab where one exists, and reads
   posts from the `graphql` XHR responses; otherwise it loads each surface
   logged out and reads posts from the embedded `data-sjs` JSON blobs.
2. LinkedIn surfaces ride the PC fetch leg: an always-on loop on the
   developer's PC walks the LinkedIn content-search page for each linkedin
surface (signed in via the harvested cookie session, one paced page
   load plus up to `scrollRounds` "Load more" clicks per surface), writes
   `state/linkedin-posts.json`, and pushes that single file to `main`. The
   hosted run reads the payload from its checkout; an absent or stale
   payload (PC off) degrades to a threads-only run with one log line.
3. Glints surfaces ride a hosted anonymous walk in the same run: one paced
   navigation to the Glints main board, then a same-origin `searchJobsV3`
   GraphQL POST per surface from that page, with detail-page enrichment
   for the newest posts. A blocked leg (the Cloudflare challenge) or an
   all-faulted walk degrades the run with one log line (and one alarm
   per blocked episode); it never fails the run.
4. Posts are deduplicated across surfaces and platforms.
5. Posts older than `recencyHours` are dropped.
6. Posts are resolved to judge tasks, one per post per distinct
   effective keyword pair. A post takes the pair of each surface that
   collected it: that surface's `keywords` and `negativeKeywords`, each
   falling back to the top-level list for that key when absent or empty,
   and the top-level pair when no surface stamp resolves. A task drops
   when its pair is already recorded for that post in
   `state/seen-posts.json` (`judgedPairs`); a legacy seen post with no
   such record counts as done for the top-level pair only, so a seen
   post with a new custom pair re-enters judging for that pair. Posts
   with no pending task drop here.
7. Every pending task goes to the LLM judge in ~10-post bulk calls.
   Tasks group by pair before slicing, so each bulk call carries
   exactly one pair: its `keywords` are the relevance criterion and its
   `negativeKeywords` are the veto list. A task the bulk response
   misses falls back to a single-post call under the same pair. A batch
   the endpoint does not answer is deferred whole; its pairs stay
   pending and retry on the next run. Accounts come from the
   `LLM_ACCOUNTS` pool: an HTTP 429
   cools that account for 60 seconds and dispatches re-scan past cooling
   accounts; when every account is cooling, calls park up to a shared
   3-minute wait budget, then an exhausted pool sends one alarm email and
   fails the run. Dispatches spread across the pool: each call starts at
   the next account, every account is capped at its probe-measured
   in-flight ceiling, and as many batches run at once as the ceilings add
   up to (`state/judge-ceilings.json`; an account without a reading is
   capped at 1 until the next probe run).

   An account that hard-fails (HTTP 5xx after backoff, 401/403, or a
   network error, never a 429) on two consecutive runs is capped at one
   request per run: the next run's single dispatch is a half-open probe,
   and a success restores its full ceiling for the rest of that run. The
   marks live in `state/judge-health.json` and self-heal: a stale mark
   costs at most the one-request probe until the first success clears it.
   While any account is capped, the digest and the zero-match status email
   each carry one `Degraded LLM account(s):` line, and an exhausted pool's
   alarm names each account's real cause (`HTTP 503`, `HTTP 401 — key
   dead`, `network error: …`) instead of a blanket 429. One alarm per
   outage: the episode bit rides the health file, so a second all-dead run
   stays quiet in the log and still fails the run.
8. Each candidate gets a `{relevant, locationOk}` verdict. A judgment that
   fails is skipped. The post stays unseen and retries on the next run.
9. New relevant + located posts are emailed as the job digest; LinkedIn
   item lines carry a `[linkedin]` marker and the subject appends
   `+ LinkedIn` when at least one LinkedIn post matched. Glints item
   lines carry a `[glints]` marker and the subject appends `+ Glints`
   when at least one Glints post matched.
10. On match runs the state file is committed back as `github-actions[bot]`.
11. Zero-match runs email a status digest instead: the scan funnel plus
    the closest candidate posts with their permalinks, so a quiet run is
    still legible. Set `HEARTBEAT_ENABLED=false` to turn it off.

## Requirements

- A public GitHub repository. Scheduled workflows on public repos run free
  and unlimited; a private repo at this cadence would burn roughly 11,000
  paid minutes per month.
- A Gmail account with an
  [app password](https://myaccount.google.com/apppasswords) (2FA required).
- One or more OpenAI-compatible chat endpoints, configured as the `LLM_ACCOUNTS`
  pool (see Setup). On an HTTP 429 the answering account cools for 60 seconds;
  the judge re-scans past cooling accounts and parks when all are.

## Setup

1. Push this repo as **public**.
2. Add the secrets under **Settings → Secrets and variables → Actions**:

   | Name | Example value | Purpose |
   |---|---|---|
   | `LLM_ACCOUNTS` | `[{"baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]` | Judge accounts as a JSON array; a 429-cooled account sits out 60 seconds, and an exhausted pool (all accounts cooling past the wait budget) emails an alarm and fails the run |
   | `GMAIL_USER` | `you@gmail.com` | Sender and recipient |
   | `GMAIL_APP_PASSWORD` | your-app-password | Gmail SMTP credentials |
   | `THREADS_SESSION_STATE` | base64 storageState | Threads login session (see below) |

   The LinkedIn leg needs no GitHub secret: its cookies live only on the
   PC (see **The LinkedIn leg on your PC**).

   The Glints leg needs no GitHub secret either: its walk is anonymous
   (no cookies, no session).

   Optional variable (not a secret): `HEARTBEAT_ENABLED`. Set it to `false` to stop the
   zero-match status email; the default is `true`. Surfaces, keywords,
   candidate terms and the recency window are all configured in
   `watcher.config.json` (see below).

   Judge widths need no tuning: trigger **Actions → watch → Run workflow**
   once and the dispatch-only probe job measures every `LLM_ACCOUNTS`
   account (a per-account `ceiling=N` summary line; the ramp doubles
   concurrent calls 2→32 per account and stops when the endpoint refuses;
   a dead account fails the probe job (failed leg, HTTP 401/403, or a
   broken ramp), writes `state/judge-ceilings.json`, and commits it. On a
   dispatch run the watch job waits for the green probe and starts on
   those fresh ceilings; scheduled 10-minute runs skip the probe and read
   the committed file. Nothing to paste: watch spreads dispatches under
   those caps. A green gate commits; a red gate skips the commit and the
   dispatch's watch, so the file keeps its last green reading. The probe
   runs at most once per 8 hours from its last success: a fresh window
   skips the probe and the dispatch proceeds on the committed ceilings. A
   failed probe starts no window; the next manual dispatch re-probes. The
   dispatch form's force checkbox re-probes immediately (use it after
   rotating keys).

   Provider health needs no setup: the watch run writes
   `state/judge-health.json` (on the success path and, best-effort, from
   the failed run's own commit-back step) and the workflow commits it
   back. The file is absent from every checkout until the first live run
   creates it; a missing or malformed file reads as "everything healthy"
   and never fails a run. `state/glints-leg.json` is absent until the
   first blocked tick writes it (the flush is change-gated: blocked or
   recovery only); a missing or malformed copy never fails a run.
   Writers, commit-back, and degrade behavior are canonical in the
   [state table](./.rpiv/guidance/architecture.md).
   Rolling the code back past v3 requires reverting
   `state/seen-posts.json` in the same commit: v2 code fails visibly with
   `unsupported schema version: 3`.
3. Commit `package-lock.json` (generated by the first `npm install`); the
   workflow's `npm ci` step requires it.
4. Enable Actions on the repo. The native schedule (`*/10 * * * *`) then
   runs best-effort. For a clock you control, see External cron below.

## Configure what to watch

Everything the watcher samples and how it filters lives in
[`watcher.config.json`](./watcher.config.json). Edit that file, commit, push.
No code change and no Actions variable is involved.

| Key | What it does |
|---|---|
| `surfaces` | What to sample. Each entry is `{ "type": "tag", "value": "hiring" }`, `{ "type": "url", "value": "https://www.threads.com/@someone" }`, `{ "type": "linkedin", "value": "#hiring ..." }`, or `{ "type": "glints", "value": "react jakarta" }`. Tags build `threads.com/tag/<value>`; URLs are used verbatim and must be `https://www.threads.com/...`; linkedin entries feed a keywords string to the PC leg's browser walk of the content-search page; glints entries feed a keyword string to the hosted anonymous GraphQL walk, and the reserved value `"all"` watches the main board. Neither linkedin nor glints entries need a GitHub secret. An entry may also carry its own `"keywords"` and/or `"negativeKeywords"` list (see below). |
| `platforms` | Which platforms this run watches: `{ "linkedin": true, "threads": true, "glints": true }`. Required: an absent block, a missing member, or a non-boolean member fails the run naming the key. `false` skips that platform's fetch, judge, and digest rows; all three `false` parks the run (exit 0, no email, no state read or write). The PC LinkedIn leg keeps fetching; this gates the hosted run only. |
| `keywords` | The LLM judge's relevance criterion. A post matches only when it is a genuine job opening related to at least one of these. |
| `candidateTerms` | The wider net that picks the "closest candidates" listed in the zero-match status email. |
| `negativeKeywords` | Terms that veto a post the judge would otherwise accept. Absent or `[]` means no veto. |
| `recencyHours` | How far back a post can be and still count. Required: a missing or non-positive value fails the run. |
| `reasoningEffort` | The LLM judge's reasoning effort level: `"low"`, `"medium"`, or `"high"`. Absent defaults to `"medium"`. |
| `scrollRounds` | Upper bound on scroll rounds per Threads surface walk, and on "Load more" clicks per LinkedIn surface walk. Must be a whole number >= 1; absent defaults to `8`. |
| `linkedinWakeMinMinutes` | The PC loop's wake floor in minutes (`npm run watch-linkedin`). Whole number >= 1; absent defaults to `60`. |
| `linkedinWakeMaxMinutes` | The PC loop's wake ceiling in minutes, exclusive. Whole number >= 1; absent defaults to `60`. Set both equal for a fixed cadence. |

A surface entry may set its own judge lists: `"keywords"` replaces the top-level `keywords` for posts from that surface, and `"negativeKeywords"` replaces the top-level veto list. Each key falls back independently: an absent or empty (`[]`) surface list uses the top-level list for that key only. A post collected by several surfaces is judged once per distinct effective list pair, and a relevant verdict emails only the digests of the surfaces that share that pair.

The two `linkedinWake*Minutes` keys set the always-on PC loop's wake band
(`npm run watch-linkedin`): each wake delay draws uniformly from
`[linkedinWakeMinMinutes, linkedinWakeMaxMinutes)` minutes, so equal
values mean a fixed cadence and absent keys mean a flat 60-minute wake.
`min > max` stops the loop at startup naming both keys; the hosted run
and the probes stay green (the band is a PC-loop knob), and the 40-minute
payload freshness rule on the hosted side is independent of the band.

Adding a profile or a search URL is the same edit as adding a tag:

```json
{ "type": "url", "value": "https://www.threads.com/search?q=frontend&serp_type=deeplink&filter=recent" }
```

A LinkedIn search is the same kind of edit: a keywords string the PC fetch
leg's browser walk runs on the content-search page, not a URL:

```json
{ "type": "linkedin", "value": "#hiring frontend developer indonesia" }
```

A Glints search is the same kind of edit: a keyword string the hosted
anonymous walk queries through the no-auth `searchJobsV3` GraphQL
endpoint, not a URL:

```json
{ "type": "glints", "value": "react jakarta" }
```

The reserved value `"all"` watches the main board (the empty search
term):

```json
{ "type": "glints", "value": "all" }
```

A missing file, a typo in a key, an unknown surface `type`, or a
non-threads.com URL stops the run with an error that names the problem. The
watcher never silently falls back to a built-in list.

## Smoke run

Trigger **Actions → watch → Run workflow** (workflow_dispatch). Expected:

- Run logs show per-surface post counts (`extract: tag/hiring: N post(s)`).
- A match run emails the digest and pushes a `state: N new seen post ids`
  commit as `github-actions[bot]`.
- An immediate re-run logs `no new matches` and sends the status digest.
- A zero-match run emails a status digest with the funnel counts and up to 10
  candidate permalinks. That is one email per run, whatever fires it; set
  `HEARTBEAT_ENABLED=false` if that is too many.

If the run gets no posts from Actions runner IPs, Threads is blocking
datacenter traffic; escalate browser hardening (design decision D2) before
trying other fixes.

Before the first hosted Glints run, gate the transport: dispatch the
**probe-glints** workflow (**Actions → probe-glints → Run workflow**).
It runs the same anonymous walk read-only (no state write; the captures
upload as an artifact) and exits 1 naming the gate on a challenge
(`BLOCKED`) or a schema break (`FAULTED`). The committed
`platforms.glints` flag stays `false` until a green spike — a false flag
empties the arm and the walk never opens a browser.

## External cron (cron-job.org)

The native schedule is best-effort: GitHub can delay or skip runs, and it
auto-disables schedules after 60 quiet days (see Maintenance). A
cron-job.org job that calls the workflow trigger API makes the clock
explicit. The workflow already accepts API triggers (`watch.yml:4-6`), so
the setup needs no repo file changes.

The token below can start runs on your behalf. Treat it like a password:
keep it out of the repo and paste it only into cron-job.org.

1. Create a fine-grained personal access token: **Settings → Developer
   settings → Personal access tokens → Fine-grained tokens → Generate new
   token**. Under **Repository access**, pick **Only select repositories**
   and select this repo. Under **Permissions → Repository permissions →
   Actions**, pick **Read and write** (Metadata read-only is added
   automatically). Give it an expiry you will actually rotate.
2. Pre-flight the token from a terminal. Expected: it prints `204`, because GitHub
   answers `204 No Content` with an empty body on success:

   ```bash
   export PAT=PASTE-YOUR-TOKEN-HERE   # the token from step 1
   curl -s -o /dev/null -w '%{http_code}\n' -X POST \
     -H "Accept: application/vnd.github+json" \
     -H "Authorization: Bearer $PAT" \
     -H "Content-Type: application/json" \
     -d '{"ref":"main"}' \
     https://api.github.com/repos/ukind/loker-watcher/actions/workflows/watch.yml/dispatches
   ```

   Check **Actions → watch** for a new run with event
   **workflow_dispatch**. On a fork, replace `ukind/loker-watcher` with
   your `owner/repo`, here and in step 3.
3. Put your real token into this line in place of the placeholder.
   cron-job.org does not expand variables, so the token must be in the
   text before you import it:

   ```
   */10 * * * * curl -X POST -H "Accept: application/vnd.github+json" -H "Authorization: Bearer PASTE-YOUR-TOKEN-HERE" -H "Content-Type: application/json" -d '{"ref":"main"}' https://api.github.com/repos/ukind/loker-watcher/actions/workflows/watch.yml/dispatches
   ```

4. In cron-job.org: **Cronjobs → Create cronjob**, then open **Import from
   cURL** at the bottom of the job editor (pasting into the URL field also
   triggers detection) and paste the line. Expected: the URL, the POST
   method, both headers, the `{"ref":"main"}` body, and the
   every-10-minutes schedule all fill in. If the dialog is gone or
   mis-parses, the same line lists every field to enter manually.
5. Save, then trigger the job once from the dashboard. Expected: a `204` in
   the job's execution history, and a run under **Actions → watch** with
   event **workflow_dispatch** that reaches the Commit state step.

If the pre-flight fails, the status code names the problem:

| Status | Meaning | Fix |
|---|---|---|
| `401` | Token missing or wrong | Regenerate, re-run the pre-flight, update the cron-job.org job header |
| `403` | Token lacks Actions write | Set Actions to **Read and write** (step 1) |
| `404` | Wrong repo slug or filename | Only the filename `watch.yml` is correct; check the URL names your repo |
| `422` | Bad ref or malformed body | The body must be exactly `{"ref":"main"}` (or your default branch) |

Two traps to know:

- Address the workflow by filename. A URL with the wrong filename can
  still answer `204`. If the filename is `ci.yml`, every trigger
  starts a CI run instead. The run must appear under **watch**.
- The native schedule stays on. Both clocks share one concurrency group
  (`watch.yml:11-13`), so overlapping triggers cancel the older run instead of racing it.
  Two clocks also double the zero-match status emails; set
  `HEARTBEAT_ENABLED=false` (see Setup) if that is too many, and turn on
  cron-job.org's failure notifications so a broken trigger still alerts
  you.

## Refresh the Threads session

The watcher signs in with a browser session exported from a real login;
no password is stored anywhere. The session is account-equivalent: treat it
like a password, keep it in the secret only, and never commit it.

1. Log in to threads.com in a regular Firefox session.
2. Export the cookies for `.threads.com` as a Playwright storageState
   document (`{ "cookies": [...], "origins": [] }`). A cookie-export
   extension or `pire-browser cookies --json` against the logged-in tab
   both work; keep `sessionid`, `ds_user_id`, `csrftoken`, `mid`, `ig_did`.
   **The raw export is not a storageState document: convert it first.**
   Playwright rejects the pire-browser cookie objects outright:
   `browser.newContext: storageState.cookies[0].sameSite: expected one of
   (Strict|Lax|None)`, because the export uses `unspecified` and
   `no_restriction`. Map every `sameSite` (`unspecified`/`lax` → `Lax`,
   `strict` → `Strict`, `no_restriction` → `None`), wrap the array as
   `{ "cookies": [...], "origins": [] }`, then base64-encode the result.
3. Base64-encode the file and set the secret:

   ```bash
   gh secret set THREADS_SESSION_STATE < storage-state.json.b64
   ```

The session lasts roughly a year (`sessionid` expiry). When runs start
logging the logged-out fallback warning or post counts drop back to ~19 per
tag, repeat the export. With the secret unset or invalid, the watcher falls
back to the logged-out fetch and still runs.

## The LinkedIn leg on your PC (browser walk)

LinkedIn posts come from a real browser walk of the LinkedIn content-search
page, run on the developer's PC by an always-on npm loop, not from GitHub
Actions. The walk signs in with the harvested cookie session, opens each
linkedin surface's search URL, clicks **Load more** up to `scrollRounds`
times per surface, and parses the pagination responses the page itself
makes. A security checkpoint or login wall halts the leg with one alarm
email (the operator clears it); a dead session sends ONE alarm per episode
and the loop keeps running.

The loop never touches Threads, the judge, the digest or seen-state. It
only fetches the linkedin surfaces, writes `state/linkedin-posts.json`
atomically, and pushes that single path with the same rebase+retry
discipline the bot uses. Each file has exactly one writer, so the two
pushes can never lose each other's commits. Run the loop from a dedicated
clone of `main`: its `git pull --rebase` also auto-updates the loop's own
code. One-time: set the clone's identity (`git config user.name` /
`git config user.email`): the push discipline commits as you, and an
unconfigured identity fails the tick loudly instead of pushing nothing.

One command runs the whole protocol, in order: login hold, probe walk,
exactly one fetch tick. Run `npm run linkedin-chain` (needs a real terminal;
the login hold waits for Enter). The login and probe steps it sequences, for
running them individually:

1. `npm run login-linkedin`: opens a headed browser window on the persistent msedge-channel profile; log in by hand
   (2FA included). The helper waits for the session, writes the cookie
   file, and adds the LINKEDIN_COOKIES_FILE line to .env automatically.
   The browser then STAYS OPEN: the mandatory feed warm-down rests the
   session before close. Press Enter in the terminal to close it
   (`--auto-close` restores fire-and-close, but the feed-first rest is
   what keeps the session alive). Re-run it when the session dies: the browser profile persists, so a
   still-signed-in jar is harvested without a new login; the loop's next
   tick heals without a restart. Manual fallback (devtools export into
   `{ "liAt": "...", "jsessionid": "ajax:..." }`) still works: point
   `LINKEDIN_COOKIES_FILE` at the file in `.env` or the shell.
   No headless re-login exists (2FA dead-ends automated login); the
   headed helper keeps the operator in the loop.
2. `npm run probe-linkedin`: twice, ≥6h apart, stored cookies only; walks
   the configured linkedin keywords in config order (first to clear the floor) read-only and exits 1 on a checkpoint
   wall (`probe: HALT`), a dead session (`probe: LEG DEAD`), a faulted
   walk (`probe: FAILED`), or fewer than 10 posts. Re-run after every
   `npm run login-linkedin` re-harvest.
3. `npm run watch-linkedin`: tick, then a sleep from the configured wake
   band (60 minutes flat by default), forever; leave the console open.

Env setup note: the PC scripts read `.env` beside the clone root
(`LINKEDIN_COOKIES_FILE` written by `login-linkedin`); a variable already
set in the shell always wins and `.env` fills only unset keys, so the
setup commands' lines work without any shell profile edit. Upgrading from
a pre-walk checkout: the two old `.env` lines (the transport picker and
the curl binary path) are inert; delete both. Keep or delete the old
local tools folder. The old daily-GET ledger file
(`state/linkedin-get-budget.json`) is orphaned; delete it. Its ignore rule
stays, because a clone that has not deleted it yet would otherwise fail the
tick's clean-tree preflight.

### Capture retention (N052)

The PC walk records every intercepted LinkedIn response body under
`captures/<UTC session stamp>/` so `npm run replay-linkedin` can re-analyze a
walk offline. The bodies carry post text and member identifiers verbatim.
Treat the directory as personal data at rest.

- Retention: see Capture retention in
  [`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md).
- Purge by hand: `rm -rf captures/`. The directory is gitignored and never
  committed; deleting it costs only the replay history.

Troubleshooting: `git: rebase failed` / `git: payload push failed twice`.
The tick ran from a non-dedicated or dirty checkout; the preflight (branch
`main` + clean tree, checked BEFORE any fetch) names the branch or the
dirty paths. Run from a dedicated clean clone of `main`, and re-run
`npm run login-linkedin` inside the clone: it writes `<cwd>/.env`, so
each clone carries its own line.

Hosted side: the */10 cron reads the payload from its checkout, merges,
judges, emails as usual; the heartbeat/digest render one `LinkedIn leg:`
line (`ok` / `DARK — payload N h old` / `absent` / `malformed`) so a dark
leg stays visible while the PC is off. One-off ticks (`npm run
fetch-linkedin`) exit 1 on a dead leg.

## The Glints leg (hosted anonymous walk)

Glints posts come from the same Actions run as Threads: no PC loop, no
session secret. One browser page loads the allowed main board
(`glints.com/id/lowongan-kerja`), each configured glints surface's
`searchJobsV3` GraphQL POST fires from inside that page, and the newest
postings across all glints surfaces navigate their detail pages for the
enrichment (salary, requirements, location) under a per-tick count cap —
capped-out candidates drop entirely and retry on the next tick. The
steady-state path never touches a robots-disallowed URL; the
explore-capture fallback arm — engaged only when the GraphQL POST
answers the Cloudflare 403 — is the one recorded departure, and every
captured body lands under `captures/` with the arm's kind on it.

A persistent challenge (the fallback cannot recover either) sends ONE
alarm email per episode — the `state/glints-leg.json` bit gates it — and
the run degrades to threads+linkedin. The leg self-heals: the first ok
walk clears the bit. No restart exists because no daemon exists.

The spike protocol — run it before the first hosted run and on any
suspected break:

1. Dispatch **Actions → probe-glints → Run workflow**: the read-only
   walk over the configured glints surfaces; exit 1 names the gate
   (`BLOCKED` — the challenge stands; `FAULTED` — every surface faulted,
   the schema-break signature). Download the `glints-captures` artifact.
2. Replay the captured bodies offline: `npm run replay-glints
   captures/<stamp>/` re-runs both parsers over every recorded body.
3. Flip `platforms.glints` to `true` in `watcher.config.json` and
   commit.

Capture writing follows the same retention as the LinkedIn leg — canonical
in [`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md);
`GLINTS_CAPTURE=off` in the environment disables capture writing entirely.
The `captures/` root is shared with the LinkedIn leg's sink; each leg writes
from its own checkout, so the two never share a session directory.

## Local run

Command meanings and exit contracts are canonical in the Commands table in
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md); the
blocks below are the operator run order.
```bash
npm install
npx playwright install chromium
export LLM_ACCOUNTS='[{"baseUrl":"https://api.openai.com/v1","apiKey":"your-key","model":"gpt-4o-mini"}]'
export GMAIL_USER=... GMAIL_APP_PASSWORD=...
npm start
```

The seven LinkedIn leg entries (PC only; no LLM_* or GMAIL_* needed for
them, and the cookie file must exist):

```bash
npm run linkedin-chain   # login hold -> probe -> exactly one tick, in order (real terminal)
npm run login-linkedin   # headed login: writes the cookie file + the .env line
npm run probe-linkedin   # browser-walk gate: exit 1 on a wall/dead/short walk
npm run fetch-linkedin   # one tick: walk → payload → push
npm run watch-linkedin   # the always-on loop: tick + configurable wake band
npm run replay-linkedin  # re-run the parser over a captures/ session, offline
npm run reset-linkedin   # delete the cookie file, the browser profile, and the halt latch
```

The two Glints leg entries (runnable anywhere the browser runs; no
secrets needed):

```bash
npm run probe-glints    # the live transport spike: read-only walk, exit 1 naming the gate
npm run replay-glints   # re-run the parsers over a captures/ session, offline
```

## Maintenance

- Public repos auto-disable scheduled workflows after 60 days without repo
  activity. State commit-backs usually keep it alive; after a long quiet
  stretch, run a manual dispatch. The external cron (above) helps here too:
  its runs commit state on matches, and those commits are the repo activity
  GitHub counts.
- Rollback for a bad run: `git revert` the state commit. State writes are
  atomic, so a crashed run cannot leave a partial file.
