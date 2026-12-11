/**
 * Direct suite for the LinkedIn surface walk (F015): walkLinkedInSurface was
 * previously exercised only through fetchLinkedInPosts, so a walk-local
 * regression surfaced inside the orchestration suite. This pin drives the
 * walk itself with a staged PageLike double whose response.text() promises
 * park until the settle wait releases them in REVERSE fire order — the
 * stream-order sequence minted synchronously at fire time (before the text
 * await) is the only thing that keeps the seen-stop fold in fire order, so
 * the click transcript proves the mint point: fire order fresh, seen, seen,
 * seen folds to a streak of 3 and stops after round 1, while a completion-
 * order mint would end the fold on the fresh body (streak 0) and click on.
 * Zero network, zero real sleeps, no Playwright import (the fetch-threads
 * suite idiom); card bodies reuse the linkedin-fetch suite shape.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LinkedinSurface } from "../src/config-file.js";
import type { ContextLike, LocatorLike, PageLike, ResponseLike } from "../src/fetch-threads.js";
import { buildContentSearchUrl } from "../src/linkedin-parser.js";
import { walkLinkedInSurface } from "../src/linkedin-walk.js";
import { DOM_PROBE_JS, LINKEDIN_SETTLE_MS, SCROLL_JS } from "../src/linkedin-walk-static.js";

const FLAGSHIP_SEARCH_URL = "https://www.linkedin.com/flagship-web/search/results/content/";

/** Capture-shaped ids: BigInt(epochMs) << 22n — the parser clock inverse. */
const BASE_MS = Date.UTC(2026, 10, 11, 8, 0, 0);
const idAt = (n: number): string => (BigInt(BASE_MS + n * 60_000) << 22n).toString();
const postText = (n: number): string => `hiring post ${n} — Jakarta`;
const urnAt = (n: number): string => `urn:li:activity:${idAt(n)}`;

/** One flight line. */
const row = (id: string, payload: unknown): string => `${id}:${JSON.stringify(payload)}`;

let cardSeq = 0;

/** One capture-shaped card: the id row carries the urn, the marker $-refs it. */
const cardBody = (id: string, text: string): string => {
  cardSeq += 1;
  const n = cardSeq * 10;
  return [
    row(String(n), { tracking: { activityUrn: { urn: `urn:li:activity:${id}` } } }),
    row(String(n + 1), [
      "$",
      "$Lmark",
      null,
      {
        viewTrackingSpecs: { viewName: "feed-commentary", legacyControlName: "commentary_text" },
        children: ["$", "$Ldiv", null, { textProps: { children: [text] } }],
        interactionTypes: `$${n}`,
      },
    ]),
  ].join("\n");
};

/** Drain the walk's async body reads: one setImmediate tick per flush. */
const flush = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));

/** One parked response body: text() resolves only when the test releases it. */
interface StagedBody {
  body: string;
  promise: Promise<string>;
  resolve: (body: string) => void;
}

function deferredBody(body: string): StagedBody {
  let resolve!: (body: string) => void;
  const promise = new Promise<string>((r) => {
    resolve = r;
  });
  return { body, promise, resolve };
}

/**
 * The staged context: goto fires every staged response synchronously in
 * array (fire) order; the round-1 settle wait releases the parked text()
 * promises in reverse and flushes, so completion order is the exact
 * reverse of fire order before the walk next observes the map.
 */
function stagedContext(bodies: readonly StagedBody[]): {
  context: ContextLike;
  gotos: string[];
  clicks: number[];
  closed: { value: boolean };
} {
  const listeners: Array<(response: ResponseLike) => void> = [];
  const gotos: string[] = [];
  const clicks: number[] = [];
  const closed = { value: false };
  let currentUrl = "";
  let released = false;
  const releaseReverse = (): void => {
    if (released) return;
    released = true;
    for (let index = bodies.length - 1; index >= 0; index -= 1) {
      const staged = bodies[index];
      if (staged !== undefined) staged.resolve(staged.body);
    }
  };
  const page: PageLike = {
    url: () => (currentUrl === "" ? "about:blank" : currentUrl),
    goto: async (url) => {
      gotos.push(url);
      currentUrl = url;
      for (const staged of bodies) {
        const response: ResponseLike = {
          url: () => FLAGSHIP_SEARCH_URL,
          status: () => 200,
          text: () => staged.promise,
        };
        for (const listener of listeners) listener(response);
      }
      return undefined;
    },
    waitForFunction: async () => undefined,
    content: async () => "<html></html>",
    on: (_event, listener) => {
      listeners.push(listener);
      return undefined;
    },
    locator: () => {
      const handle: LocatorLike = {
        first: () => handle,
        waitFor: async () => undefined,
        click: async () => {
          clicks.push(clicks.length + 1);
        },
      };
      return handle;
    },
    evaluate: async (script: string) => {
      // The probe/scroll snippets answer with a report string; the only
      // other evaluate the walk makes is the liveness post count.
      if (script === DOM_PROBE_JS || script === SCROLL_JS) return "{}";
      return 1;
    },
    waitForTimeout: async (ms: number) => {
      if (ms === LINKEDIN_SETTLE_MS) releaseReverse();
      await flush();
      await flush();
    },
    close: async () => {
      closed.value = true;
    },
  };
  const context: ContextLike = {
    newPage: async (): Promise<PageLike> => page,
    addInitScript: async () => undefined,
    close: async () => undefined,
  };
  return { context, gotos, clicks, closed };
}

describe("walkLinkedInSurface", () => {
  it("folds the seen streak in fire order when bodies complete in reverse (N046)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    // Fire order: body 1 fresh, bodies 2-4 seen. Reverse completion would
    // fold seen, seen, seen, fresh (streak 0, no stop) if the sequence were
    // minted at completion; fire-time minting folds fresh, seen, seen, seen
    // (streak 3) and the seen-stop breaks after round 1.
    const bodies: StagedBody[] = [
      deferredBody(cardBody(idAt(1), postText(1))),
      deferredBody(cardBody(idAt(2), postText(2))),
      deferredBody(cardBody(idAt(3), postText(3))),
      deferredBody(cardBody(idAt(4), postText(4))),
    ];
    const seenIds = new Set([2, 3, 4].map(urnAt));
    const { context, gotos, clicks, closed } = stagedContext(bodies);
    const surface: LinkedinSurface = { type: "linkedin", value: "#race" };
    const posts = await walkLinkedInSurface(context, surface, {
      scrollRounds: 3,
      seenIds,
      captureOrdinal: { value: 0 },
    });
    assert.deepEqual(gotos, [buildContentSearchUrl("#race")]);
    assert.deepEqual(clicks, [1]); // the seen-stop broke after round 1 — no round 2 click
    assert.deepEqual(
      posts.map((post) => post.id),
      [4, 3, 2, 1].map(urnAt), // arrival (completion) order in the returned map
    );
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.some((line) => line.endsWith(`seen-stop: ${urnAt(4)}`)));
    assert.equal(
      lines.some((line) => line.endsWith(`seen-stop: ${urnAt(2)}`)),
      false,
    );
    assert.ok(
      lines.some((line) => /OK — 4 post\(s\) from 4 response\(s\).*1 click\(s\) fired/.test(line)),
    );
    assert.equal(closed.value, true); // teardown on the seen-stop path
  });
});
