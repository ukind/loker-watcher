/**
 * The Glints leg's committed episode state (design 2026-12-05, Slice 5;
 * D5): state/glints-leg.json is the one cross-run memory a hosted leg can
 * carry. The hosted runner is a fresh VM every 10 minutes, so the PC leg's
 * leg-dead marker precedent — a gitignored repo-local flag — cannot
 * survive between ticks; committed state is the only memory that does.
 *
 * The envelope is minimal and byte-stable (the judge-health doctrine):
 * { version, blockedEpisodeOpen } with NO timestamp and NO staleness
 * bound. The bit opens when the anonymous walk is BLOCKED (a Cloudflare
 * challenge — the persistent death, D11) and closes on the first ok walk;
 * a faulted walk (every surface faulted without a challenge — the
 * schema-break signature) leaves the bit untouched: faulted is alarm-free
 * (the LinkedIn all-faulted precedent — a tagged no-op), and an episode
 * ends only on a recovery, never on a different failure. The change-gated
 * flush keeps the file byte-identical across no-op ticks, so a healthy
 * leg mints no commit.
 *
 * The alarm gate (the judge-health discipline): the caller reads the
 * PRE-WRITE snapshot, walks, and only then flushes — so an open bit read
 * BEFORE the flush means a previous tick already alarmed. One alarm per
 * episode. The alarm itself lives in src/email.ts
 * (sendGlintsBlockedAlarm); this module never imports it — the
 * orchestration (src/fetch-glints.ts, Slice 7) composes the read, the
 * gate, the send, and the flush, in that order: send-then-flush
 * (notify-before-persist, the repo's convention). That order is a
 * deliberate divergence from the exhaustion path, which flushes BEFORE
 * sending (src/index.ts:126-135 — that run is dying and the flush must
 * beat the exit; this leg degrades and continues, so the alarm fires
 * first). The flush stays UNCONDITIONAL: a failed send still opens the
 * bit and the episode's alarm is lost — the judge-health accepted cost
 * (the N063 mark-on-success discipline would push send policy into this
 * state module; D5 names the judge-health discipline, so the
 * unconditional flush stands).
 *
 * One writer (the watch run's fetch stage), atomic via the state.ts idiom
 * (stateTempPath + temp/rename); the watch.yml Commit state step commits
 * the file back beside state/judge-health.json, and
 * scripts/commit-state-rebase.sh's conflict-skip set carries it. This is
 * the repo's 7th state writer — the first hosted leg to carry an episode
 * marker in committed state.
 *
 * D11's vocabulary rides GlintsLegStatus (ok | blocked | faulted);
 * "absent" is NOT a file state — zero configured glints surfaces means
 * the orchestration never reads or writes this file at all (no leg line,
 * the linkedin arm precedent).
 */
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { GLINTS_LEG_PATH } from "./config.js";
import { stateTempPath } from "./state.js";

/** Envelope version; bump on a shape change, keep the reader tolerant. */
const LEG_VERSION = 1;

/**
 * The hosted Glints leg's status for one tick (D11): ok (the walk
 * returned, including the zero-post case), blocked (a Cloudflare
 * challenge signal — the API 403-with-challenge or a challenged
 * navigation), faulted (every surface faulted without a challenge — the
 * schema-break signature).
 */
export type GlintsLegStatus = "ok" | "blocked" | "faulted";

/**
 * The leg state for the heartbeat/digest lines (D11, the LegLine shape):
 * rides HeartbeatStats.glintsLeg (Slice 8) and the digest riders.
 * "absent" renders as NO line — zero configured surfaces means the
 * orchestration never builds one.
 */
export interface GlintsLegLine {
  status: GlintsLegStatus;
  /** Count/reason detail for the log and email lines. */
  detail?: string;
}

/**
 * The committed file shape: byte-stable (no timestamps), one bit. The
 * hosted run is a fresh VM every tick, so the bit is the only cross-run
 * memory the alarm gate has.
 */
export interface GlintsLegFile {
  version: number;
  /** True while a blocked-episode alarm has fired and no ok walk cleared it. */
  blockedEpisodeOpen: boolean;
}

/**
 * Read the leg file. Never throws (the degrade doctrine, the
 * loadAccountHealth shape): an absent file is the normal healthy state
 * and reads QUIET; an unreadable, non-object, unknown-version, or
 * malformed-envelope file warns ONCE naming the file and reads as
 * absent — missing data IS the good state.
 */
