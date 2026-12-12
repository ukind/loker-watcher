/**
 * watcher.config.json — the source of truth for what the watcher watches.
 *
 * The operator edits this one committed file to add a keyword, a candidate
 * term, a tag, a profile page or a search URL. No code change and no Actions
 * variable is involved. A missing or malformed file fails the run loudly: a
 * silent fallback to built-in defaults would let a typo keep watching the
 * wrong thing, which is the failure mode this module exists to remove.
 */
import { readFile } from "node:fs/promises";
import { CONFIG_PATH } from "./config.js";

/** One surface to sample. `tag` builds the tag-page URL; `url` is verbatim;
 * `linkedin` and `glints` stay valid config values whose raw keyword
 * strings their fetch legs consume directly (neither ever resolves to a
 * URL here — the PC leg takes linkedin, the hosted walk takes glints).
 * Optional
 * per-surface judge lists: a present non-empty list replaces the top-level
 * pair for that surface's posts; absent or [] falls back per key. */
export type Surface =
  | {
      type: "tag";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    }
  | {
      type: "url";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    }
  | {
      type: "linkedin";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    }
  | {
      type: "glints";
      value: string;
      keywords?: readonly string[];
      negativeKeywords?: readonly string[];
    };

/** One configured linkedin surface (raw keyword string, never a URL). */
export type LinkedinSurface = Extract<Surface, { type: "linkedin" }>;

/** One configured glints surface: a search keyword, or the reserved "all"
 *  value that maps to the empty-SearchTerm main-board query. Never a URL. */
export type GlintsSurface = Extract<Surface, { type: "glints" }>;

/** A surface resolved to the URL Playwright loads, plus its log label. */
export interface ResolvedSurface {
  /** Always "threads": LinkedIn rides the PC fetch leg and never resolves here. */
  platform: "threads";
  /** Log label: `tag/hiring`, or the full URL for a `url` surface. */
  label: string;
  /** Absolute URL to load. */
  url: string;
  /** The raw surface type (email-per-surface stamp, design D2): results
   *  carry their own identity past any list compaction downstream. */
  type: "tag" | "url";
  /** The raw surface value exactly as configured. */
  value: string;
}

/** Reasoning effort level for the LLM judge's chat-completions calls. */
export type ReasoningEffort = "low" | "medium" | "high";

/** Per-platform switches for the three acquisition legs. */
interface PlatformFlags {
  /** Fetch + judge the PC leg pushed LinkedIn payload. */
  linkedin: boolean;
  /** Walk the Threads surfaces. */
  threads: boolean;
  /** Walk the Glints surfaces (the hosted anonymous GraphQL walk). */
  glints: boolean;
}

/** Shape of watcher.config.json. */
export interface WatcherConfig {
  keywords: string[];
  candidateTerms: string[];
  /** Terms that veto a post the judge would otherwise accept. Absent -> []. */
  negativeKeywords: string[];
  surfaces: Surface[];
  platforms: PlatformFlags;
  recencyHours: number;
  reasoningEffort: ReasoningEffort;
  scrollRounds: number;
  /** PC-loop wake band floor in minutes. Absent -> 60 (the operator target). */
  linkedinWakeMinMinutes: number;
  /** PC-loop wake band ceiling in minutes. Absent -> 60. */
  linkedinWakeMaxMinutes: number;
}

const ALLOWED_KEYS = [
  "keywords",
  "candidateTerms",
  "negativeKeywords",
  "surfaces",
  "platforms",
  "recencyHours",
  "reasoningEffort",
  "scrollRounds",
  "linkedinWakeMinMinutes",
  "linkedinWakeMaxMinutes",
] as const;

const THREADS_HOST = "www.threads.com";

/**
 * Read and validate the config file. Throws with the path and the offending
 * key when the file is missing, unparsable, or fails any rule below.
 */
export async function loadWatcherConfig(
  filePath: string = CONFIG_PATH,
  warn: (message: string) => void = (message) => console.warn(message),
): Promise<WatcherConfig> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "unknown";
    throw new Error(
      `config: cannot read ${filePath} (${code}) — this file is the source of truth for surfaces, keywords, candidate terms and the recency window`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`config: ${filePath} is not valid JSON: ${message}`);
  }

  const { config, warnings } = validateConfig(parsed, filePath);
  for (const warning of warnings) warn(warning);
  return config;
}

