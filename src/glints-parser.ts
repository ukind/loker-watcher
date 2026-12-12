/**
 * The Glints pure parser core (design 2026-12-05, Slice 2): the
 * searchJobsV3 GraphQL query + variables builder, the search-payload
 * parser, the detail-page JSON-LD JobPosting parser, and the judged-text
 * builder. Pure string-in/string-out — importing this module never loads
 * Playwright and touches no I/O (the one log line per body rides
 * console.log, the sanctioned offline oracle, the linkedin-parser
 * precedent).
 *
 * PROVENANCE: the query and the payload field set are modeled on the
 * working no-auth implementation at career-ops-hq/career-ops
 * (providers/glints.mjs, 5 months stable at research time) and the
 * first-hand probe of 2026-12-05. The query keeps that field set
 * verbatim — every added field is a new schema-break surface, and the
 * detail page carries the enrichment tuple. Fixtures under
 * tests/fixture/ are schema-shaped SYNTHS until the live Actions-runner
 * spike lands a real capture; the replay harness pins them after (lesson
 * 6, 14ccec5).
 *
 * parseSearchJobs returns structured GlintsCandidate rows, NOT Posts: the
 * enrichment walk sorts by createdAt, caps, and merges the detail-page
 * facts into the text BEFORE mintGlintsPost runs (D4). The Post.timestamp
 * stays the payload's createdAt — enrichment never overrides it, so a
 * missing JSON-LD block degrades the text, not the post's recency
 * membership.
 *
 * The id-collision contract (dedupePosts keys by post.id alone): Glints
 * ids are UUID strings, disjoint by construction from Threads pure-digit
 * ids and LinkedIn urn:li:activity: prefixes. A row whose id is not
 * UUID-shaped drops with a count — the contract is enforced at the parse
 * edge, not assumed (the types.ts doc comment).
 *
 * The shape-break tripwire: a 200 body whose data.searchJobsV3.jobsInPage
 * is missing entirely is the schema-break signature — a FAULT, not an
 * empty result (the defb8af lesson cuts the other way: an empty
 * jobsInPage array is success). parseSearchJobs returns the
 * discriminated SearchJobsResult so the walk can fault per-surface
 * without the parser ever throwing, and the excerpt rides the result so
 * the Actions log shows the signal.
 *
 * Timestamps: the served createdAt carries microsecond precision
 * (2026-12-05T11:12:12.475345Z, first-hand probe); Date.parse truncates
 * to milliseconds and the parser emits the canonical ms-precision ISO
 * string. The LinkedIn BigInt(id) >> 22n clock does not transfer —
 * UUIDv4 encodes no time. A row without a parseable createdAt drops with
 * a count: filterRecent silently drops unparseable timestamps, so such a
 * post can never survive the funnel anyway (the linkedin-parser dead-id
 * guard's logic).
 */

import type { GlintsSurface } from "./config-file.js";
import type { Post } from "./types.js";

/**
 * The GraphQL endpoint the walk POSTs to from inside the page (D2's
 * evaluate arm). NOT robots-disallowed (the robots audit, research
 * 2026-12-05) — the steady-state path never touches the disallowed
 * explore URL.
 */
export const GLINTS_GRAPHQL_URL = "https://glints.com/api/v2-alc/graphql";

/**
 * The detail-page prefix. The slugless form resolves (first-hand probe),
 * and the search payload carries no slug — only the id — so the permalink
 * is id-built.
 */
const DETAIL_URL_PREFIX = "https://glints.com/id/opportunities/jobs";

/**
 * The search query, verbatim from the career-ops reference: the verified
 * 5-month-stable field set. Do NOT extend it — the detail page carries
 * the enrichment tuple, and every added field is a new schema-break
 * surface. Note the odd "CurrencyCode" casing: it is the payload's, kept
 * verbatim.
 */
export const SEARCH_JOBS_QUERY = `query searchJobsV3($data: JobSearchConditionInput!) {
  searchJobsV3(data: $data) {
    jobsInPage {
      id
      title
      company {
        name
        brandName
      }
      city {
        name
      }
      salaries {
        salaryType
        salaryMode
        maxAmount
        minAmount
        CurrencyCode
      }
      createdAt
    }
    expInfo
    hasMore
  }
}`;

/** The operation name rides the POST body beside the query (career-ops). */
export const SEARCH_JOBS_OPERATION = "searchJobsV3";

