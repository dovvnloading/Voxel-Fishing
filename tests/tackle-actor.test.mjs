import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createTackleActor } from '../src/tackle-actor.js';
import { buildFishGeometry } from '../src/catch-fish.js';

test('tackle uses one reusable leader with exact endpoints and exclusive rig hardware',()=>{
  const scene=new Scene(),actor=createTackleActor(scene);
  const start=new Vector3(3.2,1.4,-2.6),end=new Vector3(3.7,.2,-2.4);
  const leader=scene.getObjectByName('Tackle leader'),lure=scene.getObjectByName('Rig hardware');
  const before=scene.children.length;
  for(const [rig,hardware] of [['float','Float bead'],['spinner','Spinner blade'],['bottom','Bottom sinker']]){
    actor.update(rig,start,end,2.2,true);
    const d=actor.diagnostics();
    assert.equal(d.rig,rig);assert.equal(d.hooked,true);
    assert.ok(d.attachmentError<1e-5);
    assert.deepEqual(d.start,start.toArray());assert.deepEqual(d.end,end.toArray());
    assert.ok(Math.abs(d.leaderLength-start.distanceTo(end))<1e-10);
    assert.equal(lure.position.distanceTo(end),0);
    const p=leader.geometry.attributes.position;
    assert.ok(new Vector3().fromBufferAttribute(p,0).distanceTo(start)<1e-5);
    assert.ok(new Vector3().fromBufferAttribute(p,8).distanceTo(end)<1e-5);
    for(const name of ['Float bead','Spinner blade','Bottom sinker'])assert.equal(lure.getObjectByName(name).visible,name===hardware);
    assert.equal(scene.children.length,before);
  }
  actor.update('float',start,start,0,false);
  assert.ok(lure.quaternion.toArray().every(Number.isFinite));
  actor.hide();
  assert.equal(actor.diagnostics().visible,false);
  assert.equal(leader.visible,false);assert.equal(lure.visible,false);
});

test('fish volume carries its own silhouette-derived snout anchor',()=>{
  const rows=['000000','001110','011110','000110'];
  const g=buildFishGeometry(rows.join('').split('').map(Number),6,4);
  try{
    const p=g.userData.mouth;
    assert.ok(Math.abs(p.x+1/3)<1e-10);
    assert.ok(Math.abs(p.y+1/36)<1e-10);
    assert.equal(p.z,0);
  }finally{g.dispose();}
});
