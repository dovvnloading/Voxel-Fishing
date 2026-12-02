import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBankData} from '../src/bank.js';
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
