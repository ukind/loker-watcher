/**
 * Offline suite for the probe entry seam (F014): main(deps) returns its
 * exit code instead of exiting, so the write-before-gate order is
 * pinnable without a network, a config file, or a live
 * state/judge-ceilings.json write. Importing scripts/probe-judge.js here
 * is also the entry-guard pin — a side-effecting import would load
 * watcher.config.json and launch the live probe.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { main, type ProbeJudgeDeps } from "../scripts/probe-judge.js";
import type { WatcherConfig } from "../src/config-file.js";
import type { LlmAccount } from "../src/judge-account.js";
import type { CeilingsFile } from "../src/judge-ceilings.js";
import type { ProbeOutcome } from "../src/judge-ramp.js";

/** One account; the padded baseUrl pins the trimmed ceilings-file key. */
const ACCOUNT: LlmAccount = {
  baseUrl: " https://probe.api/v1 ",
  apiKey: "key",
  model: "model",
};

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

/** Fixed millisecond clock; probedAt must read exactly 1_700_000_000. */
const NOW_MS = 1_700_000_000_000;

/** A whole-probeAccount fake returning one scripted record per account. */
function legReturning(
  minimal: ProbeOutcome,
  ceiling: number,
): NonNullable<ProbeJudgeDeps["probeAccount"]> {
  return async (index, account) => ({
    probe: {
      position: index + 1,
      label: `account ${index + 1} (${account.baseUrl})`,
      minimal,
      bulk: { kind: "ok" },
      bulkAgain: { kind: "ok" },
      ceiling,
    },
    ceiling,
  });
}

/** Bounded macrotask flush until the fake writer has been entered. */
async function flushUntilWritten(written: CeilingsFile[]): Promise<void> {
  for (let attempt = 0; attempt < 50 && written.length === 0; attempt += 1) {
    await new Promise<void>((resolve) => {
      setImmediate(() => resolve());
    });
  }
}

describe("main — probe entry seam (F014)", () => {
  it("returns 1 without probing or writing when account resolution fails", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    let probeCalls = 0;
    let writes = 0;
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => {
        throw new Error("LLM_ACCOUNTS is required");
      },
      probeAccount: async () => {
        probeCalls += 1;
        throw new Error("unreachable");
      },
      writeCeilings: async () => {
        writes += 1;
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 1);
    assert.equal(probeCalls, 0);
    assert.equal(writes, 0);
    assert.ok(
      errors.mock.calls.some((call) =>
        call.arguments.join(" ").includes("probe: LLM_ACCOUNTS is required"),
      ),
    );
  });

  it("writes ceilings before returning 1 for a dead account — the awaited write precedes the gate", async (t) => {
    const errors = t.mock.method(console, "error", console.error.bind(console));
    t.mock.method(console, "log", console.log.bind(console));
    let releaseWrite: (() => void) | undefined;
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const written: CeilingsFile[] = [];
    let mainSettled = false;
    const pending = main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      probeAccount: legReturning({ kind: "refused", status: 401 }, 4),
      writeCeilings: async (entries) => {
        written.push(entries);
        await writeGate;
      },
      now: () => NOW_MS,
    });
    const observed = pending.then(() => {
      mainSettled = true;
    });
    await flushUntilWritten(written);
    assert.equal(written.length, 1); // the write has STARTED
    assert.equal(mainSettled, false); // main still pends on it — the gate cannot fire first
    releaseWrite?.();
    assert.equal(await pending, 1);
    await observed;
    assert.equal(mainSettled, true);
    assert.deepEqual(written[0], { "https://probe.api/v1": 4, probedAt: 1_700_000_000 });
    assert.ok(
      errors.mock.calls.some((call) => call.arguments.join(" ").includes("auth-dead: HTTP 401")),
    );
  });

  it("writes trimmed ceilings with probedAt and returns 0 when every account verifies", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const written: CeilingsFile[] = [];
    const code = await main({
      config: CONFIG,
      resolveAccounts: () => [ACCOUNT],
      probeAccount: legReturning({ kind: "ok" }, 8),
      writeCeilings: async (entries) => {
        written.push(entries);
      },
      now: () => NOW_MS,
    });
    assert.equal(code, 0);
    assert.deepEqual(written, [{ "https://probe.api/v1": 8, probedAt: 1_700_000_000 }]);
    assert.ok(
      logs.mock.calls.some((call) => call.arguments.join(" ").includes("all accounts verified")),
    );
  });
});
