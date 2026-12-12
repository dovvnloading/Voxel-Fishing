import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlateau, detectCountPlateau, plateCacheCounts, assertPlateCacheBounds } from '../scripts/review/checks/plateau.mjs';
import { FISH } from '../src/fishing.js';
import { stepReview, createGeometryAudit } from '../src/review-plateau.js';

test('warm-up growth is ignored and stable or declining resources pass',()=>{
  assert.equal(detectPlateau([0,4,9,20,20,20,20,20],{warmup:3,tolerance:2}).ok,true);
  assert.equal(detectPlateau([20,19,18,18],{tolerance:2}).ok,true);
});

test('small jitter and growth at the tolerance boundary pass',()=>{
  assert.equal(detectPlateau([100,101,100,102,101,102],{tolerance:2}).ok,true);
  assert.equal(detectPlateau([10,11,12],{tolerance:2}).ok,true);
  assert.equal(detectPlateau([100,104,100,101,100,101],{tolerance:2}).ok,true);
});

test('steady and staircase growth beyond tolerance fail',()=>{
  assert.equal(detectPlateau([3,5,8,11,12,13,14,15],{warmup:3,tolerance:2}).ok,false);
  assert.equal(detectPlateau([10,10,11,11,12,13],{tolerance:2}).monotonicGrowth,true);
  assert.equal(detectPlateau([0,1,2,3],{tolerance:2}).ok,false);
});

test('a small reversal does not hide cumulative growth',()=>{
  assert.equal(detectPlateau([10,12,11,13,14,15],{tolerance:2}).ok,false);
});

test('early drops and larger noise do not mask late or sustained growth',()=>{
  assert.equal(detectPlateau([50,12,13,14,15,16],{tolerance:2}).ok,false);
  const noisy=detectPlateau([100,101,108,104,114,111],{tolerance:2});
  assert.equal(noisy.sustainedGrowth,true);
  assert.equal(noisy.ok,false);
});

test('byte thresholds are absolute and missing samples fail closed',()=>{
  const MiB=1024*1024;
  assert.equal(detectPlateau([10*MiB,11*MiB,12*MiB],{tolerance:2*MiB}).ok,true);
  assert.equal(detectPlateau([10*MiB,11*MiB,13*MiB],{tolerance:2*MiB}).ok,false);
  for(const value of [undefined,null,NaN,Infinity,-1,'12']){
    assert.throws(()=>detectPlateau([1,2,value],{tolerance:2}),/invalid resource sample/);
  }
  assert.throws(()=>detectPlateau([1,2,3],{warmup:1,tolerance:2}),/at least three/);
  assert.throws(()=>detectPlateau([1,2,3],{warmup:-1,tolerance:2}),/invalid warm-up/);
  assert.throws(()=>detectPlateau([1,2,3],{tolerance:-1}),/invalid tolerance/);
});

test('count plateau includes the completed warm-up sample and rejects any out-of-band count',()=>{
  const options={warmup:2,tolerance:2}; // first two trips upload new spots; trip 3 is the baseline
  const stable=detectCountPlateau([75,84,93,93,93,93,93,93,93,93],options);
  assert.equal(stable.ok,true);
  assert.deepEqual([stable.min,stable.max,stable.spread],[93,93,0]);
  assert.equal(detectCountPlateau([75,84,93,94,95,93],options).ok,true);
  assert.equal(detectCountPlateau([75,84,93,96,93,93],options).ok,false);
  assert.equal(detectCountPlateau([75,84,93,90,90,90],options).ok,false);
  assert.equal(detectCountPlateau([75,84,93,95,92,93],options).ok,false);
  assert.equal(detectCountPlateau([43,43,43,43,43,43],options).ok,true);
  assert.equal(detectCountPlateau([39,39,39,39,39,42],options).ok,false);
  assert.throws(()=>detectCountPlateau([75,84,93,NaN,93],options),/invalid resource sample/);
});

test('actual plate cache is bounded independently by hooked species and the catalog',()=>{
  const seen=new Set(FISH.slice(0,2).map(fish=>fish.id));
  const drawn={geometries:1,textures:1};
  assert.doesNotThrow(()=>assertPlateCacheBounds(drawn,2,seen));
  assert.throws(()=>assertPlateCacheBounds(drawn,3,seen),/distinct hooked species/);
  const overflow=new Set([...FISH.map(fish=>fish.id),'unknown']);
  assert.throws(()=>assertPlateCacheBounds(drawn,FISH.length+1,overflow),/catalog species count/);
  assert.throws(()=>assertPlateCacheBounds(drawn,0,seen),/drawn plate resources/);
  for(const size of [undefined,null,NaN,-1,1.5]){
    assert.throws(()=>assertPlateCacheBounds(drawn,size,seen),/invalid plate cache size/);
  }
});

