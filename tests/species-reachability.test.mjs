import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { FISH, SPOTS, availableFish, createFishingGame, fishingForecast } from '../src/fishing.js';
import { CAST_RANGES, RIGS, planCastTargets, preferredRig, rigWeight } from '../src/angling.js';
import { castZone, getFightProfile, habitatWeight } from '../src/fight.js';
import { buildWorld } from '../src/world.js';

// The journal reveals these same fields and helpers (ui.js). Seasons and
// periods are not exported separately, so derive the domain from the catalog.
const seasons = [...new Set(FISH.flatMap(fish => fish.seasons))];
const periods = [...new Set(FISH.flatMap(fish => fish.periods))];
const defaultRig = RIGS[0].id;

function close(actual, expected, context) {
  assert.ok(Math.abs(actual - expected) < 1e-10,
    `${context}: expected ${expected}, got ${actual}`);
}

// Advance the actual game, not a fabricated save with impossible discoveries.
function landNext(game, target) {
  assert.ok(game.cast({ distance: target.distance }));
  for (let i = 0; i < 800 && game.getState().phase !== 'bite'; i++) game.update(.05);
  assert.equal(game.getState().phase, 'bite');
  assert.ok(game.setReeling(true));
  let rest = false;
  for (let i = 0; i < 1200 && game.getState().phase === 'reeling'; i++) {
    const { tension } = game.getState();
    if (tension > .68) rest = true;
    if (tension < .24) rest = false;
    game.setReeling(!rest);
    game.update(.05);
  }
  assert.equal(game.getState().phase, 'caught');
  assert.ok(game.keepCatch());
}

test('journal range and rig hints identify positive maximum selection weights for all species', () => {
  assert.equal(FISH.length, 23);
  assert.equal(new Set(FISH.map(fish => fish.id)).size, FISH.length);
  for (const fish of FISH) {
    const zone = getFightProfile(fish.id).preferredZone;
    const rig = preferredRig(fish.id);
    assert.ok(CAST_RANGES.includes(zone), fish.id);
    assert.ok(RIGS.includes(rig), fish.id);
    for (const range of CAST_RANGES) {
      const weight = habitatWeight(fish.id, range);
      assert.ok(Number.isFinite(weight) && weight > 0, `${fish.id}/${range}`);
      assert.ok(weight <= habitatWeight(fish.id, zone), `${fish.id}/${range} beats journal range`);
    }
    for (const tackle of RIGS) {
      const weight = rigWeight(fish.id, tackle.id);
      assert.ok(Number.isFinite(weight) && weight > 0, `${fish.id}/${tackle.id}`);
      assert.ok(weight <= rigWeight(fish.id, rig.id), `${fish.id}/${tackle.id} beats journal rig`);
    }
  }
});

