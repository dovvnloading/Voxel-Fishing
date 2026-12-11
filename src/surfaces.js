import * as THREE from 'three';

export async function loadWorldSurfaces(renderer) {
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const names = ['cedar', 'cedar-normal', 'schist', 'schist-normal', 'meadow', 'spruce', 'snow'];
  const entries = await Promise.all(names.map(async name => {
    try {
      const texture = await loader.loadAsync(import.meta.env.BASE_URL + 'art/world/' + name + '.webp');
      texture.name = name;
      texture.colorSpace = name.endsWith('-normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
      return [name, texture];
    } catch {
      console.warn('Using the base surface for', name);
      return [name, null];
    }
  }));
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

export function waterlineProfile(season,quality='high'){
  // All tiers retain the same physical band and cheap, texture-free shader.
  // Temper the contrast and gloss on smaller/lower-quality render targets.
  const strength=quality==='low'?.72:quality==='balanced'?.88:1;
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
  if(!source.includes(anchor))throw new Error('Waterline shader anchor changed: '+anchor);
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
