/**
 * Direct suite for the judge-shared predicates (F015): allAvailabilityBlocked
 * and exhaustionRecord were previously exercised only indirectly through the
 * dispatch and exhaustion suites, so a predicate regression surfaced as a
 * nonlocal judge failure. These pins lock the mask/health semantics at the
 * seam: the blocked mask is terminal per seat, a capped seat blocks the pool
 * only once its half-open probe is spent and nothing is in flight, and the
 * exhaustion record merges ledger, blocked, and capped sources in pool order
 * with earlier sources winning per account. Fixtures ride the canonical
 * freshState (tests/judge-helpers.ts); the cap threshold comes from the
 * judge-cap leaf (Slice 2), never a local literal.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import { HARD_FAIL_TICKS_TO_CAP } from "../src/judge-cap.js";
import { allAvailabilityBlocked, exhaustionRecord } from "../src/judge-shared.js";
import { freshState } from "./judge-helpers.js";

const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k1", model: "m1" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "k2", model: "m2" },
  { id: "acct-three", baseUrl: "https://three.api/v1", apiKey: "k3", model: "m3" },
  { id: "acct-four", baseUrl: "https://four.api/v1", apiKey: "k4", model: "m4" },
];

const TWO = ACCOUNTS.slice(0, 2);

describe("allAvailabilityBlocked", () => {
  it("is false for a healthy pool with no mask and no health marks", () => {
    assert.equal(allAvailabilityBlocked(freshState(TWO)), false);
  });

  it("is true when every seat sits in the blocked mask, in-flight counts aside", () => {
    const state = freshState(
      TWO,
      new Map(),
      new Map([
        [0, "HTTP 401 — key dead"],
        [1, "HTTP 403 — key dead"],
      ]),
    );
    state.inFlight.set(0, 1);
    state.inFlight.set(1, 2);
    assert.equal(allAvailabilityBlocked(state), true);
  });

  it("is false while any uncapped seat can still progress", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is false while a capped seat has not spent its half-open probe", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is false while a capped, probed seat still has a call in flight", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.probedThisTick.add(1);
    state.inFlight.set(1, 1);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("is true when the only unblocked seat is capped, probed, and idle", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), true);
  });

  it("treats one mark below the cap threshold as uncapped", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP - 1);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), false);
  });

  it("treats a streak past the cap threshold as capped", () => {
    const state = freshState(TWO, new Map(), new Map([[0, "HTTP 401 — key dead"]]));
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP + 2);
    state.probedThisTick.add(1);
    assert.equal(allAvailabilityBlocked(state), true);
  });
});

describe("exhaustionRecord", () => {
  it("carries each hard-failed ledger cause in pool order", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.outcomeLedger.set(1, { kind: "hard-failed", reason: "HTTP 503" });
    state.outcomeLedger.set(0, { kind: "hard-failed", reason: "HTTP 500" });
    state.outcomeLedger.set(2, { kind: "ok" });
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 500" },
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 503" },
    ]);
  });

  it("names a cooling-only account with the 429 cause", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.cooldownUntil.set(2, 60_000);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 3, baseUrl: "https://three.api/v1", reason: "HTTP 429" },
    ]);
  });

  it("appends an availability-refused seat with its refusal reason verbatim", () => {
    const state = freshState(
      ACCOUNTS.slice(0, 3),
      new Map(),
      new Map([[1, "HTTP 401 — key dead"]]),
    );
    assert.deepEqual(exhaustionRecord(state), [
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 401 — key dead" },
    ]);
  });

  it("appends a capped account neither source explained", () => {
    const state = freshState(ACCOUNTS.slice(0, 3));
    state.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "capped by provider health" },
    ]);
  });

  it("merges all sources in pool order with the ledger winning per account", () => {
    const state = freshState(
      ACCOUNTS,
      new Map(),
      new Map([
        [0, "HTTP 401 — key dead"],
        [1, "HTTP 403 — key dead"],
      ]),
    );
    state.outcomeLedger.set(0, { kind: "hard-failed", reason: "HTTP 503" });
    state.healthMarks.set(0, HARD_FAIL_TICKS_TO_CAP);
    state.healthMarks.set(1, HARD_FAIL_TICKS_TO_CAP);
    state.healthMarks.set(2, HARD_FAIL_TICKS_TO_CAP + 1);
    state.cooldownUntil.set(3, 60_000);
    assert.deepEqual(exhaustionRecord(state), [
      { account: 1, baseUrl: "https://one.api/v1", reason: "HTTP 503" },
      { account: 2, baseUrl: "https://two.api/v1", reason: "HTTP 403 — key dead" },
      { account: 3, baseUrl: "https://three.api/v1", reason: "capped by provider health" },
      { account: 4, baseUrl: "https://four.api/v1", reason: "HTTP 429" },
    ]);
  });

  it("is empty when no source names any account", () => {
    assert.deepEqual(exhaustionRecord(freshState(TWO)), []);
  });
});
