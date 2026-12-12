import * as THREE from 'three';
import { SCENE_SPOTS } from '../composition.js';
import { planCastTargets } from '../angling.js';

// One compact, non-shadow-casting batch for Willow's emergent reed beds.
// Keep the entire blade/head footprint within this radius, not just the root.
export const WILLOW_REED_BATCH = 'Willow Pier / reed shallows';
export const REED_RADIUS = .40;
export const CAST_CLEARANCE = 1.5;
export const MAX_WILLOW_REED_SITES = 14;
export const REED_PARTS_PER_SITE = Object.freeze({spring:10,summer:10,autumn:6,winter:4});
const MANUAL_CAST_REACH = 26; // Conservative horizontal bound of main's 3D click range.
const MANUAL_MARGIN = .12;
const DIRECTIONS = [[1,0],[-1,0],[0,1],[0,-1]];
const PALETTES = {
  spring: {stem:'#91a96a',blade:'#78a05d',seed:'#ad9058'},
  summer: {stem:'#81965a',blade:'#6b8d4e',seed:'#a48450'},
  autumn: {stem:'#ad905d',blade:'#b99a65',seed:'#8f704c'},
  winter: {stem:'#a08a6a',seed:'#8f8069',snow:'#e5ece7'}
};

function hash(i,j,s){
  let h=Math.imul(i+1,0x9e3779b1)^Math.imul(j+1,0x85ebca6b)^Math.imul(s+1,0xc2b2ae35);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967296;
}

function segmentDistance(x,z,a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
}

// A bank-side pocket must not sit in front of a reachable manual water
// target either. Sample the angular cone through its padded footprint,
// from first possible intersection to the outer click range. Reject any
// water sample. Wet pockets instead stay entirely outside click range.
function manualPathClear(x,z,spot,groundHeight){
  const p=spot.position,dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
  const radius=REED_RADIUS+MANUAL_MARGIN;
  if(d-radius>MANUAL_CAST_REACH)return true;
  if(d<=radius)return false;
  const bearing=Math.atan2(dz,dx),half=Math.asin(radius/d);
  const spacing=.15,end=MANUAL_CAST_REACH+spacing;
  const rays=Math.max(1,Math.ceil(2*half*MANUAL_CAST_REACH/spacing));
  for(let i=0;i<=rays;i++){
    const a=bearing-half+2*half*i/rays,delta=a-bearing;
    const first=d*Math.cos(delta)-Math.sqrt(Math.max(0,radius*radius-(d*Math.sin(delta))**2));
    const ux=Math.cos(a),uz=Math.sin(a);
    for(let distance=first;distance<end;distance+=spacing){
      if(groundHeight(p.x+ux*distance,p.z+uz*distance)<0)return false;
    }
    if(first<=end&&groundHeight(p.x+ux*end,p.z+uz*end)<0)return false;
  }
  return true;
}

export function buildWillowReedSites(cells,step,originX,originZ,groundHeight){
  // Use actual rendered bank cells and exposed faces, independent of input order.
  const key=(i,j)=>i+','+j;
  const grid=new Map(cells.map(c=>[key(Math.round((c.x-originX)/step),Math.round((c.z-originZ)/step)),c]));
  const corridors=SCENE_SPOTS.flatMap(spot=>[spot.cast,...Object.values(planCastTargets(spot,groundHeight))]
    .map(target=>[spot.position,target]));
  const pockets=new Map();
  for(const c of cells){
    const i=Math.round((c.x-originX)/step),j=Math.round((c.z-originZ)/step);
    const cellX=originX+i*step,cellZ=originZ+j*step;
    const side=cellX>=-37&&cellX<=-15?'west':cellX>=-3&&cellX<=20?'east':null;
    if(!side||cellZ<14||cellZ>30||c.h<0||c.h>2.3)continue;
    for(let direction=0;direction<DIRECTIONS.length;direction++){
      const [dx,dz]=DIRECTIONS[direction];
      if(grid.has(key(i+dx,j+dz)))continue;
      for(const kind of ['bank','water']){
        // The dry roots and the emergent roots each fit inside one cell.
        const offset=step*(kind==='bank'?1/15:.9);
        const x=cellX+dx*offset,z=cellZ+dz*offset;
        if(Math.abs(x+8)<3.8||Math.hypot(x+11.5,z-16)<3||
          (Math.abs(x+20)<6.2&&Math.abs(z-22)<5.4))continue;
        if(corridors.some(([a,b])=>segmentDistance(x,z,a,b)<=REED_RADIUS+CAST_CLEARANCE))continue;
        if(kind==='water'){
          if(groundHeight(x,z)>=0||SCENE_SPOTS.some(({position:p})=>
            Math.hypot(x-p.x,z-p.z)<=MANUAL_CAST_REACH+REED_RADIUS+MANUAL_MARGIN))continue;
        }else{
          // The full bank-side envelope stays out of manually aimable water.
          if([-1,0,1].some(a=>[-1,0,1].some(b=>groundHeight(x+a*REED_RADIUS,z+b*REED_RADIUS)<0)))continue;
          if(SCENE_SPOTS.some(spot=>!manualPathClear(x,z,spot,groundHeight)))continue;
        }
        const anchor=kind==='bank'?(side==='west'?-19:3):(side==='west'?-34:15);
        const score=hash(i,j,31+direction+(kind==='water'?10:0))+
          .8*(1-Math.min(1,Math.abs(x-anchor)/10));
        const bucket=side+'/'+kind;
        if(!pockets.has(bucket))pockets.set(bucket,[]);
        pockets.get(bucket).push({i,j,cellX,cellZ,direction,side,kind,x,z,
          y:kind==='bank'?c.h+.30:-.15,score});
      }
    }
  }
  const sites=[];
  for(const side of ['west','east'])for(const kind of ['bank','water']){
    const candidates=(pockets.get(side+'/'+kind)||[]).sort((a,b)=>
      b.score-a.score||a.i-b.i||a.j-b.j||a.direction-b.direction);
    let count=0;
    for(const site of candidates){
      if(sites.some(s=>Math.hypot(s.x-site.x,s.z-site.z)<2*REED_RADIUS+.05))continue;
      sites.push(site);
      if(++count===(kind==='bank'?4:3))break;
    }
  }
  return sites;
}

