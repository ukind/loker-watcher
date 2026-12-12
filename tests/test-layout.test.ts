import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const testsDir = fileURLToPath(new URL(".", import.meta.url));

async function collectSuites(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await collectSuites(full)));
    } else if (entry.name.endsWith(".test.ts")) {
      found.push(relative(testsDir, full));
    }
  }
  return found;
}

describe("test layout", () => {
  it("keeps every suite flat so the recursive glob reaches every suite", async () => {
    const suites = await collectSuites(testsDir);
    const nested = suites.filter((suite) => suite.split(sep).length > 1);
    assert.deepEqual(nested, []);
    assert.ok(suites.length >= 37); // floor only — new top-level suites need no edit
  });

  it("pins the recursive test glob in package.json (count-proven: every suite is flat today)", async () => {
    const pkg = JSON.parse(await readFile(join(testsDir, "..", "package.json"), "utf8")) as {
      scripts?: { test?: string };
    };
    assert.equal(pkg.scripts?.test, 'tsx --test "tests/**/*.test.ts"');
  });
});
