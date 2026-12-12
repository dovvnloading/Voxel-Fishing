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
    uniform sampler2D lakeBed; uniform vec4 uWaterSeason; uniform bool uBedRelief;
    uniform vec4 fishContact;
    uniform float rollTime;
    uniform vec3 floatContact;
    // Wavelets in a moving coordinate frame along the light path.
    float waveHash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float lakeNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(waveHash(i),waveHash(i+vec2(1,0)),f.x),
                 mix(waveHash(i+vec2(0,1)),waveHash(i+1.),f.x),f.y);
    }`);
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
  source=replaceOnce(source,'vec3 reflectionSample =',`
    vec2 sunAxis=normalize(sunDirection.xz);
    vec2 across=vec2(-sunAxis.y,sunAxis.x);
    // Short capillaries ride a longer swell. The wind is fixed to the
    // valley. A shift in the sun only moves the line of specular light.
    vec2 rippleUV=mat2(.912,.41,-.41,.912)*worldPosition.xz;
    float footprintY=max(abs(dFdx(rippleUV.y)),abs(dFdy(rippleUV.y)));
    float resolved=1.-smoothstep(.081,.53,footprintY);
    float swell=lakeNoise(rippleUV*vec2(.285,1.63)+vec2(-.181,time*.72));
    rippleUV.y+=.101*swell+.041*sin(rippleUV.x*1.53+time*.77);
    float wavelet=lakeNoise(rippleUV*vec2(.71,4.3)+vec2(-time*.33,time*1.84));
    float capillary=lakeNoise(rippleUV*vec2(1.21,11.63)+vec2(time*.77,-time*2.56));
    float ripple=(wavelet-.5)*.98+(swell-.5)*.76+(capillary-.5)*.49*resolved;
    float perturb=ripple*windLoad;
    float crestFace=smoothstep(.1,.38,ripple);
    distortion*=vec2(.46,.91);
    distortion+=vec2(.00058,.010)*perturb*(.5+.5*resolved);
    vec3 reflectionSample =`);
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
    `// Simulate the shallow shelf under the docks. The cast footprint
    // stays in world space, including through zoom and the catch camera.
    float shelf=1.-smoothstep(1.,11.,min(shore,length((p-vec2(-3.,12.))*vec2(.97,1.1))));
    float clarity=shelf*smoothstep(.13,.58,eyeDirection.y)*uWaterSeason.y;
    // A shallow ray only travels a short distance in the water.
    // Refract the gravel, separate from the reflection and surface wave.
    vec3 waterRay=refract(-eyeDirection,surfaceNormal,.752);
    vec2 bent=waterRay.xz;
    vec2 refracted=p+bent*((.62+.52*(1.-shelf))/max(.4,-waterRay.y))+surfaceNormal.xz*.21;
    vec4 bottom=texture2D(lakeBed,refracted/${BED_WORLD_SIZE}.);
    float stone=smoothstep(.025,.58,bottom.g);
    float cloud=lakeNoise(refracted*.53);
    float rock=pow(max(.03,bottom.a*1.43),1.52);
    vec3 floorTint=mix(vec3(.031,.161,.097)*(.12+bottom.r),vec3(.182,.246,.108)*rock,stone);
    floorTint*=mix(.32,1.46,cloud);
    floorTint=mix(floorTint,vec3(.004,.078,.043),bottom.b*uWaterSeason.z);
    float filaments=pow(1.-abs(sin(refracted.x*3.7+3.*cloud+time)+cos(refracted.y*4.1+time*1.41+perturb*.37))*.5,12.);
    // Submerged blocks with chipped corners and independent heights.
    vec2 bedGrid=refracted*2.27+lakeNoise(refracted*1.12)*.39;
    // Find adjacent gravel cells. Their shared edge cuts off a stone
    // wherever a neighbour is closer, leaving uneven channels of silt.
    if(uBedRelief&&clarity>.012){
      vec2 fc=fract(bedGrid),cell=floor(bedGrid);
      float nearest=3.,second=3.,seed=0.;
      vec2 facet=vec2(0.);
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 k=vec2(float(i),float(j));
        float rnd=waveHash(cell+k);
        vec2 off=k+.08+.84*vec2(rnd,waveHash(cell+k+131.))-fc;
        float r=dot(off,off);
        if(r<nearest){
          second=nearest;nearest=r;seed=rnd;facet=off;
        }else second=min(second,r);
      }
      float edge=second-nearest;
      float silt=lakeNoise(bedGrid*4.78);
      float chip=lakeNoise(floor(bedGrid*14.)*.24);
      float blockRadius=max(abs(facet.x+.21*facet.y),abs(facet.y-.21*facet.x));
      float facetLimit=mix(.19,.52,seed)-.075*chip;
      float border=min(edge*.61,facetLimit-blockRadius);
      float side=dot(facet,vec2(.16,.89));
      float foot=smoothstep(-.035,.012,border)*smoothstep(.04,.18,seed);
      float top=smoothstep(.013,.042,border-.084*side-.023*chip);
      float edgeGlow=1.-smoothstep(0.,.047,abs(border-.062*side-.017));
      vec3 mineral=mix(vec3(.029,.091,.078),vec3(.17,.196,.099),seed);
      mineral*=(.19+.88*top+.16*max(0.,facet.x)+.22*edgeGlow)*(.61+.61*silt);
      mineral*=mix(.37,1.16,cloud)*(1.-.32*stone);
      floorTint=mix(floorTint*(.26+.52*silt),mineral,foot);
    }
    // Intersect the refracted ray with the tops and sides of the larger
    // lakebed stones. Two shelves share a centre, forming a broken ledge.
    // Neighbouring cells can cover the same pixel. Keep the highest hit.
    if(uBedRelief&&clarity>.035){
      mat2 turn=mat2(.91,.415,-.415,.91);
      vec2 floorPoint=turn*refracted;
      vec2 slope=turn*bent/max(.4,-waterRay.y);
      vec2 corner=floor((floorPoint-slope*.167)/1.31+.5);
      float hit=-1.,contact=1.;
      vec3 color=vec3(0.);
      for(int j=0;j<4;j++){
        vec2 grid=corner+vec2(float(j%2),float(j/2))-.5;
        float seed=waveHash(grid);
        if(seed<.526)continue;
        vec2 base=grid*1.31+(vec2(waveHash(grid-3.),waveHash(grid+5.))-.5)*.62;
        float twist=waveHash(grid+7.)*2.2-1.1;
        vec2 spin=normalize(vec2(1.,twist));
        mat2 axes=mat2(spin,-spin.y,spin.x);
        vec2 q=axes*(floorPoint-base),travel=axes*slope;
        vec2 inv=mix(vec2(-1.),vec2(1.),step(0.,travel))/max(abs(travel),vec2(.0001));
        float size=.52+.57*waveHash(grid+2.);
        vec2 extent=vec2(.476,.241+.175*waveHash(grid-1.))*size;
        float contactDist=length(max(abs(q+vec2(.04,.11))-extent,vec2(0.)));
        contact=min(contact,.36+.64*smoothstep(.0,.247,contactDist));
        for(int k=0;k<2;k++){
          float top=size*(.157+.224*float(k))*(.62+.43*seed);
          vec2 halfSize=extent*(1.-(.44-.371*seed)*float(k));
          vec2 shift=vec2(twist*.14,.09-seed*.08)*float(k);
          vec2 edge=(q-shift)*inv,span=halfSize*abs(inv);
          vec2 nearSide=edge+span,farSide=edge-span;
          // Clip the same ray to four diagonal planes at the chipped corners.
          mat2 bevel=mat2(1.,-1.,1.,1.);
          vec2 d=bevel*travel;
          vec2 dv=mix(vec2(-1.),vec2(1.),step(0.,d))/max(abs(d),vec2(.0001));
          vec2 cut=bevel*(q-shift)*dv;
          vec2 lip=(halfSize.x+halfSize.y-.027-.059*seed)*abs(dv);
          nearSide=min(nearSide,cut+lip);
          farSide=max(farSide,cut-lip);
          float level=min(top,min(nearSide.x,nearSide.y));
          if(level<=max(hit,max(0.,max(farSide.x,farSide.y))))continue;
          vec2 st=q-travel*level-shift;
          hit=level;
          float l=level==top?.95:nearSide.x<nearSide.y?.32:.186;
          float grain=lakeNoise(st*17.)+.35*lakeNoise(st*43.);
          float rim=smoothstep(.88,.98,max(abs(st.x)/halfSize.x,abs(st.y)/halfSize.y));
          vec3 rockTint=mix(vec3(.043,.117,.103),vec3(.32,.316,.126),seed);
          color=rockTint*(.49+grain*.64+rim*.132)*l;
        }
      }
      floorTint=hit<0.?floorTint*contact:color*(.41+.82*cloud);
    }
    // Refracted sunlight separates into moving threads over the ridges.
    float beams=smoothstep(.27,.89,lakeNoise(refracted*2.34+vec2(.11,-.23)*time));
    vec3 floorLight=(floorTint*(.52+.63*beams)+vec3(.017,.082,.039)*filaments)*uDaylight;
    floorLight*=vec3(.607,1.41,1.23);
    floorLight+=vec3(.001,.015,.018)*uDaylight;
    vec3 body=mix(waterColor*vec3(.122,.285,.38),vec3(.001,.152,.119)*(.26+.74*uDaylight),shelf);
    body=mix(body,floorLight,.86*clarity*uDaylight);
    float fresnel=.047+.89*pow(1.-clamp(mix(eyeDirection.y,theta,.23),0.,1.),3.16);
    // Compress the reflected sky around the solar disc. Break its second
    // image into separate glints below. Retain dark trunks and shore lights.
    vec3 mirror=reflectionSample;
    vec2 alongView=eyeDirection.xz/max(.0001,length(eyeDirection.xz));
    float sunward=max(0.,dot(-alongView,sunAxis));
    float low=1.-smoothstep(.26,.66,sunDirection.y);
    float track=pow(sunward,11.)*exp(-abs(eyeDirection.y-sunDirection.y)*2.72);
    float streak=lakeNoise(rippleUV*vec2(.4,2.93)-vec2(.147,time*.82));
    float fleck=smoothstep(.46,.66,ripple+.114*streak);
    float glitterPatch=lakeNoise(rippleUV*vec2(3.39,8.3)+vec2(.19,time*1.24));
    float reflectSky=low*track*uDaylight;
    mirror/=1.+mirror*(.87+reflectSky*3.9);
    vec3 mirrored=mirror*mix(vec3(.91,.94,1.),vec3(.573,.76,.81),uDaylight);
    float sweep=mix(.86,1.22,swell)*(.91+.17*wavelet);
    vec3 water=mix(body,mirrored,clamp(fresnel*sweep,0.,.94));
    float pier=length(vec2(max(0.,abs(p.x+8.)-1.6),min(0.,p.y-6.3)));
    water*=.51+.49*smoothstep(.1,1.6,pier);
    float error=abs(dot(alongView,across)+.055*perturb);
    float band=exp(-error*57.);
    float glancing=pow(sunward,5.)*(1.-smoothstep(.12,.81,eyeDirection.y));
    float facets=smoothstep(.066,.416,ripple+.126*(streak-.5)+.28*(glitterPatch-.5)*resolved);
    float ray=band*(.033+.72*facets)+pow(band,1.74)*(.077+facets*5.67+fleck*12.5);
    float gold=ray*track;
    gold+=3.62*fleck*smoothstep(.53,.74,glitterPatch)*exp(-error*18.)*sunward*resolved;
    // Long broken seams of sky between the darker tree reflections.
    float lip=1.-smoothstep(.036,.073+.199*min(.9,footprintY),abs(ripple-.24));
    float seam=lip*smoothstep(.56,.84,streak)*smoothstep(.33,.64,swell)*(.22+.78*resolved)*smoothstep(.09,.62,glitterPatch);
    float trace=seam*(.012+exp(-error*14.1)*.54)+fleck*.024;
    float sparks=smoothstep(.656,.863,glitterPatch)*smoothstep(.68,.852,capillary);
    trace+=sparks*(.022+1.21*exp(-error*6.7))*resolved;
    gold+=trace*glancing;
    // Sky-facing crests stay distinct even when the sun is overhead.
    float skylight=seam*(.13+.34*resolved)+sparks*resolved*(.07+.69*fleck)+.019*crestFace;
    water+=vec3(.45,.72,.87)*skylight*(1.-low*.823)*uDaylight;
    vec3 glitter=mix(vec3(.36,.58,1.),vec3(1.,.228,.014),uDaylight);
    float rim=smoothstep(.012,.069,length(response));
    vec2 offsetToFloat=p-floatContact.xy;
    // Foreshorten in the same plane as the float's disturbance.
    float depthOffset=dot(offsetToFloat,alongView);
    float sideOffset=dot(offsetToFloat,vec2(-alongView.y,alongView.x));
    float footprint=length(vec2(sideOffset,depthOffset*.55));
    float cover=floatContact.z*(1.-smoothstep(.29,1.29,footprint));
    // Break the sun track near the animal so a bright glint cannot
    // erase the edge of the tail. Preserve the track outside its wake.
    if(fishContact.z>.001){
      float nearFish=1.-smoothstep(.43,1.16,length(p-fishContact.xy)/fishContact.z);
      gold/=1.+nearFish*gold*8.;
    }
    gold*=1.-cover;
    water=mix(water,body*.62,cover*.86);
    water+=glitter*(gold*low*(.36+uDaylight*3.34)+fleck*fleck*.009*(.28+sunward)*uDaylight)
         +vec3(.22,.38,.354)*rim*(.33+uDaylight*.66);
    // The scene's actual lamps move with travel and flicker with dusk.
    // Resolve each reflected point against the water in the view plane.
    #if NUM_POINT_LIGHTS > 0
      for(int i=0;i<NUM_POINT_LIGHTS;i++){
        vec3 delta=pointLights[i].position*mat3(viewMatrix)+cameraPosition-worldPosition.xyz;
        float along=-dot(delta.xz,alongView);
        if(along<0.||along>14.)continue;
        float acrossLamp=dot(delta.xz,vec2(-alongView.y,alongView.x));
        float h=delta.y*length(eyeDirection.xz)-along*eyeDirection.y;
        float r=abs(acrossLamp+perturb*(.32+along*.064));
        float spread=abs(h+perturb*1.02);
        float glint=exp(-r*8.-spread*1.58);
        water+=pointLights[i].color*glint*(.012+(.382*facets+.45*fleck)*smoothstep(.19,.81,glitterPatch))*(1.-cover);
      }
    #endif
    outgoingLight=mix(outgoingLight,water,.987);
    `,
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
    `    // Surface tension hugs the side of the fish. Disturbed water
        // flows out from the body and breaks across the tail and gills.
        vec2 local=vec2(dot(offset,axis),dot(offset,vec2(-axis.y,axis.x)));
        float fade=smoothstep(.04,.18,fishContact.z);
        float shake=sin(rollTime*3.2-local.x*5.)*.043;
        vec2 r=local+wind*.306;
        r.y-=smoothstep(.18,.54,local.x)*shake;
        vec2 contour=vec2(max(0.,abs(r.x+.027)-.314),r.y);
        float radius=length(contour);
        // The flank casts a wider shadow than the tail stalk.
        float girth=1.-smoothstep(.03,.54,abs(r.x+.12));
        shade=fade*(.33+.36*girth)*(1.-smoothstep(.02,.113+.128*girth,radius));
        float spread=radius+.026*sin(r.x*21.+r.y*6.-rollTime*1.3);
        float lobe=sin(spread*34.-rollTime*3.7+.59*sin(r.x*10.+r.y*9.));
        float arc=pow(.5+.5*lobe,9.)*exp(-3.2*radius);
        float capillaryGlare=pow(.5+.5*sin(spread*119.-rollTime*4.2),13.);
        float strands=lakeNoise(r*vec2(16.,21.)+vec2(0.,rollTime*.2));
        float lineMask=smoothstep(.17,.81,strands)*smoothstep(.017,.124,radius);
        float ripple=capillaryGlare*exp(-5.*radius)+arc;
        vec3 sparkle=mix(vec3(.55,.72,1.),vec3(1.,.63,.27),uDaylight);
        glimmer+=fade*lineMask*(sparkle*.29+.236*skyLight)*ripple*(.31+.69*uDaylight);
        // A scattering of tiny bubbles in the moving trough.
        vec2 tiles=r*18.+.14*wind;
        vec2 cell=floor(tiles);
        float seed=waveHash(cell);
        vec2 bubble=fract(tiles)-.29-seed*.36;
        float film=1.-smoothstep(.012,.052,abs(length(bubble)-.094-.139*seed));
        float fizz=smoothstep(.907,.989,seed)*smoothstep(.059,.126,radius)*(1.-smoothstep(.15,.487,radius));
        glimmer+=skyLight*fade*fizz*film*(.34+.19*sin(rollTime*2.+seed*157.));`,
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

// A hooked fish pulls the short leader taut. Leave room between the
// flank and float without moving the cast or letting a large fish cross
// a spit. Squeeze this offset back to zero in the landing animation.
export function leaderReach(float,heading,length,progress,terrain){
  const scale=fishModelScale(length);
  const end=clamp((progress-.81)/.19);
  const sweep=1-end*end*(3-2*end);
  // Turn across the pull, then straighten for the roll at the bank.
  const angle=heading-.93*sweep;
  const amount=(.55+.53*scale)*sweep;
  const x=float.x+Math.cos(angle)*amount,z=float.z-Math.sin(angle)*amount;
  return clearWaterPath(terrain,float.x,float.z,x,z,scale*.51)?{x,z,heading:angle}:{x:float.x,z:float.z,heading};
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
