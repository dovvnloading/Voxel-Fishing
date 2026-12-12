import test from 'node:test';
import assert from 'node:assert/strict';
import { createFishingGame, FISH, UPGRADES, SPOTS, availableFish, habitatNote, SAVE_KEY } from '../src/fishing.js';
import { createAudio } from '../src/audio.js';

function memoryStorage(initial) {
  const items = new Map(initial ? [[SAVE_KEY, typeof initial === 'string' ? initial : JSON.stringify(initial)]] : []);
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}
function tick(game, seconds, dt = .05) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) game.update(dt);
}
function until(game, phase, seconds = 40) {
  for (let i = 0; i < seconds * 20 && game.getState().phase !== phase; i++) game.update(.05);
  assert.equal(game.getState().phase, phase, `expected phase ${phase}`);
}
function catchFish(game) {
  assert.equal(game.action(), true);
  until(game, 'bite');
  assert.equal(game.action(), true);
  let rest = false;
  for (let i = 0; i < 1200 && game.getState().phase === 'reeling'; i++) {
    const state = game.getState();
    if (state.tension > .68) rest = true;
    if (state.tension < .24) rest = false;
    game.setReeling(!rest);
    game.update(.05);
  }
  assert.equal(game.getState().phase, 'caught');
  return game.getState().catchResult;
}
const progressedSave = (changes = {}) => ({ version: 1, coins: 1000, totalCatches: 12, released: 0, streak: 0, bestStreak: 0, collection: {}, gear: { rod: 0, line: 0, lure: 0 }, spot: 'willow', ...changes });

test('a denied journal read allows fishing and preserves the unread save', () => {
  const storage=memoryStorage(progressedSave());
  const before=storage.getItem(SAVE_KEY);
  const game=createFishingGame({random:()=>.4,storage:{
    getItem(){throw new Error('Storage access denied');},
    setItem:storage.setItem
  }});
  assert.equal(game.getState().persistenceAvailable,false);
  catchFish(game);
  game.keepCatch();
  assert.equal(game.getState().totalCatches,1);
  assert.equal(storage.getItem(SAVE_KEY),before);
});

test('first trip has a full loop, two nibbles, and an easy first catch', () => {
  const events = [];
  const game = createFishingGame({ onEvent: event => events.push(event), random: () => .4, storage: null });
  assert.equal(game.getState().phase, 'idle');
  game.action();
  assert.equal(game.getState().phase, 'casting');
  assert.equal(game.action(), false);
  until(game, 'bite');
  assert.equal(events.filter(event => event.type === 'nibble').length, 2);
  assert.equal(game.getState().fish.rarity, 'common');
  game.setReeling(true);
  until(game, 'caught');
  assert.equal(game.getState().totalCatches, 1);
  assert.ok(game.getState().coins >= 14);
  assert.ok(events.some(event => event.type === 'splash'));
  assert.ok(events.some(event => event.type === 'catch'));
});

test('landing grants one reward; release preserves the journal without duplicating rewards', () => {
  const storage = memoryStorage();
  const game = createFishingGame({ random: () => .4, storage });
  const caught = catchFish(game);
  const balance = game.getState().coins;
  assert.equal(game.getState().collection[caught.id].count, 1);
  assert.equal(game.releaseCatch(), true);
  assert.equal(game.releaseCatch(), false);
  assert.equal(game.keepCatch(), false);
  tick(game, 10);
  assert.equal(game.getState().coins, balance);
  assert.equal(game.getState().released, 1);
  const reloaded = createFishingGame({ storage });
  assert.equal(reloaded.getState().coins, balance);
  assert.equal(reloaded.getState().collection[caught.id].count, 1);
  assert.equal(reloaded.getState().released, 1);
});

test('refresh while the catch card is open retains earned coins and discovery', () => {
  const storage = memoryStorage();
  const game = createFishingGame({ random: () => .25, storage });
  const caught = catchFish(game);
  const reloaded = createFishingGame({ storage });
  assert.equal(reloaded.getState().phase, 'idle');
  assert.equal(reloaded.getState().totalCatches, 1);
  assert.equal(reloaded.getState().coins, caught.reward);
  assert.equal(reloaded.getState().speciesCount, 1);
});

