import test from 'node:test';
import assert from 'node:assert/strict';
import {CROWN_SPECIES,buildCrownData} from '../src/forest.js';
test('all evergreen variants have closed, deterministic surfaces with no duplicate or degenerate triangles',()=>{
 for(let kind=0;kind<CROWN_SPECIES.length;kind++)for(let variant=0;variant<2;variant++)for(const far of [false,true]){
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
  if(far)assert.ok(d.positions.length<buildCrownData(kind,variant,false).positions.length);
 }
});
