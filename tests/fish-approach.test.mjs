import test from 'node:test';
import assert from 'node:assert/strict';
import { planApproach, advanceApproachProgress, approachPose, wakeRibbon } from '../src/fish-approach.js';

const target = {x:0,z:0}, origin = {x:-8,z:0};
const water = () => -1;

test('open-water approaches alternate sides and point their nose toward the float', () => {
  const a = planApproach(target, origin, water, 0);
  const b = planApproach(target, origin, water, 1);
  assert.equal(a.distance, 2.8);
  assert.ok(a.z > 0 && b.z < 0);
  assert.ok(Math.abs(a.x - b.x) < 1e-10);
  assert.ok(Math.abs(Math.cos(a.heading) - a.x) < 1e-10);
  assert.ok(Math.abs(Math.sin(a.heading) + a.z) < 1e-10);
});

test('the full wake corridor avoids land, with shorter and absent approaches as fallbacks', () => {
  const bank = (x,z) => z > .7 ? 1 : -1;
  const a = planApproach(target, origin, bank);
  assert.ok(a && a.z < 0);
  const pool = (x,z) => Math.hypot(x,z) < 2.7 ? -1 : 1;
  const b = planApproach(target, origin, pool);
  assert.equal(b.distance, 1.1);
  assert.equal(planApproach(target, origin, () => 1), null);
  assert.equal(planApproach(target, origin, () => NaN), null);
  assert.equal(planApproach({x:NaN,z:0}, origin, water), null);
  assert.equal(approachPose(null, .8), null);
});

test('the encounter starts quietly, reaches the nibble, and settles at the bite', () => {
  const plan = planApproach(target, origin, water);
  const initial = approachPose(plan, 0);
  assert.equal(initial.shadow, 0);
  assert.equal(initial.wake, 0);
  const glide = approachPose(plan, .39);
  assert.ok(glide.shadow > .5 && glide.wake > .5);
  assert.ok(glide.distance < plan.distance);
  const nibble = approachPose(plan, .52);
  assert.ok(nibble.distance < 1);
  assert.ok(nibble.shadow > 0);
  const bite = approachPose(plan, 1, {biting:true});
  assert.ok(Math.abs(bite.distance - .42) < 1e-10);
  assert.equal(bite.shadow, 1);
  assert.equal(bite.wake, 0);
  // A slow renderer or an abrupt state transition cannot hide a live bite.
  assert.equal(approachPose(plan, 0, {biting:true}).shadow, 1);
  assert.equal(approachPose(plan, 0, {biting:true}).distance, bite.distance);
  assert.equal(approachPose(plan, 0, {biting:true}).wake, 0);
  let previous = initial.distance;
  for(let i=0;i<=100;i++){
    const pose = approachPose(plan, i/100);
    assert.ok(pose.distance <= previous + 1e-10);
    assert.ok(pose.shadow >= 0 && pose.shadow <= 1);
    assert.ok(pose.wake >= 0 && pose.wake <= 1);
    previous = pose.distance;
  }
});

test('a spinner twitch advances the visual clock smoothly and cannot rewind it', () => {
  let p = .35;
  const jump = advanceApproachProgress(p, .59, .016);
  assert.ok(jump > p && jump < .39);
  assert.equal(advanceApproachProgress(jump, .25, .016), jump);
  p = jump;
  for(let i=0;i<60;i++)p = advanceApproachProgress(p, .59, 1/60);
  assert.ok(Math.abs(p - .59) < 1e-10);
  assert.equal(advanceApproachProgress(p, 1, 0), p);
  assert.equal(advanceApproachProgress(p, 1, NaN), p);
  assert.ok(advanceApproachProgress(p, 1, 10) <= p + .18 + 1e-10);
});

test('reduced motion preserves a stationary silhouette without a traveling wake', () => {
  const plan = planApproach(target, origin, water);
  const first = approachPose(plan, .2, {reducedMotion:true});
  const last = approachPose(plan, 1, {reducedMotion:true,biting:true});
  assert.equal(first.distance, last.distance);
  assert.equal(first.shadow, 0);
  assert.equal(last.shadow, 1);
  for(let i=0;i<=100;i++){
    const pose = approachPose(plan, i/100, {reducedMotion:true});
    assert.equal(pose.distance, last.distance);
    assert.equal(pose.wake, 0);
  }
});

test('the mirrored wake has bounded geometry and transparent tips', () => {
  const {positions,colors,indices} = wakeRibbon();
  assert.equal(positions.length / 3, 20);
  assert.equal(colors.length / 4, 20);
  assert.equal(indices.length, 48);
  for(const index of indices)assert.ok(index >= 0 && index < 20);
  for(let i=0;i<10;i++){
    assert.equal(positions[i*3],positions[(i+10)*3]);
    assert.equal(positions[i*3+2],-positions[(i+10)*3+2]);
    assert.equal(colors[i*4+3],colors[(i+10)*4+3]);
  }
  for(const i of [0,1,8,9,10,11,18,19])assert.equal(colors[i*4+3],0);
});
