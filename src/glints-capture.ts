/**
 * The Glints raw-body capture sink (design 2026-12-05, Slice 3; the
 * capture-first precondition, lesson 6 — the harness ships WITH the
 * fetcher): every body the hosted walk acquires — one searchJobsV3
 * response per surface (the evaluate arm OR the explore-capture
 * fallback arm) and each enriched detail-page document — lands as ONE
 * atomic JSON file under
 * captures/<UTC session stamp>/<padded ordinal>-<keyword-slug>.json so
 * scripts/replay-glints.ts can re-run the parsers offline.
 *
 * Mirrors src/linkedin-capture.ts (D8: the mirrored pair — the repo
 * duplicates rather than generalizes; the LinkedIn sink is
 * LinkedIn-shaped, this one is Glints-shaped). The deliberate
 * divergences from the LinkedIn envelope, all forced by the hosted
 * walk's own call shape:
 * - `kind` replaces `matched`. The LinkedIn listener flags
 *   regex-matched bodies amid the SSR firehose; the glints walk ISSUES
 *   its own calls, so there is no matched-vs-diagnostic arm to flag —
 *   and the replay must pick between the two parsers (parseSearchJobs
 *   over "search"/"fallback", parseJobPosting over "detail"), so the
 *   parser discriminator belongs on the record itself. The matched-
 *   arm-only fields (received, minted, fresh) have no analog for the
 *   same reason and are simply absent.
 * - "fallback" is its own kind, not a boolean: a body the
 *   explore-capture arm captured is the one deliberate robots
 *   departure (D2), leg-visible in the capture too, so an offline
 *   replay of a challenge event can tell the departure arm's bodies
 *   from the steady state's.
 *
 * Contract, in order (the LinkedIn shape):
 * - The sink WRITES; it never decides policy. A failed write rejects
 *   with the target named (the writeStateAtomic shape) — the walk's
 *   captureOnce call owns the failure policy.
 * - captureOnce is the fire-and-forget seam the walk arms use: a sink
 *   rejection NEVER rejects the walk. The first failure per walk warns
 *   once (the one-alarm-per-episode discipline, scaled down to a log
 *   line); later failures stay quiet.
 * - The session stamp mints LAZILY on the first capture, so a walk
 *   whose calls fire no bodies creates no directory at all.
 *
 * Root: the captures tree is shared with the LinkedIn sink (the
 * .gitignore line covers both) and the one-writing-leg-per-checkout
 * invariant holds by construction — the PC leg runs from its dedicated
 * clone, the hosted glints walk runs on the Actions runner (fresh tree
 * every tick; the probe workflow uploads the session as an artifact)
 * or a local npm start — so the two sinks' session stamps never share
 * a directory.
 *
 * Testability: the sink is a plain injectable closure — the offline
 * suite passes a tmp root (mkdtemp); production builds it once per
 * walk. A sink-less walk captures nothing, so npm test never writes
 * into the repo.
 */
import { mkdir, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stateTempPath } from "./state.js";

/**
 * The captures root, shared with the LinkedIn sink (both write
 * captures/<stamp>/; see the module header's
 * one-writing-leg-per-checkout invariant). Gitignored scratch, NOT
 * committed state: the one-writer-per-file doctrine does not apply —
 * the hosted run's captures are ephemeral on the runner, and the probe
 * workflow uploads the session as an artifact for offline replay.
 */
const GLINTS_CAPTURES_ROOT = "captures";

/** Envelope schema for one captured body. Bumped on a shape change. */
export const CAPTURE_SCHEMA_VERSION = 1;

/**
 * Retention for the captures root: after each write the sink prunes
 * session-stamp directories beyond the newest N. PRE-SPIKE ESTIMATE
 * (design 2026-12-05, marked for the post-launch retune — lesson 8):
 * a hosted tick writes one small body per surface (a 30-job GraphQL
 * page is a few KB) plus up to ENRICHMENT_CAP detail pages (~850 KB
 * each, the design's Performance note) — roughly 14 MB per tick at the
 * 6-surface, 16-enrichment planning shape. The hosted runner's tree is
 * fresh every tick, so retention only binds local npm start runs
 * (keep-20 is about 280 MB steady state); GLINTS_CAPTURE=off is the
 * disk-pressure escape.
 */
