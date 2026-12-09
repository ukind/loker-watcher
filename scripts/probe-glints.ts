/**
 * The Glints transport spike (design 2026-12-05, Slice 10; D9 — the
 * probe-linkedin shape).
 *
 * The gate before the first hosted glints run: one read-only walk over
 * the configured glints surfaces through the SAME function the pipeline
 * calls (src/fetch-glints.ts fetchGlintsPosts), so the spike proves the
 * exact transport the hosted leg will use — the anonymous browser
 * context, the origin navigation, the GraphQL POST past Cloudflare, the
 * detail-page JSON-LD, the parser.
 *
 * Read-only for TRACKED state (D9):
 * - the leg file lands in os.tmpdir() scratch — never
 *   state/glints-leg.json;
 * - the blocked alarm cannot send: the probe passes an empty env, so
 *   resolveEmailConfig throws inside the fetch's best-effort catch and
 *   degrades to one warn line (the episode bit still opens — in
 *   scratch);
 * - the captures DO land on disk (captures/<UTC stamp>/, gitignored
 *   scratch): they are the evidence the probe-glints workflow uploads,
 *   and scripts/replay-glints.ts reads them offline.
 *
 * Exit contract (the probe-linkedin idiom): 0 = the walk returned ok —
 * any post count, because an empty board is a working transport (the
 * defb8af rule); 1 = a named gate: BLOCKED (the Cloudflare challenge),
 * FAULTED (every surface faulted — the schema-break signature), FAILED
 * (anything else), or the local no-surfaces gate.
 *
 * The enrichment cap defaults to PROBE_ENRICHMENT_CAP (3): the spike
 * samples detail pages without burning the hosted walk's 16-page budget
 * (src/glints-enrich.ts ENRICHMENT_CAP).
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type GlintsSurface, type WatcherConfig, loadWatcherConfig } from "../src/config-file.js";
import { fetchGlintsPosts, isGlintsAllFaulted, isGlintsBlocked } from "../src/fetch-glints.js";
import type { ContextFactory } from "../src/fetch-threads.js";
import type { GlintsCaptureSink } from "../src/glints-capture.js";
import type { SleepFn } from "../src/sleep.js";

// --- ProbeNoSurfaces: the tagged-error idiom (probe-linkedin.ts:85-105) ---

const PROBE_NO_SURFACES = "ProbeNoSurfacesError";

/** Thrown when the config lists zero glints surfaces — nothing to spike. */
export interface ProbeNoSurfaces extends Error {
  name: string;
}

export function probeNoSurfaces(): ProbeNoSurfaces {
  const error = new Error(
    'probe: no glints surface in watcher.config.json — add one under "surfaces" with "type": "glints"',
  ) as ProbeNoSurfaces;
  error.name = PROBE_NO_SURFACES;
  return error;
}

export function isProbeNoSurfaces(error: unknown): error is ProbeNoSurfaces {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_NO_SURFACES
  );
}

/** The spike's detail-page sample size (the hosted cap is 16 — src/glints-enrich.ts). */
export const PROBE_ENRICHMENT_CAP = 3;

/** The leg file's scratch target: the probe never writes state/glints-leg.json (D9). */
export const PROBE_LEG_PATH = join(tmpdir(), "probe-glints-leg.json");

/**
 * The spike's options (the probe-linkedin ProbeDeps idiom): every knob
 * rides here with "Default: ..." JSDoc, defaults resolved once at the
 * top of runProbe.
 */
