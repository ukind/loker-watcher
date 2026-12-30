/**
 * The ramp suite (N080): response classification, 60-second timeout
 * outcomes, peer draining, cold compatibility, and warm bracketing. All IO
 * uses scripted fetchFn doubles and injected clocks/signals. No network and
 * no real timeout waits.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type CeilingProbeOptions,
  type CeilingProbeResult,
  classifyResponse,
  findConcurrencyCeiling,
  PROBE_TIMEOUT_MS,
  probeFetch,
  RAMP_MAX,
  rampLevel,
} from "../src/judge-ramp.js";
import { fakeFetch, ok } from "./judge-helpers.js";

const ACCOUNT = { id: "acct-one", baseUrl: "https://one.api/v1", apiKey: "k", model: "m" };
const PAYLOAD = { messages: [{ role: "user", content: "probe" }] };
const QUIET_TIMING = { timeoutSignal: () => new AbortController().signal };

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The counting refusal double: ok for the first `refuseFrom - 1` calls, 429 after. */
function refuseFromCall(refuseFrom: number): typeof fetch {
  let n = 0;
  return fakeFetch(() => {
    n += 1;
    if (n >= refuseFrom) return new Response("busy", { status: 429 });
    return ok("{}");
  });
}

function detailed(
  fetchFn: typeof fetch,
  options: CeilingProbeOptions = {},
): Promise<CeilingProbeResult> {
  return findConcurrencyCeiling(PAYLOAD, ACCOUNT, "account 1", fetchFn, options);
}

describe("classifyResponse", () => {
  it("reads a real completion as ok (JSON + choices)", () => {
    const outcome = classifyResponse(200, JSON.stringify({ choices: [{ message: {} }] }));
    assert.deepEqual(outcome, { kind: "ok" });
  });

  it("fails a 2xx without choices — the N065 gate", () => {
    const outcome = classifyResponse(200, "refused: {rate limited}");
    assert.equal(outcome.kind, "failed");
  });

  it("fails a 2xx with non-JSON body", () => {
    const outcome = classifyResponse(200, "<html>busy</html>");
    assert.equal(outcome.kind, "failed");
  });

  it("classifies non-2xx as refused data", () => {
    const outcome = classifyResponse(429, "ratelimited");
    assert.deepEqual(outcome, { kind: "refused", status: 429 });
  });

  it("keeps the weak choices gate for null, empty, and primitive values", () => {
    for (const choices of [null, [], 0]) {
      assert.deepEqual(classifyResponse(200, JSON.stringify({ choices })), { kind: "ok" });
    }
  });

  it("fails a top-level null body as not valid JSON", () => {
    assert.deepEqual(classifyResponse(200, "null"), {
      kind: "failed",
      message: "response was not valid JSON",
    });
  });
});

describe("probeFetch", () => {
  it("requests a 60-second signal and returns a distinct timeout outcome", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const requested: number[] = [];
    const fetchFn = fakeFetch(() => {
      throw new DOMException("timed out", "TimeoutError");
    });
    const outcome = await probeFetch("account 1", PAYLOAD, ACCOUNT, fetchFn, {
      now: () => 0,
      timeoutSignal: (milliseconds) => {
        requested.push(milliseconds);
        return AbortSignal.abort();
      },
    });
    assert.deepEqual(requested, [PROBE_TIMEOUT_MS]);
    assert.deepEqual(outcome, { kind: "timeout" });
  });

  it("keeps non-timeout transport errors as failed outcomes", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const fetchFn = fakeFetch(() => {
      throw new Error("socket dropped");
    });
    const outcome = await probeFetch("account 1", PAYLOAD, ACCOUNT, fetchFn, {
      now: () => 0,
      ...QUIET_TIMING,
    });
    assert.deepEqual(outcome, { kind: "failed", message: "socket dropped" });
  });
});