export const CAPTURE_KEEP_SESSIONS = 20;

/**
 * Outlier bound for one captured body (the N051 mirror). A detail page
 * is ~850 KB and a GraphQL search page a few KB, so 8 MB skips only the
 * rare outlier — a body that would dominate the session's bytes on its
 * own. Measured in UTF-8 BYTES, not String.length: length counts UTF-16
 * code units, so a body of multi-byte characters under-reports by up
 * to 4x. The guard SKIPS the write; it never truncates — the replay
 * reads verbatim bodies, and the round-trip pin deep-equals the parsed
 * record, so a truncated body would fail it.
 */
export const CAPTURE_MAX_BODY_BYTES = 8 * 1024 * 1024;

/** Session-stamp directory shape (sessionStamp's output). */
const SESSION_DIR_RE = /^\d{8}T\d{6}Z$/;

/**
 * The metadata envelope INSIDE each capture file: the walk's facts at
 * the moment the body landed. `url` is FULL — the GraphQL endpoint for
 * search/fallback bodies, the detail-page URL for detail bodies.
 */
export interface GlintsCaptureRecord {
  /** Envelope version (CAPTURE_SCHEMA_VERSION). */
  schemaVersion: number;
  /** ISO instant of the capture (the injected walk clock). */
  capturedAt: string;
  /** The walk label, "glints/<value>" — the value is the slug material. */
  label: string;
  /** 1-based per-walk ordinal, incremented synchronously at the call site. */
  ordinal: number;
  /** Which parser the replay runs over the body (see the module header). */
  kind: "search" | "fallback" | "detail";
  /** FULL response URL: the GraphQL endpoint (search/fallback) or the detail page (detail). */
  url: string;
  /** HTTP status the call returned (the detail pages ride a 200 or fail the walk). */
  status: number;
  /** The verbatim response body (JSON for search/fallback, HTML for detail). */
  body: string;
}

/**
 * The sink seam the walk receives. A sink MAY reject — captureOnce
 * turns that into the warn-once policy; it must never be awaited by
 * the walk.
 */
export type GlintsCaptureSink = (record: GlintsCaptureRecord) => Promise<void>;

/**
 * Warn-once state for one walk arm: the page-local unit that owns the
 * call. Created per walk/enricher invocation.
 */
export interface GlintsCaptureWarnState {
  warned: boolean;
}

/**
 * UTC session stamp for the captures directory: 2026-12-06T03:10:00.000Z
 * reads 20261206T031000Z — Windows-safe (no colon), sorts lexically.
 */
