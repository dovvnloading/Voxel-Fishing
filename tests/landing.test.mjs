import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FISH } from '../src/fishing.js';
import { buildFishGeometry, surfaceTurnPose } from '../src/catch-fish.js';
import { swimStyle } from '../src/tackle-motion.js';
import { fishModelScale } from '../src/water-detail.js';
import { FLANK_ANGLE, landingView, planRelease, releasePose, RELEASE_TIME, settlePose } from '../src/landing.js';

test('the camera holds the whole flank at both zoom limits, from minnow to sturgeon',()=>{
  const origin={x:-8,z:6};
  for(const fish of FISH)for(const length of fish.length){
    for(const [width,height] of [[390,464],[320,530],[1012,720],[1560,600]]){
      for(const zoom of [.88,1.30]){
        const heading=1.14;
        const view=landingView(origin,heading,length,width,height);
        const camera=new THREE.PerspectiveCamera(view.fov,width/height,1,1000);
        const target=new THREE.Vector3(...view.target);
        camera.position.set(...view.position).sub(target).multiplyScalar(zoom).add(target);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        for(const side of [-1,1]){
          const point=new THREE.Vector3(.5*side,0,.10)
            .applyAxisAngle(new THREE.Vector3(0,1,0),heading+FLANK_ANGLE)
            .multiplyScalar(fishModelScale(length)).add(target).project(camera);
          assert.ok(Math.abs(point.x)<.84&&Math.abs(point.y)<.75&&Math.abs(point.z)<1,fish.id);
          assert.ok(Math.abs(point.x)>.13,fish.id+' too small to read');
        }
      }
    }
  }
});

test('the rolled trunk sets the waterline despite a long ventral fin',()=>{
  const height=(depth,fin=false)=>{
    const mask=Uint8Array.from({length:40*24},(_,i)=>{
      const row=Math.floor(i/40);
      return Math.abs(row-11.5)<depth||fin&&i%40===15&&row>11;
    });
    return buildFishGeometry(mask,40,24).userData.restHeight;
  };
  assert.ok(height(3)<height(8));
  assert.equal(height(3,true),height(3));
});

test('reduced motion holds the landed pose still and suppresses swimming',()=>{
  const style=swimStyle('willow-rudd');
  const pose=surfaceTurnPose(style,30,1,true);
  const frame=t=>settlePose(pose,t,fishModelScale(30),style,true);
  assert.deepEqual(frame(0),frame(14));
  const start={x:2,z:3,...frame(14)};
  const route=planRelease(start,0,1,()=>-1,true);
  const next=releasePose(route,.6,style);
  assert.equal(next.x,start.x);
  assert.equal(next.z,start.z);
  assert.ok(!next.moving&&next.y<start.y);
});

test('a quick release starts in the current pose and checks the entire bank before moving',()=>{
  const style=swimStyle('moonveil-catfish');
  const start={x:0,z:0,y:.35,heading:.6,roll:.25,pitch:.15,beat:4.5,strength:.18};
  const blocked=planRelease(start,0,1,x=>x>2?1:-1,false);
  const open=planRelease(start,0,1,()=>-1,false);
  assert.ok(!blocked.swim&&open.swim);
  for(const route of [open,blocked]){
    const first=releasePose(route,0,style);
    for(const key in start)assert.equal(first[key],start[key]);
    let last=first;
    for(let frame=1;frame<=120;frame++){
      const next=releasePose(route,RELEASE_TIME*frame/120,style);
      assert.ok(Math.hypot(next.x-last.x,next.y-last.y,next.z-last.z)<.08);
      if(!route.swim)assert.equal(next.x,0);
      last=next;
    }
    assert.ok(!last.visible&&last.y<0);
    if(route.swim)assert.ok(last.x>2.5);
  }
});
