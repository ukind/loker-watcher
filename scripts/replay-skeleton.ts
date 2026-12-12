/**
 * The shared replay skeleton (F016): the mechanics both replay scripts
 * duplicated — the tagged zero-argv gate, the default capture-file
 * reader, and the { reports } assembly — parameterized only by the
 * usage line (each script's gate message carries its own evidence
 * lifecycle) and the input walk. Everything evidence-shaped stays
 * script-local: each replay keeps its envelope guard, parser calls,
 * print lines, and (Glints) session verdict in its own module, so the
 * printed evidence and every failure message stay byte-identical to
 * the pre-extraction scripts. The walk receives the resolved argv and
 * the read function and returns its analyses in input order; gate
 * failures THROW (the tagged gate), so the caller-owned CLI wrapper in
 * each script still owns the exit, and importing this module runs
 * nothing.
 */
import { readFile } from "node:fs/promises";

// --- the tagged zero-argv gate (name constant + factory + guard),
//     shared because both replays define the same failure mode; the
//     usage message stays per-script ---

export const REPLAY_NO_INPUT = "ReplayNoInputError";

/** Thrown when a replay receives no input (zero argv). */
export interface ReplayNoInput extends Error {
  name: string;
}

export function makeReplayNoInput(usage: string): ReplayNoInput {
  const error = new Error(usage) as ReplayNoInput;
  error.name = REPLAY_NO_INPUT;
  return error;
}

export function isReplayNoInput(error: unknown): error is ReplayNoInput {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === REPLAY_NO_INPUT
  );
}

/** Reads one capture file as UTF-8 text. Default: readFile(path, "utf8"). */
type ReplayReadText = (path: string) => Promise<string>;

/**
 * Run one replay over its inputs: resolve argv (default
 * process.argv.slice(2)), throw the tagged gate on zero inputs, then
 * hand the walk the argv and the read function (default: readFile as
 * UTF-8) and resolve with the walk's analyses as { reports }, in input
 * order. The walk owns every read/parse/print step, so every failure
 * keeps its script-local message for the FAILED wrapper.
 */
export async function runReplaySkeleton<TAnalysis>(
  usage: string,
  deps: {
    argv?: readonly string[];
    readText?: ReplayReadText;
  },
  walk: (argv: readonly string[], readText: ReplayReadText) => Promise<TAnalysis[]>,
): Promise<{ reports: TAnalysis[] }> {
  const argv = deps.argv ?? process.argv.slice(2);
  if (argv.length === 0) throw makeReplayNoInput(usage);
  const readText = deps.readText ?? (async (path: string) => readFile(path, "utf8"));
  const reports = await walk(argv, readText);
  return { reports };
}
