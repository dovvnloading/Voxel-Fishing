import test from 'node:test';
import assert from 'node:assert/strict';
import { createFishingGame, SAVE_KEY } from '../src/fishing.js';
import { createFrameClock, advanceFishing } from '../src/timing.js';

function until(game, phase) {
  for (let i = 0; i < 3000 && game.getState().phase !== phase; i++) game.update(.05);
  assert.equal(game.getState().phase, phase);
}
const memory = initial => {
  let raw = initial ? JSON.stringify(initial) : null;
  return { getItem: key => key === SAVE_KEY ? raw : null, setItem: (_, value) => { raw = value; } };
};

test('cancelling on the last nibble never resurrects the cancelled cast', () => {
  let game;
  const events = [];
  game = createFishingGame({ storage: null, random: () => .4, onEvent(event) {
    events.push(event.type);
    if (event.type === 'nibble' && event.strength === .7) {
      assert.equal(game.cancelCast(), true);
      // Even an explicit nested update must not advance the abandoned encounter.
      game.update(.1);
    }
  } });
  game.cast();
  for (let i = 0; i < 160; i++) game.update(.05);
  assert.equal(game.getState().phase, 'idle');
  assert.equal(game.getState().fish, null);
  assert.equal(events.filter(type => type === 'bite').length, 0);
  assert.equal(game.getState().coins, 0);
});

test('a recast in a nibble callback does not inherit the previous waiting update', () => {
  let game, afterRecast;
  game = createFishingGame({ storage: null, random: () => .4, onEvent(event) {
    if (event.type === 'nibble' && !afterRecast) {
      assert.equal(game.cancelCast(), true);
      assert.equal(game.cast({ distance: 22 }), true);
      afterRecast = game.getState();
      // Re-entrant updates must not advance the new cast in the old frame.
      game.update(.1);
    }
  } });
  game.cast({ distance: 8 });
  for (let i = 0; i < 160 && !afterRecast; i++) game.update(.05);
  assert.ok(afterRecast);
  assert.equal(game.getState().phase, 'casting');
  assert.equal(game.getState().phaseTime, 0);
  assert.equal(game.getState().castZone, 'far');
  assert.equal(game.getState().nibbleCount, 0);
});

test('hook event sees a click as released, and a listener can deliberately hold', () => {
  let game;
  game = createFishingGame({ storage: null, random: () => .4, onEvent(event) {
    if (event.type === 'hook') {
      assert.equal(game.getState().holding, false);
      assert.equal(game.setReeling(true), true);
    }
  } });
  game.cast();
  until(game, 'bite');
  assert.equal(game.action(), true);
  assert.equal(game.getState().holding, true);
});

test('catch notification arrays are isolated from each other and the stored receipt', () => {
  let game;
  game = createFishingGame({ storage: null, random: () => .4, onEvent(event) {
    if (event.type === 'catch') {
      event.unlocked.push('bogus');
      event.fieldworkCompleted.push('bogus');
      assert.ok(!event.result.unlocked.includes('bogus'));
      assert.ok(!event.result.fieldworkCompleted.includes('bogus'));
      event.result.unlocked.push('bogus2');
      event.result.fieldworkCompleted.push('bogus2');
    }
  } });
  game.cast();
  until(game, 'bite');
  game.setReeling(true);
  until(game, 'caught');
  const receipt = game.getState().catchResult;
  assert.deepEqual(receipt.unlocked, []);
  assert.deepEqual(receipt.fieldworkCompleted, []);
  assert.equal(game.releaseCatch(), true);
  assert.equal(game.keepCatch(), false);
});

test('reward notifications snapshot the landed balance even if a listener buys gear', () => {
  let game, landedBalance, reportedBalance;
  game = createFishingGame({ storage: memory({ version: 1, coins: 100 }), random: () => .4,
    onEvent(event) {
      if (event.type === 'catch') {
        landedBalance = game.getState().coins;
        assert.equal(game.purchase('rod'), true);
      }
      if (event.type === 'reward') reportedBalance = event.coins;
    },
  });
  game.cast();
  until(game, 'bite');
  game.setReeling(true);
  until(game, 'caught');
  assert.equal(reportedBalance, landedBalance);
  assert.equal(game.getState().coins, landedBalance - 35);
});