/** The variables envelope for one surface's search call. */
export interface SearchJobsVariables {
  data: {
    SearchTerm: string;
    CountryCode: string;
    includeExternalJobs: boolean;
    pageSize: number;
    page: number;
  };
}

/** Indonesia-only watch (the repo's scope; the career-ops default). */
const SEARCH_COUNTRY_CODE = "ID";
/** The career-ops measured page size (the anonymous page-1 path). */
const SEARCH_PAGE_SIZE = 30;
/**
 * Anonymous access is page-1-only per query (the research pagination
 * finding: the page variable is ignored past a ~50-150-job cap — a
 * designed product control), so the anonymous walk never paginates. The
 * authenticated `all` walk (Slice 2) passes page/pageSize explicitly.
 */
const SEARCH_PAGE = 1;
/**
 * The authenticated search page size, measured 2026-12-11: the
 * authenticated cap is 50 rows (pageSize=100 returns 50). Slice 2
 * paginated walk requests this size; keyword surfaces keep 30.
 */
export const AUTHENTICATED_SEARCH_PAGE_SIZE = 50;

/**
 * Build the search variables for one configured surface. D6: the reserved
 * "all" value maps to the empty-SearchTerm main-board query; every other
 * value is the keyword verbatim. The page/pageSize defaults keep the
 * anonymous and keyword shapes byte-identical; the authenticated `all`
 * walk passes them explicitly.
 */
export function buildSearchJobsVariables(
  surface: GlintsSurface,
  page: number = SEARCH_PAGE,
  pageSize: number = SEARCH_PAGE_SIZE,
): SearchJobsVariables {
  return {
    data: {
      SearchTerm: surface.value === "all" ? "" : surface.value,
      CountryCode: SEARCH_COUNTRY_CODE,
      includeExternalJobs: true,
      pageSize,
      page,
    },
  };
}

/** One salary range as the payload carries it (salaries[0]). */
export interface GlintsSalary {
  minAmount: number | null;
  maxAmount: number | null;
  currency: string | null;
  salaryType: string | null;
  salaryMode: string | null;
}

/**
 * One search-result row, structured for the enrichment walk: the sort key
 * (createdAt), the detail-page id, and the card facts that render into the
 * judged text when the detail page carries no JSON-LD.
 */
export interface GlintsCandidate {
  /** UUID-shaped job id — the dedupe key and the detail-URL path. */
  id: string;
  title: string;
  /** company.name, falling back to brandName (the career-ops fallback order). */
  company: string;
  /** city.name; null when the payload omits the city. */
  city: string | null;
  /** salaries[0] parsed; null when the employer hides the salary. */
  salary: GlintsSalary | null;
  /** Canonical ms-precision ISO 8601 UTC — the payload's createdAt. */
  createdAt: string;
}

/**
 * The parse verdict for one search body. "rows" holds the candidates (an
 * EMPTY array is success — defb8af) plus the payload's hasMore flag (true
 * only on the literal boolean true — the authenticated pagination stop
 * signal; absent or non-boolean reads false); "shapeFault" is the
 * schema-break signature the walk faults on, with the body excerpt.
 */
export type SearchJobsResult =
  | { kind: "rows"; candidates: GlintsCandidate[]; hasMore: boolean }
  | { kind: "shapeFault"; excerpt: string };

/**
 * UUID shape (any version — v4 today; the SHAPE, not the version, is the
 * id-collision contract: hex-hyphen groups are disjoint from Threads
 * pure-digit ids and LinkedIn urn: prefixes).
 */
const UUID_SHAPE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The body excerpt length carried on a shape fault (the Actions-log signal). */
const EXCERPT_CHARS = 200;

/**
 * Parse one searchJobsV3 response body into candidates, or the shape
 * fault. Drop+count on unusable rows; ONE log line per body names the
 * counts and each candidate id<->title head (the linkedin-parser req-9
 * oracle idiom). Never throws.
 */
