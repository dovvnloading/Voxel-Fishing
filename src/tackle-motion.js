/** Pure presentation math for anatomy, rig leaders and float cues. */
import { CAST_DURATION } from './fishing.js';

const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
/** Anatomical visual styles, independent of combat archetypes. */
// Optional travel and turn envelopes describe shared movement families,
// not combat profiles. Other styles retain the original neutral travel.
const style=(cadence,sweep,lift,roll,pitch,movement={})=>Object.freeze({cadence,sweep,lift,roll,pitch,...movement});
const styles=Object.freeze({
  dart:style(5.0,1.14,.82,.88,.90,{
    approachDistance:2.8,approachBow:.48,runBow:.35,runCross:.58,turn:.72,flick:1.35,
  }),
  panfish:style(3.65,.92,.80,1.12,.80,{
    approachDistance:3.8,approachBow:.78,runBow:.65,runCross:1.12,turn:1.28,flick:.65,surfaceArc:.85,
  }),
  salmonid:style(3.2,1.08,1.24,.85,1.05,{
    approachDistance:4.8,approachBow:.12,runReach:1.45,runCross:.38,turn:.36,flick:.45,
  }),
  carp:style(2.15,.92,.70,.75,.92),
  pike:style(2.8,1.24,1.02,.62,1.22),
  sturgeon:style(1.75,1.18,.64,.55,1.25),
  jelly:style(2.55,1.20,.94,1.30,.75),
});
const anatomy=Object.freeze({
  'reed-minnow':'dart','starlight-dace':'dart',
  'yellow-perch':'panfish',bluegill:'panfish','silver-bream':'panfish','smallmouth-bass':'panfish',
  'brook-trout':'salmonid','rainbow-trout':'salmonid','ember-salmon':'salmonid','arctic-char':'salmonid',
  'aurora-trout':'salmonid','lake-whitefish':'salmonid',
  'mirror-carp':'carp','golden-tench':'carp','petal-koi':'carp','ghost-koi':'carp',
  'sunscale-pike':'pike','crystal-sturgeon':'sturgeon','heart-of-the-lake':'sturgeon','moon-jellyfin':'jelly',
  'willow-rudd':'panfish','sailfin-grayling':'salmonid','moonveil-catfish':'sturgeon',
});
export const swimStyle=id=>styles[anatomy[id]]??styles.carp;

/** Locate the illustrated snout in normalized model coordinates. The plate
 * silhouettes face left. Average the front two occupied columns, not the
 * image center, which varies significantly between paintings. */
export function mouthFromMask(mask,width,height){
  let first=width;
  for(let y=0;y<height;y++)for(let x=0;x<first;x++)
    if(mask[y*width+x])first=x;
  if(first===width)return {x:-.48,y:0,z:0};
  let sum=0,count=0;
  for(let y=0;y<height;y++)for(let x=first;x<=Math.min(width-1,first+1);x++)
    if(mask[y*width+x]){sum+=y+.5;count++;}
  return {x:first/width-.5,y:(height*.5-sum/count)/width,z:0};
}

const rigLeaders=Object.freeze({
  float:Object.freeze({length:.38,settle:.85}),
  spinner:Object.freeze({length:.32,settle:.50}),
  bottom:Object.freeze({length:.70,settle:1.45}),
});
/** Rig-specific lure position relative to the float during the cast and
 * wait. The leader always attaches to the actual float, not a second target. */
export function looseLeader(rig,phase,phaseTime,t,reducedMotion=false){
  const spec=rigLeaders[rig]??rigLeaders.float,motion=reducedMotion?.35:1;
  const flight=clamp(phaseTime/CAST_DURATION);
  // The leader sweeps back on the cast and folds into the float at splashdown,
  // then settles from that same length: no frame jump at the phase boundary.
  const settling=phase==='casting'?1-flight**3:phase==='waiting'?clamp(phaseTime/spec.settle):1;
  const flick=phase==='casting'?Math.sin(Math.PI*flight)*.20:0;
  return {along:-flick*motion,across:Math.sin(t*2.3)*.035*motion,
    down:spec.length*(.45+.55*settling),spin:t*(rig==='spinner'?8:1.8)};
}