describe("rampLevel", () => {
  it("tallies each outcome and requests one 60-second signal per call", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const requested: number[] = [];
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 2) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    const result = await rampLevel(3, PAYLOAD, ACCOUNT, "account 1", fetchFn, {
      now: () => 0,
      timeoutSignal: (milliseconds) => {
        requested.push(milliseconds);
        return new AbortController().signal;
      },
    });
    assert.equal(result.ok, 2);
    assert.equal(result.refused, 1);
    assert.equal(result.timeout, 0);
    assert.equal(result.failed, 0);
    assert.equal(result.authRefused, 0);
    assert.equal(result.ms, 0);
    assert.deepEqual(requested, [PROBE_TIMEOUT_MS, PROBE_TIMEOUT_MS, PROBE_TIMEOUT_MS]);
  });

  it("waits for every peer after one call times out", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    const parked = deferred<Response>();
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      return parked.promise;
    });
    let settled = false;
    const pending = rampLevel(2, PAYLOAD, ACCOUNT, "account 1", fetchFn, {
      now: () => 0,
      ...QUIET_TIMING,
    }).then((result) => {
      settled = true;
      return result;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(settled, false);
    parked.resolve(ok("{}"));
    const result = await pending;
    assert.equal(result.ok, 1);
    assert.equal(result.timeout, 1);
  });
});

describe("findConcurrencyCeiling cold compatibility", () => {
  it("keeps the numeric wrapper for the current probe caller", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.equal(await findConcurrencyCeiling(PAYLOAD, ACCOUNT, "account 1", refuseFromCall(7)), 4);
  });

  it("returns a detailed ceiling below the first refused cold level", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.deepEqual(await detailed(refuseFromCall(7)), { kind: "ok", ceiling: 4 });
  });

  it("returns failed when any cold call fails", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n >= 2) throw new Error("socket dropped");
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn), {
      kind: "failed",
      message: "one or more ramp calls failed",
    });
  });

  it("returns RAMP_MAX when every cold level is clean", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    assert.deepEqual(await detailed(fakeFetch(() => ok("{}"))), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
  });
});

describe("findConcurrencyCeiling warm bracketing", () => {
  it("tests the prior ceiling first, then returns the clean level above", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 8,
    });
    assert.equal(calls, 12);
  });

  it("keeps the prior ceiling when the level above refuses", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      if (calls >= 5) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 4,
    });
    assert.equal(calls, 12);
  });

  it("tests the level below when the prior ceiling refuses", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      if (calls <= 4) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 2,
    });
    assert.equal(calls, 6);
  });

  it("returns the floor when both the prior and lower levels refuse", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return new Response("busy", { status: 429 });
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), {
      kind: "ok",
      ceiling: 1,
    });
    assert.equal(calls, 6);
  });

  it("brackets a non-power-of-two prior without changing the cap", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 3 }), {
      kind: "ok",
      ceiling: 6,
    });
    assert.equal(calls, 9);
  });

  it("does not fire above RAMP_MAX for a prior ceiling at the cap", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: RAMP_MAX }), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
    assert.equal(calls, RAMP_MAX);
  });

  it("clamps a prior ceiling above RAMP_MAX before bracketing", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: RAMP_MAX * 2 }), {
      kind: "ok",
      ceiling: RAMP_MAX,
    });
    assert.equal(calls, RAMP_MAX);
  });
});

describe("findConcurrencyCeiling failure precedence", () => {
  it("returns timeout without a new ceiling and fires no adjacent level", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let calls = 0;
    const fetchFn = fakeFetch(() => {
      calls += 1;
      throw new DOMException("timed out", "TimeoutError");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 4 }), { kind: "timeout" });
    assert.equal(calls, 4);
  });

  it("lets HTTP 401 override timeout after all peers finish", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) return new Response("unauthorized", { status: 401 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), {
      kind: "failed",
      message: "one or more ramp calls returned HTTP 401/403",
    });
  });

  it("lets a hard transport failure override timeout", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) throw new Error("socket dropped");
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), {
      kind: "failed",
      message: "one or more ramp calls failed",
    });
  });

  it("lets timeout override an ordinary refusal", async (t) => {
    t.mock.method(console, "log", console.log.bind(console));
    let n = 0;
    const fetchFn = fakeFetch(() => {
      n += 1;
      if (n === 1) throw new DOMException("timed out", "TimeoutError");
      if (n === 2) return new Response("busy", { status: 429 });
      return ok("{}");
    });
    assert.deepEqual(await detailed(fetchFn, { priorCeiling: 2 }), { kind: "timeout" });
  });
});
