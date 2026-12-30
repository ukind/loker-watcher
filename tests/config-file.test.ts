import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { loadWatcherConfig, resolveSurfaces } from "../src/config-file.js";

const VALID = {
  keywords: ["react"],
  candidateTerms: ["developer"],
  surfaces: [
    { type: "tag", value: "hiring" },
    { type: "linkedin", value: "hiring indonesia" },
    { type: "linkedin", value: "hiring jakarta" },
    { type: "linkedin", value: "hiring developer indonesia" },
    { type: "linkedin", value: "hiring engineer jakarta" },
    { type: "linkedin", value: "react indonesia" },
  ],
  platforms: { linkedin: true, threads: true, glints: false },
  recencyHours: 72,
};

let dir: string | undefined;
after(async () => {
  if (dir !== undefined) await rm(dir, { recursive: true, force: true });
});

async function writeConfig(value: unknown): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-config-"));
  const path = join(dir, "watcher.config.json");
  await writeFile(path, JSON.stringify(value), "utf8");
  return path;
}

/** Write a file verbatim, for the cases that must NOT be valid JSON. */
async function writeRawConfig(text: string): Promise<string> {
  dir ??= await mkdtemp(join(tmpdir(), "lw-config-"));
  const path = join(dir, "watcher.config.json");
  await writeFile(path, text, "utf8");
  return path;
}

describe("loadWatcherConfig — happy path", () => {
  it("loads the committed config file", async () => {
    const config = await loadWatcherConfig("watcher.config.json");
    assert.ok(config.keywords.length > 0);
    assert.ok(config.surfaces.length > 0);
    // Operator-editable committed data (c56569c/a493b8c flipped threads to
    // false): pin the stable half — linkedin must stay on (the PC leg feeds
    // the hosted run) — and accept either threads value.
    // Platforms are operator-editable committed data — both flags have
    // flipped in the past. Pin the shape, not the values: the loader
    // must admit any boolean combination.
    assert.equal(typeof config.platforms.linkedin, "boolean");
    assert.equal(typeof config.platforms.threads, "boolean");
    assert.equal(typeof config.platforms.glints, "boolean");
    assert.equal(config.recencyHours, 72);
    // N089: the wake band is operator-editable committed data, exactly
    // like the platforms flags above — pin the shape, not the values.
    assert.equal(typeof config.linkedinWakeMinMinutes, "number");
    assert.ok(config.linkedinWakeMinMinutes >= 1);
    assert.equal(typeof config.linkedinWakeMaxMinutes, "number");
    assert.ok(config.linkedinWakeMaxMinutes >= 1);
  });

  it("keeps every configured surface", async () => {
    const config = await loadWatcherConfig("watcher.config.json");
    const tags = config.surfaces.filter((s) => s.type === "tag");
    const urls = config.surfaces.filter((s) => s.type === "url");
    assert.ok(tags.length >= 3);
    assert.ok(urls.length >= 2);
  });
});

