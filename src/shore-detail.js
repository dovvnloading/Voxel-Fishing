import * as THREE from 'three';
import { applyBreeze, addPivots } from './world/motion.js';

// Human-scale accents on the rendered bank and authored docks. Pure, salted
// placement uses its own deterministic stream, not fishing randomness.
const REGIONS=[
  {
    "id": "willow",
    "x": -14,
    "z": 30,
    "rx": 39,
    "rz": 16,
    "limit": 150,
    "budget": 1300
  },
  {
    "id": "pines",
    "x": -65,
    "z": -23,
    "rx": 21,
    "rz": 15,
    "limit": 105,
    "budget": 850
  },
  {
    "id": "moonfall",
    "x": 46,
    "z": -44,
    "rx": 12,
    "rz": 10,
    "limit": 80,
    "budget": 650
  }
];
export const MAX_SHORE_PARTS=2800;
const PALETTES={
  "spring": {
    "blade": "#779b58",
    "fern": "#648b48",
    "leaf": "#91ac5e",
    "bloom": "#ece2b9",
    "bloomAlt": "#bd9bb9",
    "pollen": "#d9b666",
    "stem": "#82795a",
    "seed": "#ac9564",
    "litter": "#827454",
    "twig": "#74614b",
    "gravel": "#a7a28c",
    "cap": "#bd9773"
  },
  "summer": {
    "blade": "#719551",
    "fern": "#577e46",
    "leaf": "#879c53",
    "bloom": "#e9d9ae",
    "bloomAlt": "#bfa0b5",
    "pollen": "#cfa956",
    "stem": "#828651",
    "seed": "#b29a65",
    "litter": "#89744d",
    "twig": "#685a46",
    "gravel": "#a69d87",
    "cap": "#b18b64"
  },
  "autumn": {
    "blade": "#a59a59",
    "fern": "#948551",
    "leaf": "#b58d50",
    "bloom": "#d4bc84",
    "bloomAlt": "#c49b8a",
    "pollen": "#b89959",
    "stem": "#96805b",
    "seed": "#bda174",
    "litter": "#bf8a4f",
    "twig": "#745b46",
    "gravel": "#a99b85",
    "cap": "#b77b55"
  },
  "winter": {
    "stem": "#969b84",
    "seed": "#b5b5a0"
  },
  "timber": {
    "grainDark": "#75604b",
    "grainLight": "#b99d76",
    "iron": "#464e4d"
  }
};
const PERSISTENT=["stem","seed"];
function hash(x,z,s=0){
 const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453123;
 return n-Math.floor(n);
}

function patchNoise(x,z){
 const ix=Math.floor(x),iz=Math.floor(z);
 const fx=x-ix,fz=z-iz,u=fx*fx*(3-2*fx),v=fz*fz*(3-2*fz);
 const a=hash(ix,iz,631)*(1-u)+hash(ix+1,iz,631)*u;
 const b=hash(ix,iz+1,631)*(1-u)+hash(ix+1,iz+1,631)*u;
 return a*(1-v)+b*v;
}

function dockLocal(d,x,z){
 const c=Math.cos(d.angle),s=Math.sin(d.angle);
 return [(x-d.cx)*c-(z-d.cz)*s,(x-d.cx)*s+(z-d.cz)*c];
}

function isDetailClear(x,z,docks,cabin){
 if(cabin&&Math.abs(x-cabin.x)<7.4&&Math.abs(z-cabin.z)<8.2)return false;
 for(const d of docks){
  const [u,v]=dockLocal(d,x,z);
  // Preserve the full deck, rails and approaches at both ends.
  if(Math.abs(u)<d.width*.5+1.35&&Math.abs(v)<d.length*.5+4.6)return false;
 }
 return true;
}

