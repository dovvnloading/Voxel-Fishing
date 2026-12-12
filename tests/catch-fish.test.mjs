import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Vector3 } from 'three';
import { createHash } from 'node:crypto';
import { createCatchFish, surfaceTurnPose } from '../src/catch-fish.js';
import { buildCatchModel } from '../src/fish-model.js';
import { profiles } from '../src/fish-skin.js';
import { FISH } from '../src/fishing.js';
import { swimStyle } from '../src/tackle-motion.js';
import { fishModelScale } from '../src/water-detail.js';

test('each species has a solid trunk, hinged fins, gills, jaw and distinct opaque skin',()=>{
  assert.deepEqual(Object.keys(profiles).sort(),FISH.map(f=>f.id).sort());
  const skins=new Set();
  for(const {id} of FISH){
    const {geometry,texture}=buildCatchModel(id);
    const {position,uv,joint,normal,color}=geometry.attributes;
    const crease=[],eyes=new Set();
    assert.ok(texture.isDataTexture);
    assert.ok(texture.image.data.every((byte,i)=>i%4!==3||byte===255));
    skins.add(createHash('sha256').update(texture.image.data).digest('hex'));
    const fins=new Set(),gills=new Set(),jaw=new Set(),radii=new Set();
    let sail=false;
    for(let i=0;i<position.count;i++){
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i).length()-1)<1e-5,id);
      if(uv.getX(i)===-1)eyes.add(Math.sign(position.getZ(i)));
      // Trace the shaded seam on one side. Its last segment used to
      // climb back up the cheek and produce the same grin on every fish.
      if(joint.getY(i)>0&&uv.getX(i)>0&&color.getX(i)<.81&&position.getZ(i)>0)
        crease.push(new Vector3().fromBufferAttribute(position,i));
      if(joint.getX(i))fins.add(Math.sign(joint.getX(i)));
      if(joint.getZ(i))gills.add(Math.sign(joint.getZ(i)));
      if(joint.getY(i)<0)sail=true;else jaw.add(joint.getY(i));
      if(uv.getX(i)>0&&Math.abs(position.getX(i)+.13)<1e-5)
        radii.add(Math.round(1000*position.getZ(i)));
    }
    assert.ok(radii.size>6,id+' has a curved cross-section');
    assert.deepEqual(fins,new Set([-1,1]),id);
    assert.deepEqual(gills,new Set([-1,1]),id);
    assert.ok(jaw.has(0)&&jaw.has(1)&&[...jaw].every(w=>w>=0&&w<=1),id);
    assert.deepEqual(eyes,new Set([-1,1]),id);
    if(profiles[id].form!=='sterlet'){
      assert.ok(jaw.size>2,id+' has a tapered jaw hinge');
      assert.ok(crease.length>2,id+' has a recessed mouth');
      crease.sort((a,b)=>a.x-b.x);
      for(let k=1;k<crease.length;k++)assert.ok(crease[k].y<=crease[k-1].y,id+' upturned mouth');
    }
    assert.equal(sail,id==='sailfin-grayling',id);
    geometry.dispose();texture.dispose();
  }
  assert.equal(skins.size,FISH.length);
});

test('the body, barbels and both faces of the fin webs are closed and outward-facing', () => {
  const {geometry,texture}=buildCatchModel('moonveil-catfish');
  const {position,normal} = geometry.attributes;
  const indices = geometry.index.array;
  const edges = new Map();
  let signedVolume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i,i+3);
    const [a,b,c] = Array.from(face, index => new Vector3().fromBufferAttribute(position,index));
    const area = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    assert.ok(area.lengthSq() > 0);
    signedVolume += a.dot(new Vector3().crossVectors(b,c)) / 6;
    for (let j = 0; j < 3; j++) {
      const first = face[j], next = face[(j+1)%3];
      const edge = [Math.min(first,next),Math.max(first,next)].join('/');
      const winding = edges.get(edge) || [];
      winding.push(first < next ? 1 : -1);
      edges.set(edge,winding);
    }
  }
  assert.ok(signedVolume > 0);
  for (const winding of edges.values()) assert.deepEqual(winding.sort(),[-1,1]);
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i).length() - 1) < 1e-5);
  }
  geometry.dispose();texture.dispose();
});

