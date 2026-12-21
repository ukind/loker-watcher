/**
 * Static contract tests for the standalone probe workflow. These tests read
 * workflow text by URL-relative path. They perform no network calls and no
 * repository writes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const PROBE_PATH = fileURLToPath(new URL("../.github/workflows/probe.yml", import.meta.url));
const WATCH_PATH = fileURLToPath(new URL("../.github/workflows/watch.yml", import.meta.url));
const README_PATH = fileURLToPath(new URL("../README.md", import.meta.url));
const ROOT_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/architecture.md", import.meta.url),
);
const SRC_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/src/architecture.md", import.meta.url),
);
const SCRIPTS_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/scripts/architecture.md", import.meta.url),
);
const WORKFLOW_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/.github/workflows/architecture.md", import.meta.url),
);
const TESTS_GUIDANCE_PATH = fileURLToPath(
  new URL("../.rpiv/guidance/tests/architecture.md", import.meta.url),
);

const probe = readFileSync(PROBE_PATH, "utf8");
const watch = readFileSync(WATCH_PATH, "utf8");
const readme = readFileSync(README_PATH, "utf8");
const rootGuidance = readFileSync(ROOT_GUIDANCE_PATH, "utf8");
const srcGuidance = readFileSync(SRC_GUIDANCE_PATH, "utf8");
const scriptsGuidance = readFileSync(SCRIPTS_GUIDANCE_PATH, "utf8");
const workflowGuidance = readFileSync(WORKFLOW_GUIDANCE_PATH, "utf8");
const testsGuidance = readFileSync(TESTS_GUIDANCE_PATH, "utf8");

function assertOrdered(text: string, needles: readonly string[], message: string): void {
  let previous = -1;
  for (const needle of needles) {
    const index = text.indexOf(needle, previous + 1);
    assert.ok(index > previous, `${message}: missing or out-of-order ${needle}`);
    previous = index;
  }
}

function stepBlock(name: string): string {
  const start = probe.indexOf(`- name: ${name}`);
  assert.ok(start >= 0, `step exists: ${name}`);
  const next = probe.indexOf("\n      - name:", start + 1);
  return probe.slice(start, next >= 0 ? next : probe.length);
}

describe("standalone probe workflow", () => {
  it("owns the daily 07:00 Jakarta schedule and the force input", () => {
    assert.match(probe, /^name: probe$/m);
    assert.match(probe, /cron: "0 0 \* \* \*"/);
    assert.match(probe, /workflow_dispatch:[\s\S]*?force:[\s\S]*?type: boolean/);
    assert.doesNotMatch(watch, /workflow_dispatch:[\s\S]*?force:/);
  });

  it("uses write permission, Node 22, a full clone, and a bounded job", () => {
    assert.match(probe, /permissions:\s*\n\s*contents: write/);
    assert.match(probe, /fetch-depth: 0/);
    assert.match(probe, /node-version: 22/);
    assert.match(probe, /timeout-minutes: 15/);
    assert.doesNotMatch(probe, /^\s*concurrency:/m);
  });

  it("maps LLM_ACCOUNTS into eligibility and probe steps", () => {
    for (const name of [
      "Check eligibility before lock",
      "Recheck eligibility under lock",
      "Probe selected accounts",
    ]) {
      const block = stepBlock(name);
      assert.match(block, /LLM_ACCOUNTS: \$\{\{ secrets\.LLM_ACCOUNTS \}\}/);
    }
    assert.match(stepBlock("Check eligibility before lock"), /--check-only/);
    assert.match(stepBlock("Recheck eligibility under lock"), /--check-only/);
    assert.doesNotMatch(stepBlock("Probe selected accounts"), /--check-only/);
  });

  it("checks freshness before any lock write and repeats the check under lock", () => {
    assertOrdered(
      probe,
      [
        "name: Check eligibility before lock",
        "--check-only",
        "name: Acquire probe lock",
        'git push --force-with-lease="$LOCK_REF:"',
        "name: Recheck eligibility under lock",
        'git fetch --no-tags origin "$branch"',
        "git reset --hard FETCH_HEAD",
        "--check-only",
      ],
      "eligibility and lock order",
    );
    assert.match(probe, /if: steps\.eligibility\.outputs\.work == 'true'/);
  });

  it("uses a strict compare-and-swap lock and releases the exact lock commit", () => {
    assert.match(probe, /LOCK_REF=refs\/loker-watcher\/probe-lock/);
    assert.match(probe, /skip_locked\(\) \{[\s\S]*?acquired=false/);
    assert.match(probe, /skip_locked\(\) \{[^}]*exit 0/);
    assert.ok((probe.match(/\bskip_locked\b/g)?.length ?? 0) >= 4);
    assert.match(
      probe,
      /if ! git push --force-with-lease="\$LOCK_REF:\$old" origin ":\$LOCK_REF"; then[\s\S]*?skip_locked/,
    );
    assert.match(probe, /git commit-tree 'HEAD\^\{tree\}' -p HEAD/);
    assert.equal(
      probe.match(/git push --force-with-lease="\$LOCK_REF:" origin "\$lock_commit:\$LOCK_REF"/g)
        ?.length,
      2,
    );
    assert.match(probe, /if: always\(\) && steps\.lock\.outputs\.acquired == 'true'/);
    assert.match(
      probe,
      /git push --force-with-lease="\$LOCK_REF:\$LOCK_COMMIT" origin ":\$LOCK_REF"/,
    );
  });

  it("keeps failure-aware publication after a nonzero probe result", () => {
    assert.match(probe, /id: probe[\s\S]*?continue-on-error: true/);
    assert.match(probe, /if: always\(\) && steps\.probe\.outcome != 'skipped'/);
    assert.match(probe, /if: always\(\) && steps\.probe\.outcome == 'failure'/);
    assert.match(probe, /exit 1/);
  });

  it("stages only ceilings through the shared script exactly once", () => {
    const commit = stepBlock("Commit complete probe state");
    assert.deepEqual(
      commit.match(/^\s*git add .*$/gm)?.map((line) => line.trim()),
      ["git add state/judge-ceilings.json"],
    );
    assert.equal(probe.match(/bash scripts\/commit-state-rebase\.sh/g)?.length, 1);
    assert.match(commit, /git commit -m "judge: probe-measured ceilings"/);
  });

  it("captures and verifies the intended local and remote blob", () => {
    assert.match(probe, /intended=\$\(git hash-object state\/judge-ceilings\.json\)/);
    assert.match(probe, /local_blob=\$\(git rev-parse HEAD:state\/judge-ceilings\.json\)/);
    assert.match(probe, /remote_blob=\$\(git rev-parse FETCH_HEAD:state\/judge-ceilings\.json\)/);
    assert.match(probe, /local_blob" != "\$intended/);
    assert.match(probe, /remote_blob" != "\$intended/);
  });

  it("removes the embedded probe and watcher dependency from watch.yml", () => {
    assert.doesNotMatch(watch, /^ {2}probe:/m);
    assert.doesNotMatch(watch, /needs: \[probe\]/);
    assert.doesNotMatch(watch, /needs\.probe/);
    assert.doesNotMatch(watch, /28800/);
    assert.doesNotMatch(watch, /Freshness gate \(8h\)/);
    assert.match(watch, /^ {2}watch:/m);
  });

  it("documents the standalone probe and strict watcher admission everywhere", () => {
    assert.match(readme, /Actions → probe → Run workflow/);
    assert.match(readme, /07:00 Jakarta/);
    assert.match(readme, /Run the probe once: `npx tsx scripts\/probe-judge\.ts`/);
    assert.match(rootGuidance, /standalone daily probe/i);
    assert.match(srcGuidance, /strict admission reader/i);
    assert.match(scriptsGuidance, /--check-only/);
    assert.match(scriptsGuidance, /JSON-plus-`choices`/);
    assert.match(workflowGuidance, /probe\.yml/);
    assert.match(workflowGuidance, /intended blob/i);
    assert.match(testsGuidance, /probe-workflow\.test\.ts/);
  });
});
