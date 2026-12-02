import test from 'node:test';
import assert from 'node:assert/strict';
import {clientToNdc} from '../src/viewport.js';

test('cast aiming uses the canvas, not the surrounding window or dock',()=>{
  const desktop={left:0,top:0,width:1160,height:810};
  assert.deepEqual(clientToNdc(580,405,desktop),{x:0,y:0});
  assert.deepEqual(clientToNdc(1160,810,desktop),{x:1,y:-1});
  const portrait={left:12,top:24,width:366,height:558};
  assert.deepEqual(clientToNdc(195,303,portrait),{x:0,y:0});
  assert.deepEqual(clientToNdc(12,24,portrait),{x:-1,y:1});
  assert.deepEqual(clientToNdc(378,582,portrait),{x:1,y:-1});
});

test('a collapsed viewport never produces non-finite pointer coordinates',()=>{
  assert.deepEqual(clientToNdc(100,100,{left:0,top:0,width:0,height:0}),{x:0,y:0});
});
