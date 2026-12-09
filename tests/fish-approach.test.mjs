import test from 'node:test';
import assert from 'node:assert/strict';
import { SHADOW_LENGTH,SHADOW_WIDTH,MASK_WIDTH,MASK_HEIGHT,TAIL_SWING,samplePath,planApproach,planStationary,
  advanceApproachProgress,approachPose,createFishApproach,shadowMask,bendShadow,wakeRibbon,writeWakePositions } from '../src/fish-approach.js';

const target={x:0,z:0},origin={x:-8,z:0},water=()=>-1;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol, a+' != '+b);
const makeTick=()=>{const cue=createFishApproach();return (phase,desired=.4,overrides={})=>
  cue.update({phase,desired,dt:.25,target,origin,groundHeight:water,...overrides});};

test('open water has four varied, curved approaches and a continuous tangent',()=>{
  const plans=[0,1,2,3].map(i=>planApproach(target,origin,water,i));
  assert.equal(plans[0].distance,3.8);
  assert.ok(plans[0].z>0&&plans[1].z<0);
  assert.ok(plans[0].curve!==plans[2].curve);
  for(const plan of plans){
    const first=samplePath(plan,plan.distance),rest=approachPose(plan,1).distance;
    const end=samplePath(plan,rest),mid=samplePath(plan,(rest+plan.distance)/2);
    near(first.tx,plan.x);near(first.tz,plan.z);near(end.tx,plan.x);near(end.tz,plan.z);
    assert.ok(Math.abs(mid.x*plan.z-mid.z*plan.x)>.3);
    for(let d=rest+.02;d<plan.distance-.02;d+=.07){
      const p=samplePath(plan,d),a=samplePath(plan,d-.0001),b=samplePath(plan,d+.0001);
      const len=Math.hypot(b.x-a.x,b.z-a.z);
      near(p.tx,(b.x-a.x)/len,1e-6);near(p.tz,(b.z-a.z)/len,1e-6);
    }
  }
});

test('shore corridors include bent tail, full wake and narrow-water fallback',()=>{
  const bank=(x,z)=>z>1.1?1:-1;
  const plan=planApproach(target,origin,bank);
  assert.ok(plan&&plan.z<0);
  const rest=approachPose(plan,1).distance;
  const wake=wakeRibbon();
  for(let d=rest;d<=plan.distance;d+=.04){
    const p=samplePath(plan,d);
    for(const a of [-SHADOW_LENGTH/2,0,SHADOW_LENGTH/2])
      for(const b of [-SHADOW_WIDTH/2-TAIL_SWING,0,SHADOW_WIDTH/2+TAIL_SWING])
        assert.ok(bank(p.x+p.tx*a-p.tz*b,p.z+p.tz*a+p.tx*b)<0);
    writeWakePositions(wake.positions,plan,d);
    for(let k=0;k<wake.positions.length;k+=3)assert.ok(bank(wake.positions[k],wake.positions[k+2])<0);
  }
  const pool=r=>(x,z)=>Math.hypot(x,z)<r?-1:1;
  assert.equal(planApproach(target,origin,pool(3.6)).distance,1.1);
  assert.equal(planApproach(target,origin,pool(.85)),null);
  assert.ok(planStationary(target,origin,pool(.85)).scale<1);
  assert.equal(planStationary(target,origin,pool(.50)),null);
  assert.equal(planApproach(target,origin,()=>NaN),null);
  assert.equal(planApproach({x:NaN,z:0},origin,water),null);
});

test('glide reveals, slows, settles and extinguishes its trail',()=>{
  const plan=planApproach(target,origin,water);
  const start=approachPose(plan,0),mid=approachPose(plan,.39),rest=approachPose(plan,1);
  assert.equal(start.shadow,0);assert.equal(start.wake,0);
  assert.ok(mid.wake>.5&&mid.shadow>.5&&mid.distance<plan.distance);
  assert.ok(approachPose(plan,.52).distance<1.1);
  near(rest.distance,.86);assert.equal(rest.shadow,1);assert.equal(rest.wake,0);assert.equal(rest.swim,0);
  let prev=start.distance;
  for(let i=0;i<=100;i++){
    const p=approachPose(plan,i/100);
    assert.ok(p.distance<=prev+1e-10);
    for(const v of [p.shadow,p.wake,p.swim])assert.ok(v>=0&&v<=1);
    prev=p.distance;
  }
  assert.equal(approachPose(null,.5),null);
});

test('spinner timing is smoothed, cannot rewind and respects slow frame cap',()=>{
  const a=advanceApproachProgress(.35,.59,.016);
  assert.ok(a>.35&&a<.39);
  assert.equal(advanceApproachProgress(a,.25,.016),a);
  let p=a;for(let i=0;i<60;i++)p=advanceApproachProgress(p,.59,1/60);
  near(p,.59);
  assert.equal(advanceApproachProgress(p,1,NaN),p);
  assert.ok(advanceApproachProgress(p,1,10)<=p+.45+1e-10);
});

