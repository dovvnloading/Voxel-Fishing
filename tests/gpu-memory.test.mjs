import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {estimateTextureBytes, estimateGeometryBytes, estimateRenderTargetBytes, estimateGpuMemory} from '../src/gpu-memory.js';
import {renderPerformance} from '../scripts/review/state.mjs';

function texture(format, type, image={width:8,height:4}, extra={}) {
  return {format,type,image,generateMipmaps:false,...extra};
}

test('texture formats, component types, packed and sized internal formats', () => {
  for (const [format,type,bpp] of [
    [THREE.RGBAFormat,THREE.UnsignedByteType,4],
    [THREE.RedFormat,THREE.UnsignedByteType,1],
    [THREE.RGFormat,THREE.HalfFloatType,4],
    [THREE.RGBFormat,THREE.UnsignedByteType,3],
    [THREE.RGBAFormat,THREE.HalfFloatType,8],
    [THREE.RGBAFormat,THREE.FloatType,16],
    [THREE.RedIntegerFormat,THREE.UnsignedIntType,4],
    [THREE.RGBAFormat,THREE.UnsignedShort4444Type,2],
    [THREE.DepthFormat,THREE.UnsignedShortType,2],
    [THREE.DepthFormat,THREE.UnsignedIntType,4],
    [THREE.DepthFormat,THREE.FloatType,4],
    [THREE.DepthStencilFormat,THREE.UnsignedInt248Type,4],
    [THREE.DepthStencilFormat,THREE.FloatType,8],
  ]) assert.equal(estimateTextureBytes(texture(format,type)),32*bpp);
  assert.equal(estimateTextureBytes(texture(THREE.RGBAFormat,THREE.FloatType,undefined,{internalFormat:'RGBA16F'})),32*8);
  assert.equal(estimateTextureBytes(texture(THREE.RGBA_S3TC_DXT5_Format,THREE.UnsignedByteType,{width:5,height:3})),32);
  assert.equal(estimateTextureBytes(texture(-1,THREE.UnsignedByteType)),null);
  assert.equal(estimateTextureBytes(texture(THREE.RGBAFormat,THREE.UnsignedByteType,{width:0,height:4})),null);
});

test('generated mipmaps sum exact levels for rectangular and NPOT images', () => {
  const base = texture(THREE.RGBAFormat,THREE.UnsignedByteType);
  assert.equal(estimateTextureBytes(base),128);
  assert.equal(estimateTextureBytes({...base,generateMipmaps:true}),(32+8+2+1)*4);
  assert.equal(estimateTextureBytes({...base,image:{width:5,height:3},generateMipmaps:true}),(15+2+1)*4);
  assert.equal(estimateTextureBytes({...base,image:{width:1,height:8},generateMipmaps:true}),(8+4+2+1)*4);
  assert.equal(estimateTextureBytes({...base,mipmaps:[base.image,{width:4,height:2}]}),(32+8)*4);
  assert.equal(base.generateMipmaps,false);
});

test('cube faces and array layers persist through mips; 3D texture depth shrinks', () => {
  const base=texture(THREE.RedFormat,THREE.UnsignedByteType,{width:4,height:4},{generateMipmaps:true});
  const cube={...base,isCubeTexture:true,image:Array.from({length:6},()=>base.image)};
  assert.equal(estimateTextureBytes(cube),6*(16+4+1));
  assert.equal(estimateTextureBytes({...cube,generateMipmaps:false,mipmaps:[{}]}),6*(16+4));
  const array={...base,isDataArrayTexture:true,image:{...base.image,depth:3}};
  assert.equal(estimateTextureBytes(array),3*(16+4+1));
  assert.equal(estimateTextureBytes({...array,isData3DTexture:true,isDataArrayTexture:false}),16*3+4+1);
  const cubeCompressed={...cube,generateMipmaps:false,format:THREE.RGB_S3TC_DXT1_Format,
    image:Array.from({length:6},()=>({width:4,height:4,mipmaps:[{},{}]}))};
  assert.equal(estimateTextureBytes(cubeCompressed),6*2*8);
});

