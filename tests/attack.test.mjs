import test from 'node:test';
import assert from 'node:assert/strict';
import { FISH } from '../src/fishing.js';
import { ATTACKS, createFight, stepFight, fightSnapshot, fightMessage } from '../src/fight.js';

const rng=seed=>{let x=seed>>>0;return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/2**32);};
const make=(fish,size=.5,seed=42,gear={rod:0,line:0,lure:0})=>createFight({fish,size,gear,catches:12,rating:'clean',random:rng(seed)});
const byId=id=>FISH.find(f=>f.id===id);
function forceRun(id) {
  const f=make(byId('mirror-carp'));
  Object.assign(f,{move:'run',attack:id,duration:2,remaining:1.5,tension:.45,progress:.4});
  return f;
}
function control(f,resting) {
  const shaking=f.move==='run'&&f.attack==='shake';
  const running=f.move==='run'&&!shaking;
  if(f.tension>.72||running||(f.move==='tell'&&f.attack!=='shake'&&f.tension>.42)||(shaking&&f.tension>.56))resting=true;
  if(f.tension<.22&&!running)resting=false;
  return resting;
}

test('dashes pay out line, dives retain pressure, head shakes can loosen a slack hook',()=>{
  const dash=forceRun('dash'), dive=forceRun('dive'), shake=forceRun('shake');
  for(let i=0;i<8;i++)for(const f of [dash,dive,shake])stepFight(f,.05,false);
  assert.ok(dash.progress<.4);assert.equal(dive.progress,.4);assert.equal(shake.progress,.4);
  assert.ok(dive.tension>dash.tension);assert.ok(shake.tension<dash.tension);
  const loose=forceRun('shake');loose.tension=.04;
  for(let i=0;i<18;i++)stepFight(loose,.05,false);
  assert.ok(loose.security<1);assert.equal(fightSnapshot(loose).slackWarning,true);
  assert.ok(fightMessage(loose,false).includes('slack'));
});
test('all attacks are telegraphed; archetypes have different attack choices',()=>{
  const selected=new Map();
  for(const id of ['reed-minnow','mirror-carp','smallmouth-bass']){
    const f=make(byId(id));
    f.random=()=>.5;
    for(let i=0;i<200&&f.move!=='tell';i++)stepFight(f,.05,false);
    assert.equal(f.move,'tell');
    assert.ok(ATTACKS[f.attack]);
    const prior=f.attack;const messages=[];
    for(let i=0;i<100&&f.move==='tell';i++)messages.push(...stepFight(f,.05,false));
    assert.equal(f.attack,prior);assert.equal(f.move,'run');assert.ok(messages.includes('rush'));
    selected.set(id,prior);
  }
  assert.deepEqual([...selected.values()],['dash','dive','shake']);
});
test('trophy final surge has a warning, blocks premature landing, occurs only once',()=>{
  const f=make(byId('heart-of-the-lake'),.95);
  f.progress=.83;
  const events=stepFight(f,.05,true);
  assert.ok(events.includes('final'));assert.equal(f.finalSurge,true);assert.equal(f.move,'tell');
  f.progress=.99;
  stepFight(f,.05,true);assert.ok(f.progress<=.98);assert.equal(f.outcome,null);
  let resting=false;
  for(let i=0;i<1400&&!f.outcome;i++){
    resting=control(f,resting);events.push(...stepFight(f,.05,!resting));
  }
  assert.equal(events.filter(e=>e==='final').length,1);
  assert.equal(f.outcome,'land');
});
test('seeded balance sweep: every species is landable at mixed sizes and gear levels',()=>{
  for(const fish of FISH)for(let seed=1;seed<=20;seed++){
    const level=seed%4,size=(seed-1)/19;
    const f=make(fish,size,seed,{rod:level,line:level,lure:0});
    let resting=false,elapsed=0;
    while(!f.outcome&&elapsed<90){
      resting=control(f,resting);stepFight(f,.05,!resting);elapsed+=.05;
      for(const v of [f.stamina,f.security,f.tension,f.progress])assert.ok(Number.isFinite(v)&&v>=0&&v<=1,fish.id);
    }
    assert.equal(f.outcome,'land',fish.id+' seed '+seed);
  }
});
