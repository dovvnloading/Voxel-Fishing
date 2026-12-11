import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildShoreDetail,buildDockDetail,createShoreDetail,MAX_SHORE_PARTS} from '../src/shore-detail.js';

const step=1.2,ox=-124,oz=-112;
const docks=[{"cx":-8,"cz":18.1,"length":24.1,"width":3.65,"angle":0},{"cx":-49.5,"cz":-22,"length":18,"width":2.8,"angle":-1.5707963267948966},{"cx":40,"cz":-40,"length":11.4,"width":2.8,"angle":1.5707963267948966}];
const cells=[];
for(let i=0;i<=207;i++)for(let j=0;j<=155;j++)cells.push({x:ox+i*step,z:oz+j*step,h:1+((i+j)%9)*.25});
const data=buildShoreDetail(cells,step,ox,oz,docks);

test('shore detail is seeded, varied, bounded and covers all three fishing spots',()=>{
 assert.deepEqual(data,buildShoreDetail([...cells].reverse(),step,ox,oz,docks));
 assert.ok(data.length>200);
 assert.deepEqual(new Set(data.map(s=>s.region)),new Set(['willow','pines','moonfall']));
 assert.deepEqual(new Set(data.map(s=>s.kind)),new Set(['grass','rush','fern','flower','brush','mushroom','litter']));
 assert.ok(data.reduce((sum,s)=>sum+s.parts.length,0)<=MAX_SHORE_PARTS);
 assert.equal(new Set(data.map(s=>s.cellX+','+s.cellZ)).size,data.length);
 assert.deepEqual(buildShoreDetail([],step,ox,oz,docks),[]);
});

test('every accent is supported by its rendered cell and avoids buildings and dock approaches',()=>{
 const heights=new Map(cells.map(c=>[c.x+','+c.z,c.h]));
 for(const site of data){
  assert.ok(Math.abs(site.y-heights.get(site.cellX+','+site.cellZ)-.32)<1e-9);
  assert.ok(Math.abs(site.cellX+20)>=7.4||Math.abs(site.cellZ-22)>=8.2);
  for(const d of docks){
   const c=Math.cos(d.angle),s=Math.sin(d.angle),x=site.cellX-d.cx,z=site.cellZ-d.cz;
   assert.ok(Math.abs(x*c-z*s)>=d.width/2+1.35||Math.abs(x*s+z*c)>=d.length/2+4.6);
  }
  for(const p of site.parts){
   assert.ok([p.x,p.y,p.z,p.sx,p.sy,p.sz,p.yaw,p.tilt,p.tone].every(Number.isFinite));
   assert.ok(p.sx>0&&p.sy>0&&p.sz>0);
   const a=Math.abs(Math.cos(p.yaw)),b=Math.abs(Math.sin(p.yaw));
   const hx=(p.sx*Math.abs(Math.cos(p.tilt))+p.sy*Math.abs(Math.sin(p.tilt)))/2,hz=p.sz/2;
   assert.ok(Math.abs(p.x-site.cellX)+a*hx+b*hz<=step/2+1e-6);
   assert.ok(Math.abs(p.z-site.cellZ)+b*hx+a*hz<=step/2+1e-6);
  }
 }
});

test('dock checks and fasteners are deterministic and align with the rotated docks',()=>{
 const pieces=buildDockDetail(docks);
 assert.deepEqual(pieces,buildDockDetail(docks));
 assert.ok(pieces.length>100&&pieces.length<220);
 for(const p of pieces){
  const d=docks[Number(p.region.split('-')[1])],c=Math.cos(d.angle),s=Math.sin(d.angle),x=p.x-d.cx,z=p.z-d.cz;
  assert.equal(p.yaw,d.angle);
  assert.ok(Math.abs(x*s+z*c)<=d.length/2+1e-8);
  assert.ok(Math.abs(x*c-z*s)<=d.width/2+.24);
  if(p.role!=='iron')assert.ok(p.y-p.sy/2>=.959&&p.y+p.sy/2<.98);
 }
});

test('season changes reuse instancing, remove buried greenery and preserve hardware',()=>{
 const group=new THREE.Group();
 const detail=createShoreDetail(group,cells,step,ox,oz,docks,{x:-20,z:22},'summer');
 assert.ok(group.children.length<=9);
 assert.ok(group.children.every(m=>m.isInstancedMesh&&!m.castShadow&&m.receiveShadow&&m.boundingSphere));
 const geometry=group.children.map(m=>m.geometry),matrices=group.children.map(m=>m.instanceMatrix);
 const soft=group.children.filter(m=>m.name.endsWith('/soft'));
 assert.ok(soft.length>0&&soft.every(m=>m.visible));
 const first=soft[0].instanceColor.array.slice();
 detail.setSeason('autumn');assert.notDeepEqual(soft[0].instanceColor.array,first);
 detail.setSeason('winter');assert.ok(soft.every(m=>!m.visible));
 assert.ok(group.children.filter(m=>!soft.includes(m)).every(m=>m.visible));
 detail.setSeason('summer');assert.ok(soft.every(m=>m.visible));
 assert.deepEqual(soft[0].instanceColor.array,first);
 assert.deepEqual(group.children.map(m=>m.geometry),geometry);
 assert.deepEqual(group.children.map(m=>m.instanceMatrix),matrices);
 const winter=new THREE.Group();
 createShoreDetail(winter,cells,step,ox,oz,docks,{x:-20,z:22},'winter').setSeason('spring');
 assert.ok(winter.children.every(m=>m.visible&&m.instanceColor.array.every(Number.isFinite)));
});
