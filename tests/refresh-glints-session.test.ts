/**
 * Offline suite for the Glints session refresh (FR-6): the entry-guard
 * pin, the five tagged faults, the five FR-4 fault arms over the
 * injected isTTY/gh/session seams, the base64 roundtrip, the probe-body
 * pin, the argv transcripts, the N073 secrecy sweeps, and the exit-code
 * mapping via main() return codes. Zero network, zero browser, zero file
 * writes — the harvested document exists only inside the fake seams, the
 * gh stdin transcript (the payload's BY-CONTRACT channel, pinned by the
 * roundtrip), and the test process memory; the structural no-write
 * oracle proves the script imports no fs module at all.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { LOGIN_TIMEOUT_MS, POLL_INTERVAL_MS } from "../scripts/login-linkedin.js";
import {
  buildSetArgv,
  type GhRunner,
  harvestSession,
  isRefreshGhAuth,
  isRefreshGhMissing,
  isRefreshLoginTimeout,
  isRefreshNoTty,
  isRefreshSetFailed,
  main,
  PROBE_PAGE,
  PROBE_SURFACE,
  printVerificationBlock,
  type RefreshSessionContext,
  refreshGhAuth,
  refreshGhMissing,
  refreshLoginTimeout,
  refreshNoTty,
  refreshSetFailed,
  repoForArgv,
} from "../scripts/refresh-glints-session.js";
import { ENV_NAMES } from "../src/config.js";
import { AUTHENTICATED_SEARCH_PAGE_SIZE } from "../src/glints-parser.js";
import { buildSearchRequestBody } from "../src/glints-walk.js";
import { isValidStorageState } from "../src/threads-session.js";

/** Pinned clock: 2026-12-14T00:00:00.000Z (month is 0-based). */
const NOW = Date.UTC(2026, 11, 14, 0, 0, 0);

/**
 * The producer-side canary storageState — the VALUE every secrecy sweep
 * must never see in argv or any captured console line. The cookie name
 * is invented (no Glints cookie names exist in the repo — the first real
 * login records them; research blocker). The stdin channel of the set
 * call carries CANARY_B64 BY CONTRACT (the payload's only legal channel)
 * and is pinned by the roundtrip assertion, never swept.
 */
const CANARY_DOC = {
  cookies: [
    {
      name: "GLINTSID",
      value: "CANARY-SECRET-VALUE",
      domain: ".glints.com",
      path: "/",
      expires: 1893456000,
      httpOnly: true,
      secure: true,
    },
  ],
  origins: [],
};
const CANARY_B64 = Buffer.from(JSON.stringify(CANARY_DOC), "utf8").toString("base64");
const CANARY_NEEDLES: readonly string[] = [
  CANARY_B64,
  "CANARY-SECRET-VALUE",
  JSON.stringify(CANARY_DOC),
];

/** Assert none of the canary needles appears in any captured entry. */
function assertCanaryFree(entries: readonly string[]): void {
  for (const needle of CANARY_NEEDLES) {
    assert.ok(
      entries.every((entry) => !entry.includes(needle)),
      "a canary needle leaked into the captured surface",
    );
  }
}

/** Capture log + error through call-through spies (the N073 idiom, never a silencing stub). */
function captureConsole(t: TestContext): { lines: () => string[] } {
  const log = t.mock.method(console, "log", console.log.bind(console));
  const error = t.mock.method(console, "error", console.error.bind(console));
  return {
    lines: () => [
      ...log.mock.calls.map((call) => call.arguments.map(String).join(" ")),
      ...error.mock.calls.map((call) => call.arguments.map(String).join(" ")),
    ],
  };
}

const jobId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jobRow = (n: number): Record<string, unknown> => ({
  id: jobId(n),
  title: `Job ${n}`,
  company: { name: "PT Example" },
  city: { name: "Jakarta" },
  salaries: [],
  createdAt: "2026-12-14T00:00:00.000Z",
});
const probeBody = (rows: readonly unknown[], hasMore: boolean): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: rows, expInfo: null, hasMore } } });
/** The schema-break shape (jobsInPage missing entirely) — a probe fault, never a pass. */
const shapeFaultBody = JSON.stringify({ data: { searchJobsV3: { hasMore: false } } });

