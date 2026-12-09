/**
 * Offline suite for the Glints leg's committed episode state (design
 * 2026-12-05, Slice 5; D5): the never-throw reader (absent = the healthy
 * default, quiet; unreadable/malformed/unknown-version/non-boolean = warn
 * once + healthy), the atomic writer round-trip, the pure next-state (ok
 * closes the bit, blocked opens it, faulted preserves it — a different
 * failure is not a recovery), the change-gated flush (byte-identical
 * across no-op ticks, repairs an unusable file, never throws), and the
 * one-alarm-per-episode gate (the pre-write read).
 *
 * Zero repo writes: every suite touches mkdtemp dirs only; the production
 * path constant never lands on disk here.
 */
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  type GlintsLegFile,
  type GlintsLegLine,
  type GlintsLegStatus,
  flushGlintsLeg,
  glintsEpisodeAlarmDue,
  loadGlintsLeg,
  nextGlintsLegFile,
  writeGlintsLegAtomic,
} from "../src/glints-leg.js";

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

/** A fresh leg-file path inside the one lazy suite dir. */
async function path(name = "glints-leg.json"): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-glints-leg-"));
  return join(dir, name);
}

const CLOSED: GlintsLegFile = { version: 1, blockedEpisodeOpen: false };
const OPEN: GlintsLegFile = { version: 1, blockedEpisodeOpen: true };

describe("loadGlintsLeg", () => {
  it("resolves a valid closed envelope (the healthy default)", async () => {
    const target = await path();
    await writeFile(target, JSON.stringify(CLOSED, null, 2), "utf8");
    assert.deepEqual(await loadGlintsLeg(target), CLOSED);
  });

  it("resolves a valid open envelope (an episode in progress)", async () => {
    const target = await path();
    await writeFile(target, JSON.stringify(OPEN, null, 2), "utf8");
    assert.deepEqual(await loadGlintsLeg(target), OPEN);
  });

  it("an absent file reads as undefined, QUIET (the normal healthy state)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    assert.equal(await loadGlintsLeg(await path("absent.json")), undefined);
    assert.equal(warns.mock.calls.length, 0);
  });

  it("an unreadable (malformed JSON) file warns once naming the file and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("malformed.json");
    await writeFile(target, "{not json", "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /glints: .*malformed\.json unreadable/);
  });

  it("a non-object body (an array) warns and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("array.json");
    await writeFile(target, "[1, 2]", "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /is not a JSON object/);
  });

  it("an unknown version warns naming the file and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("version.json");
    await writeFile(target, JSON.stringify({ version: 7, blockedEpisodeOpen: false }), "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(
      String(warns.mock.calls[0]?.arguments[0] ?? ""),
      /unknown version 7 \(expected 1\)/,
    );
  });

  it("a non-boolean blockedEpisodeOpen warns and reads as absent", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const target = await path("bad-bit.json");
    await writeFile(target, JSON.stringify({ version: 1, blockedEpisodeOpen: "yes" }), "utf8");
    assert.equal(await loadGlintsLeg(target), undefined);
    assert.match(String(warns.mock.calls[0]?.arguments[0] ?? ""), /malformed blockedEpisodeOpen/);
  });
});

describe("writeGlintsLegAtomic", () => {
  it("round-trips the envelope deep-equal with a trailing newline", async () => {
    const target = await path("roundtrip.json");
    await writeGlintsLegAtomic(OPEN, target, () => 1);
    const text = await readFile(target, "utf8");
    assert.deepEqual(JSON.parse(text) as GlintsLegFile, OPEN);
    assert.ok(text.endsWith("\n"));
  });

  it("rejects naming the target when the write fails (the parent path is a file)", async () => {
    const blocker = await path("blocker");
    await writeFile(blocker, "not a dir", "utf8");
    await assert.rejects(
      () => writeGlintsLegAtomic(OPEN, join(blocker, "glints-leg.json"), () => 1),
      (error: unknown) => {
        assert.match((error as Error).message, /^glints: atomic write failed for /);
        assert.match((error as Error).message, /glints-leg\.json/);
        return true;
      },
    );
  });
});

