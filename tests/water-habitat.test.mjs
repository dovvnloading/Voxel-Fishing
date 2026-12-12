import test from 'node:test';
import assert from 'node:assert/strict';
import { BED_TILE_SIZE, BED_WORLD_SIZE, makeBedTexture, waterSeason } from '../src/water-habitat.js';
import { FISH } from '../src/fishing.js';
import { swimStyle, mouthFromMask, looseLeader } from '../src/tackle-motion.js';

test('substrate is deterministic, compact, nonempty and separates its four channels',()=>{
  const a=makeBedTexture(),b=makeBedTexture();
  assert.equal(a.length,BED_TILE_SIZE*BED_TILE_SIZE*4);
  assert.equal(BED_WORLD_SIZE,12);
  assert.deepEqual(a,b);
  const occupied=[0,0,0,0],values=Array.from({length:4},()=>new Set());
  for(let i=0;i<a.length;i++){
    if(a[i])occupied[i%4]++;
    values[i%4].add(a[i]);
  }
  assert.equal(occupied[0],BED_TILE_SIZE**2);
  assert.ok(occupied[1]>500&&occupied[1]<BED_TILE_SIZE**2*.4);
  assert.ok(occupied[2]>500&&occupied[2]<BED_TILE_SIZE**2*.3);
  assert.ok(occupied[3]>500&&occupied[3]<=occupied[1]);
  assert.ok(values.every(channel=>channel.size>16));
  // Periodic sediment noise should not have a hard wrap discontinuity.
  let seam=0,internal=0;
  for(let y=0;y<BED_TILE_SIZE;y++){
    const row=y*BED_TILE_SIZE*4;
    seam+=Math.abs(a[row]-a[row+(BED_TILE_SIZE-1)*4]);
    for(let x=1;x<BED_TILE_SIZE;x++)internal+=Math.abs(a[row+x*4]-a[row+(x-1)*4]);
  }
  assert.ok(seam/BED_TILE_SIZE<internal/(BED_TILE_SIZE*(BED_TILE_SIZE-1))*2.5);
});

test('season profiles change clarity, exposure and growth without unbounded values',()=>{
  const summer=waterSeason('summer'),winter=waterSeason('winter'),autumn=waterSeason('autumn');
  assert.ok(summer.plants>winter.plants&&summer.clarity>autumn.clarity);
  assert.ok(autumn.wind>summer.wind&&autumn.warmth>winter.warmth);
  for(const season of ['spring','summer','autumn','winter','unknown']){
    const p=waterSeason(season);
    assert.ok(Object.isFrozen(p));
    assert.ok(p.wind>=.5&&p.wind<=1.5);
    for(const key of ['clarity','plants','warmth'])assert.ok(p[key]>=0&&p[key]<=1);
  }
  assert.equal(waterSeason('unknown'),summer);
});

test('all catalog species have bounded anatomy profiles, including fantasy fish',()=>{
  const profiles=new Set(FISH.map(f=>swimStyle(f.id)));
  assert.equal(profiles.size,7);
  for(const p of profiles){
    assert.ok(Object.isFrozen(p));
    assert.ok(p.cadence>=1.5&&p.cadence<=5.5);
    for(const key of ['sweep','lift','roll','pitch'])assert.ok(p[key]>.4&&p[key]<1.5);
  }
  assert.ok(swimStyle('reed-minnow').cadence>swimStyle('crystal-sturgeon').cadence);
  assert.ok(swimStyle('rainbow-trout').lift>swimStyle('mirror-carp').lift);
  assert.ok(swimStyle('sunscale-pike').pitch>swimStyle('bluegill').pitch);
});

test('snout anchors follow asymmetric plate silhouettes, not the image center',()=>{
  const rows=['000000','001110','011110','000110'];
  const p=mouthFromMask(rows.join('').split('').map(Number),6,4);
  assert.ok(Math.abs(p.x-(-1/3))<1e-10);
  assert.ok(Math.abs(p.y-(-1/36))<1e-10);
  assert.equal(p.z,0);
  const empty=mouthFromMask(new Uint8Array(12),4,3);
  assert.deepEqual(empty,{x:-.48,y:0,z:0});
});

test('rig leaders have distinct depths and settling speeds and respect reduced motion',()=>{
  const early=looseLeader('bottom','waiting',0,0),late=looseLeader('bottom','waiting',2,0);
  assert.ok(late.down>early.down);
  assert.ok(late.down>looseLeader('float','waiting',2,0).down);
  assert.ok(looseLeader('spinner','waiting',.6,1).spin>looseLeader('float','waiting',.6,1).spin);
  const cast=looseLeader('spinner','casting',.52,1);
  const quiet=looseLeader('spinner','casting',.52,1,true);
  assert.ok(cast.along<0&&Math.abs(quiet.along)<Math.abs(cast.along));
  assert.equal(quiet.down,cast.down);
  for(const rig of ['float','spinner','bottom']){
    assert.ok(Math.abs(looseLeader(rig,'casting',1.05,1).down-looseLeader(rig,'waiting',0,1).down)<1e-10);
  }
});