function validateConfig(
  parsed: unknown,
  filePath: string,
): { config: WatcherConfig; warnings: string[] } {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`config: ${filePath} must contain a JSON object`);
  }
  const record = parsed as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (!(ALLOWED_KEYS as readonly string[]).includes(key)) {
      throw new Error(
        `config: ${filePath} has unknown key "${key}" — allowed keys: ${ALLOWED_KEYS.join(", ")}`,
      );
    }
  }

  const keywords = readStringArray(record.keywords, "keywords", filePath, true);
  const candidateTerms = readStringArray(record.candidateTerms, "candidateTerms", filePath, false);
  const negativeKeywords = readNegativeKeywords(record.negativeKeywords, filePath);
  const { surfaces, warnings } = readSurfaces(record.surfaces, filePath);
  const platforms = readPlatforms(record.platforms, filePath);
  // The flag-aware relational rule (the research checkpoint): a platform
  // switched ON in "platforms" must list at least 1 surface of its type,
  // or the run fails naming the platform. Threads rides the tag+url pair;
  // every other platform maps 1:1 to its surface type. A platform switched
  // OFF with zero of its surfaces is the legitimate parked shape — the
  // old flag-blind >=1-linkedin rule died when a threads+glints config
  // with zero linkedin surfaces became valid.
  const surfaceCounts = new Map<Surface["type"], number>();
  for (const surface of surfaces) {
    surfaceCounts.set(surface.type, (surfaceCounts.get(surface.type) ?? 0) + 1);
  }
  const threadsSurfaceCount = (surfaceCounts.get("tag") ?? 0) + (surfaceCounts.get("url") ?? 0);
  const enabledPlatforms: ReadonlyArray<readonly [name: string, flag: boolean, count: number]> = [
    ["linkedin", platforms.linkedin, surfaceCounts.get("linkedin") ?? 0],
    ["threads", platforms.threads, threadsSurfaceCount],
    ["glints", platforms.glints, surfaceCounts.get("glints") ?? 0],
  ];
  for (const [name, flag, count] of enabledPlatforms) {
    if (flag && count < 1) {
      throw new Error(
        `config: ${filePath} has ${count} ${name} surface(s) — platform "${name}" is enabled in "platforms", so at least 1 is required`,
      );
    }
  }
  const recencyHours = readRecencyHours(record.recencyHours, filePath);
  const reasoningEffort = readReasoningEffort(record.reasoningEffort, filePath);
  const scrollRounds = readScrollRounds(record.scrollRounds, filePath);
  const linkedinWakeMinMinutes = readLinkedinWakeMinutes(
    record.linkedinWakeMinMinutes,
    "linkedinWakeMinMinutes",
    filePath,
  );
  const linkedinWakeMaxMinutes = readLinkedinWakeMinutes(
    record.linkedinWakeMaxMinutes,
    "linkedinWakeMaxMinutes",
    filePath,
  );

  return {
    config: {
      keywords,
      candidateTerms,
      negativeKeywords,
      surfaces,
      platforms,
      recencyHours,
      reasoningEffort,
      scrollRounds,
      linkedinWakeMinMinutes,
      linkedinWakeMaxMinutes,
    },
    warnings,
  };
}

function readStringArray(
  value: unknown,
  key: string,
  filePath: string,
  requireNonEmpty: boolean,
): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`config: ${filePath} "${key}" must be an array`);
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`config: ${filePath} "${key}" must contain only non-empty strings`);
    }
    out.push(item);
  }
  if (requireNonEmpty && out.length === 0) {
    throw new Error(`config: ${filePath} "${key}" must not be empty`);
  }
  return out;
}

