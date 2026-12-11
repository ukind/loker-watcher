/**
 * The shared logger seam (F007): three methods, each taking one
 * pre-formatted string - every call site in src passes exactly one
 * pre-prefixed string, so the seam adds no formatting of its own.
 * defaultLogger wraps the console methods at call time (arrow bodies,
 * never captured references): a method lookup happens on each call, so
 * tests that spy on console via t.mock.method keep capturing the
 * production default's output. No prefix and no timestamp is added -
 * workflow log lines stay byte-identical to the direct console calls
 * they replace.
 */
export interface Logger {
  /** Normal progress line. Production: console.log at call time. */
  log(message: string): void;
  /** Degraded-but-continuing line. Production: console.warn at call time. */
  warn(message: string): void;
  /** Run-failing line. Production: console.error at call time. */
  error(message: string): void;
}

/** Production default Logger for every deps.logger seam. */
export const defaultLogger: Logger = {
  log: (message) => console.log(message),
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
};