/** One scripted evaluate outcome: a pair, a throw, or nothing. */
type EvaluateStep = { status: number; body: string } | { error: Error } | null;

function fakeSession(
  steps: readonly EvaluateStep[],
  state: unknown = CANARY_DOC,
): { session: RefreshSessionContext; scripts: string[]; closed: () => boolean } {
  let index = 0;
  const scripts: string[] = [];
  let closed = false;
  const session: RefreshSessionContext = {
    evaluate: async (script) => {
      scripts.push(script);
      const step = index < steps.length ? steps[index] : steps[steps.length - 1];
      index += 1;
      if (step === null || step === undefined) return null;
      if ("error" in step) throw step.error;
      return { status: step.status, body: step.body };
    },
    storageState: async () => state,
    close: async () => {
      closed = true;
    },
  };
  return { session, scripts, closed: () => closed };
}

interface GhCall {
  args: readonly string[];
  stdin: string | undefined;
}

type GhScript = Partial<Record<"version" | "auth" | "secret", { code: number; output: string }>>;

/**
 * The scriptGh shape (tests/fetch-linkedin.test.ts:95) extended with the
 * stdin transcript. The --version default output is NON-EMPTY on purpose:
 * preflightGh treats an empty version output as missing-gh (the ENOENT
 * coercion), so the scriptGit {code:0, output:""} default would fault
 * every composed arm before the browser opens.
 */
function fakeGh(script: GhScript = {}): GhRunner & { calls: GhCall[] } {
  const calls: GhCall[] = [];
  const run: GhRunner = async (args, stdin) => {
    calls.push({ args: [...args], stdin });
    const key = args[0] === "secret" ? "secret" : args[0] === "auth" ? "auth" : "version";
    if (key === "version" && script.version === undefined) {
      return { code: 0, output: "gh version 2.63.0" };
    }
    return script[key] ?? { code: 0, output: "" };
  };
  return Object.assign(run, { calls });
}

describe("constants", () => {
  it("pins the poll pair and the probe pair (the runLoginHelper copies)", () => {
    assert.equal(POLL_INTERVAL_MS, 2_000);
    assert.equal(LOGIN_TIMEOUT_MS, 300_000);
    assert.equal(PROBE_PAGE, 2);
    assert.deepEqual(PROBE_SURFACE, { type: "glints", value: "all" });
    assert.equal(ENV_NAMES.glintsSession, "GLINTS_SESSION_STATE");
  });
});

describe("repoForArgv", () => {
  it("returns undefined when --repo is absent, valueless, or blank", () => {
    assert.equal(repoForArgv(["node", "scripts/refresh-glints-session.ts"]), undefined);

    assert.equal(repoForArgv(["node", "script", "--repo"]), undefined);
    assert.equal(repoForArgv(["node", "script", "--repo", "   "]), undefined);
  });

  it("returns the trimmed OWNER/REPO when --repo carries a value", () => {
    assert.equal(repoForArgv(["node", "script", "--repo", " OWN/REPO "]), "OWN/REPO");
  });
});

describe("buildSetArgv", () => {
  it("builds the fixed set argv: secret set NAME, no repo flag by default", () => {
    assert.deepEqual(buildSetArgv(ENV_NAMES.glintsSession, undefined), [
      "secret",
      "set",
      "GLINTS_SESSION_STATE",
    ]);
  });

  it("appends --repo OWNER/REPO when the operator pins the target", () => {
    assert.deepEqual(buildSetArgv(ENV_NAMES.glintsSession, "OWN/REPO"), [
      "secret",
      "set",
      "GLINTS_SESSION_STATE",
      "--repo",
      "OWN/REPO",
    ]);
  });

  it("can never construct a body/env flag — the stdin-only delivery contract", () => {
    for (const repo of [undefined, "OWN/REPO"]) {
      const argv = buildSetArgv(ENV_NAMES.glintsSession, repo);
      assert.ok(
        argv.every((flag) => !["-b", "--body", "--body-file", "-e", "--env"].includes(flag)),
      );
    }
  });
});

