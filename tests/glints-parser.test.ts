/**
 * Offline suite for the Glints pure parser core (design 2026-12-05,
 * Slice 2): the searchJobsV3 variables builder (the reserved "all"
 * main-board mapping, the anonymous page-1-only shape), the payload
 * parser (the fixture's field matrix, drop+count, the shape-fault
 * tripwire, the one oracle log line), the JSON-LD JobPosting parser (the
 * BreadcrumbList coexistence, the no-block degradation, the malformed
 * block), the judged-text builder (the enriched shape, the degraded
 * shape, "Not Disclosed", the description head), and the Post mint (the
 * UUID id-collision contract, the slugless permalink).
 *
 * FIXTURE PROVENANCE (the repo's rule: JSON cannot carry comments, so it
 * rides here): glints-search-response.json is a schema-shaped synth of
 * the searchJobsV3 payload — row 1 the full matrix with the microsecond
 * createdAt (edge: truncates to ms), row 2 the brandName-only company
 * with salaries: [] (edge: the Not-Disclosed card), row 3 the missing
 * city (edge: the location-less render). glints-detail-page.html carries
 * its own header with its numbered edge set. Drop-case and truncation
 * variants are synthesized bodies, not fixture mutations. Importing the
 * module under test never loads Playwright.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { GlintsSurface } from "../src/config-file.js";
import {
  AUTHENTICATED_SEARCH_PAGE_SIZE,
  buildDetailUrl,
  buildGlintsText,
  buildSearchJobsVariables,
  DESCRIPTION_MAX_CHARS,
  GLINTS_GRAPHQL_URL,
  type GlintsCandidate,
  type GlintsSalary,
  type JobPostingFacts,
  mintGlintsPost,
  parseJobPosting,
  parseSearchJobs,
  SEARCH_JOBS_OPERATION,
  SEARCH_JOBS_QUERY,
  type SearchJobsResult,
  type SearchJobsVariables,
} from "../src/glints-parser.js";

const here = dirname(fileURLToPath(import.meta.url));
const loadFixture = (name: string): string => readFileSync(join(here, "fixture", name), "utf8");

const searchResponse = loadFixture("glints-search-response.json");
const detailPage = loadFixture("glints-detail-page.html");

/** The fixture's pinned epochs: the microsecond createdAt truncates to ms. */
const SENIOR_POSTED = "2026-12-06T03:02:17.481Z";
const BACKEND_POSTED = "2026-12-06T02:45:00.000Z";
const ANALYST_POSTED = "2026-12-06T01:30:00.000Z";

const keyword = (value: string): GlintsSurface => ({ type: "glints", value });

const seniorSalary: GlintsSalary = {
  minAmount: 5000000,
  maxAmount: 7000000,
  currency: "IDR",
  salaryType: "SALARY",
  salaryMode: "MONTHLY",
};

const senior: GlintsCandidate = {
  id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
  title: "Senior Frontend Engineer",
  company: "PT Example",
  city: "Jakarta",
  salary: seniorSalary,
  createdAt: SENIOR_POSTED,
};

const backend: GlintsCandidate = {
  id: "b1f2a3c4-1234-4d56-8e9f-0a1b2c3d4e5f",
  title: "Backend Engineer",
  company: "Maju Bersama",
  city: "Bandung",
  salary: null,
  createdAt: BACKEND_POSTED,
};

const analyst: GlintsCandidate = {
  id: "d5e6f7a8-9abc-4d01-a2b3-c4d5e6f7a8b9",
  title: "Data Analyst",
  company: "PT Sinar Tech",
  city: null,
  salary: {
    minAmount: 7000000,
    maxAmount: 8500000,
    currency: "IDR",
    salaryType: "SALARY",
    salaryMode: "MONTHLY",
  },
  createdAt: ANALYST_POSTED,
};

/** One synthesized search body around a jobsInPage array (the drop-case harness). */
const searchBody = (jobs: unknown[]): string =>
  JSON.stringify({ data: { searchJobsV3: { jobsInPage: jobs, expInfo: null, hasMore: false } } });

/** One full job row, with per-test overrides. */
const fullRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
  title: "Senior Frontend Engineer",
  company: { name: "PT Example", brandName: "Example" },
  city: { name: "Jakarta" },
  salaries: [
    {
      salaryType: "SALARY",
      salaryMode: "MONTHLY",
      maxAmount: 7000000,
      minAmount: 5000000,
      CurrencyCode: "IDR",
    },
  ],
  createdAt: "2026-12-06T03:02:17.481345Z",
  ...overrides,
});

