import * as THREE from 'three';
import { ART_LOAD_PLAN, publicAssetUrl } from './asset-url.js';

// Downloads are decorative, never a prerequisite for game state. A missing
// surface is already supported by the procedural materials in buildWorld.
export async function assetOrFallback(load) {
  try {
    return (await load()) ?? null;
  } catch {
    return null;
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.fetchPriority = 'low';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

// The journal and receipt already request fish illustrations on render;
// never warm the whole catalog in the first-cast path. The places panel can
// also request its own plates immediately if the player opens it early.
export function prefetchRemoteArt(load = loadImage) {
  return Promise.all(ART_LOAD_PLAN.remoteSpots.map(name =>
    assetOrFallback(() => load(publicAssetUrl('webp', 'art', 'places', name)))));
}

// Wait for actual input, then use an idle slot. Never await this from boot,
// travel or a cast; a pending or rejected plate cannot hold up the lake.
export function deferRemoteArt(target, schedule, prefetch = prefetchRemoteArt) {
  const events = ['pointerdown', 'keydown', 'click'];
  const options = { capture: true };
  let started = false;
  function begin() {
    if (started) return;
    started = true;
    for (const event of events) target.removeEventListener(event, begin, options);
    schedule(() => { void assetOrFallback(prefetch); });
  }
  for (const event of events) target.addEventListener(event, begin, options);
}

export async function loadWorldSurfaces(renderer, loader = new THREE.TextureLoader()) {
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const entries = await Promise.all(ART_LOAD_PLAN.world.map(async name => {
    const texture = await assetOrFallback(async () => {
      const texture = await loader.loadAsync(publicAssetUrl('webp','art','world',name));
      texture.name = name;
      texture.colorSpace = name.endsWith('-normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
      return texture;
    });
    return [name, texture];
  }));
  if (typeof window !== 'undefined') {
    deferRemoteArt(window, callback => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(callback, { timeout: 1000 });
      } else {
        window.setTimeout(callback, 0);
      }
    });
  }
  return Object.fromEntries(entries);
}

// Map the same master at a physical scale across timbers of different lengths.
export function cladTimber(material, surfaces, tint) {
  if (!surfaces.cedar) return;
  material.color.set(tint);
  material.map = surfaces.cedar;
  material.normalMap = surfaces['cedar-normal'];
  material.normalScale.setScalar(.32);
  material.roughness = .84;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 extent = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 timber = position * extent;
        vec2 crossSection = abs(normal.y) > .5 ? timber.xz : (abs(normal.x) > .5 ? timber.zy : timber.xy);
        bool vertical = extent.y > max(extent.x,extent.z) && abs(normal.y) < .5;
        bool alongZ = extent.z > extent.x && abs(normal.y) > .5;
        if (vertical || alongZ) crossSection = crossSection.yx;
        vec2 grainUV = crossSection * vec2(.29,.56) + instanceMatrix[3].xz * .23;
        vMapUv = grainUV;
        #ifdef USE_NORMALMAP
          vNormalMapUv = grainUV;
        #endif
      #endif
    `);
  };
}

// Warm light transmits through leaves and catches raised edges. Preserve
// the timber UVs and other material hooks, including their cache identity.
export function applyRakingSun(mat,rakingSun,foliage,gain){
  const previous=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.rakingSun=rakingSun;
    shader.vertexShader='varying vec3 blockPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n blockPoint=position;');
    shader.fragmentShader='varying vec3 blockPoint; uniform float rakingSun;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec3 unit=abs(blockPoint);
        float bevel=max(min(unit.x,unit.y),max(min(unit.z,unit.y),min(unit.x,unit.z)));
        float fade=smoothstep(.397,.501,bevel);
        vec3 nw=transformDirectionByInverseViewMatrix(normal,viewMatrix);
        float edge=clamp(.1+dot(nw,vec3(.71,.39,-.58)),0.,1.);
        float rim=${foliage?'(.09+.77*fade+.14*unit.y)':'fade*.86'};
        outgoingLight+=vec3(1.,.382,.038)*rim*edge*rakingSun*${gain.toFixed(2)};
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=>cacheKey+'|sun-edge-'+gain;
}

// A spray's local X axis runs from the bole toward its outer needles.
// Allow light through the exposed tips and leave the enclosed wood cool.
// Use the same world direction for the direct and reflected view.
export function applySpruceLight(material,direction,strength){
  const compile=material.onBeforeCompile,previous=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.spraySun=direction;
    shader.uniforms.sprayStrength=strength;
    shader.vertexShader='uniform vec3 spraySun; varying float sprayLight;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 limb=normalize(instanceMatrix[0].xyz);
        float facing=smoothstep(.02,.91,dot(limb,spraySun));
        float exposure=smoothstep(1.48,3.17,instanceColor.g);
        sprayLight=exposure*facing*(.63+.71*position.x+.37*position.y);`);
    shader.fragmentShader='uniform float sprayStrength; varying float sprayLight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float needles=smoothstep(-.21,.82,transformDirectionByInverseViewMatrix(normal,viewMatrix).y);
        outgoingLight+=vec3(1.81,.65,.071)*sprayLight*sprayStrength*(.38+needles);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>previous+'|spruce-needles';
}

