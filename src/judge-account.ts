/**
 * One LLM account from the LLM_ACCOUNTS pool (N092's leaf home): ordered;
 * index 0 is tried first. Zero imports — a true leaf, so every judge-side
 * importer points INTO it without a runtime or type cycle (the
 * judge-shared -> judge-health -> judge back-edge family this move
 * deletes; madge --circular reads zero cycles with it).
 */

/** One LLM account from the LLM_ACCOUNTS pool (ordered; index 0 is tried first). */
export interface LlmAccount {
  /**
   * Stable operator label and the committed ceilings-file key
   * (state/judge-ceilings.json): one ceiling per id. Validated by
   * parseLlmAccounts: non-empty after trim, unique post-trim across the
   * pool, never the reserved literal "probedAt" (the freshness stamp key
   * the ceilings reader skips).
   */
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}