export interface ProbeDeps {
  /** Pre-resolved config. Default: loadWatcherConfig() — fail-visible. */
  config?: WatcherConfig;
  /** The leg file target. Default: PROBE_LEG_PATH — os.tmpdir() scratch, never the committed state file. */
  legPath?: string;
  /** Browser-context factory. Default: the shared anonymous chromium factory (src/fetch-threads.ts). */
  contextFactory?: ContextFactory;
  /**
   * Capture sink. Default: the PRODUCTION fs sink under captures/<UTC
   * session stamp>/ — the spike's evidence, uploaded by the probe-glints
   * workflow and replayed offline by scripts/replay-glints.ts. The
   * offline suite injects a recording closure in its walk-driving cases.
   */
  captureSink?: GlintsCaptureSink;
  /** The detail-page sample size. Default: PROBE_ENRICHMENT_CAP. */
  enrichmentCap?: number;
  /** Clock for the pacing gate, the capture stamps, and the elapsed report. Default: Date.now. */
  now?: () => number;
  /** Injectable sleep for the pacing gate. Default: the shared sleep seam (src/sleep.ts). */
  sleepFn?: SleepFn;
  /** Jitter draw for the pacing gate. Default: Math.random. */
  rng?: () => number;
}

/** What a passed spike reports to its caller (the offline suite). */
export interface ProbeResult {
  postCount: number;
  /** The leg line's detail — the walked/enriched/candidate counts. */
  legDetail: string;
  elapsedMs: number;
}

/**
 * One read-only spike: load the config, filter the glints surfaces, and
 * drive the production orchestration ONCE (it walks every surface and
 * enriches under the cap in a single call). The tagged arms PROPAGATE —
 * the CLI wrapper below owns the exit mapping; the probe never swallows
 * them into a floor terminal (the orchestration's join already ranks
 * blocked > all-faulted, and a partial fault publishes survivors).
 */
export async function runProbe(deps: ProbeDeps = {}): Promise<ProbeResult> {
  const config = deps.config ?? (await loadWatcherConfig());
  const surfaces = config.surfaces.filter(
    (surface): surface is GlintsSurface => surface.type === "glints",
  );
  if (surfaces.length === 0) {
    throw probeNoSurfaces();
  }
  const cap = deps.enrichmentCap ?? PROBE_ENRICHMENT_CAP;
  const now = deps.now ?? Date.now;
  console.log(
    `probe: glints walk — ${surfaces.length} surface(s), enrichment cap ${cap} (read-only: the leg file lands in scratch, the alarm cannot send)`,
  );
  const started = now();
  // env: {} is the read-only posture: resolveEmailConfig({}) throws
  // inside the fetch's best-effort catch, so the blocked alarm degrades
  // to one warn line and no email can ever leave the probe.
  const { posts, leg } = await fetchGlintsPosts(surfaces, {
    env: {},
    legPath: deps.legPath ?? PROBE_LEG_PATH,
    ...(deps.contextFactory !== undefined ? { contextFactory: deps.contextFactory } : {}),
    ...(deps.captureSink !== undefined ? { captureSink: deps.captureSink } : {}),
    enrichmentCap: cap,
    now,
    ...(deps.sleepFn !== undefined ? { sleepFn: deps.sleepFn } : {}),
    ...(deps.rng !== undefined ? { rng: deps.rng } : {}),
  });
  // The ok path always carries a leg line (the orchestration's contract:
  // undefined ONLY on the zero-surface guard, which already threw).
  const legDetail = leg?.detail ?? "no leg line";
  console.log(`probe: ${posts.length} post(s) — ${legDetail}`);
  console.log("probe: all checks passed");
  return { postCount: posts.length, legDetail, elapsedMs: now() - started };
}

/* Entry guard: importing this module starts no walk (the scripts/ idiom —
 * the offline suite imports runProbe directly). */
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runProbe().catch((error: unknown) => {
    if (isGlintsBlocked(error)) {
      console.error(`probe: BLOCKED — ${error.reason}`);
      process.exit(1);
    }
    if (isGlintsAllFaulted(error)) {
      console.error(`probe: FAULTED — ${error.message}`);
      process.exit(1);
    }
    if (isProbeNoSurfaces(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`probe: FAILED — ${message}`);
    process.exit(1);
  });
}
