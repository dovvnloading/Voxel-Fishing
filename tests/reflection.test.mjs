import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getReflectionConfig, createReflectionCadence } from '../src/lake.js';
import { MAIN_ONLY_LAYER, MIRROR_ONLY_LAYER, REFLECTION_CAMERA_MASK,
  CULLED_REFLECTION_CATEGORIES, reflectionDetailCategory, markReflectionDetail,
  tagWorldReflectionLayers } from '../src/world/reflection-layers.js';
import { registerShadowBoxes, tagShadowBoxes, createShadowCasterController } from '../src/world/shadow-casters.js';

test('reflection tier resolution and stationary cadence stay within bounds',()=>{
  for(const mobile of [false,true]){
    const tiers=['high','balanced','low'].map(q=>getReflectionConfig(q,mobile));
    assert.deepEqual(tiers.map(t=>t.interval),[1,2,3]);
    assert.deepEqual(tiers.map(t=>t.textureWidth),mobile?[384,320,256]:[512,384,256]);
    for(const t of tiers){
      assert.ok(Number.isInteger(t.textureWidth)&&t.textureWidth>=256&&t.textureWidth<=512);
      assert.equal(t.textureWidth,t.textureHeight);
      assert.deepEqual(t.culledLayers,[MAIN_ONLY_LAYER]);
      assert.deepEqual(t.culledCategories,CULLED_REFLECTION_CATEGORIES);
      assert.ok((REFLECTION_CAMERA_MASK&(1<<MAIN_ONLY_LAYER))===0);
      assert.ok(REFLECTION_CAMERA_MASK&1);
      assert.ok(REFLECTION_CAMERA_MASK&(1<<MIRROR_ONLY_LAYER));
    }
  }
  assert.throws(()=>getReflectionConfig('unknown'),RangeError);
});

test('detail classification never removes protected authored shapes or unknown batches',()=>{
  const culled=[
    ['metal','dock',.055,'nails'],['metal','structure',.055,'nails'],
    ['reed','ground',1.1,'reeds'],['bark','ground',.28,'reeds'],
    ['stone','rock',.8,'small-rocks'],['woodDark','prop',2.6,'fieldwork-props'],
    ['grass','ground',.55,'low-vegetation'],
  ];
  for(const [key,category,size,wanted] of culled){
    assert.equal(reflectionDetailCategory(key,{category,size}),wanted);
    assert.ok(CULLED_REFLECTION_CATEGORIES.includes(wanted));
  }
  for(const [key,category,size] of [
    ['bark','tree',.2],['leaf','tree',.15],['bark','ground',1.1],
    ['stoneDark','rock',2.4],['stoneDark','cabin',.7],
    ['woodDark','dock',.3],['wood','dock',2.8],['metal','structure',.61],
    ['bank','bank',.25],['sky','sky',1],['mountains','mountains',1],
    ['float','float',.19],['line','line',.025],['leader','line',.01],['other','unknown',.01],
  ])assert.equal(reflectionDetailCategory(key,{category,size}),null,key+'/'+category);
  for(const protectedName of ['trees','banks','docks','cabin','mountains','sky','float','line'])
    assert.ok(!CULLED_REFLECTION_CATEGORIES.includes(protectedName));
});

test('cadence refreshes first draw, at tier interval, and on camera/projection or spot changes',()=>{
  for(const quality of ['high','balanced','low']){
    const {interval}=getReflectionConfig(quality);
    const controller=createReflectionCadence(),camera=new THREE.PerspectiveCamera(45,1,1,1000);
    camera.updateMatrixWorld(true);
    assert.ok(controller.shouldRefresh(camera,interval));
    controller.rendered(camera);
    for(let i=1;i<interval;i++)assert.equal(controller.shouldRefresh(camera,interval),false);
    assert.ok(controller.shouldRefresh(camera,interval));controller.rendered(camera);
    camera.position.x+=.01;camera.updateMatrixWorld(true);
    assert.ok(controller.shouldRefresh(camera,interval),'camera translation');controller.rendered(camera);
    camera.rotation.y+=.001;camera.updateMatrixWorld(true);
    assert.ok(controller.shouldRefresh(camera,interval),'camera rotation');controller.rendered(camera);
    camera.fov=50;camera.updateProjectionMatrix();
    assert.ok(controller.shouldRefresh(camera,interval),'FOV');controller.rendered(camera);
    camera.aspect=2;camera.updateProjectionMatrix();
    assert.ok(controller.shouldRefresh(camera,interval),'aspect');controller.rendered(camera);
    controller.invalidate();
    assert.ok(controller.shouldRefresh(camera,interval),'spot/quality change');
    assert.ok(controller.shouldRefresh(camera,interval),'dirty until actually rendered');
    controller.rendered(camera);
  }
});