describe("loadWatcherConfig — failures", () => {
  it("throws when the file is missing", async () => {
    await assert.rejects(
      () => loadWatcherConfig("watcher.config.does-not-exist.json"),
      /source of truth/,
    );
  });

  it("throws when the file is not JSON", async () => {
    const path = await writeRawConfig("{ not json");
    await assert.rejects(() => loadWatcherConfig(path), /is not valid JSON/);
  });

  it("rejects an unknown top-level key", async () => {
    const path = await writeConfig({ ...VALID, keyword: ["react"] });
    await assert.rejects(() => loadWatcherConfig(path), /unknown key "keyword"/);
  });

  it("rejects an empty surfaces array", async () => {
    const path = await writeConfig({ ...VALID, surfaces: [] });
    await assert.rejects(() => loadWatcherConfig(path), /surfaces.*must not be empty/);
  });

  it("rejects an empty keywords array", async () => {
    const path = await writeConfig({ ...VALID, keywords: [] });
    await assert.rejects(() => loadWatcherConfig(path), /keywords.*must not be empty/);
  });

  it("rejects an unknown surface type", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "profile", value: "hiresflow" }],
    });
    await assert.rejects(() => loadWatcherConfig(path), /surface "type" must be/);
  });

  it("rejects a non-threads.com URL", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "url", value: "https://example.com/feed" }],
    });
    await assert.rejects(() => loadWatcherConfig(path), /must be https:\/\/www\.threads\.com/);
  });

  it("rejects a relative URL", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "url", value: "/@hiresflow" }],
    });
    await assert.rejects(() => loadWatcherConfig(path), /not an absolute URL/);
  });

  it("rejects a non-positive recencyHours", async () => {
    const path = await writeConfig({ ...VALID, recencyHours: 0 });
    await assert.rejects(() => loadWatcherConfig(path), /recencyHours.*positive/);
  });

  it('defaults reasoningEffort to "medium" when absent', async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    assert.equal(config.reasoningEffort, "medium");
  });

  it("normalizes reasoningEffort case-insensitively", async () => {
    const path = await writeConfig({ ...VALID, reasoningEffort: "HIGH" });
    const config = await loadWatcherConfig(path);
    assert.equal(config.reasoningEffort, "high");
  });

  it("rejects an invalid reasoningEffort value", async () => {
    const path = await writeConfig({ ...VALID, reasoningEffort: "extreme" });
    await assert.rejects(() => loadWatcherConfig(path), /reasoningEffort/);
  });

  it("rejects a non-string reasoningEffort value", async () => {
    const path = await writeConfig({ ...VALID, reasoningEffort: 123 });
    await assert.rejects(() => loadWatcherConfig(path), /reasoningEffort/);
  });

  it("allows an empty candidateTerms array", async () => {
    const path = await writeConfig({ ...VALID, candidateTerms: [] });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.candidateTerms, []);
  });

  it("defaults negativeKeywords to [] when absent", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.negativeKeywords, []);
  });

  it("accepts a non-empty negativeKeywords array", async () => {
    const path = await writeConfig({ ...VALID, negativeKeywords: ["internship", "outsourcing"] });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.negativeKeywords, ["internship", "outsourcing"]);
  });

  it("allows an empty negativeKeywords array", async () => {
    const path = await writeConfig({ ...VALID, negativeKeywords: [] });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.negativeKeywords, []);
  });

  it("rejects a non-array negativeKeywords", async () => {
    const path = await writeConfig({ ...VALID, negativeKeywords: "internship" });
    await assert.rejects(() => loadWatcherConfig(path), /negativeKeywords.*must be an array/);
  });

  it("rejects a blank negativeKeywords item", async () => {
    const path = await writeConfig({ ...VALID, negativeKeywords: ["   "] });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /negativeKeywords.*must contain only non-empty strings/,
    );
  });

  it("rejects an empty linkedin surface value", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "linkedin", value: "   " }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface "value" must be a non-empty string/,
    );
  });

  it("rejects a non-string linkedin surface value", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "linkedin", value: 123 }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface "value" must be a non-empty string/,
    );
  });
});

describe("resolveSurfaces", () => {
  it("builds the tag-page URL and label", () => {
    const resolved = resolveSurfaces([{ type: "tag", value: "hiring" }]);
    assert.deepEqual(resolved, [
      {
        platform: "threads",
        label: "tag/hiring",
        url: "https://www.threads.com/tag/hiring",
        type: "tag",
        value: "hiring",
      },
    ]);
  });

  it("uses a url surface verbatim", () => {
    const url = "https://www.threads.com/@hiresflow";
    const resolved = resolveSurfaces([{ type: "url", value: url }]);
    assert.deepEqual(resolved, [{ platform: "threads", label: url, url, type: "url", value: url }]);
  });

  it("percent-encodes a tag that needs it", () => {
    const resolved = resolveSurfaces([{ type: "tag", value: "a b" }]);
    assert.equal(resolved[0]?.url, "https://www.threads.com/tag/a%20b");
  });

  it("fails visibly when a linkedin surface reaches resolveSurfaces (the PC fetch leg consumes them raw)", () => {
    assert.throws(
      () => resolveSurfaces([{ type: "linkedin", value: "#hiring" }]),
      /linkedin surface "#hiring" reached resolveSurfaces/,
    );
  });

  it("fails visibly when a glints surface reaches resolveSurfaces (the glints walk consumes them raw)", () => {
    assert.throws(
      () => resolveSurfaces([{ type: "glints", value: "react jakarta" }]),
      /glints surface "react jakarta" reached resolveSurfaces/,
    );
  });
});

describe("scrollRounds", () => {
  it("defaults to 8 when absent", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    assert.equal(config.scrollRounds, 8);
  });

  it("accepts a positive integer", async () => {
    const path = await writeConfig({ ...VALID, scrollRounds: 5 });
    const config = await loadWatcherConfig(path);
    assert.equal(config.scrollRounds, 5);
  });

  it("rejects a fractional value", async () => {
    const path = await writeConfig({ ...VALID, scrollRounds: 5.5 });
    await assert.rejects(() => loadWatcherConfig(path), /"scrollRounds" must be an integer >= 1/);
  });

  it("rejects zero", async () => {
    const path = await writeConfig({ ...VALID, scrollRounds: 0 });
    await assert.rejects(() => loadWatcherConfig(path), /"scrollRounds" must be an integer >= 1/);
  });

  it("rejects a non-numeric value", async () => {
    const path = await writeConfig({ ...VALID, scrollRounds: "five" });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"scrollRounds" must be an integer >= 1, got "five"/,
    );
  });
});

