import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld, prepareWorldGeometry } from '../src/world.js';
import { createShadowCasterController } from '../src/world/shadow-casters.js';
import { shouldCastShadow } from '../src/world/shadow-policy.js';

// Compare visible instance identity independent of batch splitting. Include
// every authored instance attribute and morph row, not only triangle counts.
function capture(group){
  const rows=[];
  group.traverseVisible(mesh=>{
    if(!mesh.isInstancedMesh||!mesh.count||!mesh.name)return;
    const attributes=Object.entries(mesh.geometry.attributes)
      .filter(([,attr])=>attr.isInstancedBufferAttribute);
    const morph=mesh.morphTexture?.image;
    for(let i=0;i<mesh.count;i++){
      const matrix=Array.from(mesh.instanceMatrix.array.subarray(i*16,i*16+16));
      const color=mesh.instanceColor?Array.from(mesh.instanceColor.array.subarray(i*3,i*3+3)):null;
      const custom=attributes.map(([key,attr])=>[key,...attr.array.subarray(i*attr.itemSize,(i+1)*attr.itemSize)]);
      const weights=morph?Array.from(morph.data.subarray(i*morph.width,(i+1)*morph.width)):null;
      const name=mesh.name,lod=mesh.userData.crownLOD,variant=mesh.userData.crownVariant;
      const triangles=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
      const identity=JSON.stringify([name,lod,variant,triangles,mesh.receiveShadow,matrix,color,custom,weights]);
      rows.push({identity,name,lod,x:matrix[12],y:matrix[13],z:matrix[14],
        size:Math.hypot(matrix[4],matrix[5],matrix[6]),casts:mesh.castShadow,
        waterlinePost:mesh.geometry.getAttribute('waterlinePost')?.array[i]});
    }
  });
  return rows;
}
const identities=rows=>rows.map(row=>row.identity).sort();
const near=(a,b)=>Math.abs(a-b)<.0001;
const select=(rows,fn)=>{
  const selected=rows.filter(fn);
  assert.ok(selected.length,'expected matching authored instances');
  return selected;
};
const playerShadows=player=>{
  const flags=[];
  player.traverse(mesh=>{if(mesh.isMesh)flags.push([mesh.uuid,mesh.castShadow]);});
  return flags;
};

test('real world changes shadow casters by tier and spot, but restores every high-tier instance',()=>{
  const scene=new THREE.Scene(),world=buildWorld(scene,{},prepareWorldGeometry());
  const {group,player,spots}=world;
  const high=capture(group),highIds=identities(high),actor=playerShadows(player);
  const spruce=group.getObjectByName('Landscape / spruce');
  const exposure=spruce.geometry.getAttribute('tipExposure');
  assert.equal(exposure.count,spruce.count);
  assert.ok(exposure.isInstancedBufferAttribute);
  assert.ok(exposure.array.includes(0)&&exposure.array.includes(1));
  assert.equal(group.getObjectByName('Landscape / grass').geometry.getAttribute('tipExposure'),undefined);
  const ropes=group.children.filter(mesh=>mesh.geometry?.type==='TubeGeometry');
  assert.ok(ropes.length>1&&ropes.every(mesh=>mesh.castShadow));
  const controller=createShadowCasterController(group);
  assert.equal(controller.setView('high',spots[0].position),false);
  assert.deepEqual(capture(group),high);
  for(const spot of spots){
    world.movePlayer(spot.id);
    for(const quality of ['balanced','low']){
      assert.equal(controller.setView(quality,spot.position),true);
      assert.equal(controller.setView(quality,spot.position),false);
      const rows=capture(group);
      assert.deepEqual(identities(rows),highIds,quality+'/'+spot.id);
      const crowns=select(rows,row=>row.lod==='near');
      assert.ok(crowns.some(row=>row.casts));
      assert.ok(crowns.some(row=>!row.casts));
      for(const row of crowns){
        const distance=Math.hypot(row.x-spot.position.x,row.z-spot.position.z);
        assert.equal(row.casts,shouldCastShadow(quality,{category:'tree',size:row.size,distance}));
      }
      assert.ok(select(rows,row=>row.lod==='far'||row.lod==='coarse').every(row=>!row.casts));
      assert.ok(select(rows,row=>/^Landscape \/ (far_|reed$|grass(Light)?$|flower$|lily$)/.test(row.name))
        .every(row=>!row.casts));
      // Reed tips share the tree's bark batch; they are ground detail.
      assert.ok(select(rows,row=>row.name==='Landscape / bark'&&near(row.size,.28)).every(row=>!row.casts));
      // Protected small dock nails, posts, cabin window/flower fittings.
      assert.ok(select(rows,row=>row.name==='Landscape / metal'&&near(row.y,.967)).every(row=>row.casts));
      assert.ok(select(rows,row=>row.waterlinePost===1).every(row=>row.casts));
      assert.ok(select(rows,row=>row.name==='Landscape / window').every(row=>row.casts));
      assert.ok(select(rows,row=>row.name==='Landscape / petal'&&near(row.z,-5.29)).every(row=>row.casts));
      // The little thermos is a prop, not part of the protected dock.
      assert.ok(select(rows,row=>row.name==='Landscape / metal'&&near(row.x,-9.1)&&near(row.y,1.23)&&near(row.z,8.6))
        .every(row=>!row.casts));
      assert.equal(ropes.filter(mesh=>!mesh.castShadow).length,1);
      assert.deepEqual(playerShadows(player),actor);
    }
  }
  // Season changes must hide both halves of seasonal leaf batches.
  world.setSeason('winter');
  const winterLow=identities(capture(group));
  assert.equal(group.getObjectByName('Wind-packed cabin roof').castShadow,true);
  controller.setView('high',spots.at(-1).position);
  assert.deepEqual(identities(capture(group)),winterLow);
  assert.ok(ropes.every(mesh=>mesh.castShadow));
  world.setSeason('summer');
  assert.deepEqual(capture(group),high);
  assert.deepEqual(playerShadows(player),actor);
});
