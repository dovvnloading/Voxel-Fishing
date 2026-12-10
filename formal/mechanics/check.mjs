/** Exact Lean oracle vs the production JavaScript rules. No npm dependency. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { phaseStep, samePhase, safeLanding, settleFight } from '../../src/fishing-rules.js';
import { lineState } from '../../src/tackle-dynamics.js';
import { frameDelta, advanceFishing, createFrameClock } from '../../src/timing.js';

const dir = fileURLToPath(new URL('.', import.meta.url));
const run = spawnSync('lake', ['env', 'lean', '--run', 'Conformance.lean'], {
  cwd: dir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});
if (run.error) throw run.error;
assert.equal(run.status, 0, run.stderr + run.stdout);
const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected)),
    `${label}: ${actual} != ${expected}`);
const counts = new Map();
const clock = createFrameClock();
for (const line of run.stdout.trim().split('\n')) {
  const [kind, ...args] = JSON.parse(line);
  counts.set(kind, (counts.get(kind) ?? 0) + 1);
  switch (kind) {
    case 'phase': {
      const [phase, event, expected] = args;
      assert.equal(phaseStep(phase, event), expected, `${phase}/${event}`);
      break;
    }
    case 'generation': {
      const [captured, current, expected] = args;
      assert.equal(samePhase(captured, current), expected);
      break;
    }
    case 'fight': {
      const [move, t, p, tutorial, trophy, finalRun, finalSurge,
        holding, broken, lost, safe, progress, outcome] = args;
      const f = { move, tension: t / 1000, progress: p / 1000, tutorial, trophy, finalRun, finalSurge };
      assert.equal(safeLanding(f), safe, JSON.stringify(args));
      assert.deepEqual(settleFight(f, holding, broken, lost), { progress: progress / 1000, outcome },
        JSON.stringify(args));
      break;
    }
    case 'line': {
      const [path, tension, gear, extensionUnits, slackUnits] = args;
      const result = lineState(path / 1000, tension / 1000, gear);
      const extension = extensionUnits / 900 / 1000;
      const slack = slackUnits / 60000 / 1000;
      near(result.extension, extension, 'extension');
      near(result.slack, slack, 'slack');
      near(result.length, path / 1000 - extension + slack, 'deployed length');
      assert.ok(result.extension === 0 || result.slack === 0);
      assert.ok(result.length > 0);
      break;
    }
    case 'frame': {
      const [raw, elapsed, steps] = args;
      const seconds = raw / 240000;
      near(frameDelta(seconds), elapsed / 240000, 'frame duration');
      const updates = [];
      near(advanceFishing({ update: dt => updates.push(dt) }, seconds), elapsed / 240000, 'advance');
      near(updates.reduce((sum, dt) => sum + dt, 0), elapsed / 240000, 'conservation');
      assert.ok(updates.every(dt => dt > 0 && dt <= 1 / 60));
      // An exact multiple represented in binary can require one extra step
      // to honor the strict safety bound. Non-boundary cases must match exactly.
      assert.ok(updates.length === steps ||
        (elapsed % 4000 === 0 && updates.length === steps + 1 && steps > 0),
        `substeps: ${raw}: got ${updates.length}, expected ${steps}`);
      assert.ok(updates.length <= 15);
      break;
    }
    case 'clock': {
      const [now, visible, elapsed] = args;
      near(clock.sample(now, visible), elapsed / 240000, 'clock');
      break;
    }
    default: assert.fail(`unknown oracle row: ${kind}`);
  }
}
assert.deepEqual(Object.fromEntries(counts), {
  phase: 77, generation: 25, fight: 32256, line: 275, frame: 581, clock: 13,
});
const total = [...counts.values()].reduce((a, b) => a + b, 0);
console.log(`Mechanics conformance: ${total} cases (${[...counts].map(([k, n]) => `${k}: ${n}`).join(', ')}).`);