test('a backwards clock sample does not double-count elapsed simulation time', () => {
  const clock = createFrameClock();
  assert.equal(clock.sample(1000), 0);
  assert.equal(clock.sample(990), 0);
  assert.equal(clock.sample(1000), 0);
  assert.equal(clock.sample(1016), .016);
});

test('substep bounds hold even immediately above an exact frame multiple', () => {
  const updates = [];
  const elapsed = 1 / 60 + 1e-13;
  assert.equal(advanceFishing({ update: dt => updates.push(dt) }, elapsed), elapsed);
  assert.ok(updates.every(dt => dt <= 1 / 60));
  assert.ok(Math.abs(updates.reduce((sum, dt) => sum + dt, 0) - elapsed) < 1e-15);
});

test('a throwing nibble listener cannot leave the frame update guard latched', () => {
  const sentinel = new Error('listener failure');
  let thrown = false;
  const game = createFishingGame({ storage: null, random: () => .4, onEvent(event) {
    if (event.type === 'nibble' && !thrown) {
      thrown = true;
      throw sentinel;
    }
  } });
  game.cast();
  let observed;
  for (let i = 0; i < 160 && !observed; i++) {
    try { game.update(.05); }
    catch (error) { observed = error; }
  }
  assert.equal(observed, sentinel);
  assert.equal(game.getState().phase, 'waiting');
  until(game, 'bite');
});

test('cancelling and recasting during a fight notification abandons the old frame', () => {
  let game, recast = false;
  const events = [];
  game = createFishingGame({ storage: memory({ version: 1, totalCatches: 12 }), random: () => .4, onEvent(event) {
    events.push(event.type);
    if (event.type === 'tell' && !recast) {
      recast = true;
      assert.equal(game.cancelCast(), true);
      assert.equal(game.cast({ distance: 22 }), true);
      game.update(.1);
    }
  } });
  game.cast({ distance: 8 });
  until(game, 'bite');
  game.setReeling(true);
  for (let i = 0; i < 500 && !recast; i++) game.update(.05);
  assert.ok(recast);
  assert.equal(game.getState().phase, 'casting');
  assert.equal(game.getState().phaseTime, 0);
  assert.equal(game.getState().castZone, 'far');
  assert.equal(game.getState().totalCatches, 12);
  assert.equal(game.getState().coins, 0);
  assert.deepEqual(events.slice(-3), ['tell', 'escape', 'cast']);
});

test('release and recast from a catch listener preserve exactly one landed transaction', () => {
  const storage = memory({ version: 1 });
  let game, receipt, reward;
  game = createFishingGame({ storage, random: () => .4, onEvent(event) {
    if (event.type === 'catch') {
      receipt = event.result;
      assert.equal(game.releaseCatch(), true);
      assert.equal(game.releaseCatch(), false);
      assert.equal(game.cast({ distance: 22 }), true);
      game.update(.1);
    }
    if (event.type === 'reward') reward = { amount: event.amount, coins: event.coins };
  } });
  game.cast({ distance: 8 });
  until(game, 'bite');
  game.setReeling(true);
  for (let i = 0; i < 3000 && !receipt; i++) game.update(.05);
  assert.ok(receipt);
  assert.deepEqual(reward, { amount: receipt.reward, coins: receipt.reward });
  const state = game.getState();
  assert.equal(state.phase, 'casting');
  assert.equal(state.phaseTime, 0);
  assert.equal(state.castZone, 'far');
  assert.equal(state.totalCatches, 1);
  assert.equal(state.released, 1);
  assert.equal(state.coins, receipt.reward);
  assert.equal(state.fieldwork.recent.length, 1);
  const restored = createFishingGame({ storage }).getState();
  assert.equal(restored.totalCatches, 1);
  assert.equal(restored.released, 1);
  assert.equal(restored.coins, receipt.reward);
  assert.deepEqual(restored.fieldwork, state.fieldwork);
});
