---
date: 2026-12-13T13:51:54+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints relevant posts reach email"
tags: [plan, glints, judge, email, index]
status: ready
parent: ".rpiv/artifacts/designs/2026-12-13_12-13-31_glints-relevant-posts-reach-email.md"
phase_count: 1
phases:
  - { n: 1, title: "Parallel email collection + focused test matrix", files: [src/index.ts, tests/index-glints.test.ts], depends_on: [] }
last_updated: 2026-12-13T13:51:54+0700
last_updated_by: Yogiswara Utama
---

# Glints relevant posts reach email Implementation Plan

## Overview

Split the single relevant+located filter in `runWatcher` into two parallel collections. `relevantLocatedRecords`/`relevantLocatedMatches` keep stats and the judge log. `emailRecords`/`emailMatches` drive Gate 2, notify grouping, and the return count, admitting Glints records with `relevant=true` regardless of `locationOk`. Judge, prompts, verdict shape, and stamp routing stay untouched.

Design artifact: `.rpiv/artifacts/designs/2026-12-13_12-13-31_glints-relevant-posts-reach-email.md` (status: ready). This plan inherits its single slice as a single phase (1:1) and copies its Success Criteria unchanged.

## Desired End State

```ts
// Sole Glints post, verdict { relevant: true, locationOk: false }, stamped glints|all
const run = await runWatcher(deps);
// run         === { judged: 1, matches: 1, skipped: 0, saved: true }
// subjects    === ['1 new job post — glints: "all"']   // subject suffix renders the surface (src/email.ts:58-71); [glints] is the digest BODY token (src/email.ts:160), not the subject
// log line    === "judge: 1 candidate(s) judged, 1 task(s), 0 relevant+located, skipped: 0 pending pair(s)"
// no heartbeat subject; state file contains the Glints id (persist after send)
```

## What We're NOT Doing

- Judge/prompts/verdict-shape changes; `JudgedPost` flag (Option 3); helper in `src/email.ts` (Option 2); stamp-keyed eligibility (Option 4, blocked by first-wins stamp `src/fetch-glints.ts:390-399`).
- `glints/all` split; Threads/LinkedIn gate change; stats/log-line change; heartbeat change; orphan semantics change (unstamped Glints keeps current PC-loop wording — out of scope).
- Capture-replay in `npm test`: `captures/20261212T043135Z/003-all.json` is untracked local data, manual verification only.

## Phase 1: Parallel email collection + focused test matrix

### Overview
Split the single relevant+located filter in `runWatcher` into two parallel collections: `relevantLocatedRecords`/`relevantLocatedMatches` keep stats and the judge log, while `emailRecords`/`emailMatches` drive Gate 2, notify grouping, and the return count. Within the phase, rename first, then add the email collection, then rewire the three consumers — a partial rewire is the top failure mode (Gate 2 moved, grouping not = silent loss with `matches:1`). Judge, prompts, verdict shape, and stamp routing stay untouched.

### Changes Required:

#### 1. Parallel email collection in runWatcher
**File**: `src/index.ts`
**Changes**: WatcherRun doc + parallel collections + three consumer rewires (Gate 2, grouping, return). Judge/email/heartbeat files untouched.

