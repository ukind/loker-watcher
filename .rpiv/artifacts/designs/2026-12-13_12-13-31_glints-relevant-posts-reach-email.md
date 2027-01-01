---
date: 2026-12-13T12:13:31+0700
author: Yogiswara Utama
commit: 16be6a48
branch: ukind/feature/add-support-for-glints
repository: feature-add-support-for-glints
topic: "Glints relevant posts reach email"
tags: [design, glints, judge, email, index]
status: ready
parent: .rpiv/artifacts/solutions/2026-12-13_11_39_04_glints-relevant-posts-reach-email.md
last_updated: 2026-12-13T13:17:41+0700
last_updated_by: Yogiswara Utama
last_updated_note: "Follow-up: orphan warning-count assertion, Select-String criteria, re-verifier clean, revised Slice 1 approval persisted; status ready"
---

# Design: Glints relevant posts reach email

## Summary
Split the single relevant+located filter in `runWatcher` into two parallel collections. `relevantLocatedRecords`/`relevantLocatedMatches` keep stats and the judge log. `emailRecords`/`emailMatches` drive Gate 2, notify grouping, and the return count, admitting Glints records with `relevant=true` regardless of `locationOk`. Judge, prompts, verdict shape, and stamp routing stay untouched.

## Requirements
- FR1/FR2: Glints `relevant=true, locationOk=false` counts as an email match; Gate 2 derives from email matches.
- FR3: Threads/LinkedIn keep `relevant && locationOk`.
- FR4: Zero email matches send heartbeat, no digest.
- FR5/FR6: Judge output and judge log (relevant+located, format unchanged) stay unchanged.
- FR7/FR8: Exact-stamp routing keeps `[glints]` token; send-before-persist stays in force.
- `run.matches` counts distinct email-eligible posts. Orphan-only run: positive count, one warning, no heartbeat, state saved.

## Current State Analysis
- Sole production verdict filter: `relevantRecords = judged.filter(j => j.verdict.relevant && j.verdict.locationOk)` at `src/index.ts:563`. Distinct-post loop `src/index.ts:566-573` builds local `matches`.
- Same list feeds stats `src/index.ts:578`, judge log `src/index.ts:580-582`, Gate 2 `src/index.ts:584`, grouping `src/index.ts:632`, return `src/index.ts:668`.
- `Post.platform` required union `src/types.ts:20`; Glints minted `platform: "glints"` at `src/glints-parser.ts:601`. `JudgeVerdict` only `relevant`/`locationOk` at `src/types.ts:37-41`; prompts demand both at `src/judge-prompts.ts:49`, `:79`. Parsers return exactly both fields at `src/judge-parse.ts:47-48`.
- `JudgedPost` at `src/judge.ts:108-121`, assembled per task at `src/judge.ts:422-428` (one record per post+pair, `surfaces` minted at `:427`).
- Stamp-at-slot-write: `firstSurfaceById` first-wins `src/fetch-glints.ts:390-399`, stamp `src/fetch-glints.ts:424-428`. Stamp decides routing only (`src/email.ts:118-123`).
- Config: one `glints/all` surface `watcher.config.json:190-200` with 7 design keywords; `glintsFetch` partition `src/index.ts:292-294`; `notifySurfaces` filter `src/index.ts:625-631` unchanged.
- Test seam: `judgeFetch` `tests/index-glints.test.ts:313-326` returns one verdict for every id; bulk regex misses Glints UUIDs, so Glints verdicts arrive via single-post fallback at `:325-326`. Fallback prompt carries no post id (`src/judge-prompts.ts:49`).

