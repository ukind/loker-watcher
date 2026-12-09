import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Surface } from "../src/config-file.js";
import {
  type KeywordPair,
  pairKey,
  pendingJudgeTasks,
  resolveJudgeTasks,
} from "../src/judge-tasks.js";
import type { Post } from "../src/types.js";

const DESIGN = [
  "graphic designer",
  "graphic design",
  "desainer grafis",
  "ui designer",
  "ux designer",
  "product designer",
  "visual designer",
];

const GLOBAL_PAIR: KeywordPair = {
  keywords: ["frontend", "react"],
  negativeKeywords: ["internship"],
};
const GLOBAL_KEY = pairKey(GLOBAL_PAIR);

const CONFIG_SURFACES: Surface[] = [
  { type: "tag", value: "hiring" },
  { type: "linkedin", value: "design jakarta", keywords: DESIGN },
  { type: "linkedin", value: "graphic indonesia", keywords: DESIGN },
  { type: "url", value: "https://www.threads.com/@hiresflow", negativeKeywords: ["outsourcing"] },
];

function makePost(id: string, surfaces?: Surface[]): Post {
  return {
    id,
    platform: "threads",
    text: `post ${id}`,
    author: "author",
    permalink: `https://www.threads.com/@author/post/${id}`,
    timestamp: "2026-12-09T00:00:00.000Z",
    ...(surfaces !== undefined ? { surfaces } : {}),
  };
}

describe("pairKey", () => {
  it("is the exact JSON of [keywords, negativeKeywords]", () => {
    assert.equal(pairKey({ keywords: ["a", "b"], negativeKeywords: [] }), '[["a","b"],[]]');
  });

  it("keeps term order significant", () => {
    assert.notEqual(
      pairKey({ keywords: ["a", "b"], negativeKeywords: [] }),
      pairKey({ keywords: ["b", "a"], negativeKeywords: [] }),
    );
  });
});

describe("resolveJudgeTasks", () => {
  it("judges an unstamped post against the global pair with no sharing surfaces", () => {
    const tasks = resolveJudgeTasks([makePost("1")], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, GLOBAL_PAIR.keywords);
    assert.deepEqual(tasks[0]?.negativeKeywords, GLOBAL_PAIR.negativeKeywords);
    assert.deepEqual(tasks[0]?.surfaces, []);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
  });

  it("falls back per key: a keywords-only surface keeps the global veto", () => {
    const post = makePost("2", [{ type: "linkedin", value: "design jakarta" }]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, DESIGN);
    assert.deepEqual(tasks[0]?.negativeKeywords, GLOBAL_PAIR.negativeKeywords);
    assert.deepEqual(tasks[0]?.surfaces, [{ type: "linkedin", value: "design jakarta" }]);
  });

  it("falls back per key: a negatives-only surface keeps global keywords", () => {
    const stamp: Surface = { type: "url", value: "https://www.threads.com/@hiresflow" };
    const tasks = resolveJudgeTasks([makePost("3", [stamp])], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.keywords, GLOBAL_PAIR.keywords);
    assert.deepEqual(tasks[0]?.negativeKeywords, ["outsourcing"]);
  });

  it("emits one task per distinct pair for a multi-surface post, in stamp order", () => {
    const post = makePost("4", [
      { type: "tag", value: "hiring" },
      { type: "linkedin", value: "design jakarta" },
    ]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 2);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
    assert.deepEqual(tasks[0]?.surfaces, [{ type: "tag", value: "hiring" }]);
    assert.deepEqual(tasks[1]?.keywords, DESIGN);
    assert.deepEqual(tasks[1]?.surfaces, [{ type: "linkedin", value: "design jakarta" }]);
  });

  it("merges sharing surfaces when two stamps resolve to the same pair", () => {
    const post = makePost("5", [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "graphic indonesia" },
    ]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0]?.surfaces, [
      { type: "linkedin", value: "design jakarta" },
      { type: "linkedin", value: "graphic indonesia" },
    ]);
  });

  it("resolves an unconfigured stamp to the global pair with no sharing surfaces", () => {
    const post = makePost("6", [{ type: "tag", value: "left-the-config" }]);
    const tasks = resolveJudgeTasks([post], CONFIG_SURFACES, GLOBAL_PAIR);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0]?.pairKey, GLOBAL_KEY);
    assert.deepEqual(tasks[0]?.surfaces, []);
  });

  it("resolves duplicate configured surfaces first-wins", () => {
    const surfaces: Surface[] = [
      { type: "linkedin", value: "design jakarta", keywords: ["first"] },
      { type: "linkedin", value: "design jakarta", keywords: ["second"] },
    ];
    const post = makePost("7", [{ type: "linkedin", value: "design jakarta" }]);
    const tasks = resolveJudgeTasks([post], surfaces, GLOBAL_PAIR);
    assert.deepEqual(tasks[0]?.keywords, ["first"]);
  });
});

describe("pendingJudgeTasks", () => {
  const designPost = makePost("8", [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "design jakarta" },
  ]);
  const tasks = resolveJudgeTasks([designPost], CONFIG_SURFACES, GLOBAL_PAIR);
  const designKey = pairKey({ keywords: DESIGN, negativeKeywords: GLOBAL_PAIR.negativeKeywords });

  it("keeps every task for a post with no seen record", () => {
    assert.equal(pendingJudgeTasks(tasks, {}, {}, GLOBAL_KEY).length, 2);
  });

  it("drops only the recorded pair for a partially judged post", () => {
    const pending = pendingJudgeTasks(
      tasks,
      {},
      { "8": { [GLOBAL_KEY]: "2026-12-09T00:00:00.000Z" } },
      GLOBAL_KEY,
    );
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, designKey);
  });

  it("treats a legacy seen post as done for the global pair only", () => {
    const pending = pendingJudgeTasks(tasks, { "8": "2026-12-09T00:00:00.000Z" }, {}, GLOBAL_KEY);
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, designKey);
  });

  it("lets the pair record decide when a record exists, even for legacy seen posts", () => {
    const pending = pendingJudgeTasks(
      tasks,
      { "8": "2026-12-09T00:00:00.000Z" },
      { "8": { [designKey]: "2026-12-09T00:00:00.000Z" } },
      GLOBAL_KEY,
    );
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.pairKey, GLOBAL_KEY);
  });
});