describe("linkedinWakeMinutes", () => {
  it("applies the >= 1 shape bound to both keys when absent (N089 — the loader default stays unpinned operator-adjacent data)", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    // N089: this case pins the LOADER DEFAULT path (code, not operator
    // data) — the de-pin keeps one assertion shape for the wake keys
    // across the file. The 60/60 default stays covered indirectly
    // (tests/linkedin-behavior.test.ts degenerate band, the watch suite's
    // flat-60 case), never re-pinned by value here.
    assert.equal(typeof config.linkedinWakeMinMinutes, "number");
    assert.ok(config.linkedinWakeMinMinutes >= 1);
    assert.equal(typeof config.linkedinWakeMaxMinutes, "number");
    assert.ok(config.linkedinWakeMaxMinutes >= 1);
  });

  it("accepts positive integers", async () => {
    const path = await writeConfig({
      ...VALID,
      linkedinWakeMinMinutes: 55,
      linkedinWakeMaxMinutes: 65,
    });
    const config = await loadWatcherConfig(path);
    assert.equal(config.linkedinWakeMinMinutes, 55);
    assert.equal(config.linkedinWakeMaxMinutes, 65);
  });

  it("accepts a partial band — an absent key defaults to 60", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMinMinutes: 55 });
    const config = await loadWatcherConfig(path);
    assert.equal(config.linkedinWakeMinMinutes, 55);
    assert.equal(config.linkedinWakeMaxMinutes, 60);
  });

  it("rejects a fractional min", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMinMinutes: 2.5 });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"linkedinWakeMinMinutes" must be an integer >= 1/,
    );
  });

  it("rejects zero", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMaxMinutes: 0 });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"linkedinWakeMaxMinutes" must be an integer >= 1/,
    );
  });

  it("rejects a non-numeric value with the got-clause", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMinMinutes: "sixty" });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"linkedinWakeMinMinutes" must be an integer >= 1, got "sixty"/,
    );
  });

  it("rejects an explicit null (absence is omission, not null)", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMaxMinutes: null });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"linkedinWakeMaxMinutes" must be an integer >= 1, got null/,
    );
  });

  it("rejects a negative value", async () => {
    const path = await writeConfig({ ...VALID, linkedinWakeMinMinutes: -5 });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"linkedinWakeMinMinutes" must be an integer >= 1/,
    );
  });
});

describe("platforms", () => {
  it("rejects a missing platforms block", async () => {
    const path = await writeConfig({ ...VALID, platforms: undefined });
    await assert.rejects(() => loadWatcherConfig(path), /"platforms" must be an object/);
  });

  it("rejects a missing platforms.linkedin member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { threads: true },
    });
    await assert.rejects(() => loadWatcherConfig(path), /"platforms\.linkedin" is required/);
  });

  it("rejects a missing platforms.threads member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true },
    });
    await assert.rejects(() => loadWatcherConfig(path), /"platforms\.threads" is required/);
  });

  it("rejects a non-boolean platforms.linkedin member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: "yes", threads: true },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"platforms\.linkedin" must be a boolean, got "yes"/,
    );
  });

  it("rejects a non-boolean platforms.threads member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: 1 },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"platforms\.threads" must be a boolean, got 1/,
    );
  });

  it("accepts both platforms off", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: false, threads: false, glints: false },
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.platforms, { linkedin: false, threads: false, glints: false });
  });

  it("accepts each single platform off", async () => {
    for (const platforms of [
      { linkedin: false, threads: true, glints: false },
      { linkedin: true, threads: false, glints: false },
    ]) {
      const path = await writeConfig({ ...VALID, platforms });
      const config = await loadWatcherConfig(path);
      assert.deepEqual(config.platforms, platforms);
    }
  });

  it("rejects a missing platforms.glints member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true },
    });
    await assert.rejects(() => loadWatcherConfig(path), /"platforms\.glints" is required/);
  });

  it("rejects a non-boolean platforms.glints member", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true, glints: "yes" },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /"platforms\.glints" must be a boolean, got "yes"/,
    );
  });
});

