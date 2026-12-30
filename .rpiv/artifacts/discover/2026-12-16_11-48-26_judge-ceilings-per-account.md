---
date: 2026-12-16T11:48:26+0700
author: Yogiswara Utama
commit: 114326c0
branch: main
repository: loker-watcher
topic: "Per-account judge ceilings"
tags: [intent, frd, judge-ceilings, probe-judge]
status: ready
last_updated: 2026-12-16T11:48:26+0700
last_updated_by: Yogiswara Utama
---

# FRD: Per-account judge ceilings

## Summary
The probe must commit one ceiling for each distinct LLM account. The watch run must apply that ceiling to that account only. The file keeps one probedAt stamp for the freshness gate.

## Problem & Intent
The operator hits this problem. The operator answered: "Operator (me)".

The operator words describe the fault: "its not correct. i have 7 accounts."

The settings list 7 account entries. The ceilings file from the proof run holds 3 account keys plus probedAt. The proof run measured 7 accounts. The file kept only the last ceiling for each baseUrl.

| Seat | baseUrl | model | apiKey relation |
|---|---|---|---|
| 1 | https://openrouter.ai/api/v1 | nvidia/nemotron-3.5-super-vl:free | unique entry |
| 2 | https://api.z.ai/api/coding/paas/v4 | glm-5.3-flash | key A |
| 3 | https://api.z.ai/api/coding/paas/v4 | glm-5.3-flash | key B, different from key A |
| 4 | https://api.surplusintelligence.ai/v1 | deepseek-v4.1-flash-1017 | one shared key |
| 5 | https://api.surplusintelligence.ai/v1 | deepseek-v4.1-flash | one shared key |
| 6 | https://api.surplusintelligence.ai/v1 | gpt-6.2-sol | one shared key |
| 7 | https://api.surplusintelligence.ai/v1 | glm-5.3-flash | one shared key |

As a result, seats 4 to 7 share one ceiling. Seats 2 and 3 share one ceiling. The sum of ceilings then sets a pool width from wrong per-seat caps. No key value from the settings appears in this document.

Code evidence shows the same collapse. scripts/probe-judge.ts:235-238 writes one entry per trimmed baseUrl, last write wins. src/judge-ceilings.ts:57-84 resolves one ceiling per trimmed baseUrl. src/config.ts:100-109 documents the flat baseUrl map shape.

## Goals
- One committed ceiling for each distinct account in LLM_ACCOUNTS.
- Operator words for the count rule: "depends on how many account added . for that case 7 accounts".
- For the current secret, 7 accounts give 7 ceilings.
- The watch run applies each ceiling to its own account seat only.
- The probedAt freshness gate keeps the same file key and read.

## Non-Goals
- No raw apiKey in state/judge-ceilings.json, in logs, or in warnings.
- No ceiling values in the secret. The secret holds identity and credentials only.
- No change to the probe ramp, ramp levels, or measurement sequence. The probe already measures each seat.
- No change to rotation, cooldown, ceiling waits, or park policy in the watch run.
- No repair of secret values. The operator owns each LLM_ACCOUNTS entry.

## Functional Requirements
1. The probe must write one entry for each distinct account identity.
2. Each LLM_ACCOUNTS entry must carry one required non-empty id string.
3. parseLlmAccounts must reject a missing, blank, or duplicate id with an error naming LLM_ACCOUNTS and the entry index.
4. The committed file must hold one id key per account plus probedAt and no raw apiKey value.
5. The reader must resolve each account seat by its account id.
6. A missing or unusable entry must floor that seat at ceiling 1 with one warning.
7. That warning must name account id, account index, baseUrl, and model. It must not name the apiKey.
8. Old baseUrl keys must not match an id key. No fallback applies.
9. The probe must exit 1 and name the duplicate when two entries share baseUrl, model, and apiKey.
10. The probe log must state the distinct id count written, excluding probedAt.
11. The top-level probedAt key must keep epoch seconds for the freshness gate.

