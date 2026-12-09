// Presentation only: neither fish identity nor gameplay RNG is used.
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = (a, b, value) => {
  const t = clamp01((value-a)/(b-a));
  return t*t*(3-2*t);
};
export const SHADOW_LENGTH=1.68;
export const SHADOW_WIDTH=.72;
const END=.44, WAKE_LENGTH=1.42, HALF_WIDTH=.65;
const validPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);

function headings(target,origin,variant){
  const dx=target.x-origin.x,dz=target.z-origin.z;
  const angle=Math.hypot(dx,dz)>.01?Math.atan2(dz,dx):0;
  const side=variant%2?-1:1;
  return [32*side,-32*side,0,65*side,-65*side,100*side,-100*side,180].map(offset=>{
    const theta=angle+offset*Math.PI/180;
    return {x:Math.cos(theta),z:Math.sin(theta),heading:-theta};
  });
}

// Sample the entire swept footprint, not only endpoints. Include the nose,
// tail and both wake edges, with intermediate lateral samples.
function clearCorridor(target,direction,min,max,halfWidth,groundHeight){
  if(typeof groundHeight!=='function')return true;
  const {x,z}=direction,steps=Math.max(1,Math.ceil((max-min)/.25));
  for(let i=0;i<=steps;i++){
    const d=min+(max-min)*i/steps;
    for(const across of [-halfWidth,-halfWidth*.5,0,halfWidth*.5,halfWidth]){
      if(!(groundHeight(target.x+x*d-z*across,target.z+z*d+x*across)<0))return false;
    }
  }
  return true;
}

export function planApproach(target,origin,groundHeight,variant=0){
  if(!validPoint(target)||!validPoint(origin))return null;
  const directions=headings(target,origin,variant);
  for(const distance of [2.8,1.8,1.1]){
    for(const direction of directions){
      if(clearCorridor(target,direction,END-SHADOW_LENGTH*.5,distance+WAKE_LENGTH,HALF_WIDTH,groundHeight)){
        return {...direction,distance,scale:1,mode:'glide'};
      }
    }
  }
  return null;
}

// The stationary cue needs less open water. Shrink it if necessary and
// retain the unchanged float, splash and audio cues if even that cannot fit.
export function planStationary(target,origin,groundHeight,variant=0){
  if(!validPoint(target)||!validPoint(origin))return null;
  const directions=headings(target,origin,variant);
  for(const scale of [1,.65,.42]){
    for(const direction of directions){
      const distance=END*scale;
      if(clearCorridor(target,direction,distance-SHADOW_LENGTH*.5*scale,
        distance+SHADOW_LENGTH*.5*scale,SHADOW_WIDTH*.5*scale,groundHeight)){
        return {...direction,distance,scale,mode:'stationary'};
      }
    }
  }
  return null;
}

// Spinner timing can jump or rewind. Match the renderer's bounded visible
// frame duration so the visual clock does not lag on a slow device.
export function advanceApproachProgress(previous,desired,dt){
  const from=Number.isFinite(previous)?clamp01(previous):0;
  const to=Number.isFinite(desired)?clamp01(desired):from;
  const step=Number.isFinite(dt)?Math.max(0,Math.min(.25,dt))*1.8:0;
  return Math.min(1,from+Math.min(step,Math.max(0,to-from)));
}

export function approachPose(plan,progress,{biting=false,reducedMotion=false}={}){
  if(!plan)return null;
  const resting=END*(plan.scale??1);
  if(biting)return {distance:resting,shadow:1,wake:0};
  const p=Number.isFinite(progress)?clamp01(progress):0;
  if(reducedMotion||plan.mode==='stationary'){
    return {distance:resting,shadow:smooth(.48,.68,p)*.75,wake:0};
  }
  const visibility=smooth(.18,.36,p);
  const glide=smooth(.16,.59,p),settle=smooth(.60,1,p);
  return {
    distance:.68+(plan.distance-.68)*(1-glide)-(.68-END)*settle,
    shadow:visibility*(.70+.30*smooth(.53,.94,p)),
    wake:visibility*(1-smooth(.40,.72,p)),
  };
}

// Own encounter lifetime separately from rendering. Entering waiting or
// bite plans once per cast; leaving those phases clears all cue state.
export function createFishApproach(){
  let plan=null,progress=0,previousTarget=null,previousPhase=null,variant=0;
  return {
    update({phase,desired=0,dt=0,target,origin,groundHeight,reducedMotion=false}){
      if(!['waiting','bite'].includes(phase)||!validPoint(target)||!validPoint(origin)){
        plan=null;progress=0;previousTarget=null;previousPhase=phase;
        return null;
      }
      if(!previousTarget||previousTarget.x!==target.x||previousTarget.z!==target.z||
        (phase==='waiting'&&previousPhase==='bite')){
        const side=variant++;
        plan=planApproach(target,origin,groundHeight,side)||planStationary(target,origin,groundHeight,side);
        progress=0;previousTarget={x:target.x,z:target.z};
      }
      previousPhase=phase;
      progress=phase==='bite'?1:advanceApproachProgress(progress,desired,dt);
      const pose=approachPose(plan,progress,{biting:phase==='bite',reducedMotion});
      if(!pose)return null;
      return {...pose,x:target.x+plan.x*pose.distance,z:target.z+plan.z*pose.distance,
        heading:plan.heading,scale:plan.scale,progress,mode:reducedMotion?'stationary':plan.mode};
    }
  };
}

// A procedural alpha plate: rounded flank, tapered caudal peduncle and
// translucent forked tail. Soft edges read as submerged, not painted on
// the reflective surface. No external asset or per-frame rasterization.
export function shadowMask(width=64,height=32){
  const bytes=new Uint8Array(width*height*4);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=(i+.5)/width*2-1,z=(j+.5)/height*2-1;
    const body=1-Math.hypot((x+.25)/.58,z/.72);
    const stem=1-Math.hypot((x-.36)/.38,z/.26);
    const tail=Math.min((x-.42)/.12,(.94-x)/.12,
      (.13+(x-.42)*1.15-Math.abs(z))/.14,
      (Math.abs(z)+(.83-x)*1.5)/.12);
    const alpha=Math.max(smooth(-.10,.24,body),.78*smooth(-.12,.30,stem),.62*smooth(-.08,.25,tail));
    const k=(j*width+i)*4;
    bytes[k]=bytes[k+1]=bytes[k+2]=255;bytes[k+3]=Math.round(alpha*255);
  }
  return bytes;
}

// Center vertices carry light; both edges and tips are transparent.
export function wakeRibbon(){
  const stations=[
    [.10,.07,.008,0],[.34,.13,.078,.94],[.68,.25,.090,.74],
    [1.08,.39,.055,.36],[WAKE_LENGTH,.55,.006,0],
  ];
  const positions=[],colors=[],indices=[];
  for(const side of [-1,1]){
    const start=positions.length/3;
    for(const [x,z,half,alpha] of stations){
      for(const across of [-1,0,1]){
        positions.push(x,0,side*(z+across*half));
        colors.push(1,1,1,across===0?alpha:0);
      }
    }
    for(let i=0;i<stations.length-1;i++)for(let j=0;j<2;j++){
      const a=start+i*3+j,b=a+3;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  return {positions,colors,indices};
}
