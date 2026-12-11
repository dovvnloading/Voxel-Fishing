import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, migrateSave, SAVE_KEY } from '../src/save.js';
import { createFishingGame, FISH, SPOTS, SAVE_KEY as GAME_SAVE_KEY } from '../src/fishing.js';

const journal = (extra = {}) => ({
  version: 1, coins: 100, totalCatches: 5, released: 1, streak: 1, bestStreak: 2,
  gear: { rod: 1, line: 0, lure: 0 }, spot: 'pines', rig: 'spinner',
  collection: { 'reed-minnow': { fishId: 'reed-minnow', count: 2, bestWeight: .2, bestLength: 12 } },
  targetFishId: 'reed-minnow', fieldwork: { progress: { 'four-seasons': ['summer'] }, recent: [] },
  ...extra,
});

function memoryStorage(initial = null) {
  let raw = typeof initial === 'string' || initial === null ? initial : JSON.stringify(initial);
  const writes = [];
  return {
    get raw() { return raw; },
    writes,
    getItem(key) { assert.equal(key, SAVE_KEY); return raw; },
    setItem(key, value) { assert.equal(key, SAVE_KEY); writes.push([key, value]); raw = value; },
  };
}

const storeFor = storage => createSaveStore({ storage, fishCatalog: FISH, spots: SPOTS });

function landFirstFish(game) {
  assert.equal(game.cast(), true);
  for (let i = 0; i < 800 && game.getState().phase !== 'bite'; i++) game.update(.05);
  assert.equal(game.getState().phase, 'bite');
  assert.equal(game.setReeling(true), true);
  for (let i = 0; i < 800 && game.getState().phase === 'reeling'; i++) game.update(.05);
  assert.equal(game.getState().phase, 'caught');
  return game.getState().catchResult;
}

test('v1 identity migration preserves the data on a detached deep copy', () => {
  const original = journal();
  const before = JSON.stringify(original);
  const migrated = migrateSave(original);
  assert.deepEqual(migrated, original);
  assert.notEqual(migrated, original);
  assert.notEqual(migrated.gear, original.gear);
  assert.notEqual(migrated.collection['reed-minnow'], original.collection['reed-minnow']);
  assert.notEqual(migrated.fieldwork.progress['four-seasons'], original.fieldwork.progress['four-seasons']);
  migrated.gear.rod = 3;
  migrated.collection['reed-minnow'].count = 9;
  migrated.fieldwork.progress['four-seasons'].push('winter');
  assert.equal(JSON.stringify(original), before);
  for (const invalid of [null, [], {}, { version: '1' }, { version: 2 }]) {
    assert.equal(migrateSave(invalid), null);
  }
});

test('load migrates then validates; writes validate a copy under the same v1 key', () => {
  assert.equal(SAVE_KEY, 'stillwater.save.v1');
  assert.equal(GAME_SAVE_KEY, SAVE_KEY);
  const input = journal({
    coins: 123.9, released: 99, bestStreak: -1,
    gear: { rod: 99, line: 'bad', lure: -2 },
    collection: { ...journal().collection, fake: { count: 9 } },
    fieldwork: { progress: { 'four-seasons': ['summer', 'summer', 'bogus'] } },
    extra: 'discard',
  });
  const storage = memoryStorage(input);
  const originalRaw = storage.raw;
  const store = storeFor(storage);
  assert.equal(store.saveUnavailable, false);
  assert.equal(storage.raw, originalRaw);
  assert.equal(storage.writes.length, 0);
  const saved = store.saved;
  assert.equal(saved.version, 1);
  assert.equal(saved.coins, 123);
  assert.equal(saved.totalCatches, 5);
  assert.equal(saved.released, 5);
  assert.equal(saved.bestStreak, 1);
  assert.deepEqual(saved.gear, { rod: 3, line: 0, lure: 0 });
  assert.deepEqual(Object.keys(saved.collection), ['reed-minnow']);
  assert.equal(saved.targetFishId, 'reed-minnow');
  assert.equal(saved.spot, 'pines');
  assert.equal(saved.rig, 'spinner');
  assert.deepEqual(saved.fieldwork.progress['four-seasons'], ['summer']);
  assert.ok(!Object.hasOwn(saved, 'extra'));

  // Even the write path validates a detached snapshot, not the live input.
  const before = JSON.stringify(input);
  assert.equal(store.write(input), true);
  assert.equal(JSON.stringify(input), before);
  assert.equal(storage.writes.length, 1);
  assert.equal(storage.writes[0][0], SAVE_KEY);
  assert.deepEqual(JSON.parse(storage.raw), saved);
  assert.deepEqual(Object.keys(JSON.parse(storage.raw)).sort(), [
    'version', 'coins', 'totalCatches', 'released', 'streak', 'bestStreak',
    'collection', 'gear', 'spot', 'rig', 'targetFishId', 'fieldwork',
  ].sort());
  assert.deepEqual(storeFor(storage).saved, saved);
});

