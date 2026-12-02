import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lightingAt,createAtmosphere } from '../src/atmosphere.js';
import { createConiferForest } from '../src/forest.js';
import { createMountainBackdrop, RIDGES } from '../src/landscape.js';

test('lake air reaches every ridge and the voxel trees at the same density as the shore',()=>{
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2();
  const sky = createAtmosphere(scene);
  const forest = createConiferForest(scene);
  forest.plant(0,0,0,1,()=>.5,false,.5);
  forest.finalize();
  const triangle = {positions:[0,0,0, 0,0,1, 1,0,0],normals:[0,1,0, 0,1,0, 0,1,0],
    colors:Array(9).fill(.2),snow:Array(6).fill(0),indices:[0,1,2]};
  const mountains = createMountainBackdrop(scene,{},RIDGES.map(()=>triangle));
  const land = scene.children.filter(m=>/^(Horizon|Voxel canopy) \//.test(m.name));
  assert.equal(land.length,4);
  for (const [hour,season] of [[6.5,'spring'],[12,'summer'],[17.5,'autumn'],[23,'winter']]) {
    const light = lightingAt(hour,season);
    sky.update(0,0,light);
    forest.update(light);
    mountains.update(light);
    assert.deepEqual(sky.sky.material.uniforms.uAirColor.value,scene.fog.color);
    for(const mesh of land){
      assert.deepEqual(mesh.material.uniforms.uAirColor.value,scene.fog.color);
      assert.equal(mesh.material.uniforms.uAirDensity.value,scene.fog.density);
    }
    const transmission = depth=>Math.exp(-((depth*scene.fog.density)**2));
    assert.ok(transmission(70)>.96);
    assert.ok(transmission(350)<.56);
  }
});

test('falling weather follows the season on the first frame and switches off when summer returns',()=>{
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2();
  const sky=createAtmosphere(scene);
  const weather=scene.getObjectByName('Seasonal weather');
  for(const season of ['summer','winter','summer','spring','autumn','winter']){
    sky.update(1,.016,lightingAt(12,season));
    assert.equal(weather.visible,season!=='summer');
    if(season==='winter')assert.equal(weather.material.color.getHexString(),'e5f5ff');
  }
});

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
