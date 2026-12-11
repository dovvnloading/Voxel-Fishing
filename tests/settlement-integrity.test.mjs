import test from 'node:test';
import assert from 'node:assert/strict';
import { createFishingGame } from '../src/fishing.js';

function memoryStorage() {
  const items = new Map();
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
}

function newGame(storage, events = []) {
  return createFishingGame({ storage, random: () => .05, onEvent: event => events.push(event) });
}

// Land a real fish through the public simulation API, without settling it.
function landFish(game) {
  assert.equal(game.cast({ distance: 8 }), true);
  for (let i = 0; i < 800 && game.getState().phase !== 'bite'; i++) game.update(.05);
  assert.equal(game.getState().phase, 'bite');
  assert.equal(game.setReeling(true), true);
  let rest = false;
  for (let i = 0; i < 1200 && game.getState().phase === 'reeling'; i++) {
    const { tension } = game.getState();
    if (tension > .68) rest = true;
    if (tension < .24) rest = false;
    game.setReeling(!rest);
    game.update(.05);
  }
  const state = game.getState();
  assert.equal(state.phase, 'caught');
  assert.ok(state.catchResult);
  assert.equal(state.catchResult.resolved, false);
  return state.catchResult;
}

// Snapshot the entire earned journal and fieldwork, including the catch log.
// Released is tracked separately: release alone may increment that counter.
function credit(game) {
  const { coins, totalCatches, streak, bestStreak, collection, fieldwork } = game.getState();
  return structuredClone({ coins, totalCatches, streak, bestStreak, collection, fieldwork });
}

function assertCredit(game, expected, released) {
  assert.deepEqual(credit(game), expected);
  assert.equal(game.getState().released, released);
}

function assertRejected(game, method, expected, released) {
  assert.equal(game[method](), false, method + ' must reject an already settled catch');
  assertCredit(game, expected, released);
}

function landedCatch(priorCatches = 0) {
  const storage = memoryStorage();
  const events = [];
  const game = newGame(storage, events);
  game.setEnvironment({ season: 'spring', period: 'dawn' });

  // Two real prior catches make the third complete both Willow Pier and dawn
  // expeditions. This exercises bonus tokens as well as ordinary rewards.
  for (let i = 0; i < priorCatches; i++) {
    landFish(game);
    assert.equal(game.keepCatch(), true);
  }

  const before = credit(game);
  const caught = landFish(game);
  const landed = credit(game);
  assert.ok(caught.reward > 0);
  assert.equal(landed.coins, before.coins + caught.reward);
  assert.equal(landed.totalCatches, before.totalCatches + 1);
  assert.equal(landed.streak, before.streak + 1);
  const previousEntry = before.collection[caught.id];
  const entry = landed.collection[caught.id];
  assert.equal(entry.fishId, caught.id);
  assert.equal(entry.count, (previousEntry?.count ?? 0) + 1);
  assert.equal(entry.bestWeight, Math.max(previousEntry?.bestWeight ?? 0, caught.weight));
  assert.equal(entry.bestLength, Math.max(previousEntry?.bestLength ?? 0, caught.length));
  assert.equal(landed.fieldwork.progress['pier-regular'], before.fieldwork.progress['pier-regular'] + 1);
  assert.equal(landed.fieldwork.progress['first-light'], before.fieldwork.progress['first-light'] + 1);
  assert.equal(landed.fieldwork.recent.length, before.fieldwork.recent.length + 1);
  assert.deepEqual(landed.fieldwork.recent[0], {
    fishId: caught.id, spot: caught.spot, season: caught.season, period: caught.period,
    rig: caught.rig, zone: caught.castZone, weight: caught.weight, length: caught.length,
  });
  assert.deepEqual(landed.fieldwork.recent.slice(1), before.fieldwork.recent);
  assert.equal(game.getState().released, 0);
  if (priorCatches === 2) assert.equal(caught.expeditionBonus, 27);
  assert.equal(events.filter(event => event.type === 'reward').length, priorCatches + 1);
  assert.equal(events.filter(event => event.type === 'reward').at(-1).amount, caught.reward);
  return { storage, game, landed, events };
}

test('a landed, undecided catch survives reload with exactly one reward and fieldwork credit', () => {
  const { storage, landed } = landedCatch(2);
  // Simulate refresh while the catch card is still open: neither action was called.
  const reloadEvents = [];
  const reloaded = newGame(storage, reloadEvents);
  assert.equal(reloaded.getState().phase, 'idle');
  assert.equal(reloaded.getState().catchResult, null);
  assertCredit(reloaded, landed, 0);
  assertRejected(reloaded, 'keepCatch', landed, 0);
  assertRejected(reloaded, 'releaseCatch', landed, 0);
  assert.equal(reloadEvents.filter(event => event.type === 'reward' || event.type === 'fieldwork').length, 0);
  assertCredit(newGame(storage), landed, 0);
});

// Separate catches can have different wall-clock timestamps. Each journal is
// checked in full against its own landed snapshot; only cross-run parity
// ignores those two timestamps.
function withoutTimestamps(snapshot) {
  return {
    ...snapshot,
    collection: Object.fromEntries(Object.entries(snapshot.collection).map(
      ([id, { firstCaught, lastCaught, ...entry }]) => [id, entry],
    )),
  };
}

test('keep and release preserve identical tokens, journal and fieldwork credit', () => {
  const results = [];
  for (const method of ['keepCatch', 'releaseCatch']) {
    const { storage, game, landed, events } = landedCatch();
    const released = Number(method === 'releaseCatch');
    assert.equal(game[method](), true);
    assertCredit(game, landed, released);
    assert.equal(events.filter(event => event.type === 'reward').length, 1);
    const reloaded = newGame(storage);
    assertCredit(reloaded, landed, released);
    results.push(withoutTimestamps(credit(reloaded)));
  }
  assert.deepEqual(results[0], results[1]);
});

for (const [first, second] of [
  ['keepCatch', 'keepCatch'],
  ['releaseCatch', 'releaseCatch'],
  ['keepCatch', 'releaseCatch'],
  ['releaseCatch', 'keepCatch'],
]) {
  test(first + ' then ' + second + ' never credits twice, even after reload', () => {
    const { storage, game, landed, events } = landedCatch(2);
    const released = Number(first === 'releaseCatch');
    assert.equal(game[first](), true);
    assertCredit(game, landed, released);
    assertRejected(game, second, landed, released);
    assert.equal(events.filter(event => event.type === 'reward').length, 3);
    assert.equal(events.filter(event => event.type === 'fieldwork').length, 1);

    const reloadEvents = [];
    const reloaded = newGame(storage, reloadEvents);
    assertCredit(reloaded, landed, released);
    assertRejected(reloaded, first, landed, released);
    assertRejected(reloaded, second, landed, released);
    // Also try the opposite action after reload, even for same-action pairs.
    assertRejected(reloaded, first === 'keepCatch' ? 'releaseCatch' : 'keepCatch', landed, released);
    assert.equal(reloadEvents.filter(event => event.type === 'reward' || event.type === 'fieldwork').length, 0);
    assertCredit(newGame(storage), landed, released);
  });
}
