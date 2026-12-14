---
date: 2026-12-14T06:36:31+0700
author: Yogiswara Utama
commit: b4bd2217
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "login-glints hosted credentials"
tags: [intent, frd, glints, login-glints]
status: ready
last_updated: 2026-12-14T06:36:31+0700
last_updated_by: Yogiswara Utama
---

# FRD: login-glints hosted credentials

## Summary
Add `npm run login-glints` for the Glints leg.
The operator types a Glints email and password in a terminal prompt.
The script stores both values as GitHub Actions secrets.
The hosted Glints walk then logs in with those credentials.
A phase-0 hosted login spike runs first. Only a green spike authorizes production wiring. A red spike stops this feature.

## Problem & Intent
The developer stated the intent in these words: "i can not get many data without login".
The anonymous Glints walk returns less data than an authenticated walk.
The hosted walk has no credential input path today.
The operator needs one setup command for the two hosted secrets.

## Goals
- The operator enters the Glints email and password once, in one command.
- The script writes `GLINTS_EMAIL` and `GLINTS_PASSWORD` to GitHub Actions secrets.
- The hosted walk uses the credentials. The walk collects authenticated Glints data.
- A phase-0 spike proves or refutes hosted credential login before production wiring. A red spike stops this feature.

## Non-Goals
- This feature does not export a harvested browser session.
- This feature does not turn on `platforms.glints`. Enablement follows Phase-1 code and a green production probe. A separate operator config change then turns the flag on. That change sits outside this feature. A red spike stops this feature.
- This feature does not write a password to `.env`, state files, logs, or artifacts.
- This feature does not remove the `GLINTS_SESSION_STATE` path.
- This feature does not add a PC-local Glints walk.

## Functional Requirements
Phase 0 comes first. A disposable spike must prove credential login on a GitHub runner before production wiring starts. The spike entry points are `.github/workflows/probe-glints-login-spike.yml` and `scripts/probe-glints-login-spike.ts`. The spike bypasses the production probe preflight at `.github/workflows/probe-glints.yml:82`. The production probe stays unchanged during Phase 0. Production wiring covers `login-glints`, `ENV_NAMES` additions, workflow mappings, and the hosted login step. A green spike authorizes that wiring. A red spike stops this feature. A red spike triggers the session-export follow-up.

**Phase 1 (post-spike only)**: Requirements 1–9 govern production wiring after a green phase-0 spike. No item in this list authorizes pre-spike production code.

1. The `login-glints` script must stay entry-guarded. A module import must open no browser. A module import must run no `gh` command.
2. The script must prompt for an email and a masked password on a real terminal. Both inputs are required. Empty input must exit 1 and name the empty field. Error text must contain no input value. Password input must stay masked on the terminal. Masking implementation sits in Open Questions for research. Non-TTY stdin must fail exit 1 before any prompt.
3. The script must set both secrets with the `gh` CLI. Delivery must use stdin only. No secret value must touch disk in this script. The spawn must use no shell. A missing `gh`, a missing login, or an unknown repository must exit 1 and name the remedy.
4. `ENV_NAMES` in `src/config.ts` must gain `glintsEmail` and `glintsPassword`. The module must hold names only. It must hold no secret values.
5. `watch.yml` and `probe-glints.yml` must map both names 1:1 in step-scoped env blocks. The workflows must not interpolate secret values into run scripts.
6. The hosted resolver on the watch path must try the session secret first. A complete credential pair must run second. A partial pair must log one warning that names the missing var. No pair must run the anonymous walk unchanged. Requirement 8 governs the probe path. The probe path has no warn-and-continue rule.
7. The hosted walk must perform a credential login for a complete pair. The walk must log the literal `glints: credential login ok` after a successful login. The walk must then continue on the authenticated path. The walk must log `glints: authenticated posts=<N>`, with `<N>` as the post count. Login failure tag and leg mapping sit in Open Questions for research. Research must propose the mapping before design.
8. After a green phase-0 spike, the `probe-glints.yml` preflight must accept a complete credential pair. After that point, the preflight must fail on a partial pair. The preflight must still fail when neither path is complete. The failure text must name the missing secret or secrets. Incomplete probe auth must never warn and continue.
9. Offline tests must cover the script with fake prompt and fake `gh` seams. Offline tests must pin precedence, partial-pair handling, and canary secrecy. Test output must contain no canary password.

