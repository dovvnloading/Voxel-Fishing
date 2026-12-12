import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { floatBandEmissiveIntensity, withoutFloatBandEmission } from '../src/tackle-actor.js';
import { lightingAt } from '../src/atmosphere.js';
import { createLake } from '../src/lake.js';

test('float night band radiance is bounded, continuous and zero in daylight',()=>{
  assert.equal(floatBandEmissiveIntensity(0),0);
  assert.equal(floatBandEmissiveIntensity(1),.32);
  for(const night of [.25,.5,.75])assert.equal(floatBandEmissiveIntensity(night),.32*night);
  assert.equal(floatBandEmissiveIntensity(-1),0);
  assert.equal(floatBandEmissiveIntensity(2),.32);
  assert.equal(floatBandEmissiveIntensity(NaN),0);
  assert.equal(floatBandEmissiveIntensity(undefined),0);
});

test('lake updates only band radiance with night and restores the original day material',()=>{
  const scene=new Scene(),terrain=()=>-4,lake=createLake(scene,false,terrain);
  const band=lake.floatBand,material=band.material,rodTip=new Vector3(1,3,2);
  const tip=lake.bobber.children.find(mesh=>mesh.position.y===.6);
  const state={phase:'waiting',phaseTime:1,activeRig:'float',nibbleCount:0,tension:0};
  assert.equal(material.emissiveIntensity,0);
  assert.equal(material.color.getHexString(),'e65e3d');
  assert.equal(material.roughness,.45);
  assert.equal(material.emissive.getHexString(),'e65e3d');
  assert.ok(material.emissive.equals(material.color),'emission must match the red pigment');
  assert.ok(material.emissive.r>2*material.emissive.g&&material.emissive.g>material.emissive.b);
  assert.equal(tip.material.emissiveIntensity,.65);
  assert.equal(tip.material.emissive.getHexString(),'ffc46b');
  for(const hour of [12,19,23,6.5,12]){
    const light=lightingAt(hour);
    lake.update(0,0,light,state,rodTip,terrain,false,true);
    assert.equal(band.material,material);
    assert.equal(material.emissiveIntensity,floatBandEmissiveIntensity(light.night));
    assert.equal(material.color.getHexString(),'e65e3d');
    assert.ok(material.emissive.equals(material.color),'night lift must preserve vermilion');
    assert.equal(tip.material.emissiveIntensity,.65);
  }
  assert.equal(material.emissiveIntensity,0);
  assert.equal(scene.children.some(object=>object.isLight),false);
});

test('reflection/control render sees the unlit band and restores it, even on failure',()=>{
  const material={emissiveIntensity:floatBandEmissiveIntensity(1)};
  assert.equal(withoutFloatBandEmission(material,()=>{
    assert.equal(material.emissiveIntensity,0);
    withoutFloatBandEmission(material,()=>assert.equal(material.emissiveIntensity,0));
    assert.equal(material.emissiveIntensity,0);
    return 'rendered';
  }),'rendered');
  assert.equal(material.emissiveIntensity,.32);
  assert.throws(()=>withoutFloatBandEmission(material,()=>{throw new Error('render failed');}),/render failed/);
  assert.equal(material.emissiveIntensity,.32);
});