```diff
Hunk 1 (doc, :238-240):
-  /** Distinct posts with at least one relevant+located verdict. */
+  /** Distinct email-eligible posts with at least one relevant verdict (Glints posts ignore locationOk; Threads/LinkedIn require relevant+located). */
   matches: number;

Hunk 2 (collections + Gate 2, :563-584):
-  const relevantRecords = judged.filter((j) => j.verdict.relevant && j.verdict.locationOk);
-  // D6 count units: matches count distinct posts with a relevant+located
-  // verdict; skipped counts pending (post, pair) tasks, not posts.
-  const matches: Post[] = [];
-  const matchSeen = new Set<string>();
-  for (const record of relevantRecords) {
-    if (!matchSeen.has(record.post.id)) {
-      matchSeen.add(record.post.id);
-      matches.push(record.post);
-    }
-  }
+  const relevantLocatedRecords = judged.filter(
+    (j) => j.verdict.relevant && j.verdict.locationOk,
+  );
+  // Email eligibility (FR1/FR2): a Glints record needs only `relevant`;
+  // locationOk still gates Threads/LinkedIn records (FR3). Keyed on
+  // post.platform (minted once per platform, src/types.ts:20), never on
+  // stamps — stamps decide routing only (src/email.ts:118-123).
+  // Filtered from `judged`, not from relevantLocatedRecords: the
+  // located set is a subset of the email set.
+  const emailRecords = judged.filter(
+    (j) => j.verdict.relevant && (j.verdict.locationOk || j.post.platform === "glints"),
+  );
+  // D6 count units: relevantLocatedMatches counts distinct posts with a
+  // relevant+located verdict (stats + judge log); emailMatches counts
+  // distinct email-eligible posts (Gate 2 + WatcherRun.matches);
+  // skipped counts pending (post, pair) tasks, not posts.
+  const relevantLocatedMatches: Post[] = [];
+  const matchSeen = new Set<string>();
+  for (const record of relevantLocatedRecords) {
+    if (!matchSeen.has(record.post.id)) {
+      matchSeen.add(record.post.id);
+      relevantLocatedMatches.push(record.post);
+    }
+  }
+  const emailMatches: Post[] = [];
+  const emailSeen = new Set<string>();
+  for (const record of emailRecords) {
+    if (!emailSeen.has(record.post.id)) {
+      emailSeen.add(record.post.id);
+      emailMatches.push(record.post);
+    }
+  }
   const pendingPairCount = Object.values(pendingPairs).reduce(
     (count, pairs) => count + pairs.length,
     0,
   );
-  stats.relevantLocated = matches.length;
+  stats.relevantLocated = relevantLocatedMatches.length;
   stats.skipped = pendingPairCount;
   logger.log(
-    `judge: ${candidatePosts.length} candidate(s) judged, ${pendingTasks.length} task(s), ${matches.length} relevant+located, skipped: ${pendingPairCount} pending pair(s)`,
+    `judge: ${candidatePosts.length} candidate(s) judged, ${pendingTasks.length} task(s), ${relevantLocatedMatches.length} relevant+located, skipped: ${pendingPairCount} pending pair(s)`,
   );

-  if (matches.length === 0) {
+  if (emailMatches.length === 0) {

Hunk 3 (grouping, :632):
-      const { groups, orphans } = groupMatchesBySurface(relevantRecords, notifySurfaces);
+      const { groups, orphans } = groupMatchesBySurface(emailRecords, notifySurfaces);

Hunk 4 (return, :668):
-    { judged: candidatePosts.length, matches: matches.length, skipped: pendingPairCount },
+    { judged: candidatePosts.length, matches: emailMatches.length, skipped: pendingPairCount },
```
#### 2. Focused relevant-only test matrix
**File**: `tests/index-glints.test.ts`
**Changes**: Focused cases in/after "glints wiring" describe; system-keyword double modeled after `verdictByPair` (`tests/index-notify.test.ts:522-540`).