### Key Discoveries (integration-scanner consumer list, Step 2)
- Depends: `judgePosts(...)` `src/index.ts:541-562` -> `judgeOutcome.{judged,judgedPairs,pendingPairs}`; `post.platform` `src/types.ts:20`; `groupMatchesBySurface` `src/email.ts:101-139` (only production caller `src/index.ts:632`, import `src/index.ts:13`); `HeartbeatStats.relevantLocated` `src/heartbeat.ts:31-43`, render `:160`.
- `:563` filter consumers: distinct loop `:568-573`; grouping `:632` (becomes `emailRecords`). No other `src/` consumer.
- Local `matches` consumers: KEEP `:578` `stats.relevantLocated`, `:581` judge log; CHANGE `:584` Gate 2, `:668` return count (doc `:239`, D6 comment `:564-565`).
- `WatcherRun.matches` defined `src/index.ts:236-240`. Producers: `:382` parked, `:481` Gate 1, `:526` all-down (all hardcoded `0`, untouched); `:607` Gate 2 (hardcoded `0`, stays correct iff email count 0); `:668->:715->:721` match path via `finishAfterJudge`. No production reader (entry guard `:788` discards). Tests assert whole-object `deepEqual`.
- `stats.relevantLocated`: init `src/index.ts:391`, assign `:578` (keep), render `src/heartbeat.ts:160` via `buildHeartbeatBody`/`sendHeartbeat`, invoked Gate 1 `:468` + Gate 2 `:592`. Glints relevant-only digest leaves it `0`/unrendered by design.
- Judge log `:580-582`: keep on `relevantLocatedMatches`. No assertion on it in `tests/index-glints.test.ts`/`tests/index-notify.test.ts` today — Slice 1 adds the pin.
- `groupMatchesBySurface` input: placement by `record.surfaces ?? post.surfaces` `src/email.ts:118-128`, per-group `post.id` dedupe `:125-126`, `placedIds`/orphan suppression `:131-138`. Downstream `sendSurfaceDigest` per non-empty group `src/index.ts:650-660` -> `src/email.ts:223-245` (`[glints]` token `:160`).
- `persistJudged`/`finishAfterJudge` `src/index.ts:682-721`: notify awaited `:718` before persist `:720`; persist stamps full `judged` ids+pairs `src/index.ts:690-691`, not the filter. Unchanged.
- `notifySurfaces` `:625-631`: unchanged, glints arm `:628-629`.
- Orphans warn, never silent drop: `src/index.ts:633-648` (no-stamp PC-loop warn `:639-641`; no-configured-surface warn `:645-647`), fed by `src/email.ts:133-138`.
- Tests today: all Glints positives `locationOk:true` (`tests/index-glints.test.ts:399,447,491`) — unchanged under new contract. Assertions: matches2 `:412-414`, matches3 `:455-460`, matches2 `:500-503`, glints-off matches1 `:544-546`, parked `:579-580`, blocked/faulted Gate2 `:613-615,648-649`, ok-leg Gate2 `:728-729`. `tests/index-notify.test.ts`: orphan matches3/subjects1 `:356-358`, warns `:361-373`, persisted `:375-380`; SMTP fault `:431,436`; two-pair distinct matches1/two subjects `:672-676` (semantics `emailMatches` must mirror). No `scripts/` consumer of `WatcherRun`/`relevantLocated`/`groupMatchesBySurface`.
- Subset invariant: relevant+located implies relevant per record, so distinct relevant+located set is a subset of email set. `emailMatches===0` implies `relevantLocated===0`; Gate 2 heartbeat prints truthful `0` (`src/heartbeat.ts:160`).

## Scope
### Building
- Parallel `emailRecords` + distinct `emailMatches` in `runWatcher`; rename local `matches` -> `relevantLocatedMatches` (and `relevantRecords` -> `relevantLocatedRecords`).
- Rewire Gate 2 (`src/index.ts:584`), grouping input (`src/index.ts:632`, records), return count (`src/index.ts:668`); doc `src/index.ts:238-240` + D6 comment.
- Focused tests in `tests/index-glints.test.ts`: sole Glints relevant-only (`matches:1`, log `0 relevant+located`, digest, saved); Threads relevant-only isolated heartbeat; Glints irrelevant no-email; retired-Glints-stamp orphan; two-pair system-keyword discriminated; failed-send before persist.

