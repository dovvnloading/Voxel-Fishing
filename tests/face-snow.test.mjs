import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyRakingSun, snowFaceBlend, createFaceSnowState, applyFaceSnow, applyWaterline, createWaterlineState, cladTimber } from '../src/surfaces.js';

test('snow face blend rejects vertical, downward and steep faces and feathers onto upward faces',()=>{
  for(const normalY of [-1,-.5,0,.3,.45])assert.equal(snowFaceBlend(normalY),0);
  assert.ok(Math.abs(snowFaceBlend(.675)-.5)<1e-12);
  for(const normalY of [.9,1])assert.equal(snowFaceBlend(normalY),1);
  let previous=0;
  for(let i=0;i<=100;i++){
    const factor=snowFaceBlend(i/100);
    assert.ok(factor>=previous&&factor<=1);
    previous=factor;
  }
  assert.equal(snowFaceBlend(1,0),0);
  assert.equal(snowFaceBlend(1,.72),.72);
  assert.equal(snowFaceBlend(1,.5,.08),0);
  assert.ok(Math.abs(snowFaceBlend(1,.5,.27)-.25)<1e-12);
  assert.equal(snowFaceBlend(1,.5,.46),.5);
  assert.equal(snowFaceBlend(1,1,-.1),0);
});

test('face snow initializes at the selected season and eases in and out, including reversals',()=>{
  const state=createFaceSnowState('summer'),amount=state.uniforms.faceSnowAmount;
  assert.equal(amount.value,0);
  state.setSeason('winter');
  assert.equal(amount.value,0);
  state.update(.4);
  assert.equal(amount.value,.5);
  state.setSeason('autumn');
  assert.equal(amount.value,.5);
  state.update(.2);
  assert.equal(amount.value,.15625);
  state.setSeason('winter');
  state.update(.8);
  assert.equal(amount.value,1);
  for(const [quality,strength] of [['low',.72],['balanced',.88],['high',1]]){
    state.setQuality(quality);
    assert.equal(amount.value,strength);
  }
  for(const season of ['spring','summer','autumn']){
    state.setSeason(season);
    state.update(.8);
    assert.equal(amount.value,0);
    assert.equal(createFaceSnowState(season).uniforms.faceSnowAmount.value,0);
  }
  assert.equal(createFaceSnowState('winter').uniforms.faceSnowAmount.value,1);
});

test('face snow composes with cedar, edge lighting and post frost without tinting shared non-instanced meshes',()=>{
  const waterline=createWaterlineState('winter');
  const state=createFaceSnowState('winter',waterline.uniforms.waterlineLevel);
  const material=new THREE.MeshStandardMaterial();
  cladTimber(material,{cedar:new THREE.Texture(),'cedar-normal':new THREE.Texture()},'#a58c71');
  const rakingSun={value:.79};
  applyRakingSun(material,rakingSun,false,.26);
  applyWaterline(material,waterline,true);
  const previousKey=material.customProgramCacheKey();
  applyFaceSnow(material,state,.85);
  const shader={
    uniforms:{},
    vertexShader:THREE.ShaderLib.standard.vertexShader,
    fragmentShader:THREE.ShaderLib.standard.fragmentShader
  };
  material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vMapUv = grainUV'));
  assert.equal(shader.uniforms.rakingSun,rakingSun);
  assert.ok(shader.vertexShader.includes('blockPoint=position'));
  assert.ok(shader.fragmentShader.includes('rim*edge*rakingSun'));
  assert.ok(shader.vertexShader.includes('normalize(transformedNormal)'));
  assert.ok(shader.vertexShader.includes('dot(viewMatrix[1].xyz,snowViewNormal)'));
  assert.ok(shader.vertexShader.includes('vFaceSnowNormal=vec3(0.0,-1.0,0.0)'));
  assert.ok(shader.vertexShader.includes('modelMatrix*instanceMatrix*vec4(transformed,1.0)'));
  assert.ok(shader.fragmentShader.includes('waterlineBand*=vWaterlinePost'));
  assert.ok(shader.fragmentShader.indexOf('float snowBlend=')<shader.fragmentShader.indexOf('float frostBand='));
  assert.equal(shader.uniforms.faceSnowAmount,state.uniforms.faceSnowAmount);
  assert.equal(shader.uniforms.faceSnowWaterLevel,shader.uniforms.waterlineLevel);
  waterline.setLevel(1.25);
  assert.equal(shader.uniforms.faceSnowWaterLevel.value,1.25);
  const key=material.customProgramCacheKey(),version=material.version;
  assert.ok(key.startsWith(previousKey));
  state.setQuality('balanced');
  state.setSeason('summer');
  state.update(.8);
  assert.equal(shader.uniforms.faceSnowAmount.value,0);
  assert.equal(material.customProgramCacheKey(),key);
  assert.equal(material.version,version);
});
