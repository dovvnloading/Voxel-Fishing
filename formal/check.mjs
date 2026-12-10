// Differential conformance for the Lean fieldwork model and production JS.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FISH } from '../src/fishing.js';
import { expeditionSummary, normalizeFieldwork, recordFieldCatch } from '../src/fieldwork.js';

const project = fileURLToPath(new URL('./', import.meta.url));
const rigs = ['float', 'spinner', 'bottom'];
const zones = ['near', 'mid', 'far'];
const projectEntry = ({ fishId, spot, season, period, rig, zone }) =>
  ({ fishId, spot, season, period, rig, zone });

// Construct valid inputs independently from the model, using the actual fish catalog.
function landed(fish, spot, season, period, rig, zone, flags = {}) {
  const raw = {
    fishId: fish.id, spot, season, period, rig, zone,
    weight: fish.weight[0], length: fish.length[0],
    rarity: 'untrusted', lureWorked: false, hookRating: 'clean',
    cleanFight: true, experienced: true, ...flags,
  };
  return {
    raw,
    model: {
      entry: { ...projectEntry(raw), zone: zones.includes(raw.zone) ? raw.zone : null },
      rarity: fish.rarity, lureWorked: raw.lureWorked === true,
      hookRating: raw.hookRating, cleanFight: raw.cleanFight === true,
      experienced: raw.experienced === true,
    },
  };
}

const fish = FISH.find(item => item.id === 'reed-minnow');
const catchAt = (rig, zone, flags) =>
  landed(fish, 'willow', 'summer', 'day', rig, zone, flags);
const first = catchAt('float', 'near');
const invalid = raw => ({ raw, model: null });

const edges = [
  invalid({ ...first.raw, fishId: 'not-a-fish' }),
  first,
  invalid({ ...first.raw, spot: 'not-a-spot' }),
  invalid({ ...first.raw, rig: 'not-a-rig' }),
  invalid({ ...first.raw, length: NaN }),
  catchAt('spinner', 'invalid', { lureWorked: 'yes', cleanFight: 1, experienced: 'yes' }),
  catchAt('spinner', 'mid', { lureWorked: true, hookRating: 'late' }),
  catchAt('spinner', 'mid', { lureWorked: true }),
  catchAt('bottom', 'far'),
  first, first, first, first, first, first, first, first, first, first, first, first,
  invalid({ ...first.raw, period: 'not-a-period' }),
];

// Cover every authored valid habitat and time combination, with all rigs/ranges.
// The reversed trace exercises a different order of completion and log eviction.
const all = [];
for (const species of FISH)
  for (const spot of species.spots)
    for (const season of species.seasons)
      for (const period of species.periods)
        for (let i = 0; i < rigs.length; i++)
          all.push(landed(species, spot, season, period, rigs[i], zones[i],
            { lureWorked: rigs[i] === 'spinner' }));

const traces = [edges, all, [...all].reverse()];
const input = JSON.stringify(traces.map(trace => trace.map(event => event.model))) + '\n';
const execution = spawnSync('lake', ['env', 'lean', '--run', 'Conformance.lean'], {
  cwd: project, input, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
});
if (execution.error) throw execution.error;
assert.equal(execution.status, 0, execution.stderr || execution.stdout);
const rows = execution.stdout.trim().split('\n').map(line => JSON.parse(line));
const metadata = expeditionSummary(normalizeFieldwork(null, FISH))
  .map(({ id, target, reward }) => ({ id, target, reward }));
assert.deepEqual(rows.shift(), metadata, 'authored goal metadata');
assert.equal(metadata.length, 13);

let index = 0;
for (const [traceIndex, trace] of traces.entries()) {
  let state = normalizeFieldwork(null, FISH);
  let total = 0;
  const completed = new Set();
  for (const [eventIndex, event] of trace.entries()) {
    const actual = recordFieldCatch(state, event.raw, FISH);
    const context = `trace ${traceIndex}, catch ${eventIndex}`;
    assert.deepEqual(rows[index++], {
      progress: actual.fieldwork.progress,
      recent: actual.fieldwork.recent.map(projectEntry),
      bonus: actual.bonus,
      completed: actual.completed.map(goal => goal.id),
    }, context);
    for (const goal of actual.completed) {
      assert.ok(!completed.has(goal.id), `duplicate payout: ${goal.id} (${context})`);
      completed.add(goal.id);
    }
    total += actual.bonus;
    state = actual.fieldwork;
    // Valid persisted progress must resume without changing the modeled state.
    if (eventIndex % 17 === 0) {
      const restored = normalizeFieldwork(JSON.parse(JSON.stringify(state)), FISH);
      assert.deepEqual(restored, state, `save round trip: ${context}`);
      state = restored;
    }
  }
  if (traceIndex !== 0) {
    assert.equal(completed.size, 13, `all goals completed in trace ${traceIndex}`);
    assert.equal(total, 323, `all rewards paid once in trace ${traceIndex}`);
    assert.equal(state.recent.length, 12);
  }
}
assert.equal(index, rows.length, 'no missing or extra model transitions');
console.log(`Fieldwork conformance: ${index} transitions across ${traces.length} traces.`);
