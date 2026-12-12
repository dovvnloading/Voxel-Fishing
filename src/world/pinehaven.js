import { SCENE_SPOTS } from '../composition.js';
import { planCastTargets } from '../angling.js';

// WP-3.9: local details only. The existing bark and chipped-stone
// instances already share face snow, and stone also shares waterline shading.
export const PINEHAVEN_CLEARANCE=1.5;
const ROOT_ANCHORS=[
  {id:'north roots',x:-62.5,z:-29,angles:[-.75,-.20,.38],reaches:[6.7,6.5,6.0]},
  {id:'south roots',x:-61.7,z:-15.5,angles:[-.27,.26,.86],reaches:[6.3,6.1,5.2]}
];
// Two pockets on the far lip and three on the camera-facing bank to the
// left of the dock. Spread them along the shore instead of stacking small
// stones in the same projected silhouette. Each anchor has its own scale.
const ROCK_ANCHORS=[
  [-58,-34,0,-1,1.04],[-49.6,-26.8,1,0,.80],
  [-58,-12.4,0,1,1.08],[-54.4,-14.8,0,1,.82],[-50.8,-17.2,1,0,1.00]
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

// Color the whole western woodland around Pinehaven, from the headland
// to the wooded slopes behind it. A broad, constant core avoids a patch of
// differently colored shoreline trees; feather the outer forest back into
// the shared palette before reaching the Willow and Moonfall compositions.
// This is world-space placement, not a change when the player moves.
export function pinehavenCanopyWeight(x,z){
  const distance=Math.hypot((x+76)/44,(z+23)/43);
  const t=Math.max(0,Math.min(1,(1.55-distance)/.55));
  return t*t*(3-2*t);
}

export function buildPinehavenRootSites(trees){
  // Attach only to conifers actually planted by the original forest pass.
  // Never move or add a tree just to put a root in a convenient place.
  return ROOT_ANCHORS.flatMap(anchor=>{
    const tree=trees.filter(t=>Math.hypot(t.x-anchor.x,t.z-anchor.z)<1.5)
      .sort((a,b)=>Math.hypot(a.x-anchor.x,a.z-anchor.z)-Math.hypot(b.x-anchor.x,b.z-anchor.z)||
        a.x-b.x||a.z-b.z)[0];
    return tree?[{...tree,id:anchor.id,angles:anchor.angles.slice(),reaches:anchor.reaches.slice()}]:[];
  });
}

export function buildPinehavenRootParts(sites,groundHeight,step,originX=-124,originZ=-112){
  const corridors=castCorridors(groundHeight);
  const floor=(x,z)=>groundHeight(originX+Math.round((x-originX)/step)*step,
    originZ+Math.round((z-originZ)/step)*step);
  return sites.flatMap(site=>{
    const parts=[];
    for(const [arm,angle] of site.angles.entries()){
      const reach=site.reaches[arm],points=[];
      for(const [i,t] of [0,.28,.64,1].entries()){
        // Start on the lower trunk, arch over the descending shelf, then
        // bury the tapered end. The raised middle reads at play distance;
        // the water-facing arms reach beyond the low crown and bank reeds.
        const a=angle+(arm-1)*.10*t;
        const x=site.x+Math.cos(a)*reach*t,z=site.z+Math.sin(a)*reach*t;
        const h=floor(x,z);
        if(h<0)return [];
        const y=i===0?site.y+1.65:h+.32+[0,1.25,.8,0][i];
        points.push({x,y,z});
      }
      for(let i=0;i<3;i++){
        const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
        const horizontal=Math.hypot(dx,dz),width=[1.18,.83,.52][i];
        parts.push({site:site.id,key:'bark',x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,
          sx:width,sy:Math.hypot(horizontal,dy)+.27,sz:width*.84,
          tone:[1.30,1.18,1.04][i]+arm*.04,
          yaw:-Math.atan2(dz,dx),tilt:-Math.atan2(horizontal,dy)});
      }
    }
    return parts.every(p=>clearPart(p,corridors))?parts:[];
  });
}

export function buildPinehavenRockSites(cells,step,originX=-124,originZ=-112){
  const key=(i,j)=>i+','+j;
  const grid=new Map(cells.map(c=>[key(Math.round((c.x-originX)/step),Math.round((c.z-originZ)/step)),c]));
  return ROCK_ANCHORS.flatMap(([x,z,dx,dz,scale],id)=>{
    const i=Math.round((x-originX)/step),j=Math.round((z-originZ)/step),c=grid.get(key(i,j));
    if(!c||c.h<0||c.h>2.3||grid.has(key(i+dx,j+dz)))return [];
    return [{id:'rock '+id,i,j,x:originX+i*step,z:originZ+j*step,h:c.h,dx,dz,scale}];
  });
}

export function buildPinehavenRockParts(sites,groundHeight){
  const corridors=castCorridors(groundHeight);
  return sites.flatMap(site=>{
    const {x,z,dx,dz,scale}=site,spin=-Math.atan2(dz,dx)+Math.PI/2;
    const index=Number(site.id.slice(5));
    // A dark, half-submerged footing, a taller pale tilted slab and a
    // broken-off wet fragment. Larger pockets have an additional flake
    // (18 stones in all, the same material counts as the first pass).
    const pieces=[
      ['stoneDark',.84,0,.66,2.40,1.86,1.70,.78,.12,-.21],
      ['stone',.67,.64,1.27,2.10,1.92,1.05,1.31,-.34,index%2?.57:-.48],
      ['stone',1.65,-.70,.42,1.33,1.02,1.08,1.04,.72,-.24]
    ];
    if(index===0||index===2||index===4)pieces.push([
      index===2?'stoneDark':'stone',.96,-1.40,.79,1.12,1.52,.74,index===2?.84:1.19,-.62,.44
    ]);
    const parts=pieces.map(([key,normal,along,y,sx,sy,sz,tone,yaw,tilt])=>{
      // Let the raised slab straddle the lip; put the lower pieces on the
      // wet side of the analytic shore as well as the rendered bank face.
      if(y<1){
        const wet=[normal,normal+.24,normal+.48,normal+.72].find(n=>
          groundHeight(x+dx*n-dz*along,z+dz*n+dx*along)<0);
        if(wet!==undefined)normal=wet;
      }
      // Raise the slab's crown above the actual lip even at the smaller
      // pockets; its lower edge still intersects the slope or footing.
      const height=y>=1?Math.max(y*scale,site.h+.32+.37-sy*scale*.5*Math.cos(tilt)):y*scale;
      return {site:site.id,key,x:x+dx*normal-dz*along,y:height,z:z+dz*normal+dx*along,
        sx:sx*scale,sy:sy*scale,sz:sz*scale,tone,yaw:spin+yaw,tilt};
    });
    return parts.every(p=>clearPart(p,corridors))&&
      [parts[0],parts[2]].every(p=>groundHeight(p.x,p.z)<0)?parts:[];
  });
}

export function emitPinehavenParts(box,parts){
  for(const p of parts)box(p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt);
}
