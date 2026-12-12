import test from 'node:test';
import assert from 'node:assert/strict';
import { SHADOW_LIMITS, shouldCastShadow } from '../src/world/shadow-policy.js';

const protectedCategories=['dock','cabin','angler','rod','float','structure'];
const casts=(quality,category,size,distance,baseline=true)=>
  shouldCastShadow(quality,{category,size,distance,casts:baseline});

test('high keeps every authored caster and never enables an authored non-caster',()=>{
  for(const category of [...protectedCategories,'ground','tree','prop','rock']){
    assert.equal(casts('high',category,.01,1000),true,category);
    assert.equal(casts('high',category,100,0,false),false,category);
  }
});

for(const quality of ['low','balanced']){
  test(quality+' suppresses ground detail, tiny props/rocks and far trees only',()=>{
    const {treeRadius,tinySize}=SHADOW_LIMITS[quality];
    for(const category of protectedCategories){
      assert.equal(casts(quality,category,.01,1000),true,category);
      assert.equal(casts(quality,category,100,0,false),false,category);
    }
    assert.equal(casts(quality,'ground',.05,0),false);
    assert.equal(casts(quality,'ground',2,0),false);
    for(const category of ['prop','rock']){
      assert.equal(casts(quality,category,tinySize-.001,0),false);
      assert.equal(casts(quality,category,tinySize,0),false);
      assert.equal(casts(quality,category,tinySize+.001,100),true);
      assert.equal(casts(quality,category,10,0,false),false);
    }
    // Keep all pieces of a nearby tree, however small; only its root's
    // distance decides whether the crown and its trunk/boughs cast.
    assert.equal(casts(quality,'tree',.1,treeRadius),true);
    assert.equal(casts(quality,'tree',10,treeRadius+.001),false);
    assert.equal(casts(quality,'tree',10,0,false),false);
  });
}

test('low is at least as selective as balanced, with a deterministic cutoff',()=>{
  assert.ok(SHADOW_LIMITS.low.treeRadius<SHADOW_LIMITS.balanced.treeRadius);
  assert.ok(SHADOW_LIMITS.low.tinySize>SHADOW_LIMITS.balanced.tinySize);
  for(const quality of ['low','balanced','high']){
    const row=Object.freeze({category:'tree',size:10,distance:55,casts:true});
    assert.equal(shouldCastShadow(quality,row),shouldCastShadow(quality,row));
  }
  assert.equal(casts('low','tree',10,55),false);
  assert.equal(casts('balanced','tree',10,55),true);
  assert.equal(casts('low','prop',1.05,0),false);
  assert.equal(casts('balanced','prop',1.05,0),true);
});
