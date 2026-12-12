/**
 * The provider-health cap threshold (F006): consecutive hard-failed ticks
 * (terminal 5xx / transport / 401 / 403 — never 429) that cap an account at
 * ceiling 1. Zero imports — a true leaf, so judge-health, judge-shared,
 * judge, and judge-rotation all point INTO it without a runtime cycle
 * (madge --circular reads zero cycles over src). This leaf is the single
 * definition; judge-rotation's former local twin is deleted, so the
 * readers cannot drift.
 */

/** Consecutive hard-failed ticks that cap an account at ceiling 1. */
export const HARD_FAIL_TICKS_TO_CAP = 2;