```ts
describe("glints relevant-only email eligibility", () => {
  const GLINTS_ALL_ONLY: WatcherConfig = {
    ...ALL_ONLY_CONFIG,
    surfaces: [{ type: "glints", value: "all" }],
  };

  it("a sole Glints relevant-only post sends one digest with `[glints]` body token, matches 1, judge log still 0 relevant+located, state saved", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const statePath = await tempStatePath("glints-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_ALL_ONLY,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [stampedAllPost(GLINTS_ALL_ID_A)],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, ["1 new job post — glints: \"all\""]);
    assert.ok(texts[0]?.includes("1. [glints] Glints hiring post"));
    const lines = logs.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some(
        (line) =>
          line ===
          "judge: 1 candidate(s) judged, 1 task(s), 0 relevant+located, skipped: 0 pending pair(s)",
      ),
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_A]);
  });

  it("a Threads relevant-only post still takes the Gate 2 heartbeat (FR3)", async () => {
    const statePath = await tempStatePath("threads-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: CONFIG,
      contextFactory: singlePageContextFactory(
        graphqlBody([{ id: id19(60), text: "Hiring: react developer, remote" }]),
      ),
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({ posts: [], leg: undefined }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    assert.ok(texts[0]?.includes("0 relevant + located"));
  });

  it("a LinkedIn relevant-only post still takes the Gate 2 heartbeat (FR3)", async () => {
    const statePath = await tempStatePath("linkedin-relevant-only.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...CONFIG,
        surfaces: [{ type: "linkedin", value: "#hiring" }],
        platforms: { linkedin: true, threads: false, glints: false },
      },
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([stampedLinkedinPost(linkedinIdNow)], "ok"),
      glintsFetch: recordingGlintsFetch({ posts: [], leg: undefined }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
    assert.equal(subjects.length, 1);
    assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    assert.ok(texts[0]?.includes("0 relevant + located"));
  });

  it("a Glints record with relevant=false sends no digest at either location verdict", async () => {
    for (const locationOk of [true, false]) {
      const statePath = await tempStatePath(`glints-irrelevant-${locationOk}.json`);
      const { transport, subjects } = recordingTransport();
      const run = await runWatcher({
        env: BASE_ENV,
        config: GLINTS_ALL_ONLY,
        contextFactory: async () => {
          throw new Error("no browser walk runs in this test");
        },
        linkedinFetch: async () => payloadRead([], "absent"),
        glintsFetch: recordingGlintsFetch({
          posts: [stampedAllPost(GLINTS_ALL_ID_A)],
          leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
        }),
        fetchFn: judgeFetch({ relevant: false, locationOk }),
        judgeAvailability: availabilityPassAll,
        transport,
        statePath,
        now: () => NOW,
      });
      assert.deepEqual(run, { judged: 1, matches: 0, skipped: 0, saved: true });
      assert.equal(subjects.length, 1);
      assert.ok(subjects[0]?.startsWith("loker-watcher: 0 new matches"));
    }
  });

  it("a Glints relevant-only orphan (retired stamp) warns once, matches 1, no heartbeat, state saved", async (t) => {
    const warns = t.mock.method(console, "warn", console.warn.bind(console));
    const statePath = await tempStatePath("glints-relevant-only-orphan.json");
    const { transport, subjects } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: GLINTS_ALL_ONLY,
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [glintsPost(GLINTS_ALL_ID_A, [{ type: "glints", value: "retired-surface" }])],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: judgeFetch({ relevant: true, locationOk: false }),
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.equal(subjects.length, 0);
    const lines = warns.mock.calls.map((call) => call.arguments.join(" "));
    assert.ok(
      lines.some((line) =>
        line.includes(
          `notify: match ${GLINTS_ALL_ID_A} carries no configured surface (glints/retired-surface)`,
        ),
      ),
    );
    assert.equal(
      lines.filter((line) =>
        line.includes(
          `notify: match ${GLINTS_ALL_ID_A} carries no configured surface`,
        ),
      ).length,
      1,
    );
    const stored = JSON.parse(await readFile(statePath, "utf8")) as AppState;
    assert.deepEqual(Object.keys(stored.seenPostIds), [GLINTS_ALL_ID_A]);
  });

  it("the same Glints post under two pairs counts once and routes only via the eligible pair record", async () => {
    // System-keyword discrimination (the verdictByPair shape,
    // tests/index-notify.test.ts:522-540): the design pair answers
    // relevant+unlocated (eligible for Glints), the global pair answers
    // irrelevant. If grouping received deduped posts, the dual-stamped
    // Post.surfaces would wrongly place the post in BOTH digests.
    const pairFetch = (async (_url: unknown, options?: unknown): Promise<Response> => {
      const body = JSON.parse((options as { body: string }).body) as {
        messages: Array<{ content: string }>;
      };
      const system = body.messages[0]?.content ?? "";
      const design = system.includes("graphic designer");
      const verdict: JudgeVerdict = design
        ? { relevant: true, locationOk: false }
        : { relevant: false, locationOk: false };
      const content = body.messages[1]?.content ?? "";
      if (content.includes("Judge each post below")) {
        return ok(JSON.stringify({}));
      }
      return ok(JSON.stringify(verdict));
    }) as unknown as typeof fetch;
    const statePath = await tempStatePath("glints-two-pair.json");
    const { transport, subjects, texts } = recordingTransport();

    const run = await runWatcher({
      env: BASE_ENV,
      config: {
        ...ALL_ONLY_CONFIG,
        surfaces: [
          { type: "glints", value: "all", keywords: ["graphic designer"] },
          { type: "glints", value: "design jakarta" },
        ],
      },
      contextFactory: async () => {
        throw new Error("no browser walk runs in this test");
      },
      linkedinFetch: async () => payloadRead([], "absent"),
      glintsFetch: recordingGlintsFetch({
        posts: [
          glintsPost(GLINTS_ALL_ID_A, [
            { type: "glints", value: "all" },
            { type: "glints", value: "design jakarta" },
          ]),
        ],
        leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
      }),
      fetchFn: pairFetch,
      judgeAvailability: availabilityPassAll,
      transport,
      statePath,
      now: () => NOW,
    });

    assert.deepEqual(run, { judged: 1, matches: 1, skipped: 0, saved: true });
    assert.deepEqual(subjects, ["1 new job post — glints: \"all\""]);
    assert.ok(texts[0]?.includes("1. [glints] Glints hiring post"));
  });

  it("a failed Glints relevant-only digest rejects before persist (FR8)", async () => {
    const statePath = await tempStatePath("glints-relevant-only-send-fails.json");
    const transport = {
      sendMail: async () => {
        throw new Error("smtp died");
      },
    } as unknown as Transporter;

    await assert.rejects(
      () =>
        runWatcher({
          env: BASE_ENV,
          config: GLINTS_ALL_ONLY,
          contextFactory: async () => {
            throw new Error("no browser walk runs in this test");
          },
          linkedinFetch: async () => payloadRead([], "absent"),
          glintsFetch: recordingGlintsFetch({
            posts: [stampedAllPost(GLINTS_ALL_ID_A)],
            leg: { status: "ok", detail: "1 surface(s) walked, 1 enriched of 1 candidates" },
          }),
          fetchFn: judgeFetch({ relevant: true, locationOk: false }),
          judgeAvailability: availabilityPassAll,
          transport,
          statePath,
          now: () => NOW,
        }),
      /email: failed to send: smtp died/,
    );
    await assert.rejects(() => readFile(statePath, "utf8"), /ENOENT/);
  });
});
```