const surfaceStyles=[
  ['dart','reed-minnow'],['panfish','yellow-perch'],['salmonid','brook-trout'],
  ['carp','mirror-carp'],['pike','sunscale-pike'],['sturgeon','crystal-sturgeon'],
  ['jelly','moon-jellyfin'],
].map(([name,id])=>({name,style:swimStyle(id)}));
const presentation={
  along:0, across:0, y:.12, heading:.52, roll:.22, pitch:0,
  beat:4*Math.PI, strength:0, opacity:1,
};
const bounds={
  along:[0,.80], across:[-.40,.40], y:[.12,.66],
  heading:[-.60,1.30], roll:[.22,1.25], pitch:[-.34,.34],
  beat:[0,4*Math.PI], strength:[0,.15], opacity:[0,1],
};

for(const {name,style} of surfaceStyles){
  test(name+' surface turn is bounded, continuous and reaches presentation',()=>{
    for(const length of [5,30,145]){
      for(const reducedMotion of [false,true]){
        let previous;
        for(let i=0;i<=240;i++){
          const t=i/240;
          const pose=surfaceTurnPose(style,length,t,reducedMotion);
          for(const [key,[min,max]] of Object.entries(bounds)){
            assert.ok(Number.isFinite(pose[key])&&pose[key]>=min-1e-9&&pose[key]<=max+1e-9,
              name+' '+key+' out of bounds at '+t);
            if(previous)assert.ok(Math.abs(pose[key]-previous[key])<.12,
              name+' '+key+' jumped at '+t);
          }
          if(reducedMotion){
            assert.deepEqual({...pose,opacity:1},presentation);
            if(previous)assert.ok(pose.opacity>=previous.opacity);
          }
          previous=pose;
        }
        assert.deepEqual(previous,presentation);
        assert.deepEqual(surfaceTurnPose(style,length,2,reducedMotion),presentation);
        assert.deepEqual(surfaceTurnPose(style,length,-1,reducedMotion),
          surfaceTurnPose(style,length,0,reducedMotion));
      }
      assert.equal(surfaceTurnPose(style,length,0,true).opacity,0);
      assert.equal(surfaceTurnPose(style,length,.24,true).opacity,1);
      assert.equal(surfaceTurnPose(style,length,.5,false).opacity,1);
    }
    const small=surfaceTurnPose(style,12,.5,false);
    const large=surfaceTurnPose(style,100,.5,false);
    assert.ok(large.along>small.along&&large.y>small.y&&large.roll>small.roll);
  });
}

test('each existing swim style has a measurably different surface trajectory',()=>{
  const channels=['along','across','y','heading','roll','pitch'];
  for(let i=0;i<surfaceStyles.length;i++){
    for(let j=i+1;j<surfaceStyles.length;j++){
      const a=surfaceStyles[i],b=surfaceStyles[j];
      let distance=0;
      for(let n=1;n<40;n++){
        const p=surfaceTurnPose(a.style,40,n/40,false);
        const q=surfaceTurnPose(b.style,40,n/40,false);
        distance=Math.max(distance,Math.hypot(...channels.map(key=>p[key]-q[key])));
      }
      assert.ok(distance>.04,a.name+' and '+b.name+' are too similar');
    }
  }
});

