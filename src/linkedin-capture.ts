/**
 * The LinkedIn raw-body capture sink (capture-first precondition, design
 * 2026-11-13): every intercepted flagship-web response body lands as ONE
 * atomic JSON file under captures/<UTC session stamp>/<padded ordinal>-<keyword-slug>.json
 * so scripts/replay-linkedin.ts can re-analyze the walk offline.
 *
 * Contract, in order:
 * - The sink WRITES; it never decides policy. A failed write rejects with
 *   the target named (the writePayloadAtomic shape) — the walk's
 *   captureOnce call owns the failure policy.
 * - captureOnce is the fire-and-forget seam the listener arms use: a sink
 *   rejection NEVER rejects the walk. The first failure per surface walk
 *   warns once (the handleLegDeadEpisode one-alarm-per-episode discipline,
 *   scaled down to a log line); later failures stay quiet.
 * - The session stamp mints LAZILY on the first capture, so a walk whose
 *   pages fire no bodies creates no directory at all.
 *
 * Shared core (F002): the sink mechanics live in src/capture-core.ts
 * (makeCaptureSink / captureOnceCore / sessionStamp / surfaceSlug);
 * this module keeps the LinkedIn record shape, slug prefix, kill
 * switch, and warn/error prefixes and delegates. Record bytes are
 * unchanged: the core writes the record compact + trailing newline
 * through writeTextAtomic.
 *
 * Testability: the sink is a plain injectable closure — the offline suite
 * passes a tmp root (mkdtemp) or a recording fake; production builds it
 * once per tick/probe from LINKEDIN_CAPTURES_ROOT (src/config.ts). A
 * sink-less walk captures nothing, so npm test never writes into the repo.
 *
 * exactOptionalPropertyTypes: the matched-only envelope fields (minted,
 * fresh) are OMITTED via conditional spread — never undefined-assigned
 * (the surfaces-stamp precedent, src/types.ts:28).
 */
import { readdir } from "node:fs/promises";
import {
  captureOnceCore,
  makeCaptureSink,
  surfaceSlug as surfaceSlugWithPrefix,
} from "./capture-core.js";
import { LINKEDIN_CAPTURES_ROOT } from "./config.js";

export {
  CAPTURE_KEEP_SESSIONS,
  CAPTURE_MAX_BODY_BYTES,
  CAPTURE_SCHEMA_VERSION,
  sessionStamp,
} from "./capture-core.js";

/**
 * The metadata envelope INSIDE each capture file: the walk's facts at the
 * moment the body landed. `url` is FULL — only the unmatched arm's LOG
 * LINE truncates to 80 chars (src/linkedin-fetch.ts), never the record.
 */
export interface CaptureRecord {
  /** Envelope version (CAPTURE_SCHEMA_VERSION), independent of PAYLOAD_VERSION. */
  schemaVersion: number;
  /** ISO instant of the capture (the injected walk clock). */
  capturedAt: string;
  /** The walk label, "linkedin/<keyword>" — the keyword is the slug material. */
  label: string;
  /** 1-based per-walk ordinal, incremented synchronously in the listener. */
  ordinal: number;
  /** Matched-body count at capture time (liveness context; matched arm only). */
  received: number;
  /** FULL response URL. */
  url: string;
  /** HTTP status (the walk captures 200 matched bodies; unmatched can be any). */
  status: number;
  /** LINKEDIN_RESPONSE_RE match — the mint arm (true) vs the diagnostic arm (false). */
  matched: boolean;
  /** The verbatim response body. */
  body: string;
  /** Matched arm only: posts the parser minted (conditional spread — omitted when unmatched). */
  minted?: number;
  /** Matched arm only: posts that were NEW after urn dedupe (conditional spread). */
  fresh?: number;
}

/**
 * The sink seam the walk receives. A sink MAY reject — captureOnce turns
 * that into the warn-once policy; it must never be awaited by the walk.
 */
export type CaptureSink = (record: CaptureRecord) => Promise<void>;

/**
 * Warn-once state for one surface walk: the page-local unit that owns the
 * listener. Created per walkLinkedInSurface invocation.
 */
export interface CaptureWarnState {
  warned: boolean;
}

/**
 * Filename slug from a walk label's KEYWORD: the "linkedin/" prefix is
 * stripped first, then lowercase, non-alphanumeric runs fold to one hyphen,
 * trimmed, capped at 40 chars (re-trimmed), empty -> "surface". A keyword
 * like "#hiring indonesia" reads "hiring-indonesia"; a degenerate keyword
 * (pure emoji or CJK text sanitizes to nothing) reads "surface" — reachable
 * and collision-safe, because the padded ordinal keeps names unique within
 * the session stamp.
 */
export function surfaceSlug(label: string): string {
  return surfaceSlugWithPrefix(label, "linkedin/");
}

/**
 * The production sink, delegating to the shared capture core
 * (src/capture-core.ts) with the LinkedIn parameters. Under
 * <root>/<session stamp>/<padded ordinal>-<slug>.json. The ordinal pads to
 * 3 digits so lexical order IS arrival order past 10 files. The session
 * stamp mints on the FIRST capture — a body-less walk creates no directory.
 * Retention (follow-up 2026-11-13): after every successful write the sink
 * prunes session-stamp directories beyond the newest CAPTURE_KEEP_SESSIONS
 * — best-effort; a failed prune never fails the capture that just landed.
 * A failed write cleans the temp file and rejects naming the target;
 * captureOnce owns the warn policy.
 */
export function makeFsCaptureSink(
  root: string = LINKEDIN_CAPTURES_ROOT,
  now: () => number = Date.now,
  // Testability (the best-effort-prune pin): inject a throwing readdir to
  // prove a failed prune never fails the capture that just landed — the
  // ESM namespace cannot be monkey-patched (non-configurable properties).
  readdirFn: (path: string) => Promise<string[]> = readdir,
  // N088 kill switch: LINKEDIN_CAPTURE=off disables capture writing (the
  // operator's disk-pressure escape). Bare opt-in env read — deliberately
  // NOT an ENV_NAMES member (the sink is an injectable closure; the
  // documented default is capture ON).
  env: Record<string, string | undefined> = process.env,
): CaptureSink {
  return makeCaptureSink<CaptureRecord>({
    root,
    now,
    readdirFn,
    env,
    killSwitchName: "LINKEDIN_CAPTURE",
    labelPrefix: "linkedin/",
    logPrefix: "linkedin-capture",
    errorPrefix: "capture",
  });
}
/**
 * Fire-and-forget capture with the first-failure-warns-once policy: the
 * sink's rejection NEVER propagates. The first rejection warns once
 * naming the error; later rejections stay quiet. Delegates to
 * captureOnceCore (src/capture-core.ts) with the LinkedIn log prefix.
 */
export function captureOnce(
  sink: CaptureSink,
  record: CaptureRecord,
  state: CaptureWarnState,
): void {
  captureOnceCore(sink, record, state, "linkedin-capture");
}
