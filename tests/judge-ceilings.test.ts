import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type CeilingsFile,
  loadAccountCeilings,
  resolveCeilings,
  writeCeilingsAtomic,
} from "../src/judge-ceilings.js";

/** Two accounts with distinct hosts and ids — the missing-entry case needs one. */
const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
  { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
];

describe("resolveCeilings", () => {
  it("maps each account's committed ceiling by index", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, {
      "acct-one": 4,
      "acct-two": 2,
    });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors a missing account at ceiling 1 with exactly one warning naming id, index, baseUrl, and model", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, { "acct-one": 4 });
    assert.equal(ceilings.get(0), 4);
    assert.equal(ceilings.get(1), 1);
    assert.equal(warnings.length, 1);
    assert.match(
      warnings[0] ?? "",
      /no usable ceiling for account 2 \[acct-two\] \(https:\/\/account-two\.api\/v1, model model-2\)/,
    );
    assert.doesNotMatch(warnings[0] ?? "", /key-2/); // never the apiKey
  });

  it("treats an undefined file as every account missing", () => {
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, undefined);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2);
  });

  it("treats zero, fractional, and non-numeric entries as missing", () => {
    const parsed = {
      "acct-one": 0,
      "acct-two": "4",
    } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2);
  });

  it("treats a fractional ceiling as missing", () => {
    const parsed = { "acct-one": 2.5 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.equal(ceilings.get(0), 1);
    assert.equal(warnings.length, 2); // acct-one floors; acct-two was never present
  });

  it("resolves twins on one baseUrl to DISTINCT ceilings by id — the old collapse is reversed", () => {
    const twins: LlmAccount[] = [
      { id: "twin-a", baseUrl: "https://twin.api/v1", apiKey: "key-a", model: "model-a" },
      { id: "twin-b", baseUrl: "https://twin.api/v1", apiKey: "key-b", model: "model-b" },
    ];
    const { ceilings, warnings } = resolveCeilings(twins, { "twin-a": 2, "twin-b": 8 });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 2],
        [1, 8],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("resolves seven seats on the FRD tuple pattern to seven distinct ceilings and zero warnings", () => {
    const pool: LlmAccount[] = [
      {
        id: "openrouter-main",
        baseUrl: "https://openrouter.ai/api/v1",
        apiKey: "k1",
        model: "nemotron",
      },
      {
        id: "zai-key-a",
        baseUrl: "https://api.z.ai/api/coding/paas/v4",
        apiKey: "ka",
        model: "glm-5.3-flash",
      },
      {
        id: "zai-key-b",
        baseUrl: "https://api.z.ai/api/coding/paas/v4",
        apiKey: "kb",
        model: "glm-5.3-flash",
      },
      {
        id: "surplus-ds-1017",
        baseUrl: "https://api.surplusintelligence.ai/v1",
        apiKey: "ks",
        model: "deepseek-v4.1-flash-1017",
      },
      {
        id: "surplus-ds",
        baseUrl: "https://api.surplusintelligence.ai/v1",
        apiKey: "ks",
        model: "deepseek-v4.1-flash",
      },
      {
        id: "surplus-gpt62",
        baseUrl: "https://api.surplusintelligence.ai/v1",
        apiKey: "ks",
        model: "gpt-6.2-sol",
      },
      {
        id: "surplus-glm53",
        baseUrl: "https://api.surplusintelligence.ai/v1",
        apiKey: "ks",
        model: "glm-5.3-flash",
      },
    ];
    const file: CeilingsFile = {
      "openrouter-main": 32,
      "zai-key-a": 8,
      "zai-key-b": 6,
      "surplus-ds-1017": 16,
      "surplus-ds": 12,
      "surplus-gpt62": 4,
      "surplus-glm53": 2,
      probedAt: 1765860000,
    };
    const { ceilings, warnings } = resolveCeilings(pool, file);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 32],
        [1, 8],
        [2, 6],
        [3, 16],
        [4, 12],
        [5, 4],
        [6, 2],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("keeps each id's ceiling when the secret order changes (reorder stability)", () => {
    const reordered: LlmAccount[] = [
      { id: "acct-two", baseUrl: "https://account-two.api/v1", apiKey: "key-2", model: "model-2" },
      { id: "acct-one", baseUrl: "https://account-one.api/v1", apiKey: "key-1", model: "model-1" },
    ];
    const { ceilings, warnings } = resolveCeilings(reordered, { "acct-one": 4, "acct-two": 2 });
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 2], // acct-two now sits at index 0 and keeps its own ceiling
        [1, 4],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors every seat when the file still carries old baseUrl keys (no fallback)", () => {
    const oldFormat: CeilingsFile = {
      "https://account-one.api/v1": 4,
      "https://account-two.api/v1": 2,
    };
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, oldFormat);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.equal(warnings.length, 2); // exactly one warning per seat
  });

  it("matches keys after trimming on both sides", () => {
    const parsed = { " acct-one ": 4 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.equal(ceilings.get(0), 4);
    assert.deepEqual(
      warnings.filter((warning) => warning.includes("acct-one")),
      [],
    );
  });

  it("ignores the probedAt freshness key - only account keys resolve", () => {
    const parsed = {
      "acct-one": 8,
      "acct-two": 4,
      probedAt: 1730000000,
    };
    const { ceilings, warnings } = resolveCeilings(ACCOUNTS, parsed);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 8],
        [1, 4],
      ],
    );
    assert.deepEqual(warnings, []);
  });

  it("floors a hand-built id 'probedAt' at 1 — defense in depth behind the parser reserve", () => {
    const hostile: LlmAccount[] = [
      { id: "probedAt", baseUrl: "https://a.api/v1", apiKey: "k", model: "m" },
    ];
    const parsed = { probedAt: 9 } as unknown as CeilingsFile;
    const { ceilings, warnings } = resolveCeilings(hostile, parsed);
    assert.deepEqual([...ceilings.entries()], [[0, 1]]);
    assert.equal(warnings.length, 1);
  });

  it("resolves an account whose id is '__proto__' from a computed own key", () => {
    const hostile: LlmAccount[] = [
      { id: "__proto__", baseUrl: "https://a.api/v1", apiKey: "k", model: "m" },
    ];
    const parsed: CeilingsFile = { ["__proto__"]: 3 };
    const { ceilings, warnings } = resolveCeilings(hostile, parsed);
    assert.deepEqual([...ceilings.entries()], [[0, 3]]);
    assert.deepEqual(warnings, []);
  });
});