test('surface actor uses measured length and clears fade material for ordinary swimming',async()=>{
  const scene=new Scene(),fish=createCatchFish(scene);
  await fish.setSpecies({id:'brook-trout',color:'#ab9876',length:[20,60]});
  fish.setLength(45);
  const mesh=scene.getObjectByName('Hooked fish');
  const first=fish.plateDiagnostics();
  assert.equal(mesh.geometry.id,mesh.getObjectByName('Refracted flank').geometry.id);
  assert.ok(mesh.material.map.isDataTexture);
  const style=swimStyle('brook-trout'),x=2,z=-4,heading=.7;
  const pose=surfaceTurnPose(style,45,.5,false);
  fish.surfaceTurn(x,z,heading,.5,false);
  assert.equal(mesh.visible,true);
  assert.deepEqual(mesh.position.toArray(),[
    x-Math.cos(heading)*pose.along+Math.sin(heading)*pose.across,
    pose.y,
    z+Math.sin(heading)*pose.along+Math.cos(heading)*pose.across,
  ]);
  assert.equal(mesh.rotation.y,heading+pose.heading);
  assert.equal(mesh.rotation.x,pose.roll);
  assert.equal(mesh.rotation.z,pose.pitch);
  assert.equal(mesh.scale.x,fishModelScale(45));
  fish.surfaceTurn(x,z,heading,.12,true);
  assert.equal(mesh.material.opacity,.5);
  assert.equal(mesh.material.transparent,true);
  assert.equal(mesh.material.depthWrite,false);
  fish.surfaceTurn(x,z,heading,1,true);
  assert.equal(mesh.material.opacity,1);
  assert.equal(mesh.material.transparent,false);
  assert.equal(mesh.material.depthWrite,true);
  fish.surfaceTurn(x,z,heading,.12,true);
  fish.swim(x,.2,z,heading,.1,2,.1,true,.3);
  assert.equal(mesh.material.opacity,1);
  assert.equal(mesh.material.transparent,false);
  assert.equal(mesh.material.depthWrite,true);
  assert.deepEqual(mesh.position.toArray(),[x,.2,z]);
  // Keeping a catch before its fade finishes may hide the actor rather
  // than visibly swimming away. The hidden frame must reset it too.
  fish.surfaceTurn(x,z,heading,.12,true);
  fish.swim(x,.2,z,heading,.1,2,.1,false,.3);
  assert.equal(mesh.visible,false);
  assert.equal(mesh.material.opacity,1);
  assert.equal(mesh.material.transparent,false);
  assert.equal(mesh.material.depthWrite,true);
  await fish.setSpecies({id:'yellow-perch',color:'#bb9933',length:[12,35]});
  fish.setLength(24);
  fish.swim(x,.2,z,heading,.1,2,.1,true,.3);
  assert.equal(mesh.visible,true);
  assert.equal(mesh.material.opacity,1);
  assert.equal(mesh.material.transparent,false);
  assert.equal(mesh.material.depthWrite,true);
  assert.equal(mesh.scale.x,fishModelScale(24));
  assert.notEqual(fish.plateDiagnostics().geometryId,first.geometryId);
  fish.setSpecies(FISH.find(f=>f.id==='brook-trout'));
  assert.deepEqual(fish.plateDiagnostics(),{...first,cacheSize:2});
  mesh.geometry.dispose();
  mesh.material.map.dispose();
  mesh.material.dispose();
});

// The lake allocates browser canvas/WebGL resources, so keep this caller
// regression check headless; the actor test above exercises the actual pose.
test('lake routes the caught phase through the surface turn with the existing window',()=>{
  const source=readFileSync(new URL('../src/lake.js',import.meta.url),'utf8');
  const caught=source.match(/else\s*if\s*\(state\.phase\s*===\s*'caught'\)\s*\{([\s\S]*?)\}\s*else if\(route&&releaseAge/);
  assert.ok(caught,'missing caught presentation branch');
  assert.match(caught[1],/const\s+arc\s*=\s*Math\.min\(1,\s*state\.phaseTime\s*\/\s*1\.25\)\s*;/);
  assert.match(caught[1],/hookedFish\.surfaceTurn\(landing\.x,\s*landing\.z,\s*landingHeading,\s*arc,\s*reducedMotion,\s*state\.phaseTime,\s*env\.night\)\s*;/);
  assert.doesNotMatch(caught[1],/hookedFish\.swim\(/);
});
