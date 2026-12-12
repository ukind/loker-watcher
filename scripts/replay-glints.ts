/**
 * Offline replay for the Glints raw-body captures (design 2026-12-05,
 * Slice 11; D8's mirrored pair): read one or more capture SESSION
 * directories (captures/<UTC session stamp>/ — the sink's layout: one
 * atomic JSON file per body, named <padded ordinal>-<slug>.json, so
 * lexical order IS arrival order), re-run the parsers over every
 * recorded body, and print the evidence the walk produced. This script
 * decides nothing — it is the offline half of the capture-first
 * precondition (lesson 6): a red probe-glints run's bodies land as the
 * glints-captures artifact, and the operator replays them here to
 * debug the parser against the real payload.
 *
 * The parser discriminator rides the record itself (kind: search |
 * fallback | detail — the capture envelope's field): parseSearchJobs
 * over the search/fallback bodies (the evaluate arm's POST and the
 * explore-capture arm's captured XHR), parseJobPosting over the detail
 * bodies (the enrichment pages). A fallback body is the one deliberate
 * robots departure (D2/D3) — leg-visible in the kind, so an offline
 * replay of a challenge event tells the departure arm's bodies from the
 * steady state's. The parsers never throw: the shape fault and the
 * no-JobPosting degradation land in the analysis, never as an
 * exception (the parser's own one-line oracle fires per body beside
 * this script's lines — the dropped rows and the candidate heads ride
 * it, not the replay's own lines).
 *
 * Shape: the replay-linkedin idiom — exported runReplay + ReplayDeps
 * (gate failures THROW, the caller owns the exit), one tagged local
 * gate (zero argv), entry-guarded main whose wrapper prints the usage
 * line bare and wraps every other failure as `replay: FAILED —
 * <message>` + exit 1.
 *
 * An EMPTY session directory is a reported no-op, never a failure
 * (defb8af): a walk that died before any body landed — blocked at the
 * origin navigation — writes nothing, and the probe workflow's
 * if-no-files-found: ignore covers the artifact side. The replay names
 * the empty session in its header line and moves on.
 *
 * Usage: npx tsx scripts/replay-glints.ts <captures/<session-stamp>/> [more-sessions...]
 *   (the hosted run's captures are ephemeral on the runner — dispatch
 *   probe-glints and download the glints-captures artifact first;
 *   local npm start sessions roll off after CAPTURE_KEEP_SESSIONS = 20,
 *   src/glints-capture.ts)
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CAPTURE_SCHEMA_VERSION, type GlintsCaptureRecord } from "../src/glints-capture.js";
import { type JobPostingFacts, parseJobPosting, parseSearchJobs } from "../src/glints-parser.js";
import {
  isReplayNoInput,
  makeReplayNoInput,
  type ReplayNoInput,
  runReplaySkeleton,
} from "./replay-skeleton.js";

/**
 * The usage line — the zero-argv gate's message, printed bare by the
 * CLI wrapper. Carries the evidence lifecycle: the hosted runner's
 * captures are ephemeral (the probe-glints workflow uploads them as
 * the glints-captures artifact), and local sessions roll off after
 * CAPTURE_KEEP_SESSIONS = 20 — replay promptly or copy captures/ out
 * first (the operator-visible half of D8).
 */
const USAGE =
  "replay: usage — npx tsx scripts/replay-glints.ts <captures/<session-stamp>/> [more-sessions...]" +
  " — the hosted run's captures are ephemeral on the runner (dispatch probe-glints, download the" +
  " glints-captures artifact); local sessions roll off after ~20 (CAPTURE_KEEP_SESSIONS)";

// --- the tagged zero-argv gate (name constant + factory + guard),
//     shared via scripts/replay-skeleton.ts (F016); local to this file
//     only in its usage line, because the gate message carries the evidence lifecycle of this replay's captures ---

export { isReplayNoInput, REPLAY_NO_INPUT, type ReplayNoInput } from "./replay-skeleton.js";

/** Thrown when runReplay receives no session directory. */
export function replayNoInput(): ReplayNoInput {
  return makeReplayNoInput(USAGE);
}

