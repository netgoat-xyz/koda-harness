/**
 * Leading-edge-free throttle for streaming updates.
 *
 * Token deltas arrive far faster than a display can usefully repaint. Coalesce
 * them into one flush per window so React renders ~12–15×/second instead of
 * ~100×/second. Structural events (tool results, errors, done) can call
 * `flush()` to publish immediately.
 */
export type Throttled<T> = {
  schedule: (value: T) => void;
  flush: () => void;
  cancel: () => void;
  pending: () => boolean;
};

export function createThrottle<T>(
  onFlush: (value: T) => void,
  waitMs = 72,
): Throttled<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let value: T | undefined;
  let has = false;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const flush = () => {
    clear();
    if (!has) return;
    const next = value as T;
    value = undefined;
    has = false;
    onFlush(next);
  };

  const schedule = (next: T) => {
    value = next;
    has = true;
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, waitMs);
  };

  const cancel = () => {
    clear();
    value = undefined;
    has = false;
  };

  return { schedule, flush, cancel, pending: () => has };
}
