import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lightingAt,createAtmosphere,auroraParameters } from '../src/atmosphere.js';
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

test('aurora parameters keep a shallow, narrow night band and fade through twilight',()=>{
  const day=auroraParameters(lightingAt(12).night);
  const golden=auroraParameters(lightingAt(17.5).night);
  const dusk=auroraParameters(lightingAt(19.5).night);
  const night=auroraParameters(lightingAt(23).night);
  assert.equal(day.intensity,0);
  assert.equal(golden.intensity,0);
  assert.ok(dusk.intensity>0 && dusk.intensity<night.intensity);
  assert.equal(night.intensity,.078);
  assert.ok(night.halfWidth<=.36 && night.halfWidth>day.halfWidth);
  assert.ok(night.height<=.083 && night.height>day.height);
  let previous=auroraParameters(0);
  for(let i=1;i<=100;i++){
    const p=auroraParameters(i/100);
    for(const key of Object.keys(p)){
      assert.ok(Number.isFinite(p[key]) && p[key]>=previous[key] && p[key]<=night[key]);
    }
    previous=p;
  }
});

test('aurora coverage and intensity do not snap at time-of-day boundaries',()=>{
  for(const season of ['spring','summer','autumn','winter']){
    const at=hour=>auroraParameters(lightingAt(hour,season).night);
    for(const hour of [4.2,4.7,5,6.5,7.5,8,9,14,16,17,17.8,19.5,20.3,20.5]){
      const a=at(hour-.0001),b=at(hour+.0001);
      for(const key of Object.keys(a)) assert.ok(Math.abs(a[key]-b[key])<.0001,key+' at '+hour);
    }
    assert.deepEqual(at(0),at(24));
  }
});

test('all quality tiers use the same aurora envelope and supplied visual time',()=>{
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2();
  const sky=createAtmosphere(scene);
  const uniforms=sky.sky.material.uniforms;
  for(const [quality,detail] of [['low',0],['balanced',.5],['high',1]]){
    sky.setQuality(quality);
    for(const hour of [12,19.5,23,5,8]){
      const light=lightingAt(hour);
      const expected=auroraParameters(light.night);
      // The caller supplies visual time (already slowed for reduced motion).
      sky.update(.25,.016,light);
      assert.equal(uniforms.uTime.value,.25);
      assert.equal(uniforms.uQuality.value,detail);
      assert.equal(uniforms.uAuroraHalfWidth.value,expected.halfWidth);
      assert.equal(uniforms.uAuroraHeight.value,expected.height);
      assert.equal(uniforms.uAuroraIntensity.value,expected.intensity);
    }
  }
});

test('fixture grading attaches after world creation, only once, without changing emissive animation',()=>{
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2();
  const sky=createAtmosphere(scene);
  sky.update(0,0,lightingAt(12));
  const fixture=name=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({emissive:'#ffc36d'}));
    mesh.name='Landscape / '+name;
    scene.add(mesh);
    return mesh.material;
  };
  const lantern=fixture('lantern'),window=fixture('window'),wood=fixture('wood');
  const originalWoodHook=wood.onBeforeCompile;
  const originalLanternHook=lantern.onBeforeCompile;
  sky.update(0,0,lightingAt(23));
  assert.notEqual(lantern.onBeforeCompile,originalLanternHook);
  assert.equal(wood.onBeforeCompile,originalWoodHook);
  assert.notEqual(lantern.customProgramCacheKey(),window.customProgramCacheKey());
  for(const [material,scale] of [[lantern,0.3],[window,0.34]]){
    const hook=material.onBeforeCompile,version=material.version;
    material.emissiveIntensity=3.1;
    sky.update(.25,.016,lightingAt(6));
    assert.equal(material.onBeforeCompile,hook);
    assert.equal(material.version,version);
    assert.equal(material.emissiveIntensity,3.1);
    const shader={fragmentShader:'#include <emissivemap_fragment>\n#include <opaque_fragment>'};
    hook.call(material,shader);
    assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance *= '+scale+';'));
    assert.ok(shader.fragmentShader.includes('outgoingLight *= shoulder / fixturePeak;'));
    assert.equal(material.toneMapped,true);
  }
});