/** The replay's analysis of one captured body (the evidence behind the printed lines). */
export interface BodyAnalysis {
  /** The capture record's ordinal (arrival order within the session). */
  ordinal: number;
  /** Which parser the replay ran — the record's own discriminator. */
  kind: GlintsCaptureRecord["kind"];
  /** The walk label the record carried ("glints/<value>" / "glints/detail"). */
  label: string;
  /** The full response URL the record carried. */
  url: string;
  /** The HTTP status the call returned. */
  status: number;
  /** Parsed candidates (search/fallback only; 0 for detail). */
  candidates: number;
  /** The search payload's hasMore flag (search/fallback rows only; false for detail bodies and shape faults). */
  hasMore: boolean;
  /** The shape-fault excerpt when the search body shape-faulted; undefined otherwise. */
  shapeFault: string | undefined;
  /** True when a detail body carried a parseable JobPosting block. */
  jobPosting: boolean;
  /** The parsed detail-page facts (detail only); null when no block parsed or the body is not a detail body. */
  facts: JobPostingFacts | null;
}

/**
 * Analyze one capture record: dispatch on the record's kind and re-run
 * the parser over the verbatim body. The parsers never throw — the
 * shape fault and the no-block degradation land in the analysis, never
 * as an exception. Pure over the record.
 */
export function analyzeRecord(record: GlintsCaptureRecord): BodyAnalysis {
  if (record.kind === "detail") {
    const facts = parseJobPosting(record.body);
    return {
      ordinal: record.ordinal,
      kind: record.kind,
      label: record.label,
      url: record.url,
      status: record.status,
      candidates: 0,
      hasMore: false,
      shapeFault: undefined,
      jobPosting: facts !== null,
      facts,
    };
  }
  const parsed = parseSearchJobs(record.body);
  return {
    ordinal: record.ordinal,
    kind: record.kind,
    label: record.label,
    url: record.url,
    status: record.status,
    candidates: parsed.kind === "rows" ? parsed.candidates.length : 0,
    hasMore: parsed.kind === "rows" ? parsed.hasMore : false,
    shapeFault: parsed.kind === "shapeFault" ? parsed.excerpt : undefined,
    jobPosting: false,
    facts: null,
  };
}

/** Print one body's evidence block — every line under the `replay:` prefix (the oracle-channel doctrine). */
export function printBodyAnalysis(analysis: BodyAnalysis): void {
  console.log(
    `replay: body ${analysis.ordinal} — ${analysis.kind} ${analysis.label} — HTTP ${analysis.status} ${analysis.url}`,
  );
  if (analysis.kind === "detail") {
    console.log(
      analysis.jobPosting
        ? "replay: detail — JobPosting parsed"
        : "replay: detail — no JobPosting block (the text degrades to the card facts)",
    );
    if (analysis.facts !== null) console.log(factsLine(analysis.facts));
    return;
  }
  if (analysis.shapeFault !== undefined) {
    console.log(`replay: ${analysis.kind} — SHAPE FAULT — ${analysis.shapeFault}`);
    return;
  }
  console.log(
    `replay: ${analysis.kind} — ${analysis.candidates} candidate(s), hasMore ${analysis.hasMore}`,
  );
}

/** The detail facts summary line: the enrichment tuple the page carried, one field per part. */
function factsLine(facts: JobPostingFacts): string {
  const parts: string[] = [
    `employment: ${facts.employmentType ?? "-"}`,
    `experience: ${facts.experienceMonths !== null ? `${facts.experienceMonths} months` : "-"}`,
    `education: ${facts.educationRequirements ?? "-"}`,
    `skills: ${String(facts.skills.length)}`,
    `description: ${String(facts.description.length)} chars`,
    `salary: ${salarySummary(facts.baseSalary)}`,
  ];
  return `replay: detail facts — ${parts.join(" · ")}`;
}

/** The JSON-LD baseSalary as the diagnostic sees it (structured, not the judged-text render). */
function salarySummary(salary: JobPostingFacts["baseSalary"]): string {
  if (salary === null) return "-";
  return `${salary.currency ?? "-"} ${salaryRange(salary.min, salary.max)}/${salary.unitText ?? "-"}`;
}

