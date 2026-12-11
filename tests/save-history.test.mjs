import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFishingGame, SAVE_KEY } from '../src/fishing.js';

// These are the actual v1 writer shapes from the commits in each fixture's
// comment, with representative player data (not normalized by today's loader).
const BASE_FIELDS = [
  'version', 'coins', 'totalCatches', 'released', 'streak', 'bestStreak',
  'collection', 'gear', 'spot',
];
const CASES = [
  ['pre-rig.json', []],
  ['pre-fieldwork.json', ['rig']],
  ['fieldwork-pre-target.json', ['rig', 'fieldwork']],
  ['current.json', ['rig', 'targetFishId', 'fieldwork']],
];

// Pin the legacy defaults independently of normalizeFieldwork/createSaveStore.
// Missing expeditions must not retroactively award coins or invent catch logs.
const EMPTY_FIELDWORK = {
  progress: {
    'pier-regular': 0,
    'first-light': 0,
    'night-watch': 0,
    'casting-study': [],
    'tackle-study': [],
    'spinner-study': 0,
    'steady-hands': 0,
    'four-seasons': [],
    'pinehaven': [],
    'moonfall': [],
    'across-lake': [],
    'rare-finds': [],
    'living-journal': [],
  },
  recent: [],
};

function memoryStorage(initialRaw) {
  let raw = initialRaw;
  const writes = [];
  return {
    get raw() { return raw; },
    writes,
    getItem(key) {
      assert.equal(key, 'stillwater.save.v1');
      return raw;
    },
    setItem(key, value) {
      assert.equal(key, 'stillwater.save.v1');
      assert.equal(typeof value, 'string');
      writes.push(value);
      raw = value;
    },
  };
}

function assertJournal(game, expected) {
  const state = game.getState();
  const { version, ...journal } = expected;
  assert.equal(version, 1);
  for (const [key, value] of Object.entries(journal)) {
    assert.deepEqual(state[key], value, key);
  }
  assert.equal(state.persistenceAvailable, true);
  assert.equal(state.saveUnavailable, false);
}

for (const [filename, addedFields] of CASES) {
  test(`historical save: ${filename} loads and round-trips as current v1`, () => {
    assert.equal(SAVE_KEY, 'stillwater.save.v1');
    const raw = readFileSync(new URL(`./fixtures/saves/${filename}`, import.meta.url), 'utf8');
    const { comment, ...payload } = JSON.parse(raw);
    assert.match(comment, /^[0-9a-f]{40}:/);
    assert.deepEqual(Object.keys(payload).sort(), [...BASE_FIELDS, ...addedFields].sort());
    assert.equal(payload.version, 1);

    // Keep every historical value; supply only fields absent in that writer.
    // The comment is fixture metadata, not part of the game's save schema.
    const expected = {
      ...payload,
      rig: payload.rig ?? 'float',
      targetFishId: payload.targetFishId ?? null,
      fieldwork: payload.fieldwork ?? EMPTY_FIELDWORK,
    };
    const storage = memoryStorage(raw);
    const game = createFishingGame({ storage });

    assertJournal(game, expected);
    assert.equal(storage.raw, raw, 'loading must not rewrite the historical journal');
    assert.equal(storage.writes.length, 0);

    // Travel is a real save point and does not change coins, catches, gear,
    // rig, targets or fieldwork. A same-spot call would not write anything.
    assert.notEqual(expected.spot, 'willow');
    assert.equal(game.setSpot('willow'), true);
    assert.equal(storage.writes.length, 1);
    const travelled = { ...expected, spot: 'willow' };
    assert.deepEqual(JSON.parse(storage.raw), travelled, 'first write must be exactly current v1');
    assertJournal(createFishingGame({ storage }), travelled);
    assert.equal(storage.writes.length, 1, 'reload must not write');

    // Restore the original spot through the same public API, then verify
    // the entire journal, including collection records and recent catches.
    assert.equal(game.setSpot(expected.spot), true);
    assert.equal(storage.writes.length, 2);
    assert.deepEqual(JSON.parse(storage.raw), expected);
    assertJournal(createFishingGame({ storage }), expected);
    assert.equal(storage.writes.length, 2);
  });
}
