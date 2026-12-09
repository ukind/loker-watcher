import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Pins for the package gates (F008/F009/F018): the lint and format operand
// lists in package.json must stay equal, the test script must use a
// recursive glob, and the madge/depcheck pins plus their CI steps must
// exist. Read by URL-relative path (tests/format-on-edit.test.ts idiom),
// never by cwd, so the suite stays valid from any working directory.

const PKG_PATH = fileURLToPath(new URL("../package.json", import.meta.url));
const CI_PATH = fileURLToPath(new URL("../.github/workflows/ci.yml", import.meta.url));

interface PackageJson {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPackageJson(): PackageJson {
  const raw: unknown = JSON.parse(readFileSync(PKG_PATH, "utf8"));
  assert.ok(raw !== null && typeof raw === "object", "package.json is an object");
  return raw as PackageJson;
}

/** Operand tokens after the biome subcommand head, sorted for set equality. */
function operandList(script: string, headTokens: number): string[] {
  return script.trim().split(/\s+/).slice(headTokens).sort();
}

describe("package gates", () => {
  it("lint and format operand lists stay equal (F008)", () => {
    const scripts = readPackageJson().scripts;
    const lint = scripts?.lint ?? "";
    const format = scripts?.format ?? "";
    assert.ok(lint !== "" && format !== "", "lint and format scripts exist");
    // lint runs "biome check <operands>"; format runs "biome format --write <operands>".
    assert.deepEqual(operandList(lint, 2), operandList(format, 3));
  });

  it("test script uses a recursive glob (F009)", () => {
    const test = readPackageJson().scripts?.test ?? "";
    assert.match(test, /tests\/\*\*\//);
  });

  it("madge and depcheck stay pinned with CI steps (F018)", () => {
    const devDependencies = readPackageJson().devDependencies;
    assert.ok(devDependencies?.madge, "madge devDependency present");
    assert.ok(devDependencies?.depcheck, "depcheck devDependency present");
    const ci = readFileSync(CI_PATH, "utf8");
    assert.match(ci, /npm run check-circular/);
    assert.match(ci, /npm run check-deps/);
  });
});
