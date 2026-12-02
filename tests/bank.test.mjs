import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildBankData,createBankMesh} from '../src/bank.js';
test('equal-height adjacent terrain cells have no buried faces or overlapping tops',()=>{
 const d=buildBankData([{x:0,z:0,h:2},{x:3.6,z:0,h:2}],3.6,0,0);
 assert.equal(d.indices.length/6,8);
 assert.equal(d.types.filter(x=>x===0).length,8);
});
test('unequal adjacent cells have exactly one exposed internal step',()=>{
 const d=buildBankData([{x:0,z:0,h:2},{x:3.6,z:0,h:3}],3.6,0,0);
 assert.equal(d.indices.length/6,9);
 const wall=[];
 for(let i=0;i<d.pos.length;i+=12)if([0,3,6,9].every(j=>d.pos[i+j]===1.8))wall.push(d.pos.slice(i,i+12));
 assert.equal(wall.length,1);
 assert.ok(Math.abs(Math.min(wall[0][1],wall[0][4],wall[0][7],wall[0][10])-2.32)<1e-9);
});

test('an opaque snow layer covers every winter meadow cell and restores the meadow in summer',()=>{
 const cells=[{x:0,z:0,h:1},{x:2,z:0,h:1},{x:0,z:2,h:1.5}];
 for(const surface of [null,new THREE.Texture()]){
  const group=new THREE.Group();
  const bank=createBankMesh(group,cells,2,0,0,{meadow:surface,snow:surface});
  const turf=bank.mesh.material[0],pack=group.getObjectByName('Winter snowpack');
  for(const season of ['winter','summer','winter','autumn']){
   bank.setSeason(season);
   assert.equal(pack.visible,season==='winter');
   assert.equal(turf.visible,season!=='winter');
  }
  assert.equal(pack.material.transparent,false);
  assert.equal(pack.material.map,surface);
  const soil=bank.mesh.geometry.attributes, snow=pack.geometry.attributes;
  let topVertices=0;
  for(let i=0;i<soil.position.count;i++){
   if(soil.normal.getY(i)!==1)continue;
   const thickness=snow.position.getY(i)-soil.position.getY(i);
   assert.ok(thickness>.08 && thickness<.30);
   assert.equal(snow.position.getX(i),soil.position.getX(i));
   assert.equal(snow.position.getZ(i),soil.position.getZ(i));
   topVertices++;
  }
  assert.equal(topVertices,4*cells.length);
 }
});