## Non-Functional Requirements
- **Performance**: No specific constraint. The probe already measures each seat in parallel. Id lookup adds no network or ramp work.
- **Security**: No raw apiKey enters the file, logs, warnings, or error text. The id is a plain label with no credential material. The operator adds each id to the secret entry.
- **UX / Accessibility**: Probe lines and warning lines identify the seat by id, index, baseUrl, and model in plain text.
- **Reliability**: An absent, unreadable, non-object, or malformed ceilings file floors seats at 1. The reader never fails a run.

## Constraints & Assumptions
- src/judge-ceilings.ts:33 keeps the Record<string, number> file type. Only key derivation changes.
- src/judge-account.ts:11-15 gains a required id field beside baseUrl, apiKey, and model. src/judge.ts:68 parseLlmAccounts must validate id.
- .github/workflows/watch.yml:63-67 reads probedAt with jq from the same top-level key. The file must keep that key.
- scripts/probe-judge.ts:257 writes the whole file live-only before the dead gate. Duplicate check placement must keep that order for live readings.
- Repo rules apply: Node >= 22, ESM, strict TypeScript, node: imports, no new runtime dependency.
- Assumption: the operator assigns one stable unique id to each secret entry. Research must verify id naming rules and length limits.
- Assumption: an exact tuple duplicate in the secret is operator error. D8 encodes that assumption.

## Acceptance Criteria
- [ ] `npm test` exits 0 with updated tests/judge-ceilings.test.ts and tests/probe-judge.test.ts.
- [ ] A seven-seat fixture with fake ids and the current tuple pattern resolves seats 0 to 6 with seven distinct ceilings and zero warnings.
- [ ] An old-format fixture with baseUrl keys only resolves every seat at ceiling 1 with one warning per seat.
- [ ] A duplicate-tuple fixture makes the probe return exit 1 and name the duplicate identity. Missing, blank, and duplicate id fixtures make parseLlmAccounts throw with LLM_ACCOUNTS[i].id in the message.
- [ ] A written fixture file contains no fake apiKey substring and contains probedAt.
- [ ] Reordering the secret entries leaves each id with its own ceiling.
- [ ] `jq -r '.probedAt // 0' state/judge-ceilings.json` prints epoch seconds for the committed file.
- [ ] `npm run typecheck && npm run lint && npm test && npm run knip && npm run check-circular && npm run check-deps` exits 0.
- [ ] The next green Actions probe job log shows one summary per account. The log then states the committed count for the current secret, 7.

## Recommended Approach
Add a required id field to LlmAccount in src/judge-account.ts and validate id in parseLlmAccounts at src/judge.ts:68. The probe writes one entry per id and the reader resolves by id, with the Record<string, number> plus probedAt file shape unchanged.

## Decisions

### D1 — Collapse point is the bug
**Question**: From the probe: the probe writes one ceiling per baseUrl and the last account wins (scripts/probe-judge.ts:235-238). The reader matches by baseUrl (src/judge-ceilings.ts:57-84). Keep this as the bug to fix?
**Recommended**: Keep (Recommended)
**Chosen**: Keep (Recommended)
**Rationale**: evidence: scripts/probe-judge.ts:235-238 + src/judge-ceilings.ts:57-84 + confirmed

### D2 — Missing ceiling floors at 1
**Question**: From the probe: a missing ceiling floors the account at 1 with one warning (src/judge-ceilings.ts:93-122). The file never fails a run. Keep that rule?
**Recommended**: Keep (Recommended)
**Chosen**: Keep (Recommended)
**Rationale**: evidence: src/judge-ceilings.ts:93-122 + confirmed

### D3 — No raw apiKey in committed file
**Question**: From the probe: state/judge-ceilings.json is committed to git in public. Keep this rule: no raw apiKey goes in that file?
**Recommended**: Keep (Recommended)
**Chosen**: Keep (Recommended)
**Rationale**: evidence: src/config.ts:97-109 single-writer committed file + confirmed

