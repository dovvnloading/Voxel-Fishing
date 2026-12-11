import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {CROWN_SPECIES,CONIFER_VARIANTS,buildCrownData,createConiferForest} from '../src/forest.js';
import {ALDER_VARIANTS,treeCrownVariation,buildAlderSpray,installAlderVariation} from '../src/broadleaf.js';
test('all evergreen variants have closed, deterministic surfaces with no duplicate or degenerate triangles',()=>{
 for(let kind=0;kind<CROWN_SPECIES.length;kind++)for(let variant=0;variant<CONIFER_VARIANTS;variant++)for(const far of [false,true]){
  const d=buildCrownData(kind,variant,far),edges=new Map(),faces=new Set();
  assert.deepEqual(d,buildCrownData(kind,variant,far));
  assert.ok(d.positions.every(Number.isFinite));assert.equal(d.positions.length,d.normals.length);
  assert.equal(d.positions.length/3,d.tone.length);assert.equal(d.tone.length,d.snow.length);
  for(let i=0;i<d.positions.length;i+=9){
   const p=[0,3,6].map(j=>d.positions.slice(i+j,i+j+3).map(x=>Math.round(x*1e8)).join(','));
   assert.equal(new Set(p).size,3);const face=[...p].sort().join('|');assert.ok(!faces.has(face));faces.add(face);
   for(let j=0;j<3;j++){const key=[p[j],p[(j+1)%3]].sort().join('|');edges.set(key,(edges.get(key)||0)+1);}
  }
  assert.ok([...edges.values()].every(n=>n===2));
  assert.ok(d.snow.some(x=>x>.1));assert.ok(d.snow.some(x=>x===0));
  assert.equal(d.positions.length/9,far?64:216);
 }
});

test('position-seeded crown parameters are deterministic, bounded and distributed',()=>{
  const positions=Array.from({length:128},(_,i)=>[(i%16)*3.71-28,Math.floor(i/16)*4.23-42]);
  for(const count of [CONIFER_VARIANTS,ALDER_VARIANTS]){
    const first=positions.map(([x,z])=>treeCrownVariation(x,z,count));
    const reversed=positions.slice().reverse().map(([x,z])=>treeCrownVariation(x,z,count)).reverse();
    assert.deepEqual(first,reversed);
    assert.equal(new Set(first.map(v=>v.variant)).size,count);
    for(const v of first){
      assert.ok(v.yaw>=0&&v.yaw<2*Math.PI);
      assert.ok(v.scale>=.94&&v.scale<=1.06);
      assert.ok(Math.abs(v.hue)<=.07);
      assert.ok(v.value>=.91&&v.value<=1.09);
    }
    for(const channel of ['yaw','scale','hue','value']){
      assert.ok(new Set(first.map(v=>v[channel])).size>100);
    }
  }
});

test('conifer instances use distinct variants and keep their roots, LOD and height',()=>{
  const roots=Array.from({length:48},(_,i)=>[i*2.17-51,2,i%9*3.19-18]);
  function capture(order,distant){
    const group=new THREE.Group(), forest=createConiferForest(group);
    const height=CROWN_SPECIES[1].height*(.83+.5*.31);
    for(const [x,y,z] of order){
      assert.equal(forest.plant(x,y,z,1,()=>.5,distant,.5),height);
    }
    forest.finalize();
    const result=[],matrix=new THREE.Matrix4(),color=new THREE.Color();
    for(const mesh of group.children){
      assert.equal(mesh.geometry.attributes.position.count/3,distant?64:216);
      assert.equal(mesh.castShadow,!distant);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,color);
        const pos=matrix.elements.slice(12,15);
        assert.equal(matrix.elements[5],Math.fround(height));
        result.push({pos,variant:mesh.userData.crownVariant,matrix:matrix.toArray(),color:color.toArray()});
      }
    }
    return result.sort((a,b)=>a.pos[0]-b.pos[0]);
  }
  const near=capture(roots,false);
  assert.deepEqual(near,capture(roots.slice().reverse(),false));
  assert.deepEqual(near,capture(roots,true));
  assert.deepEqual(near.map(t=>t.pos),roots.map(p=>p.map(Math.fround)));
  assert.equal(new Set(near.map(t=>t.variant)).size,CONIFER_VARIANTS);
  assert.ok(near.some(t=>t.color[0]!==t.color[2]));
  for(let kind=0;kind<CROWN_SPECIES.length;kind++){
    const shapes=Array.from({length:CONIFER_VARIANTS},(_,v)=>buildCrownData(kind,v).positions.join(','));
    assert.equal(new Set(shapes).size,CONIFER_VARIANTS);
  }
});