export function sessionStamp(now: () => number = Date.now): string {
  return new Date(now())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * Filename slug from a walk label's VALUE: the "glints/" prefix is
 * stripped first, then lowercase, non-alphanumeric runs fold to one
 * hyphen, trimmed, capped at 40 chars (re-trimmed), empty -> "surface".
 * A value like "react jakarta" reads "react-jakarta"; the reserved
 * main-board value "all" (D6) reads "all"; a degenerate value (pure
 * emoji sanitizes to nothing) reads "surface" — reachable and
 * collision-safe, because the padded ordinal keeps names unique within
 * the session stamp.
 */
export function surfaceSlug(label: string): string {
  const keyword = label.startsWith("glints/") ? label.slice("glints/".length) : label;
  const slug = keyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug.length > 0 ? slug : "surface";
}

/**
 * The production sink: atomic whole-file writes (sibling temp via
 * stateTempPath + rename, the writeStateAtomic shape) under
 * <root>/<session stamp>/<padded ordinal>-<slug>.json. The ordinal
 * pads to 3 digits so lexical order IS arrival order past 10 files.
 * The session stamp mints on the FIRST capture — a body-less walk
 * creates no directory. After every successful write the sink prunes
 * session-stamp directories beyond the newest CAPTURE_KEEP_SESSIONS —
 * best-effort; a failed prune never fails the capture that just
 * landed. A failed write cleans the temp file and rejects naming the
 * target; captureOnce owns the warn policy.
 */
export function makeGlintsCaptureSink(
  root: string = GLINTS_CAPTURES_ROOT,
  now: () => number = Date.now,
  // Testability (the best-effort-prune pin): inject a throwing readdir
  // to prove a failed prune never fails the capture that just landed —
  // the ESM namespace cannot be monkey-patched (non-configurable
  // properties).
  readdirFn: (path: string) => Promise<string[]> = readdir,
  // The N088 mirror: GLINTS_CAPTURE=off disables capture writing (the
  // operator's disk-pressure escape). Bare opt-in env read —
  // deliberately NOT an ENV_NAMES member (the sink is an injectable
  // closure; the documented default is capture ON).
  env: Record<string, string | undefined> = process.env,
): GlintsCaptureSink {
  if (env.GLINTS_CAPTURE === "off") {
    return async () => {};
  }
  let session: string | undefined;
  let skippedWarned = false;
  return async (record: GlintsCaptureRecord): Promise<void> => {
    // The bound runs BEFORE the lazy session stamp and before mkdir: a
    // fully-skipped walk creates no directory at all, and an over-bound
    // body costs one byteLength call. One warn per sink (the
    // captureOnce policy): a walk whose every body is an outlier must
    // not spam the log.
    const bodyBytes = Buffer.byteLength(record.body, "utf8");
    if (bodyBytes > CAPTURE_MAX_BODY_BYTES) {
      if (!skippedWarned) {
        skippedWarned = true;
        console.warn(
          `glints-capture: skipped ${record.label} body ${record.ordinal} — ${bodyBytes} bytes exceeds the ${CAPTURE_MAX_BODY_BYTES}-byte bound (further skips stay quiet)`,
        );
      }
      return;
    }
    session ??= sessionStamp(now);
    const dir = join(root, session);
    const target = join(
      dir,
      `${String(record.ordinal).padStart(3, "0")}-${surfaceSlug(record.label)}.json`,
    );
    const tempPath = stateTempPath(dir, now());
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(tempPath, `${JSON.stringify(record)}\n`, "utf8");
      await rename(tempPath, target);
    } catch (error) {
      try {
        await unlink(tempPath);
      } catch {
        // Best-effort temp cleanup (the writeStateAtomic arm)
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`glints-capture: atomic write failed for ${target}: ${message}`);
    }
    // Retention: keep only the newest CAPTURE_KEEP_SESSIONS session
    // stamps. A failed prune NEVER fails the capture — the write
    // already landed (the best-effort temp-cleanup idiom); the next
    // successful prune cleans up.
    try {
      const stale = (await readdirFn(root))
        .filter((name) => SESSION_DIR_RE.test(name))
        .sort()
        .slice(0, -CAPTURE_KEEP_SESSIONS);
      for (const name of stale) {
        await rm(join(root, name), { recursive: true, force: true });
      }
    } catch {
      // best-effort: never converts a landed capture into a sink failure
    }
  };
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy:
 * the sink's rejection NEVER propagates (the walk arms' catches stay
 * the only swallows in the walk). The first rejection warns once
 * naming the error; later rejections stay quiet — a persistently
 * broken sink must not spam every body, and a fully silent sink would
 * void the capture precondition invisibly (the replay would find
 * nothing).
 */
export function captureOnce(
  sink: GlintsCaptureSink,
  record: GlintsCaptureRecord,
  state: GlintsCaptureWarnState,
): void {
  void sink(record).catch((error: unknown) => {
    if (state.warned) return;
    state.warned = true;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `glints-capture: sink failed (first this walk; further failures stay quiet) — ${message}`,
    );
  });
}
