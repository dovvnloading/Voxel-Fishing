import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReviewSeed, createSeededRandom } from '../src/review-seed.js';
import { createFishingGame } from '../src/fishing.js';

function sequence(seed) {
  const random = createSeededRandom(seed);
  return Array.from({ length: 32 }, () => random());
}

test('the same seed produces the same nonconstant sequence in [0, 1)', () => {
  for (const seed of [0, 42, 0xffffffff]) {
    const values = sequence(seed);
    assert.deepEqual(values, sequence(seed));
    assert.ok(new Set(values).size > 1);
    assert.ok(values.every(value => value >= 0 && value < 1));
  }
});

test('different seeds produce different sequences', () => {
  assert.notDeepEqual(sequence(42), sequence(43));
  assert.notDeepEqual(sequence(0), sequence(0xffffffff));
});

test('a decimal seed is active only with the diagnostics parameter', () => {
  assert.equal(parseReviewSeed('?diagnostics&seed=42'), 42);
  assert.equal(parseReviewSeed('?seed=42&diagnostics'), 42);
  assert.equal(parseReviewSeed('?diagnostics&seed=0'), 0);
  assert.equal(parseReviewSeed('?diagnostics&seed=4294967295'), 0xffffffff);
  assert.equal(parseReviewSeed('?seed=42'), null);
  assert.equal(parseReviewSeed('?notdiagnostics&seed=42'), null);
  assert.equal(parseReviewSeed('?diagnostics'), null);
  assert.equal(parseReviewSeed(''), null);
});

test('invalid or ambiguous URL seeds are rejected rather than coerced', () => {
  for (const value of ['', '-1', '1.5', 'NaN', 'Infinity', '0x2a', '1e2',
    '42junk', '%2042', '42%0A', '%2B42', '4294967296', '9007199254740993']) {
    assert.equal(parseReviewSeed('?diagnostics&seed=' + value), null, value);
  }
  assert.equal(parseReviewSeed('?diagnostics&seed'), null);
  assert.equal(parseReviewSeed('?diagnostics&seed=42&seed=43'), null);
  for (const seed of [null, '42', NaN, Infinity, -1, 1.5, 0x100000000]) {
    assert.throws(() => createSeededRandom(seed), RangeError);
  }
});

function landedSequence(seed) {
  const game = createFishingGame({ random: createSeededRandom(seed), storage: null });
  const catches = [];
  // The first two catches use the tutorial fight, so a fixed reel policy suffices.
  for (let i = 0; i < 2; i++) {
    assert.equal(game.action(), true);
    for (let j = 0; j < 800 && game.getState().phase !== 'bite'; j++) game.update(.05);
    assert.equal(game.getState().phase, 'bite');
    assert.equal(game.action(), true);
    let rest = false;
    for (let j = 0; j < 1200 && game.getState().phase === 'reeling'; j++) {
      const { tension } = game.getState();
      if (tension > .68) rest = true;
      if (tension < .24) rest = false;
      game.setReeling(!rest);
      game.update(.05);
    }
    assert.equal(game.getState().phase, 'caught');
    const { id, weight, length } = game.getState().catchResult;
    catches.push({ id, weight, length });
    assert.equal(game.keepCatch(), true);
  }
  return catches;
}

test('identical seeded gameplay lands the same species and sizes from a fresh game', () => {
  assert.deepEqual(landedSequence(42), landedSequence(42));
  assert.notDeepEqual(landedSequence(42), landedSequence(43));
});
