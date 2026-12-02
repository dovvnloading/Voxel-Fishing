/** Accessible cast planning and optional tackle tactics. No rendering dependencies. */
import { castZone, FIGHT_PROFILES, getFightProfile } from './fight.js';

export const CAST_RANGES = Object.freeze(['near','mid','far']);
export const CAST_LABELS = Object.freeze({near:'Near',mid:'Middle',far:'Far'});
const rangeDistances = {near:[8,7,9,6,5],mid:[14,12,16,11,18,10],far:[22,20,24,19,25]};
const offsets = [0,15,-15,30,-30,45,-45,60,-60,80,-80];

/** Search toward the authored cast, never silently aim at shore. */
export function planCastTargets(spot, groundHeight) {
  const targets = {};
  if (!spot?.position || !spot?.cast || typeof groundHeight !== 'function') return targets;
  const {x,z} = spot.position;
  const angle = Math.atan2(spot.cast.z-z,spot.cast.x-x);
  for (const zone of CAST_RANGES) {
    search: for (const offset of offsets) {
      const heading = angle+offset*Math.PI/180;
      for (const distance of rangeDistances[zone]) {
        const tx=x+Math.cos(heading)*distance, tz=z+Math.sin(heading)*distance;
        if (castZone(Math.hypot(tx-x,tz-z))!==zone) continue;
        if ([[0,0],[.6,0],[-.6,0],[0,.6],[0,-.6]].every(([dx,dz])=>groundHeight(tx+dx,tz+dz)<0)) {
          targets[zone]={x:tx,z:tz,distance:Math.hypot(tx-x,tz-z)};
          break search;
        }
      }
    }
  }
  return targets;
}

const rig = (id,name,description,wait,bite,affinity) =>
  Object.freeze({id,name,description,wait,bite,affinity:Object.freeze(affinity)});
export const RIGS = Object.freeze([
  rig('float','Float','Balanced bites and a forgiving hook window.',1,1,{}),
  rig('spinner','Spinner','Quick takes from trout and bass. Optional timed twitch.',.94,.78,{sprinter:2.4,dancer:2.1,flutter:1.05,anchor:.52,elusive:.65}),
  rig('bottom','Bottom','Patient, longer bites from carp, koi and other deep dwellers.',1.25,1.18,{anchor:2.3,elusive:2.1,flutter:.55,sprinter:.75,dancer:.85}),
]);
export const getRig = id => RIGS.find(item=>item.id===id)||RIGS[0];
export const isRig = id => RIGS.some(item=>item.id===id);
export function rigWeight(fishId,rigId) {
  const key=Object.keys(FIGHT_PROFILES).find(key=>FIGHT_PROFILES[key]===getFightProfile(fishId));
  return getRig(rigId).affinity[key]??1;
}
export function preferredRig(fishId) {
  return RIGS.reduce((best,item)=>rigWeight(fishId,item.id)>rigWeight(fishId,best.id)?item:best,RIGS[0]);
}
/** Presentation advances in simulation time. A twitch can speed a bite,
 * but is never required to catch a fish on the spinner. */
export function createPresentation(rigId,duration) {
  return {rigId,duration,elapsed:0,cooldown:0,used:false,result:null,age:Infinity};
}
export function advancePresentation(p,dt) {
  p.elapsed=Math.min(p.duration,p.elapsed+dt);
  p.cooldown=Math.max(0,p.cooldown-dt);
  p.age+=dt;
}
export function presentationCue(p) {
  if (!p || p.rigId!=='spinner') return 'passive';
  if (p.used) return 'used';
  const fraction=p.elapsed/p.duration;
  if (fraction>=.70) return 'late';
  if (p.cooldown>0) return 'cooldown';
  return fraction>=.34?'ready':'settling';
}
export function twitchPresentation(p) {
  const cue=presentationCue(p);
  if (cue!=='ready'&&cue!=='settling') return null;
  p.cooldown=.85;
  p.age=0;
  if (cue==='ready') {
    p.used=true;
    p.result='clean';
    p.elapsed=Math.min(p.duration*.91,p.elapsed+p.duration*.24);
  } else {
    p.result='early';
    p.elapsed=Math.max(0,p.elapsed-p.duration*.09);
  }
  return p.result;
}
export function presentationSnapshot(p) {
  return p?{cue:presentationCue(p),result:p.result,age:Number.isFinite(p.age)?p.age:null,progress:p.elapsed/p.duration,used:p.used}:null;
}
