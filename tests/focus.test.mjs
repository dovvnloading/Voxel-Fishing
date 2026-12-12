import test from 'node:test';
import assert from 'node:assert/strict';
import { cycleTabIndex } from '../src/ui/focus.js';

test('Tab follows DOM order and wraps at the last stop', () => {
  assert.deepEqual([0, 1, 2].map(index => cycleTabIndex(index, 3)), [1, 2, 0]);
});

test('Shift+Tab reverses DOM order and wraps at the first stop', () => {
  assert.deepEqual([0, 1, 2].map(index => cycleTabIndex(index, 3, true)), [2, 0, 1]);
});

test('focus outside the stop list enters at the appropriate edge', () => {
  assert.equal(cycleTabIndex(-1, 3), 0);
  assert.equal(cycleTabIndex(-1, 3, true), 2);
  assert.equal(cycleTabIndex(3, 3), 0);
  assert.equal(cycleTabIndex(3, 3, true), 2);
});

test('a single stop cycles to itself; an empty list has no destination', () => {
  assert.equal(cycleTabIndex(0, 1), 0);
  assert.equal(cycleTabIndex(0, 1, true), 0);
  assert.equal(cycleTabIndex(-1, 0), -1);
  assert.equal(cycleTabIndex(-1, 0, true), -1);
});
