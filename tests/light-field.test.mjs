import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { ambient,makeVolume,sphere,illuminate } from '../scripts/light-volume.mjs';
import { hours,fields,blendKeys,fieldBytes } from '../src/light-field.js';

test('sun and moon weights are continuous and energy preserving',()=>{
  const weights=new Float32Array(6);
  for(const [i,h] of hours.entries())assert.equal(blendKeys(h,weights)[i],1);
  for(let t=0;t<=24;t+=.125){
    blendKeys(t,weights);
    assert.ok(weights.every(x=>x>=0&&x<=1));
    assert.ok(Math.abs(weights.reduce((a,b)=>a+b)-1)<1e-6);
  }
  assert.deepEqual([...blendKeys(0,weights)],[...blendKeys(24,weights)]);
  for(const {size:[w,h,d]} of fields)assert.ok(Math.max(w,h*2,d)<=256);
});

test('nearby walls reduce ambient visibility and a roof blocks the sun but not open terrain',()=>{
  const grid=makeVolume({size:[24,18,17],min:[0,0,0],step:.25});
  const {cells,w,h,d}=grid,rays=sphere(grid);
  const at=(x,y,z)=>x+w*(y+h*z);
  for(let x=0;x<w;x++)for(let z=0;z<d;z++){
    cells[at(x,1,z)]=255;
    if(x<9)cells[at(x,7,z)]=255;
    for(let y=1;y<=7;y++)if(x===2||z===2)cells[at(x,y,z)]=255;
  }
  const floor=ambient(grid,rays,17,2,10);
  const corner=ambient(grid,rays,3,2,3);
  assert.ok(corner<floor-.2);
  const data=illuminate(grid,hours.map(()=>new Vector3(0,1,0)),[new Vector3(4,1,2)]);
  assert.equal(data.length,fieldBytes(grid));
  const sample=(x,channel)=>data[4*at(x,2+(channel>=4?h:0),20)+channel%4];
  for(let c=0;c<6;c++){
    assert.equal(sample(5,c),0);
    assert.equal(sample(17,c),255);
  }
  assert.ok(sample(17,7)>sample(5,7));
});