function makeSite(c,region,step,wet){
 const r=s=>hash(c.x,c.z,s);
 const x=c.x+(r(640)-.5)*step*.14,z=c.z+(r(641)-.5)*step*.14,y=c.h+.32;
 const scale=(.78+r(642)*.22)*Math.min(1,step/1.2);
 const roll=r(643),parts=[];
 let kind;
 if(wet)kind=roll<.30?'rush':roll<.58?'grass':roll<.85?'litter':'fern';
 else if(region==='pines')kind=roll<.24?'grass':roll<.44?'litter':roll<.70?'fern':roll<.84?'mushroom':roll<.94?'brush':'flower';
 else kind=roll<.31?'grass':roll<.49?'litter':roll<.66?'fern':roll<.83?'flower':roll<.96?'brush':'mushroom';
 const tone=.84+r(644)*.23;
 function box(role,dx,dy,dz,sx,sy,sz,yaw=0,tilt=0,t=1){
  parts.push({role,x:x+dx*scale,y:y+dy*scale,z:z+dz*scale,sx:sx*scale,sy:sy*scale,sz:sz*scale,yaw,tilt,tone:tone*t});
 }
 // Small voxel blades follow a root-to-tip vector.
 function blade(role,ax,ay,az,bx,by,bz,w,t=1){
  const dx=bx-ax,dy=by-ay,dz=bz-az,horizontal=Math.hypot(dx,dz);
  box(role,(ax+bx)*.5,(ay+by)*.5,(az+bz)*.5,w,Math.hypot(horizontal,dy),w,
   -Math.atan2(dz,dx),-Math.atan2(horizontal,dy),t);
 }
 const spin=r(645)*Math.PI*2;
 if(kind==='grass'){
  for(let i=0;i<6;i++){
   const a=spin+i*2.39996,dx=Math.cos(a),dz=Math.sin(a),h=.20+r(650+i)*.35,reach=.11+r(660+i)*.14;
   blade(i%3?'blade':'fern',dx*.045,0,dz*.045,dx*reach,h,dz*reach,.042+i%2*.012,i%2?.93:1.06);
  }
 }else if(kind==='rush'){
  for(let i=0;i<4;i++){
   const a=spin+i*2.39996,dx=Math.cos(a),dz=Math.sin(a),h=.70+r(670+i)*.65,reach=.12+r(680+i)*.09;
   blade('stem',dx*.07,0,dz*.07,dx*reach,h,dz*reach,.044);
   if(i!==2)box('seed',dx*reach,h+.075,dz*reach,.105,.23,.11,a,0,.91);
   blade('blade',dx*.07,.08,dz*.07,dx*.27,h*.56,dz*.27,.065);
  }
 }else if(kind==='fern'){
  const h=.38+r(690)*.21;
  for(let i=0;i<4;i++){
   const a=spin+i*Math.PI/2,dx=Math.cos(a),dz=Math.sin(a);
   blade('fern',0,0,0,dx*.32,h,dz*.32,.045,.87);
   for(const side of [-1,1]){
    const u=.18,v=.09*side;
    box('leaf',dx*u-dz*v,h*.66,dz*u+dx*v,.18,.075,.12,-a+side*.57,0,1.03);
   }
   box('fern',dx*.31,h*.95,dz*.31,.145,.08,.10,-a,0,1.1);
  }
 }else if(kind==='flower'){
  for(let i=0;i<3;i++){
   const a=spin+i*2.39996,dx=Math.cos(a)*.16,dz=Math.sin(a)*.16,h=.28+r(700+i)*.40;
   blade('blade',dx*.48,0,dz*.48,dx,h,dz,.038);
   box('leaf',dx*.65,h*.42,dz*.65,.15,.055,.085,-a,0,.94);
   box(i===1?'bloomAlt':'bloom',dx,h+.012,dz,.145,.085,.145,a);
   box('pollen',dx,h+.062,dz,.055,.035,.055,a,0,1.02);
  }
 }else if(kind==='brush'){
  for(let i=0;i<3;i++){
   const a=spin+i*2.39996,dx=Math.cos(a)*.22,dz=Math.sin(a)*.22,h=.64+r(710+i)*.43;
   blade('stem',0,0,0,dx,h,dz,.063,.91);
   box('fern',dx*.8,h*.60,dz*.8,.26,.24,.23,a,0,.91);
   box('leaf',dx,h*.82,dz,.25,.23,.23,a,0,1);
   box('leaf',dx*.9,h*.99,dz*.9,.17,.16,.18,a,0,1.08);
  }
 }else if(kind==='mushroom'){
  for(let i=0;i<3;i++){
   const a=spin+i*2.39996,dx=Math.cos(a)*.19,dz=Math.sin(a)*.19,h=.10+r(720+i)*.17,w=.12+r(730+i)*.09;
   box('bloom',dx,h*.5,dz,.06,h,.06,a,0,.85);
   box('cap',dx,h+.025,dz,w,.085,w,a);
   box('cap',dx,h+.08,dz,w*.65,.05,w*.65,a,0,1.1);
  }
 }else{
  // Embedded stones or leaf fragments, a fallen twig and a little cone.
  for(let i=0;i<3;i++){
   const a=spin+i*2.39996,dx=Math.cos(a)*.19,dz=Math.sin(a)*.19,w=.10+r(740+i)*.11,h=wet?.055+r(750+i)*.07:.035+r(750+i)*.025;
   box(wet||i===0?'gravel':'litter',dx,h*.40,dz,w,h,w*.7,a,0,.86+r(760+i)*.25);
  }
  if(!wet){
   box('twig',0,.032,0,.38,.045,.055,spin,0,.89);
   box('litter',.14,.05,-.13,.11,.085,.105,spin,0,.87);
   box('twig',.14,.108,-.13,.076,.055,.075,spin,0,1.08);
  }
 }
 return {region,kind,x,y,z,cellX:c.x,cellZ:c.z,parts};
}