test('visible late approach finishes smoothly while the bite cue stays immediate',()=>{
  const tick=makeTick(),before=tick('waiting',.4);
  const bite=tick('bite',0,{dt:0});
  near(before.distance,bite.distance);
  assert.equal(bite.shadow,1);assert.equal(bite.wake,0);
  const later=tick('bite',0,{dt:.15}),end=tick('bite',0,{dt:.15});
  assert.ok(later.distance<bite.distance&&later.distance>=end.distance);
  near(end.distance,.86);
  const fresh=makeTick()('bite',0);
  near(fresh.distance,.86);assert.equal(fresh.shadow,1);
});

test('pause freezes progress, path position and tail exactly',()=>{
  const tick=makeTick(),before=tick('waiting',.4);
  for(let i=0;i<20;i++)assert.deepEqual(tick('waiting',.9,{paused:true}),before);
  assert.ok(tick('waiting',.9).progress>before.progress);
});

test('reduced motion is latched for the cast and cannot reverse the fish',()=>{
  const tick=makeTick();
  const moving=tick('waiting',.4);
  assert.ok(moving.wake>0&&moving.tailSwing>0);
  const stationary=tick('waiting',.7,{reducedMotion:true,paused:true});
  assert.equal(stationary.mode,'stationary');assert.equal(stationary.wake,0);assert.equal(stationary.tailSwing,0);assert.equal(stationary.shadow,0);
  const resumed=tick('waiting',.8,{reducedMotion:false});
  assert.equal(resumed.mode,'stationary');near(stationary.x,resumed.x);near(stationary.z,resumed.z);
  assert.equal(tick('bite').shadow,1);
  assert.equal(tick('casting'),null);
  assert.equal(tick('waiting').mode,'glide');
});

test('lifecycle resets on hook, cancel, land, escape and target change',()=>{
  const tick=makeTick();
  assert.equal(tick('idle'),null);
  assert.equal(tick('casting'),null);
  const first=tick('waiting');
  assert.ok(first.shadow>0&&first.wake>0&&first.z>0);
  for(const phase of ['reeling','caught','idle','escaped'])assert.equal(tick(phase),null);
  const next=tick('waiting');assert.ok(next.z<0);
  assert.equal(tick('waiting',.4,{target:{x:100,z:100},groundHeight:()=>1}),null);
});

test('frame rates converge on the same visual arrival',()=>{
  for(const fps of [4,10,60,240]){
    const tick=makeTick();let pose;
    for(let i=1;i<=fps*4;i++)pose=tick('waiting',i/(fps*4),{dt:1/fps});
    near(pose.distance,.86);assert.equal(pose.wake,0);assert.equal(pose.tailSwing,0);
  }
});

test('alpha plate has transparent borders, soft fins, a dense body and forked tail',()=>{
  const bytes=shadowMask(),w=MASK_WIDTH,h=MASK_HEIGHT,alpha=(x,y)=>bytes[(y*w+x)*4+3];
  assert.equal(bytes.length,w*h*4);
  for(let i=0;i<w;i++){assert.equal(alpha(i,0),0);assert.equal(alpha(i,h-1),0);}
  for(let j=0;j<h;j++){assert.equal(alpha(0,j),0);assert.equal(alpha(w-1,j),0);}
  assert.ok(alpha(48,32)>240&&alpha(48,48)>0&&alpha(48,48)<255);
  assert.ok(alpha(118,32)<alpha(118,20));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)assert.equal(alpha(x,y),alpha(x,h-1-y));
});

test('tail deformation is bounded, preserves the nose and is reversible without drift',()=>{
  const rest=new Float32Array([-SHADOW_LENGTH/2,0,0,0,0,.1,SHADOW_LENGTH/2,0,.1]);
  const out=rest.slice();
  bendShadow(out,rest,1,TAIL_SWING);
  near(out[2],rest[2]);assert.ok(Math.abs(out[8]-rest[8])<=TAIL_SWING+1e-6);
  const first=out.slice();
  bendShadow(out,rest,3,TAIL_SWING);bendShadow(out,rest,1,TAIL_SWING);
  assert.deepEqual(out,first);
  bendShadow(out,rest,2,0);assert.deepEqual(out,rest);
});

test('wake follows the curved trail with feathered edges and valid geometry',()=>{
  const {positions,colors,indices}=wakeRibbon();
  const n=positions.length/3,half=n/2;
  assert.equal(n,90);assert.equal(indices.length,336);
  assert.equal(colors.length/4,n);
  for(const index of indices)assert.ok(index>=0&&index<n);
  for(let i=0;i<n;i++)if(i%3!==1)assert.equal(colors[i*4+3],0);
  for(const i of [1,half-2,half+1,n-2])assert.equal(colors[i*4+3],0);
  const plan=planApproach(target,origin,water);
  writeWakePositions(positions,plan,1.6);
  assert.ok(positions.every(Number.isFinite));
  const first=positions.slice();
  writeWakePositions(positions,{...plan,curve:0},1.6);
  assert.ok(first.some((v,i)=>Math.abs(v-positions[i])>.1));
  writeWakePositions(positions,plan,1.6);
  assert.deepEqual(first,positions);
});