export async function loadGlintsLeg(
  filePath: string = GLINTS_LEG_PATH,
): Promise<GlintsLegFile | undefined> {
  let parsed: GlintsLegFile | undefined;
  try {
    const json: unknown = JSON.parse(await readFile(filePath, "utf8"));
    if (json === null || typeof json !== "object" || Array.isArray(json)) {
      console.warn(`glints: ${filePath} is not a JSON object — treating as absent`);
    } else {
      const envelope = json as Record<string, unknown>;
      if (envelope.version !== LEG_VERSION) {
        console.warn(
          `glints: ${filePath} unknown version ${String(envelope.version)} (expected ${LEG_VERSION}) — treating as absent`,
        );
      } else if (typeof envelope.blockedEpisodeOpen !== "boolean") {
        console.warn(
          `glints: ${filePath} carries a malformed blockedEpisodeOpen — treating as absent`,
        );
      } else {
        parsed = { version: LEG_VERSION, blockedEpisodeOpen: envelope.blockedEpisodeOpen };
      }
    }
  } catch (error) {
    const isEnoent =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "ENOENT";
    if (!isEnoent) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`glints: ${filePath} unreadable (${message}) — treating as absent`);
    }
  }
  return parsed;
}

/**
 * Write the leg envelope atomically (sibling unique temp + rename, the
 * writeStateAtomic shape): a crashed run never leaves a partial file.
 * Throws fail-visible — the flush wrapper owns the best-effort policy.
 */
export async function writeGlintsLegAtomic(
  file: GlintsLegFile,
  filePath: string = GLINTS_LEG_PATH,
  now: () => number = Date.now,
): Promise<void> {
  const dir = dirname(filePath);
  const tempPath = stateTempPath(dir, now());
  const jsonContent = `${JSON.stringify(file, null, 2)}\n`;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tempPath, jsonContent, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch {
      // Best-effort cleanup of temp file
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`glints: atomic write failed for ${filePath}: ${message}`);
  }
}

/**
 * The pure next-state (the nextHealthFile shape): ok closes the episode
 * (the only recovery), blocked opens it, faulted keeps whatever stood —
 * a different failure is not a recovery (the LinkedIn all-faulted
 * precedent: alarm-free, episode-preserving). Nothing touches disk.
 */
export function nextGlintsLegFile(
  base: GlintsLegFile | undefined,
  status: GlintsLegStatus,
): GlintsLegFile {
  const blockedEpisodeOpen =
    status === "blocked" ? true : status === "ok" ? false : (base?.blockedEpisodeOpen ?? false);
  return { version: LEG_VERSION, blockedEpisodeOpen };
}

/** Canonical serialization: the semantic-change comparison key. */
function canonicalLegJson(file: GlintsLegFile): string {
  return JSON.stringify({ version: file.version, blockedEpisodeOpen: file.blockedEpisodeOpen });
}

/** A parsed value the flush can canonicalize: right version, boolean bit. */
function isUsableEnvelope(
  value: unknown,
): value is { version: unknown; blockedEpisodeOpen: unknown } {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.version === LEG_VERSION && typeof record.blockedEpisodeOpen === "boolean";
}

/**
 * Flush the next envelope ONLY on semantic change (the flushHealthIfChanged
 * shape): the committed file must stay byte-identical on no-op ticks or
 * every 10-minute run mints a commit. The current file is canonicalized
 * tolerantly — an absent, unreadable, or unusable current file compares as
 * "different" so the write repairs it. Best-effort BY CONTRACT: never
 * throws — any fault warns once and returns false, so a broken state dir
 * cannot fail an otherwise green run (the degrade doctrine for a hosted
 * leg). Returns true when a write happened.
 */
export async function flushGlintsLeg(
  next: GlintsLegFile,
  filePath: string = GLINTS_LEG_PATH,
): Promise<boolean> {
  try {
    let current: string | undefined;
    try {
      const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
      if (isUsableEnvelope(parsed)) {
        current = canonicalLegJson({
          version: LEG_VERSION,
          blockedEpisodeOpen: parsed.blockedEpisodeOpen === true,
        });
      }
    } catch {
      // absent or unreadable: nothing comparable — the write proceeds and repairs
    }
    if (current !== undefined && current === canonicalLegJson(next)) {
      return false;
    }
    await writeGlintsLegAtomic(next, filePath);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`glints: ${filePath} flush failed — ${message}`);
    return false;
  }
}

/**
 * True when this blocked leg deserves an alarm: the episode bit was NOT
 * already open. Reads the PRE-WALK/PRE-FLUSH snapshot — the caller flushes
 * (which opens the bit) after alarming, so a post-flush read would
 * suppress every alarm. An undefined file (absent, unreadable, first-ever
 * run) reads as alarm-due: fail-visible — a duplicate alarm costs one
 * email, a suppressed alarm costs the outage (the episodeAlarmDue
 * discipline).
 */
export function glintsEpisodeAlarmDue(file: GlintsLegFile | undefined): boolean {
  return file?.blockedEpisodeOpen !== true;
}