describe("nextGlintsLegFile", () => {
  it("ok closes an open episode — the only recovery", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "ok"), CLOSED);
  });

  it("blocked opens a closed episode", () => {
    assert.deepEqual(nextGlintsLegFile(CLOSED, "blocked"), OPEN);
  });

  it("blocked keeps an open episode open", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "blocked"), OPEN);
  });

  it("faulted preserves an open episode (a different failure is not a recovery)", () => {
    assert.deepEqual(nextGlintsLegFile(OPEN, "faulted"), OPEN);
  });

  it("faulted preserves a closed episode (faulted never opens one — the alarm-free state)", () => {
    assert.deepEqual(nextGlintsLegFile(CLOSED, "faulted"), CLOSED);
  });

  it("an undefined base reads as closed", () => {
    assert.deepEqual(nextGlintsLegFile(undefined, "faulted"), CLOSED);
  });

  it("stamps the current version on every status", () => {
    for (const status of ["ok", "blocked", "faulted"] as const) {
      assert.equal(nextGlintsLegFile(undefined, status).version, 1);
    }
  });
});

describe("flushGlintsLeg", () => {
  it("writes on semantic change and returns true", async () => {
    const target = await path("change.json");
    assert.equal(await flushGlintsLeg(OPEN, target), true);
    assert.deepEqual(await loadGlintsLeg(target), OPEN);
  });

  it("keeps the file byte-identical when nothing changed and returns false", async () => {
    const target = await path("noop.json");
    await flushGlintsLeg(OPEN, target);
    const before = await readFile(target, "utf8");
    assert.equal(await flushGlintsLeg(OPEN, target), false);
    assert.equal(await readFile(target, "utf8"), before);
  });

  it("repairs an unusable current file (malformed compares as different)", async () => {
    const target = await path("repair.json");
    await writeFile(target, "{garbage", "utf8");
    assert.equal(await flushGlintsLeg(CLOSED, target), true);
    assert.deepEqual(await loadGlintsLeg(target), CLOSED);
  });

  it("a failed write warns once and never throws (best-effort — the run stays green)", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const blocker = await path("flush-blocker");
    await writeFile(blocker, "not a dir", "utf8");
    const target = join(blocker, "glints-leg.json");
    assert.equal(await flushGlintsLeg(OPEN, target), false);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /glints: .* flush failed — /);
  });
});

describe("GlintsLegLine", () => {
  it("carries the status and the optional detail (the LegLine shape, Slice 8's rendering input)", () => {
    const ok: GlintsLegLine = {
      status: "ok",
      detail: "6 surface(s) walked, 16 enriched of 41 candidates",
    };
    const blocked: GlintsLegLine = { status: "blocked" };
    assert.equal(ok.status, "ok");
    assert.equal(ok.detail, "6 surface(s) walked, 16 enriched of 41 candidates");
    assert.equal(blocked.detail, undefined);
  });
});

describe("glintsEpisodeAlarmDue", () => {
  it("an undefined file reads as alarm-due (the first-ever run — fail-visible)", () => {
    assert.equal(glintsEpisodeAlarmDue(undefined), true);
  });

  it("an open bit reads as not due — one alarm per episode", () => {
    assert.equal(glintsEpisodeAlarmDue(OPEN), false);
  });

  it("a closed bit reads as due", () => {
    assert.equal(glintsEpisodeAlarmDue(CLOSED), true);
  });
});

describe("the episode lifecycle (the composed contract)", () => {
  it("a blocked tick after a closed file is due; the same tick after an open one is not", async () => {
    const target = await path("lifecycle.json");
    // Tick 1: the file is absent — the pre-write read is due, the flush opens the bit.
    const tick1Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick1Base), true);
    await flushGlintsLeg(nextGlintsLegFile(tick1Base, "blocked"), target);
    // Tick 2: still blocked — the pre-write read finds the open bit, the alarm is suppressed.
    const tick2Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick2Base), false);
    await flushGlintsLeg(nextGlintsLegFile(tick2Base, "blocked"), target);
    // Tick 3: recovered — the bit closes, and a later blocked tick alarms again.
    const tick3Base = await loadGlintsLeg(target);
    await flushGlintsLeg(nextGlintsLegFile(tick3Base, "ok"), target);
    const tick4Base = await loadGlintsLeg(target);
    assert.equal(glintsEpisodeAlarmDue(tick4Base), true);
  });

  it("a faulted tick never opens the episode and never clears one", async () => {
    const target = await path("faulted.json");
    await flushGlintsLeg(nextGlintsLegFile(undefined, "faulted"), target);
    assert.equal(glintsEpisodeAlarmDue(await loadGlintsLeg(target)), true);
    await flushGlintsLeg(nextGlintsLegFile(await loadGlintsLeg(target), "blocked"), target);
    await flushGlintsLeg(nextGlintsLegFile(await loadGlintsLeg(target), "faulted"), target);
    assert.equal(glintsEpisodeAlarmDue(await loadGlintsLeg(target)), false);
  });
});
