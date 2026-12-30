import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { LlmAccount } from "../src/judge-account.js";
import {
  type AccountCeilingRecord,
  accountFingerprint,
  type CeilingsFile,
  flushCeilingsIfChanged,
  JUDGE_CEILINGS_VERSION,
  type JudgeCeilingsFile,
  loadAccountCeilings,
  loadWatcherAdmission,
  parseCeilingsDocument,
  probeSelectionReason,
  readCeilingsDocument,
  resolveCeilings,
  resolveWatcherAdmission,
  selectProbeAccounts,
  writeCeilingsAtomic,
  writeCeilingsEnvelopeAtomic,
} from "../src/judge-ceilings.js";

const ACCOUNTS: LlmAccount[] = [
  { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "key-one", model: "model-one" },
  { id: "acct-two", baseUrl: "https://two.api/v1", apiKey: "key-two", model: "model-two" },
];
const NOW_SECONDS = 1_700_000_000;
const FINGERPRINT = "a".repeat(64);

function record(overrides: Partial<AccountCeilingRecord> = {}): AccountCeilingRecord {
  return {
    ceiling: 4,
    probedAt: NOW_SECONDS,
    fingerprint: FINGERPRINT,
    enabled: true,
    ...overrides,
  };
}

function envelope(
  accounts: Record<string, AccountCeilingRecord> = { "acct-one": record() },
): JudgeCeilingsFile {
  return { version: JUDGE_CEILINGS_VERSION, accounts };
}

function expectInvalid(raw: unknown): void {
  const document = parseCeilingsDocument(raw);
  assert.equal(document.kind, "invalid");
}

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

async function tempPath(name: string): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-judge-ceilings-"));
  return join(dir, name);
}

describe("parseCeilingsDocument", () => {
  it("reads a versioned envelope and ignores unknown fields", () => {
    const document = parseCeilingsDocument({
      version: 1,
      note: "top-level extra",
      accounts: {
        "acct-one": { ...record(), note: "record extra" },
      },
    });
    assert.equal(document.kind, "versioned");
    if (document.kind !== "versioned") return;
    assert.deepEqual(document.file, envelope());
  });

  it("accepts ceiling 0 only for a disabled, unmeasured record", () => {
    const disabled = record({ ceiling: 0, probedAt: 0, enabled: false });
    assert.equal(parseCeilingsDocument(envelope({ "acct-one": disabled })).kind, "versioned");
    expectInvalid(envelope({ "acct-one": record({ ceiling: 0, enabled: true }) }));
    expectInvalid(envelope({ "acct-one": record({ probedAt: 0, enabled: true }) }));
    expectInvalid(envelope({ "acct-one": disabled, "acct-two": record({ ceiling: 0 }) }));
  });

  it("rejects wrong versions, partial records, and malformed known fields", () => {
    expectInvalid({ version: 2, accounts: {} });
    expectInvalid({ version: 1, accounts: { "acct-one": { ceiling: 4 } } });
    expectInvalid(envelope({ "acct-one": record({ ceiling: 1.5 }) }));
    expectInvalid(envelope({ "acct-one": record({ ceiling: Number.MAX_SAFE_INTEGER + 1 }) }));
    expectInvalid(envelope({ "acct-one": record({ probedAt: -1 }) }));
    expectInvalid(envelope({ "acct-one": record({ fingerprint: "ABC" }) }));
    expectInvalid({
      version: 1,
      accounts: { "acct-one": { ...record(), enabled: "yes" } },
    });
  });

  it("recognizes exact legacy flat state", () => {
    assert.deepEqual(parseCeilingsDocument({ "acct-one": 4, "acct-two": 2, probedAt: 100 }), {
      kind: "legacy",
      entries: { "acct-one": 4, "acct-two": 2 },
      probedAt: 100,
    });
  });

  it("rejects ambiguous legacy ids and damaged versioned envelopes", () => {
    expectInvalid({ version: 1, accounts: { "acct-one": 4 } });
    expectInvalid({ accounts: { "acct-one": 4 } });
    expectInvalid({ version: 1 });
    expectInvalid({ version: 4 });
    expectInvalid({ accounts: 4 });
    expectInvalid({});
    expectInvalid({ probedAt: 100 });
  });
});