function readSurfaces(
  value: unknown,
  filePath: string,
): { surfaces: Surface[]; warnings: string[] } {
  if (!Array.isArray(value)) {
    throw new Error(`config: ${filePath} "surfaces" must be an array`);
  }
  if (value.length === 0) {
    throw new Error(`config: ${filePath} "surfaces" must not be empty`);
  }
  const out: Surface[] = [];
  for (const item of value) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(
        `config: ${filePath} "surfaces" entries must be objects with a "type" and a "value"`,
      );
    }
    const entry = item as Record<string, unknown>;
    const type = entry.type;
    const surfaceValue = entry.value;
    if (type !== "tag" && type !== "url" && type !== "linkedin" && type !== "glints") {
      throw new Error(
        `config: ${filePath} surface "type" must be "tag", "url", "linkedin", or "glints", got ${JSON.stringify(type)}`,
      );
    }
    if (typeof surfaceValue !== "string" || surfaceValue.trim().length === 0) {
      throw new Error(`config: ${filePath} surface "value" must be a non-empty string`);
    }
    if (type === "url") {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(surfaceValue);
      } catch {
        throw new Error(
          `config: ${filePath} surface "value" is not an absolute URL: ${surfaceValue}`,
        );
      }
      if (parsedUrl.protocol !== "https:" || parsedUrl.host !== THREADS_HOST) {
        throw new Error(
          `config: ${filePath} surface URL must be https://${THREADS_HOST}/... — got ${surfaceValue}`,
        );
      }
    }
    const keywords = readSurfaceList(entry.keywords, "keywords", filePath, type, surfaceValue);
    const negativeKeywords = readSurfaceList(
      entry.negativeKeywords,
      "negativeKeywords",
      filePath,
      type,
      surfaceValue,
    );
    out.push({
      type,
      value: surfaceValue,
      ...(keywords !== undefined ? { keywords } : {}),
      ...(negativeKeywords !== undefined ? { negativeKeywords } : {}),
    });
  }
  // The per-platform >=1-surface rule moved to validateConfig (the
  // flag-aware relational check): readSurfaces runs before readPlatforms
  // and cannot see the flags, so a platform switched OFF with zero of its
  // surfaces died here for nothing. Only the duplicate warn stays.
  const warnings = duplicateSurfaceWarnings(out, filePath);
  return { surfaces: out, warnings };
}

/**
 * Optional per-surface keyword list: absent or [] -> undefined (the resolver
 * falls back to the top-level list for that key); present -> the validated
 * non-empty strings. Unlike readNegativeKeywords, absence does NOT become
 * [] — an absent surface negative list must never override the global veto.
 * Errors name the file, the surface, and the key.
 */
function readSurfaceList(
  value: unknown,
  key: "keywords" | "negativeKeywords",
  filePath: string,
  type: string,
  surfaceValue: string,
): readonly string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const where = `config: ${filePath} surface ${type} "${surfaceValue}" "${key}"`;
  if (!Array.isArray(value)) {
    throw new Error(`${where} must be an array`);
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`${where} must contain only non-empty strings`);
    }
    out.push(item);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Duplicate configured surfaces (design D7): two identical entries produce
 * one group key downstream, hence one email. The load stays valid — each
 * duplicated key yields one warning string naming the duplicate so the
 * operator can clean the config. Pure: strings are returned, not printed;
 * loadWatcherConfig owns the printing (the resolveCeilings split,
 * src/judge-ceilings.ts:55,119).
 */