### Success Criteria:

#### Automated Verification:
- [x] Type checking passes: `npm run typecheck`
- [x] Lint passes: `npm run lint`
- [x] Tests pass: `npm test`
- [x] Unused-export check passes: `npm run knip`
- [x] Circular-dependency check passes: `npm run check-circular`
- [x] Dependency check passes: `npm run check-deps`
- [x] Sole-Glints relevant-only pin present: `Select-String -Path tests/index-glints.test.ts -SimpleMatch '0 relevant+located'` returns >= 1 match
- [x] Email collection wired at all three consumers: `Select-String -Path src/index.ts -SimpleMatch 'emailMatches'` returns >= 3 matches and `Select-String -Path src/index.ts -SimpleMatch 'emailRecords'` returns >= 3 matches

#### Manual Verification:
- [ ] Deterministic capture replay (local only, never npm test): replay one real post from `captures/20261212T043135Z/003-all.json` through runWatcher with forced verdict {relevant:true, locationOk:false} via the single-post fallback seam; assert one [glints] body item, matches: 1, log 0 relevant+located, saved: true
- [ ] Bounded live run after deploy: first completed watch.yml run logs the Glints leg lines (leg lines only — not bypass proof; claim live bypass only against a known relevant-only fixture/capture)

---

## Testing Strategy

