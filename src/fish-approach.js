// The encounter is a visual actor: an unmarked silhouette with a shared
// anatomical movement style, independent of difficulty and gameplay randomness.
// Local +X points back along the swimming trail.
const clamp01=v=>Math.max(0,Math.min(1,v));
const smooth=(a,b,v)=>{const t=clamp01((v-a)/(b-a));return t*t*(3-2*t);};
const lerp=(a,b,t)=>a+(b-a)*t;
const validPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
export const SHADOW_LENGTH=2.08, SHADOW_WIDTH=.94;
export const MASK_WIDTH=128, MASK_HEIGHT=64;
export const TAIL_SWING=.16;
const REST=.86, WAKE_LENGTH=2.16, WAKE_HALF_WIDTH=.96;
const ARRIVAL_TIME=.30;

function headings(target,origin,variant){
  const dx=target.x-origin.x,dz=target.z-origin.z;
  const base=Math.hypot(dx,dz)>.01?Math.atan2(dz,dx):0;
  const side=variant%2?-1:1;
  return [32*side,-32*side,0,65*side,-65*side,100*side,-100*side,180].map(offset=>{
    const angle=base+offset*Math.PI/180;
    return {x:Math.cos(angle),z:Math.sin(angle),heading:-angle};
  });
}

// C1-continuous bowed path: tangent is straight at both ends. A fish
// approaches obliquely and turns into the float instead of sliding sideways.
// Continue the path linearly beyond its start for the vanishing wake.
export function samplePath(plan,distance){
  const rest=REST*plan.scale, span=Math.max(.01,plan.distance-rest);
  const u=clamp01((distance-rest)/span);
  const bow=plan.curve*Math.sin(Math.PI*u)**2;
  const slope=plan.curve*Math.PI*Math.sin(2*Math.PI*u)/span;
  const dx=plan.x-plan.z*slope,dz=plan.z+plan.x*slope;
  const norm=Math.hypot(dx,dz);
  return {x:plan.x*distance-plan.z*bow,z:plan.z*distance+plan.x*bow,
    tx:dx/norm,tz:dz/norm,heading:-Math.atan2(dz,dx)};
}

function waterAt(target,x,z,terrain){
  return terrain(target.x+x,target.z+z)<0;
}

// Check a conservative sampled body rectangle at every position along
// the curve, including maximum tail deformation. Test the separate wake
// envelope along its full trail. This also protects manual bank casts.
function clearBody(target,plan,d,terrain){
  const p=samplePath(plan,d),halfL=SHADOW_LENGTH*.5*plan.scale;
  const halfW=(SHADOW_WIDTH*.5+(plan.mode==='glide'?TAIL_SWING:0))*plan.scale;
  const nx=Math.max(1,Math.ceil(2*halfL/.25)),nz=Math.max(1,Math.ceil(2*halfW/.25));
  for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
    const a=lerp(-halfL,halfL,i/nx),b=lerp(-halfW,halfW,j/nz);
    if(!waterAt(target,p.x+p.tx*a-p.tz*b,p.z+p.tz*a+p.tx*b,terrain))return false;
  }
  return true;
}
function clearPath(target,plan,terrain){
  if(typeof terrain!=='function')return true;
  const rest=REST*plan.scale;
  if(plan.mode==='stationary')return clearBody(target,plan,rest,terrain);
  const bodySteps=Math.ceil((plan.distance-rest)/.22);
  for(let i=0;i<=bodySteps;i++){
    if(!clearBody(target,plan,lerp(rest,plan.distance,i/bodySteps),terrain))return false;
  }
  const end=plan.distance+WAKE_LENGTH,steps=Math.ceil((end-rest)/.22);
  for(let i=0;i<=steps;i++){
    const p=samplePath(plan,lerp(rest,end,i/steps));
    for(const b of [-WAKE_HALF_WIDTH,-WAKE_HALF_WIDTH*.5,0,WAKE_HALF_WIDTH*.5,WAKE_HALF_WIDTH]){
      if(!waterAt(target,p.x-p.tz*b,p.z+p.tx*b,terrain))return false;
    }
  }
  return true;
}