export function buildShoreDetail(cells,step,originX,originZ,docks=[],cabin={x:-20,z:22}){
 const key=(x,z)=>`${Math.round((x-originX)/step)},${Math.round((z-originZ)/step)}`;
 const grid=new Map(cells.map(c=>[key(c.x,c.z),c]));
 const candidates=new Map(REGIONS.map(r=>[r.id,[]]));
 for(const c of cells){
  if(c.h<0||c.h>9||!isDetailClear(c.x,c.z,docks,cabin))continue;
  const region=REGIONS.find(r=>Math.hypot((c.x-r.x)/r.rx,(c.z-r.z)/r.rz)<1);
  if(!region)continue;
  const neighbors=[[step,0],[-step,0],[0,step],[0,-step]].map(([dx,dz])=>grid.get(key(c.x+dx,c.z+dz)));
  if(neighbors.some(n=>n&&Math.abs(n.h-c.h)>1.1))continue;
  const wet=c.h<1.7||neighbors.some(n=>!n),patch=patchNoise(c.x*.18+12,c.z*.18-6);
  // Keep open patches between colonies, rather than a uniform grass carpet.
  const score=hash(c.x,c.z,632)*(.48+patch*.85)+(wet?.10:0);
  if(score<.34)continue;
  candidates.get(region.id).push({c,wet,score});
 }
 const sites=[];
 for(const region of REGIONS){
  const picks=candidates.get(region.id).sort((a,b)=>b.score-a.score||a.c.x-b.c.x||a.c.z-b.c.z);
  let used=0,count=0;
  for(const {c,wet} of picks){
   const site=makeSite(c,region.id,step,wet);
   if(used+site.parts.length>region.budget)continue;
   sites.push(site);used+=site.parts.length;
   if(++count>=region.limit)break;
  }
 }
 return sites;
}