export function parseSearchJobs(body: string): SearchJobsResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return shapeFault(body);
  }
  const jobs = readJobsInPage(parsed);
  if (jobs === null) return shapeFault(body);
  const candidates: GlintsCandidate[] = [];
  let dropped = 0;
  for (const job of jobs) {
    const candidate = normalizeCandidate(job);
    if (candidate === null) {
      dropped += 1;
      continue;
    }
    candidates.push(candidate);
  }
  const heads = candidates
    .map((candidate) => `${candidate.id.slice(0, 8)}↔"${candidate.title.slice(0, 25)}"`)
    .join(", ");
  console.log(`glints-parser: ${candidates.length} candidate(s), ${dropped} dropped — ${heads}`);
  return { kind: "rows", candidates, hasMore: readHasMore(parsed) };
}

/** The shape-fault verdict + its Actions-log line. */
function shapeFault(body: string): SearchJobsResult {
  const excerpt = body.trim().slice(0, EXCERPT_CHARS).replace(/\s+/g, " ");
  console.log(`glints-parser: shape fault — data.searchJobsV3.jobsInPage missing — ${excerpt}`);
  return { kind: "shapeFault", excerpt };
}

/** Read data.searchJobsV3.jobsInPage; null unless the whole path holds an array. */
function readJobsInPage(parsed: unknown): unknown[] | null {
  if (parsed === null || typeof parsed !== "object") return null;
  const data = (parsed as Record<string, unknown>).data;
  if (data === null || typeof data !== "object") return null;
  const search = (data as Record<string, unknown>).searchJobsV3;
  if (search === null || typeof search !== "object") return null;
  const jobs = (search as Record<string, unknown>).jobsInPage;
  return Array.isArray(jobs) ? jobs : null;
}

/** Read data.searchJobsV3.hasMore; true only on the literal boolean true. */
function readHasMore(parsed: unknown): boolean {
  if (parsed === null || typeof parsed !== "object") return false;
  const data = (parsed as Record<string, unknown>).data;
  if (data === null || typeof data !== "object") return false;
  const search = (data as Record<string, unknown>).searchJobsV3;
  if (search === null || typeof search !== "object") return false;
  return (search as Record<string, unknown>).hasMore === true;
}

/** Map one raw job row to a candidate, or null (drop+count) when unusable. */
function normalizeCandidate(job: unknown): GlintsCandidate | null {
  if (job === null || typeof job !== "object") return null;
  const record = job as Record<string, unknown>;
  const id = readUuid(record.id);
  const title = readNonEmpty(record.title);
  const company = readCompany(record.company);
  const createdAt = normalizeTimestamp(record.createdAt);
  if (id === null || title === null || company === null || createdAt === null) return null;
  return {
    id,
    title,
    company,
    city: readCity(record.city),
    salary: readSalary(record.salaries),
    createdAt,
  };
}

function readCompany(company: unknown): string | null {
  if (company === null || typeof company !== "object") return null;
  const record = company as Record<string, unknown>;
  const name = readNonEmpty(record.name);
  if (name !== null) return name;
  return readNonEmpty(record.brandName);
}

function readCity(city: unknown): string | null {
  if (city === null || typeof city !== "object") return null;
  return readNonEmpty((city as Record<string, unknown>).name);
}

function readSalary(salaries: unknown): GlintsSalary | null {
  if (!Array.isArray(salaries) || salaries.length === 0) return null;
  const first = salaries[0];
  if (first === null || typeof first !== "object") return null;
  const record = first as Record<string, unknown>;
  return {
    minAmount: readNumber(record.minAmount),
    maxAmount: readNumber(record.maxAmount),
    currency: readNonEmpty(record.CurrencyCode),
    salaryType: readNonEmpty(record.salaryType),
    salaryMode: readNonEmpty(record.salaryMode),
  };
}

function readUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return UUID_SHAPE_RE.test(value) ? value.toLowerCase() : null;
}

function readNonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * The served createdAt (microsecond precision) truncated to the canonical
 * ms-precision ISO string; null when absent or unparseable (a post that
 * cannot pass filterRecent is dropped at the source, never downstream).
 */
