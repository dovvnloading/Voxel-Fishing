import * as THREE from 'three';

// WP-3.10: the western shoulder of the existing eastern islet.
// These are scenery overlays, not new walkable land or cast obstructions.
// Work from the waterline up, with broad receding treads and dark risers
// instead of another scattering of small pebbles. All eight rocks reuse
// the world's chipped-stone, waterline and face-snow batches.
export const MOONFALL_CLEARANCE=1.5;
export const MOONFALL_AMBER_BATCH='Moonfall / amber';
export const MOONFALL_LIGHT='Moonfall / islet lantern';
export const MOONFALL_AMBER_RGB=Object.freeze([.18,.045,.009]);

export function buildMoonfallLayout(){
  const part=(role,key,x,y,z,sx,sy,sz,tone,yaw=0)=>
    ({role,key,x,y,z,sx,sy,sz,tone,yaw,tilt:0});
  const rocks=[
    part('footing','stoneDark',36.9,.35,-46.55,4.1,1.42,2.65,.78),
    part('middle','stone',37.6,1.47,-47.0,3.6,1.36,2.25,1.17,.05),
    part('crown','stone',38.45,2.53,-47.4,2.75,1.15,1.9,1.31),
    part('east footing','stoneDark',39.0,.43,-45.7,2,1.45,2.35,.83,-.08),
    part('east tread','stone',39.0,1.52,-46.25,2.1,1.20,1.8,1.08),
    part('west flake','stone',35.3,.40,-46.3,1.55,1.1,1.55,1.12),
    part('bank tie','stoneDark',40.25,.72,-46.9,1.45,1.30,.85,.88),
    part('bank tread','stone',39.65,1.20,-47.3,1.6,1.30,1,1.03)
  ];
  const x=38.45,z=-47.4;
  const housing=[
    part('pedestal','metal',x,3.16,z,.72,.34,.72,.84),
    part('base','metal',x,3.39,z,.80,.12,.72,.90),
    part('hood','metal',x,3.92,z,.80,.14,.76,.89)
  ];
  for(const dx of [-.32,.32])for(const dz of [-.29,.29])
    housing.push(part('frame','metal',x+dx,3.65,z+dz,.055,.40,.055,.88));
  const amber=part('amber','amber',x,3.65,z,.50,.40,.45,1);
  return {rocks,housing,amber};
}

export function emitMoonfallParts(box,{rocks,housing}){
  for(const p of [...rocks,...housing])
    box(p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt);
}

export function createMoonfallBeacon(group,{amber:p}){
  // A single opaque, tone-mapped amber core with a fixed linear radiance
  // ceiling. Unlike the common dock glass, it never receives the animated
  // lantern emissive boost or the scene's direct/specular light. No additive
  // halo or billboard; its contrast increases naturally as daylight falls.
  const material=new THREE.MeshBasicMaterial({
    color:new THREE.Color().setRGB(...MOONFALL_AMBER_RGB),toneMapped:true
  });
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,1);
  mesh.name=MOONFALL_AMBER_BATCH;
  mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(p.sx,p.sy,p.sz).setPosition(p.x,p.y,p.z));
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  mesh.castShadow=false;mesh.receiveShadow=false;
  group.add(mesh);

  // This is the same fixture, not a second visible source. A short, dim
  // pool warms its own rock cap only; the cutoff cannot reach the lake or
  // fishing corridor. Keep it outside the shared dock-light animation.
  const light=new THREE.PointLight('#ff954b',.18,1.8,2);
  light.name=MOONFALL_LIGHT;
  light.position.set(p.x,p.y,p.z);
  light.castShadow=false;
  group.add(light);
  return {mesh,light};
}