export function planApproach(target,origin,terrain,variant=0,style=null){
  if(!validPoint(target)||!validPoint(origin))return null;
  const directions=headings(target,origin,variant);
  // Vary the side and amount without changing the anatomical signature.
  // Short flick, broad bow, long straight glide all use the same clearance
  // search; a constrained shore may deliberately erase the distinction.
  const preferred=style?.approachDistance??3.8;
  const bend=(style?.approachBow??.66)*([1,-1,-.42/.66,.42/.66][Math.abs(variant)%4]??1);
  const distances=[preferred,...[3.8,2.8,1.8,1.1].filter(d=>d<preferred)];
  for(const distance of distances){
    for(const curve of [bend*Math.min(1,(distance-REST)/2),0]){
      for(const direction of directions){
        const plan={...direction,distance,curve,scale:1,mode:'glide',cadence:style?.cadence??3.65};
        if(clearPath(target,plan,terrain))return plan;
      }
    }
  }
  return null;
}

export function planStationary(target,origin,terrain,variant=0){
  if(!validPoint(target)||!validPoint(origin))return null;
  for(const scale of [1,.65,.42])for(const direction of headings(target,origin,variant)){
    const plan={...direction,distance:REST*scale,curve:0,scale,mode:'stationary'};
    if(clearPath(target,plan,terrain))return plan;
  }
  return null;
}

// Match the visible-frame cap in timing.js. Never rewind when a spinner
// twitch briefly subtracts presentation time.
export function advanceApproachProgress(previous,desired,dt){
  const from=Number.isFinite(previous)?clamp01(previous):0;
  const to=Number.isFinite(desired)?clamp01(desired):from;
  const step=Number.isFinite(dt)?Math.max(0,Math.min(.25,dt))*1.8:0;
  return Math.min(1,from+Math.min(step,Math.max(0,to-from)));
}

export function approachPose(plan,progress,{biting=false,reducedMotion=false}={}){
  if(!plan)return null;
  const p=Number.isFinite(progress)?clamp01(progress):0,rest=REST*plan.scale;
  if(reducedMotion||plan.mode==='stationary'){
    return {distance:rest,shadow:biting?1:smooth(.39,.69,p)*.84,wake:0,swim:0};
  }
  const reveal=smooth(.10,.29,p);
  const hover=Math.min(plan.distance,rest+.15);
  const distance=lerp(plan.distance,hover,smooth(.12,.54,p))-(hover-rest)*smooth(.60,.92,p);
  // A slight swim beat and a lingering crest decay as the fish slows.
  const swim=smooth(.10,.27,p)*(1-smooth(.47,.93,p));
  return {distance,shadow:biting?1:reveal*(.68+.32*smooth(.42,.91,p)),
    wake:biting?0:reveal*(1-smooth(.49,.81,p)),swim};
}

// State is tied to simulation time, not wall time. A settings pause freezes
// the pose, including the tail. Once reduced motion is requested during a
// cast it stays stationary until the next cast; disabling it cannot send
// a visible fish backwards. A late hook cue never teleports an already
// visible approach: it finishes its last small glide within .30 seconds.
export function createFishApproach(){
  let plan=null,progress=0,beat=0,previousTarget=null,previousPhase=null,variant=0,side=0;
  let stationary=false,stationaryFade=1,arrivalFrom=1,arrivalAge=0;
  function reset(){
    plan=null;progress=0;beat=0;previousTarget=null;previousPhase=null;
    stationary=false;stationaryFade=1;arrivalFrom=1;arrivalAge=0;
  }
  return {
    reset,
    update({phase,desired=0,dt=0,target,origin,groundHeight,reducedMotion=false,paused=false,style=null}){
      if(!['waiting','bite'].includes(phase)||!validPoint(target)||!validPoint(origin)){
        reset();return null;
      }
      const step=paused||!Number.isFinite(dt)?0:Math.max(0,Math.min(.25,dt));
      const fresh=!previousTarget||previousTarget.x!==target.x||previousTarget.z!==target.z||
        (phase==='waiting'&&previousPhase==='bite');
      if(fresh){
        reset();side=variant++;
        stationary=reducedMotion;
        plan=stationary?planStationary(target,origin,groundHeight,side):
          planApproach(target,origin,groundHeight,side,style)||planStationary(target,origin,groundHeight,side);
        stationary=stationary||plan?.mode==='stationary';
        previousTarget={x:target.x,z:target.z};
      }else if(reducedMotion&&!stationary){
        stationary=true;stationaryFade=0;
        plan=planStationary(target,origin,groundHeight,side);
      }
      if(!plan){previousPhase=phase;return null;}
      if(phase==='bite'){
        if(previousPhase!=='bite'){
          // If there was no visible approach, show the normal bite cue now.
          arrivalFrom=fresh||stationary||progress<.20?1:progress;
          arrivalAge=0;
          progress=arrivalFrom;
        }else{
          arrivalAge+=step;
          progress=lerp(arrivalFrom,1,smooth(0,ARRIVAL_TIME,arrivalAge));
        }
      }else{
        progress=advanceApproachProgress(progress,desired,step);
      }
      previousPhase=phase;
      if(stationary)stationaryFade=Math.min(1,stationaryFade+step/.22);
      const pose=approachPose(plan,progress,{biting:phase==='bite',reducedMotion:stationary});
      const point=samplePath(plan,pose.distance);
      // Cadence is latched with the path; only the tail rate changes, never
      // the encounter progress, reveal, bite timing or clearance footprint.
      beat=(beat+step*(5+pose.swim*6)*(plan.cadence??3.65)/3.65)%(Math.PI*2);
      return {...pose,shadow:phase==='bite'?pose.shadow:pose.shadow*stationaryFade,
        x:target.x+point.x,z:target.z+point.z,heading:point.heading,
        scale:plan.scale,progress,mode:stationary?'stationary':'glide',
        tailBeat:beat,tailSwing:stationary?0:TAIL_SWING*pose.swim,
        plan,anchorX:target.x,anchorZ:target.z};
    }
  };
}