describe("readCeilingsDocument", () => {
  it("maps only ENOENT to missing", async () => {
    assert.deepEqual(await readCeilingsDocument(await tempPath("absent.json")), {
      kind: "missing",
    });
  });

  it("reads versioned and legacy files", async () => {
    const versionedPath = await tempPath("versioned.json");
    await writeCeilingsEnvelopeAtomic(envelope(), versionedPath, () => 0);
    assert.equal((await readCeilingsDocument(versionedPath)).kind, "versioned");
    const legacyPath = await tempPath("legacy.json");
    await writeFile(legacyPath, `${JSON.stringify({ "acct-one": 4, probedAt: 100 })}\n`, "utf8");
    assert.equal((await readCeilingsDocument(legacyPath)).kind, "legacy");
  });

  it("returns invalid for malformed JSON", async () => {
    const path = await tempPath("malformed.json");
    await writeFile(path, "{not json", "utf8");
    assert.equal((await readCeilingsDocument(path)).kind, "invalid");
  });
});

describe("watcher admission", () => {
  it("returns enabled ceilings and canonical disabled indexes", () => {
    const document = parseCeilingsDocument(
      envelope({
        "acct-one": record({ ceiling: 8 }),
        "acct-two": record({ ceiling: 0, probedAt: 0, enabled: false }),
      }),
    );
    const admission = resolveWatcherAdmission(ACCOUNTS, document);
    assert.deepEqual([...admission.ceilings.entries()], [[0, 8]]);
    assert.deepEqual([...admission.disabled.entries()], [[1, "disabled by probe"]]);
  });

  it("rejects missing, legacy, malformed, and incomplete state", async () => {
    const missingPath = await tempPath("missing.json");
    await assert.rejects(() => loadWatcherAdmission(ACCOUNTS, missingPath), /is missing/);
    const legacyPath = await tempPath("legacy-admission.json");
    await writeFile(legacyPath, `${JSON.stringify({ "acct-one": 4, "acct-two": 2 })}\n`, "utf8");
    await assert.rejects(() => loadWatcherAdmission(ACCOUNTS, legacyPath), /legacy flat state/);
    const malformedPath = await tempPath("malformed-admission.json");
    await writeFile(malformedPath, "{not json", "utf8");
    await assert.rejects(() => loadWatcherAdmission(ACCOUNTS, malformedPath), /is invalid/);
    const partialPath = await tempPath("partial-admission.json");
    await writeCeilingsEnvelopeAtomic(envelope(), partialPath, () => 0);
    await assert.rejects(
      () => loadWatcherAdmission(ACCOUNTS, partialPath),
      /no record for account 2/,
    );
  });

  it("does not resolve inherited Object.prototype properties as records", () => {
    const hostile: LlmAccount[] = [
      { id: "__proto__", baseUrl: "https://proto.api/v1", apiKey: "k", model: "m" },
      { id: "constructor", baseUrl: "https://ctor.api/v1", apiKey: "k", model: "m" },
    ];
    const document = parseCeilingsDocument(envelope());
    assert.throws(() => resolveWatcherAdmission(hostile, document), /no record for account 1/);
    assert.deepEqual(
      selectProbeAccounts(hostile, {}, NOW_SECONDS, false).map((item) => item.reason),
      ["missing", "missing"],
    );
  });
});

describe("accountFingerprint", () => {
  it("normalizes trailing slashes and full endpoint spellings", () => {
    const base = ACCOUNTS[0];
    assert.ok(base !== undefined);
    const full = { ...base, baseUrl: `${base.baseUrl}/chat/completions/` };
    assert.equal(accountFingerprint(full), accountFingerprint(base));
  });

  it("changes after identity changes and keeps raw secrets out of state", () => {
    const base = ACCOUNTS[0];
    assert.ok(base !== undefined);
    const fingerprint = accountFingerprint(base);
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    assert.notEqual(accountFingerprint({ ...base, apiKey: "rotated" }), fingerprint);
    assert.notEqual(accountFingerprint({ ...base, model: "other" }), fingerprint);
    assert.notEqual(accountFingerprint({ ...base, baseUrl: "https://other.api/v1" }), fingerprint);
    const serialized = JSON.stringify(envelope({ [base.id]: record({ fingerprint }) }));
    for (const secret of [base.apiKey, base.baseUrl, base.model, `Bearer ${base.apiKey}`]) {
      assert.ok(!serialized.includes(secret));
    }
  });
});

