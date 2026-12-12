import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildBankData,buildBankUVs,createBankMesh} from '../src/bank.js';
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

test('bank UVs follow the dominant plane at two world units per tile on every face orientation',()=>{
 const cases=[
  // X walls: Z runs horizontally, Y vertically.
  {axis:0,vertices:[[10,-4,-6],[10,4,-6],[10,4,0],[10,-4,0]],
   expected:[2,-2,2,2,5,2,5,-2]},
  // Y faces: X and Z span the horizontal plane.
  {axis:1,vertices:[[-6,10,-4],[-6,10,4],[0,10,4],[0,10,-4]],
   expected:[-3,-2,-3,2,0,2,0,-2]},
  // Z walls: X runs horizontally, Y vertically.
  {axis:2,vertices:[[-6,-4,10],[-6,4,10],[0,4,10],[0,-4,10]],
   expected:[2,-2,2,2,5,2,5,-2]}
 ];
 for(const {axis,vertices,expected} of cases)for(const sign of [-1,1]){
  const normal=[0,0,0];normal[axis]=sign;
  const uv=buildBankUVs(vertices.flat(),vertices.flatMap(()=>normal));
  assert.deepEqual(Array.from(uv),expected);
  const u=Array.from(uv).filter((_,i)=>i%2===0);
  const v=Array.from(uv).filter((_,i)=>i%2===1);
  assert.equal(Math.max(...u)-Math.min(...u),3);
  assert.equal(Math.max(...v)-Math.min(...v),4);
 }
});

// Collect the uploaded coordinates and UVs along a specified face edge.
function edgeUVs(data,axis,sign,edgeAxis,edge){
 const uv=buildBankUVs(data.pos,data.normal),result=[];
 for(let i=0;i<data.types.length;i++){
  const p=data.pos.slice(i*3,i*3+3).map(Math.fround);
  if(data.normal[i*3+axis]===sign&&p[edgeAxis]===edge){
   result.push([...p,uv[i*2],uv[i*2+1]]);
  }
 }
 return result.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
}

test('bank UVs agree on shared top and cliff edges within a mesh and across chunk origins',()=>{
 const step=1.2;
 const a={x:-3.6,z:2.4,h:5},b={x:-2.4,z:2.4,h:5},c={x:-3.6,z:3.6,h:5};
 const chunk=cell=>buildBankData([cell],step,cell.x,cell.z);
 const first=chunk(a);
 for(const [other,edgeAxis,wallAxis] of [[b,0,2],[c,2,0]]){
  const second=chunk(other);
  const combined=buildBankData([a,other],step,a.x,a.z);
  const edge=Math.fround((edgeAxis===0?a.x:a.z)+step/2);
  for(const [axis,sign] of [[1,1],[wallAxis,-1],[wallAxis,1]]){
   const left=edgeUVs(first,axis,sign,edgeAxis,edge);
   const right=edgeUVs(second,axis,sign,edgeAxis,edge);
   assert.equal(left.length,2);
   assert.deepEqual(left,right);
   assert.deepEqual(edgeUVs(combined,axis,sign,edgeAxis,edge),
     [left[0],left[0],left[1],left[1]]);
  }
 }
 // A hard vertical corner changes projection plane, but not UV phase.
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const x=Math.fround(a.x+sx*step/2),z=Math.fround(a.z+sz*step/2);
  const xWall=edgeUVs(first,0,sx,2,z);
  const zWall=edgeUVs(first,2,sz,0,x);
  assert.equal(xWall.length,2);
  assert.deepEqual(xWall,zWall);
 }
});

test('bank mesh uploads the generated UVs and preserves the snowpack UVs and geometry counts',()=>{
 const cells=[{x:0,z:0,h:5},{x:1.2,z:0,h:2}];
 const d=buildBankData(cells,1.2,0,0),group=new THREE.Group();
 const {mesh}=createBankMesh(group,cells,1.2,0,0);
 const geo=mesh.geometry,snow=group.getObjectByName('Winter snowpack').geometry;
 assert.deepEqual(geo.attributes.uv.array,buildBankUVs(d.pos,d.normal));
 assert.deepEqual(geo.attributes.position.array,Float32Array.from(d.pos));
 assert.deepEqual(geo.attributes.normal.array,Float32Array.from(d.normal));
 assert.equal(geo.index.count,d.indices.length);
 assert.equal(geo.attributes.uv.count,geo.attributes.position.count);
 assert.equal(snow.attributes.position.count,geo.attributes.position.count);
 assert.equal(snow.index.count,d.indices.length);
 const oldUV=[];
 for(let i=0;i<d.types.length;i++){
  const [x,y,z]=d.pos.slice(i*3,i*3+3);
  if(d.types[i]===0)oldUV.push(x*.22,z*.22);
  else oldUV.push((d.normal[i*3]===0?x:z)*.21,y*.38);
 }
 assert.deepEqual(snow.attributes.uv.array,Float32Array.from(oldUV));
});