const smooth=n=>{const p=clamp(n);return p*p*(3-2*p);};

/** Offsets from the calm float pose, driven only by the simulation snapshot.
 * Depth is positive downward in world units; reduced motion lowers the body
 * without hiding the tip. No presentation clock can start or extend a bite. */
export function floatCueMotion(state,reducedMotion=false){
  const motion=reducedMotion?.35:1;
  if(state.phase==='waiting'&&state.nibbleCount){
    const age=state.nibbleAge??0,rig=state.activeRig??'float';
    if(age>=0&&age<.62){
      const pulse=Math.sin(age/.62*Math.PI)*(state.nibbleCount===1?.7:1);
      return {depth:pulse*(rig==='bottom'?.085:rig==='spinner'?.15:.12)*motion,
        tilt:pulse*.16*motion,along:0};
    }
  }else if(state.phase==='bite'){
    const age=state.phaseTime??0;
    const pull=smooth(age/.18),settle=smooth((age-.34)/.58);
    // The normal pull briefly submerges even the antenna, then leaves its
    // tip visible above the water for the rest of the simulation's bite window.
    const peak=reducedMotion?.62:1.08,held=reducedMotion?.48:.58;
    return {depth:pull*(peak+(held-peak)*settle),
      tilt:pull*(.30-.22*settle)*motion,along:-.12*pull*motion};
  }
  return {depth:0,tilt:0,along:0};
}

/** All three rigs share the bite cue and retain their distinct nibble,
 * idle drift, manual lure twitch and reeling motion. */
export function floatMotion(state,t,reducedMotion=false){
  const motion=reducedMotion?.35:1,rig=state.activeRig??'float';
  const drift=rig==='bottom'?.025:rig==='spinner'?.11:.065;
  const phase=state.phase,cue=floatCueMotion(state,reducedMotion);
  let along=Math.sin(t*1.16)*drift,across=Math.sin(t*.83+.7)*drift*.6;
  let y=.03+(Math.sin(t*3.1)*.023+Math.sin(t*1.47+.5)*.014)*motion-cue.depth;
  let tilt=Math.sin(t*2)*.075*motion+cue.tilt;
  if(phase==='waiting'){
    const flick=state.presentation?.age;
    if(flick!=null&&flick>=0&&flick<.55){
      const pulse=Math.sin(flick/.55*Math.PI);
      along-=.5*pulse;y+=.18*pulse*motion;tilt-=.23*pulse*motion;
    }
  }else if(phase==='reeling'){
    along=across=0;
    y+=Math.sin(t*15)*.035*motion-state.tension*.09-(state.fight?.depth??0)*.18;
    tilt+=(state.fight?.sway??0)*.25*motion;
  }
  return {along:along*motion+cue.along,across:across*motion,y,tilt};
}

/** One faint, compact nibble crest versus two separated, stronger bite
 * crests. Reduced motion trades expansion for an already readable radius.
 * Size/startRadius use the existing ripple pool's world-space scale. */
export function floatCueRings(kind,reducedMotion=false){
  if(kind==='nibble')return [
    {size:reducedMotion?.12:.28,startRadius:reducedMotion?.18:.12,life:.9,strength:reducedMotion?.55:.43},
  ];
  if(kind==='bite')return [
    {size:reducedMotion?.30:1.0,startRadius:reducedMotion?.51:.40,life:1.65,strength:1.55},
    {size:reducedMotion?.15:.55,startRadius:reducedMotion?.25:.19,life:1.65,strength:1.15},
  ];
  return [];
}

/** Shared ring mesh and shader envelope. Defaults retain ordinary splash,
 * wake and ambient ripples; cue profiles add distinct size and opacity. */
export function rippleEnvelope({size,life,strength=1,startRadius=.12},age,daylight,reducedMotion=false,limit=Infinity){
  const p=clamp(age/life),radius=(startRadius+p*size)*1.2;
  const opacity=p>=1?0:Math.min(1,Math.sin(p*Math.PI)*(1-p)*(.36+daylight*.18)*
    Math.min(1,limit/Math.max(.12,radius))*(reducedMotion?.60:1)*strength);
  return {radius:Math.min(radius,limit),opacity,waveStrength:opacity*.58*(reducedMotion?.35:1)};
}