function salaryRange(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${min}-${max}`;
  if (min !== null) return `${min}`;
  if (max !== null) return `${max}`;
  return "-";
}

function isGlintsCaptureRecord(value: unknown): value is GlintsCaptureRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<GlintsCaptureRecord>;
  return (
    typeof record.schemaVersion === "number" &&
    typeof record.capturedAt === "string" &&
    typeof record.label === "string" &&
    typeof record.ordinal === "number" &&
    (record.kind === "search" || record.kind === "fallback" || record.kind === "detail") &&
    typeof record.url === "string" &&
    typeof record.status === "number" &&
    typeof record.body === "string"
  );
}

/** Read + validate one capture file. Every failure THROWS — the wrapper wraps it as FAILED. */
async function readCapture(
  path: string,
  readText: (path: string) => Promise<string>,
): Promise<GlintsCaptureRecord> {
  const parsed: unknown = JSON.parse(await readText(path));
  if (!isGlintsCaptureRecord(parsed)) {
    throw new Error(
      `replay: ${path} — not a GlintsCaptureRecord envelope (schemaVersion/capturedAt/label/ordinal/kind/url/status/body)`,
    );
  }
  if (parsed.schemaVersion !== CAPTURE_SCHEMA_VERSION) {
    throw new Error(
      `replay: ${path} — capture schemaVersion ${String(parsed.schemaVersion)}, this replay reads version ${CAPTURE_SCHEMA_VERSION}`,
    );
  }
  return parsed;
}

export interface ReplayDeps {
  /** Session directories to replay, in input order. Default: process.argv.slice(2). */
  argv?: readonly string[];
  /** Lists one session directory. Default: readdir(path). */
  readdir?: (path: string) => Promise<string[]>;
  /** Reads one capture file. Default: readFile(path, "utf8"). */
  readText?: (path: string) => Promise<string>;
}

export interface ReplayResult {
  /** One analysis per captured body, across all session directories, in input order. */
  reports: BodyAnalysis[];
}

/**
 * Run the replay over one or more capture session directories: read
 * each session's capture files in filename-lexical order (the sink's
 * padded ordinals make it arrival order), validate each envelope,
 * re-run the parser per the record's kind, print the evidence block,
 * and resolve with the per-body analyses. Gate failures THROW (the
 * replay-linkedin model): the zero-argv gate is tagged, every
 * read/parse/shape failure keeps its own message for the FAILED
 * wrapper. An empty session directory is a reported no-op.
 */
export async function runReplay(deps: ReplayDeps = {}): Promise<ReplayResult> {
  return runReplaySkeleton(USAGE, deps, async (argv, readText) => {
    const listDir = deps.readdir ?? readdir;
    const reports: BodyAnalysis[] = [];
    for (const sessionDir of argv) {
      // The sink names files <padded ordinal>-<slug>.json, so lexical
      // order IS arrival order; anything not .json is operator noise and
      // stays unread.
      const names = (await listDir(sessionDir)).filter((name) => name.endsWith(".json")).sort();
      console.log(`replay: session ${sessionDir} — ${names.length} capture file(s)`);
      if (names.length === 0) continue; // the reported no-op (defb8af)
      const session: BodyAnalysis[] = [];
      for (const name of names) {
        const analysis = analyzeRecord(await readCapture(join(sessionDir, name), readText));
        printBodyAnalysis(analysis);
        session.push(analysis);
      }
      printSessionVerdict(session);
      reports.push(...session);
    }
    return reports;
  });
}

/** The session's tallies — the kind counts, the shape faults, the JobPosting fraction, and the robots-departure flag. */
function printSessionVerdict(analyses: readonly BodyAnalysis[]): void {
  const search = analyses.filter((analysis) => analysis.kind === "search").length;
  const fallback = analyses.filter((analysis) => analysis.kind === "fallback").length;
  const detail = analyses.filter((analysis) => analysis.kind === "detail").length;
  const faults = analyses.filter((analysis) => analysis.shapeFault !== undefined).length;
  const withJobPosting = analyses.filter(
    (analysis) => analysis.kind === "detail" && analysis.jobPosting,
  ).length;
  const departure = fallback > 0 ? " — the fallback record(s) are the robots departure" : "";
  console.log(
    `replay: verdict — ${analyses.length} record(s): ${search} search, ${fallback} fallback, ${detail} detail — ${faults} shape fault(s), ${withJobPosting} detail page(s) with JobPosting (${detail - withJobPosting} without)${departure}`,
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The CLI contract: the usage line bare on zero argv, every other
  // failure wrapped as `replay: FAILED — <message>`, exit 1 either way.
  runReplay().catch((error: unknown) => {
    if (isReplayNoInput(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`replay: FAILED — ${message}`);
    process.exit(1);
  });
}
