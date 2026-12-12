import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { castPoseEnvelope } from '../src/tackle-actor.js';
import { CAST_DURATION } from '../src/fishing.js';
import { buildWorld, prepareWorldGeometry } from '../src/world.js';
import { createLake } from '../src/lake.js';
import { lightingAt } from '../src/atmosphere.js';

const rest={pitch:0,bend:0};

test('cast pose anticipates, releases and settles to rest inside the cast',()=>{
  assert.deepEqual(castPoseEnvelope(0),rest);
  const windup=castPoseEnvelope(.12),release=castPoseEnvelope(.28);
  assert.ok(windup.pitch>.5,'rod swings back before release');
  assert.ok(release.pitch<-.25,'rod follows through forward');
  assert.ok(release.bend>.2,'rod flexes during release');
  assert.ok(Math.abs(castPoseEnvelope(.60).pitch)<Math.abs(release.pitch));
  assert.ok(castPoseEnvelope(.60).bend<release.bend);
  for(const p of [.90,.95,1,1.2,-.1])assert.deepEqual(castPoseEnvelope(p),rest);
});

test('cast envelopes are bounded and continuous, including all phase joins',()=>{
  for(const reducedMotion of [false,true]){
    let previous=rest;
    for(let i=0;i<=10000;i++){
      const pose=castPoseEnvelope(i/10000,reducedMotion);
      assert.ok(Number.isFinite(pose.pitch)&&Number.isFinite(pose.bend));
      assert.ok(pose.pitch>=-.48&&pose.pitch<=.90);
      assert.ok(pose.bend>=0&&pose.bend<=.38);
      // At this sampling interval the steepest smoothstep changes pitch
      // by < .0013 radians. A discontinuous keyframe must not pass.
      assert.ok(Math.abs(pose.pitch-previous.pitch)<.002);
      assert.ok(Math.abs(pose.bend-previous.bend)<.001);
      previous=pose;
    }
    assert.deepEqual(previous,rest);
    for(const join of reducedMotion?[.16,.23,.36]:[.12,.28,.90]){
      const at=castPoseEnvelope(join,reducedMotion);
      for(const side of [-1,1]){
        const near=castPoseEnvelope(join+side*1e-8,reducedMotion);
        assert.ok(Math.abs(at.pitch-near.pitch)<1e-6);
        assert.ok(Math.abs(at.bend-near.bend)<1e-6);
      }
    }
  }
});

test('30, 60 and 144 fps sampling produces identical poses at equal progress',()=>{
  // Include release/keyframe checkpoints as well as natural shared frame
  // times. Each sampling history has a different number of intermediate
  // frames, but identical elapsed-time inputs at these checkpoints.
  const checkpoints=[0,.05,.12*CAST_DURATION,1/6,.23,.28*CAST_DURATION,2/6,.5,2/3,.9*CAST_DURATION,1,CAST_DURATION];
  function sample(fps,reducedMotion){
    const times=[...new Set([...Array.from({length:Math.floor(CAST_DURATION*fps)+1},(_,i)=>i/fps),...checkpoints])].sort((a,b)=>a-b);
    const poses=new Map();
    for(const time of times){
      const {pitch,bend}=castPoseEnvelope(time/CAST_DURATION,reducedMotion);
      poses.set(time,{pitch,bend});
    }
    return checkpoints.map(time=>poses.get(time));
  }
  for(const reducedMotion of [false,true]){
    const reference=sample(60,reducedMotion);
    assert.deepEqual(sample(30,reducedMotion),reference);
    assert.deepEqual(sample(144,reducedMotion),reference);
    assert.deepEqual(reference[0],rest);
    assert.deepEqual(reference.at(-1),rest);
  }
});

test('reduced motion is a short, minimal nonzero pose change',()=>{
  let pitch=0,bend=0;
  for(let i=0;i<=1000;i++){
    const p=i/1000,pose=castPoseEnvelope(p,true);
    pitch=Math.max(pitch,Math.abs(pose.pitch));bend=Math.max(bend,pose.bend);
    if(p<=.16||p>=.36)assert.deepEqual(pose,rest);
  }
  assert.ok(pitch>0&&pitch<=.08);
  assert.ok(bend>0&&bend<=.03);
  assert.deepEqual(castPoseEnvelope(1,true),rest);
});

test('actual angler pose updates the live rod tip and recovers even when settle frames are skipped',()=>{
  const scene=new Scene(),world=buildWorld(scene,{},prepareWorldGeometry());
  const lake=createLake(scene,false,world.groundHeight),light=lightingAt(12);
  const line=scene.getObjectByName('Fishing line');
  let rod;
  world.player.traverse(object=>{if(object.geometry?.type==='TubeGeometry')rod=object;});
  assert.ok(rod,'angler has a rod mesh');
  const arm=rod.parent;
  const localTip=()=>arm.worldToLocal(world.rodTip.clone());
  const target=lake.target.clone();

  function assertLineStart(){
    const p=line.geometry.attributes.position;
    const start=line.localToWorld(new Vector3().fromBufferAttribute(p,0));
    assert.ok(start.distanceTo(world.rodTip)<1e-8,'line follows the posed tip');
    assert.deepEqual(lake.target.toArray(),target.toArray());
  }

  for(const reducedMotion of [false,true]){
    // Hold visual time at zero to isolate the cast offsets from idle sway.
    world.update(0,0,light,{phase:'idle'},lake.target,reducedMotion);
    const restTip=localTip(),restVertices=Array.from(rod.geometry.attributes.position.array);
    let previous=0;
    for(const time of [0,.126,.23,.294,.45,.62,.83]){
      const dt=time-previous;previous=time;
      const state={phase:'casting',phaseTime:time,activeRig:'float',tension:0};
      world.update(0,dt,light,state,lake.target,reducedMotion);
      lake.update(time*(reducedMotion?.25:1),dt,light,state,world.rodTip,world.groundHeight,reducedMotion);
      const pose=castPoseEnvelope(time/CAST_DURATION,reducedMotion);
      assert.equal(arm.rotation.x,pose.pitch);
      const expectedTip=restTip.clone().add(new Vector3(0,-pose.bend*.91,-pose.bend*.20));
      assert.ok(localTip().distanceTo(expectedTip)<1e-8,'tip follows the bent rod');
      assert.ok(line.visible);
      assertLineStart();
    }
    // Skip all remaining cast frames and land directly.
    const state={phase:'waiting',phaseTime:0,activeRig:'float',tension:0};
    world.update(0,CAST_DURATION-previous,light,state,lake.target,reducedMotion);
    lake.update(CAST_DURATION*(reducedMotion?.25:1),CAST_DURATION-previous,light,state,world.rodTip,world.groundHeight,reducedMotion);
    assert.equal(arm.rotation.x,0);
    assert.ok(localTip().distanceTo(restTip)<1e-8);
    assert.deepEqual(Array.from(rod.geometry.attributes.position.array),restVertices);
    assertLineStart();
    assert.deepEqual([lake.bobber.position.x,lake.bobber.position.z],[target.x,target.z]);
  }
});
