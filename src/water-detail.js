/** Lake presentation math. No renderer, clock, random source or gameplay writes. */
import { WAVE_SLOTS } from './surface-response.js';
import { retrieveRadius } from './tackle-dynamics.js';
import { BED_WORLD_SIZE } from './water-habitat.js';
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
export const SHORE_RANGE=18;
export const LAKE_GRID=Object.freeze({side:192,cell:1,minX:-96,minZ:-116});

/** Approximate distance to land, not bathymetry: the authored basin has a flat
 * submerged floor. Both diagonal directions are included in each sweep. */
export function buildShoreMap(terrain,grid=LAKE_GRID){
  const {side,cell,minX,minZ}=grid;
  const distance=new Float32Array(side*side);
  const max=SHORE_RANGE/cell+1,hasTerrain=typeof terrain==='function';
  for(let z=0;z<side;z++)for(let x=0;x<side;x++){
    const h=hasTerrain?terrain(minX+(x+.5)*cell,minZ+(z+.5)*cell):-1;
    distance[z*side+x]=h<0?max:0;
  }
  for(let z=0;z<side;z++)for(let x=0;x<side;x++){
    const i=z*side+x;
    if(x>0)distance[i]=Math.min(distance[i],distance[i-1]+1);
    if(z>0){
      distance[i]=Math.min(distance[i],distance[i-side]+1);
      if(x>0)distance[i]=Math.min(distance[i],distance[i-side-1]+Math.SQRT2);
      if(x+1<side)distance[i]=Math.min(distance[i],distance[i-side+1]+Math.SQRT2);
    }
  }
  for(let z=side-1;z>=0;z--)for(let x=side-1;x>=0;x--){
    const i=z*side+x;
    if(x+1<side)distance[i]=Math.min(distance[i],distance[i+1]+1);
    if(z+1<side){
      distance[i]=Math.min(distance[i],distance[i+side]+1);
      if(x>0)distance[i]=Math.min(distance[i],distance[i+side-1]+Math.SQRT2);
      if(x+1<side)distance[i]=Math.min(distance[i],distance[i+side+1]+Math.SQRT2);
    }
  }
  const bytes=Uint8Array.from(distance,d=>Math.round(clamp((d-.5)*cell/SHORE_RANGE)*255));
  return {...grid,bytes};
}

export function shoreDistanceAt(map,x,z){
  const ix=Math.floor((x-map.minX)/map.cell),iz=Math.floor((z-map.minZ)/map.cell);
  if(!Number.isFinite(ix)||!Number.isFinite(iz)||ix<0||iz<0||ix>=map.side||iz>=map.side)return 0;
  return map.bytes[iz*map.side+ix]*SHORE_RANGE/255;
}

/** Small conservative footprint checks for moving tackle and released fish.
 * Sample the path, not just the destination, to avoid crossing a headland. */
export function waterFootprint(terrain,x,z,radius=0){
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;
  if(typeof terrain!=='function')return true;
  return terrain(x,z)<0&&(!radius||(
    terrain(x-radius,z)<0&&terrain(x+radius,z)<0&&
    terrain(x,z-radius)<0&&terrain(x,z+radius)<0));
}
export function clearWaterPath(terrain,x,z,nx,nz,radius=0){
  if(![x,z,nx,nz].every(Number.isFinite))return false;
  if(typeof terrain!=='function')return true;
  const steps=Math.max(1,Math.ceil(Math.hypot(nx-x,nz-z)/.35));
  for(let i=0;i<=steps;i++){
    const f=i/steps;
    if(!waterFootprint(terrain,x+(nx-x)*f,z+(nz-z)*f,radius))return false;
  }
  return true;
}

