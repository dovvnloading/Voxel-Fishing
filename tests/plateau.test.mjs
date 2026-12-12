import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlateau } from '../scripts/review/checks/plateau.mjs';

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