describe("the five tagged faults (the probe-glints factory/guard idiom)", () => {
  it("each factory carries its tag; each guard rejects a plain Error", () => {
    const pairs: Array<[Error, (error: unknown) => boolean]> = [
      [refreshNoTty(), isRefreshNoTty],
      [refreshLoginTimeout(300_000), isRefreshLoginTimeout],
      [refreshGhMissing(), isRefreshGhMissing],
      [refreshGhAuth("detail"), isRefreshGhAuth],
      [refreshSetFailed("detail"), isRefreshSetFailed],
    ];
    for (const [error, guard] of pairs) {
      assert.ok(guard(error));
      assert.ok(!guard(new Error("plain")));
    }
  });

  it("remedy text names the fix and never a secret value", () => {
    assert.match(refreshNoTty().message, /re-run from a real terminal/);
    assert.match(
      refreshLoginTimeout(300_000).message,
      /complete the login .2FA included. in the opened window, then re-run/,
    );
    assert.match(refreshGhMissing().message, /install the GitHub CLI/);
    assert.match(refreshGhAuth("gh: denied").message, /run gh auth login/);
    assert.match(refreshGhAuth("gh: denied").message, /gh said: gh: denied/);
    assert.match(refreshSetFailed("gh: boom").message, /gh secret set failed/);
    assert.doesNotMatch(refreshSetFailed("gh: boom").message, /CANARY/);
  });
});

describe("entry guard", () => {
  it("importing the module stays side-effect free (no browser opens, no gh runs)", async () => {
    // The import above already ran the module top level: reaching this
    // test without a headed Chromium launch or a gh spawn IS the pin
    // (the guard kept main off; the login-linkedin.test.ts:228 shape).
    assert.equal(typeof main, "function");
    assert.equal(typeof harvestSession, "function");
  });
});

describe("the structural no-write oracle (FR-2)", () => {
  it("no fs import and no write primitive — the structural no-write oracle", async () => {
    const source = await readFile(
      fileURLToPath(new URL("../scripts/refresh-glints-session.ts", import.meta.url)),
      "utf8",
    );
    assert.ok(!source.includes('from "node:fs"'));
    assert.ok(!source.includes('from "node:fs/promises"'));
    assert.ok(!source.includes("writeFile"));
    assert.ok(!source.includes("mkdtemp"));
    assert.ok(!source.includes("writeAtomicText"));
  });
});

describe("main — the five FR-4 fault arms", () => {
  it("fault 1 — no TTY: returns 1 before any gh call or browser open", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    let opened = 0;
    const code = await main({
      isTTY: () => false,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 0);
    assert.equal(opened, 0);
    assert.ok(capture.lines().some((line) => line.includes("no TTY on stdin")));
    assertCanaryFree(capture.lines());
  });

  it("fault 3 — missing gh: version probe fails, before auth and browser", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh({ version: { code: 1, output: "" } });
    let opened = 0;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 1);
    assert.equal(gh.calls[0]?.args[0], "--version");
    assert.equal(opened, 0);
    assert.ok(capture.lines().some((line) => line.includes("GitHub CLI is not installed")));
    assertCanaryFree(capture.lines());
  });

  it("fault 4 — missing auth: remedy + gh output, before the browser", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh({ auth: { code: 1, output: "gh: not logged into any host" } });
    let opened = 0;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => {
        opened += 1;
        throw new Error("unreachable");
      },
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 2);
    assert.equal(opened, 0);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("run gh auth login")));
    assert.ok(lines.some((line) => line.includes("gh said: gh: not logged into any host")));
    assertCanaryFree(lines);
  });

  it("fault 2 — login timeout: deadline hit, browser still closed", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    const { session, closed } = fakeSession([{ status: 200, body: probeBody([], false) }]);
    let tick = NOW;
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      pollMs: 1_000,
      timeoutMs: 5_000,
      sleepFn: async (ms) => {
        tick += ms;
      },
      now: () => tick,
    });
    assert.equal(code, 1);
    assert.equal(closed(), true);
    assert.ok(
      capture.lines().some((line) => line.includes("no logged-in Glints session appeared")),
    );
    assertCanaryFree(capture.lines());
  });

  it("fault 5 — failed set: gh output carried; argv + output canary-free", async (t) => {
    const gh = fakeGh({ secret: { code: 1, output: "gh: could not set the secret" } });
    const { session, scripts } = fakeSession([
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const capture = captureConsole(t);
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(code, 1);
    assert.equal(gh.calls.length, 3);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("gh secret set failed")));
    assert.ok(lines.some((line) => line.includes("gh said: gh: could not set the secret")));
    assertCanaryFree(gh.calls.map((call) => call.args.join(" ")));
    assertCanaryFree(lines);
    assert.ok(
      scripts[0]?.includes(
        JSON.stringify(
          buildSearchRequestBody(PROBE_SURFACE, PROBE_PAGE, AUTHENTICATED_SEARCH_PAGE_SIZE),
        ),
      ),
    );
  });
});