## Non-Functional Requirements
- **Performance**: No specific constraint. The login adds one page flow before each walk.
- **Security**: The password uses a masked terminal prompt. The password never enters argv, `.env`, logs, state files, or `.rpiv/artifacts/`. Secrets live in GitHub Actions secrets only. Error messages name variables. Error messages never contain values. Spike output and artifacts exclude login bodies, passwords, cookies, storage state, and tokens.
- **UX / Accessibility**: No specific constraint. One command runs the setup. A real TTY is required. Success output prints secret names and the next step. Success output prints no values.
- **Reliability**: Script faults fail visible with exit 1. Watch-path credential absence degrades to the anonymous walk. Probe-path incomplete auth fails at preflight after a green phase-0 spike. Credential login failure mapping sits in Open Questions. Research must settle the tag, leg status, alarm rule, retry rule, and exit codes before design. The blocked tag keeps the one-alarm-per-episode path.

## Constraints & Assumptions
- The operator machine has the `gh` CLI installed and authed. The account can write repo Actions secrets.
- A real TTY is required for masked password entry. Masked input is a confirmed requirement. Masking implementation is an open question for research. Candidates must cover echo suppression, Ctrl-C restoration, paste handling, Unicode handling, and Windows terminal behavior. No masking dependency enters `package.json`.
- No new runtime dependency enters `package.json`. The `gh` CLI is an operator machine tool.
- Strict TypeScript flags stay on. Tests use `node:test` and stay offline.
- Research must verify the Glints login page flow. Research must verify form fields, challenge presence, and account checks.
- Assumption: the hosted runner reaches the Glints login with no IP challenge. The smoke gate tests this assumption.
- `platforms.glints` stays false in `watcher.config.json` through this feature. A green phase-0 spike authorizes Phase-1 wiring only. Enablement waits for Phase-1 code plus a green production probe dispatch. A separate operator change then sets the flag true. That change is not part of this feature.
- Phase 0 precedes all production wiring. The spike uses manually set test secrets on a GitHub runner. Spike code is evidence only. Spike code does not ship as the production login path. The spike workflow and script are disposable. The spike maps no session secret and runs no session preflight.

## Acceptance Criteria
Phase-0 items run before production wiring. All other items apply to Phase 1 production code after a green spike.

### Phase 0 Acceptance

- [ ] Phase 0 (before production wiring): set `GLINTS_EMAIL` and `GLINTS_PASSWORD` by hand in the GitHub Actions secrets settings. Run `gh workflow run probe-glints-login-spike.yml --ref ukind/feature/add-support-for-glints` from the repo root. The temporary workflow `.github/workflows/probe-glints-login-spike.yml` runs the temporary script `scripts/probe-glints-login-spike.ts`. The workflow maps no `GLINTS_SESSION_STATE` secret. The workflow has no session preflight step. The script has no session-secret requirement. Step env carries `GLINTS_EMAIL`, `GLINTS_PASSWORD`, and `GLINTS_CAPTURE=off`. Dispatch acceptance alone proves nothing. Watch the run with `gh run watch <run-id> --exit-status`, with `<run-id>` from the dispatch output. A green result means the watch command exits 0. The spike job log then contains the literal `glints: credential login ok`. The log contains `glints: authenticated posts=<N>` with `N > 0`. The log shows no `BLOCKED` gate line and no `FAULTED` gate line. The spike uploads no captures artifact. Login request bodies, passwords, cookies, storage state, and tokens appear in no log, artifact, capture file, or output. Record the run URL and the log lines as spike evidence. Rotate or delete the spike credentials after the gate decision. Record secret names and timestamps only. Delete the spike workflow and script after the gate decision. Only a green spike result authorizes production wiring.

### Phase 1 Acceptance