export function buildDockDetail(docks){
 const pieces=[];
 for(let index=0;index<docks.length;index++){
  const d=docks[index],c=Math.cos(d.angle),s=Math.sin(d.angle);
  function part(role,u,y,v,sx,sy,sz,tone=1){
   pieces.push({region:`dock-${index}`,role,x:d.cx+u*c+v*s,y,z:d.cz-u*s+v*c,sx,sy,sz,yaw:d.angle,tilt:0,tone});
  }
  const planks=Math.round(d.length/.65);
  for(let i=0;i<planks;i++){
   const v=-d.length/2+(i+.5)*d.length/planks;
   for(const side of [-1,1]){
    if(hash(i,index,780+side)<.40)continue;
    const u=side*(.20+hash(i,index,784+side)*(d.width*.5-.65));
    part('grainDark',u,.964,v+(hash(i,index,790+side)-.5)*.27,.12+hash(i,index,794+side)*.26,.009,.018,.93);
    if(i%6===0)part('grainLight',u+.045,.965,v+.045,.17,.009,.022,1.02);
   }
  }
  const posts=Math.ceil(d.length/5);
  for(let i=0;i<=posts;i++)for(const side of [-1,1]){
   const u=side*(d.width/2+.08),v=-d.length/2+i*d.length/posts;
   part('iron',u,2.165,v,.07,.026,.07,.91);
   if(i%2===0)part('iron',u+side*.151,1.36,v,.025,.085,.085,.91);
  }
 }
 return pieces;
}

export function createShoreDetail(group,cells,step,originX,originZ,docks,cabin,initialSeason='summer',breeze={value:0}){
 const sites=buildShoreDetail(cells,step,originX,originZ,docks,cabin),buckets=new Map();
 function append(region,layer,p){
  const key=`${region}/${layer}`;
  if(!buckets.has(key))buckets.set(key,{layer,parts:[]});
  buckets.get(key).parts.push(p);
 }
 for(const site of sites){
  const root=[site.x,site.y,site.z,-1.02];
  for(const p of site.parts)append(site.region,PERSISTENT.includes(p.role)?'dry':'soft',{...p,root});
 }
 for(const p of buildDockDetail(docks))append(p.region,'timber',p);
 const geometry=new THREE.BoxGeometry(1,1,1),material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.97});
 const plants=material.clone();
 applyBreeze(plants,breeze);
 const dummy=new THREE.Object3D(),color=new THREE.Color(),meshes=[];
 for(const [key,{layer,parts}] of buckets){
  const planted=layer!=='timber',shape=planted?geometry.clone():geometry;
  if(planted)addPivots(shape,parts);
  const mesh=new THREE.InstancedMesh(shape,planted?plants:material,parts.length);
  mesh.name=`Shore detail / ${key}`;
  for(let i=0;i<parts.length;i++){
   const p=parts[i];
   dummy.position.set(p.x,p.y,p.z);dummy.scale.set(p.sx,p.sy,p.sz);
   dummy.rotation.set(0,p.yaw,p.tilt,'YXZ');dummy.updateMatrix();
   mesh.setMatrixAt(i,dummy.matrix);
   // Allocate instance colors even when loading directly into winter.
   color.set(PALETTES[layer==='timber'?'timber':'summer'][p.role]).multiplyScalar(p.tone);
   mesh.setColorAt(i,color);
  }
  mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
  // Receive existing shadows without a dense new shadow-caster layer.
  mesh.receiveShadow=true;mesh.castShadow=false;
  group.add(mesh);meshes.push({mesh,layer,parts});
 }
 let currentSeason;
 function setSeason(season){
  if(!['spring','summer','autumn','winter'].includes(season))season='summer';
  if(currentSeason===season)return;
  currentSeason=season;
  for(const {mesh,layer,parts} of meshes){
   mesh.visible=layer!=='soft'||season!=='winter';
   if(!mesh.visible)continue;
   const palette=layer==='timber'?PALETTES.timber:PALETTES[season];
   for(let i=0;i<parts.length;i++){
    const p=parts[i];color.set(palette[p.role]).multiplyScalar(p.tone);mesh.setColorAt(i,color);
   }
   mesh.instanceColor.needsUpdate=true;
  }
 }
 setSeason(initialSeason);return {setSeason};
}
