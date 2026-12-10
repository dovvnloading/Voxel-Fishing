import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaneGeometry } from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { createFishingGame } from '../src/fishing.js';
import { buildShoreMap, shoreDistanceAt, clearWaterPath, waterFootprint, detailWaterShader, floatMotion,
  writeFishingLine, ambientFishPose, ambientRouteClear, fightPose, fishModelScale, SHORE_RANGE } from '../src/water-detail.js';

const grid={side:21,cell:1,minX:-10,minZ:-10};
const island=(x,z)=>x===.5&&z===.5?1:-4;
const near=(a,b,epsilon=1e-5)=>assert.ok(Math.abs(a-b)<epsilon, a+' != '+b);

test('shore distance includes all four diagonals and distinguishes land, open water and out-of-bounds',()=>{
  const map=buildShoreMap(island,grid);
  const axis=shoreDistanceAt(map,1.5,.5),diagonal=shoreDistanceAt(map,1.5,1.5);
  assert.equal(shoreDistanceAt(map,.5,.5),0);
  assert.ok(diagonal>axis&&axis>0);
  for(const [x,z] of [[-.5,1.5],[1.5,-.5],[-.5,-.5]])assert.equal(shoreDistanceAt(map,x,z),diagonal);
  assert.equal(shoreDistanceAt(map,100,0),0);
  assert.equal(shoreDistanceAt(map,NaN,0),0);
  assert.equal(shoreDistanceAt(buildShoreMap(null,grid),.5,.5),SHORE_RANGE);
  assert.equal(shoreDistanceAt(buildShoreMap(()=>1,grid),.5,.5),0);
});

test('shore samples use world-space texel centers and encode distance in meters',()=>{
  const map=buildShoreMap((x,z)=>x<0?1:-4,{side:12,cell:2,minX:-12,minZ:-12});
  near(shoreDistanceAt(map,-1,1),0);
  near(shoreDistanceAt(map,1,1),1,SHORE_RANGE/255);
  near(shoreDistanceAt(map,5,1),5,SHORE_RANGE/255);
});

test('moving tackle cannot cross an intervening strip of bank even with two wet endpoints',()=>{
  const terrain=x=>Math.abs(x)<.45?1:-4;
  assert.equal(waterFootprint(terrain,-2,0),true);
  assert.equal(waterFootprint(terrain,-.6,0,.2),false);
  assert.equal(clearWaterPath(terrain,-2,0,2,0),false);
  assert.equal(clearWaterPath(terrain,-2,0,-3,1,.2),true);
  assert.equal(clearWaterPath(terrain,NaN,0,2,0),false);
  assert.equal(clearWaterPath(undefined,0,0,2,0),true);
});

test('ambient fish route rejects an island anywhere along its orbit',()=>{
  const open=buildShoreMap(()=>-4,grid);
  const bank=buildShoreMap((x,z)=>x>2&&Math.abs(z)<2?1:-4,grid);
  const seed={x:0,z:0,speed:.12,phase:0};
  assert.equal(ambientRouteClear(open,seed),true);
  assert.equal(ambientRouteClear(bank,seed),false);
  const pose=ambientFishPose(seed,0);
  near(pose.x,0);near(pose.z,2);
  near(Math.cos(pose.heading),-1);
});

test('slack line sags and bows; load straightens it without moving either attachment',()=>{
  const start={x:1,y:2,z:3},end={x:15,y:.4,z:3};
  const slack=new Float32Array(99),taut=new Float32Array(99);
  writeFishingLine(slack,start,end,{reeling:true,tension:.04,bow:1});
  writeFishingLine(taut,start,end,{reeling:true,tension:.94,bow:1});
  for(const line of [slack,taut]){
    for(const [i,value] of [[0,1],[1,2],[2,3],[96,15],[97,.4],[98,3]])near(line[i],value);
    assert.ok(line.every(Number.isFinite));
  }
  assert.ok(slack[49]<taut[49]);
  assert.ok(slack[50]>taut[50]);
  writeFishingLine(slack,start,start,{reeling:true,tension:.5,bow:1});
  assert.ok(slack.every(Number.isFinite));
});

