import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPanelLoader } from '../src/ui/panel-loader.js';

test('first click shares an in-flight prefetch, then opens from a synchronous cache', async () => {
  let calls = 0;
  let finish;
  const render = () => 'journal';
  const loader = createPanelLoader({
    journal: () => { calls++; return new Promise(resolve => { finish = resolve; }); },
  });
  assert.equal(loader.get('journal'), undefined);
  const prefetch = loader.prefetch();
  const first = loader.load('journal');
  assert.equal(loader.load('journal'), first);
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(loader.get('journal'), undefined);
  finish(render);
  assert.equal(await first, render);
  await prefetch;
  assert.equal(loader.get('journal'), render);
  assert.equal(await loader.load('journal'), render);
  assert.equal(calls, 1);
});

test('a failed background import does not prevent other panels loading or a later retry', async () => {
  let calls = 0;
  const render = () => 'settings';
  const loader = createPanelLoader({
    journal: () => Promise.resolve(() => 'journal'),
    settings: () => ++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(render),
  });
  const results = await loader.prefetch();
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected']);
  assert.equal(loader.get('journal')(), 'journal');
  assert.equal(loader.get('settings'), undefined);
  assert.equal(await loader.load('settings'), render);
  assert.equal(loader.get('settings'), render);
});

test('prefetched panel builders preserve the existing panel content fixtures', async () => {
  const loader = createPanelLoader();
  const fixtures = JSON.parse(readFileSync(new URL('./fixtures/panel-content.json', import.meta.url), 'utf8'));
  const panels = ['journal', 'fieldwork', 'gear', 'places', 'settings', 'environment', 'help'];
  const results = await loader.prefetch();
  assert.equal(results.length, panels.length);
  assert.ok(results.every(result => result.status === 'fulfilled'));
  for (const { name, state, environment, selectedFish, expected } of fixtures) {
    for (const panel of panels) {
      assert.equal(loader.get(panel)(state, environment, selectedFish), expected[panel], name + ': ' + panel);
    }
  }
});