test('geometry counts attribute and index byte lengths, not vertex count or draw range', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12),3));
  geometry.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(12),3,true));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(6),1));
  geometry.setDrawRange(0,3);
  assert.equal(estimateGeometryBytes(geometry),48+12+12);
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(6),1));
  assert.equal(estimateGeometryBytes(geometry),48+12+24);
  geometry.setIndex(null);
  assert.equal(estimateGeometryBytes(geometry),48+12);
  const interleaved=new THREE.InterleavedBuffer(new Float32Array(24),6);
  geometry.setAttribute('normal',new THREE.InterleavedBufferAttribute(interleaved,3,0));
  geometry.setAttribute('extra',new THREE.InterleavedBufferAttribute(interleaved,3,3));
  assert.equal(estimateGeometryBytes(geometry),48+12+96);
});

test('targets include color, depth, multiple attachments and multisample storage', () => {
  const target=new THREE.WebGLRenderTarget(8,4,{type:THREE.HalfFloatType});
  assert.equal(estimateRenderTargetBytes(target),32*(8+4));
  target.depthTexture=new THREE.DepthTexture(8,4,THREE.UnsignedShortType);
  assert.equal(estimateRenderTargetBytes(target),32*(8+2));
  target.depthBuffer=false;
  assert.equal(estimateRenderTargetBytes(target),32*8);
  const mrt=new THREE.WebGLRenderTarget(8,4,{count:2,samples:4});
  assert.equal(estimateRenderTargetBytes(mrt),32*(4*2+4)*5);
  const cube=new THREE.WebGLCubeRenderTarget(4);
  assert.equal(estimateRenderTargetBytes(cube),6*16*(4+4));
});

test('snapshot deduplicates shared scene buffers, texture clones, and sampled targets', () => {
  const scene=new THREE.Scene();
  const image=new THREE.DataTexture(new Uint8Array(64),4,4);
  image.name='shared texture';
  const clone=image.clone();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12),3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(6),1));
  const reflection=new THREE.WebGLRenderTarget(16,16,{type:THREE.HalfFloatType});
  const material=new THREE.ShaderMaterial({uniforms:{
    mirrorSampler:{value:reflection.texture}, nested:{value:[{map:image},{map:clone}]},
  }});
  const water=new THREE.Mesh(geometry,material);
  scene.add(water,new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:image})));
  const instanced=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({map:clone}),2);
  instanced.visible=false;
  scene.add(instanced);
  const light=new THREE.DirectionalLight();
  light.shadow.map=new THREE.WebGLRenderTarget(4,4);
  light.shadow.map.depthTexture=new THREE.DepthTexture(4,4,THREE.UnsignedIntType);
  scene.add(light);
  const rt1=new THREE.WebGLRenderTarget(8,8,{type:THREE.HalfFloatType});
  const rt2=rt1.clone();
  const composer={renderTarget1:rt1,renderTarget2:rt2,readBuffer:rt1,writeBuffer:rt2,
    passes:[{material:new THREE.ShaderMaterial({uniforms:{tDiffuse:{value:rt1.texture}}})}]};
  const snapshot=estimateGpuMemory(scene,composer,water);
  assert.equal(snapshot.textureBytes,64);
  assert.equal(snapshot.geometryBytes,48+12+2*16*4);
  assert.equal(snapshot.renderTargetBytes,16*16*12+4*4*8+2*8*8*12);
  assert.equal(snapshot.totalBytes,snapshot.textureBytes+snapshot.geometryBytes+snapshot.renderTargetBytes);
  assert.equal(snapshot.top5.length,5);
  assert.deepEqual(snapshot.top5.map(x=>x.bytes),[3072,768,768,128,128]);
  assert.equal(snapshot.top5[0].name,'Water reflection');
  assert.deepEqual(snapshot.unestimatedItems,[]);
  assert.deepEqual(estimateGpuMemory(scene,composer,water),snapshot);
  rt1.setSize(4,4);
  assert.equal(estimateGpuMemory(scene,composer,water).totalBytes,snapshot.totalBytes-(64-16)*12);
});

test('review performance includes memory estimates without changing timing fields', () => {
  const snapshot={frameTimeMs:{p95:20},renderPassMs:{main:4},rendererInfo:{calls:3},
    gpuMemory:{textureBytes:64,geometryBytes:16,renderTargetBytes:128,totalBytes:208,top5:[]},
    reflectionSettings:{quality:'low',textureWidth:256,textureHeight:256,interval:3,culledLayers:[1]},spot:'willow'};
  const {spot,...performance}=snapshot;
  assert.deepEqual(renderPerformance(snapshot),performance);
  assert.equal(renderPerformance(null),null);
});