test('all catalog species have a real encounter witness, and every legal pool agrees with the journal', () => {
  // The same terrain and preset planner used by main.js; no invented ranges,
  // distances, or all-water mock. No browser or renderer is needed.
  const world = buildWorld(new Scene(), {});
  const targets = new Map(world.spots.map(spot => [spot.id, planCastTargets(spot, world.groundHeight)]));
  for (const spot of SPOTS) {
    const presets = targets.get(spot.id);
    assert.ok(presets && Object.keys(presets).length, `${spot.name}: no playable cast presets`);
    for (const [zone, target] of Object.entries(presets)) {
      assert.ok(CAST_RANGES.includes(zone));
      assert.equal(castZone(target.distance), zone);
      assert.ok(world.groundHeight(target.x, target.z) < 0, `${spot.id}/${zone}: dry target`);
    }
  }

  // Pin the requested progression contract; use the real unlock data to
  // enumerate stages and the public game API to verify each gate.
  assert.equal(SPOTS.find(spot => spot.name === 'Pinehaven')?.unlock, 5);
  assert.equal(SPOTS.find(spot => spot.name === 'Moonfall Cove')?.unlock, 12);
  const milestones = new Set([0, 1, 2, ...SPOTS.flatMap(spot => [spot.unlock - 1, spot.unlock])]);
  const lastUnlock = Math.max(...SPOTS.map(spot => spot.unlock));
  const start = SPOTS.find(spot => spot.unlock === 0);
  const starter = FISH.find(fish => fish.rarity === 'common' && fish.spots.includes(start.id));
  assert.ok(starter, 'no starter species');
  const starterTarget = targets.get(start.id)[getFightProfile(starter.id).preferredZone]
    ?? Object.values(targets.get(start.id))[0];
  const reached = new Map();
  const preferred = new Set();

  let draw = .05;
  const game = createFishingGame({ storage: null, random: () => draw });

  function audit(totalCatches, spot) {
    const initial = game.getState();
    const rigs = initial.rigUnlocked ? RIGS.map(rig => rig.id) : [defaultRig];
    for (const season of seasons) for (const period of periods) {
      game.setEnvironment({ season, period });
      const state = game.getState();
      assert.equal(state.season, season, 'journal season must be selectable');
      assert.equal(state.period, period, 'journal period must be selectable');
      // Journal location/season/period restrictions are hard filters, unlike
      // range and tackle preferences. The first two catches are common-only.
      const journal = FISH.filter(fish => fish.spots.includes(spot.id) &&
        fish.seasons.includes(season) && fish.periods.includes(period));
      const options = { ...state, zone: null, rig: defaultRig };
      assert.deepEqual(availableFish(options), journal);
      const eligible = journal.filter(fish => state.rigUnlocked || fish.rarity === 'common');
      assert.ok(eligible.length, `${spot.id}/${season}/${period}: empty pool`);
      const neutral = fishingForecast(options).entries;
      assert.deepEqual(neutral.map(entry => entry.fish), eligible);

      for (const [zone, target] of Object.entries(targets.get(spot.id))) for (const rig of rigs) {
        const context = `${totalCatches} catches / ${spot.id}/${season}/${period}/${zone}/${rig}`;
        if (state.rigUnlocked) assert.ok(game.setRig(rig), context);
        const forecast = fishingForecast({ ...options, zone, rig }).entries;
        assert.deepEqual(forecast.map(entry => entry.fish), eligible, context);

        // Compare normalized probabilities, not raw probabilities across
        // rigs: a preference also changes the weights of competing fish.
        const expected = neutral.map(({ fish, probability }) => probability *
          (state.rigUnlocked ? habitatWeight(fish.id, zone) *
            rigWeight(fish.id, rig) / rigWeight(fish.id, defaultRig) : 1));
        const sum = expected.reduce((a, b) => a + b, 0);
        let lower = 0;
        for (const [i, entry] of forecast.entries()) {
          const { fish, probability } = entry;
          assert.ok(Number.isFinite(probability) && probability > 0, `${context}/${fish.id}`);
          close(probability, expected[i] / sum, `${context}/${fish.id}`);

          // A midpoint in each weighted interval proves a real cast can
          // select that species, even if it is legendary. No random sampling.
          draw = lower + probability / 2;
          assert.ok(game.cast({ distance: target.distance }), context);
          const cast = game.getState();
          assert.equal(cast.castZone, zone, context);
          assert.equal(cast.activeRig, rig, context);
          assert.equal(cast.fish?.id, fish.id, `${context}/${fish.id}: forecast disagrees with cast`);
          assert.ok(game.cancelCast(), context);
          lower += probability;
          if (!reached.has(fish.id)) reached.set(fish.id, context);
          if (state.rigUnlocked && zone === getFightProfile(fish.id).preferredZone &&
              rig === preferredRig(fish.id).id) preferred.add(fish.id);
        }
        close(lower, 1, context);
      }
    }
  }

  for (let catches = 0; catches <= lastUnlock; catches++) {
    assert.equal(game.getState().totalCatches, catches);
    assert.equal(game.getState().rigUnlocked, catches >= 2);
    assert.deepEqual(game.getState().unlockedSpots, SPOTS.filter(spot => spot.unlock <= catches).map(spot => spot.id));
    for (const spot of SPOTS) {
      const unlocked = spot.unlock <= catches;
      assert.equal(game.setSpot(spot.id), unlocked, `${spot.id} at ${catches} catches`);
      if (unlocked && milestones.has(catches)) audit(catches, spot);
    }
    if (catches === lastUnlock) break;

    // Repeated ordinary catches at the starting pier are a legal path to
    // every gate. The audit itself only casts and cancels, never adds catches.
    assert.ok(game.setSpot(start.id));
    game.setEnvironment({ season: starter.seasons[0], period: starter.periods[0] });
    if (game.getState().rigUnlocked) assert.ok(game.setRig(defaultRig));
    draw = .05;
    landNext(game, starterTarget);
  }

  assert.deepEqual(FISH.filter(fish => !reached.has(fish.id)).map(fish => fish.id), [],
    'species with no legal encounter witness');
  assert.deepEqual(FISH.filter(fish => !preferred.has(fish.id)).map(fish => fish.id), [],
    'species whose journal-preferred range and rig are never jointly reachable');
});
