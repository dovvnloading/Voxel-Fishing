import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDGES, ridgeHeight, buildRidgeData, emitBroadleaf } from '../src/landscape.js';

const rand=(x,z=0,s=0)=>{
  const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453123;
  return n-Math.floor(n);
};

test('the three ridges have bounded, deterministic faceted relief and exposed geometry',()=>{
  let totalTriangles=0;
  for(const ridge of RIDGES){
    assert.equal(ridgeHeight(ridge,ridge.profile[0][0]-1,0),0);
    assert.equal(ridgeHeight(ridge,ridge.profile.at(-1)[0]+1,0),0);
    const data=buildRidgeData(ridge);
    const n=data.positions.length/3;
    assert.ok(data.cells>500);
    assert.equal(data.normals.length,n*3);
    assert.equal(data.colors.length,n*3);
    assert.equal(data.snow.length,n*2);
    assert.ok(data.positions.every(Number.isFinite));
    assert.ok(data.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    assert.ok(data.snow.every(v=>v>=0&&v<=1));
    assert.ok(data.indices.every(i=>Number.isInteger(i)&&i>=0&&i<n));
    assert.equal(data.indices.length%6,0);
    assert.ok(data.indices.length/3 < data.cells*10);
    assert.ok(n < data.indices.length/3, 'ridge corners should be shared across faces');
    const second=buildRidgeData(ridge);
    assert.deepEqual(second.positions,data.positions);
    assert.deepEqual(second.indices,data.indices);
    totalTriangles+=data.indices.length/3;
  }
  assert.ok(totalTriangles<80000);
});

test('all exposed ridge faces are non-degenerate and point outward',()=>{
  for(const ridge of RIDGES){
    const {positions,normals,indices}=buildRidgeData(ridge);
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3).map(j=>positions.slice(j*3,j*3+3));
      const u=b.map((v,j)=>v-a[j]),v=c.map((w,j)=>w-a[j]);
      const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      for(const j of indices.slice(i,i+3)){
        const alignment=cross[0]*normals[j*3]+cross[1]*normals[j*3+1]+cross[2]*normals[j*3+2];
        assert.ok(alignment>0,'a ridge vertex was shaded from the opposite pitch');
      }
    }
  }
});

test('the foothills cannot occupy the playable basin and snow remains localized',()=>{
  const foothill=RIDGES[2];
  for(let x=-115;x<=115;x+=2.5) for(let z=-102;z<=30;z+=2.5){
    assert.equal(ridgeHeight(foothill,x,z),0);
  }
  for(const ridge of RIDGES){
    const d=buildRidgeData(ridge);
    let tops=0,permanent=0,winter=0;
    for(let i=0;i<d.normals.length/3;i++){
      if(d.normals[i*3+1]<.5)continue;
      tops++;if(d.snow[i*2]>.3)permanent++;if(d.snow[i*2+1]>.3)winter++;
    }
    assert.ok(winter>permanent);
    assert.ok(winter<tops);
    if(ridge===foothill)assert.equal(permanent,0);
    else assert.ok(permanent>0);
  }
});

test('broadleaf crowns remain finite and deterministic',()=>{
 for(let i=0;i<200;i++){
  const a=[],b=[],args=[rand,i*.41,2,i*.67,.5+i%9*.12];
  emitBroadleaf((key,...v)=>a.push([key,...v]),...args);
  emitBroadleaf((key,...v)=>b.push([key,...v]),...args);
  assert.deepEqual(a,b);assert.ok(a.length<=16);
  for(const [key,...v] of a){assert.ok(v.every(Number.isFinite));assert.ok(v.slice(3,6).every(x=>x>0));}
 }
});