// A continuous field sampled in world space. Vertices at joints see
// the same displacement, including where a reed changes material. Move
// only the tips of woody sprays. Lily pads ride the passing wave vertically.
export function applyBreeze(material,time,key){
  const compile=material.onBeforeCompile,previous=material.customProgramCacheKey();
  const crown=key==='spruce'||key==='aspen';
  const water=key==='lily'||key==='petal';
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.lakeBreeze=time;
    shader.vertexShader='uniform float lakeBreeze;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #ifdef USE_INSTANCING
        vec3 anchor=(instanceMatrix*vec4(transformed,1.)).xyz;
        float airPhase=dot(anchor.xz,vec2(.63,.39));
        float gust=sin(airPhase-lakeBreeze*1.31)+.38*sin(airPhase*1.86-lakeBreeze*2.44);
        vec3 windOffset=vec3(.027,.008,-.015)*gust;
        ${crown?'windOffset*=smoothstep(1.,12.,anchor.y)*2.42;':
          water?'windOffset=vec3(0.,.012*gust,0.)*(1.-smoothstep(.16,.31,anchor.y));':
          'windOffset*=smoothstep(.05,.96,anchor.y);'}
        // The per-instance basis contains non-uniform scale.
        mat3 axes=mat3(instanceMatrix);
        transformed+=windOffset*axes/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
      #endif
      #include <project_vertex>`);
  };
  material.customProgramCacheKey=()=>previous+'|breeze-'+(crown?'tree':water?'lake':'meadow');
}

// The lake is a horizontal plane; its animated waves perturb shading, not
// geometry. Work in world units so tall faces and scaled/rotated instances
// all have the same waterline, independent of their vertex spacing.
const WATERLINE_HEIGHT=.85;
const WATERLINE_BELOW=.12;

// CPU reference for the GLSL falloff below. A small submerged feather
// prevents a hard seam at the plane; the visible band fades to dry above it.
export function waterlineBandFactor(worldY,waterY=0){
  const h=worldY-waterY;
  return THREE.MathUtils.smoothstep(h,-WATERLINE_BELOW,0)*
    (1-THREE.MathUtils.smoothstep(h,0,WATERLINE_HEIGHT));
}

function surfaceQualityStrength(quality){
  return quality==='low'?.72:quality==='balanced'?.88:1;
}

export function waterlineProfile(season,quality='high'){
  // All tiers retain the same physical band and cheap, texture-free shader.
  // Temper the contrast and gloss on smaller/lower-quality render targets.
  const strength=surfaceQualityStrength(quality);
  return season==='winter'?{wet:0,frost:strength}:{wet:strength,frost:0};
}

