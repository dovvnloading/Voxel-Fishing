import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoley} from '../src/foley.js';

test('the take bank retries a failed download and a damaged decode on later gestures',async t=>{
  let now=1000, downloads=0, decodes=0;
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async()=>{
    downloads++;
    return new Response(new Uint8Array([1]),{status:downloads===1?503:200});
  });
  const context={async decodeAudioData(){
    if(++decodes===1)throw new Error('Incomplete audio');
    return {duration:20};
  }};
  const foley=createFoley();
  assert.equal(await foley.preload(),null);
  assert.equal(await foley.prepare(context),false);
  assert.equal(downloads,1);
  now+=4100;
  assert.equal(await foley.prepare(context),false);
  now+=4100;
  const ready=await Promise.all([foley.prepare(context),foley.prepare(context)]);
  assert.deepEqual(ready,[true,true]);
  assert.equal(downloads,3);
  assert.equal(decodes,2);
});