describe("probe selection", () => {
  it("uses forced, missing, changed, disabled, then stale precedence", () => {
    const prior = record();
    assert.equal(probeSelectionReason(prior, FINGERPRINT, NOW_SECONDS, true), "forced");
    assert.equal(probeSelectionReason(undefined, FINGERPRINT, NOW_SECONDS, false), "missing");
    assert.equal(probeSelectionReason(prior, "b".repeat(64), NOW_SECONDS, false), "changed");
    assert.equal(
      probeSelectionReason(record({ enabled: false }), FINGERPRINT, NOW_SECONDS, false),
      "disabled",
    );
    assert.equal(
      probeSelectionReason(
        record({ probedAt: NOW_SECONDS - 86_401 }),
        FINGERPRINT,
        NOW_SECONDS,
        false,
      ),
      "stale",
    );
  });

  it("keeps exactly 24 hours fresh and treats future timestamps as stale", () => {
    assert.equal(
      probeSelectionReason(
        record({ probedAt: NOW_SECONDS - 86_400 }),
        FINGERPRINT,
        NOW_SECONDS,
        false,
      ),
      undefined,
    );
    assert.equal(
      probeSelectionReason(record({ probedAt: NOW_SECONDS + 1 }), FINGERPRINT, NOW_SECONDS, false),
      "stale",
    );
  });

  it("retains canonical indexes for selected accounts", () => {
    const first = ACCOUNTS[0];
    assert.ok(first !== undefined);
    const selections = selectProbeAccounts(
      ACCOUNTS,
      { "acct-one": record({ fingerprint: accountFingerprint(first) }) },
      NOW_SECONDS,
      false,
    );
    assert.deepEqual(
      selections.map((selection) => [selection.index, selection.reason]),
      [[1, "missing"]],
    );
  });
});

describe("versioned atomic writer", () => {
  it("round-trips deterministic versioned state", async () => {
    const path = await tempPath("round-trip.json");
    await writeCeilingsEnvelopeAtomic(envelope(), path, () => 0);
    const stored = JSON.parse(await readFile(path, "utf8")) as JudgeCeilingsFile;
    assert.deepEqual(stored, envelope());
  });

  it("leaves the file byte-identical when canonical content is unchanged", async () => {
    const path = await tempPath("no-op.json");
    await writeCeilingsEnvelopeAtomic(envelope(), path, () => 0);
    const before = await readFile(path, "utf8");
    assert.equal(await flushCeilingsIfChanged(envelope(), path, () => 1), false);
    assert.equal(await readFile(path, "utf8"), before);
  });

  it("writes changed content and preserves hostile __proto__ ids", async () => {
    const path = await tempPath("hostile.json");
    const hostile = envelope({ ["__proto__"]: record({ ceiling: 7 }) });
    assert.equal(await flushCeilingsIfChanged(hostile, path, () => 0), true);
    const document = await readCeilingsDocument(path);
    assert.equal(document.kind, "versioned");
    if (document.kind !== "versioned") return;
    const protoKey = "__proto__";
    assert.ok(Object.hasOwn(document.file.accounts, protoKey));
    assert.equal(document.file.accounts[protoKey]?.ceiling, 7);
  });

  it("names the target when the atomic write fails", async () => {
    const blocker = await tempPath("blocker");
    await writeFile(blocker, "occupied", "utf8");
    await assert.rejects(
      () => writeCeilingsEnvelopeAtomic(envelope(), join(blocker, "state.json"), () => 0),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^ceilings: atomic write failed for /);
        return true;
      },
    );
  });
});

describe("legacy compatibility until later slices", () => {
  it("keeps the current flat resolver and writer working", async () => {
    const flat: CeilingsFile = { "acct-one": 4, "acct-two": 2 };
    assert.deepEqual(
      [...resolveCeilings(ACCOUNTS, flat).ceilings.entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
    const path = await tempPath("flat.json");
    await writeCeilingsAtomic(flat, path, () => 0);
    assert.deepEqual(
      [...(await loadAccountCeilings(ACCOUNTS, path)).entries()],
      [
        [0, 4],
        [1, 2],
      ],
    );
  });
});
