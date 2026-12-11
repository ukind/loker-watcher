/**
 * Replay report formatting (F005): the presentation half split out of
 * scripts/replay-linkedin.ts — the row/probe/tracking/marker/verdict
 * line builders plus the body printer, moved verbatim. Analysis stays
 * in replay-linkedin.ts (analyzeBody, the census walk, junkCause) and
 * the types stay there too: BodyAnalysis and RowCensus are imported
 * type-only, so the back-edge is erased at runtime and the cycles
 * gate (skipTypeImports, .madgerc) sees no cycle. Only
 * printBodyAnalysis is exported — exported builders would be dead
 * exports (knip).
 */
import { defaultLogger, type Logger } from "../src/logger.js";
import type { BodyAnalysis, RowCensus } from "./replay-linkedin.js";

function rowClassification(row: RowCensus): string {
  if (row.ids.length > 0 && row.textCount > 0) return "BOTH";
  if (row.ids.length > 0) return "IDS-ONLY";
  if (row.textCount > 0) return "TEXTS-ONLY";
  return "EMPTY";
}

function rowLine(row: RowCensus): string {
  let note: string;
  if (row.disposition !== null) {
    note = ` (${row.disposition})`;
  } else if (row.ids.length > 0) {
    note = " (no text harvest)";
  } else {
    note = " (empty row)";
  }
  const cause = row.cause === null ? "" : ` — text ${row.cause}`;
  return `replay: row ${row.hex} — ids=${row.ids.length} texts=${row.textCount} — ${rowClassification(row)}${note}${cause}`;
}

function probeLine(analysis: BodyAnalysis): string {
  return (
    `replay: probe — forwardBFS from ${analysis.markerRowCount} marker row(s): ` +
    `${analysis.forwardReached} id row(s) reached; reverse from ${analysis.idRowCount} id row(s): ` +
    `${analysis.reverseReached} marker row(s) reached`
  );
}

function trackingLine(analysis: BodyAnalysis): string {
  if (analysis.tracking.values === 0) return "replay: tracking — no contentTrackingId found";
  const listLevel =
    analysis.tracking.values === 1 && analysis.tracking.largest === analysis.rootRows;
  const suffix = listLevel ? " (list-level)" : "";
  return (
    `replay: tracking — ${analysis.tracking.values} value(s); ` +
    `largest group ${analysis.tracking.largest} of ${analysis.rootRows} row(s)${suffix}`
  );
}

function markersLine(analysis: BodyAnalysis): string {
  if (analysis.markerTally.size === 0) return "replay: markers — none";
  const parts = [...analysis.markerTally.entries()].map(([shape, count]) => `${shape}: ${count}`);
  return `replay: markers — ${parts.join(", ")}`;
}

function verdictLine(analysis: BodyAnalysis): string {
  return (
    `replay: verdict — ${analysis.cards.linked} card(s) linked, ${analysis.cards.dropped} dropped ` +
    `(forward ${analysis.forwardReached}, reverse ${analysis.reverseReached}); ` +
    `${analysis.idsOnly}/${analysis.rootRows} row(s) ids-only`
  );
}

/** Print one body's evidence block — every line under the `replay:` prefix. */
export function printBodyAnalysis(analysis: BodyAnalysis, logger: Logger = defaultLogger): void {
  logger.log(
    `replay: body ${analysis.ordinal} — ${analysis.rootRows} root row(s), ${analysis.distinctTexts} distinct text(s), ${analysis.distinctIds} distinct id(s)`,
  );
  for (const row of analysis.rows) logger.log(rowLine(row));
  logger.log(probeLine(analysis));
  logger.log(trackingLine(analysis));
  logger.log(
    `replay: adjacency — marker→id distance within 1: ${analysis.adjacency.within1}, at 2: ${analysis.adjacency.at2}, further: ${analysis.adjacency.further}`,
  );
  logger.log(markersLine(analysis));
  logger.log(verdictLine(analysis));
}
