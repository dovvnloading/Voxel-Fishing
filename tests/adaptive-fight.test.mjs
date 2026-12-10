import test from 'node:test';
import assert from 'node:assert/strict';
import { FISH } from '../src/fishing.js';
import { createFight, stepFight, fightSnapshot, fightMessage } from '../src/fight.js';

const gear={rod:0,line:0,lure:0};
const make=(id='reed-minnow',catches=12,random=()=>.5)=>createFight({
  fish:FISH.find(f=>f.id===id),size:.5,gear,catches,rating:'clean',random,
});
function attackFrom(id,lastAttack,pressure,pick){
  const f=make(id,12,()=>pick);
  Object.assign(f,{move:'cruise',remaining:.01,duration:1,lastAttack,pressure});
  stepFight(f,.01,pressure>.5);
  assert.equal(f.move,'tell');
  return f.attack;
}
function forceRun(id,attack,tension=.5){
  const f=make(id);
  Object.assign(f,{move:'run',attack,duration:1,remaining:1,tension,progress:.3});
  return f;
}

test('advanced attack selection reacts to pressure while retaining the first species-weighted attack',()=>{
  assert.equal(attackFrom('ghost-koi',null,0,.45),'dive');
  assert.equal(attackFrom('ghost-koi',null,1,.45),'dive');
  assert.equal(attackFrom('ghost-koi','dash',0,.45),'shake');
  assert.equal(attackFrom('ghost-koi','dash',1,.45),'dive');
  assert.equal(attackFrom('rainbow-trout',null,.5,.7),'dash');
  assert.equal(attackFrom('rainbow-trout','dash',.5,.7),'dive');
});

test('yielding to a dash or dive creates a time-based recovery bonus, without a new failure condition',()=>{
  for(const attack of ['dash','dive']){
    const good=forceRun('reed-minnow',attack),poor=forceRun('reed-minnow',attack);
    for(let i=0;i<20;i++){stepFight(good,.05,false);stepFight(poor,.05,true);}
    assert.equal(good.move,'recover');
    assert.equal(poor.move,'recover');
    assert.equal(fightSnapshot(good).readQuality,1);
    assert.equal(fightSnapshot(good).recoveryBoost,1);
    assert.equal(fightSnapshot(poor).readQuality,0);
    assert.equal(fightSnapshot(poor).recoveryBoost,0);
    assert.equal(poor.outcome,null);
    assert.ok(fightMessage(good,false).includes('Good read'));
    const unboosted={...good,recoveryBoost:0};
    stepFight(good,.05,true);stepFight(unboosted,.05,true);
    assert.ok(good.progress>unboosted.progress);
  }
});

test('a head shake rewards gentle tension, not simply holding or releasing',()=>{
  const gentle=forceRun('bluegill','shake',.35);
  const slack=forceRun('bluegill','shake',.04);
  for(let i=0;i<20;i++){stepFight(gentle,.05,true);stepFight(slack,.05,false);}
  assert.equal(gentle.move,'recover');
  assert.equal(fightSnapshot(gentle).readQuality,1);
  assert.equal(fightSnapshot(slack).readQuality,0);
  assert.equal(fightSnapshot(slack).recoveryBoost,0);
});

test('read quality depends on elapsed simulation time and clears after recovery',()=>{
  const a=forceRun('reed-minnow','dash'),b=forceRun('reed-minnow','dash');
  for(let i=0;i<20;i++)stepFight(a,.05,i>=16);
  for(let i=0;i<40;i++)stepFight(b,.025,i>=32);
  assert.ok(Math.abs(a.lastRead-.8)<1e-9);
  assert.ok(Math.abs(a.lastRead-b.lastRead)<1e-9);
  assert.ok(Math.abs(a.recoveryBoost-b.recoveryBoost)<1e-9);
  while(a.move==='recover'&&!a.outcome)stepFight(a,.05,false);
  assert.equal(fightSnapshot(a).readQuality,null);
  assert.equal(fightSnapshot(a).recoveryBoost,0);
});

test('tutorial fights never activate the adaptive attack loop',()=>{
  for(const catches of [0,1]){
    const f=make('reed-minnow',catches);
    let holding=true;
    for(let i=0;i<1800&&!f.outcome;i++){
      if(f.tension>.72)holding=false;
      if(f.tension<.22)holding=true;
      stepFight(f,.05,holding);
    }
    assert.equal(f.outcome,'land');
    assert.equal(f.lastAttack,null);
    assert.equal(f.pressure,.5);
    assert.equal(f.recoveryBoost,0);
  }
});

test('adaptive balance sweep: 100 deterministic mixed-gear fights for every species',()=>{
  const rng=seed=>{let x=seed>>>0;return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/2**32);};
  for(const fish of FISH)for(let seed=1;seed<=100;seed++){
    const level=seed%4;
    const f=createFight({fish,size:(seed-1)/99,gear:{rod:level,line:level,lure:0},catches:12,rating:'clean',random:rng(seed)});
    let resting=false,elapsed=0;
    while(!f.outcome&&elapsed<90){
      const shaking=f.move==='run'&&f.attack==='shake',running=f.move==='run'&&!shaking;
      if(f.tension>.72||running||(f.move==='tell'&&f.attack!=='shake'&&f.tension>.42)||(shaking&&f.tension>.56))resting=true;
      if(f.tension<.22&&!running)resting=false;
      stepFight(f,.05,!resting);elapsed+=.05;
      for(const v of [f.stamina,f.security,f.tension,f.progress,f.pressure])assert.ok(Number.isFinite(v)&&v>=0&&v<=1,fish.id);
    }
    assert.equal(f.outcome,'land',fish.id+' seed '+seed);
  }
});