test('mixed batches retain the original main rows and only protected rows reflect',()=>{
  const group=new THREE.Group(),box=()=>{};
  registerShadowBoxes(group,box);
  tagShadowBoxes(box,'cabin')('stoneDark',0,0,0,8,.7,7);
  tagShadowBoxes(box,'rock')('stoneDark',5,0,0,.6,.6,.6);
  tagShadowBoxes(box,'rock')('stoneDark',10,0,0,2,2,2);
  const geometry=new THREE.BoxGeometry();
  const material=new THREE.MeshStandardMaterial(),mesh=new THREE.InstancedMesh(geometry,material,3);
  mesh.name='Landscape / stoneDark';mesh.castShadow=mesh.receiveShadow=true;
  const matrix=new THREE.Matrix4();
  for(let i=0;i<3;i++){
    mesh.setMatrixAt(i,matrix.makeTranslation(i*5,0,0));
    mesh.setColorAt(i,new THREE.Color(i*.25,.5,.5));
  }
  group.add(mesh);
  const before=mesh.instanceMatrix.array.slice(),colors=mesh.instanceColor.array.slice();
  const shadows=createShadowCasterController(group);
  const rope=new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(),new THREE.Vector3(0,1,0))),material);
  const protectedBank=new THREE.Mesh(geometry,material);protectedBank.name='Bank';
  group.add(rope,protectedBank);
  const stats=tagWorldReflectionLayers(group),mirror=mesh.children[0];
  assert.equal(stats.mixedBatches,1);assert.equal(stats.culledByCategory['small-rocks'],1);
  assert.equal(stats.culledByCategory.rope,1);
  assert.equal(mesh.layers.mask,1<<MAIN_ONLY_LAYER);assert.equal(mirror.layers.mask,1<<MIRROR_ONLY_LAYER);
  assert.equal(rope.layers.mask,1<<MAIN_ONLY_LAYER);assert.equal(protectedBank.layers.mask,1);
  assert.equal(mesh.count,3);assert.deepEqual(mesh.instanceMatrix.array,before);
  assert.deepEqual(mesh.instanceColor.array,colors);assert.equal(mirror.count,2);
  assert.equal(mirror.geometry,mesh.geometry);assert.equal(mirror.material,mesh.material);
  mirror.getMatrixAt(1,matrix);assert.equal(matrix.elements[12],10);
  assert.equal(mirror.receiveShadow,true);assert.equal(mirror.castShadow,false);
  // The live shadow policy may split the original; the mirror subset
  // remains independent and shadow partitions inherit the main-only layer.
  shadows.setView('low',{x:0,z:0});
  assert.equal(mirror.count,2);mirror.getMatrixAt(1,matrix);assert.equal(matrix.elements[12],10);
  assert.ok(mesh.children.filter(m=>m!==mirror).every(m=>m.layers.mask===1<<MAIN_ONLY_LAYER));
  shadows.setView('high',{x:0,z:0});
  assert.equal(mesh.count,3);assert.deepEqual(mesh.instanceMatrix.array,before);
  assert.equal(tagWorldReflectionLayers(group),stats);
});

test('tagging a tackle group reaches hardware children but not the float or line',()=>{
  const tackle=new THREE.Group(),hook=new THREE.Mesh(),blade=new THREE.Mesh();
  tackle.add(hook,blade);
  const float=new THREE.Group(),line=new THREE.Line();
  assert.equal(markReflectionDetail(tackle,'tackle-hardware'),2);
  assert.ok([tackle,hook,blade].every(o=>o.layers.mask===1<<MAIN_ONLY_LAYER));
  assert.equal(float.layers.mask,1);assert.equal(line.layers.mask,1);
});
