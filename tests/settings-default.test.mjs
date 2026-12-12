import test from 'node:test';
import assert from 'node:assert/strict';
import { readReducedMotionSetting, SETTINGS_KEY } from '../src/save.js';

function read(raw, prefersReducedMotion) {
  return readReducedMotionSetting({
    storage: { getItem(key) {
      assert.equal(key, 'stillwater.settings.v1');
      assert.equal(key, SETTINGS_KEY);
      return raw;
    } },
    prefersReducedMotion,
  });
}

for (const prefers of [false, true]) {
  test('first visit uses the OS motion preference: ' + prefers, () => {
    const first = read(null, () => prefers);
    assert.deepEqual(first, { reducedMotion: prefers, needsSave: true });
    // Once the initial default is saved through the settings callback, an
    // OS change on a later visit must not change it.
    const saved = JSON.stringify({ reducedMotion: first.reducedMotion });
    assert.deepEqual(read(saved, () => !prefers), {
      reducedMotion: prefers, needsSave: false,
    });
  });
}

for (const choice of [false, true]) {
  test('returning player keeps their saved choice: ' + choice, () => {
    const saved = JSON.stringify({ sound: false, reducedMotion: choice });
    let queries = 0;
    assert.deepEqual(read(saved, () => { queries++; return !choice; }), {
      reducedMotion: choice, needsSave: false,
    });
    assert.equal(queries, 0, 'saved settings must not consult the OS default');
  });
}

for (const legacy of [{}, { sound: false, quality: 'low' }]) {
  test('legacy settings keep the original motion default: ' + JSON.stringify(legacy), () => {
    for (const prefers of [false, true]) {
      assert.deepEqual(read(JSON.stringify(legacy), () => prefers), {
        reducedMotion: false, needsSave: true,
      });
    }
  });
}

test('unreadable settings use a session default without requesting a startup write', () => {
  assert.deepEqual(read('{', () => true), { reducedMotion: true, needsSave: false });
  assert.deepEqual(readReducedMotionSetting({
    storage: { getItem() { throw new Error('Storage blocked'); } },
    prefersReducedMotion: () => true,
  }), { reducedMotion: true, needsSave: false });
});
