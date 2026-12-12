/** Pure presentation math for anatomy and rig leaders. */
import { CAST_DURATION } from './fishing.js';

const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
/** Anatomical visual styles, independent of combat archetypes. */
const style=(cadence,sweep,lift,roll,pitch)=>Object.freeze({cadence,sweep,lift,roll,pitch});
const styles=Object.freeze({
  dart:style(5.0,1.14,.82,.88,.90),
  panfish:style(3.65,.92,.80,1.12,.80),
  salmonid:style(3.2,1.08,1.24,.85,1.05),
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