describe("writeCeilingsAtomic + loadAccountCeilings", () => {
  let dir: string | undefined;
  after(async () => {
    if (dir !== undefined) await rm(dir, { recursive: true, force: true });
  });

  /** Lazy temp dir, one per suite (tests/state.test.ts idiom). */
  const path = async (name: string): Promise<string> => {
    dir ??= await mkdtemp(join(tmpdir(), "lw-judge-ceilings-"));
    return join(dir, name);
  };

  it("round-trips: write then load resolves the committed ceilings", async () => {
    const target = await path("round-trip.json");
    await writeCeilingsAtomic({ "acct-one": 4, "acct-two": 2 }, target);
    const stored = JSON.parse(await readFile(target, "utf8")) as CeilingsFile;
    assert.deepEqual(stored, { "acct-one": 4, "acct-two": 2 });
    assert.deepEqual(
      [...(await loadAccountCeilings(ACCOUNTS, target)).entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
  });

  it("an absent file floors every account at ceiling 1 — quiet, no reason warn", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const ceilings = await loadAccountCeilings(ACCOUNTS, await path("absent.json"));
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 2); // one floor warning per account, no file-reason line
    assert.match(lines[0] ?? "", /no usable ceiling for account 1 \[acct-one\]/);
  });

  it("a malformed file degrades to ceiling 1 with a reason warning", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("malformed.json");
    await writeFile(target, "{not json", "utf8");
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.match(lines[0] ?? "", /unreadable/);
    assert.equal(lines.length, 3); // reason + one floor warning per account
  });

  it("a non-object file (an array) degrades to ceiling 1", async () => {
    const target = await path("array.json");
    await writeFile(target, "[1, 2]", "utf8");
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.deepEqual(
      [...ceilings.entries()],
      [
        [0, 1],
        [1, 1],
      ],
    );
  });

  it("prints exactly one warning per missing account when the file carries only some", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("partial.json");
    await writeCeilingsAtomic({ "acct-one": 4 }, target);
    const ceilings = await loadAccountCeilings(ACCOUNTS, target);
    assert.equal(ceilings.get(0), 4);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    const floors = lines.filter((line) => line.includes("no usable ceiling"));
    assert.equal(floors.length, 1);
    assert.match(floors[0] ?? "", /account 2 \[acct-two\]/);
  });

  it("a failed write names the target", async () => {
    const blocker = await path("blocker");
    await writeFile(blocker, "occupies the directory slot", "utf8");
    await assert.rejects(
      () => writeCeilingsAtomic({ "acct-one": 1 }, join(blocker, "ceilings.json")),
      (error: unknown) => {
        assert.match((error as Error).message, /^ceilings: atomic write failed for /);
        return true;
      },
    );
  });

  it("removes the temp file and names the target when rename fails", async () => {
    const target = await path("rename-target-is-a-directory");
    await mkdir(target); // a directory at the target path forces rename to fail

    await assert.rejects(
      () => writeCeilingsAtomic({ "acct-one": 1 }, target),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^ceilings: atomic write failed for /);
        assert.ok(error.message.includes("rename-target-is-a-directory"));
        return true;
      },
    );
    const leftovers = (await readdir(dirname(target))).filter((name) => name.endsWith(".tmp"));
    assert.deepEqual(leftovers, []); // cleanup ran — no orphan temp file
  });

  it("writeCeilingsAtomic round-trips a file that carries probedAt", async () => {
    const target = await path("ceilings-probed-at.json");
    await writeCeilingsAtomic({ "acct-one": 8, probedAt: 1730000000 }, target);
    const back = JSON.parse(await readFile(target, "utf8")) as Record<string, number>;
    assert.equal(back.probedAt, 1730000000);
    assert.equal(back["acct-one"], 8);
  });
});
