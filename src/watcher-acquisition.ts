/**
 * The watcher acquisition stage (F003, design D10): the per-platform
 * fetch arms move here verbatim out of runWatcher (src/index.ts) —
 * the Threads session resolve and its finally cleanup, the
 * authenticated and logged-out Threads arms, the LinkedIn payload
 * read with its degrade catch, and the hosted Glints arm with its
 * tagged blocked/faulted catches. The platform partition, the
 * timeStage timing wrapper, dedupe/recency, and every funnel gate
 * stay in runWatcher; this module imports no runtime symbol from
 * src/index.ts, so the edge stays one-way (index -> acquisition).
 * Extractions move code verbatim and change no behavior: log lines,
 * leg lines, and catch vocabulary are byte-identical to the span
 * they replace.
 */
import type { Transporter } from "nodemailer";
import { ENV_NAMES, LINKEDIN_PAYLOAD_PATH } from "./config.js";
import type { GlintsSurface, LinkedinSurface, ResolvedSurface } from "./config-file.js";
import { extractPosts } from "./extract.js";
import {
  type FetchGlintsDeps,
  type GlintsFetchResult,
  isGlintsAllFaulted,
  isGlintsBlocked,
} from "./fetch-glints.js";
import { type ContextFactory, fetchSurfaces, fetchSurfacesAuthenticated } from "./fetch-threads.js";
import type { GlintsLegLine } from "./glints-leg.js";
import type { GlintsAllPaginationSummary } from "./glints-walk.js";
import type { LegLine, PayloadRead } from "./linkedin-payload.js";
import { defaultLogger, type Logger } from "./logger.js";
import { cleanupSessionDir, resolveSession } from "./threads-session.js";
import type { Post } from "./types.js";

/** Dependencies for one acquisition run; defaults already resolved by the caller. */
interface WatcherAcquisitionDeps {
  /** Resolved Threads surfaces (the partition stays in runWatcher, D10). */
  readonly surfaces: readonly ResolvedSurface[];
  /** Raw LinkedIn keyword records, emptied by the caller when the platform is off. */
  readonly linkedinSurfaces: readonly LinkedinSurface[];
  /** Raw Glints keyword records, emptied by the caller when the platform is off. */
  readonly glintsSurfaces: readonly GlintsSurface[];
  /** Threads scroll depth from watcher.config.json. */
  readonly scrollRounds: number;
  /**
   * Epoch-ms recency cutoff for the authenticated Glints 'all' proxy
   * count, computed by the caller from the SAME captured instant the
   * recency filter uses (src/index.ts: recencyNowMs - recencyHours),
   * so the proxy boundary and the judge-input boundary are one value
   * (Slice 5). Forwarded only with a resolved Glints session.
   */
  readonly recentCutoffMs: number;
  /** Environment for the Threads session resolve and the Glints alarm. */
  readonly env: Record<string, string | undefined>;
  /** Clock for the payload staleness read and the Glints walk. */
  readonly now: () => number;
  /** Browser-context factory for the Threads and Glints walks. */
  readonly contextFactory: ContextFactory | undefined;
  /** LinkedIn payload reader (default already applied by the caller). */
  readonly linkedinFetch: (payloadPath: string, now: () => number) => Promise<PayloadRead>;
  /** Hosted Glints walk (default already applied by the caller). */
  readonly glintsFetch: (
    surfaces: readonly GlintsSurface[],
    deps: FetchGlintsDeps,
  ) => Promise<GlintsFetchResult>;
  /** SMTP transport for the Glints blocked alarm. */
  readonly transport: Transporter | undefined;
  /** Line sink for every line this module prints (the F007 seam). Default: defaultLogger. */
  readonly logger?: Logger;
}

/** One acquisition outcome: the collected posts plus the two leg lines. */
interface WatcherAcquisition {
  /** Threads, LinkedIn, and Glints posts concatenated in arm order, pre-dedupe. */
  readonly collected: Post[];
  /** LinkedIn leg line; undefined when the LinkedIn arm never ran. */
  readonly linkedinLeg: LegLine | undefined;
  /** Glints leg line; undefined when the Glints arm never ran. */
  readonly glintsLeg: GlintsLegLine | undefined;
  /**
   * True only when a Glints session resolved AND an 'all' surface was
   * configured (Slice 5): distinguishes an authenticated attempt with
   * no sidecar (report unknown) from the quiet anonymous walk (D8).
   */
  readonly glintsAllAttempted: boolean;
  /** Authenticated 'all' pagination evidence (target, recentDistinct, pages, stopReason); undefined unless the paginated walk produced it. */
  readonly glintsAllWalk: GlintsAllPaginationSummary | undefined;
  /**
   * Pre-stamp 'all' membership for the judge-seam count (D7); undefined
   * when unknown — never a false zero (absent on the anonymous path and
   * when the 'all' surface faulted).
   */
  readonly glintsAllSurfaceIds: ReadonlySet<string> | undefined;
}

