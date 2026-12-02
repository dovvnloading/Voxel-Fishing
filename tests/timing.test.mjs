import test from 'node:test';
import assert from 'node:assert/strict';
import { frameDelta, advanceFishing, createFrameClock } from '../src/timing.js';
import { createFishingGame } from '../src/fishing.js';

const close = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('frame duration preserves normal elapsed time and protects invalid/resume gaps', () => {
  for (const duration of [1 / 240, 1 / 60, 1 / 30, .1, .25]) assert.equal(frameDelta(duration), duration);
  assert.equal(frameDelta(.0001), 1 / 240);
  assert.equal(frameDelta(.4), .25);
  assert.equal(frameDelta(.5), .25);
  assert.equal(frameDelta(.5001), .05);
  assert.equal(frameDelta(60), .05);
  for (const duration of [0, -1, NaN, Infinity, -Infinity, undefined, null, '0.1']) assert.equal(frameDelta(duration), 0);
});

test('slow frames use bounded substeps without losing their elapsed time', () => {
  const updates = [];
  const game = { update: dt => updates.push(dt) };
  close(advanceFishing(game, .1), .1);
  assert.equal(updates.length, 6);
  close(updates.reduce((sum, dt) => sum + dt, 0), .1);
  assert.ok(updates.every(dt => dt <= 1 / 60));
  updates.length = 0;
  advanceFishing(game, .25);
  assert.equal(updates.length, 15);
  close(updates.reduce((sum, dt) => sum + dt, 0), .25);
  assert.ok(updates.every(dt => dt <= 1 / 60));
  updates.length = 0;
  advanceFishing(game, NaN);
  advanceFishing(game, -4);
  assert.equal(updates.length, 0);
});

function tripAt(fps) {
  const events = [];
  let caughtAt = null;
  let elapsed = 0;
  const game = createFishingGame({
    storage: null,
    random: () => .4,
    onEvent(event) {
      events.push(event.type);
      if (event.type === 'bite') game.setReeling(true);
      if (event.type === 'catch') caughtAt = elapsed;
    },
  });
  game.action();
  const samples = new Map();
  for (let frame = 1; frame <= fps * 12; frame++) {
    elapsed = frame / fps;
    advanceFishing(game, frameDelta(1 / fps));
    if (frame % fps === 0) samples.set(elapsed, game.getState());
  }
  return { events, caughtAt, samples, state: game.getState() };
}

test('10 fps and 60 fps have the same phase, progress, rewards, and first-catch pace', () => {
  const fast = tripAt(60);
  const slow = tripAt(10);
  assert.deepEqual(slow.events, fast.events);
  for (const [second, state] of fast.samples) {
    const other = slow.samples.get(second);
    assert.equal(other.phase, state.phase, `phase at ${second}s`);
    close(other.progress, state.progress);
    close(other.tension, state.tension);
  }
  assert.equal(fast.state.phase, 'caught');
  assert.equal(slow.state.totalCatches, 1);
  assert.equal(slow.state.coins, fast.state.coins);
  assert.ok(fast.caughtAt < 12 && slow.caughtAt < 12, 'first catch takes normal real time on a slow renderer');
  close(slow.caughtAt, fast.caughtAt, .1);
});

test('240 fps remains consistent with 60 fps within one simulation step', () => {
  const normal = tripAt(60);
  const high = tripAt(240);
  assert.deepEqual(high.events, normal.events);
  for (const second of [2, 4, 6, 8, 12]) {
    assert.equal(high.samples.get(second).phase, normal.samples.get(second).phase);
    close(high.samples.get(second).progress, normal.samples.get(second).progress, .005);
    close(high.samples.get(second).tension, normal.samples.get(second).tension, .005);
  }
  close(high.caughtAt, normal.caughtAt, 1 / 30);
});

test('a long resume gap does not consume a bite or jump through a fight', () => {
  const game = createFishingGame({ storage: null, random: () => .4 });
  game.action();
  for (let i = 0; i < 100 && game.getState().phase !== 'bite'; i++) advanceFishing(game, .1);
  assert.equal(game.getState().phase, 'bite');
  const remaining = game.getState().biteRemaining;
  advanceFishing(game, frameDelta(60));
  assert.equal(game.getState().phase, 'bite');
  close(remaining - game.getState().biteRemaining, .05);
  game.setReeling(true);
  const progress = game.getState().progress;
  advanceFishing(game, 60);
  assert.equal(game.getState().phase, 'reeling');
  assert.ok(game.getState().progress - progress < .01);
});


test('visible slow-render frames advance at the safe catch-up cap, not resume pace', () => {
  const clock=createFrameClock();
  assert.equal(clock.sample(0),0);
  assert.equal(clock.sample(600),.25);
  assert.equal(clock.sample(1600),.25);
  assert.equal(clock.sample(2600),.25);
  const updates=[];
  close(advanceFishing({update:dt=>updates.push(dt)},clock.sample(3600)),.25);
  assert.equal(updates.length,15);
  assert.ok(updates.every(dt=>dt<=1/60));
});

test('explicit visibility changes discard elapsed hidden time even without hidden callbacks', () => {
  const clock=createFrameClock();
  clock.sample(0);
  close(clock.sample(16),.016);
  clock.reset();
  assert.equal(clock.sample(60000),0);
  close(clock.sample(60016),.016);
  assert.equal(clock.sample(61000,false),0);
  assert.equal(clock.sample(120000,true),0);
  close(clock.sample(120016,true),.016);
});

test('a visible one-fps renderer reaches a bite without starving the fishing loop', () => {
  const clock=createFrameClock();
  const game=createFishingGame({storage:null,random:()=>.5});
  game.cast();
  clock.sample(0);
  let seconds=0;
  while(game.getState().phase!=='bite'&&seconds<30){
    seconds++;
    advanceFishing(game,clock.sample(seconds*1000));
  }
  assert.equal(game.getState().phase,'bite');
  assert.ok(seconds<20,'a low-FPS visible scene must not need over a minute for a first bite');
  const before=game.getState().biteRemaining;
  clock.reset();
  advanceFishing(game,clock.sample(120000));
  assert.equal(game.getState().biteRemaining,before);
});