describe("linkedin surface count (at least one)", () => {
  const LINKEDIN_ONLY_PLATFORMS = { linkedin: true, threads: false, glints: false };
  const FIVE = [
    { type: "linkedin", value: "hiring indonesia" },
    { type: "linkedin", value: "hiring jakarta" },
    { type: "linkedin", value: "hiring developer indonesia" },
    { type: "linkedin", value: "hiring engineer jakarta" },
    { type: "linkedin", value: "react indonesia" },
  ];

  it("accepts five linkedin surfaces and keeps their values", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: FIVE,
      platforms: LINKEDIN_ONLY_PLATFORMS,
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, FIVE);
  });

  it("accepts one linkedin surface", async () => {
    const ONE = [{ type: "linkedin", value: "hiring indonesia" }];
    const path = await writeConfig({ ...VALID, surfaces: ONE, platforms: LINKEDIN_ONLY_PLATFORMS });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, ONE);
  });

  it("accepts four linkedin surfaces", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: FIVE.slice(0, 4),
      platforms: LINKEDIN_ONLY_PLATFORMS,
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, FIVE.slice(0, 4));
  });

  it("accepts six linkedin surfaces", async () => {
    const SIX = [...FIVE, { type: "linkedin", value: "engineer indonesia" }];
    const path = await writeConfig({ ...VALID, surfaces: SIX, platforms: LINKEDIN_ONLY_PLATFORMS });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, SIX);
  });

  it("accepts five linkedin surfaces mixed with threads surfaces", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring" },
        ...FIVE,
        { type: "url", value: "https://www.threads.com/@hiresflow" },
      ],
    });
    const config = await loadWatcherConfig(path);
    assert.equal(config.surfaces.filter((s) => s.type === "linkedin").length, 5);
    assert.equal(config.surfaces.filter((s) => s.type === "tag" || s.type === "url").length, 2);
  });

  it("rejects zero linkedin surfaces", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring" },
        { type: "url", value: "https://www.threads.com/@hiresflow" },
      ],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /0 linkedin surface\(s\) — platform "linkedin" is enabled/,
    );
  });

  // The old FRD-five spread pin is DELETED:
  // it pinned operator-editable committed data (the doctrine stated in the
  // happy-path block above — pin the shape, not the values) and was already
  // red before this change (operator edit a5af2a6 put "react jakarta" first).
});

describe("glints surfaces", () => {
  it("accepts glints surfaces and keeps their values", async () => {
    const GLINTS = [
      { type: "glints", value: "react jakarta" },
      { type: "glints", value: "developer indonesia" },
    ];
    const path = await writeConfig({ ...VALID, surfaces: [...VALID.surfaces, ...GLINTS] });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces.slice(-2), GLINTS);
  });

  it("accepts the reserved 'all' value (the main-board query)", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "glints", value: "all" }],
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces.at(-1), { type: "glints", value: "all" });
  });

  it("rejects an empty glints surface value", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "glints", value: "  " }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface "value" must be a non-empty string/,
    );
  });
});

describe("surface count per enabled platform (the flag-aware rule)", () => {
  it("rejects zero glints surfaces when glints is enabled", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: true, glints: true },
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /0 glints surface\(s\) — platform "glints" is enabled/,
    );
  });

  it("accepts zero glints surfaces when glints is disabled (the spike-gate shape)", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    assert.equal(config.platforms.glints, false);
  });

  it("accepts zero linkedin surfaces when linkedin is disabled (the threads+glints shape)", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring" },
        { type: "glints", value: "react jakarta" },
      ],
      platforms: { linkedin: false, threads: true, glints: true },
    });
    const config = await loadWatcherConfig(path);
    assert.equal(config.surfaces.filter((s) => s.type === "linkedin").length, 0);
  });

  it("rejects zero threads surfaces when threads is enabled", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: VALID.surfaces.filter((s) => s.type === "linkedin"),
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /0 threads surface\(s\) — platform "threads" is enabled/,
    );
  });

  it("accepts every platform off with surfaces listed (the parked shape)", async () => {
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: false, threads: false, glints: false },
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.platforms, { linkedin: false, threads: false, glints: false });
  });
});