### Automated:
- Type checking: `npm run typecheck`
- Lint: `npm run lint`
- Tests: `npm test`
- Unused-export check: `npm run knip`
- Circular-dependency check: `npm run check-circular`
- Dependency check: `npm run check-deps`
- Sole-Glints relevant-only pin present: `Select-String -Path tests/index-glints.test.ts -SimpleMatch '0 relevant+located'` returns >= 1 match
- Email collection wired at all three consumers: `Select-String -Path src/index.ts -SimpleMatch 'emailMatches'` returns >= 3 matches and `Select-String -Path src/index.ts -SimpleMatch 'emailRecords'` returns >= 3 matches

### Manual Testing Steps:
1. Pin: sole Glints relevant-only -> `matches:1` AND judge log `0 relevant+located` (`src/index.ts:580-582`).
2. Pin: digest subject asserted (not only counts) — catches Gate2-moved/grouping-not silent loss.
3. Pin: two-pair distinct count — same post, 2 records, `matches:1`, per-pair routing (mirror `tests/index-notify.test.ts:672`).
4. Pin: failed send rejects before persist, state ENOENT (mirror `tests/index-notify.test.ts:380-432`).
5. Existing located case stays green: `tests/index-glints.test.ts:447-474` (`matches:3`).
6. Precedent (22231bb9): log-line consumers fragile — do not touch log format.
7. Precedent (934455fa follow-ups): unit-green is not live proof; live claim needs known-positive capture only.
8. Manual: deterministic replay over `captures/20261212T043135Z/003-all.json` (local, untracked) forcing UUID verdict `{relevant:true, locationOk:false}` via fallback seam; temp statePath + recording transport. Never in `npm test`.
9. Manual: first `watch.yml` run after deploy logs Glints leg lines (leg lines only, not bypass proof).

## Performance Considerations

One extra `O(judged)` filter + one distinct loop over email records. No new fetch/judge/email calls. Negligible.

## Migration Notes

None. No persisted schema, config, or state change. Eligibility derived per-run from `judged` + `post.platform`; never persisted. Rollback = one-file revert.

## Pattern References

- `src/index.ts:414-422` — parallel distinct collection (candidatePosts/candidateSeen).
- `src/index.ts:566-573` — first-wins distinct counting loop to mirror for emailMatches.
- `src/index.ts:625-631` — platform-keyed filter precedent (unchanged).
- `src/email.ts:160` — post.platform discriminator form.
- `tests/index-notify.test.ts:522-540` — verdictByPair system-discriminated double.
- `tests/index-notify.test.ts:328-378` — orphan-only positive-count pin shape.
- `tests/index-notify.test.ts:655-685` — two-pair distinct-count pin shape.
- `tests/index-notify.test.ts:380-432` — failed-send-before-persist pin shape.

## Developer Context

- Phase-verification conflict flagged before skeleton write: design Slice 1 Automated Verification (lines 433-441) puts repo-wide gates (`npm test`, `npm run lint`, knip, check-circular, check-deps) in the phase block, while the plan skill write-scope rule reserves whole-repo gates for the final whole-plan block. Developer decision at plan Step 2: preserve design criteria verbatim (single phase = whole plan). Criteria were not rewritten in this plan.

## Plan Review (Step 4)

_Independent post-finalization review by artifact-code-reviewer and artifact-coverage-reviewer subagents. Findings triaged at Step 5._

_No findings — both reviewers cleared the artifact._

## References
- Design: `.rpiv/artifacts/designs/2026-12-13_12-13-31_glints-relevant-posts-reach-email.md`
- Research: `.rpiv/artifacts/research/2026-12-13_11-06-08_glints-relevant-posts-reach-email.md`
- Discover: `.rpiv/artifacts/discover/2026-12-13_10-04-28_glints-relevant-posts-reach-email.md`
- Solution: `.rpiv/artifacts/solutions/2026-12-13_11_39_04_glints-relevant-posts-reach-email.md`