/** Remove the JobPosting ld+json block, leaving the BreadcrumbList (the 1-of-3 no-block page). */
const withoutJobPosting = (html: string): string => {
  const typeAt = html.indexOf('"@type": "JobPosting"');
  const start = html.lastIndexOf("<script", typeAt);
  const end = html.indexOf("</script>", typeAt);
  return `${html.slice(0, start)}${html.slice(end + "</script>".length)}`;
};

/** Break the JobPosting block's JSON (a malformed block is skipped, never thrown). */
const withBrokenJobPosting = (html: string): string =>
  html.replace('"@type": "JobPosting",', '"@type": "JobPosting", "broken":');

/** The no-facts shape for the text builder's negative cases. */
const bareFacts = (): JobPostingFacts => ({
  description: "",
  baseSalary: null,
  employmentType: null,
  skills: [],
  educationRequirements: null,
  experienceMonths: null,
});

/** Narrow the parse verdict to its rows (the assert pins the kind for the reader). */
const rowsOf = (result: SearchJobsResult): GlintsCandidate[] => {
  assert.equal(result.kind, "rows");
  if (result.kind !== "rows") throw new Error("expected rows");
  return result.candidates;
};

describe("buildSearchJobsVariables", () => {
  it('maps the reserved "all" value to the empty SearchTerm (D6: the main-board query)', () => {
    const expected: SearchJobsVariables = {
      data: {
        SearchTerm: "",
        CountryCode: "ID",
        includeExternalJobs: true,
        pageSize: 30,
        page: 1,
      },
    };
    assert.deepEqual(buildSearchJobsVariables(keyword("all")), expected);
  });

  it("passes a keyword surface's value verbatim as the SearchTerm", () => {
    assert.equal(
      buildSearchJobsVariables(keyword("react jakarta")).data.SearchTerm,
      "react jakarta",
    );
  });

  it("pins the anonymous page-1-only shape: page 1, no pagination loop (the research finding)", () => {
    const { data } = buildSearchJobsVariables(keyword("all"));
    assert.equal(data.page, 1);
    assert.equal(data.pageSize, 30);
    assert.equal(data.CountryCode, "ID");
    assert.equal(data.includeExternalJobs, true);
  });

  it("pins the anonymous default shape: page 1, size 30 (no explicit pagination)", () => {
    const { data } = buildSearchJobsVariables(keyword("all"));
    assert.equal(data.page, 1);
    assert.equal(data.pageSize, 30);
    assert.equal(data.CountryCode, "ID");
    assert.equal(data.includeExternalJobs, true);
  });

  it("passes an explicit page and pageSize through for the authenticated all walk", () => {
    const expected: SearchJobsVariables = {
      data: {
        SearchTerm: "",
        CountryCode: "ID",
        includeExternalJobs: true,
        pageSize: 50,
        page: 3,
      },
    };
    assert.deepEqual(
      buildSearchJobsVariables(keyword("all"), 3, AUTHENTICATED_SEARCH_PAGE_SIZE),
      expected,
    );
  });

  it("keeps the keyword SearchTerm verbatim on an explicit later page", () => {
    const { data } = buildSearchJobsVariables(keyword("react jakarta"), 2, 50);
    assert.equal(data.SearchTerm, "react jakarta");
    assert.equal(data.page, 2);
    assert.equal(data.pageSize, 50);
  });

  it("pins the authenticated page size at the measured cap of 50 (2026-12-11 probe)", () => {
    assert.equal(AUTHENTICATED_SEARCH_PAGE_SIZE, 50);
  });
});

describe("SEARCH_JOBS_QUERY + GLINTS_GRAPHQL_URL", () => {
  it("names the searchJobsV3 operation and reads the jobsInPage field set", () => {
    assert.equal(SEARCH_JOBS_OPERATION, "searchJobsV3");
    assert.match(SEARCH_JOBS_QUERY, /searchJobsV3\(data: \$data\)/);
    assert.match(SEARCH_JOBS_QUERY, /jobsInPage/);
    assert.match(SEARCH_JOBS_QUERY, /createdAt/);
  });

  it("keeps the payload's odd CurrencyCode casing verbatim (the schema is not ours to fix)", () => {
    assert.match(SEARCH_JOBS_QUERY, /CurrencyCode/);
  });

  it("pins the endpoint on the robots-allowed API path (D2's steady-state arm)", () => {
    assert.equal(GLINTS_GRAPHQL_URL, "https://glints.com/api/v2-alc/graphql");
  });
});