test('rig-specific nibbles and spinner twitch remain readable with reduced motion',()=>{
  const state={phase:'waiting',activeRig:'spinner',nibbleCount:2,nibbleAge:.31};
  const spinner=floatMotion(state,0),bottom=floatMotion({...state,activeRig:'bottom'},0);
  assert.ok(spinner.y<bottom.y);
  const calm=floatMotion({...state,nibbleCount:0},0);
  const reduced=floatMotion(state,0,true),reducedCalm=floatMotion({...state,nibbleCount:0},0,true);
  assert.ok(Math.abs(reduced.y-reducedCalm.y)<Math.abs(spinner.y-calm.y));
  const twitch=floatMotion({...state,nibbleCount:0,presentation:{age:.275}},0);
  assert.ok(twitch.along<calm.along&&twitch.y>calm.y);
});

test('dive, dash and head shake have distinct visual signatures',()=>{
  const state={phaseTime:.8,fight:{move:'run',sway:.7,depth:0}};
  const dash=fightPose({...state,fight:{...state.fight,attack:'dash'}},2,3);
  const dive=fightPose({...state,fight:{...state.fight,attack:'dive',depth:.9}},2,3);
  const shake=fightPose({...state,fight:{...state.fight,attack:'shake'}},2,3);
  const quiet=fightPose({...state,fight:{...state.fight,attack:'shake'}},2,3,true);
  assert.ok(dive.y<dash.y);
  assert.ok(dive.pitch>dash.pitch&&shake.rate>dash.rate);
  assert.ok(shake.beat>dash.beat&&shake.roll!==dash.roll);
  assert.ok(quiet.strength<shake.strength);
});

test('model length varies even for small fish and uses the landed measurement',()=>{
  assert.ok(fishModelScale(8)<fishModelScale(16));
  assert.ok(fishModelScale(20)<fishModelScale(100));
  let randomCalls=0;
  const game=createFishingGame({random:()=>{randomCalls++;return .4;},storage:null});
  assert.equal(game.getState().fishLength,null);
  game.cast();
  assert.equal(game.getState().fishLength,null);
  for(let i=0;i<200&&game.getState().phase!=='bite';i++)game.update(.05);
  assert.equal(game.getState().phase,'bite');
  assert.equal(game.getState().fishLength,null);
  game.setReeling(true);
  const measured=game.getState().fishLength,afterHook=randomCalls;
  assert.ok(measured>0);
  for(let i=0;i<1200&&game.getState().phase==='reeling';i++){
    const s=game.getState();
    assert.equal(s.fishLength,measured);
    game.setReeling(s.tension<.68);
    game.update(.05);
  }
  assert.equal(game.getState().phase,'caught');
  assert.equal(game.getState().catchResult.length,measured);
  assert.equal(randomCalls,afterHook);
  game.releaseCatch();
  assert.equal(game.getState().fishLength,null);
});

test('water shader anchors match the pinned Three Water material',()=>{
  const geometry=new PlaneGeometry(2,2);
  const water=new Water(geometry);
  try{
    const patched=detailWaterShader(water.material.fragmentShader);
    assert.ok(patched.includes('uniform sampler2D bankDepth;'));
    assert.ok(patched.includes('float shore=mix'));
    assert.ok(patched.includes('uniform vec4 waveCenters[8]'));
    assert.ok(patched.includes('uniform vec4 waveAxes[8]'));
    assert.ok(patched.indexOf('response+=gradient')<patched.indexOf('sunLight( surfaceNormal, eyeDirection,'));
    assert.ok(patched.includes('uniform sampler2D lakeBed; uniform vec4 uWaterSeason;'));
    assert.ok(patched.includes('texture2D(lakeBed,worldPosition.xz/12.'));
    assert.ok(patched.indexOf('float windLoad=')<patched.indexOf('sunLight( surfaceNormal, eyeDirection,'));
    assert.ok(patched.indexOf('float distance = length(worldToEye);')<patched.indexOf('float bedView='));
    assert.ok(patched.indexOf('vec3 substrate=')<patched.indexOf('vec3 scatter ='));
    assert.ok(patched.includes('float caustic='));
    assert.ok(patched.includes('#include <fog_fragment>'));
    assert.ok(patched.includes('gl_FragColor = vec4( outgoingLight, alpha );'));
    assert.throws(()=>detailWaterShader('void main() {}'),/Lake shader anchor changed/);
  }finally{water.material.dispose();geometry.dispose();}
});