// Root-to-tip voxel blades, with the same seeded stalks surviving each
// seasonal thinning pass. Keep winter snow on the surviving seed heads.
export function buildWillowReedParts(sites,season='summer'){
  if(!Object.hasOwn(PALETTES,season))season='summer';
  const parts=[];
  const winter=season==='winter',autumn=season==='autumn';
  for(const site of sites){
    const {x,y,z,i,j,direction,kind}=site;
    const r=s=>hash(i,j,s+direction*100+(kind==='water'?500:0));
    const spin=r(1)*Math.PI*2;
    const stature=(winter?.82:autumn?.94:1)*(kind==='bank'?.84:1);
    const stalks=winter?2:autumn?3:5;
    function blade(role,ax,ay,az,bx,by,bz,width,tone){
      const dx=bx-ax,dy=by-ay,dz=bz-az,horizontal=Math.hypot(dx,dz);
      parts.push({role,x:x+(ax+bx)/2,y:y+(ay+by)/2,z:z+(az+bz)/2,
        sx:width,sy:Math.hypot(horizontal,dy),sz:width,
        yaw:-Math.atan2(dz,dx),tilt:-Math.atan2(horizontal,dy),tone});
    }
    function block(role,dx,dy,dz,sx,sy,sz,yaw,tone){
      parts.push({role,x:x+dx,y:y+dy,z:z+dz,sx,sy,sz,yaw,tilt:0,tone});
    }
    for(let k=0;k<stalks;k++){
      const a=spin+k*2.39996,ux=Math.cos(a),uz=Math.sin(a);
      const base=.07+r(10+k)*.07,reach=.15+r(20+k)*.07;
      const height=(.72+r(30+k)*.56)*stature;
      const tone=.88+r(40+k)*.20;
      blade('stem',ux*base,0,uz*base,ux*reach,height,uz*reach,
        winter?.039:autumn?.044:.055,tone);
      if(k<(winter?1:2)){
        block('seed',ux*reach,height+.055,uz*reach,.10,.17,.105,-a,tone);
        if(winter)block('snow',ux*reach,height+.155,uz*reach,.13,.045,.13,-a,1);
      }
      if(k<(winter?0:autumn?1:3)){
        blade('blade',ux*base,height*.22,uz*base,ux*.31,height*.60,uz*.31,
          autumn?.052:.076,tone);
      }
    }
  }
  return parts;
}

export function createWillowReeds(group,cells,step,originX,originZ,groundHeight,initialSeason='summer'){
  const sites=buildWillowReedSites(cells,step,originX,originZ,groundHeight);
  if(!sites.length)return {setSeason(){}};
  // Merge all stalks, blades, heads and snow caps into one instanced draw,
  // sharing one box geometry and one material across every season.
  const geometry=new THREE.BoxGeometry(1,1,1);
  const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1});
  const mesh=new THREE.InstancedMesh(geometry,material,sites.length*REED_PARTS_PER_SITE.summer);
  mesh.name=WILLOW_REED_BATCH;
  mesh.castShadow=false;mesh.receiveShadow=true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  let currentSeason;
  function setSeason(season){
    if(!Object.hasOwn(PALETTES,season))season='summer';
    if(currentSeason===season)return;
    currentSeason=season;
    const parts=buildWillowReedParts(sites,season);
    mesh.count=parts.length;
    for(let i=0;i<parts.length;i++){
      const p=parts[i];
      dummy.position.set(p.x,p.y,p.z);dummy.scale.set(p.sx,p.sy,p.sz);
      dummy.rotation.set(0,p.yaw,p.tilt,'YXZ');dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
      mesh.setColorAt(i,color.set(PALETTES[season][p.role]).multiplyScalar(p.tone));
    }
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
  }
  setSeason(initialSeason);
  group.add(mesh);
  return {mesh,setSeason};
}