describe("parseSearchJobs", () => {
  it("parses the fixture's rows in page order with the full field matrix", () => {
    assert.deepEqual(parseSearchJobs(searchResponse), {
      kind: "rows",
      candidates: [senior, backend, analyst],
      hasMore: false,
    });
  });

  it("surfaces hasMore true from the payload (the authenticated pagination stop signal)", () => {
    const result = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: true } } }),
    );
    assert.equal(result.kind, "rows");
    if (result.kind !== "rows") throw new Error("expected rows");
    assert.equal(result.hasMore, true);
  });

  it("reads hasMore false when the payload omits it or carries a non-boolean", () => {
    const omitted = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null } } }),
    );
    const wrongType = parseSearchJobs(
      JSON.stringify({ data: { searchJobsV3: { jobsInPage: [], expInfo: null, hasMore: "yes" } } }),
    );
    assert.equal(omitted.kind === "rows" && omitted.hasMore, false);
    assert.equal(wrongType.kind === "rows" && wrongType.hasMore, false);
  });

  it("normalizes the microsecond createdAt to ms-precision ISO (the .481345Z truncation)", () => {
    assert.equal(rowsOf(parseSearchJobs(searchResponse))[0]?.createdAt, SENIOR_POSTED);
  });

  it("falls back to brandName when the company name is absent (the career-ops order)", () => {
    assert.equal(rowsOf(parseSearchJobs(searchResponse))[1]?.company, "Maju Bersama");
  });

  it("drops a row whose id is not UUID-shaped — the id-collision contract at the parse edge", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "3388928313420694692" })])),
    );
    assert.deepEqual(candidates, []);
    assert.equal(logs.mock.callCount(), 1);
    assert.match(String(logs.mock.calls[0]?.arguments[0]), /1 dropped/);
  });

  it("drops a LinkedIn urn-prefixed id just the same (the collision contract's second half)", () => {
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "urn:li:activity:1234567890123456789" })])),
    );
    assert.deepEqual(candidates, []);
  });

  it("drops a row without a parseable createdAt (filterRecent drops an unparseable timestamp anyway)", () => {
    assert.deepEqual(
      rowsOf(parseSearchJobs(searchBody([fullRow({ createdAt: "not-a-date" })]))),
      [],
    );
  });

  it("drops a row without a title, and one without any company name or brandName", () => {
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([fullRow({ title: "" })]))), []);
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([fullRow({ company: null })]))), []);
    assert.deepEqual(
      rowsOf(parseSearchJobs(searchBody([fullRow({ company: { brandName: " " } })]))),
      [],
    );
  });

  it("normalizes an uppercase id to lowercase (the dedupe key joins case-insensitively)", () => {
    const candidates = rowsOf(
      parseSearchJobs(searchBody([fullRow({ id: "CC9FA0B2-3661-4094-BF6C-1A081F2CE124" })])),
    );
    assert.equal(candidates[0]?.id, "cc9fa0b2-3661-4094-bf6c-1a081f2ce124");
  });

  it("treats an empty jobsInPage as success (defb8af: empty is not failure)", () => {
    assert.deepEqual(rowsOf(parseSearchJobs(searchBody([]))), []);
  });

  it("returns shapeFault — never throwing — when jobsInPage is missing entirely (the schema-break signature)", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    const result = parseSearchJobs(JSON.stringify({ data: { searchJobsV3: { hasMore: false } } }));
    assert.equal(result.kind, "shapeFault");
    assert.ok((result as { excerpt: string }).excerpt.length > 0);
    assert.match(String(logs.mock.calls[0]?.arguments[0]), /shape fault/);
  });

  it("returns shapeFault on a malformed JSON body (the challenged-body signature)", () => {
    assert.equal(
      (parseSearchJobs("<html><title>Just a moment...</title></html>") as { kind: string }).kind,
      "shapeFault",
    );
  });

  it("returns shapeFault on a GraphQL errors envelope (data absent)", () => {
    const result = parseSearchJobs(
      JSON.stringify({ errors: [{ message: "Cannot query field 'searchJobsV3'" }] }),
    );
    assert.equal((result as { kind: string }).kind, "shapeFault");
  });

  it("logs the one oracle line per body naming each candidate id head and title head", async (t) => {
    const logs = t.mock.method(console, "log", console.log.bind(console));
    rowsOf(parseSearchJobs(searchResponse));
    assert.equal(logs.mock.callCount(), 1);
    assert.match(
      String(logs.mock.calls[0]?.arguments[0]),
      /glints-parser: 3 candidate\(s\), 0 dropped — cc9fa0b2↔"Senior Frontend Eng/,
    );
  });
});

