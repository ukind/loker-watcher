/**
 * Watcher acquisition suite (Slice 5): the Glints authenticated 'all'
 * forwarding and session-cleanup contracts of acquireWatcherPosts.
 * Every boundary is an injected double — env literal, pinned clock,
 * glintsFetch stub — so the runs execute offline with zero browser
 * and zero writes inside the repo (session dirs land in OS temp).
 */
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { dirname } from "node:path";
import { describe, it } from "node:test";
import { ENV_NAMES } from "../src/config.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  glintsAllFaulted,
  glintsBlocked,
} from "../src/fetch-glints.js";
import type { PayloadRead } from "../src/linkedin-payload.js";
import { acquireWatcherPosts } from "../src/watcher-acquisition.js";

const NOW = Date.UTC(2026, 9, 26, 9, 14, 0);
const CUTOFF = NOW - 72 * 3_600_000;
const SESSION_SECRET = Buffer.from(
  JSON.stringify({ cookies: [{ name: "session", value: "x", domain: ".glints.com" }] }),
  "utf8",
).toString("base64");
const authEnv = (): Record<string, string | undefined> => ({
  [ENV_NAMES.glintsSession]: SESSION_SECRET,
});
type AcquisitionDeps = Parameters<typeof acquireWatcherPosts>[0];
type GlintsFetch = AcquisitionDeps["glintsFetch"];

const okResult = (): GlintsFetchResult => ({
  posts: [],
  leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 4 candidates" },
  allWalk: { target: 5, recentDistinct: 0, pages: 1, stopReason: "hasMore-exhausted" },
  allSurfaceIds: new Set<string>(),
});

/** The locked anonymous shape: bare {posts, leg} — no allWalk, no sidecar (Slice 2/4 contract). */
const anonymousResult = (): GlintsFetchResult => ({
  posts: [],
  leg: { status: "ok", detail: "1 surface(s) walked, 0 enriched of 1 candidates" },
});

function depsFor(
  glintsFetch: GlintsFetch,
  env: Record<string, string | undefined> = authEnv(),
): AcquisitionDeps {
  return {
    surfaces: [],
    linkedinSurfaces: [],
    glintsSurfaces: [{ type: "glints", value: "all" }],
    scrollRounds: 5,
    recentCutoffMs: CUTOFF,
    env,
    now: () => NOW,
    contextFactory: undefined,
    linkedinFetch: async (): Promise<PayloadRead> => ({ posts: [], leg: "absent" }),
    glintsFetch,
    transport: undefined,
  };
}

const assertSessionCleaned = async (path: string | undefined): Promise<void> => {
  assert.ok(path?.endsWith("storage-state.json"));
  await assert.rejects(() => stat(dirname(path ?? "")), /ENOENT/);
};

describe("acquireWatcherPosts — the authenticated glints all forwarding (Slice 5)", () => {
  it("the glints session env name is GLINTS_SESSION_STATE — the single source of truth (src/config.ts)", () => {
    assert.equal(ENV_NAMES.glintsSession, "GLINTS_SESSION_STATE");
  });

  it("forwards session path, scrollRounds target, and the caller cutoff; returns the evidence; cleans the dir", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(
      depsFor(async (_surfaces, deps) => {
        depsSeen.push(deps);
        return okResult();
      }),
    );
    assert.equal(depsSeen[0]?.allTarget, 5);
    assert.equal(depsSeen[0]?.recentCutoffMs, CUTOFF);
    assert.ok(depsSeen[0]?.sessionStatePath?.endsWith("storage-state.json"));
    assert.equal(result.glintsAllAttempted, true);
    assert.deepEqual(result.glintsAllWalk, {
      target: 5,
      recentDistinct: 0,
      pages: 1,
      stopReason: "hasMore-exhausted",
    });
    assert.deepEqual(result.glintsAllSurfaceIds, new Set<string>());
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("absent secret never forwards target deps and never attempts (anonymous D8)", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(
      depsFor(async (_surfaces, deps) => {
        depsSeen.push(deps);
        return anonymousResult();
      }, {}),
    );
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(depsSeen[0]?.allTarget, undefined);
    assert.equal(depsSeen[0]?.recentCutoffMs, undefined);
    assert.equal(result.glintsAllAttempted, false);
    assert.equal(result.glintsAllWalk, undefined);
    assert.equal(result.glintsAllSurfaceIds, undefined);
  });

  it("an invalid secret warns naming the variable and stays anonymous", async (t) => {
    const warn = t.mock.method(console, "warn", console.warn.bind(console));
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(
      depsFor(
        async (_surfaces, deps) => {
          depsSeen.push(deps);
          return anonymousResult();
        },
        { [ENV_NAMES.glintsSession]: "not base64 {{{" },
      ),
    );
    assert.equal(depsSeen[0]?.sessionStatePath, undefined);
    assert.equal(result.glintsAllAttempted, false);
    assert.equal(result.glintsAllWalk, undefined);
    assert.equal(result.glintsAllSurfaceIds, undefined);
    const warned = warn.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
    assert.match(warned, /session: GLINTS_SESSION_STATE is not valid base64 JSON/);
  });

  it("blocked cleanup: attempted stays true, the leg degrades, and the session dir is gone", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(
      depsFor(async (_surfaces, deps) => {
        depsSeen.push(deps);
        throw glintsBlocked("HTTP 403 — the firewall page");
      }),
    );
    assert.deepEqual(result.glintsLeg, {
      status: "blocked",
      detail: "HTTP 403 — the firewall page",
    });
    assert.equal(result.glintsAllAttempted, true);
    assert.equal(result.glintsAllSurfaceIds, undefined);
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("faulted cleanup: attempted stays true, the leg degrades, and the session dir is gone", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    const result = await acquireWatcherPosts(
      depsFor(async (_surfaces, deps) => {
        depsSeen.push(deps);
        throw glintsAllFaulted(1);
      }),
    );
    assert.deepEqual(result.glintsLeg, {
      status: "faulted",
      detail: "glints-walk: all 1 surface(s) faulted — nothing fetched",
    });
    assert.equal(result.glintsAllAttempted, true);
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });

  it("an anonymous blocked leg is NOT an authenticated attempt (no unknown report upstream)", async () => {
    const result = await acquireWatcherPosts(
      depsFor(async () => {
        throw glintsBlocked("HTTP 403 — the firewall page");
      }, {}),
    );
    assert.deepEqual(result.glintsLeg, {
      status: "blocked",
      detail: "HTTP 403 — the firewall page",
    });
    assert.equal(result.glintsAllAttempted, false);
  });

  it("a raw fault propagates and the session dir is still cleaned", async () => {
    const depsSeen: FetchGlintsDeps[] = [];
    await assert.rejects(
      () =>
        acquireWatcherPosts(
          depsFor(async (_surfaces, deps) => {
            depsSeen.push(deps);
            throw new Error("browser launch exploded");
          }),
        ),
      /browser launch exploded/,
    );
    await assertSessionCleaned(depsSeen[0]?.sessionStatePath);
  });
});