### Not Building
- Judge/prompts/verdict-shape changes; `JudgedPost` flag (Option 3); helper in `src/email.ts` (Option 2); stamp-keyed eligibility (Option 4, blocked by first-wins stamp `src/fetch-glints.ts:390-399`).
- `glints/all` split; Threads/LinkedIn gate change; stats/log-line change; heartbeat change; orphan semantics change (unstamped Glints keeps current PC-loop wording — out of scope).
- Capture-replay in `npm test`: `captures/20261212T043135Z/003-all.json` is untracked local data, manual verification only.

## Decisions
### D1: Option 1 parallel local collections (directional, confirmed Step 4)
Ambiguity: eligibility predicate home — `runWatcher` local vs `src/email.ts` helper vs judge-minted flag.
Explored: Option 1 (1 file, judge untouched, FRD Recommended Approach; local predicate precedent `src/index.ts:414-422`, first-wins `:566-573`); Option 2 (helper precedent `groupMatchesBySurface` `src/email.ts:101` 1 caller, but gate ownership in `runWatcher`, silent-loss partial split); Option 3 (mint precedent `surfaces` `src/judge.ts:427`, but funnel decision minted in judge for one consumer); Option 4 rejected (first-wins stamp `src/fetch-glints.ts:390-399` hides `glints|all`).
Decision: Follow Option 1. Confirmed by developer at Step 4 checkpoint (two options, none marked Recommended).

### D2: Naming — kill the `matches` collision
Local distinct list renamed `relevantLocatedMatches`; records `relevantLocatedRecords`. New `emailRecords` (records, for grouping) + `emailMatches` (distinct `Post[]`, for Gate 2/return). `WatcherRun.matches` keeps its name, new meaning documented at `src/index.ts:238-240`.

### D3: Eligibility keys on `post.platform`, never stamps
`j.verdict.relevant && (j.verdict.locationOk || j.post.platform === "glints")`, filtered from `judged` (not from `relevantLocatedRecords`). Stamps stay routing-only (`src/email.ts:118-123`).

### D4: Stats/log/heartbeat unchanged (inherited FRD decisions)
Stats + judge log stay on `relevantLocatedMatches` (`src/index.ts:578-582`). Gate 2 body keeps literal `matches: 0` (`src/index.ts:607`) — correct because email-empty implies located-empty.

### D5: Test doubles — isolated or system-discriminated, never uniform-mixed, never fallback-ID parse
Sole-platform cases use existing `judgeFetch` (`tests/index-glints.test.ts:313-326`, fallback seam). Two-pair case discriminates by system-message keywords modeled after `verdictByPair` (`tests/index-notify.test.ts:522-540`): one pair eligible (`relevant, !locationOk` on glints), one ineligible (`relevant:false`); assert only eligible pair's surface digest sends — catches grouping-fed-deduped-posts bug that uniform double + dual-stamped `Post.surfaces` would pass. Do not parse post ID from fallback prompt (`src/judge-prompts.ts:49` has no ID). Orphan case uses retired Glints stamp (generic warn `src/index.ts:645-647`), not unstamped (PC-loop warn `:639-641`).

### D6: Capture replay manual-only
`captures/20261212T043135Z/003-all.json` untracked; `npm test` must not depend on it. Deterministic replay is Manual Verification only.

## Architecture
### src/index.ts:238-240,563-584,632,668 — MODIFY
One production file: WatcherRun doc + parallel collections + three consumer rewires. Judge/email/heartbeat files untouched.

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

### tests/index-glints.test.ts — MODIFY
Focused cases in/after "glints wiring" describe; system-keyword double modeled after `verdictByPair` (`tests/index-notify.test.ts:522-540`).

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

## Slices
### Slice 1: Parallel email collection + focused test matrix

**Files**: `src/index.ts`, `tests/index-glints.test.ts`