- [ ] `npm test` exits 0. The suite includes offline `tests/login-glints.test.ts` tests. Captured test output contains no canary password string. Fake `gh` receives the canary password on stdin. Fake `gh` argv contains no canary password.
- [ ] `npm run typecheck` exits 0 with the strict flags unchanged.
- [ ] `npm run lint` exits 0.
- [ ] `npm run knip` exits 0. `npm run check-circular` exits 0. `npm run check-deps` exits 0.
- [ ] With no session secret and no credential secrets, a production probe dispatch ends with run conclusion failure under `gh run watch <run-id> --exit-status`. The preflight log line names `GLINTS_SESSION_STATE`, `GLINTS_EMAIL`, and `GLINTS_PASSWORD`.
- [ ] After research settles the login failure mapping, offline tests pin that mapping. Tests cover the chosen tag, leg status, alarm rule, retry rule, and probe exit code. No test asserts the candidate mapping in Open Questions before research settles it.
- [ ] With one credential secret removed, the watch run logs one warning that names the missing var. The watch walk runs anonymous. A `probe-glints.yml` dispatch with the same partial pair ends with run conclusion failure under `gh run watch <run-id> --exit-status`. The preflight log line names the missing secret.
- [ ] Offline tests pin precedence with a fake browser. A resolved session produces no credential login attempt.

## Recommended Approach
Phase 0 runs a disposable spike (`.github/workflows/probe-glints-login-spike.yml`, `scripts/probe-glints-login-spike.ts`) on a GitHub runner first, and only a green spike authorizes production wiring next. That wiring adds `scripts/login-glints.ts`, the `ENV_NAMES` names, 1:1 workflow mappings, probe preflight acceptance, and a hosted walk that tries session, credentials, then anonymous. A red spike stops this feature and triggers session export.

## Decisions

### Foundational intent
**Question**: What problem are you solving, and who hits it when this setup step is missing?
**Recommended**: n/a — `intent` question
**Chosen**: "i can not get many data without login" (custom answer, verbatim)
**Rationale**: The developer framing sets the probe slice: credential setup for the hosted Glints leg.

### Login shape: hosted credentials, test-first
**Question**: Passwords and session values must stay out of argv, logs, and .rpiv/artifacts/. Which shape do you pick: export a locally harvested session secret, or add hosted email/password authentication?
**Recommended**: Export session secret (Recommended) — reuses the hosted `GLINTS_SESSION_STATE` consumer at `src/config.ts:23` and `.github/workflows/watch.yml:204`, loses hands-off setup
**Chosen**: "i want to use number 2, but we need to test it first . if it works or not" (hosted email/password authentication, conditional on a test)
**Rationale**: The developer picks one-time secret setup. The test-first condition guards the unproven hosted login path.

### New secret names and hosted consumer
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4: the feature adds GLINTS_EMAIL and GLINTS_PASSWORD to ENV_NAMES (src/config.ts:23 sets the glintsSession precedent), maps them 1:1 in watch.yml:204 style and probe-glints.yml:80 style, and the hosted walk gains a credential login step because no login flow exists today. Keep this for the feature, or change it?
**Recommended**: Keep it (Recommended)
**Chosen**: Keep it (Recommended)
**Rationale**: evidence: `src/config.ts:23` + confirmed. No `GLINTS_EMAIL` or `GLINTS_PASSWORD` consumer exists today.

### Smoke gate on a hosted runner
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4: the smoke gate is a probe-glints dispatch on a GitHub runner with the two secrets set. Pass means the headless login succeeds and the walk completes with posts and no BLOCKED or FAULTED gate. Fail means the challenge or an auth wall stops the walk, and platforms.glints stays off. The current preflight at probe-glints.yml:82 requires GLINTS_SESSION_STATE, so the gate must accept the credential path too. Keep this gate, or change it?
**Recommended**: Keep it (Recommended)
**Chosen**: Keep it (Recommended)
**Rationale**: evidence: `.github/workflows/probe-glints.yml:82` + confirmed. A local pass cannot prove a runner pass.

### Password handling rules
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4: login-glints reads the password from a masked terminal prompt. The password never enters argv, .env, logs, or .rpiv/artifacts/. The script sets secrets through gh with stdin or a body file, with no shell. A missing gh login fails with exit 1 and names the remedy. Keep these rules, or change them?
**Recommended**: Keep it (Recommended)
**Chosen**: Keep it (Recommended)
**Rationale**: evidence: `scripts/login-linkedin.ts:92` (atomic secret-adjacent writes, path-only messages) + confirmed.