### D4 — Account fields limit
**Question**: From the probe: an account has only baseUrl, apiKey, and model (src/judge-account.ts:11-15). No name or id field exists. Keep that limit for this work?
**Recommended**: Keep (Recommended)
**Chosen**: "idk"
**Rationale**: Deferred at Step 4. D6 resolves the deferral with a required id field.

### D5 — Ceiling count follows account count
**Question**: What must the fix guarantee for your 7 accounts? Today the probe keeps one ceiling per baseUrl (scripts/probe-judge.ts:238).
**Recommended**: 7 ceilings (Recommended)
**Chosen**: "depends on how many account added . for that case 7 accounts"
**Rationale**: N distinct accounts give N ceilings. The current secret holds 7 distinct tuples.

### D6 — Fingerprint identity
**Question**: How should the probe and the watch run tell your accounts apart? Today both use baseUrl only (scripts/probe-judge.ts:238, src/judge-ceilings.ts:57-84).
**Recommended**: Fingerprint key (Recommended), superseded in the rationale below
**Chosen**: "idk. use best practice approach"
**Rationale**: Best-practice review rejected an apiKey hash in public git as a credential verifier. A stable required id gives stable identity after secret reorder with no credential material. Evidence: src/judge.ts:68 parser validation point.

### D7 — Old file gets no fallback
**Question**: The old ceilings file uses baseUrl keys. Until the next probe writes id keys, what does the watch run do?
**Recommended**: No fallback (Recommended)
**Chosen**: No fallback (Recommended)
**Rationale**: The next probe replaces the whole file (scripts/probe-judge.ts:257). Fallback would restore silent twin sharing.

### D8 — Exact duplicate fails the probe
**Question**: What if the secret lists the exact same account twice (same baseUrl, apiKey, and model)?
**Recommended**: One ceiling + warn (Recommended)
**Chosen**: Fail the probe
**Rationale**: An exact duplicate is secret authoring error. Exit 1 with the named duplicate makes the error visible. Duplicate id values fail earlier in parseLlmAccounts (src/judge.ts:68).

### D9 — Warning names id, index, and model
**Question**: A missing-ceiling warning must name the account. Today it names baseUrl only (src/judge-ceilings.ts:57-84). That cannot tell your surplus twins apart.
**Recommended**: Index + model (Recommended)
**Chosen**: Index + model (Recommended), plus id per D6
**Rationale**: BaseUrl alone cannot distinguish surplus seats 4 to 7. The id names the exact seat. Evidence: src/judge-ceilings.ts:57-84 + confirmed.

## Open Questions
- None open. The D4 deferral was resolved by the D6 shape decision. No field addition enters scope.

## Suggested Follow-ups
- Proof run seat 7 returned HTTP 404 on minimal, bulk, bulkAgain, and ramp legs. That seat committed ceiling 1. The operator must verify the secret model value for seat 7. Code cannot repair a secret entry.
- Local state/judge-ceilings.json at commit 114326c0 holds a nube-api key and openrouter ceiling 1. The proof-run file quoted by the operator holds openrouter 32 and no nube-api key.

## References
- Operator input, 2026-12-16: 7 settings entries and a 3-key ceilings quote. Key values omitted from this FRD.
- Proof run: https://github.com/ukind/loker-watcher/actions/runs/49719973502/job/153160921810 (probe job, success conclusion)
- src/judge-ceilings.ts:33, src/judge-ceilings.ts:57-84, src/judge-ceilings.ts:93-122
- scripts/probe-judge.ts:166-168, scripts/probe-judge.ts:235-259
- src/judge-account.ts:11-15
- src/judge.ts:68 (parseLlmAccounts validation point)
- src/config.ts:97-109
- .github/workflows/watch.yml:63-67
- tests/judge-ceilings.test.ts (current twin-share pin, must change)
- Prior FRD: .rpiv/artifacts/discover/2026-11-06_09-41-50_llm-account-spread-judge.md (baseUrl key origin)