test('resting reduces tension without undoing progress; holding through danger loses the fish', () => {
  const game = createFishingGame({ storage: memoryStorage(progressedSave()), random: () => .5 });
  game.action();
  until(game, 'bite');
  game.setReeling(true);
  tick(game, 3);
  const before = game.getState();
  game.setReeling(false);
  tick(game, 1);
  assert.ok(game.getState().tension < before.tension);
  assert.equal(game.getState().progress, before.progress);
  game.setReeling(true);
  until(game, 'escaped');
  assert.equal(game.getState().totalCatches, 12);
  assert.equal(game.getState().coins, 1000);
  assert.equal(game.action(), true);
});

test('missing a bite is forgiving and a background pause preserves the bite window', () => {
  const game = createFishingGame({ storage: null, random: () => .5 });
  game.action();
  until(game, 'bite');
  const before = game.getState().biteRemaining;
  game.update(600);
  assert.equal(game.getState().phase, 'bite');
  assert.ok(before - game.getState().biteRemaining < .11);
  game.update(NaN);
  game.update(-1);
  tick(game, 6);
  assert.equal(game.getState().phase, 'escaped');
  until(game, 'idle');
  assert.equal(game.getState().coins, 0);
});

test('season, location and time filter catches without empty fishing windows', () => {
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    for (const period of ['dawn', 'day', 'dusk', 'night']) {
      for (const spot of SPOTS) {
        const candidates = availableFish({ season, period, spot: spot.id });
        assert.ok(candidates.length > 0, `${season}/${period}/${spot.id}`);
        for (const fish of candidates) {
          assert.ok(fish.seasons.includes(season));
          assert.ok(fish.periods.includes(period));
          assert.ok(fish.spots.includes(spot.id));
        }
      }
    }
  }
  assert.ok(!availableFish({ season: 'summer', period: 'day', spot: 'willow' }).some(fish => fish.id === 'aurora-trout'));
  assert.ok(availableFish({ season: 'winter', period: 'night', spot: 'pines' }).some(fish => fish.id === 'aurora-trout'));
  assert.equal(FISH.length, 23);
});

test('habitat notes summarize the species rules in human-readable language', () => {
  assert.equal(habitatNote('reed-minnow'), 'Willow Pier, Pinehaven and Moonfall Cove · year-round · any time');
  assert.equal(habitatNote('yellow-perch'), 'Willow Pier and Pinehaven · year-round · dawn, daytime and dusk');
  assert.equal(habitatNote('rainbow-trout'), 'Willow Pier and Pinehaven · spring to autumn · any time');
  assert.equal(habitatNote('brook-trout'), 'Pinehaven and Moonfall Cove · autumn to spring · dawn, daytime and dusk');
  assert.equal(habitatNote('lake-whitefish'), 'Pinehaven and Moonfall Cove · autumn to spring · any time');
  assert.equal(habitatNote('golden-tench'), 'Willow Pier and Pinehaven · spring and summer · dawn and dusk');
  assert.equal(habitatNote('aurora-trout'), 'Pinehaven and Moonfall Cove · winter and spring · night');
  assert.equal(habitatNote('petal-koi'), 'Willow Pier and Moonfall Cove · spring · any time');
  assert.equal(habitatNote('missing-fish'), '');
});

test('every catalog species has a non-empty habitat note', () => {
  for (const fish of FISH) {
    const parts = habitatNote(fish.id).split(' · ');
    assert.equal(parts.length, 3, fish.id);
    assert.ok(parts.every(part => part.trim().length > 0), fish.id);
  }
});