#### Automated Verification:
- [ ] Type checking passes: `npm run typecheck`
- [ ] Lint passes: `npm run lint`
- [ ] Tests pass: `npm test`
- [ ] Unused-export check passes: `npm run knip`
- [ ] Circular-dependency check passes: `npm run check-circular`
- [ ] Dependency check passes: `npm run check-deps`
- [ ] Sole-Glints relevant-only pin present: `Select-String -Path tests/index-glints.test.ts -SimpleMatch '0 relevant+located'` returns >= 1 match
- [ ] Email collection wired at all three consumers: `Select-String -Path src/index.ts -SimpleMatch 'emailMatches'` returns >= 3 matches and `Select-String -Path src/index.ts -SimpleMatch 'emailRecords'` returns >= 3 matches

#### Manual Verification:
- [ ] Deterministic capture replay (local only, never npm test): replay one real post from `captures/20261212T043135Z/003-all.json` through runWatcher with forced verdict {relevant:true, locationOk:false} via the single-post fallback seam; assert one [glints] body item, matches: 1, log 0 relevant+located, saved: true
- [ ] Bounded live run after deploy: first completed watch.yml run logs the Glints leg lines (leg lines only — not bypass proof; claim live bypass only against a known relevant-only fixture/capture)

## Desired End State
```ts
// Sole Glints post, verdict { relevant: true, locationOk: false }, stamped glints|all
const run = await runWatcher(deps);
// run         === { judged: 1, matches: 1, skipped: 0, saved: true }
// subjects    === ['1 new job post — glints: "all"']   // subject suffix renders the surface (src/email.ts:58-71); [glints] is the digest BODY token (src/email.ts:160), not the subject
// log line    === "judge: 1 candidate(s) judged, 1 task(s), 0 relevant+located, skipped: 0 pending pair(s)"
// no heartbeat subject; state file contains the Glints id (persist after send)
```

## File Map
src/index.ts  # MODIFY — parallel email collection, Gate2/grouping/return rewires, doc
tests/index-glints.test.ts  # MODIFY — focused relevant-only matrix + log pin

## Ordering Constraints
- Single slice: production change and tests land together; no dependency on other slices.
- Within slice: rename first, then add collection, then rewire consumers — partial rewire is the top failure mode (Gate 2 moved, grouping not = silent loss with `matches:1`).
- Gates order: `npm run typecheck` -> `npm run lint` -> `npm test` -> `npm run knip` -> `npm run check-circular` -> `npm run check-deps`.