describe("parseJobPosting", () => {
  it("parses the fixture's JobPosting facts (description HTML, nested baseSalary, months, credential, skills)", () => {
    assert.deepEqual(parseJobPosting(detailPage), {
      description:
        "Senior Frontend Engineer untuk tim produk.\nPersyaratan:\n3+ years building production React apps\nStrong TypeScript & Next.js",
      baseSalary: { min: 5000000, max: 7000000, currency: "IDR", unitText: "MONTH" },
      employmentType: "Full-time",
      skills: ["React", "TypeScript", "Next.js"],
      educationRequirements: "Bachelor's degree",
      experienceMonths: 36,
    } satisfies JobPostingFacts);
  });

  it("returns null on the no-block mutation — the BreadcrumbList stays, the JobPosting is gone (the 1-of-3 page)", () => {
    assert.equal(parseJobPosting(withoutJobPosting(detailPage)), null);
  });

  it("returns null on the malformed-block mutation (a broken block is skipped, never thrown)", () => {
    assert.equal(parseJobPosting(withBrokenJobPosting(detailPage)), null);
  });

  it("returns null on a page with no ld+json block at all", () => {
    assert.equal(parseJobPosting("<html><body>no structured data here</body></html>"), null);
  });
});

describe("buildGlintsText", () => {
  it("renders the enriched shape: the card facts plus the JSON-LD tuple", () => {
    assert.equal(
      buildGlintsText(senior, parseJobPosting(detailPage)),
      [
        "Senior Frontend Engineer — PT Example",
        "Jakarta · Salary: Rp 5000000-7000000/bulan",
        "Employment: Full-time · Experience: 36 months · Education: Bachelor's degree",
        "Skills: React, TypeScript, Next.js",
        "Requirements: Senior Frontend Engineer untuk tim produk.",
        "Persyaratan:",
        "3+ years building production React apps",
        "Strong TypeScript & Next.js",
      ].join("\n"),
    );
  });

  it("renders the degraded shape (no JSON-LD): the card facts only", () => {
    assert.equal(
      buildGlintsText(backend, null),
      ["Backend Engineer — Maju Bersama", "Bandung · Salary: Not Disclosed"].join("\n"),
    );
  });

  it('renders "Salary: Not Disclosed" if neither the JSON-LD nor the card carries a range (D10)', () => {
    assert.match(buildGlintsText(backend, null), /Salary: Not Disclosed/);
  });

  it("prefers the JSON-LD baseSalary over the card salary (the detail page is the fresher source)", () => {
    const facts: JobPostingFacts = {
      ...bareFacts(),
      baseSalary: { min: 9000000, max: 11000000, currency: "IDR", unitText: "MONTH" },
    };
    assert.match(buildGlintsText(senior, facts), /Salary: Rp 9000000-11000000\/bulan/);
  });

  it("falls back to the card salary when the JSON-LD carries no baseSalary (no unit suffix)", () => {
    assert.match(buildGlintsText(senior, bareFacts()), /Salary: Rp 5000000-7000000$/);
  });

  it("drops the location prefix when the card carries no city", () => {
    assert.equal(
      buildGlintsText(analyst, null),
      ["Data Analyst — PT Sinar Tech", "Salary: Rp 7000000-8500000"].join("\n"),
    );
  });

  it("truncates the description head past DESCRIPTION_MAX_CHARS with the … marker", () => {
    const facts: JobPostingFacts = {
      ...bareFacts(),
      description: "a".repeat(DESCRIPTION_MAX_CHARS + 100),
    };
    assert.match(
      buildGlintsText(senior, facts),
      new RegExp(`Requirements: ${"a".repeat(DESCRIPTION_MAX_CHARS)}…`),
    );
  });

  it("omits the Requirements line when the description is empty, and the meta line when no employment facts ride", () => {
    assert.equal(
      buildGlintsText(senior, bareFacts()),
      ["Senior Frontend Engineer — PT Example", "Jakarta · Salary: Rp 5000000-7000000"].join("\n"),
    );
  });
});

describe("mintGlintsPost + buildDetailUrl", () => {
  it("mints a glints Post: UUID id, company author, slugless detail permalink, the payload createdAt", () => {
    assert.deepEqual(mintGlintsPost(senior, "the judged text"), {
      platform: "glints",
      id: "cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
      text: "the judged text",
      author: "PT Example",
      permalink: "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
      timestamp: SENIOR_POSTED,
    });
  });

  it("builds the slugless detail URL (the search payload carries no slug, only the id)", () => {
    assert.equal(
      buildDetailUrl("cc9fa0b2-3661-4094-bf6c-1a081f2ce124"),
      "https://glints.com/id/opportunities/jobs/cc9fa0b2-3661-4094-bf6c-1a081f2ce124",
    );
  });
});