function duplicateSurfaceWarnings(surfaces: readonly Surface[], filePath: string): string[] {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const warned = new Set<string>();
  for (const surface of surfaces) {
    const key = `${surface.type}|${surface.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      continue;
    }
    if (warned.has(key)) continue;
    warned.add(key);
    warnings.push(
      `config: ${filePath} duplicate surface ${surface.type} "${surface.value}" — watched once; delete the extra entry from "surfaces"`,
    );
  }
  return warnings;
}

/**
 * Required per-platform switches: an absent block, a missing member, or a
 * non-boolean member each fail with the path and the key. Which platforms
 * run is an operator decision, so there is no default to fall back to.
 * Extra members inside the block are ignored (the readSurfaces precedent).
 */
function readPlatforms(value: unknown, filePath: string): PlatformFlags {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      `config: ${filePath} "platforms" must be an object with "linkedin", "threads", and "glints" boolean members`,
    );
  }
  const record = value as Record<string, unknown>;
  const linkedin = record.linkedin;
  if (linkedin === undefined) {
    throw new Error(
      `config: ${filePath} "platforms.linkedin" is required — true watches the platform, false skips it`,
    );
  }
  if (typeof linkedin !== "boolean") {
    throw new Error(
      `config: ${filePath} "platforms.linkedin" must be a boolean, got ${JSON.stringify(linkedin)}`,
    );
  }
  const threads = record.threads;
  if (threads === undefined) {
    throw new Error(
      `config: ${filePath} "platforms.threads" is required — true watches the platform, false skips it`,
    );
  }
  if (typeof threads !== "boolean") {
    throw new Error(
      `config: ${filePath} "platforms.threads" must be a boolean, got ${JSON.stringify(threads)}`,
    );
  }
  const glints = record.glints;
  if (glints === undefined) {
    throw new Error(
      `config: ${filePath} "platforms.glints" is required — true watches the platform, false skips it`,
    );
  }
  if (typeof glints !== "boolean") {
    throw new Error(
      `config: ${filePath} "platforms.glints" must be a boolean, got ${JSON.stringify(glints)}`,
    );
  }
  return { linkedin, threads, glints };
}

function readRecencyHours(value: unknown, filePath: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`config: ${filePath} "recencyHours" must be a positive number`);
  }
  return Math.floor(value);
}

function readReasoningEffort(value: unknown, filePath: string): ReasoningEffort {
  if (value === undefined) {
    return "medium";
  }
  if (typeof value !== "string") {
    throw new Error(
      `config: ${filePath} "reasoningEffort" must be one of "low", "medium", "high", got ${JSON.stringify(value)}`,
    );
  }
  const normalized = value.toLowerCase();
  if (normalized !== "low" && normalized !== "medium" && normalized !== "high") {
    throw new Error(
      `config: ${filePath} "reasoningEffort" must be one of "low", "medium", "high", got ${JSON.stringify(value)}`,
    );
  }
  return normalized;
}

/** Scroll-round bound for both walks; defaults to the Threads-measured 8. */
const DEFAULT_SCROLL_ROUNDS = 8;

/**
 * Optional scroll knob: absent -> the measured default, present but not a
 * whole number >= 1 -> fail with the path and key. Flooring a walk length
 * silently changes operator intent, so fractions are rejected, not floored.
 */
function readScrollRounds(value: unknown, filePath: string): number {
  if (value === undefined) {
    return DEFAULT_SCROLL_ROUNDS;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(
      `config: ${filePath} "scrollRounds" must be an integer >= 1, got ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/** PC-loop wake band bound in minutes: both keys default to 60 (a flat hour). */
const DEFAULT_LINKEDIN_WAKE_MINUTES = 60;

/**
 * Optional wake-cadence knob, shared by both keys: absent -> the default,
 * present but not a whole number >= 1 -> fail with the path and key. One
 * reader serves both keys because the validation, default, and error shape
 * are identical; only the key name differs (the readStringArray idiom).
 * The cross-key min > max rule is NOT here: it is loop-side only, so the
 * hosted run, the probes, and the one-shot tick stay green on a broken
 * band (resolveLinkedInWakeBand, src/linkedin-behavior.ts, Phase 2).
 */
function readLinkedinWakeMinutes(value: unknown, key: string, filePath: string): number {
  if (value === undefined) {
    return DEFAULT_LINKEDIN_WAKE_MINUTES;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(
      `config: ${filePath} "${key}" must be an integer >= 1, got ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/**
 * Optional negative-keyword veto list: absent -> [], present but not an
 * array of non-empty strings -> fail with the path and key. The judge
 * appends the veto sentence only when the list is non-empty, so [] and
 * absence are the same no-veto state.
 */
function readNegativeKeywords(value: unknown, filePath: string): string[] {
  if (value === undefined) {
    return [];
  }
  return readStringArray(value, "negativeKeywords", filePath, false);
}

/**
 * Resolve configured surfaces to the URLs Playwright loads. Only threads
 * surfaces resolve: linkedin entries stay valid config, but the PC fetch
 * leg (src/linkedin-fetch.ts) consumes their raw value, and glints entries
 * feed the hosted walk (src/fetch-glints.ts) — so the caller partitions
 * both out first; one reaching this function is a wiring bug and fails
 * visibly.
 */
export function resolveSurfaces(surfaces: readonly Surface[]): ResolvedSurface[] {
  return surfaces.map((surface): ResolvedSurface => {
    if (surface.type === "linkedin") {
      throw new Error(
        `linkedin surface "${surface.value}" reached resolveSurfaces — a wiring bug: partition linkedin surfaces out before resolving (the PC fetch leg takes their raw value)`,
      );
    }
    if (surface.type === "glints") {
      throw new Error(
        `glints surface "${surface.value}" reached resolveSurfaces — a wiring bug: partition glints surfaces out before resolving (the hosted walk takes their raw value)`,
      );
    }
    if (surface.type === "tag") {
      return {
        platform: "threads",
        label: `tag/${surface.value}`,
        url: tagPageUrlFor(surface.value),
        type: surface.type,
        value: surface.value,
      };
    }
    return {
      platform: "threads",
      label: surface.value,
      url: surface.value,
      type: surface.type,
      value: surface.value,
    };
  });
}

/** Tag-page URL. Kept local so src/config.ts no longer owns surface policy. */
function tagPageUrlFor(tag: string): string {
  return `https://www.threads.com/tag/${encodeURIComponent(tag)}`;
}
