import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENE_SPOTS, framingForSpot, framingForPlay } from '../src/composition.js';
import { RIDGES, buildRidgeData } from '../src/landscape.js';
import { lightingAt } from '../src/atmosphere.js';

test('all three spots keep mountain summits, moon and angler inside the default desktop and portrait compositions',()=>{
  const ridges=RIDGES.map(buildRidgeData);
  for(const spot of SCENE_SPOTS)for(const [width,height] of [[1920,855],[390,844],[1920,720]]){
    const view=framingForSpot(spot,width,height);
    const camera=new THREE.PerspectiveCamera(view.fov,width/height,.15,1000);
    camera.position.fromArray(view.position);camera.lookAt(new THREE.Vector3(...view.target));
    camera.updateMatrixWorld(true);
    const moon=lightingAt(23).moonDirection.clone().multiplyScalar(700).add(camera.position).project(camera);
    const player=new THREE.Vector3(spot.position.x,spot.position.y+1.2,spot.position.z).project(camera);
    assert.ok(Math.abs(moon.x)<.92&&moon.y<.92&&moon.y>-.2,spot.id+' moon clips at '+width+'x'+height);
    assert.ok(Math.abs(player.x)<.8&&Math.abs(player.y)<.82,spot.id+' angler clips');
    let highest=-1;
    const point=new THREE.Vector3();
    for(const ridge of ridges)for(let i=0;i<ridge.positions.length;i+=3){
      point.fromArray(ridge.positions,i).project(camera);
      if(point.z<1&&point.z>-1&&Math.abs(point.x)<=1)highest=Math.max(highest,point.y);
    }
    assert.ok(highest<.93,spot.id+' mountain clips at '+width+'x'+height+': '+highest);
  }
});

test('play framing keeps the angler and default float in dock-adjusted scenes, including zoom',()=>{
  const sizes=[[1644,855],[1253,505],[390,574],[320,302],[596,390],[300,300]];
  for(const spot of SCENE_SPOTS)for(const [w,h] of sizes)for(const zoom of [.88,1,1.3]){
    const view=framingForPlay(spot,w,h),target=new THREE.Vector3(...view.target);
    const camera=new THREE.PerspectiveCamera(view.fov,w/h,.15,1000);
    camera.position.fromArray(view.position).sub(target).multiplyScalar(zoom).add(target);
    camera.lookAt(target);camera.updateMatrixWorld(true);
    const p=spot.position,b=spot.cast;
    const points=[[p.x,p.y,p.z],[p.x,p.y+2.45,p.z],[b.x,.4,b.z]];
    const projected=points.map(point=>new THREE.Vector3(...point).project(camera));
    for(const point of projected)assert.ok(Math.abs(point.x)<.88&&Math.abs(point.y)<.86&&point.z<1,spot.id+' '+w+'x'+h+' zoom '+zoom+' '+point.toArray());
    if(zoom===1)assert.ok((projected[1].y-projected[0].y)*h/2>=12,'angler too small to read');
  }
});