## Verification Notes
- Pin: sole Glints relevant-only -> `matches:1` AND judge log `0 relevant+located` (`src/index.ts:580-582`).
- Pin: digest subject asserted (not only counts) — catches Gate2-moved/grouping-not silent loss.
- Pin: two-pair distinct count — same post, 2 records, `matches:1`, per-pair routing (mirror `tests/index-notify.test.ts:672`).
- Pin: failed send rejects before persist, state ENOENT (mirror `tests/index-notify.test.ts:380-432`).
- Existing located case stays green: `tests/index-glints.test.ts:447-474` (`matches:3`).
- Precedent (22231bb9): log-line consumers fragile — do not touch log format.
- Precedent (934455fa follow-ups): unit-green is not live proof; live claim needs known-positive capture only.
- Manual: deterministic replay over `captures/20261212T043135Z/003-all.json` (local, untracked) forcing UUID verdict `{relevant:true, locationOk:false}` via fallback seam; temp statePath + recording transport. Never in `npm test`.
- Manual: first `watch.yml` run after deploy logs Glints leg lines (leg lines only, not bypass proof).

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
- Step 4 directional checkpoint (single question, no Recommended marked): "About to follow Option 1 parallel local collections in runWatcher (src/index.ts:414-422 candidatePosts + :566-573 first-wins loop, 2 precedents) across src/index.ts:563-584,632,668 — confirm that's the direction, or moving off it?" Header: "Direction". Answer: "Follow Option 1".
- PROCESS LOG — batching violation: the Step 4 design-summary confirmation and the first Step 5 decomposition confirmation were approved in ONE batched ask_user_question call. SKILL.md requires summary confirmation BEFORE decomposition confirmation, so that batched Step 5 approval was invalid for handoff and was discarded.
- PROCESS LOG — ratification: revised decomposition was ratified in a SEPARATE single-slice question (Header "Slices", answer "Approve (Recommended)"): one vertical slice, src/index.ts + tests/index-glints.test.ts. A two-slice split (Slice 2 test-only) was considered and rejected as non-vertical; the ~512-1024-token slice guidance is approximate and completeness wins here.
- D2 (renaming `matches`->`relevantLocatedMatches`, `emailRecords`/`emailMatches`): NOT a Step 4 Q/A. Source: advisor + integration-scanner consumer map (semantic collision at src/index.ts:578-582 vs :668), adopted as a design decision in Step 3.
- D3 (eligibility on `post.platform`): NOT a Step 4 Q/A. Source: inherited FRD/research decision (platform minted src/glints-parser.ts:601; stamps routing-only src/email.ts:118-123).
- D4 (stats/log/heartbeat unchanged): NOT a Step 4 Q/A. Source: inherited research Q/As (FR5/FR6, log unchanged, heartbeat unchanged).
- D5 (test isolation / system-keyword discrimination / no fallback-ID parse / retired-stamp orphan): NOT Step 4 Q/As. Source: user constraints in session + agent evidence (tests/index-glints.test.ts:313-326 uniform double; src/judge-prompts.ts:49 no ID; src/index.ts:639-647 warn split).
- D6 (capture replay manual-only): NOT a Step 4 Q/A. Source: user constraint in session (captures/20261212T043135Z/003-all.json untracked local data).
- Inherited (research Q/As, never re-asked): matches=distinct email-eligible; orphan-only warning-only positive count; judge/log/stats/stamp routing unchanged; tests + one live run proof.

## Design History
- Slice 1: Parallel email collection + focused test matrix — approved as generated (slice-verifier: Decisions OK / Cross-slice OK / Research OK; Step 6.3 micro-checkpoint approved)
- Slice 1 correction (post-approval review): test-fence subject assertions single-quoted -> double-quoted for Biome; irrelevant-case title "sends no email" -> "sends no digest" (heartbeat is still an email); status flipped ready -> in-progress pending exact byte comparison
- Slice 1 correction verified: Architecture fences + Slice 1 Success Criteria byte-equal approved payload (prod 3359 chars, tests 10250 chars after title correction, auto 551 chars (superseded by final correction entry below), manual 517 chars); sole-Glints title renamed to "sends one digest with `[glints]` body token" ([glints] is body token src/email.ts:160, subject suffix renders surface src/email.ts:58-71); status restored to ready
- Slice 1 correction 2 (plan-hold review): orphan assertion now counts matching warning lines (exactly 1, not only .some); grep -c criteria replaced with portable Select-String commands; status flipped ready -> in-progress pending re-comparison
- Slice 1 final correction verified: prod fence 3359 chars, tests fence 10439 chars, Automated Verification 648 chars, Manual Verification 517 chars — all BYTE-EQUAL to final approved payload; slice-verifier re-run clean (Decisions OK / Cross-slice OK / Research OK); revised Slice 1 approval granted at Step 6.3 re-checkpoint; status restored to ready

## References
- `.rpiv/artifacts/solutions/2026-12-13_11_39_04_glints-relevant-posts-reach-email.md` — Option 1 selected; Options 2-4 rejected with rationale.
- `.rpiv/artifacts/research/2026-12-13_11-06-08_glints-relevant-posts-reach-email.md` — checkpoint decisions, consumer map.
- `.rpiv/artifacts/discover/2026-12-13_10-04-28_glints-relevant-posts-reach-email.md` — FR1-FR8, acceptance criteria.
- Commits: 22231bb9 (per-surface judged-pair), 934455fa (Glints third platform), a9101639 (email per surface).
