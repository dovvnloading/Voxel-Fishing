import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENE_SPOTS, framingForPlay } from '../src/composition.js';
import { createFishingCamera, fishingCameraTransition as step, framingForClose } from '../src/fishing-camera.js';

test('hook and landing focus automatically, then return to the prior view',()=>{
  for(const outcome of ['keep','release','escape','cancel']){
    let view=step(createFishingCamera(),'cast');
    view=step(view,'hook');assert.equal(view.close,true);
    view=step(view,'catch');assert.equal(view.close,true);
    assert.deepEqual(step(view,outcome),createFishingCamera());
  }
  assert.equal(step(createFishingCamera(),'catch').close,true);
});

test('manual view changes during a cast are respected through landing',()=>{
  let view=step(createFishingCamera(),'cast');
  view=step(view,'hook');
  view=step(view,'toggle','reeling');assert.equal(view.close,false);
  view=step(view,'catch');assert.equal(view.close,false);
  view=step(view,'toggle','caught');assert.equal(view.close,true);
  view=step(view,'keep');assert.equal(view.close,false);
  assert.equal(step(step(view,'cast'),'hook').close,true);
});

test('a manually selected pre-cast view survives fishing and spot changes',()=>{
  let view=step(createFishingCamera(),'toggle','idle');
  view=step(step(view,'cast'),'toggle','waiting');
  assert.equal(step(view,'hook').close,false);
  assert.equal(step(view,'catch').close,false);
  view=step(view,'release');assert.equal(view.close,true);
  view=step(view,'spot');assert.equal(view.close,true);
  assert.deepEqual(step(view,'toggle','idle'),createFishingCamera());
});

test('close framing keeps the angler, rod and fish visible at each spot and cast distance',()=>{
  const sizes=[[1644,855],[1253,505],[390,574],[320,302],[596,390],[300,300]];
  for(const spot of SCENE_SPOTS)for(const [w,h] of sizes){
    const p=spot.position,dx=spot.cast.x-p.x,dz=spot.cast.z-p.z;
    for(const distance of [5,14,25])for(const turn of [-.9,0,.9]){
      const angle=Math.atan2(dz,dx)+turn,fx=Math.cos(angle),fz=Math.sin(angle);
      const cast={x:p.x+fx*distance,z:p.z+fz*distance};
      for(const progress of [0,.5,.9]){
        const focus={x:p.x+fx*Math.max(2,distance*(1-progress))-fz*progress,z:p.z+fz*Math.max(2,distance*(1-progress))+fx*progress};
        for(const zoom of [.88,1,1.3]){
          const view=framingForClose(spot,w,h,cast,focus);
          const target=new THREE.Vector3(...view.target);
          const camera=new THREE.PerspectiveCamera(view.fov,w/h,1,1000);
          camera.position.fromArray(view.position).sub(target).multiplyScalar(zoom).add(target);
          camera.lookAt(target);camera.updateMatrixWorld(true);
          const behind=camera.position.clone().sub(target);
          assert.ok(behind.y/Math.hypot(behind.x,behind.z)>1,'not elevated');
          assert.ok((camera.position.x-p.x)*fx+(camera.position.z-p.z)*fz<0,'not behind the player');
          const landmarks=[[p.x,p.y,p.z],[p.x,p.y+2.55,p.z],[p.x+fx*2.95-fz*.65,p.y+3.15,p.z+fz*2.95+fx*.65],[focus.x,.4,focus.z]];
          for(const point of landmarks.map(v=>new THREE.Vector3(...v).project(camera))){
            assert.ok(Math.abs(point.x)<.88&&Math.abs(point.y)<.86&&point.z>-1&&point.z<1,spot.id+' '+w+'x'+h+' '+point.toArray());
          }
        }
      }
    }
    const wide=framingForPlay(spot,w,h),close=framingForClose(spot,w,h);
    assert.ok(close.fov<wide.fov);
    assert.ok(Math.hypot(...close.position.map((v,i)=>v-close.target[i]))<Math.hypot(...wide.position.map((v,i)=>v-wide.target[i])));
  }
});

test('degenerate cast direction falls back to the spot facing',()=>{
  const spot=SCENE_SPOTS[0],view=framingForClose(spot,390,574,spot.position);
  assert.ok([...view.position,...view.target,view.fov].every(Number.isFinite));
});
