/** Bounded surface effects shared by the lake renderer and regression tests.
 * These are presentation only; none of these functions reads gameplay RNG. */
export const WAVE_SLOTS=8;
export const WAKE_POINTS=20;
export const WAKE_LIFE=1.35;
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));

/** The small, deterministic splash generator has its own state. */
export function visualRandom(seed=0x7a21cf31){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}

/** Pick the newest visible crests, without shifting their chronological order
 * or allocating vectors every frame. The same crest radius drives the mesh
 * and the reflection distortion. Slots not in use must be zeroed. */
export function writeWaveSlots(rings,centers,axes,limit=WAVE_SLOTS){
  let count=0;
  const capacity=Math.min(WAVE_SLOTS,centers.length,axes.length,limit);
  // Scan the small pool for the newest remaining serial number.
  let before=Infinity;
  while(count<capacity){
    let best=null;
    for(const r of rings){
      if(r.waveStrength>0&&r.serial<before&&(!best||r.serial>best.serial))best=r;
    }
    if(!best)break;
    centers[count].set(best.x,best.z,best.radius,best.waveStrength);
    axes[count].set(Math.cos(best.heading),Math.sin(best.heading),best.stretch,0);
    before=best.serial;
    count++;
  }
  for(let i=count;i<centers.length;i++){
    centers[i].set(0,0,0,0);
    axes[i].set(1,0,1,0);
  }
  return count;
}

/** Store a short history of actual float movement. Ignore tiny oscillations,
 * reset on a discontinuity, and age a stopped wake without inventing motion.
 * 'now' is the pause-aware fishing clock. */
export function createRetrieveWake(){
  const points=[];
  return {
    points,
    reset(){points.length=0;},
    update(x,z,now,enabled=true){
      if(!enabled||![x,z,now].every(Number.isFinite)){points.length=0;return;}
      while(points.length&&now-points[0].time>=WAKE_LIFE)points.shift();
      const last=points.at(-1);
      if(!last){points.push({x,z,time:now,speed:0});return;}
      const elapsed=now-last.time,distance=Math.hypot(x-last.x,z-last.z);
      if(elapsed<0||distance>1.8){points.length=0;points.push({x,z,time:now,speed:0});return;}
      if(elapsed<.07||distance<.065)return;
      points.push({x,z,time:now,speed:distance/elapsed});
      if(points.length>WAKE_POINTS)points.shift();
    }
  };
}

// Two feathered crests, three columns across each crest, two quads per
// segment. Nonindexed triangles keep omitted bank segments truly absent.
export const WAKE_VERTEX_CAPACITY=(WAKE_POINTS-1)*24;
export function writeRetrieveWake(positions,colors,points,now,clearance,daylight){
  let count=0;
  const max=Math.min(positions.length/3,colors.length/4);
  const rows=points.map((p,i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    const age=clamp((now-p.time)/WAKE_LIFE);
    const speed=clamp(p.speed/1.1);
    return {x:p.x,z:p.z,nx:len>1e-6?-dz/len:0,nz:len>1e-6?dx/len:0,
      spread:.09+age*(.31+.26*speed),width:.035+.026*age,
      alpha:(.30+.20*daylight)*speed*(1-age)**1.7*Math.min(1,age*10)};
  });
  const make=(r,side,column)=>{
    const distance=side*r.spread+column*r.width;
    return {x:r.x+r.nx*distance,z:r.z+r.nz*distance,alpha:column===0?r.alpha:0};
  };
  const wet=v=>!clearance||clearance(v.x,v.z)>.7;
  const emit=v=>{
    const p=count*3,c=count*4;
    positions[p]=v.x;positions[p+1]=.043;positions[p+2]=v.z;
    colors[c]=1;colors[c+1]=1;colors[c+2]=1;colors[c+3]=v.alpha;
    count++;
  };
  for(let i=1;i<rows.length;i++)for(const side of [-1,1]){
    const a=rows[i-1],b=rows[i];
    if(Math.max(a.alpha,b.alpha)<.003||count+12>max)continue;
    const ar=[-1,0,1].map(c=>make(a,side,c)),br=[-1,0,1].map(c=>make(b,side,c));
    // Check the vertices and midpoints; a rejected section does not bridge
    // an island or bank. The atlas margin is larger than the crest width.
    if(!ar.every((v,k)=>wet(v)&&wet(br[k])&&wet({x:(v.x+br[k].x)/2,z:(v.z+br[k].z)/2})))continue;
    for(let c=0;c<2;c++){
      emit(ar[c]);emit(br[c]);emit(ar[c+1]);
      emit(ar[c+1]);emit(br[c]);emit(br[c+1]);
    }
  }
  return count;
}

/** Advance the tail phase rather than multiplying absolute time by a new
 * attack frequency; switching attacks no longer snaps the tail. */
export function advanceTailPhase(phase,rate,dt,reducedMotion=false){
  if(!Number.isFinite(dt)||dt<=0)return phase;
  return (phase+Math.min(dt,.1)*rate*(reducedMotion?.25:1))%(Math.PI*2);
}