test('real catch milestones unlock travel and preserve the chosen location', () => {
  const storage = memoryStorage();
  const events = [];
  const game = createFishingGame({ storage, random: () => .05, onEvent: event => events.push(event) });
  assert.equal(game.setSpot('pines'), false);
  for (let i = 0; i < 5; i++) { catchFish(game); game.keepCatch(); }
  assert.deepEqual(game.getState().unlockedSpots, ['willow', 'pines']);
  assert.equal(events.filter(event => event.type === 'unlock').length, 1);
  assert.equal(game.setSpot('pines'), true);
  assert.equal(game.setSpot('moonfall'), false);
  assert.equal(createFishingGame({ storage }).getState().spot, 'pines');
});

test('upgrades enforce costs and levels, and affect the simulation', () => {
  const basic = createFishingGame({ storage: memoryStorage(progressedSave()), random: () => .5 });
  const better = createFishingGame({ storage: memoryStorage(progressedSave()), random: () => .5 });
  assert.equal(better.purchase('missing'), false);
  for (const item of UPGRADES) assert.equal(better.purchase(item.id), true);
  assert.equal(better.getState().coins, 890);
  for (const game of [basic, better]) { game.action(); until(game, 'bite'); game.setReeling(true); tick(game, 1); }
  assert.ok(better.getState().progress > basic.getState().progress);
  assert.ok(better.getState().tension < basic.getState().tension);
  assert.ok(better.getState().waitDuration < basic.getState().waitDuration);
  assert.equal(better.purchase('rod'), false);
  const rich = createFishingGame({ storage: memoryStorage(progressedSave({ coins: 10000 })) });
  for (let i = 0; i < 3; i++) assert.equal(rich.purchase('rod'), true);
  const balance = rich.getState().coins;
  assert.equal(rich.purchase('rod'), false);
  assert.equal(rich.getState().coins, balance);
  assert.equal(rich.getUpgradeCost('rod'), null);
  assert.equal(createFishingGame({ storage: null }).purchase('rod'), false);
});

test('corrupt and unavailable storage never break the game; restored data is bounded', () => {
  const corrupt = createFishingGame({ storage: memoryStorage('broken JSON') });
  assert.equal(corrupt.getState().coins, 0);
  const blocked = createFishingGame({ storage: { getItem() { throw Error('blocked'); }, setItem() { throw Error('full'); } }, random: () => .5 });
  catchFish(blocked);
  assert.equal(blocked.getState().persistenceAvailable, false);
  const malformed = createFishingGame({ storage: memoryStorage(progressedSave({ coins: -99, totalCatches: 0, spot: 'moonfall', gear: { rod: 99, line: 'yes', lure: -3 }, collection: { fake: { count: 999 } } })) });
  assert.equal(malformed.getState().coins, 0);
  assert.equal(malformed.getState().spot, 'willow');
  assert.deepEqual(malformed.getState().gear, { rod: 3, line: 0, lure: 0 });
  assert.equal(malformed.getState().speciesCount, 0);
});

test('audio is safe without browser support and does not start itself', async () => {
  const audio = createAudio();
  assert.equal(audio.unlocked, false);
  assert.equal(await audio.unlock(), false);
  audio.event('catch');
  audio.setEnabled(false);
  audio.setVolume(.3);
  audio.setEnvironment({ night: true, wind: .4 });
  audio.update(50);
  assert.equal(audio.enabled, false);
  assert.equal(audio.volume, .3);
  await audio.dispose();
});

test('a click hooks without getting stuck held; a pointer or keyboard hold hooks and reels', () => {
  const clicked = createFishingGame({ storage: null, random: () => .4 });
  clicked.action();
  until(clicked, 'bite');
  clicked.action();
  assert.equal(clicked.getState().phase, 'reeling');
  assert.equal(clicked.getState().holding, false);
  const progress = clicked.getState().progress;
  tick(clicked, 1);
  assert.equal(clicked.getState().progress, progress);
  const held = createFishingGame({ storage: null, random: () => .4 });
  held.action();
  until(held, 'bite');
  held.setReeling(true);
  assert.equal(held.getState().holding, true);
  tick(held, 1);
  assert.ok(held.getState().progress > progress);
  held.setReeling(false);
  assert.equal(held.getState().holding, false);
});