/** Fail loudly if a dependency changes the shader integration points. */
function replaceOnce(source,anchor,replacement){
  const at=source.indexOf(anchor);
  if(at<0||source.indexOf(anchor,at+anchor.length)>=0)throw new Error('Lake shader anchor changed: '+anchor);
  return source.slice(0,at)+replacement+source.slice(at+anchor.length);
}
export function detailWaterShader(source){
  source=replaceOnce(source,'uniform float alpha;',`uniform float alpha; uniform float uDaylight; uniform sampler2D bankDepth; uniform vec4 lakeBounds;
    uniform vec4 waveCenters[${WAVE_SLOTS}]; uniform vec4 waveAxes[${WAVE_SLOTS}];
    uniform sampler2D lakeBed; uniform vec4 uWaterSeason;`);
  source=replaceOnce(source,'float rf0 = 0.02;','float rf0 = 0.027;');
  source=replaceOnce(source,'100.0, 2.0, 0.5','118.0, 0.24, 0.5');
  // Match the visible crest before evaluating reflection, light and Fresnel.
  source=replaceOnce(source,'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',[
    'vec2 lakeUV=(worldPosition.xz-lakeBounds.xy)/lakeBounds.zw;',
    'float inside=step(0.,lakeUV.x)*step(lakeUV.x,1.)*step(0.,lakeUV.y)*step(lakeUV.y,1.);',
    'float shore=mix(18.,texture2D(bankDepth,lakeUV).r*18.,inside);',
    'vec2 response=vec2(0.);',
    'float localFade=(1.-smoothstep(35.,100.,length(eye.xz-worldPosition.xz)))*smoothstep(.1,.65,shore);',
    'if(localFade>.001){',
    `  for(int i=0;i<${WAVE_SLOTS};i++){`,
    '    vec4 wave=waveCenters[i], axis=waveAxes[i];',
    '    if(wave.w<=.001)continue;',
    '    vec2 delta=worldPosition.xz-wave.xy;',
    '    float bound=wave.z*axis.z*1.1;',
    '    if(abs(delta.x)>bound||abs(delta.y)>bound)continue;',
    '    vec2 waveLocal=vec2(axis.x*delta.x-axis.y*delta.y,axis.y*delta.x+axis.x*delta.y);',
    '    vec2 ellipse=waveLocal/vec2(axis.z,1.);',
    '    float dist=length(ellipse);',
    '    float q=(dist/max(.05,wave.z)-.86)*7.;',
    '    if(abs(q)>=1.||dist<.001)continue;',
    '    vec2 radial=(ellipse/dist)/vec2(axis.z,1.);',
    '    vec2 gradient=vec2(axis.x*radial.x+axis.y*radial.y,-axis.y*radial.x+axis.x*radial.y);',
    '    response+=gradient*(q*(1.-abs(q))*4.*wave.w);',
    '  }',
    '}',
    'float windLoad=uWaterSeason.x*mix(.66,1.,smoothstep(.25,8.,shore));',
    'vec3 surfaceNormal = normalize(noise.xzy*vec3(1.5*windLoad,1.,1.5*windLoad)+vec3(clamp(response.x,-.18,.18)*localFade,0.,clamp(response.y,-.18,.18)*localFade));'
  ].join('\n'));
  source=replaceOnce(source,'vec3 scatter =',[
    'float deep=smoothstep(.5,14.,shore);',
    'vec3 shallows=mix(vec3(.10,.19,.13),vec3(.018,.08,.085),deep);',
    // A single mipmapped substrate sample; angular attenuation preserves
    // reflection at a grazing view instead of drawing opaque shore decals.
    `vec4 bed=texture2D(lakeBed,worldPosition.xz/${BED_WORLD_SIZE}.+surfaceNormal.xz*.065);`,
    'float bedView=(1.-smoothstep(3.,11.,shore))*smoothstep(.28,1.4,shore)*smoothstep(.10,.52,eyeDirection.y)*(1.-smoothstep(38.,100.,distance))*uWaterSeason.y*uDaylight;',
    'vec3 sediment=mix(vec3(.095,.126,.092),vec3(.22,.21,.135),bed.r);',
    'vec3 gravel=mix(vec3(.105,.132,.120),vec3(.27,.275,.235),bed.a);',
    'vec3 vegetation=mix(vec3(.054,.166,.094),vec3(.19,.154,.055),uWaterSeason.w);',
    'vec3 substrate=mix(mix(sediment,gravel,bed.g),vegetation,bed.b*uWaterSeason.z);',
    'shallows=mix(shallows,substrate,bedView*.88);',
    'vec3 scatter ='
  ].join('\n'));
  source=replaceOnce(source,'* waterColor;','* mix(waterColor,shallows,.54*uDaylight);');
  source=replaceOnce(source,'sunColor * diffuseLight * 0.3','sunColor * diffuseLight * 0.10');
  return replaceOnce(source,'vec3 outgoingLight = albedo;',[
    'float nearDetail=1.-smoothstep(35.,115.,distance);',
    'float shallow=(1.-smoothstep(2.,10.,shore))*smoothstep(.25,1.4,shore);',
    'vec2 p=worldPosition.xz;',
    'float a=sin(p.x*1.15+p.y*.72+time*.95+.65*sin(p.y*.37));',
    'float b=sin(p.y*1.37-p.x*.51-time*.64+.5*sin(p.x*.42));',
    'float caustic=pow(max(0.,1.-abs(a+b)),5.)*shallow;',
    'float crest=pow(.5+.5*sin(shore*3.2-time*2.8+.8*sin(p.x*.27+p.y*.19)),9.);',
    'crest*=smoothstep(.25,.8,shore)*(1.-smoothstep(2.,6.,shore));',
    'float windBand=.5+.5*sin(p.x*.32+p.y*.17+time*.72);',
    'vec3 sheen=mix(waterColor,sunColor,.22);',
    'vec3 outgoingLight=albedo*(1.+(.012+windBand*.022)*nearDetail*uDaylight)',
    '  +sheen*(caustic*.075*uDaylight+crest*.043*(.26+.74*uDaylight))*nearDetail;'
  ].join('\n'));
}