describe("main — the success path", () => {
  it("three gh calls; stdin-only payload; exit 0; printed block; canary-free", async (t) => {
    const capture = captureConsole(t);
    const gh = fakeGh();
    const { session, closed } = fakeSession([
      { status: 200, body: probeBody([jobRow(1), jobRow(2)], false) },
    ]);
    const code = await main({
      isTTY: () => true,
      gh,
      openSession: async () => session,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(code, 0);
    assert.equal(closed(), true);
    assert.deepEqual(
      gh.calls.map((call) => call.args),
      [["--version"], ["auth", "status"], ["secret", "set", "GLINTS_SESSION_STATE"]],
    );
    // The preflight legs never carry a payload — stdin belongs to the set call alone.
    assert.equal(gh.calls[0]?.stdin, undefined);
    assert.equal(gh.calls[1]?.stdin, undefined);
    // Base64 roundtrip — the producer-side inversion of tests/session.test.ts:45-54.
    const stdin = gh.calls[2]?.stdin;
    assert.ok(stdin !== undefined);
    const decoded: unknown = JSON.parse(Buffer.from(stdin, "base64").toString("utf8"));
    assert.deepEqual(decoded, CANARY_DOC);
    assert.equal(isValidStorageState(decoded), true);
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("browser open — log in to Glints by hand")));
    assert.ok(
      lines.some((line) => line.includes("logged-in gate passed — page 2 returned 2 candidate(s)")),
    );
    assert.ok(lines.some((line) => line.includes("session captured in memory (no file written)")));
    assert.ok(lines.some((line) => line.includes("secret GLINTS_SESSION_STATE set")));
    assert.ok(lines.some((line) => line.includes("verify (printed, never spawned)")));
    assert.ok(lines.some((line) => line.includes("gh workflow run probe-glints.yml")));
    assert.ok(lines.some((line) => line.includes("gh run watch <run-id> --exit-status")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: glints session resolved'")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: all checks passed'")));
    assertCanaryFree(gh.calls.map((call) => call.args.join(" ")));
    assertCanaryFree(lines);
  });
});

describe("harvestSession", () => {
  it("passes on non-empty page 2 — encode is the resolveSession inverse", async () => {
    const { session, scripts } = fakeSession([
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 1);
    assert.equal(result.secretValue, CANARY_B64);
    assert.deepEqual(
      JSON.parse(Buffer.from(result.secretValue, "base64").toString("utf8")),
      CANARY_DOC,
    );
    assert.ok(
      scripts[0]?.includes(
        JSON.stringify(
          buildSearchRequestBody(PROBE_SURFACE, PROBE_PAGE, AUTHENTICATED_SEARCH_PAGE_SIZE),
        ),
      ),
    );
  });

  it("passes on hasMore alone — sparse page 2 reads logged-in", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([], true) }]);
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async () => {},
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 0);
  });

  it("keeps polling through throw, challenge, and shape fault — then passes", async () => {
    const { session } = fakeSession([
      null,
      { status: 403, body: "<html>challenge</html>" },
      { status: 200, body: shapeFaultBody },
      { status: 200, body: probeBody([jobRow(1)], false) },
    ]);
    const sleeps: number[] = [];
    const result = await harvestSession({
      session,
      pollMs: POLL_INTERVAL_MS,
      timeoutMs: LOGIN_TIMEOUT_MS,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
      now: () => NOW,
    });
    assert.equal(result.probeCandidates, 1);
    assert.deepEqual(sleeps, [POLL_INTERVAL_MS, POLL_INTERVAL_MS, POLL_INTERVAL_MS]);
  });

  it("throws the tagged login-timeout at the deadline", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([], false) }]);
    let tick = NOW;
    const sleeps: number[] = [];
    await assert.rejects(
      () =>
        harvestSession({
          session,
          pollMs: 1_000,
          timeoutMs: 5_000,
          sleepFn: async (ms) => {
            sleeps.push(ms);
            tick += ms;
          },
          now: () => tick,
        }),
      (error: unknown) => {
        assert.ok(isRefreshLoginTimeout(error));
        assert.match((error as Error).message, /no logged-in Glints session appeared/);
        return true;
      },
    );
    assert.deepEqual(sleeps, [1_000, 1_000, 1_000, 1_000, 1_000]);
  });

  it("rejects a cookie-less storageState BEFORE the base64 — the emit-time floor", async () => {
    const { session } = fakeSession([{ status: 200, body: probeBody([jobRow(1)], false) }], {
      cookies: [],
      origins: [],
    });
    await assert.rejects(
      () =>
        harvestSession({
          session,
          pollMs: POLL_INTERVAL_MS,
          timeoutMs: LOGIN_TIMEOUT_MS,
          sleepFn: async () => {},
          now: () => NOW,
        }),
      /the harvested storageState carries no cookies/,
    );
  });
});

