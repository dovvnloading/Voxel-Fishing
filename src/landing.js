import { fishModelScale, clearWaterPath } from './water-detail.js';

const ease=value=>{
  const p=Math.min(1,Math.max(0,value));
  return p*p*(3-2*p);
};

// Local -X points toward the fish's nose. View the flank from +Z, clear of
// the pier. The lens moves in, the animal stays at its measured scale.
export const FLANK_ANGLE=-.42;
export const FLANK_ROLL=-.30;
export function landingView(focus,heading,length,width,height) {
  const scale=fishModelScale(length);
  const framing=scale*1.97/Math.min(1,Math.max(1,width)/Math.max(1,height));
  // Keep the near clip clear even with maximum wheel zoom on a minnow.
  const distance=Math.max(1.9,framing);
  const fov=2*Math.atan(Math.tan(Math.PI/9)*framing/distance)*180/Math.PI;
  // Look back along the shoulder to expose the width of the head,
  // near fin, and the sweep into the tail.
  const pitch=.59,angle=heading+FLANK_ANGLE-.55;
  const target=[focus.x,.098*scale,focus.z];
  return {fov,target,position:[
    target[0]+distance*Math.sin(angle)*Math.cos(pitch),
    target[1]+distance*Math.sin(pitch),
    target[2]+distance*Math.cos(angle)*Math.cos(pitch),
  ]};
}

// Settle the breach into the surface. Tail beats and the small roll share
// the encounter clock, so a journal visit freezes the actual pose.
export function settlePose(pose,age,scale,style,reducedMotion,restHeight=.06) {
  const settle=reducedMotion?1:ease(age/1.25);
  const beat=(age-1.25)*style.cadence;
  const breath=reducedMotion?0:Math.sin(beat);
  return {...pose,
    y:pose.y+(restHeight*scale-.12+breath*.012*scale)*settle,
    heading:pose.heading+(FLANK_ANGLE-.52+breath*.036)*settle,
    roll:pose.roll+(FLANK_ROLL-.22+breath*.05)*settle,
    pitch:pose.pitch-.054*settle,
    beat:!reducedMotion&&age>1.25?pose.beat+beat:pose.beat,
    strength:pose.strength+(reducedMotion?0:.055*style.sweep*ease((age-.95)/.5)),
  };
}

export const RELEASE_TIME=1.65;
function releasePoint(start,heading,scale,push) {
  const reach=(1.55+scale*1.35)*push;
  const side=Math.sin(push*Math.PI)*.35*scale;
  return {x:start.x+Math.cos(heading)*reach+Math.sin(heading)*side,
    z:start.z-Math.sin(heading)*reach+Math.cos(heading)*side};
}

// Decide on a path just once. A bank at the end of a swim must never
// teleport the fish to its starting point halfway through the release.
export function planRelease(start,heading,scale,terrain,reducedMotion) {
  const route={start,heading,scale,swim:false};
  if(reducedMotion)return route;
  let prev=start;
  for(let i=1;i<=8;i++){
    const next=releasePoint(start,heading,scale,i/8);
    if(!clearWaterPath(terrain,prev.x,prev.z,next.x,next.z,.53*scale))return route;
    prev=next;
  }
  return {...route,swim:true};
}

export function releasePose({start,heading,scale,swim},age,style) {
  const t=Math.max(0,Math.min(1,age/RELEASE_TIME));
  const turn=ease(t/.47),push=ease((t-.23)/.77);
  const point=swim?releasePoint(start,heading,scale,push):start;
  const dive=ease((t-(swim?.29:0))/(swim?.49:.66));
  const angle=heading-Math.PI-start.heading;
  return {
    x:point.x,z:point.z,
    y:start.y*(1-dive)-scale*dive*.44,
    heading:start.heading+(swim?Math.atan2(Math.sin(angle),Math.cos(angle))*turn:0),
    roll:swim?start.roll*(1-turn)+.08*turn:start.roll,
    pitch:start.pitch*(1-turn)+(swim?.43*Math.sin(dive*Math.PI):0),
    beat:start.beat+(swim?age*style.cadence*4:0),
    strength:start.strength*(1-turn)+(swim?.20*turn*style.sweep:0),
    shadow:swim?dive*(1-ease((t-.52)/.48)):0,
    visible:t<1,moving:swim&&t>.23&&t<.78,
  };
}
