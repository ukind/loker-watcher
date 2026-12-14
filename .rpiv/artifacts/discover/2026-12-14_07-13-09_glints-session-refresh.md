---
date: 2026-12-14T07:13:09+07:00
author: Yogiswara Utama
commit: 4d6ce6d2
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "glints session refresh"
tags: [intent, frd, glints, session-refresh]
status: ready
last_updated: 2026-12-14T07:13:09+07:00
last_updated_by: Yogiswara Utama
---

# FRD: glints session refresh

## Summary
Add one operator command that refreshes the `GLINTS_SESSION_STATE` secret.
The operator logs in by hand in a headed browser.
The script harvests the browser session. The script sets the GitHub secret.
A watched production probe dispatch then verifies the refreshed session.

## Problem & Intent
The developer stated the intent in these words: "i can not get many data without login".
Scope decision (developer pick `1`): session refresh path, not credential login.
Measured runs: anonymous gets 30 candidates on one page (`49182581724`, 2026-12-14).
Session auth at `48952079706` (2026-12-12) reached 104 recent distinct and passed.
Session auth at `49182804383` (2026-12-14) reached 69 recent distinct. Probe gate SHORTFALL.
No tool in the repo refreshes the session secret today.

## Goals
- One command refreshes `GLINTS_SESSION_STATE` from a hand-logged-in browser session.
- The refresh path writes no secret value to disk, argv, logs, or artifacts.
- A watched probe dispatch proves the refreshed session after each refresh.

## Non-Goals
- No email/password credential login. No `GLINTS_EMAIL` or `GLINTS_PASSWORD` secret.
- No change to session-first precedence at `src/watcher-acquisition.ts:172`.
- No change to `platforms.glints`. Enablement stays a separate operator change.

## Functional Requirements
1. The `refresh-glints-session` npm script must run an entry-guarded `scripts/refresh-glints-session.ts` module. Import must open no browser and run no `gh` command.
2. The script must open a headed browser context. The operator logs in by hand, 2FA included. The script must capture session state in memory. No storage-state file must land on disk.
3. The script must base64 the session JSON in memory. The script must set `GLINTS_SESSION_STATE` through `gh` secret delivery over stdin only. The spawn must use no shell.
4. Faults must exit 1 and name the remedy: no TTY, login timeout, missing `gh`, missing auth, or failed secret set. Error text must contain no secret value.
5. Success output must print the secret name and the verification commands. Success output must print no session value. Verification is a `probe-glints.yml` dispatch plus `gh run watch <run-id> --exit-status`.
6. Offline tests must cover the script with fake context and fake `gh` seams. Tests must pin base64 roundtrip, canary secrecy in argv and output, and exit 1 fault paths.

## Non-Functional Requirements
- **Performance**: No specific constraint. One refresh serves many ticks.
- **Security**: Session bytes stay in memory. No value enters argv, logs, `.env`, state files, captures, or `.rpiv/artifacts/`. Secrets live in GitHub Actions secrets only.
- **UX / Accessibility**: One command. A real TTY is required. Manual login stays in a real headed browser.
- **Reliability**: Script faults fail visible with exit 1. The hosted walk keeps the session-first degradable contract. A missing secret still degrades to anonymous.

## Constraints & Assumptions
- Manual headed login only. Automated credential login stays out of scope.
- No new runtime dependency. Playwright rides the existing dynamic-import quarantine pattern (`scripts/login-linkedin.ts:129`).
- `gh` is an operator machine tool. The account can write repo Actions secrets.
- Strict TypeScript flags stay on. Tests use `node:test` and stay offline.
- Assumption: a hand-logged-in Glints session harvests a working storage state. Research must verify the logged-in signal.
- Assumption: probe SHORTFALL reflects daily yield variance, not session decay. Research must test this split.

## Acceptance Criteria
### Refresh Acceptance
- [ ] `npm test` exits 0. New offline `tests/refresh-glints-session.test.ts` tests pass. Captured output contains no canary session JSON. Fake `gh` argv contains no canary value.
- [ ] `npm run typecheck` exits 0. `npm run lint` exits 0. `npm run knip` exits 0.
- [ ] A real TTY run exits 0 after hand login. Output names `GLINTS_SESSION_STATE` only. `gh secret list` shows a fresh `GLINTS_SESSION_STATE` timestamp.
- [ ] A `probe-glints.yml` dispatch after refresh ends with a watched conclusion under `gh run watch <run-id> --exit-status`. The log contains `probe: glints session resolved`. The log contains `probe: all checks passed`.

## Recommended Approach
New entry-guarded `scripts/refresh-glints-session.ts` behind the `refresh-glints-session` npm script, with injectable context and `gh` seams, headed manual login, in-memory capture and base64, and stdin-only secret delivery. No production pipeline code changes. Verification rides the existing probe gate.

## Decisions

### Scope path: session refresh
**Question**: Which path do you pick: session refresh/reliability, or a disposable hosted credential-login spike first?
**Recommended**: Session refresh (Recommended)
**Chosen**: `1` — session refresh path
**Rationale**: Measured runs `48952079706`, `49182581724`, and `49182804383` show the session path already delivers the paginated walk. Credential login has no yield evidence.

### Foundational intent
**Question**: What problem do you solve, and who hits it when this setup step is missing?
**Recommended**: n/a — `intent` question
**Chosen**: "i can not get many data without login" (verbatim, from the prior discover FRD)
**Rationale**: Anonymous gets 30 candidates on one page. Authenticated gets the paginated walk.

## Open Questions
- Logged-in signal. Research must identify a reliable signal in the page or context: cookie names, landing URL, or an operator confirmation step.
- Session lifetime. Research must estimate Glints storage-state lifetime from evidence. The 2026-12-12 secret still authenticated on 2026-12-14.
- Refresh trigger. Research must propose a trigger: age threshold, probe failure class, or manual operator routine.
- SHORTFALL semantics. Research must split daily yield variance from session decay in the 104-to-69 recent-distinct change.

## Suggested Follow-ups
- Delete the feature-branch spike workflow copy at `4d6ce6d2` when the branch lands.
- The prior credential-login FRD at `.rpiv/artifacts/discover/2026-12-14_06-36-31_login-glints-hosted-credentials.md` stays on hold. Superseded scope unless the developer reopens it.

## References
- Run `49182581724` (2026-12-14): anonymous runner, 30 candidates, 1 page, checks passed.
- Run `48952079706` (2026-12-12): session runner, 650 candidates, 104 recent distinct, checks passed.
- Run `49182804383` (2026-12-14): session runner, 800 candidates, 69 recent distinct, SHORTFALL, watch exit 1.
- `src/config.ts:23` — `ENV_NAMES.glintsSession` precedent.
- `src/watcher-acquisition.ts:172` — session-first resolution point.
- `.github/workflows/probe-glints.yml:82` — session preflight gate.
- `scripts/login-linkedin.ts:9` — manual headed login precedent. No credential automation.
- `scripts/login-linkedin.ts:173` — entry-guarded helper and deps seam precedent.