function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * The detail-page JSON-LD facts (D4's enrichment tuple: salary,
 * requirements, and the card's city). jobBenefits, industry, and
 * occupationalCategory stay unparsed — the judge's decision drivers, not
 * data for its own sake.
 */
export interface JobPostingFacts {
  /** The job description, HTML-stripped to text (the "Requirements" body). */
  description: string;
  /** schema.org MonetaryAmount: currency + value.{minValue,maxValue,unitText}. */
  baseSalary: {
    min: number | null;
    max: number | null;
    currency: string | null;
    unitText: string | null;
  } | null;
  /** "Full-time" (JSON-LD allows an array — joined with ", "). */
  employmentType: string | null;
  skills: string[];
  /** credentialCategory, or a plain string. */
  educationRequirements: string | null;
  /** monthsOfExperience from experienceRequirements. */
  experienceMonths: number | null;
}

/** Matches ld+json script blocks in either attribute order (the extract.ts idiom). */
const LD_JSON_RE = /<script[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i;

/**
 * Parse the detail page's server HTML for the JobPosting JSON-LD block.
 * A BreadcrumbList block rides alongside (the coexistence edge) — the
 * parser picks the JobPosting, never the first block. A malformed block
 * is skipped; a page with no JobPosting block yields null (the 1-of-3
 * degradation — the text degrades, never the throw). Never throws.
 */
export function parseJobPosting(html: string): JobPostingFacts | null {
  const blockRe = new RegExp(LD_JSON_RE.source, "gi");
  let match: RegExpExecArray | null = blockRe.exec(html);
  while (match !== null) {
    const current = match;
    match = blockRe.exec(html);
    let parsed: unknown;
    try {
      parsed = JSON.parse(current[1] ?? "");
    } catch {
      continue; // a malformed block is skipped, never thrown
    }
    const facts = factsFromGraph(parsed);
    if (facts !== null) return facts;
  }
  return null;
}

/** Scan one ld+json block (an object, an array, or a @graph) for the JobPosting. */
function factsFromGraph(parsed: unknown): JobPostingFacts | null {
  const blocks: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  for (const block of blocks) {
    if (block === null || typeof block !== "object") continue;
    const record = block as Record<string, unknown>;
    if (record["@type"] === "JobPosting") return factsFromJobPosting(record);
    const graph: unknown = record["@graph"];
    if (Array.isArray(graph)) {
      for (const node of graph) {
        if (
          node !== null &&
          typeof node === "object" &&
          (node as Record<string, unknown>)["@type"] === "JobPosting"
        ) {
          return factsFromJobPosting(node as Record<string, unknown>);
        }
      }
    }
  }
  return null;
}

function factsFromJobPosting(record: Record<string, unknown>): JobPostingFacts {
  return {
    description: htmlToText(readString(record.description)),
    baseSalary: readBaseSalary(record.baseSalary),
    employmentType: readEmploymentType(record.employmentType),
    skills: readStringArray(record.skills),
    educationRequirements: readEducation(record.educationRequirements),
    experienceMonths: readExperienceMonths(record.experienceRequirements),
  };
}

/**
 * schema.org: { currency, value: { minValue, maxValue, unitText } }; a flat
 * { currency, minValue, maxValue } shape rides too (both appear in the
 * wild). The spike's capture pins the real one (lesson 6).
 */
function readBaseSalary(value: unknown): JobPostingFacts["baseSalary"] {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const nestedValue: unknown = record.value;
  const nested: Record<string, unknown> | null =
    nestedValue !== null && typeof nestedValue === "object" && !Array.isArray(nestedValue)
      ? (nestedValue as Record<string, unknown>)
      : null;
  const field = (key: string): unknown =>
    record[key] ?? (nested !== null ? nested[key] : undefined);
  const min = readNumber(field("minValue"));
  const max = readNumber(field("maxValue"));
  const currency = readNonEmpty(field("currency"));
  const unitText = readNonEmpty(field("unitText"));
  if (min === null && max === null && currency === null && unitText === null) return null;
  return { min, max, currency, unitText };
}

function readEmploymentType(value: unknown): string | null {
  if (typeof value === "string") return readNonEmpty(value);
  if (Array.isArray(value)) {
    const parts = value
      .map((part) => readNonEmpty(part))
      .filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(", ") : null;
  }
  return null;
}

function readStringArray(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = readNonEmpty(value);
    return trimmed === null ? [] : [trimmed];
  }
  if (Array.isArray(value)) {
    return value.map((part) => readNonEmpty(part)).filter((part): part is string => part !== null);
  }
  return [];
}

function readEducation(value: unknown): string | null {
  if (typeof value === "string") return readNonEmpty(value);
  if (value !== null && typeof value === "object") {
    return readNonEmpty((value as Record<string, unknown>).credentialCategory);
  }
  return null;
}

function readExperienceMonths(value: unknown): number | null {
  if (value === null || typeof value !== "object") return null;
  return readNumber((value as Record<string, unknown>).monthsOfExperience);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const HTML_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "—",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&ldquo;": "“",
  "&rdquo;": "”",
};

/**
 * Minimal HTML-to-text for the JSON-LD description: block-closing tags
 * break lines, tags strip, the common entities decode. Not a general HTML
 * parser — the JobPosting description is rich text and the judge needs
 * the words.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<\s*(br|\/p|\/li|\/div|\/h[1-6]|\/tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/gi, (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] ?? entity)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The description head length: the judge's context is bounded and the full
 * description can run thousands of words. A first-pass value, marked for
 * the post-launch retune (lesson 8: every precedent needed measured
 * revision after first live runs).
 */
export const DESCRIPTION_MAX_CHARS = 800;

/**
 * Build the text the judge reads: the card facts always, the detail-page
 * facts when the enrichment parsed them. The JSON-LD baseSalary wins over
 * the card salary (the detail page is the fresher structured source); a
 * missing JSON-LD block degrades the text to the card facts, never the
 * post's recency membership (D4).
 */
export function buildGlintsText(candidate: GlintsCandidate, facts: JobPostingFacts | null): string {
  const lines: string[] = [`${candidate.title} — ${candidate.company}`];
  const salary = renderSalary(facts, candidate.salary);
  lines.push(
    candidate.city === null ? `Salary: ${salary}` : `${candidate.city} · Salary: ${salary}`,
  );
  if (facts !== null) {
    const meta: string[] = [];
    if (facts.employmentType !== null) meta.push(`Employment: ${facts.employmentType}`);
    if (facts.experienceMonths !== null) meta.push(`Experience: ${facts.experienceMonths} months`);
    if (facts.educationRequirements !== null)
      meta.push(`Education: ${facts.educationRequirements}`);
    if (meta.length > 0) lines.push(meta.join(" · "));
    if (facts.skills.length > 0) lines.push(`Skills: ${facts.skills.join(", ")}`);
    const head = facts.description.slice(0, DESCRIPTION_MAX_CHARS).trim();
    if (head.length > 0) {
      lines.push(
        facts.description.length > DESCRIPTION_MAX_CHARS
          ? `Requirements: ${head}…`
          : `Requirements: ${head}`,
      );
    }
  }
  return lines.join("\n");
}

/** "Rp 5000000-7000000/bulan" — raw amounts as served; the compact "juta"
 *  rendering waits for the spike's verified unit (lesson 8). */
function renderSalary(facts: JobPostingFacts | null, card: GlintsSalary | null): string {
  const amount = facts?.baseSalary ?? null;
  if (amount !== null) {
    const range = renderRange(amount.min, amount.max);
    if (range !== null)
      return `${renderCurrency(amount.currency)}${range}${renderUnit(amount.unitText)}`;
  }
  if (card !== null) {
    const range = renderRange(card.minAmount, card.maxAmount);
    if (range !== null) return `${renderCurrency(card.currency)}${range}`;
  }
  return "Not Disclosed";
}

function renderRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${min}-${max}`;
  if (min !== null) return `${min}`;
  if (max !== null) return `${max}`;
  return null;
}

function renderCurrency(currency: string | null): string {
  if (currency === "IDR") return "Rp ";
  return currency === null ? "" : `${currency} `;
}

/** The JSON-LD unitText is the verified unit field (MONTH/YEAR); the card's
 *  salaryMode values are unverified pre-spike and render without a suffix. */
function renderUnit(unitText: string | null): string {
  if (unitText === "MONTH") return "/bulan";
  if (unitText === "YEAR") return "/tahun";
  return "";
}

/**
 * Mint one Post from an enriched candidate. The surface stamp is NOT set
 * here — the orchestration stamps at slot write (the stamp-at-slot-write
 * precedent), so the parser stays pure.
 */
export function mintGlintsPost(candidate: GlintsCandidate, text: string): Post {
  return {
    platform: "glints",
    id: candidate.id,
    text,
    author: candidate.company,
    permalink: buildDetailUrl(candidate.id),
    timestamp: candidate.createdAt,
  };
}

/** The slugless detail URL — the search payload carries no slug, only the id. */
export function buildDetailUrl(id: string): string {
  return `${DETAIL_URL_PREFIX}/${id}`;
}