// A top-down silhouette with a broad shoulder, narrower tail stem, soft
// paired pectoral fins and a translucent fork. The alpha plate is generated
// once, mipmapped, and contains no identifying species markings.
export function shadowMask(width=MASK_WIDTH,height=MASK_HEIGHT){
  const bytes=new Uint8Array(width*height*4);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=(i+.5)/width*2-1,z=Math.abs((j+.5)/height*2-1);
    const body=1-Math.hypot((x+.27)/.61,z/.57);
    const stem=1-Math.hypot((x-.32)/.40,z/.23);
    const fin=Math.min((x+.35)/.17,(.25-x)/.18,
      (z-.28)/.17,(.81-z-(x+.08)*.68)/.20);
    const tail=Math.min((x-.40)/.13,(.94-x)/.12,
      (.12+(x-.40)*1.18-z)/.15,(z+(.82-x)*1.45)/.12);
    const margin=smooth(.025,.09,1-Math.max(Math.abs(x),z));
    const alpha=margin*Math.max(smooth(-.10,.22,body),.82*smooth(-.12,.29,stem),
      .42*smooth(-.08,.28,fin),.72*smooth(-.08,.25,tail));
    const k=(j*width+i)*4;
    bytes[k]=bytes[k+1]=bytes[k+2]=255;bytes[k+3]=Math.round(alpha*255);
  }
  return bytes;
}

// Bend only the rear of the silhouette. Reuse the plane's original vertex
// positions, not incremental offsets, so there is no deformation drift.
export function bendShadow(out,rest,beat,amplitude){
  for(let i=0;i<out.length;i+=3){
    const u=clamp01(rest[i]/SHADOW_LENGTH+.5);
    const weight=smooth(.30,1,u);
    out[i]=rest[i];out[i+1]=rest[i+1];
    out[i+2]=rest[i+2]+Math.sin(beat-u*4.1)*weight*amplitude;
  }
}

// A long tapered pair of smooth crests. Geometry stays allocated; positions
// are rebuilt in-place along the actual bowed trail, never a rigid V sticker.
const STATIONS=15;
function crest(u){
  return {along:.10+(WAKE_LENGTH-.10)*u,
    offset:.07+.74*u**1.20,
    half:.025+.090*Math.sin(Math.PI*u),
    alpha:smooth(0,.18,u)*(1-smooth(.28,1,u))};
}
export function wakeRibbon(){
  const positions=new Float32Array(STATIONS*2*3*3),colors=[],indices=[];
  for(let side=0;side<2;side++){
    const start=side*STATIONS*3;
    for(let i=0;i<STATIONS;i++){
      const {alpha}=crest(i/(STATIONS-1));
      for(const across of [-1,0,1])colors.push(1,1,1,across===0?alpha:0);
    }
    for(let i=0;i<STATIONS-1;i++)for(let j=0;j<2;j++){
      const a=start+i*3+j,b=a+3;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  return {positions,colors,indices};
}
export function writeWakePositions(out,plan,distance){
  let k=0;
  for(const side of [-1,1])for(let i=0;i<STATIONS;i++){
    const {along,offset,half}=crest(i/(STATIONS-1));
    const p=samplePath(plan,distance+along);
    for(const across of [-1,0,1]){
      const lateral=side*(offset+across*half);
      out[k++]=p.x-p.tz*lateral;out[k++]=0;out[k++]=p.z+p.tx*lateral;
    }
  }
}
