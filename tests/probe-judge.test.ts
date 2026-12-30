/**
 * Offline suite for the optimized probe entry. main(deps) returns its exit
 * code. The suite injects state, accounts, clocks, probe results, and the
 * writer. It performs no network calls and writes no repository files.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  main,
  type ProbeAccountDeps,
  type ProbeJudgeDeps,
  parseProbeArgs,
  probeAccount,
} from "../scripts/probe-judge.js";
import type { WatcherConfig } from "../src/config-file.js";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type AccountCeilingRecord,
  accountFingerprint,
  type CeilingsDocument,
  JUDGE_CEILINGS_VERSION,
  type JudgeCeilingsFile,
  type ProbeSelection,
} from "../src/judge-ceilings.js";
import type { CeilingProbeOptions, CeilingProbeResult } from "../src/judge-ramp.js";

const ACCOUNT: LlmAccount = {
  id: "probe-acct",
  baseUrl: "https://probe.api/v1",
  apiKey: "secret-key",
  model: "model",
};
const SECOND: LlmAccount = {
  id: "second-acct",
  baseUrl: "https://second.api/v1",
  apiKey: "second-key",
  model: "second-model",
};
const NOW_MS = 1_700_000_000_000;
const NOW_SECONDS = 1_700_000_000;

const CONFIG: WatcherConfig = {
  keywords: ["frontend developer"],
  candidateTerms: [],
  negativeKeywords: [],
  surfaces: [],
  platforms: { linkedin: false, threads: true, glints: false },
  recencyHours: 48,
  reasoningEffort: "low",
  scrollRounds: 5,
  linkedinWakeMinMinutes: 60,
  linkedinWakeMaxMinutes: 60,
};

function record(
  account: LlmAccount = ACCOUNT,
  overrides: Partial<AccountCeilingRecord> = {},
): AccountCeilingRecord {
  return {
    ceiling: 4,
    probedAt: NOW_SECONDS,
    fingerprint: accountFingerprint(account),
    enabled: true,
    ...overrides,
  };
}

function envelope(accounts: Record<string, AccountCeilingRecord>): JudgeCeilingsFile {
  return { version: JUDGE_CEILINGS_VERSION, accounts };
}

function versioned(accounts: Record<string, AccountCeilingRecord>): CeilingsDocument {
  return { kind: "versioned", file: envelope(accounts) };
}

function returning(result: CeilingProbeResult): NonNullable<ProbeJudgeDeps["probeAccount"]> {
  return async () => result;
}

function capture(written: JudgeCeilingsFile[]): NonNullable<ProbeJudgeDeps["writeCeilings"]> {
  return async (file) => {
    written.push(file);
    return true;
  };
}

function selection(overrides: Partial<ProbeSelection> = {}): ProbeSelection {
  return {
    index: 0,
    account: ACCOUNT,
    reason: "stale",
    prior: record(),
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flushUntil(written: JudgeCeilingsFile[]): Promise<void> {
  for (let attempt = 0; attempt < 50 && written.length === 0; attempt += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe("CLI and eligibility contract", () => {
  it("parses force and check-only flags", () => {
    assert.deepEqual(parseProbeArgs(["--force", "--check-only"]), {
      force: true,
      eligibilityOnly: true,
    });
    assert.deepEqual(parseProbeArgs([]), { force: false, eligibilityOnly: false });
    assert.throws(() => parseProbeArgs(["--forcee"]), /unknown argument: --forcee/);
  });

  it("returns 0 from eligibility-only mode without probing or writing when fresh", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record() }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
  });

  it("returns 2 from eligibility-only mode without probing or writing when work remains", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 2);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
  });

  it("returns 1 from eligibility-only mode for a duplicate pool with work", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => ({ kind: "missing" }),
      eligibilityOnly: true,
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 4 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("duplicate account tuple"),
      ),
    );
  });
});

describe("main — selection and fresh skip", () => {
  it("returns 1 before state reads, probes, or writes when account resolution fails", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let reads = 0;
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => {
        throw new Error("LLM_ACCOUNTS is required");
      },
      readCeilings: async () => {
        reads += 1;
        return { kind: "missing" };
      },
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 1 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(reads, 0);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(errors.mock.calls.some((call) => call.arguments.join(" ").includes("LLM_ACCOUNTS")));
  });

  it("rejects invalid prior state before probing or writing", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let probes = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "invalid", error: new Error("damaged envelope") }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 1 };
      },
      writeCeilings: async () => {
        writes += 1;
        return true;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) => call.arguments.join(" ").includes("damaged envelope")),
    );
  });

  it("makes zero probe calls and zero writes when every record is fresh", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const prior = record();
    const written: JudgeCeilingsFile[] = [];
    let probes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(probes, 0);
    assert.equal(written.length, 0);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("selected 0 account(s)")));
    assert.ok(lines.some((line) => line.includes("skipped 1 account(s): fresh=1")));
    assert.ok(lines.some((line) => line.includes("no state write")));
  });

  it("selects missing accounts and writes a complete versioned envelope", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason]),
      [[0, "missing"]],
    );
    assert.deepEqual(written, [
      envelope({
        [ACCOUNT.id]: {
          ceiling: 8,
          probedAt: NOW_SECONDS,
          fingerprint: accountFingerprint(ACCOUNT),
          enabled: true,
        },
      }),
    ]);
  });

  it("stamps successful records at measurement completion", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let clock = NOW_MS - 5_000;
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async () => {
        clock = NOW_MS;
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => clock,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.probedAt, NOW_SECONDS);
  });

  it("selects every legacy account exactly once and warm-starts from its ceiling", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { "  probe-acct  ": 4, [SECOND.id]: 2 },
        probedAt: NOW_SECONDS - 1_000,
      }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: current.index + 2 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason, item.prior]),
      [
        [
          0,
          "forced",
          {
            ceiling: 4,
            probedAt: NOW_SECONDS - 1_000,
            fingerprint: "0".repeat(64),
            enabled: true,
          },
        ],
        [
          1,
          "forced",
          {
            ceiling: 2,
            probedAt: NOW_SECONDS - 1_000,
            fingerprint: "0".repeat(64),
            enabled: true,
          },
        ],
      ],
    );
    assert.equal(written[0]?.version, JUDGE_CEILINGS_VERSION);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("legacy flat state detected")));
  });

  it("preserves fresh records, selects mixed reasons, and prunes removed accounts", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const changed: LlmAccount = { ...SECOND, id: "changed" };
    const disabled: LlmAccount = { ...SECOND, id: "disabled", apiKey: "disabled-key" };
    const stale: LlmAccount = { ...SECOND, id: "stale", apiKey: "stale-key" };
    const fresh: LlmAccount = { ...SECOND, id: "fresh", apiKey: "fresh-key" };
    const missing: LlmAccount = { ...SECOND, id: "missing", apiKey: "missing-key" };
    const accounts = [ACCOUNT, changed, disabled, stale, fresh, missing];
    const freshRecord = record(ACCOUNT);
    const freshSecondRecord = record(fresh);
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => accounts,
      readCeilings: async () =>
        versioned({
          [ACCOUNT.id]: freshRecord,
          [changed.id]: record(changed, { fingerprint: "b".repeat(64) }),
          [disabled.id]: record(disabled, { ceiling: 0, probedAt: 0, enabled: false }),
          [stale.id]: record(stale, { probedAt: NOW_SECONDS - 86_401 }),
          [fresh.id]: freshSecondRecord,
          removed: record(SECOND, { ceiling: 16 }),
        }),
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: current.index + 2 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(
      seen.map((item) => [item.index, item.reason]),
      [
        [1, "changed"],
        [2, "disabled"],
        [3, "stale"],
        [5, "missing"],
      ],
    );
    assert.equal(written[0]?.accounts[ACCOUNT.id], freshRecord);
    assert.equal(written[0]?.accounts[fresh.id], freshSecondRecord);
    assert.equal(Object.hasOwn(written[0]?.accounts ?? {}, "removed"), false);
    assert.deepEqual(
      Object.keys(written[0]?.accounts ?? {}),
      accounts.map((item) => item.id),
    );
    assert.equal(written[0]?.accounts[changed.id]?.ceiling, 3);
    assert.equal(written[0]?.accounts[disabled.id]?.enabled, true);
    assert.equal(written[0]?.accounts[stale.id]?.probedAt, NOW_SECONDS);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("selected 4 account(s)")));
    assert.ok(lines.some((line) => line.includes("skipped 2 account(s): fresh=2")));
    assert.ok(lines.some((line) => line.includes("reused=0 disabled=0 failed=0")));
  });

  it("force-selects fresh accounts and replaces their records", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const seen: ProbeSelection[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record() }),
      force: true,
      probeAccount: async (current) => {
        seen.push(current);
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(seen[0]?.reason, "forced");
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.ceiling, 8);
  });

  it("fails an all-fresh duplicate pool without probing or writing", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    const written: JudgeCeilingsFile[] = [];
    let probes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => versioned({ [ACCOUNT.id]: record(), [twin.id]: record(twin) }),
      probeAccount: async () => {
        probes += 1;
        return { kind: "ok", ceiling: 4 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probes, 0);
    assert.equal(written.length, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("duplicate account tuple"),
      ),
    );
  });
});

describe("main — outcome persistence", () => {
  it("reuses the whole enabled prior record after a timeout without refreshing it", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const prior = record(ACCOUNT, { ceiling: 8, probedAt: NOW_SECONDS - 86_401 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("reused=1")));
  });

  it("reuses a synthesized legacy record after timeout without refreshing it", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const prior: AccountCeilingRecord = {
      ceiling: 4,
      probedAt: NOW_SECONDS - 1_000,
      fingerprint: "0".repeat(64),
      enabled: true,
    };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { [ACCOUNT.id]: 4 },
        probedAt: NOW_SECONDS - 1_000,
      }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("uses migration time for a zero legacy timestamp and keeps a valid envelope", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({
        kind: "legacy",
        entries: { [ACCOUNT.id]: 4 },
        probedAt: 0,
      }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 4,
      probedAt: NOW_SECONDS,
      fingerprint: "0".repeat(64),
      enabled: true,
    });
  });

  it("reuses a disabled prior record after timeout but still fails the run", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { ceiling: 0, probedAt: 0, enabled: false });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("reuses a changed-fingerprint prior record after timeout without refreshing it", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const prior = record(ACCOUNT, { fingerprint: "b".repeat(64), ceiling: 8 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(written[0]?.accounts[ACCOUNT.id], prior);
  });

  it("disables an unmeasured account after a timeout without prior success", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "timeout" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("saves healthy results and disables a hard-failed account before exit 1", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) =>
        current.account.id === ACCOUNT.id
          ? { kind: "ok", ceiling: 8 }
          : { kind: "failed", message: "socket dropped" },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.ceiling, 8);
    assert.deepEqual(written[0]?.accounts[SECOND.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(SECOND),
      enabled: false,
    });
  });

  it("redacts account values from failure logs", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [secretAccount],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({
        kind: "failed",
        message: "socket https://secret.api/v1 key secret-key model secret-model Bearer secret-key",
      }),
      writeCeilings: async () => true,
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    const text = [...logs.mock.calls, ...errors.mock.calls]
      .map((call) => call.arguments.join(" "))
      .join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("keeps a same-fingerprint measurement when a hard failure disables the account", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { ceiling: 8, probedAt: NOW_SECONDS - 100 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      force: true,
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 8,
      probedAt: NOW_SECONDS - 100,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("clears a changed-fingerprint measurement when a hard failure disables the account", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const prior = record(ACCOUNT, { fingerprint: "b".repeat(64), ceiling: 8 });
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => versioned({ [ACCOUNT.id]: prior }),
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.deepEqual(written[0]?.accounts[ACCOUNT.id], {
      ceiling: 0,
      probedAt: 0,
      fingerprint: accountFingerprint(ACCOUNT),
      enabled: false,
    });
  });

  it("contains a crashed account and still saves its healthy peer", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, SECOND],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: async (current) => {
        if (current.account.id === SECOND.id) throw new Error("probe crashed");
        return { kind: "ok", ceiling: 8 };
      },
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[SECOND.id]?.enabled, false);
  });

  it("awaits the complete write before returning a nonzero account-health result", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    t.mock.method(console, "error", console.error.bind(console));
    const gate = deferred<void>();
    const written: JudgeCeilingsFile[] = [];
    let settled = false;
    const pending = main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "failed", message: "socket dropped" }),
      writeCeilings: async (file) => {
        written.push(file);
        await gate.promise;
        return true;
      },
      now: () => NOW_MS,
    }).then((code) => {
      settled = true;
      return code;
    });
    await flushUntil(written);
    assert.equal(written.length, 1);
    assert.equal(settled, false);
    gate.resolve();
    assert.equal(await pending, 1);
    assert.equal(settled, true);
  });

  it("fails duplicate tuples after the write without disabling healthy accounts", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const errors = t.mock.method(console, "error", console.error.bind(console));
    const twin: LlmAccount = { ...ACCOUNT, id: "twin" };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT, twin],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 4 }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(written.length, 1);
    assert.equal(written[0]?.accounts[ACCOUNT.id]?.enabled, true);
    assert.equal(written[0]?.accounts[twin.id]?.enabled, true);
    const lines = errors.mock.calls.map((call) => call.arguments.join(" "));
    const duplicate = lines.find((line) => line.includes("duplicate account tuple"));
    assert.ok(duplicate !== undefined);
    assert.match(duplicate, /account 1 \[probe-acct\]/);
    assert.match(duplicate, /account 2 \[twin\]/);
    assert.ok(!JSON.stringify(lines).includes(ACCOUNT.apiKey));
  });

  it("keeps a hostile __proto__ id as an own key in the written envelope", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const hostile: LlmAccount = { ...ACCOUNT, id: "__proto__", apiKey: "hostile-key" };
    const written: JudgeCeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [hostile],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 7 }),
      writeCeilings: capture(written),
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    const protoKey = "__proto__";
    assert.ok(Object.hasOwn(written[0]?.accounts ?? {}, protoKey));
    assert.equal(written[0]?.accounts[protoKey]?.ceiling, 7);
    const serialized = JSON.stringify(written);
    assert.ok(!serialized.includes(hostile.apiKey));
    assert.ok(!serialized.includes(hostile.baseUrl));
    assert.ok(!serialized.includes(hostile.model));
    const logText = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(logText.includes("account 1 [__proto__]"));
    assert.ok(!logText.includes(hostile.apiKey));
    assert.ok(!logText.includes(hostile.baseUrl));
    assert.ok(!logText.includes(hostile.model));
  });

  it("reports a no-op writer result without claiming a state write", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      readCeilings: async () => ({ kind: "missing" }),
      probeAccount: returning({ kind: "ok", ceiling: 4 }),
      writeCeilings: async () => false,
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.includes("no state write; reused=0 disabled=0 failed=0")));
  });
});

describe("probeAccount — preflight and warm handoff", () => {
  it("returns timeout on the first preflight timeout and fires no later leg", async () => {
    let calls = 0;
    let rampCalls = 0;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => {
      calls += 1;
      return { kind: "timeout" };
    };
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "timeout" });
    assert.equal(calls, 1);
    assert.equal(rampCalls, 0);
  });

  it("continues after an ordinary refusal and passes the prior ceiling to the ramp", async () => {
    let calls = 0;
    let captured: CeilingProbeOptions | undefined;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => {
      calls += 1;
      if (calls === 1) return { kind: "refused", status: 429 };
      return { kind: "ok" };
    };
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async (
      _payload,
      _account,
      _label,
      options,
    ) => {
      captured = options;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "ok", ceiling: 8 });
    assert.equal(calls, 3);
    assert.deepEqual(captured, { priorCeiling: 4 });
  });

  it("passes undefined to the ramp when the prior ceiling is missing or zero", async () => {
    for (const prior of [undefined, record(ACCOUNT, { ceiling: 0, probedAt: 0, enabled: false })]) {
      let captured: CeilingProbeOptions | undefined;
      const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => ({ kind: "ok" });
      const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async (
        _payload,
        _account,
        _label,
        options,
      ) => {
        captured = options;
        return { kind: "ok", ceiling: 2 };
      };
      await probeAccount(selection({ prior }), CONFIG, { fetchProbe, findCeiling });
      assert.deepEqual(captured, { priorCeiling: undefined });
    }
  });

  it("sanitizes upstream fetch errors before probeFetch logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const fetchImpl: typeof fetch = async () => {
      throw new Error("socket https://secret.api/v1 key secret-key model secret-model");
    };
    let rampCalls = 0;
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl, findCeiling },
    );
    assert.equal(result.kind, "failed");
    assert.equal(rampCalls, 0);
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("sanitizes default ramp fetch errors before Slice 2 logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      if (calls <= 3) {
        return new Response(JSON.stringify({ choices: [{}] }), { status: 200 });
      }
      throw new Error("ramp https://secret.api/v1 key secret-key model secret-model");
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.equal(result.kind, "failed");
    assert.ok(calls >= 4);
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("sanitizes response-text failures before Slice 2 logs them", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const response = new Response("{}", { status: 200 });
    Object.defineProperty(response, "text", {
      configurable: true,
      value: async () => {
        throw new Error("body https://secret.api/v1 key secret-key model secret-model");
      },
    });
    const fetchImpl: typeof fetch = async () => response;
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.equal(result.kind, "failed");
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
    assert.ok(text.includes("[REDACTED]"));
  });

  it("preserves TimeoutError while redacting its message", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const secretAccount: LlmAccount = {
      ...ACCOUNT,
      baseUrl: "https://secret.api/v1",
      apiKey: "secret-key",
      model: "secret-model",
    };
    const fetchImpl: typeof fetch = async () => {
      throw new DOMException("timed out https://secret.api/v1", "TimeoutError");
    };
    const result = await probeAccount(
      selection({ account: secretAccount, prior: record(secretAccount) }),
      CONFIG,
      { fetchImpl },
    );
    assert.deepEqual(result, { kind: "timeout" });
    const text = logs.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.ok(!text.includes(secretAccount.baseUrl));
    assert.ok(!text.includes(secretAccount.apiKey));
    assert.ok(!text.includes(secretAccount.model));
  });

  it("returns a hard failure for an auth refusal and fires no ramp", async () => {
    let rampCalls = 0;
    const fetchProbe: NonNullable<ProbeAccountDeps["fetchProbe"]> = async () => ({
      kind: "refused",
      status: 401,
    });
    const findCeiling: NonNullable<ProbeAccountDeps["findCeiling"]> = async () => {
      rampCalls += 1;
      return { kind: "ok", ceiling: 8 };
    };
    const result = await probeAccount(selection(), CONFIG, { fetchProbe, findCeiling });
    assert.deepEqual(result, { kind: "failed", message: "minimal call: auth-dead HTTP 401" });
    assert.equal(rampCalls, 0);
  });
});