export function createWaterlineState(initialSeason='summer'){
  let season=initialSeason,quality='high';
  const uniforms={
    waterlineLevel:{value:0},
    waterlineResponse:{value:new THREE.Vector2()}
  };
  function refresh(){
    const {wet,frost}=waterlineProfile(season,quality);
    uniforms.waterlineResponse.value.set(wet,frost);
  }
  refresh();
  return {
    uniforms,
    setLevel(level){uniforms.waterlineLevel.value=level;},
    setSeason(next){season=next;refresh();},
    setQuality(next){quality=next;refresh();}
  };
}

function afterShaderChunk(source,chunk,code){
  const anchor='#include <'+chunk+'>';
  if(!source.includes(anchor))throw new Error('Surface shader anchor changed: '+anchor);
  return source.replace(anchor,anchor+'\n'+code);
}

// Compose rather than replace the existing schist, cedar and snow-cap hooks.
// In the woodDark batch only the explicitly tagged post instances get the
// band; shared non-instanced materials (angler, rod) remain untouched.
export function applyWaterline(material,state,postsOnly=false){
  const previous=material.onBeforeCompile;
  const previousKey=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,state.uniforms);
    const maskVarying=postsOnly?'varying float vWaterlinePost;\n':'';
    shader.vertexShader=afterShaderChunk(shader.vertexShader,'common',`
      varying float vWaterlineHeight;
      ${maskVarying}
      ${postsOnly?`#ifdef USE_INSTANCING
        attribute float waterlinePost;
      #endif`:''}
    `);
    shader.vertexShader=afterShaderChunk(shader.vertexShader,'project_vertex',`
      vec4 waterlineWorld=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        waterlineWorld=instanceMatrix*waterlineWorld;
      #endif
      vWaterlineHeight=(modelMatrix*waterlineWorld).y;
      ${postsOnly?`#ifdef USE_INSTANCING
        vWaterlinePost=waterlinePost;
      #else
        vWaterlinePost=0.0;
      #endif`:''}
    `);
    shader.fragmentShader=afterShaderChunk(shader.fragmentShader,'common',`
      varying float vWaterlineHeight;
      ${maskVarying}
      uniform float waterlineLevel;
      uniform vec2 waterlineResponse;
    `);
    // Albedo already includes the texture, instance tint and seasonal color.
    // Adjust roughness before the standard lighting evaluates its BRDF.
    shader.fragmentShader=afterShaderChunk(shader.fragmentShader,'roughnessmap_fragment',`
      float waterlineH=vWaterlineHeight-waterlineLevel;
      float waterlineBand=smoothstep(-${WATERLINE_BELOW},0.0,waterlineH)*
        (1.0-smoothstep(0.0,${WATERLINE_HEIGHT},waterlineH));
      ${postsOnly?'waterlineBand*=vWaterlinePost;':''}
      float wetBand=waterlineBand*waterlineResponse.x;
      float frostBand=waterlineBand*waterlineResponse.y;
      diffuseColor.rgb*=mix(vec3(1.0),vec3(.58,.64,.66),wetBand);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.69,.74),frostBand*.52);
      roughnessFactor=mix(roughnessFactor,min(roughnessFactor,.52),wetBand*.72);
      roughnessFactor=mix(roughnessFactor,max(roughnessFactor,.94),frostBand*.8);
    `);
  };
  // The composed callback has the same source for every material; preserve
  // its original cache identity and distinguish the opt-in instance variant.
  material.customProgramCacheKey=()=>previousKey+'|waterline-v1|'+(postsOnly?'posts':'all');
  material.needsUpdate=true;
}

const SNOW_NORMAL_START=.45;
const SNOW_NORMAL_FULL=.90;
const SNOW_HEIGHT_START=.08;
const SNOW_HEIGHT_FULL=.46;
const SNOW_TRANSITION_SECONDS=.8;

// CPU reference for the shader: normalY is the up component of a normalized
// world-space surface normal, not a texture normal or a local box axis.
// Low rocks/timbers meeting the lake retain the separate waterline response.
export function snowFaceBlend(normalY,snowAmount=1,heightAboveWater=Infinity){
  return THREE.MathUtils.clamp(snowAmount,0,1)*
    THREE.MathUtils.smoothstep(normalY,SNOW_NORMAL_START,SNOW_NORMAL_FULL)*
    THREE.MathUtils.smoothstep(heightAboveWater,SNOW_HEIGHT_START,SNOW_HEIGHT_FULL);
}

export function createFaceSnowState(initialSeason='summer',waterLevel={value:0}){
  let progress=initialSeason==='winter'?1:0,target=progress,strength=1;
  const uniforms={
    faceSnowAmount:{value:progress},
    faceSnowWaterLevel:waterLevel
  };
  function refresh(){
    uniforms.faceSnowAmount.value=THREE.MathUtils.smoothstep(progress,0,1)*strength;
  }
  return {
    uniforms,
    setSeason(season){target=season==='winter'?1:0;},
    setQuality(quality){strength=surfaceQualityStrength(quality);refresh();},
    update(dt){
      if(progress===target)return;
      const step=Math.max(0,dt)/SNOW_TRANSITION_SECONDS;
      progress+=THREE.MathUtils.clamp(target-progress,-step,step);
      refresh();
    }
  };
}

// Only scenery instances accumulate snow: several timber/slate materials
// are shared with the angler and rod. The built-in transformedNormal already
// accounts for instance rotation, nonuniform scale and the model normal
// matrix. Undo just the view rotation to make the mask camera-independent.
// Apply after map and instance colors, before the existing waterline band.
export function applyFaceSnow(material,state,coverage=1){
  const previous=material.onBeforeCompile;
  const previousKey=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,state.uniforms);
    const varyings=`
      varying vec3 vFaceSnowNormal;
      varying float vFaceSnowHeight;
    `;
    shader.vertexShader=afterShaderChunk(shader.vertexShader,'common',varyings);
    shader.vertexShader=afterShaderChunk(shader.vertexShader,'defaultnormal_vertex',`
      #ifdef USE_INSTANCING
        vec3 snowViewNormal=normalize(transformedNormal);
        vFaceSnowNormal=vec3(dot(viewMatrix[0].xyz,snowViewNormal),
          dot(viewMatrix[1].xyz,snowViewNormal),dot(viewMatrix[2].xyz,snowViewNormal));
      #else
        vFaceSnowNormal=vec3(0.0,-1.0,0.0);
      #endif
    `);
    shader.vertexShader=afterShaderChunk(shader.vertexShader,'project_vertex',`
      #ifdef USE_INSTANCING
        vFaceSnowHeight=(modelMatrix*instanceMatrix*vec4(transformed,1.0)).y;
      #else
        vFaceSnowHeight=0.0;
      #endif
    `);
    shader.fragmentShader=afterShaderChunk(shader.fragmentShader,'common',varyings+`
      uniform float faceSnowAmount;
      uniform float faceSnowWaterLevel;
    `);
    shader.fragmentShader=afterShaderChunk(shader.fragmentShader,'color_fragment',`
      if(faceSnowAmount>0.0){
        float upwardSnow=smoothstep(${SNOW_NORMAL_START},${SNOW_NORMAL_FULL},normalize(vFaceSnowNormal).y);
        float drySnow=smoothstep(${SNOW_HEIGHT_START},${SNOW_HEIGHT_FULL},vFaceSnowHeight-faceSnowWaterLevel);
        float snowBlend=upwardSnow*drySnow*faceSnowAmount*${coverage.toFixed(2)};
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.80,.85),snowBlend);
      }
    `);
  };
  material.customProgramCacheKey=()=>previousKey+'|face-snow-v1|'+coverage.toFixed(2);
  material.needsUpdate=true;
}
