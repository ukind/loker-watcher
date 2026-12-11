# AGENTS.md

Guidance for AI coding agents working in this repository.

## What this project is

loker-watcher watches Indonesian job-hunting surfaces on Threads, LinkedIn,
and Glints. Project overview, pipeline stages, state files and writers, and
the canonical command reference live in
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md); the
module map lives in
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md).
This file keeps only agent conventions that guidance does not carry.
## Commands

Canonical command reference (meaning, env needs, exit contracts):
[`.rpiv/guidance/architecture.md`](./.rpiv/guidance/architecture.md).
Operator run order for the PC and Glints legs: [`README.md`](./README.md)
(Local run). The completion gates below are the commands to run before
calling work done.
## Architecture

Pipeline entry point is `src/index.ts`: fetch surfaces, dedupe posts, drop
stale posts, drop seen posts, LLM judge, email digest, commit state. The
canonical module map and funnel-gate ordering live in
[`.rpiv/guidance/src/architecture.md`](./.rpiv/guidance/src/architecture.md);
script contracts live in
[`.rpiv/guidance/scripts/architecture.md`](./.rpiv/guidance/scripts/architecture.md),
test layout in
[`.rpiv/guidance/tests/architecture.md`](./.rpiv/guidance/tests/architecture.md),
and workflow wiring in
[`.rpiv/guidance/.github/workflows/architecture.md`](./.rpiv/guidance/.github/workflows/architecture.md).
## Conventions and non-negotiables

- Fail visible: missing or invalid config and state must exit nonzero with a
  message that names the problem. Never silently fall back to defaults.
- State writes stay atomic. A crashed run never leaves a partial state file.
- Keep the strict TypeScript flags on: `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- Node >= 22, ESM (`"type": "module"`). Prefer `node:` prefixed imports.
- No new runtime dependency without a stated need in the PR description.
- Secrets live in GitHub Actions secrets only. Never commit credentials,
  browser storage state, or `.env` files.
- Tests use `node:test` + `tsx`. Keep them offline: mock transports, temp
  state files, fixtures under `tests/fixture/`.
- Ticket-shaped references in comments are per-prefix keys:
  - `N<n>` - numbered item in the tech-debt ledger; the owning research or
    design artifact carries the full text.
  - `D<n>` - decision in the owning feature's design artifact; numbering
    restarts per design.
  - `FR-<n>` - functional requirement in the owning feature's discover
    artifact.
  - `Phase <n>` - phase in the owning feature's phased plan.
  - `F<n>` - finding or feature-item number in the owning audit or feature
    artifact; numbering restarts per artifact.
  Keep these references verbatim; the full text lives under
  `.rpiv/artifacts/`.

## Before you call it done

1. Run `npm run typecheck`.
2. Run `npm run lint`.
3. Run `npm test`.
4. Run `npm run knip`.
5. Run `npm run check-circular`.
6. Run `npm run check-deps`.