describe("duplicate surfaces (email-per-surface: the notify loop groups on type|value)", () => {
  it("warns once naming the duplicate and still loads the config", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "tag", value: "hiring" }],
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, [...VALID.surfaces, { type: "tag", value: "hiring" }]);
    const dupes = warns.mock.calls
      .map((call) => call.arguments.join(" "))
      .filter((line) => /duplicate surface/.test(line));
    assert.equal(dupes.length, 1);
    assert.match(dupes[0] ?? "", /duplicate surface tag "hiring"/);
  });

  it("warns once even when a surface is listed three times", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const path = await writeConfig({
      ...VALID,
      platforms: { linkedin: true, threads: false, glints: false },
      surfaces: [
        { type: "linkedin", value: "hiring react" },
        { type: "linkedin", value: "hiring react" },
        { type: "linkedin", value: "hiring react" },
        { type: "linkedin", value: "hiring indonesia" },
        { type: "linkedin", value: "hiring jakarta" },
      ],
    });
    await loadWatcherConfig(path);
    const dupes = warns.mock.calls
      .map((call) => call.arguments.join(" "))
      .filter((line) => /duplicate surface/.test(line));
    assert.equal(dupes.length, 1);
    assert.match(dupes[0] ?? "", /duplicate surface linkedin "hiring react"/);
  });

  it("stays quiet when every surface is distinct", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const path = await writeConfig({ ...VALID });
    await loadWatcherConfig(path);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(lines.every((line) => !/duplicate surface/.test(line)));
  });

  it("routes duplicate warnings to the injected sink and keeps them off the console", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const sunk: string[] = [];
    const path = await writeConfig({
      ...VALID,
      surfaces: [...VALID.surfaces, { type: "tag", value: "hiring" }],
    });
    const config = await loadWatcherConfig(path, (message) => {
      sunk.push(message);
    });
    assert.deepEqual(config.surfaces, [...VALID.surfaces, { type: "tag", value: "hiring" }]);
    assert.equal(sunk.length, 1);
    assert.match(sunk[0] ?? "", /duplicate surface tag "hiring"/);
    const consoleDupes = warns.mock.calls
      .map((call) => call.arguments.join(" "))
      .filter((line) => /duplicate surface/.test(line));
    assert.deepEqual(consoleDupes, []);
  });
});

describe("per-surface keyword lists", () => {
  it("attaches declared non-empty lists to the surface", async () => {
    const surfaces = [
      { type: "tag", value: "hiring", keywords: ["design"] },
      { type: "linkedin", value: "hiring indonesia", negativeKeywords: ["internship"] },
    ];
    const path = await writeConfig({ ...VALID, surfaces });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces, surfaces);
  });

  it("attaches no list keys when both lists are absent", async () => {
    const path = await writeConfig({ ...VALID });
    const config = await loadWatcherConfig(path);
    for (const surface of config.surfaces) {
      assert.equal("keywords" in surface, false);
      assert.equal("negativeKeywords" in surface, false);
    }
  });

  it("attaches no list keys when both lists are empty", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [
        { type: "tag", value: "hiring", keywords: [], negativeKeywords: [] },
        { type: "linkedin", value: "hiring indonesia" },
      ],
    });
    const config = await loadWatcherConfig(path);
    assert.deepEqual(config.surfaces[0], { type: "tag", value: "hiring" });
  });

  it("rejects a non-array surface keywords list naming surface and key", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "tag", value: "hiring", keywords: "design" }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface tag "hiring" "keywords" must be an array/,
    );
  });

  it("rejects a blank surface negativeKeywords item naming surface and key", async () => {
    const path = await writeConfig({
      ...VALID,
      surfaces: [{ type: "linkedin", value: "hiring indonesia", negativeKeywords: ["   "] }],
    });
    await assert.rejects(
      () => loadWatcherConfig(path),
      /surface linkedin "hiring indonesia" "negativeKeywords" must contain only non-empty strings/,
    );
  });

  it("committed config carries the design lists on the design surfaces", async () => {
    const config = await loadWatcherConfig("watcher.config.json");
    const design = [
      "graphic designer",
      "graphic design",
      "desainer grafis",
      "ui designer",
      "ux designer",
      "product designer",
      "visual designer",
    ];
    for (const value of ["design jakarta"]) {
      const surface = config.surfaces.find((s) => s.value === value);
      assert.deepEqual(surface?.keywords, design);
      assert.equal(surface !== undefined && "negativeKeywords" in surface, false);
    }
    // The narrow `graphic indonesia` design surface was replaced (a1738165)
    // by the broad generic `indonesia` surface: it exists and carries no
    // per-surface keyword list.
    const replacement = config.surfaces.find((s) => s.value === "indonesia");
    assert.notEqual(replacement, undefined);
    assert.equal(replacement !== undefined && "keywords" in replacement, false);
    assert.equal(replacement !== undefined && "negativeKeywords" in replacement, false);
  });
});
