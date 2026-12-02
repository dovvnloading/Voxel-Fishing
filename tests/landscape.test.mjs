import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDGES, ridgeHeight, buildRidgeData, emitConifer, emitBroadleaf } from '../src/landscape.js';

const rand=(x,z=0,s=0)=>{
  const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453123;
  return n-Math.floor(n);
};

test('the three ridges have bounded, deterministic terraced relief and exposed geometry',()=>{
  let totalTriangles=0;
  for(const ridge of RIDGES){
    assert.equal(ridgeHeight(ridge,ridge.profile[0][0]-1,0),0);
    assert.equal(ridgeHeight(ridge,ridge.profile.at(-1)[0]+1,0),0);
    const data=buildRidgeData(ridge);
    const n=data.positions.length/3;
    assert.ok(data.cells>1000);
    assert.equal(data.normals.length,n*3);
    assert.equal(data.colors.length,n*3);
    assert.equal(data.snow.length,n*2);
    assert.ok(data.positions.every(Number.isFinite));
    assert.ok(data.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    assert.ok(data.snow.every(v=>v>=0&&v<=1));
    assert.ok(data.indices.every(i=>Number.isInteger(i)&&i>=0&&i<n));
    assert.equal(data.indices.length%6,0);
    assert.ok(data.indices.length/3 < data.cells*10);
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
      const normal=normals.slice(indices[i]*3,indices[i]*3+3);
      assert.ok(cross.reduce((sum,x,j)=>sum+x*normal[j],0)>0);
    }
  }
});

test('forest silhouettes vary reproducibly, and distant crowns stay cheaper',()=>{
  const allowed=new Set(['bark','pine','pineLight','pineDark','leaf','leafLight','snow']);
  const signatures=new Set();
  for(let i=0;i<120;i++){
    const args=[rand,i+1,3,i*.73,.72+(i%5)*.12,.4];
    const collect=(fn,...params)=>{
      const boxes=[];
      fn((key,...v)=>{
        assert.ok(allowed.has(key));
        assert.ok(v.every(Number.isFinite));
        assert.ok(v.slice(3,6).every(x=>x>0));
        boxes.push([key,...v]);
      },...params);
      return boxes;
    };
    const close=collect(emitConifer,...args,false);
    const far=collect(emitConifer,...args,true);
    assert.deepEqual(collect(emitConifer,...args,false),close);
    assert.ok(far.length<close.length);
    assert.ok(close.length<=45);
    assert.ok(far.length<=18);
    assert.ok(collect(emitBroadleaf,...args).length<=16);
    signatures.add(close.length);
  }
  assert.ok(signatures.size>=3);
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
      if(d.normals[i*3+1]!==1)continue;
      tops++;if(d.snow[i*2]>.3)permanent++;if(d.snow[i*2+1]>.3)winter++;
    }
    assert.ok(winter>permanent);
    assert.ok(winter<tops);
    if(ridge===foothill)assert.equal(permanent,0);
    else assert.ok(permanent>0);
  }
});

test('conifer tips and snow shelves have supporting geometry',()=>{
  // Conservative support check for the vertical tips; use the full set of
  // shapes across hundreds of deterministic seeds and size ranges.
  for(let i=0;i<400;i++)for(const distant of [false,true]){
    const boxes=[];
    emitConifer((key,...v)=>boxes.push([key,...v]),rand,i*.41,2,i*.67,.5+i%9*.12,.4,distant);
    const [tip]=boxes.slice(-1);
    assert.equal(tip[0],'pineLight');
    const bottom=tip[2]-tip[5]/2;
    assert.ok(boxes.slice(0,-1).some(b=>b[0].startsWith('pine')&&b[2]+b[5]/2>=bottom&&b[2]<tip[2]&&Math.hypot(b[1]-tip[1],b[3]-tip[3])<.5));
    for(const cap of boxes.filter(b=>b[0]==='snow')){
      const parent=boxes.find(b=>b[0].startsWith('pine')&&
        Math.abs(b[1]-cap[1])<1e-6&&Math.abs(b[3]-cap[3])<1e-6&&
        Math.abs((b[2]+b[5]/2)-(cap[2]-cap[5]/2))<1e-6&&
        b[4]>=cap[4]&&b[6]>=cap[6]&&b[8]===cap[8]);
      assert.ok(parent,'snow shelf is missing its supporting branch');
    }
  }
});
