import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE_SLOTS, WAKE_POINTS, WAKE_LIFE, WAKE_VERTEX_CAPACITY, visualRandom,
  writeWaveSlots, createRetrieveWake, writeRetrieveWake, advanceTailPhase } from '../src/surface-response.js';

const vec=()=>({values:[],set(...values){this.values=values;}});
const ring=(serial,overrides={})=>({serial,x:serial,z:-serial,radius:1.2,waveStrength:.12,heading:0,stretch:1,...overrides});

test('response slots are newest-first, capped and cleared when crests expire',()=>{
  const centers=Array.from({length:WAVE_SLOTS},vec),axes=Array.from({length:WAVE_SLOTS},vec);
  const rings=[ring(4),ring(8,{waveStrength:0}),ring(1),ring(6,{heading:Math.PI/2,stretch:1.6}),ring(5)];
  assert.equal(writeWaveSlots(rings,centers,axes,2),2);
  assert.deepEqual(centers[0].values,[6,-6,1.2,.12]);
  assert.equal(centers[1].values[0],5);
  assert.ok(Math.abs(axes[0].values[0])<1e-10);
  assert.equal(axes[0].values[1],1);
  assert.equal(axes[0].values[2],1.6);
  assert.deepEqual(centers[2].values,[0,0,0,0]);
  assert.equal(writeWaveSlots([],centers,axes),0);
  assert.ok(centers.every(v=>v.values.every(x=>x===0)));
});

test('visual random is repeatable, bounded and independently seeded',()=>{
  const a=visualRandom(7),b=visualRandom(7),c=visualRandom(9);
  const values=Array.from({length:64},a);
  assert.deepEqual(values,Array.from({length:64},b));
  assert.notDeepEqual(values,Array.from({length:64},c));
  assert.ok(values.every(v=>v>=0&&v<1));
});

test('wake history samples actual movement and discards stale or discontinuous paths',()=>{
  const wake=createRetrieveWake();
  wake.update(0,0,0);
  wake.update(.02,0,.1);
  assert.equal(wake.points.length,1);
  wake.update(.12,0,.15);
  assert.equal(wake.points.length,2);
  wake.update(.24,0,.16);
  assert.equal(wake.points.length,2);
  wake.update(6,0,.3);
  assert.equal(wake.points.length,1);
  assert.equal(wake.points[0].x,6);
  wake.update(6,0,.3+WAKE_LIFE+.01);
  assert.equal(wake.points.length,1);
  assert.equal(wake.points[0].speed,0);
  wake.update(6.5,0,2,false);
  assert.equal(wake.points.length,0);
});

test('wake mesh has bounded finite feathered vertices and omits bank segments',()=>{
  const wake=createRetrieveWake();
  for(let i=0;i<60;i++)wake.update(i*.14,Math.sin(i*.1)*.25,i*.08);
  assert.ok(wake.points.length<=WAKE_POINTS);
  const positions=new Float32Array(WAKE_VERTEX_CAPACITY*3),colors=new Float32Array(WAKE_VERTEX_CAPACITY*4);
  const now=59*.08;
  const n=writeRetrieveWake(positions,colors,wake.points,now,()=>5,.8);
  assert.ok(n>0&&n<=WAKE_VERTEX_CAPACITY&&n%12===0);
  assert.ok(positions.subarray(0,n*3).every(Number.isFinite));
  const alphas=Array.from({length:n},(_,i)=>colors[i*4+3]);
  assert.ok(alphas.some(a=>a>0)&&alphas.some(a=>a===0));
  assert.ok(alphas.every(a=>a>=0&&a<=.5));
  const clipped=writeRetrieveWake(positions,colors,wake.points,now,(x)=>x>7.5?5:0,.8);
  assert.ok(clipped>0&&clipped<n);
  assert.equal(writeRetrieveWake(positions,colors,wake.points,now,()=>0,.8),0);
  assert.equal(writeRetrieveWake(positions,colors,wake.points,now+WAKE_LIFE+1,()=>5,.8),0);
});

test('tail phase integrates attack rates without jumps, pauses or runaway values',()=>{
  const p=advanceTailPhase(0,12,.05);
  assert.ok(Math.abs(p-.6)<1e-10);
  assert.equal(advanceTailPhase(p,22,0),p);
  assert.ok(Math.abs(advanceTailPhase(p,22,.05)-1.7)<1e-10);
  assert.ok(advanceTailPhase(p,22,.05,true)<advanceTailPhase(p,22,.05));
  let phase=0;
  for(let i=0;i<500;i++)phase=advanceTailPhase(phase,25,.1);
  assert.ok(phase>=0&&phase<Math.PI*2);
});
