import { Data3DTexture, LinearFilter, Vector2, Vector4 } from 'three';
import { publicAssetUrl } from './asset-url.js';
import { fields,fieldBytes,blendKeys } from './light-field.js';

export async function loadLight(renderer){
  if(!__LAKE_BAKE__)return null;
  try{
    const gl=renderer.getContext();
    const limit=gl.getParameter(gl.MAX_3D_TEXTURE_SIZE);
    if(fields.some(({size:[w,h,d]})=>Math.max(w,2*h,d)>limit))return null;
    const response=await fetch(publicAssetUrl('bin','lighting','lake'),{signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Lake bake HTTP '+response.status);
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const buffer=await new Response(stream).arrayBuffer();
    if(buffer.byteLength!==fields.reduce((n,f)=>n+fieldBytes(f),0))throw Error('Invalid light grid length');
    const uniforms={lakeKeys:{value:new Vector4()},lakeLate:{value:new Vector2()},lampPower:{value:0}};
    let offset=0;
    for(const f of fields){
      const [w,h,d]=f.size;
      const tex=new Data3DTexture(new Uint8Array(buffer,offset,fieldBytes(f)),w,h*2,d);
      tex.minFilter=tex.magFilter=LinearFilter;
      tex.needsUpdate=true;
      uniforms['field_'+f.name]={value:tex};
      offset+=fieldBytes(f);
    }
    return uniforms;
  }catch(error){
    console.warn('Using real-time lighting',error);
    return null;
  }
}

// Linear filtering acts on visibility, never gamma-encoded colours.
// Clamp to texel centres to keep the two halves of a texture isolated.
const vec=values=>'vec3('+values.map(v=>v.toFixed(5)).join(',')+')';
function probe(f){
  return `
  q=(p-${vec(f.min)})/${f.step.toFixed(5)};
  extent=${vec(f.size)};
  edge=min(q,extent-q);
  fade=smoothstep(0.,3.,min(edge.x,min(edge.y,edge.z)));
  if(fade>0.){
    uv=clamp(q+n*1.03,vec3(.5),extent-.5)/extent;
    uv.y*=.5;
    vec4 early=textureLod(field_${f.name},uv,0.);
    vec4 late=textureLod(field_${f.name},uv+vec3(0.,.5,0.),0.);
    vec3 light=vec3(dot(early,lakeKeys)+dot(late.xy,lakeLate),late.zw);
    result=mix(result,light,fade);
  }`;
}

const declarations=`
  uniform vec4 lakeKeys;
  uniform vec2 lakeLate;
  uniform float lampPower;
  ${fields.map(f=>'uniform highp sampler3D field_'+f.name+';').join('\n')}
  vec3 lakeLight(vec3 p,vec3 n){
    vec3 q,extent,edge,uv;
    float fade;
    vec3 result=vec3(1.,1.,0.);
    ${fields.map(probe).join('\n')}
    return result;
  }
`;

function applyToSurface(mat,uniforms){
  const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 lakePoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec4 restPoint=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        restPoint=instanceMatrix*restPoint;
      #endif
      lakePoint=(modelMatrix*restPoint).xyz;`);
    // Resolve the two sky lobes and sunlight against the surface normal.
    // Static geometry needs no point-light loop or shadow-map lookups.
    shader.fragmentShader=declarations+'varying vec3 lakePoint;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',`
        vec3 fieldLight=lakeLight(lakePoint,transformDirectionByInverseViewMatrix(normal,viewMatrix));
        float visibility=fieldLight.x,ambientLight=fieldLight.y;
        vec3 sky=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,
          .5+.5*dot(normal,hemisphereLights[0].direction));
        vec3 key=directionalLights[0].color*max(0.,dot(normal,directionalLights[0].direction))*visibility;
        vec3 fillLight=directionalLights[1].color*max(0.,dot(normal,directionalLights[1].direction));
        vec3 warm=vec3(1.,.296,.027)*lampPower*fieldLight.z*fieldLight.z;
        reflectedLight.indirectDiffuse=diffuseColor.rgb*RECIPROCAL_PI*
          ((sky+fillLight)*ambientLight+key+warm);
        #ifdef STANDARD
          vec3 halfSun=normalize(normalize(vViewPosition)+directionalLights[0].direction);
          float shine=pow(max(0.,dot(normal,halfSun)),mix(56.,5.,roughnessFactor));
          reflectedLight.directSpecular=key*shine*(.009+.08*(1.-roughnessFactor)+.12*metalnessFactor);
        #endif
      `)
      .replace('#include <lights_fragment_maps>','')
      .replace('#include <lights_fragment_end>','');
  };
  mat.customProgramCacheKey=()=>key+'|lake-bake';
}

export function installLight(uniforms,world,water,grading){
  const seen=new Set();
  for(const mesh of world.group.children){
    if(!mesh.isMesh)continue;
    for(const mat of [].concat(mesh.material)){
      if(seen.has(mat))continue;
      seen.add(mat);
      if(mat.isMeshStandardMaterial||mat.isMeshLambertMaterial)applyToSurface(mat,uniforms);
      if(mesh.userData.crownLOD){
        mat.defines.BAKED_CANOPY=1;
        Object.assign(mat.uniforms,uniforms);
        mat.fragmentShader=declarations+mat.fragmentShader;
      }
    }
  }
  Object.assign(water.material.uniforms,uniforms);
  water.material.fragmentShader=declarations+water.material.fragmentShader.replace(
    'outgoingLight=mix(outgoingLight,water,.987);',`
    vec3 lakeShade=lakeLight(worldPosition.xyz,vec3(0.,.2,0.));
    water*=mix(.57,1.,lakeShade.x)*mix(.53,1.,lakeShade.y);
    outgoingLight=mix(outgoingLight,water,.987);`);
  grading.material.defines.BAKED_OCCLUSION=1;
  const weights=new Float32Array(6);
  return hour=>{
    blendKeys(hour,weights);
    uniforms.lakeKeys.value.fromArray(weights);
    uniforms.lakeLate.value.fromArray(weights,4);
    uniforms.lampPower.value=world.lanterns[0].intensity*.63;
  };
}