/** Fixed cast frame, with swept checks from the last wet position.
 * A bank may shorten motion, but cannot be crossed by a visual teleport.
 */
export function resolveFightPosition(terrain,origin,target,previous,progress,lateral){
  const dx=target.x-origin.x,dz=target.z-origin.z;
  const distance=Math.max(.01,Math.hypot(dx,dz));
  const radial=retrieveRadius(distance,progress);
  const center={x:origin.x+dx/distance*radial,z:origin.z+dz/distance*radial};
  const desired={x:center.x-dz/distance*lateral,z:center.z+dx/distance*lateral};
  const from=waterFootprint(terrain,previous.x,previous.z)?previous:target;
  const clear=p=>clearWaterPath(terrain,from.x,from.z,p.x,p.z);
  if(clear(desired))return desired;
  if(clear(center))return center;
  // Walk the prefix in order. A binary search of full paths can sample
  // different grid points at each trial and skip a thin intervening bank.
  const travel=Math.hypot(center.x-from.x,center.z-from.z);
  const steps=Math.max(1,Math.ceil(travel/.18));
  const at=t=>({x:from.x+(center.x-from.x)*t,z:from.z+(center.z-from.z)*t});
  let lo=0;
  for(let i=1;i<=steps;i++){
    let hi=i/steps,p=at(hi);
    if(waterFootprint(terrain,p.x,p.z)){lo=hi;continue;}
    for(let j=0;j<8;j++){
      const m=(lo+hi)*.5,q=at(m);
      if(waterFootprint(terrain,q.x,q.z))lo=m;else hi=m;
    }
    return lo*travel<.002?{x:from.x,z:from.z}:at(lo);
  }
  return at(lo);
}

/** All three rigs keep a readable float. Only their visible motion differs. */
export function floatMotion(state,t,reducedMotion=false){
  const motion=reducedMotion?.35:1,rig=state.activeRig??'float';
  const drift=rig==='bottom'?.025:rig==='spinner'?.11:.065;
  const phase=state.phase,age=state.nibbleAge??0;
  let along=Math.sin(t*1.16)*drift,across=Math.sin(t*.83+.7)*drift*.6;
  let y=.03+(Math.sin(t*3.1)*.023+Math.sin(t*1.47+.5)*.014)*motion;
  let tilt=Math.sin(t*2)*.075*motion;
  if(phase==='waiting'){
    if(state.nibbleCount&&age>=0&&age<.62){
      const bite=Math.sin(age/.62*Math.PI)*(state.nibbleCount===1?.7:1);
      y-=bite*(rig==='bottom'?.085:rig==='spinner'?.15:.12)*motion;
      tilt+=bite*.16*motion;
    }
    const flick=state.presentation?.age;
    if(flick!=null&&flick>=0&&flick<.55){
      const pulse=Math.sin(flick/.55*Math.PI);
      along-=.5*pulse;y+=.18*pulse*motion;tilt-=.23*pulse*motion;
    }
  }else if(phase==='bite'){
    const pulse=Math.sin(state.phaseTime*15);
    y-=.12; y+=pulse*.085*motion;tilt+=pulse*.20*motion;
    along-=.10;across+=pulse*.08;
  }else if(phase==='reeling'){
    along=across=0;
    y+=Math.sin(t*15)*.035*motion-state.tension*.09-(state.fight?.depth??0)*.18;
    tilt+=(state.fight?.sway??0)*.25*motion;
  }
  return {along:along*motion,across:across*motion,y,tilt};
}

