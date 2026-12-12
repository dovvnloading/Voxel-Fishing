/**
 * Bounded rolling window of raw, visible animation-frame intervals in ms.
 * Sampling is O(1); sorting happens only when diagnostics are read.
 * Percentiles use nearest rank (ceil(p * n)), with null for no samples.
 */
export function createFrameIntervals(capacity = 240) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity must be a positive integer');
  const intervals = new Float64Array(capacity);
  let next = 0, sampleCount = 0, previous = null;

  return {
    // Drop continuity across suspension without discarding earlier samples.
    breakInterval() { previous = null; },
    sample(now) {
      if (!Number.isFinite(now)) return null;
      if (previous === null) { previous = now; return null; }
      const interval = now - previous;
      if (!Number.isFinite(interval) || interval <= 0) return null;
      previous = now;
      intervals[next] = interval;
      next = (next + 1) % capacity;
      sampleCount = Math.min(sampleCount + 1, capacity);
      return interval;
    },
    snapshot() {
      const sorted = intervals.slice(0, sampleCount).sort();
      const percentile = p => sampleCount ? sorted[Math.ceil(p * sampleCount) - 1] : null;
      return { sampleCount, capacity, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) };
    },
  };
}
