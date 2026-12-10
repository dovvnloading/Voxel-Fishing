import test from 'node:test';
import assert from 'node:assert/strict';
import { FISH, SAVE_KEY, createFishingGame } from '../src/fishing.js';
import { createFight, stepFight, fightSnapshot } from '../src/fight.js';
import { createTackleDynamics, moveTackle, finishTackle } from '../src/tackle-dynamics.js';
import { resolveFightPosition, clearWaterPath } from '../src/water-detail.js';
const make=(id='bluegill',catches=12)=>createFight({
  fish:FISH.find(f=>f.id===id),size:.5,gear:{rod:0,line:0,lure:0},catches,rating:'clean',random:()=>.5,distance:14,
});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);

test('recovery cannot bypass unsafe landing: preserve the original full-game regression',()=>{
  const raw=JSON.stringify({version:1,totalCatches:12,coins:1000,spot:'willow',gear:{rod:0,line:0,lure:0}});
  const g=createFishingGame({storage:{getItem:key=>key===SAVE_KEY?raw:null,setItem(){}},random:()=>.5});
  g.cast();for(let i=0;i<300&&g.getState().phase!=='bite';i++)g.update(.05);
  assert.equal(g.getState().phase,'bite');g.setReeling(true);
  for(let i=0;i<60;i++)g.update(.05);
  g.setReeling(false);for(let i=0;i<20;i++)g.update(.05);
  g.setReeling(true);
  for(let i=0;i<800&&g.getState().phase==='reeling';i++)g.update(.05);
  assert.equal(g.getState().phase,'escaped');assert.equal(g.getState().escapeReason,'tension');
  assert.equal(g.getState().coins,1000);assert.equal(g.getState().totalCatches,12);
});

test('bank finish requires safe tension and a deliberate reel after a run',()=>{
  const f=make();
  Object.assign(f,{progress:.999,tension:.82,move:'recover',remaining:2,duration:2,recoveryBoost:1});
  stepFight(f,.05,true);
  assert.equal(f.outcome,null);assert.ok(f.progress<=.99);assert.equal(fightSnapshot(f).landingReady,false);
  for(let i=0;i<12;i++)stepFight(f,.05,false);
  assert.equal(f.outcome,null);assert.ok(fightSnapshot(f).landingReady);
  for(let i=0;i<20&&!f.outcome;i++)stepFight(f,.05,true);
  assert.equal(f.outcome,'land');
  const running=make();
  Object.assign(running,{progress:.999,tension:.3,move:'run',attack:'shake',remaining:1,duration:1});
  stepFight(running,.05,true);assert.equal(running.outcome,null);
});

test('event details are captured at the transition rather than taken from a later move',()=>{
  const f=make('heart-of-the-lake');
  Object.assign(f,{move:'run',attack:'dive',remaining:.01,duration:1,progress:.83,tension:.3,
    finalRun:false,readTime:.5,readCorrect:.5});
  const details=[],events=stepFight(f,.05,false,details);
  assert.deepEqual(events,['recover','final']);
  assert.equal(details[0].attack,'dive');assert.ok(details[0].recoveryBoost>0);
  assert.equal(details[0].finalSurge,false);assert.equal(details[1].finalSurge,true);
  assert.equal(details[1].recoveryBoost,0);
});

test('slack is excess deployed line, not positive extension; angles freeze without rotation',()=>{
  const t=createTackleDynamics(14,.2,.04,0);
  assert.ok(t.slack>0);assert.equal(t.extension,0);assert.ok(t.lineLength>t.pathLength);
  near(t.pathLength-t.lineLength,t.extension-t.slack);
  moveTackle(t,.05,{sway:0,depth:0,progress:.2,tension:.04,line:0,tutorial:false});
  finishTackle(t,.05,{progress:.2,tension:.04,pull:1,line:0,holding:false,running:true});
  assert.equal(t.dragRate,0);assert.equal(t.reelAngle,0);assert.equal(t.dragAngle,0);
  moveTackle(t,.05,{sway:0,depth:0,progress:.2,tension:.04,line:0,tutorial:false});
  finishTackle(t,.05,{progress:.21,tension:.4,pull:1,line:0,holding:true,running:false});
  assert.ok(t.extension>0&&t.slack===0&&t.reelAngle>0);
  near(t.pathLength-t.lineLength,t.extension);
});

test('bank projection stays on the same connected water segment',()=>{
  const terrain=(x,z)=>x>3&&x<4.2?1:-4;
  const origin={x:0,z:0},target={x:12,z:0},previous={x:8,z:0};
  const p=resolveFightPosition(terrain,origin,target,previous,1,0);
  assert.ok(p.x>=4.2);assert.ok(clearWaterPath(terrain,previous.x,previous.z,p.x,p.z));
  const again=resolveFightPosition(terrain,origin,target,p,1,0);
  near(p.x,again.x);
});
