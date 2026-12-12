import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createTackleActor } from '../src/tackle-actor.js';
import { buildCatchModel } from '../src/fish-model.js';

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

test('the hook sits on the upper lip even when barbels project beyond the snout',()=>{
  const {geometry,texture}=buildCatchModel('moonveil-catfish');
  try{
    geometry.computeBoundingBox();
    const lip=geometry.userData.mouth;
    assert.ok(geometry.boundingBox.min.x<lip.x-.004);
    assert.ok(lip.x<-.49&&lip.y<0);
    assert.equal(lip.z,0);
  }finally{geometry.dispose();texture.dispose();}
});

test('the sturgeon hook attaches below the projecting snout on the rigid skull',()=>{
  const {geometry,texture}=buildCatchModel('crystal-sturgeon');
  const {x,y,z}=geometry.userData.mouth;
  assert.ok(x>-.44&&x<-.36);
  assert.ok(y<-.02);
  assert.equal(z,0);
  geometry.dispose();texture.dispose();
});
