/**
 * The shared raw-body capture core (F002): the sink mechanics both
 * platform capture modules used to duplicate — the lazy UTC session
 * stamp, the 8 MiB byte bound, the atomic compact-JSON write, and the
 * keep-newest retention prune — parameterized by root, slug prefix,
 * kill-switch name, and warn/error prefixes. The per-platform modules
 * (src/linkedin-capture.ts, src/glints-capture.ts) keep their record
 * shapes and export surfaces and delegate here; each record reaches
 * JSON.stringify untouched, so capture bytes stay byte-compatible
 * across the extraction (both replay suites pin this).
 *
 * Every export has an importer in this slice: the two wrapper modules
 * (knip runs per slice). Nothing here decides policy — a failed write
 * rejects with the caller's error prefix named, and captureOnceCore
 * owns the warn-once policy for the sink seam.
 */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { writeAtomicText } from "./state.js";

/** Envelope schema for one captured body. Bumped on a shape change. */
export const CAPTURE_SCHEMA_VERSION = 1;

/**
 * Retention for the captures root: after each write the sink prunes
 * session-stamp directories beyond the newest N. The measured LinkedIn
 * session (2026-11-13: one surface, 54 bodies) ran ~85 MB per walk, so
 * the DISK bound is keep-N x ~85 MB (~1.7 GB steady-state at 20); the
 * Glints hosted tick writes roughly 14 MB (one small body per surface
 * plus up to ENRICHMENT_CAP detail pages), so keep-20 binds local runs
 * only (~280 MB steady state). The per-platform kill switches
 * (LINKEDIN_CAPTURE / GLINTS_CAPTURE) are the disk-pressure escapes.
 */
export const CAPTURE_KEEP_SESSIONS = 20;

/**
 * Outlier bound for one captured body (N051, both platforms): 8 MB
 * skips only the rare outlier — a body that would dominate the
 * session's bytes on its own. Measured in UTF-8 BYTES, not
 * String.length: length counts UTF-16 code units, so a body of
 * multi-byte characters under-reports by up to 4x. The guard SKIPS the
 * write; it never truncates — the replay reads verbatim bodies, and
 * the round-trip pins deep-equal the parsed record, so a truncated
 * body would fail them.
 */
export const CAPTURE_MAX_BODY_BYTES = 8 * 1024 * 1024;

/** Session-stamp directory shape (sessionStamp's output). */
const SESSION_DIR_RE = /^\d{8}T\d{6}Z$/;

/**
 * UTC session stamp for the captures directory: 2026-11-13T04:24:35.000Z
 * reads 20261113T042435Z — Windows-safe (no colon), sorts lexically.
 */
export function sessionStamp(now: () => number = Date.now): string {
  return new Date(now())
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * Filename slug from a walk label: the platform prefix is stripped
 * first, then lowercase, non-alphanumeric runs fold to one hyphen,
 * trimmed, capped at 40 chars (re-trimmed), empty -> "surface".
 */
export function surfaceSlug(label: string, prefix: string): string {
  const keyword = label.startsWith(prefix) ? label.slice(prefix.length) : label;
  const slug = keyword
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug.length > 0 ? slug : "surface";
}

/**
 * The shared production sink: atomic whole-file writes (via
 * writeAtomicText, the one atomic helper in src/state.ts) under
 * <root>/<session stamp>/<padded ordinal>-<slug>.json. The ordinal
 * pads to 3 digits so lexical order IS arrival order past 10 files.
 * The session stamp mints on the FIRST capture — a body-less walk
 * creates no directory. After every successful write the sink prunes
 * session-stamp directories beyond the newest CAPTURE_KEEP_SESSIONS —
 * best-effort; a failed prune never fails the capture that just
 * landed. A failed write rejects naming the target with the caller's
 * error prefix; captureOnceCore owns the warn policy.
 */
export function makeCaptureSink<
  TRecord extends { label: string; ordinal: number; body: string },
>(options: {
  root: string;
  now: () => number;
  readdirFn: (path: string) => Promise<string[]>;
  env: Record<string, string | undefined>;
  killSwitchName: string;
  labelPrefix: string;
  logPrefix: string;
  errorPrefix: string;
}): (record: TRecord) => Promise<void> {
  if (options.env[options.killSwitchName] === "off") {
    return async () => {};
  }
  let session: string | undefined;
  let skippedWarned = false;
  return async (record: TRecord): Promise<void> => {
    // The bound runs BEFORE the lazy session stamp and before the
    // write: a fully-skipped walk creates no directory at all, and an
    // over-bound body costs one byteLength call. One warn per sink
    // (the captureOnce policy): a walk whose every body is an outlier
    // must not spam the log.
    const bodyBytes = Buffer.byteLength(record.body, "utf8");
    if (bodyBytes > CAPTURE_MAX_BODY_BYTES) {
      if (!skippedWarned) {
        skippedWarned = true;
        console.warn(
          `${options.logPrefix}: skipped ${record.label} body ${record.ordinal} — ${bodyBytes} bytes exceeds the ${CAPTURE_MAX_BODY_BYTES}-byte bound (further skips stay quiet)`,
        );
      }
      return;
    }
    session ??= sessionStamp(options.now);
    const dir = join(options.root, session);
    const target = join(
      dir,
      `${String(record.ordinal).padStart(3, "0")}-${surfaceSlug(record.label, options.labelPrefix)}.json`,
    );
    try {
      await writeAtomicText(
        target,
        `${JSON.stringify(record)}\n`,
        { errorPrefix: `${options.errorPrefix}: atomic write failed` },
        options.now(),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${options.errorPrefix}: atomic write failed for ${target}: ${message}`);
    }
    // Retention: keep only the newest CAPTURE_KEEP_SESSIONS session
    // stamps. A failed prune NEVER fails the capture — the write
    // already landed (the best-effort temp-cleanup idiom); the next
    // successful prune cleans up.
    try {
      const stale = (await options.readdirFn(options.root))
        .filter((name) => SESSION_DIR_RE.test(name))
        .sort()
        .slice(0, -CAPTURE_KEEP_SESSIONS);
      for (const name of stale) {
        await rm(join(options.root, name), { recursive: true, force: true });
      }
    } catch {
      // best-effort: never converts a landed capture into a sink failure
    }
  };
}

/**
 * Fire-and-forget capture with the first-failure-warns-once policy: the
 * sink's rejection NEVER propagates (the walk arms' catches stay the
 * only swallows in the walk). The first rejection warns once, prefixed
 * with the caller's log prefix, naming the error; later rejections
 * stay quiet — a persistently broken sink must not spam every body,
 * and a fully silent sink would void the capture precondition
 * invisibly (the replay would find nothing).
 */
export function captureOnceCore<TRecord>(
  sink: (record: TRecord) => Promise<void>,
  record: TRecord,
  state: { warned: boolean },
  logPrefix: string,
): void {
  void sink(record).catch((error: unknown) => {
    if (state.warned) return;
    state.warned = true;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `${logPrefix}: sink failed (first this walk; further failures stay quiet) — ${message}`,
    );
  });
}
