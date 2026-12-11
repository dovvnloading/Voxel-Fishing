import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY_BUDGET_BYTES, readBundleReport } from '../../scripts/bundle-report.mjs';

// Run against the real production output, after Vite builds it (npm postbuild).
test('production entry stays below the 300 KiB raw budget', () => {
  const { chunks } = readBundleReport();
  const entry = chunks.find(chunk => chunk.entry);
  assert.ok(entry, 'production entry was not emitted');
  assert.ok(entry.raw < ENTRY_BUDGET_BYTES,
    entry.file + ': ' + entry.raw + ' raw bytes; budget is below ' + ENTRY_BUDGET_BYTES);
});

test('panel builders are dynamically imported, outside the initial JS graph', () => {
  const { manifest, chunks } = readBundleReport();
  for (const name of ['journal', 'fieldwork', 'gear', 'places', 'settings', 'environment', 'help']) {
    const panel = manifest['src/ui/' + name + '.js'];
    assert.ok(panel?.isDynamicEntry, name + ' is not a dynamic entry');
    const chunk = chunks.find(chunk => chunk.file === panel.file);
    assert.ok(chunk, name + ' is missing from the report');
    assert.equal(chunk.initial, false, name + ' is part of the first-cast JS graph');
  }
});

test('Three core and addons are distinct initial vendor chunks', () => {
  const { chunks } = readBundleReport();
  const core = chunks.find(chunk => /(?:^|\/)three-core-[^/]+\.js$/.test(chunk.file));
  const addons = chunks.find(chunk => /(?:^|\/)three-addons-[^/]+\.js$/.test(chunk.file));
  assert.ok(core?.initial && !core.entry, 'Three core must be a separate initial vendor chunk');
  assert.ok(addons?.initial && !addons.entry, 'Three addons must be a separate initial vendor chunk');
  assert.notEqual(core.file, addons.file);
});