test('only uniquely identified, visited species plates are excluded from the gate',()=>{
  const seen=new Set(['perch','bream','minnow']);
  const row=(id,plateId,plateTextureId)=>({id,plateId,plateTextureId});
  assert.deepEqual(plateCacheCounts([row(1,null,null),row(2,'perch',12),row(3,'bream',13)],seen),
    {geometries:2,textures:2,species:['bream','perch']});
  assert.throws(()=>plateCacheCounts([row(2,'perch',12),row(3,'perch',13)],seen),/duplicate live plate/);
  assert.throws(()=>plateCacheCounts([row(2,'perch',12),row(3,'bream',12)],seen),/duplicate plate resource/);
  assert.throws(()=>plateCacheCounts([row(2,'unknown',12)],seen),/unvisited species/);
  assert.throws(()=>plateCacheCounts([row(2,'perch',null)],seen),/unidentified plate/);
  // The reported +10/trip cannot be dismissed as one new species per trip.
  assert.equal(detectPlateau([77-1,87-2,97-3],{tolerance:2}).ok,false);
  assert.equal(detectPlateau([77-1,78-2,79-3],{tolerance:2}).ok,true);
});

test('review clock advances real tick in bounded steps and renders phase boundaries',()=>{
  let elapsed=0,phase='casting';
  const ticks=[],draws=[];
  const driver={
    tick(dt,render){assert.equal(render,false);assert.ok(dt<=.25);ticks.push(dt);elapsed+=dt;
      phase=elapsed>=1?'bite':elapsed>=.5?'waiting':'casting';},
    draw(){draws.push(phase);},phase:()=>phase
  };
  assert.deepEqual(stepReview(driver,{seconds:9,until:['bite']}),{elapsed:1,frames:2,phase:'bite'});
  assert.deepEqual(ticks,[.25,.25,.25,.25]);
  assert.deepEqual(draws,['waiting','bite']);
  assert.deepEqual(stepReview(driver,{seconds:0}),{elapsed:0,frames:1,phase:'bite'});
  assert.equal(ticks.at(-1),0);
  assert.deepEqual(stepReview(driver,{seconds:4,until:['bite']}),{elapsed:0,frames:1,phase:'bite'});
  assert.equal(ticks.at(-1),0);
  assert.throws(()=>stepReview(driver,{seconds:13}),/Invalid review clock/);
  assert.throws(()=>stepReview(driver,{seconds:-1}),/Invalid review clock/);
});

test('geometry census distinguishes retained, detached, disposed and re-uploaded IDs',()=>{
  class Geometry extends EventTarget{
    constructor(id,plateId=null){super();this.id=id;this.isBufferGeometry=true;
      this.type='BufferGeometry';this.userData={fishPlateId:plateId};}
    dispose(){this.dispatchEvent(new Event('dispose'));}
  }
  const a=new Geometry(1),b=new Geometry(2,'perch');
  let objects=[{name:'Static bank',geometry:a},{name:'Hooked fish',geometry:b}];
  const scene={traverse:fn=>objects.forEach(fn)};
  const renderer={info:{memory:{geometries:2}},renderBufferDirect(){assert.equal(this,renderer);return 7;}};
  const audit=createGeometryAudit(renderer,scene);
  assert.equal(renderer.renderBufferDirect(null,scene,a,{},objects[0],null),7);
  renderer.renderBufferDirect(null,scene,b,{map:{id:3,userData:{fishPlateId:'perch'}}},objects[1],null);
  renderer.renderBufferDirect(null,scene,a,{},objects[0],null);
  const first=audit();
  assert.equal(first.observedCount,2);
  assert.equal(first.unattributed,0);
  assert.equal(first.live.find(row=>row.id===2).plateTextureId,3);
  objects=objects.slice(0,1);
  assert.equal(audit().live.find(row=>row.id===2).inScene,false);
  b.dispose();renderer.info.memory.geometries=1;
  const next=audit();
  assert.equal(next.observedCount,1);
  assert.deepEqual(next.disposed.map(row=>row.id),[2]);
  assert.equal(audit().disposed.length,0);
  renderer.info.memory.geometries=2;
  renderer.renderBufferDirect(null,scene,b,{map:{id:3,userData:{fishPlateId:'perch'}}},{name:'Hooked fish'},null);
  assert.equal(audit().observedCount,2);
});
