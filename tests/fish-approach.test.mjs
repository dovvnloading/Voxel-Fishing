import test from 'node:test';
import assert from 'node:assert/strict';
import { planApproach, planStationary, advanceApproachProgress, approachPose, createFishApproach, shadowMask, wakeRibbon } from '../src/fish-approach.js';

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
  const bank = (x,z) => z > .9 ? 1 : -1;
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
  assert.ok(Math.abs(bite.distance - .44) < 1e-10);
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
  assert.ok(advanceApproachProgress(p, 1, 10) <= p + .45 + 1e-10);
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

test('the wake fades across its width as well as at the transparent tips', () => {
  const {positions,colors,indices}=wakeRibbon();
  assert.equal(positions.length/3,30);
  assert.equal(colors.length/4,30);
  assert.equal(indices.length,96);
  for(const index of indices)assert.ok(index>=0&&index<30);
  for(let i=0;i<15;i++){
    assert.equal(positions[i*3],positions[(i+15)*3]);
    assert.equal(positions[i*3+2],-positions[(i+15)*3+2]);
    assert.equal(colors[i*4+3],colors[(i+15)*4+3]);
  }
  for(let i=0;i<30;i++)if(i%3!==1)assert.equal(colors[i*4+3],0);
  for(const i of [1,13,16,28])assert.equal(colors[i*4+3],0);
  assert.ok(colors[4*4+3]>.9);
});

test('a confined cast can use a smaller stationary cue, never a wake on land', () => {
  const pool=(x,z)=>Math.hypot(x,z)<.68?-1:1;
  assert.equal(planApproach(target,origin,pool),null);
  const a=planStationary(target,origin,pool);
  assert.ok(a&&a.scale<1&&a.mode==='stationary');
  assert.equal(approachPose(a,.5).wake,0);
  assert.equal(approachPose(a,1,{biting:true}).shadow,1);
  assert.equal(planStationary(target,origin,()=>1),null);
});

test('the procedural silhouette has a soft edge and a translucent forked tail', () => {
  const bytes=shadowMask(),w=64,h=32,alpha=(x,y)=>bytes[(y*w+x)*4+3];
  assert.equal(bytes.length,w*h*4);
  for(let i=0;i<w;i++){assert.equal(alpha(i,0),0);assert.equal(alpha(i,h-1),0);}
  for(let j=0;j<h;j++){assert.equal(alpha(0,j),0);assert.equal(alpha(w-1,j),0);}
  assert.ok(alpha(24,16)>240);
  assert.ok(alpha(24,26)>0&&alpha(24,26)<255);
  assert.ok(alpha(59,16)<alpha(59,10),'tail fork should be less opaque along its center');
  assert.ok(bytes.some((value,i)=>i%4===3&&value>0&&value<255));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)assert.equal(alpha(x,y),alpha(x,h-1-y));
});

test('encounter lifecycle clears on cancel, hook, landing, escape and spot changes', () => {
  const cue=createFishApproach();
  const tick=(phase,desired=.4,overrides={})=>cue.update({phase,desired,dt:.25,target,origin,groundHeight:water,...overrides});
  assert.equal(tick('idle'),null);
  assert.equal(tick('casting'),null);
  const first=tick('waiting');
  assert.ok(first.wake>0&&first.shadow>0&&first.z>0);
  assert.equal(tick('idle'),null);
  assert.equal(tick('casting'),null);
  const second=tick('waiting');
  assert.ok(second.z<0&&second.wake>0);
  assert.equal(tick('bite').wake,0);
  for(const phase of ['reeling','caught','idle','escaped'])assert.equal(tick(phase),null);
  const directBite=tick('bite',0);
  assert.equal(directBite.shadow,1);
  assert.equal(directBite.progress,1);
  const moved=tick('waiting',.4,{target:{x:100,z:100},groundHeight:()=>1});
  assert.equal(moved,null);
});

test('normal and slow visible frames converge; reduced motion can be toggled safely', () => {
  for(const fps of [4,10,60,240]){
    const cue=createFishApproach();
    let pose;
    for(let i=1;i<=fps*4;i++){
      pose=cue.update({phase:'waiting',desired:i/(fps*4),dt:1/fps,target,origin,groundHeight:water});
    }
    assert.ok(Math.abs(pose.distance-.44)<1e-10&&pose.wake===0);
  }
  const cue=createFishApproach(),tick=(desired,reducedMotion)=>cue.update({
    phase:'waiting',desired,dt:.25,target,origin,groundHeight:water,reducedMotion,
  });
  const a=tick(.45,true),b=tick(.7,true);
  assert.equal(a.x,b.x);assert.equal(a.z,b.z);assert.equal(b.wake,0);
  const normal=tick(.7,false);
  assert.ok(normal.distance>=b.distance);
  assert.equal(normal.mode,'glide');
});