test('alder morph variants are deterministic and retain the original triangle counts at both LODs',()=>{
  for(const distant of [false,true]){
    const a=buildAlderSpray(distant),b=buildAlderSpray(distant);
    for(const part of ['leaves','twigs']){
      const g=a[part],same=b[part];
      assert.equal(g.index.count/3,part==='leaves'?(distant?72:192):(distant?120:216));
      assert.deepEqual(g.index.array,same.index.array);
      assert.deepEqual(g.attributes.position.array,same.attributes.position.array);
      assert.equal(g.morphAttributes.position.length,ALDER_VARIANTS-1);
      assert.equal(g.morphAttributes.normal.length,ALDER_VARIANTS-1);
      const shapes=[g.attributes.position.array.join(',')];
      for(const attribute of ['position','normal']){
        for(let i=0;i<ALDER_VARIANTS-1;i++){
          const target=g.morphAttributes[attribute][i];
          assert.equal(target.count,g.attributes[attribute].count);
          assert.ok(target.array.every(Number.isFinite));
          assert.deepEqual(target.array,same.morphAttributes[attribute][i].array);
          if(attribute==='position')shapes.push(target.array.join(','));
        }
      }
      assert.equal(new Set(shapes).size,ALDER_VARIANTS);
    }
  }
});

test('alder batches choose one shape per tree, share wood/leaf transforms and leave roots fixed',()=>{
  const material=new THREE.MeshStandardMaterial(), matrix=new THREE.Matrix4();
  const position=new THREE.Vector3(), rotation=new THREE.Quaternion(), scale=new THREE.Vector3(1.4,1.1,1.2);
  const up=new THREE.Vector3(0,1,0), anchor=new THREE.Vector3(0,-.48,0);
  const trees=Array.from({length:32},(_,i)=>Array.from({length:5},(_,j)=>{
    const angle=j*2.39996;
    position.set(i*3.9-50+Math.cos(angle),4+j*.2,i%7*4.3-20+Math.sin(angle));
    rotation.setFromAxisAngle(up,angle);
    return matrix.compose(position,rotation,scale).clone();
  }));
  const twigMatrices=trees.flat();
  const leafIndices=twigMatrices.map((_,i)=>i).filter(i=>i%5!==1);
  const shrub=new THREE.Matrix4().makeTranslation(99,2,99);
  const leafMatrices=[...leafIndices.map(i=>twigMatrices[i]),shrub];
  function createBatch(geometry,matrices){
    const mesh=new THREE.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((m,i)=>{
      mesh.setMatrixAt(i,m);
      mesh.setColorAt(i,new THREE.Color().setScalar(.95));
    });
    return mesh;
  }
  function snapshot(mesh){
    const weights={morphTargetInfluences:new Array(ALDER_VARIANTS-1).fill(0)};
    const tint=new THREE.Color();
    return Array.from({length:mesh.count},(_,i)=>{
      mesh.getMatrixAt(i,matrix);mesh.getMorphAt(i,weights);mesh.getColorAt(i,tint);
      return {matrix:matrix.toArray(),variant:weights.morphTargetInfluences.indexOf(1)+1,color:tint.toArray()};
    });
  }
  function capture(distant,leavesFirst){
    const group=new THREE.Group();
    installAlderVariation(group);
    const spray=buildAlderSpray(distant);
    const wood=createBatch(spray.twigs,twigMatrices), leaves=createBatch(spray.leaves,leafMatrices);
    if(leavesFirst)group.add(leaves,wood);
    else group.add(wood,leaves);
    return {wood:snapshot(wood),leaves:snapshot(leaves)};
  }
  const first=capture(false,true);
  assert.deepEqual(first,capture(false,false));
  assert.deepEqual(first,capture(true,false));
  assert.equal(new Set(first.wood.map(t=>t.variant)).size,ALDER_VARIANTS);
  for(let i=0;i<first.wood.length;i+=5){
    assert.equal(new Set(first.wood.slice(i,i+5).map(t=>t.variant)).size,1);
  }
  for(let i=0;i<first.wood.length;i++){
    const after=new THREE.Matrix4().fromArray(first.wood[i].matrix);
    const before=new THREE.Matrix4().fromArray(twigMatrices[i].elements.map(Math.fround));
    assert.deepEqual(after.elements.slice(12,15),before.elements.slice(12,15));
    assert.ok(anchor.clone().applyMatrix4(before).distanceTo(anchor.clone().applyMatrix4(after))<1e-6);
  }
  leafIndices.forEach((woodIndex,leafIndex)=>{
    assert.equal(first.leaves[leafIndex].variant,first.wood[woodIndex].variant);
    assert.deepEqual(first.leaves[leafIndex].matrix,first.wood[woodIndex].matrix);
  });
  const last=first.leaves.at(-1);
  assert.equal(last.variant,0);
  assert.deepEqual(last.matrix,shrub.toArray());
  assert.deepEqual(last.color,new Array(3).fill(Math.fround(.95)));
  assert.ok(first.leaves.slice(0,-1).some(t=>t.color[0]!==t.color[2]));
});
