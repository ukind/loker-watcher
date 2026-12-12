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
 * Authenticated mode (Slice 3, D8/D9): when GLINTS_SESSION_STATE
 * resolves to a usable session, the probe forwards the production
 * target pair (scrollRounds + the recency cutoff) so the walk
 * paginates the 'all' surface and fetchGlintsPosts selects the
 * hardened factory. A resolved session that ends under target fails
 * the probe (developer gate decision: fail under 100) — green on
 * Actions proves runner supply, not only transport. No secret keeps
 * today's anonymous walk green locally; the workflow preflight fails
 * the absent-secret case on Actions.
 *
 * The enrichment cap defaults to PROBE_ENRICHMENT_CAP (3): the spike
 * samples detail pages without burning the hosted walk's 16-page budget
 * (src/glints-enrich.ts ENRICHMENT_CAP).
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ENV_NAMES } from "../src/config.js";
import { type GlintsSurface, loadWatcherConfig, type WatcherConfig } from "../src/config-file.js";
import { fetchGlintsPosts, isGlintsAllFaulted, isGlintsBlocked } from "../src/fetch-glints.js";
import type { ContextFactory } from "../src/fetch-threads.js";
import type { GlintsCaptureSink } from "../src/glints-capture.js";
import type { GlintsAllPaginationSummary } from "../src/glints-walk.js";
import type { SleepFn } from "../src/sleep.js";
import { cleanupSessionDir, resolveSession } from "../src/threads-session.js";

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

const PROBE_SESSION_REQUIRED = "ProbeSessionRequiredError";

/** Thrown when authenticated mode is required but no usable session resolves. */
export interface ProbeSessionRequired extends Error {
  name: string;
}

export function probeSessionRequired(): ProbeSessionRequired {
  const error = new Error(
    `probe: authenticated mode required but ${ENV_NAMES.glintsSession} did not resolve to a usable session — set the repo secret (base64 storageState), or run locally without a secret for the anonymous walk`,
  ) as ProbeSessionRequired;
  error.name = PROBE_SESSION_REQUIRED;
  return error;
}

export function isProbeSessionRequired(error: unknown): error is ProbeSessionRequired {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_SESSION_REQUIRED
  );
}

const PROBE_SHORTFALL = "ProbeShortfallError";

/** Thrown when the authenticated 'all' walk ends under target (fail-under-target gate). */
export interface ProbeShortfall extends Error {
  name: string;
}

export function probeShortfall(detail: string): ProbeShortfall {
  const error = new Error(detail) as ProbeShortfall;
  error.name = PROBE_SHORTFALL;
  return error;
}

export function isProbeShortfall(error: unknown): error is ProbeShortfall {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === PROBE_SHORTFALL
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
  /**
   * Environment the session secret resolves from. Default: {} — the
   * offline suite stays hermetic and anonymous unless it injects a
   * secret. The CLI entry passes process.env explicitly.
   */
  env?: Record<string, string | undefined>;
  /**
   * Fail before any browser launch when no usable session resolves.
   * Default: false. The CLI entry sets it when the secret is present
   * but unusable; the workflow preflight covers the absent-secret
   * case on Actions (an unset secret maps to an empty string).
   */
  requireSession?: boolean;
}

/** What a passed spike reports to its caller (the offline suite). */
export interface ProbeResult {
  postCount: number;
  /** The leg line's detail — the walked/enriched/candidate counts. */
  legDetail: string;
  elapsedMs: number;
  /** Authenticated 'all' pagination evidence; undefined on the anonymous walk. */
  allWalk?: GlintsAllPaginationSummary | undefined;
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
  // Authenticated mode (Slice 3 gate, D8/D9): resolve the session from
  // deps.env only — runProbe never reads process.env itself, so the
  // offline suite stays hermetic. The CLI entry passes process.env and
  // requireSession; a resolved session forwards the production target
  // pair and fetchGlintsPosts selects the hardened factory (Slice 2).
  // The fetch env stays {}: no alarm email can leave the probe.
  const sessionStatePath =
    (await resolveSession(deps.env ?? {}, ENV_NAMES.glintsSession)) ?? undefined;
  if (sessionStatePath === undefined && deps.requireSession === true) {
    throw probeSessionRequired();
  }
  if (sessionStatePath !== undefined) {
    console.log(
      `probe: glints session resolved — authenticated all walk, target ${config.scrollRounds} recent distinct`,
    );
  }
  try {
    const { posts, leg, allWalk } = await fetchGlintsPosts(surfaces, {
      env: {},
      legPath: deps.legPath ?? PROBE_LEG_PATH,
      ...(deps.contextFactory !== undefined ? { contextFactory: deps.contextFactory } : {}),
      ...(deps.captureSink !== undefined ? { captureSink: deps.captureSink } : {}),
      ...(sessionStatePath !== undefined
        ? {
            sessionStatePath,
            allTarget: config.scrollRounds,
            recentCutoffMs: started - config.recencyHours * 3_600_000,
          }
        : {}),
      enrichmentCap: cap,
      now,
      ...(deps.sleepFn !== undefined ? { sleepFn: deps.sleepFn } : {}),
      ...(deps.rng !== undefined ? { rng: deps.rng } : {}),
    });
    // The ok path always carries a leg line (the orchestration's contract:
    // undefined ONLY on the zero-surface guard, which already threw).
    const legDetail = leg?.detail ?? "no leg line";
    console.log(`probe: ${posts.length} post(s) — ${legDetail}`);
    if (sessionStatePath !== undefined) {
      const elapsedMs = now() - started;
      if (allWalk === undefined) {
        throw probeShortfall(
          `probe: glints all SHORTFALL — target ${config.scrollRounds}, recent distinct unknown (no all surface walked)`,
        );
      }
      console.log(
        `probe: glints all — target ${allWalk.target}, recent distinct ${allWalk.recentDistinct}, pages ${allWalk.pages}, stop ${allWalk.stopReason}, elapsed ${elapsedMs}ms`,
      );
      if (allWalk.recentDistinct < allWalk.target) {
        throw probeShortfall(
          `probe: glints all SHORTFALL — target ${allWalk.target}, recent distinct ${allWalk.recentDistinct}, shortfall ${allWalk.target - allWalk.recentDistinct} (pages ${allWalk.pages}, stop ${allWalk.stopReason})`,
        );
      }
    }
    console.log("probe: all checks passed");
    return {
      postCount: posts.length,
      legDetail,
      elapsedMs: now() - started,
      ...(allWalk !== undefined ? { allWalk } : {}),
    };
  } finally {
    if (sessionStatePath !== undefined) {
      await cleanupSessionDir(sessionStatePath);
    }
  }
}

/* Entry guard: importing this module starts no walk (the scripts/ idiom —
 * the offline suite imports runProbe directly). */
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sessionSecret: string | undefined = process.env[ENV_NAMES.glintsSession];
  runProbe({
    env: process.env,
    requireSession: sessionSecret !== undefined && sessionSecret.trim() !== "",
  }).catch((error: unknown) => {
    if (isGlintsBlocked(error)) {
      console.error(`probe: BLOCKED — ${error.reason}`);
      process.exit(1);
    }
    if (isGlintsAllFaulted(error)) {
      console.error(`probe: FAULTED — ${error.message}`);
      process.exit(1);
    }
    if (isProbeNoSurfaces(error) || isProbeSessionRequired(error) || isProbeShortfall(error)) {
      console.error(error.message);
      process.exit(1);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`probe: FAILED — ${message}`);
    process.exit(1);
  });
}