### Credential precedence
**Question**: Pre-resolved from codebase evidence — confirmed in Step 4: GLINTS_SESSION_STATE keeps first place when it resolves (src/watcher-acquisition.ts:172). Credential login runs only when no session resolves. With neither input, the anonymous walk runs unchanged (src/config.ts:17). Keep this precedence, or change it?
**Recommended**: Keep it (Recommended)
**Chosen**: Keep it (Recommended)
**Rationale**: evidence: `src/watcher-acquisition.ts:172` + confirmed.

### Fallback after a failed smoke gate
**Question**: If the smoke gate fails, the challenge or an auth wall stops the hosted login. What happens next? Session export is the proven pattern at scripts/login-linkedin.ts:9, and the authenticated walk already consumes a session at src/watcher-acquisition.ts:172.
**Recommended**: Session export next (Recommended)
**Chosen**: Session export next (Recommended)
**Rationale**: The intent is more data. Session export follows the proven `scripts/login-linkedin.ts:9` pattern.

### Partial credential pair
**Question**: login-glints requires both inputs at the prompt. On the hosted side, one secret alone counts as no credentials: the walk logs one warning that names the missing var and runs anonymous, the same degradable contract as src/config.ts:17. Keep this rule, or change it?
**Recommended**: Keep it (Recommended)
**Chosen**: Keep it (Recommended)
**Rationale**: evidence: `src/config.ts:17` degradable contract + confirmed.



## Open Questions
- Glints login selectors and flow. Research must identify the login URL, the email field, the password field, the submit control, and the logged-in landing signal. No login flow exists in code today.
- 2FA and account checks. Research must check mandatory 2FA, captcha, device confirmation, and lockout risk on failed attempts. Each item can block a headless hosted login.
- Cloudflare and headless behavior on GitHub runners. Research must assess IP challenge risk, headed and headless detection, and the hardened factory effect (`src/fetch-threads.ts:255`).
- Session expiry and refresh. Research must define session lifetime, refresh triggers, and re-login frequency under fresh-VM ticks. Credential login repeats per tick unless research proves a safe cache.
- Masked password input implementation. Research must specify a custom raw-mode TTY reader in `scripts/login-glints.ts`. Research must weigh echo suppression, Ctrl-C restoration, paste handling, Unicode handling, and Windows terminal behavior. No masking dependency is allowed. The no-dependency constraint in Constraints governs this item. The confirmed requirement is masked input with no value in argv, logs, or artifacts.
- Credential login failure mapping. Candidate: a new `GlintsLoginFailed` tag (rejected or transport reason), challenge reuses the blocked tag, watch maps the tag to leg status `faulted` with a value-free detail, no alarm, no same-tick anonymous retry, tick exits 0, probe exits 1 with a `LOGIN` gate line. Status: proposed, not confirmed. Evidence: `src/fetch-glints.ts:281-503` tags only BLOCKED and FAULTED today.

## Suggested Follow-ups
- Session export becomes the next feature if the phase-0 spike fails. Evidence: `scripts/login-linkedin.ts:9`, `src/watcher-acquisition.ts:172`.
- No script sets a GitHub secret today. Manual `gh secret set` text exists only in old plan artifacts, for example `.rpiv/artifacts/plans/2026-10-25_10-48-08_threads-hiring-alerts.md:2862`.

## References
- Skill input (verbatim): "in glints leg. add npm run login-glints to set the cridentials in github action secret. i will input email and password and you set in in github secret action"
- `scripts/login-linkedin.ts:9` — deleted headless credential login record; manual headed login pattern
- `scripts/login-linkedin.ts:173` — `runLoginHelper` entry and deps seam precedent
- `src/config.ts:23` — `ENV_NAMES.glintsSession` precedent
- `.github/workflows/watch.yml:204` — step-scoped Glints secret mapping
- `.github/workflows/probe-glints.yml:80` — probe secret mapping and preflight
- `src/watcher-acquisition.ts:172` — hosted session resolution point
- `src/fetch-glints.ts:176` — `sessionStatePath` dep on the authenticated path
- `src/threads-session.ts:35` — `resolveSession` degradable contract precedent
- `.rpiv/artifacts/designs/2026-12-05_20-13-17_add-glints-surface.md` — Glints surface design of record
