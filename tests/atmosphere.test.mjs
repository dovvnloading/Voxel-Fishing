import test from 'node:test';
import assert from 'node:assert/strict';
import { lightingAt } from '../src/atmosphere.js';

test('sky colors and light direction stay continuous across every palette boundary',()=>{
  for(const h of [4.2,5,6.1,6.5,8,9,14,16,17,19.05,20.5]){
    const a=lightingAt(h-.0001),b=lightingAt(h+.0001);
    for(const key of ['zenith','horizon','fog','sun','water']){
      const distance=Math.hypot(a[key].r-b[key].r,a[key].g-b[key].g,a[key].b-b[key].b);
      assert.ok(distance<.002,`${key} jumped at ${h}: ${distance}`);
    }
    assert.ok(a.sunDirection.angleTo(b.sunDirection)<.002,`direction jumped at ${h}`);
  }
});

test('the sky loops through midnight and keeps valid lighting through all seasons',()=>{
  for(const season of ['spring','summer','autumn','winter']){
    const a=lightingAt(0,season),b=lightingAt(24,season);
    assert.deepEqual(a.zenith.toArray(),b.zenith.toArray());
    assert.ok(a.sunDirection.angleTo(b.sunDirection)<.000001);
    for(let hour=0;hour<=24;hour+=.25){const e=lightingAt(hour,season);assert.ok(e.daylight>=0&&e.daylight<=1);assert.ok(Number.isFinite(e.sunDirection.length()));}
  }
});

test('celestial directions match the light at night and twilight stays continuous',()=>{
  for(const season of ['spring','summer','autumn','winter']){
    const night=lightingAt(23,season);
    assert.ok(night.sunDirection.angleTo(night.moonDirection)<.000001);
    const day=lightingAt(12,season);
    assert.ok(day.sunDirection.angleTo(day.solarDirection)<.000001);
    for(let hour=0;hour<24;hour+=.1){
      const a=lightingAt(hour,season),b=lightingAt(hour+.00001,season);
      assert.ok(a.twilight>=0&&a.twilight<=1);
      assert.ok(Math.abs(a.twilight-b.twilight)<.0001);
      assert.ok(Math.abs(a.solarDirection.length()-1)<.000001);
      assert.ok(Math.abs(a.moonDirection.length()-1)<.000001);
    }
  }
});
