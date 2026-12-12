import * as THREE from 'three';
import { framingForPlay, SCENE_SPOTS } from '../composition.js';

// WP-3.10: dress the existing offshore rock island, not the island under
// Moonfall's dock. Its centre is the rockyIsle in terrain.js. Orient the
// stepped face toward Moonfall's actual desktop play camera. World-space
// placement is fixed for every spot, season, quality and viewport.
export const MOONFALL_CLEARANCE=1.5;
export const MOONFALL_AMBER_BATCH='Moonfall / amber';
export const MOONFALL_LIGHT='Moonfall / islet lantern';
export const MOONFALL_AMBER_RGB=Object.freeze([.29,.056,.012]);
export const MOONFALL_ISLET=Object.freeze({x:-29,z:-57});

export function buildMoonfallLayout(){
  const spot=SCENE_SPOTS.find(s=>s.id==='moonfall');
  // The 1440x810 review's desktop desk occupies 288px. Derive the shore
  // normal from the camera, not from a guessed world-space left/right.
  const {position}=framingForPlay(spot,1152,810);
  const dx=position[0]-MOONFALL_ISLET.x,dz=position[2]-MOONFALL_ISLET.z;
  const length=Math.hypot(dx,dz),fx=dx/length,fz=dz/length;
  const yaw=Math.atan2(fx,fz);
  // Local distance runs out toward open water; side runs across the face.
  const part=(role,key,distance,side,y,sx,sy,sz,tone,spin=0)=>({
    role,key,x:MOONFALL_ISLET.x+fx*distance+fz*side,y,
    z:MOONFALL_ISLET.z+fz*distance-fx*side,sx,sy,sz,tone,
    yaw:yaw+spin,tilt:0
  });
  // Broad, overlapping shelves on the camera-facing lip. The large
  // water-dark footing protrudes from the island, so neither the old
  // bank nor its spruce crowns can hide the entire new silhouette.
  const rocks=[
    part('footing','stoneDark',11.8,0,.88,14.0,2.5,7.0,.72),
    part('middle','stone',10.2,-.25,2.75,10.8,2.9,5.8,1.18,.04),
    part('crown','stone',8.8,-.5,4.70,7.6,2.85,5.0,1.34,-.06),
    part('east footing','stoneDark',11.0,5.0,.95,4.1,2.1,4.2,.80,-.16),
    part('east tread','stone',9.7,4.3,2.35,4.8,2.2,3.5,1.04,.12),
    part('west flake','stone',12.4,-5.4,.80,3.9,1.6,3.4,.98,.15),
    part('bank tie','stoneDark',5.8,0,1.25,6.0,2.2,5.2,.86),
    part('bank tread','stone',6.7,-2.5,2.6,4.7,2.1,3.8,1.11,-.12)
  ];
  // Put the glass forward of the crown centre, on the exposed tread.
  // The larger lantern is legible across the lake, rather than another
  // tiny near-black pixel tucked behind the dock or island vegetation.
  const distance=9.75,side=-.5;
  const housing=[
    part('pedestal','metal',distance,side,6.20,1.30,.98,1.30,.84),
    part('base','metal',distance,side,6.72,1.65,.18,1.55,.90),
    part('hood','metal',distance,side,7.94,1.75,.23,1.65,.89)
  ];
  for(const u of [-.65,.65])for(const v of [-.60,.60])
    housing.push(part('frame','metal',distance+v,side+u,7.33,.10,1.06,.10,.88));
  const amber=part('amber','amber',distance,side,7.33,1.20,1.04,1.10,1);
  return {rocks,housing,amber};
}

export function emitMoonfallParts(box,{rocks,housing}){
  for(const p of [...rocks,...housing])
    box(p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt);
}

export function createMoonfallBeacon(group,{amber:p}){
  // Fixed, tone-mapped orange radiance: substantially more red and a
  // much larger luminous face than the first pass, without inheriting the
  // bright animated dock-glass emission or adding an additive halo.
  const material=new THREE.MeshBasicMaterial({
    color:new THREE.Color().setRGB(...MOONFALL_AMBER_RGB),toneMapped:true
  });
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,1);
  mesh.name=MOONFALL_AMBER_BATCH;
  const matrix=new THREE.Matrix4().compose(new THREE.Vector3(p.x,p.y,p.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),p.yaw),
    new THREE.Vector3(p.sx,p.sy,p.sz));
  mesh.setMatrixAt(0,matrix);
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  mesh.castShadow=false;mesh.receiveShadow=false;
  group.add(mesh);

  // One local pool from the same fixture, deliberately separate from
  // the existing dock lanterns. The finite cutoff is entirely above
  // the lake and far from all fishing targets. No second emissive mesh.
  const light=new THREE.PointLight('#ff954b',1.4,3.5,2);
  light.name=MOONFALL_LIGHT;
  light.position.set(p.x,p.y,p.z);
  light.castShadow=false;
  group.add(light);
  return {mesh,light};
}
