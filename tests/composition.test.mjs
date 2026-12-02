import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENE_SPOTS, framingForSpot } from '../src/composition.js';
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