export async function acquireWatcherPosts(
  deps: WatcherAcquisitionDeps,
): Promise<WatcherAcquisition> {
  const {
    surfaces,
    linkedinSurfaces,
    glintsSurfaces,
    scrollRounds,
    recentCutoffMs,
    env,
    contextFactory,
    linkedinFetch,
    glintsFetch,
    transport,
    now,
  } = deps;
  const logger = deps.logger ?? defaultLogger;
  let linkedinLeg: LegLine | undefined;
  let glintsLeg: GlintsLegLine | undefined;
  let glintsAllAttempted = false;
  let glintsAllWalk: GlintsAllPaginationSummary | undefined;
  let glintsAllSurfaceIds: ReadonlySet<string> | undefined;
  let glintsSessionPath: string | null = null;
  const threadsSessionPath = await resolveSession(env);
  try {
    let threadsPosts: Post[] = [];
    // An empty threads partition never reaches the walker: its all-fail
    // gate throws on zero surfaces (fetch-threads.ts:397-409). D13 keeps
    // the LinkedIn arm alive regardless of the Threads partition shape.
    if (threadsSessionPath !== null && surfaces.length > 0) {
      threadsPosts = await fetchSurfacesAuthenticated(
        surfaces,
        threadsSessionPath,
        contextFactory,
        { scrollRounds, logger },
      );
    } else if (threadsSessionPath === null && surfaces.length > 0) {
      threadsPosts = await fetchLoggedOutPosts(surfaces, contextFactory, logger);
    }
    let linkedinPosts: Post[] = [];
    if (linkedinSurfaces.length > 0) {
      // D6/D13: the arm reads the PC leg's pushed payload. The reader is
      // total — absent/stale/malformed all degrade to a logged
      // threads-only run, never a nonzero exit — so this belt catches
      // only unanticipated faults and throwing injected stubs (D12).
      try {
        const read = await linkedinFetch(LINKEDIN_PAYLOAD_PATH, now);
        linkedinPosts = read.posts;
        linkedinLeg =
          read.detail !== undefined
            ? { status: read.leg, detail: read.detail }
            : { status: read.leg };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`fetch: linkedin payload FAILED — ${message}`);
        linkedinLeg = { status: "malformed", detail: message };
      }
    }
    // D13: ONE return. The old early returns (empty-pool guard, logged-out
    // arm) silently dropped LinkedIn posts on a linkedin-only config with
    // a Threads secret.
    let glintsPosts: Post[] = [];
    if (glintsSurfaces.length > 0) {
      // The hosted anonymous walk (design Slice 9): the module owns the
      // episode sequence (D5 — the blocked alarm and the committed bit
      // fire INSIDE fetchGlintsPosts before the tagged error propagates),
      // so this arm only catches the tagged vocabulary into the leg line:
      // FR-8, a dark leg degrades the run, never fails it. Every other
      // fault stays fail-visible (the D12 mirror) — the raw propagate is
      // the hosted arm's belt business, not a silent swallow.
      // Slice 5 (D8/D9): resolve the Glints session INSIDE the outer try
      // so the finally below cleans its dir on every path — ok, blocked,
      // faulted, or a raw propagate. A resolved session forwards the
      // production target pair (scrollRounds + the caller's cutoff, one
      // captured instant — see src/index.ts) with the REAL env and
      // transport unchanged: no probe preflight and no env:{} here (the
      // SessionRequired gate is the Slice 3 probe's alone). An absent or
      // unusable secret resolves null and the walk stays anonymous (D8).
      glintsSessionPath = await resolveSession(env, ENV_NAMES.glintsSession);
      glintsAllAttempted =
        glintsSessionPath !== null && glintsSurfaces.some((surface) => surface.value === "all");
      try {
        const read = await glintsFetch(glintsSurfaces, {
          contextFactory,
          env,
          transport,
          now,
          ...(glintsSessionPath !== null
            ? {
                sessionStatePath: glintsSessionPath,
                allTarget: scrollRounds,
                recentCutoffMs,
              }
            : {}),
        });
        glintsPosts = read.posts;
        glintsLeg = read.leg;
        glintsAllWalk = read.allWalk;
        glintsAllSurfaceIds = read.allSurfaceIds;
      } catch (error) {
        if (isGlintsBlocked(error)) {
          glintsLeg = { status: "blocked", detail: error.reason };
        } else if (isGlintsAllFaulted(error)) {
          glintsLeg = { status: "faulted", detail: error.message };
        } else {
          throw error;
        }
      }
    }
    return {
      collected: [...threadsPosts, ...linkedinPosts, ...glintsPosts],
      linkedinLeg,
      glintsLeg,
      glintsAllAttempted,
      glintsAllWalk,
      glintsAllSurfaceIds,
    };
  } finally {
    // F019 pairing: the Threads session dir dies with the run. The
    // payload reader keeps no session dir (cookies ride the PC leg).
    if (threadsSessionPath !== null) await cleanupSessionDir(threadsSessionPath);
    // Slice 5: the Glints session dir dies with the run on every path —
    // ok, blocked/faulted (caught above), or a raw propagate.
    if (glintsSessionPath !== null) await cleanupSessionDir(glintsSessionPath);
  }
}

/** Logged-out path: blob extraction per surface, in input order. */
async function fetchLoggedOutPosts(
  surfaces: readonly ResolvedSurface[],
  contextFactory?: ContextFactory,
  logger: Logger = defaultLogger,
): Promise<Post[]> {
  const fetched = await fetchSurfaces(surfaces, contextFactory, logger);
  const posts: Post[] = [];
  for (const page of fetched) {
    // Stamp from the page own pair (design D2): the successes filter
    // compacted the slot list, so the page carries the only identity left.
    const extracted = extractPosts(page.html).map((post) => ({
      ...post,
      surfaces: [{ type: page.type, value: page.value }],
    }));
    logger.log(`extract: ${page.label}: ${extracted.length} post(s)`);
    posts.push(...extracted);
  }
  return posts;
}
