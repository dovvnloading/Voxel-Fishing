/** Lake presentation math. No renderer, clock, random source or gameplay writes. */
import { WAVE_SLOTS } from './surface-response.js';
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
    uniform sampler2D lakeBed; uniform vec4 uWaterSeason;
    uniform vec4 fishContact;`);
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
    // Resolve small corrugations only at the waterline. Sample the same
    // wind field on two scales to break up long, regular bands.
    'float closeView=1.-smoothstep(4.,14.,length(eye-worldPosition.xyz));',
    'vec2 wind=vec2(0.);',
    'if(closeView>.001){',
    '  vec2 st=worldPosition.xz;',
    '  vec2 chop=texture2D(normalSampler,st*.13+vec2(time*.034,time*.013)).rg-.5;',
    '  wind=chop+0.58*(texture2D(normalSampler,st.yx*.31+chop*.14-vec2(time*.054,time*.021)).gr-.5);',
    '  noise.xy+=wind*closeView*.62;',
    '}',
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
    '  +sheen*(caustic*.075*uDaylight+crest*.043*(.26+.74*uDaylight))*nearDetail;',
    'if(closeView>.001){',
    '  float facet=dot(wind,vec2(-.64,.77));',
    '  float spark=smoothstep(.062,.103,facet);',
    '  float rim=smoothstep(.012,.065,length(response))*(.5+clamp(facet*7.,-.45,.45));',
    '  vec3 skyLight=mix(vec3(.16,.40,.59),vec3(.79,.94,.87),uDaylight);',
    '  vec3 glimmer=skyLight*(.007+.056*spark+.085*rim+.010*smoothstep(-.04,.07,facet));',
    '  float shade=0.;',
    '  if(fishContact.z>.001){',
    '    vec2 offset=(p-fishContact.xy)/fishContact.z;',
    '    vec2 axis=vec2(cos(fishContact.w),-sin(fishContact.w));',
    '    vec2 local=vec2(dot(offset,axis)*1.9,dot(offset,vec2(-axis.y,axis.x))*4.2)+wind;',
    '    shade=.68*(1.-smoothstep(.38,1.34,length(local)));',
    '  }',
    '  outgoingLight=(outgoingLight+glimmer*closeView)*(1.-shade*closeView);',
    '}'
  ].join('\n'));
}

// Preserve the existing presentation-math import path for other callers.
export { floatMotion } from './tackle-motion.js';

/** The end points stay attached. Taut line straightens; slack bows sideways
 * and sags, with a bounded amount of movement on long casts. */
export function writeFishingLine(positions,start,end,{tension=0,casting=false,reeling=false,bow=0}={}){
  const dx=end.x-start.x,dz=end.z-start.z,d=Math.hypot(dx,dz);
  const slack=1-clamp(tension);
  const sag=casting?.25:reeling?.035+Math.min(1.05,.12+d*.044)*slack**1.6:Math.min(.68,.18+d*.025);
  const lateral=(casting?.10:reeling?.32*slack:.28)*clamp(bow,-1,1);
  const ux=d>.001?-dz/d:0,uz=d>.001?dx/d:0;
  const count=positions.length/3;
  for(let i=0;i<count;i++){
    const f=i/(count-1),curve=i===0||i===count-1?0:Math.sin(f*Math.PI),j=i*3;
    positions[j]=start.x+dx*f+ux*lateral*curve;
    positions[j+1]=start.y+(end.y-start.y)*f-sag*curve;
    positions[j+2]=start.z+dz*f+uz*lateral*curve;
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

/** Map the simulation's existing smooth sway to a local, dimensionless
 * travel envelope. Dart/panfish bow sideways; salmonids run nearly straight
 * out along the line. The caller applies the same cast-distance, progress,
 * reduced-motion and shore limits as before. No extra clock or RNG. */
export function fightTravel(sway,style={}){
  const s=clamp(Number.isFinite(sway)?sway:0,-1,1);
  return {along:(style.runReach??0)*Math.abs(s)+(style.runBow??0)*s*s,
    across:(style.runCross??1)*s};
}

/** Distinct movement silhouettes for the existing dash/dive/head-shake
 * attacks. No changes to the actual fight, bite odds or rewards. */
export function fightPose(state,t,cadence,reducedMotion=false,style={lift:1,sweep:1,roll:1,pitch:1}){
  const attack=state.fight?.attack,run=state.fight?.move==='run';
  const motion=reducedMotion?.35:1,beat=state.phaseTime*cadence;
  const sway=state.fight?.sway??0,depth=state.fight?.depth??0;
  const lift=run&&attack==='dive'?0:Math.max(0,Math.sin(beat*.73))*(run?.44:.29)*motion*style.lift;
  return {
    y:-.21+lift-depth*.85,
    heading:(sway*.72*(style.turn??1)+Math.sin(beat)*(run&&attack==='shake'?.52:.18*(style.flick??1)))*motion,
    roll:(.18+lift+(run&&attack==='shake'?Math.sin(beat*3)*.52:0))*motion*style.roll,
    beat:t*cadence*(run?attack==='shake'?5.2:4:2.9),
    rate:cadence*(run?attack==='shake'?5.2:4:2.9),
    pitch:(run&&attack==='dive'?.35+depth*.48:-lift*.55)*motion*style.pitch,
    strength:(run?attack==='dive'?.15:.23:.11)*motion*style.sweep,
  };
}
