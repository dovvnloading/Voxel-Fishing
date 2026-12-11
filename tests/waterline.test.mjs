import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {waterlineBandFactor,waterlineProfile,createWaterlineState,applyWaterline,cladTimber} from '../src/surfaces.js';
import {createBankMesh} from '../src/bank.js';

test('waterline is strongest at the actual surface and smoothly fades upward',()=>{
  assert.equal(waterlineBandFactor(0),1);
  assert.equal(waterlineBandFactor(.425),.5);
  assert.equal(waterlineBandFactor(.85),0);
  assert.equal(waterlineBandFactor(2),0);
  assert.equal(waterlineBandFactor(-.12),0);
  assert.equal(waterlineBandFactor(-.06),.5);
  let previous=1;
  for(let i=0;i<=100;i++){
    const f=waterlineBandFactor(i*.01);
    assert.ok(f>=0&&f<=previous);
    previous=f;
  }
  // Move the water plane in either direction, not the geometry.
  for(const level of [-2.5,1.75]){
    assert.equal(waterlineBandFactor(level,level),1);
    assert.ok(Math.abs(waterlineBandFactor(level+.425,level)-.5)<1e-12);
    assert.equal(waterlineBandFactor(level+1,level),0);
    assert.equal(waterlineBandFactor(level-.2,level),0);
  }
});

test('wet and frost profiles are mutually exclusive in every quality tier',()=>{
  let last=0;
  for(const quality of ['low','balanced','high']){
    const summer=waterlineProfile('summer',quality);
    assert.ok(summer.wet>last&&summer.wet<=1);
    last=summer.wet;
    assert.equal(summer.frost,0);
    for(const season of ['spring','autumn'])assert.deepEqual(waterlineProfile(season,quality),summer);
    assert.deepEqual(waterlineProfile('winter',quality),{wet:0,frost:summer.wet});
  }
  assert.deepEqual(waterlineProfile('summer'),{wet:1,frost:0});
});

function standardShader(){
  return {uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
    fragmentShader:THREE.ShaderLib.standard.fragmentShader};
}

test('waterline composes with existing cedar shader and updates shared uniforms without recompiling',()=>{
  const state=createWaterlineState('winter'),material=new THREE.MeshStandardMaterial();
  cladTimber(material,{cedar:new THREE.Texture(),'cedar-normal':new THREE.Texture()},'#a58c71');
  const previousKey=material.customProgramCacheKey();
  applyWaterline(material,state,true);
  const shader=standardShader();
  material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vMapUv = grainUV'));
  assert.ok(shader.vertexShader.includes('waterlineWorld=instanceMatrix*waterlineWorld'));
  assert.ok(shader.vertexShader.includes('vWaterlineHeight=(modelMatrix*waterlineWorld).y'));
  assert.ok(shader.vertexShader.includes('vWaterlinePost=0.0'));
  assert.ok(shader.fragmentShader.includes('waterlineBand*=vWaterlinePost'));
  assert.ok(shader.fragmentShader.includes('roughnessFactor=mix'));
  assert.equal(shader.uniforms.waterlineResponse,state.uniforms.waterlineResponse);
  assert.deepEqual(shader.uniforms.waterlineResponse.value.toArray(),[0,1]);
  const key=material.customProgramCacheKey(),version=material.version;
  assert.ok(key.startsWith(previousKey));
  state.setQuality('low');
  assert.deepEqual(shader.uniforms.waterlineResponse.value.toArray(),[0,.72]);
  state.setSeason('summer');
  state.setLevel(1.25);
  assert.deepEqual(shader.uniforms.waterlineResponse.value.toArray(),[.72,0]);
  assert.equal(shader.uniforms.waterlineLevel.value,1.25);
  assert.equal(material.customProgramCacheKey(),key);
  assert.equal(material.version,version);
  const all=new THREE.MeshStandardMaterial();
  cladTimber(all,{cedar:new THREE.Texture(),'cedar-normal':new THREE.Texture()},'#a58c71');
  applyWaterline(all,state);
  assert.notEqual(all.customProgramCacheKey(),key);
});

test('bank retains the schist map hook and switches both surfaces between wet and frost',()=>{
  for(const schist of [null,new THREE.Texture()]){
    const group=new THREE.Group();
    const bank=createBankMesh(group,[{x:0,z:0,h:1}],1.2,0,0,{schist});
    const [meadow,ledge]=bank.mesh.material;
    const top=standardShader(),side=standardShader();
    meadow.onBeforeCompile(top);ledge.onBeforeCompile(side);
    assert.equal(side.fragmentShader.includes('texture2D(map,vMapUv)'),Boolean(schist));
    assert.ok(side.fragmentShader.includes('waterlineBand'));
    assert.equal(top.uniforms.waterlineResponse,side.uniforms.waterlineResponse);
    assert.deepEqual(side.uniforms.waterlineResponse.value.toArray(),[1,0]);
    bank.setSeason('winter');
    assert.deepEqual(side.uniforms.waterlineResponse.value.toArray(),[0,1]);
    bank.setSeason('autumn');
    assert.deepEqual(side.uniforms.waterlineResponse.value.toArray(),[1,0]);
  }
});
