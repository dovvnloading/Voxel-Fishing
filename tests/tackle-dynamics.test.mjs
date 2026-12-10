import test from 'node:test';
import assert from 'node:assert/strict';
import { createTackleDynamics, moveTackle, finishTackle, tackleSnapshot } from '../src/tackle-dynamics.js';
import { createFight, stepFight, fightSnapshot } from '../src/fight.js';
import { FISH } from '../src/fishing.js';
import { resolveFightPosition, writeFishingLine, clearWaterPath } from '../src/water-detail.js';

const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b);
const setup=(id='mirror-carp',distance=14,line=0,rating='clean')=>createFight({
  fish:FISH.find(f=>f.id===id),size:.5,gear:{rod:0,line,lure:0},catches:12,rating,random:()=>.5,distance,
});

test('transverse swimming adds bounded load; tutorial load is unchanged',()=>{
  const a=createTackleDynamics(12,.5,.3,0),b=createTackleDynamics(12,.5,.3,0);
  const data={sway:1,depth:.8,progress:.5,tension:.3,line:0,tutorial:false};
  const delta=moveTackle(a,.1,data);
  assert.ok(delta>0&&delta<=.0220000001);
  assert.equal(moveTackle(b,.1,{...data,tutorial:true}),0);
  near(a.sway,b.sway);near(a.depth,b.depth);
  assert.ok(a.sway>0&&a.sway<1&&a.depth>0&&a.depth<.8);
});

test('constant swim target integrates consistently over subdivided steps',()=>{
  const a=createTackleDynamics(14,.3,.4,0),b=createTackleDynamics(14,.3,.4,0);
  const data={sway:-.8,depth:.7,progress:.3,tension:.4,line:0,tutorial:false};
  moveTackle(a,.1,data);
  for(let i=0;i<6;i++)moveTackle(b,.1/6,data);
  near(a.sway,b.sway);near(a.depth,b.depth);near(a.swayVelocity,b.swayVelocity);
});

test('line extension, payout and retrieval share the simulated load',()=>{
  const f=setup('mirror-carp',22,2);
  for(let i=0;i<10;i++)stepFight(f,.05,true);
  let t=fightSnapshot(f).tackle;
  near(t.pathLength-t.lineLength,t.extension-t.slack);
  near(t.extension,Math.max(0,(f.tension-.1)/.9)*1.2);
  assert.ok(t.reelRate>0&&t.dragRate===0);
  Object.assign(f,{move:'run',attack:'dash',duration:1,remaining:1,tension:.6});
  stepFight(f,.05,false);
  t=fightSnapshot(f).tackle;
  near(t.pathLength-t.lineLength,t.extension-t.slack);
  assert.ok(t.dragRate>0&&t.reelRate===0);
  assert.ok(t.rodBend>=0&&t.rodBend<=1.5);
  assert.ok(Math.abs(t.rodVibration)<=1);
});

test('tackle snapshot is isolated and invalid elapsed time is ignored',()=>{
  const f=setup();
  const before=fightSnapshot(f);
  before.tackle.lineLength=0;
  assert.ok(fightSnapshot(f).tackle.lineLength>0);
  const stable=fightSnapshot(f);
  for(const dt of [0,-1,NaN,Infinity])assert.deepEqual(stepFight(f,dt,true),[]);
  assert.deepEqual(fightSnapshot(f),stable);
});

test('cast distance changes effective line length without changing initial tension',()=>{
  const nearFight=setup('reed-minnow',5),farFight=setup('reed-minnow',24);
  assert.equal(nearFight.tension,farFight.tension);
  assert.ok(farFight.tackle.lineLength>nearFight.tackle.lineLength);
});

test('fight path remains in connected water and follows a fixed cast frame',()=>{
  const terrain=(x,z)=>x>2&&x<4?1:-2;
  const origin={x:0,z:0},target={x:9,z:0},previous={x:7,z:0};
  const p=resolveFightPosition(terrain,origin,target,previous,.95,.8);
  assert.ok(p.x>=4);
  assert.ok(clearWaterPath(terrain,previous.x,previous.z,p.x,p.z));
  const q=resolveFightPosition(()=>-2,origin,target,previous,.5,1);
  near(q.x,9-9*.5*Math.min(.86,1-1.7/9));near(q.z,1);
});

test('vibrating line maintains both attachment points',()=>{
  const start={x:0,y:2,z:0},end={x:15,y:.2,z:1};
  const quiet=new Float32Array(99),live=new Float32Array(99);
  writeFishingLine(quiet,start,end,{reeling:true,tension:.7});
  writeFishingLine(live,start,end,{reeling:true,tension:.7,vibration:.8,phase:1});
  for(const i of [0,1,2,96,97,98])near(live[i],quiet[i]);
  assert.ok(live.some((v,i)=>v!==quiet[i]));
  assert.ok(live.every(Number.isFinite));
});

test('late hooks and every range remain landable with base gear in deterministic stress sweep',()=>{
  const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
  for(const fish of FISH)for(let seed=1;seed<=40;seed++){
    const f=createFight({fish,size:seed/40,gear:{rod:0,line:0,lure:0},catches:12,
      rating:'late',random:random(seed),distance:[5,14,24][seed%3]});
    let holding=true,elapsed=0;
    while(!f.outcome&&elapsed<90){
      const shake=f.move==='run'&&f.attack==='shake',run=f.move==='run'&&!shake;
      const rest=run||f.tension>.70||(f.move==='tell'&&f.attack!=='shake'&&f.tension>.4)||(shake&&f.tension>.55);
      if(rest)holding=false;
      else if(f.tension<.24&&!run)holding=true;
      stepFight(f,.05,holding);elapsed+=.05;
      const t=fightSnapshot(f).tackle;
      for(const v of Object.values(t))assert.ok(Number.isFinite(v),fish.id);
      assert.ok(t.lineLength>0&&t.extension>=0&&t.reelRate>=0&&t.dragRate>=0);
      near(t.pathLength-t.lineLength,t.extension-t.slack);
    }
    assert.equal(f.outcome,'land',fish.id+' seed '+seed);
  }
});
