import { SCENE_SPOTS } from '../composition.js';
import { planCastTargets } from '../angling.js';

// WP-3.9: local details only. The existing bark and chipped-stone
// instances already share face snow, and stone also shares waterline shading.
export const PINEHAVEN_CLEARANCE=1.5;
const ROOT_ANCHORS=[
  {id:'north roots',x:-62.5,z:-29,angles:[-1.05,-.25,.55]},
  {id:'south roots',x:-61.7,z:-15.5,angles:[-.20,.45,1.03]}
];
// Authored pockets on either side of the pier, facing the default play
// camera. Snap to actual rendered bank cells and require an exposed face.
const ROCK_ANCHORS=[
  [-56.8,-32.8,0,-1],[-53.2,-30.4,1,0],[-48.4,-25.6,1,0],
  [-55.6,-13.6,0,1],[-52,-16,0,1],[-50.8,-18.4,1,0]
];

function segmentDistance(x,z,a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
}
function castCorridors(groundHeight){
  return SCENE_SPOTS.flatMap(spot=>[spot.cast,...Object.values(planCastTargets(spot,groundHeight))]
    .map(target=>[spot.position,target]));
}
function clearPart(p,corridors){
  // A conservative enclosing sphere includes rotated roots and the chipped
  // stone geometry (its local vertices are all within +/-.75).
  const r=Math.hypot(p.sx,p.sy,p.sz)*(p.key==='bark'?.5:.75);
  return corridors.every(([a,b])=>segmentDistance(p.x,p.z,a,b)>r+PINEHAVEN_CLEARANCE)&&
    // Keep the full pier, posts and the walk onto its landward end clear.
    (p.x+r<-58.5||p.x-r>-40.5||Math.abs(p.z+22)>1.55+r);
}

// A feathered, spatial tint, not a spot/camera switch. The green channel
// (also used by the conifer wood shader) stays unchanged.
export function pinehavenCanopyWeight(x,z){
  const t=Math.max(0,Math.min(1,(1.2-Math.hypot((x+64)/18,(z+23)/15))/.5));
  return t*t*(3-2*t);
}

export function buildPinehavenRootSites(trees){
  // Attach only to conifers actually planted by the original forest pass.
  // Never move or add a tree just to put a root in a convenient place.
  return ROOT_ANCHORS.flatMap(anchor=>{
    const tree=trees.filter(t=>Math.hypot(t.x-anchor.x,t.z-anchor.z)<1.5)
      .sort((a,b)=>Math.hypot(a.x-anchor.x,a.z-anchor.z)-Math.hypot(b.x-anchor.x,b.z-anchor.z)||
        a.x-b.x||a.z-b.z)[0];
    return tree?[{...tree,id:anchor.id,angles:anchor.angles.slice()}]:[];
  });
}

export function buildPinehavenRootParts(sites,groundHeight,step,originX=-124,originZ=-112){
  const corridors=castCorridors(groundHeight);
  const floor=(x,z)=>groundHeight(originX+Math.round((x-originX)/step)*step,
    originZ+Math.round((z-originZ)/step)*step);
  return sites.flatMap(site=>{
    const parts=[];
    for(const [arm,angle] of site.angles.entries()){
      const reach=[3.4,3.15,3.65][arm],points=[];
      for(const [i,t] of [0,.38,.72,1].entries()){
        // Bend the last stretch a little, then sink the taper into the
        // rendered shelf rather than ending in a floating horizontal beam.
        const a=angle+(arm-1)*.13*t;
        const x=site.x+Math.cos(a)*reach*t,z=site.z+Math.sin(a)*reach*t;
        const h=floor(x,z);
        if(h<0)return [];
        const y=i===0?site.y+.47:h+.32+[0,.29,.21,.12][i];
        points.push({x,y,z});
      }
      for(let i=0;i<3;i++){
        const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
        const horizontal=Math.hypot(dx,dz),width=[.58,.42,.26][i];
        parts.push({site:site.id,key:'bark',x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,
          sx:width,sy:Math.hypot(horizontal,dy)+.13,sz:width*.86,
          tone:[1.10,1.02,.93][i]+arm*.035,
          yaw:-Math.atan2(dz,dx),tilt:-Math.atan2(horizontal,dy)});
      }
    }
    return parts.every(p=>clearPart(p,corridors))?parts:[];
  });
}

export function buildPinehavenRockSites(cells,step,originX=-124,originZ=-112){
  const key=(i,j)=>i+','+j;
  const grid=new Map(cells.map(c=>[key(Math.round((c.x-originX)/step),Math.round((c.z-originZ)/step)),c]));
  return ROCK_ANCHORS.flatMap(([x,z,dx,dz],id)=>{
    const i=Math.round((x-originX)/step),j=Math.round((z-originZ)/step),c=grid.get(key(i,j));
    if(!c||c.h<0||c.h>2.3||grid.has(key(i+dx,j+dz)))return [];
    return [{id:'rock '+id,i,j,x:originX+i*step,z:originZ+j*step,h:c.h,dx,dz}];
  });
}

export function buildPinehavenRockParts(sites,groundHeight){
  const corridors=castCorridors(groundHeight);
  return sites.flatMap((site,i)=>{
    const {x,z,dx,dz}=site,spin=-Math.atan2(dz,dx)+Math.PI/2,jitter=(i%3-1)*.09;
    // One dark waterline ledge, a raised split face and a smaller wet
    // fragment. All three use the world's existing chipped rock shape.
    const parts=[
      ['stoneDark',.66,0,.28,1.72,.86,1.17,.96, .12,-.12],
      ['stone',.73,.43,.68,1.16,.76,.76,1.10,-.39,.16],
      ['stone',1.17,-.47,.19,.85,.51,.77,.89,.73,-.18]
    ].map(([key,normal,along,y,sx,sy,sz,tone,yaw,tilt])=>{
      // The analytic shore can protrude into the first rendered water cell.
      // Nudge only the low fragment outward until its centre is also wet
      // in the ground map; never scatter pieces far offshore.
      if(y<.2){
        const wet=[normal,normal+.18,normal+.48].find(n=>
          groundHeight(x+dx*n-dz*along,z+dz*n+dx*along)<0);
        if(wet!==undefined)normal=wet;
      }
      return {site:site.id,key,x:x+dx*normal-dz*along,y:y+jitter*.4,z:z+dz*normal+dx*along,
        sx:sx*(1+jitter),sy,sz,tone:tone+jitter*.3,yaw:spin+yaw+jitter,tilt};
    });
    return parts.every(p=>clearPart(p,corridors))&&groundHeight(parts[2].x,parts[2].z)<0?parts:[];
  });
}

export function emitPinehavenParts(box,parts){
  for(const p of parts)box(p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt);
}