test('corrupt or unsupported stored data starts fresh without an eager write', () => {
  for (const raw of ['broken JSON', 'null', '[]', '{"version":2,"coins":900}']) {
    const storage = memoryStorage(raw);
    const game = createFishingGame({ storage, random: () => .4 });
    assert.equal(game.getState().coins, 0);
    assert.equal(game.getState().totalCatches, 0);
    assert.equal(game.getState().saveUnavailable, false);
    assert.equal(game.getState().persistenceAvailable, true);
    assert.equal(storage.raw, raw);
    assert.equal(storage.writes.length, 0);
    const caught = landFirstFish(game);
    assert.equal(game.getState().saveUnavailable, false);
    assert.equal(JSON.parse(storage.raw).coins, caught.reward);
    assert.equal(JSON.parse(storage.raw).version, 1);
  }
});

test('a blocked read never overwrites an unread journal; unavailable storage is flagged', () => {
  const disk = memoryStorage(journal());
  const before = disk.raw;
  const storage = {
    getItem() { throw new Error('Storage access denied'); },
    setItem: disk.setItem,
  };
  for (const unavailable of [storage, null]) {
    const game = createFishingGame({ storage: unavailable, random: () => .4 });
    assert.equal(game.getState().saveUnavailable, true);
    assert.equal(game.getState().persistenceAvailable, false);
    const caught = landFirstFish(game);
    assert.equal(game.keepCatch(), true);
    assert.equal(game.getState().totalCatches, 1);
    assert.equal(game.getState().coins, caught.reward);
    assert.equal(game.getState().saveUnavailable, true);
  }
  assert.equal(disk.raw, before);
  assert.equal(disk.writes.length, 0);
});

test('quota failures retain landed progress, rewards and releases; a later save can recover', () => {
  const disk = memoryStorage({ version: 1, coins: 25, totalCatches: 0 });
  const before = disk.raw;
  let quotaExceeded = true;
  let attempts = 0;
  const events = [];
  const storage = {
    getItem: disk.getItem,
    setItem(key, value) {
      attempts++;
      if (quotaExceeded) throw new DOMException('Storage is full', 'QuotaExceededError');
      disk.setItem(key, value);
    },
  };
  const game = createFishingGame({ storage, random: () => .4, onEvent: event => events.push(event) });
  assert.equal(game.getState().saveUnavailable, false);
  const caught = landFirstFish(game);
  assert.equal(game.getState().saveUnavailable, true);
  assert.equal(game.getState().persistenceAvailable, false);
  assert.equal(game.getState().coins, 25 + caught.reward);
  assert.equal(game.getState().totalCatches, 1);
  assert.equal(game.getState().collection[caught.id].count, 1);
  assert.equal(game.getState().fieldwork.recent.length, 1);
  assert.equal(events.filter(event => event.type === 'reward').length, 1);
  assert.equal(game.releaseCatch(), true);
  assert.equal(game.releaseCatch(), false);
  assert.equal(game.getState().released, 1);
  assert.equal(game.getState().coins, 25 + caught.reward);
  assert.equal(game.getState().saveUnavailable, true);
  assert.equal(attempts, 2);
  assert.equal(disk.raw, before);

  quotaExceeded = false;
  assert.equal(game.setTargetFish(caught.id), true);
  assert.equal(attempts, 3);
  assert.equal(game.getState().saveUnavailable, false);
  assert.equal(game.getState().persistenceAvailable, true);
  const reloaded = createFishingGame({ storage }).getState();
  for (const key of ['coins', 'totalCatches', 'released', 'collection', 'fieldwork', 'targetFishId']) {
    assert.deepEqual(reloaded[key], game.getState()[key]);
  }
});

test('non-quota write errors also keep in-memory purchases and the last stored snapshot', () => {
  const disk = memoryStorage(journal());
  const before = disk.raw;
  const game = createFishingGame({ storage: {
    getItem: disk.getItem,
    setItem() { throw new Error('Write denied'); },
  } });
  assert.equal(game.purchase('line'), true);
  assert.equal(game.getState().coins, 70);
  assert.equal(game.getState().gear.line, 1);
  assert.equal(game.getState().saveUnavailable, true);
  assert.equal(game.getState().persistenceAvailable, false);
  assert.equal(disk.raw, before);
});
