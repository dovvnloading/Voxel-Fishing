import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameIntervals } from '../src/frame-diagnostics.js';

test('empty and first-frame diagnostics report no invented intervals', () => {
  const frames = createFrameIntervals();
  const empty = { sampleCount: 0, capacity: 240, p50: null, p95: null, p99: null };
  assert.deepEqual(frames.snapshot(), empty);
  assert.equal(frames.sample(100), null);
  assert.deepEqual(frames.snapshot(), empty);
  assert.equal(frames.sample(116.5), 16.5);
  assert.deepEqual(frames.snapshot(), { sampleCount: 1, capacity: 240, p50: 16.5, p95: 16.5, p99: 16.5 });
});

test('nearest-rank percentiles sort actual millisecond intervals without mutating the ring', () => {
  const frames = createFrameIntervals(100);
  let now = 0;
  frames.sample(now);
  for (let interval = 100; interval >= 1; interval--) frames.sample(now += interval);
  const expected = { sampleCount: 100, capacity: 100, p50: 50, p95: 95, p99: 99 };
  assert.deepEqual(frames.snapshot(), expected);
  assert.deepEqual(frames.snapshot(), expected);
  frames.sample(now + 1); // evict the oldest (100 ms), not the smallest
  assert.deepEqual(frames.snapshot(), { sampleCount: 100, capacity: 100, p50: 49, p95: 94, p99: 98 });
});

test('ring evicts only the oldest values and handles small capacities', () => {
  const frames = createFrameIntervals(3);
  frames.sample(0);
  for (const time of [10, 30, 60, 100, 150]) frames.sample(time);
  assert.deepEqual(frames.snapshot(), { sampleCount: 3, capacity: 3, p50: 40, p95: 50, p99: 50 });
  const single = createFrameIntervals(1);
  single.sample(0); single.sample(20); single.sample(31);
  assert.deepEqual(single.snapshot(), { sampleCount: 1, capacity: 1, p50: 11, p95: 11, p99: 11 });
  for (const capacity of [0, -1, 1.5, NaN, Infinity]) assert.throws(() => createFrameIntervals(capacity), RangeError);
});

test('visibility breaks omit hidden gaps but preserve slow visible frames and history', () => {
  const frames = createFrameIntervals(4);
  frames.sample(0);
  assert.equal(frames.sample(1500), 1500); // raw, not simulation-clamped
  frames.breakInterval();
  assert.equal(frames.sample(100000), null);
  assert.equal(frames.sample(100020), 20);
  assert.deepEqual(frames.snapshot(), { sampleCount: 2, capacity: 4, p50: 20, p95: 1500, p99: 1500 });
});

test('invalid, repeated and out-of-order timestamps do not pollute the window', () => {
  const frames = createFrameIntervals(4);
  assert.equal(frames.sample(NaN), null);
  frames.sample(100);
  for (const now of [NaN, Infinity, -Infinity, undefined, null, '120', 100, 99]) {
    assert.equal(frames.sample(now), null);
  }
  assert.equal(frames.sample(120), 20);
  assert.deepEqual(frames.snapshot(), { sampleCount: 1, capacity: 4, p50: 20, p95: 20, p99: 20 });
});