describe("printVerificationBlock", () => {
  it("prints the five commands + both pinned greps; repo flag only when given", (t) => {
    const capture = captureConsole(t);
    printVerificationBlock(ENV_NAMES.glintsSession, "OWN/REPO");
    const lines = capture.lines();
    assert.ok(lines.some((line) => line.includes("verify (printed, never spawned)")));
    assert.ok(lines.some((line) => line.includes("gh secret list --repo OWN/REPO")));
    assert.ok(lines.some((line) => line.includes("gh workflow run probe-glints.yml")));
    assert.ok(lines.some((line) => line.includes("gh run watch <run-id> --exit-status")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: glints session resolved'")));
    assert.ok(lines.some((line) => line.includes("grep -F 'probe: all checks passed'")));
    // The SAME --repo target rides ALL FIVE commands — verification can never
    // out-target the write (the write-target bug pin). Step 5 carries TWO
    // gh run view commands in ONE console entry — BOTH must carry the flag,
    // so the entry-level includes() pin alone would be under-powered.
    const commandLines = capture.lines().filter((line) => /^\s+\d\./.test(line));
    assert.equal(commandLines.length, 5);
    assert.ok(commandLines.every((line) => line.includes("--repo OWN/REPO")));
    const step5 = commandLines.find((line) => line.trimStart().startsWith("5."));
    assert.ok(step5 !== undefined);
    const step5Views = (step5 ?? "").split("\n").filter((part) => part.includes("gh run view"));
    assert.equal(step5Views.length, 2);
    assert.ok(step5Views.every((part) => part.includes("--repo OWN/REPO")));
    assertCanaryFree(lines);
  });

  it("omits the repo flag when unset — gh resolves OWNER/REPO from the cwd remote", (t) => {
    const capture = captureConsole(t);
    printVerificationBlock(ENV_NAMES.glintsSession, undefined);
    const commandLines = capture.lines().filter((line) => /^\s+\d\./.test(line));
    assert.equal(commandLines.length, 5);
    assert.ok(commandLines.every((line) => !line.includes("--repo")));
    assert.ok(
      capture
        .lines()
        .some((line) => line.includes("gh secret list   # the Updated column shows a fresh")),
    );
  });
});
