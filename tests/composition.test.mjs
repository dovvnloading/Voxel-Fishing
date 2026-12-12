import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENE_SPOTS, framingForSpot, framingForPlay } from '../src/composition.js';
import { RIDGES, buildRidgeData } from '../src/landscape.js';
import { planCastTargets } from '../src/angling.js';
import { buildTerrain } from '../src/world/terrain.js';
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

test('Willow at golden hour frames the cabin, angler, island and the sun above the pass',()=>{
  const spot=SCENE_SPOTS[0],ridges=RIDGES.map(ridge=>{
    const {positions,indices}=buildRidgeData(ridge);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);
    return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  });
  for(const [width,height] of [[973,901],[1004,720],[1216,864]]){
    const frame=framingForPlay(spot,width,height);
    const camera=new THREE.PerspectiveCamera(frame.fov,width/height,1,1000);
    camera.position.fromArray(frame.position);camera.lookAt(...frame.target);camera.updateMatrixWorld(true);
    const project=(x,y,z)=>new THREE.Vector3(x,y,z).project(camera);
    const cabin=project(-34,5,-1),island=project(-29,1,-57);
    const feet=project(-8,1.02,8),hat=project(-8,3.47,8);
    assert.ok(cabin.x>-.95&&cabin.x<-.42&&Math.abs(cabin.y)<.36);
    assert.ok(feet.x>-.44&&feet.x<-.15&&feet.y<-.32&&feet.y>-.55);
    assert.ok(hat.y-feet.y>.27,'angler must be legible at default zoom');
    assert.ok(island.x>.2&&island.x<.59&&Math.abs(island.y)<.19);
    for(const hour of [17.5,17.75,18]){
      const direction=lightingAt(hour).solarDirection;
      const sun=camera.position.clone().addScaledVector(direction,700).project(camera);
      assert.ok(sun.x>island.x&&sun.x<.91&&sun.y>.44&&sun.y<.87);
      const ray=new THREE.Raycaster(camera.position,direction);
      assert.equal(ray.intersectObjects(ridges).length,0,'the summit hid the sun at '+hour);
    }
  }
});

test('portrait Willow keeps the cabin window and full sunset clear of the viewport edges',()=>{
  for(const [w,h] of [[320,500],[390,488],[360,490],[390,574]]){
    const frame=framingForPlay(SCENE_SPOTS[0],w,h);
    const camera=new THREE.PerspectiveCamera(frame.fov,w/h,1,1000);
    camera.position.fromArray(frame.position);camera.lookAt(...frame.target);
    camera.updateMatrixWorld(true);
    const cabin=new THREE.Vector3(-34,5,-1).project(camera);
    assert.ok(cabin.x>-.94&&cabin.x<-.5);
    for(const hour of [17.5,17.75,18]){
      const sun=camera.position.clone().addScaledVector(lightingAt(hour).solarDirection,700).project(camera);
      assert.ok(sun.x>.5&&sun.x<.92&&sun.y>.35&&sun.y<.9);
    }
  }
});

test('range presets and manual aim stay framed through zoom on the rebuilt terrain',()=>{
  const {groundHeight}=buildTerrain(new THREE.Group(),()=>{}, {},'summer');
  for(const spot of SCENE_SPOTS){
    const p=spot.position,targets=planCastTargets(spot,groundHeight);
    assert.deepEqual(Object.keys(targets),['near','mid','far']);
    const water=Object.values(targets);
    for(let a=0;a<Math.PI*2;a+=Math.PI/12)for(const d of [5,14,25]){
      const x=p.x+Math.sin(a)*d,z=p.z+Math.cos(a)*d;
      if(groundHeight(x,z)<0)water.push({x,z});
    }
    for(const cast of water)for(const [w,h] of [[320,500],[390,518],[973,901],[1600,901]]){
      const frame=framingForPlay(spot,w,h,cast);
      const camera=new THREE.PerspectiveCamera(frame.fov,w/h,1,1000),target=new THREE.Vector3(...frame.target);
      for(const zoom of [.88,1,1.3]){
        camera.position.fromArray(frame.position).sub(target).multiplyScalar(zoom).add(target);
        camera.lookAt(target);camera.updateMatrixWorld(true);
        for(const xyz of [[p.x,p.y,p.z],[p.x,p.y+2.45,p.z],[cast.x,.4,cast.z]]){
          const v=new THREE.Vector3(...xyz).project(camera);
          assert.ok(Math.abs(v.x)<.94&&Math.abs(v.y)<.94&&Math.abs(v.z)<1,spot.id+' at '+w+'x'+h);
        }
      }
    }
  }
});
