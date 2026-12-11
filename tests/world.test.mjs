import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildWorld, prepareWorldGeometry } from '../src/world.js';
import { framingForPlay } from '../src/composition.js';
import { lightingAt } from '../src/atmosphere.js';
import { selectFoliageLOD } from '../src/landscape.js';

// Capture geometry at the authored play framing, without WebGL or shadow passes.
function meshTriangles(mesh){
  const geo=mesh.geometry;
  return (geo.index?.count??geo.attributes.position.count)/3*(mesh.isInstancedMesh?mesh.count:1);
}

function meshBounds(mesh){
  if(mesh.isInstancedMesh){
    mesh.computeBoundingBox();
    return mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  }
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
}

// Canonicalize bounds to the precision of the uploaded vertex/instance data.
// The fixture is compared exactly, with no epsilon or auto-update path.
function bounds(box){
  return [...box.min.toArray(),...box.max.toArray()].map(n=>{
    if(!Number.isFinite(n))throw new Error('Non-finite geometry bounds');
    return Math.fround(n)||0;
  });
}

function captureWorldGeometry(){
  const scene=new THREE.Scene();
  const world=buildWorld(scene,{},prepareWorldGeometry());
  world.group.updateMatrixWorld(true);
  const batches=[],farRoots=[],matrix=new THREE.Matrix4();
  world.group.traverse(mesh=>{
    if(mesh.isInstancedMesh&&mesh.name&&mesh.count){
      batches.push({key:mesh.name,count:mesh.count,triangles:meshTriangles(mesh),bounds:bounds(meshBounds(mesh))});
      if(mesh.userData.crownLOD==='far')for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        farRoots.push({key:mesh.name,x:matrix.elements[12],z:matrix.elements[14]});
      }
    }
  });
  // Individual non-instanced scenery meshes include the ropes and cabin roof.
  const structures=world.group.children.filter(mesh=>mesh.isMesh&&!mesh.isInstancedMesh).map(mesh=>({
    key:mesh.name||mesh.geometry.type,triangles:meshTriangles(mesh),bounds:bounds(meshBounds(mesh))
  }));
  const spots={};
  for(const season of ['summer','winter']){
    world.setSeason(season);
    for(const spot of world.spots){
      world.movePlayer(spot.id);
      world.update(0,0,lightingAt(12,season));
      world.group.updateMatrixWorld(true);
      const frame=framingForPlay(spot,1280,720);
      const camera=new THREE.PerspectiveCamera(frame.fov,1280/720,1,1000);
      camera.position.fromArray(frame.position);
      camera.lookAt(...frame.target);
      camera.updateMatrixWorld(true);
      // The real renderer calls this hook before collecting renderables.
      // Exercise the same high-tier selection without WebGL.
      scene.onBeforeRender(null,scene,camera);
      scene.onAfterRender(null,scene,camera);
      const activeCrowns=[];
      world.group.traverse(mesh=>{
        if(mesh.isInstancedMesh&&mesh.count&&isCrown(mesh.name)){
          activeCrowns.push({key:mesh.name,count:mesh.count,triangles:meshTriangles(mesh)});
        }
      });
      const expectedFar=new Map();
      for(const {key,x,z} of farRoots){
        const lod=selectFoliageLOD(Math.hypot(x-camera.position.x,z-camera.position.z),'high');
        const id=key+'/'+(lod==='coarse'?36:64);
        const count=expectedFar.get(id)||0;
        expectedFar.set(id,count+1);
      }
      const frustum=new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const viewBounds=new THREE.Box3(),worldBounds=new THREE.Box3(),batchKeys=[];
      let triangles=0,worldTriangles=0;
      world.group.traverseVisible(mesh=>{
        if(!mesh.isMesh)return;
        const box=meshBounds(mesh),count=meshTriangles(mesh);
        worldBounds.union(box);
        worldTriangles+=count;
        if(mesh.frustumCulled){
          if(mesh.isInstancedMesh)mesh.computeBoundingSphere();
          else mesh.geometry.computeBoundingSphere();
          if(!frustum.intersectsObject(mesh))return;
        }
        viewBounds.union(box);
        triangles+=count;
        if(mesh.isInstancedMesh&&mesh.name)batchKeys.push(mesh.name);
      });
      spots[season+'/'+spot.id]={
        triangles,worldTriangles,batchKeys,activeCrowns,expectedFar,viewBounds:bounds(viewBounds),worldBounds:bounds(worldBounds),
        playerBounds:bounds(new THREE.Box3().setFromObject(world.player))
      };
    }
  }
  return {batches,structures,spots};
}

// Recorded on main at 975dbdd77dd68106d5d302a1799617aa3cdda4ac, after PR #15 and before WP-1.3.
// Captured using the project's Node 24 CI runtime.
const expected=JSON.parse(readFileSync(new URL('./fixtures/world-geometry.json',import.meta.url),'utf8'));

// WP-3.6 intentionally changes crown bounds and conifer variant batching.
// Retain the original fixture for every unaffected mesh and the total
// budget; compare crown counts by species/LOD rather than by variant batch.
const isCrown=key=>key.startsWith('Voxel canopy / ')||
  /^Landscape \/ (far_)?(leaf|leafLight|twig)$/.test(key);

function crownCounts(batches){
  const totals=new Map();
  for(const {key,count,triangles} of batches.filter(b=>isCrown(b.key))){
    const lod=triangles/count, id=key+'/'+lod;
    const total=totals.get(id)||{count:0,triangles:0};
    total.count+=count;total.triangles+=triangles;totals.set(id,total);
  }
  return [...totals.entries()].sort(([a],[b])=>a.localeCompare(b));
}

test('world geometry retains the baseline outside crowns and stays within the view triangle budget',()=>{
  const actual=captureWorldGeometry();
  assert.deepEqual(actual.structures,expected.structures);
  assert.deepEqual(actual.batches.filter(b=>!isCrown(b.key)),expected.batches.filter(b=>!isCrown(b.key)));
  assert.deepEqual(crownCounts(actual.batches),crownCounts(expected.batches));
  assert.deepEqual(Object.keys(actual.spots),Object.keys(expected.spots));
  for(const [key,view] of Object.entries(actual.spots)){
    const baseline=expected.spots[key];
    // Near conifers and alder retain their exact baseline counts. The
    // original far conifers partition by species into 64/36-triangle LODs.
    const farConifer=({key,triangles,count})=>key.startsWith('Voxel canopy / ')&&triangles/count!==216;
    assert.deepEqual(crownCounts(view.activeCrowns.filter(b=>!farConifer(b))),
      crownCounts(expected.batches.filter(b=>!farConifer(b))),key);
    const actualFar=crownCounts(view.activeCrowns.filter(farConifer));
    const wanted=[...view.expectedFar.entries()].sort(([a],[b])=>a.localeCompare(b));
    assert.deepEqual(actualFar.map(([id,value])=>[id,value.count]),wanted,key);
    const merged=actualFar.filter(([id])=>id.endsWith('/36')).reduce((sum,[,v])=>sum+v.count,0);
    assert.ok(merged>0,key);
    assert.equal(view.worldTriangles,baseline.worldTriangles-merged*(64-36),key);
    assert.ok(view.triangles<=baseline.triangles,key);
    assert.deepEqual(view.batchKeys.filter(k=>!isCrown(k)),baseline.batchKeys.filter(k=>!isCrown(k)),key);
    assert.deepEqual(view.playerBounds,baseline.playerBounds,key);
    assert.deepEqual(view.worldBounds,baseline.worldBounds,key);
    assert.deepEqual(view.viewBounds,baseline.viewBounds,key);
  }
});