/** The end points stay attached. Taut line straightens; slack bows sideways
 * and sags, with a bounded amount of movement on long casts. */
export function writeFishingLine(positions,start,end,{tension=0,casting=false,reeling=false,bow=0,vibration=0,phase=0,lineSlack}={}){
  const dx=end.x-start.x,dz=end.z-start.z,d=Math.hypot(dx,dz);
  const slack=1-clamp(tension);
  const loadSag=Math.min(1.05,.12+d*.044)*slack**1.6;
  const extraSlack=Number.isFinite(lineSlack)?Math.min(.35,lineSlack*.8):0;
  const sag=casting?.25:reeling?.035+loadSag+extraSlack:Math.min(.68,.18+d*.025);
  const lateral=(casting?.10:reeling?.32*slack:.28)*clamp(bow,-1,1);
  const ux=d>.001?-dz/d:0,uz=d>.001?dx/d:0;
  const count=positions.length/3;
  for(let i=0;i<count;i++){
    const f=i/(count-1),curve=i===0||i===count-1?0:Math.sin(f*Math.PI),j=i*3;
    const tremor=reeling?Math.sin(phase-f*Math.PI*4)*curve*clamp(vibration)*.045:0;
    positions[j]=start.x+dx*f+ux*(lateral*curve+tremor);
    positions[j+1]=start.y+(end.y-start.y)*f-sag*curve+tremor*.5;
    positions[j+2]=start.z+dz*f+uz*(lateral*curve+tremor);
  }
}

export function ambientFishPose(seed,t){
  const a=t*seed.speed+seed.phase;
  return {x:seed.x+Math.sin(a)*4,z:seed.z+Math.cos(a)*2,
    heading:Math.atan2(-2*Math.sin(a),-4*Math.cos(a))};
}
/** Validate the full orbit once, rather than letting a shadow pop on and off land. */
export function ambientRouteClear(map,seed){
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24;
    if(shoreDistanceAt(map,seed.x+Math.sin(a)*4,seed.z+Math.cos(a)*2)<=1.7)return false;
  }
  return true;
}
export function fishModelScale(cm){return clamp(.12+cm*.014,.20,2.15);}

/** Distinct movement silhouettes for the existing dash/dive/head-shake
 * attacks. No changes to the actual fight, bite odds or rewards. */
export function fightPose(state,t,cadence,reducedMotion=false,style={lift:1,sweep:1,roll:1,pitch:1}){
  const attack=state.fight?.attack,run=state.fight?.move==='run';
  const motion=reducedMotion?.35:1,beat=state.phaseTime*cadence;
  const sway=state.fight?.sway??0,depth=state.fight?.depth??0;
  const lift=run&&attack==='dive'?0:Math.max(0,Math.sin(beat*.73))*(run?.44:.29)*motion*style.lift;
  return {
    y:-.21+lift-depth*.85,
    heading:(sway*.58+clamp((state.fight?.tackle?.swayVelocity??0)*.12,-.45,.45)+Math.sin(beat)*(run&&attack==='shake'?.52:.18))*motion,
    roll:(.18+lift+(run&&attack==='shake'?Math.sin(beat*3)*.52:0))*motion*style.roll,
    beat:t*cadence*(run?attack==='shake'?5.2:4:2.9),
    rate:cadence*(run?attack==='shake'?5.2:4:2.9),
    pitch:(run&&attack==='dive'?.35+depth*.48:-lift*.55)*motion*style.pitch,
    strength:(run?attack==='dive'?.15:.23:.11)*motion*style.sweep,
  };
}
