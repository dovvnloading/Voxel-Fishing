import * as THREE from 'three';

// A whole plant shares one pivot across batches. A positive length describes
// a tree, negative describes a flexible stem. Two special cases use the
// water surface or a fixed mooring as a pivot instead.
export const PAD=-100, MOORING=-200;
export function anchored(emit,x,y,z,length){
  const root=[x,y,z,length];
  return (material,px,py,pz,sx,sy,sz,tint,yaw,tilt,post,tip)=>
    emit(material,px,py,pz,sx,sy,sz,tint,yaw,tilt,post,tip,root);
}

// The fronts run diagonally down the lake. The longer wave bends the
// trunk, the shorter one shakes the crown. Use the same field in the
// volumetric crowns, the reed beds and the cast-shadow pass.
export const gustShader=`
  uniform float lakeBreeze;
  float lakeWind(vec2 p,float t){
    float a=dot(p,vec2(.57,-.29));
    float front=.5+.5*sin(.31*a-t*.84+.36*sin(.72*t));
    float wind=sin(a-2.15*t+.74*sin(.46*a-1.41*t));
    return .16+(.39+.59*front)*wind+.26*sin(1.67*a-3.58*t+.35*p.y);
  }
`;

const displacement=`
  vec3 lakeDisplacement(vec3 p,vec4 pivot){
    float size=pivot.w,t=lakeBreeze;
    if(size==0.)return vec3(0.);
    vec3 q=p-pivot.xyz;
    if(size==${MOORING}.){
      // Roll about the painter where it meets the boat. The rope and
      // mooring stake stay put, including when the bow swings sideways.
      float roll=.059*sin(t*2.62)+.027*sin(t*3.73);
      float pitch=.034*sin(t*1.98+.48);
      float yaw=.077*sin(t*1.17)+.036*sin(t*.78);
      return cross(vec3(pitch,yaw,roll),q);
    }
    if(size==${PAD}.){
      float wave=dot(p.xz,vec2(1.65,-2.2))-2.47*t;
      float drift=dot(pivot.xz,vec2(.79,.43))-1.61*t;
      return vec3(.091*sin(drift),.021*sin(wave)+.009*sin(1.41*wave+t),.067*cos(drift*.83));
    }
    float h=max(0.,q.y);
    float fraction=clamp(h/abs(size),0.,1.13);
    float wind=lakeWind(pivot.xz,t);
    float flutter=sin(dot(p,vec3(1.83,1.47,.83))-5.41*t)+.42*cos(dot(p.xz,vec2(2.31,-2.62))-7.38*t);
    float across=sin(1.84*t+.65*pivot.x+.13*pivot.z);
    if(size>0.){
      float lean=wind*.039*h*fraction;
      float spray=min(1.,fraction*2.)*min(1.,length(q.xz)*.91);
      float tip=spray*(.075*flutter+.042*wind);
      return vec3(lean+tip,.62*tip-.013*h*abs(wind),-.41*lean-.44*tip+.009*h*across);
    }
    float bend=(.16*wind+.047*flutter)*fraction;
    return h*vec3(bend,-.52*bend*bend,.067*across-.38*bend);
  }
`;

// Displace in world metres before projecting, then undo the non-uniform
// basis of each voxel. This keeps a seed head on a thin tilted reed.
export function applyBreeze(material,time){
  const compile=material.onBeforeCompile,previous=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.lakeBreeze=time;
    shader.vertexShader=gustShader+'\n#ifdef USE_INSTANCING\nattribute vec4 bendRoot;\n'+displacement+
      '\n#endif\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #ifdef USE_INSTANCING
          vec3 anchoredPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
          vec3 offset=lakeDisplacement(anchoredPoint,bendRoot);
          mat3 axes=mat3(instanceMatrix);
          transformed+=offset*axes/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
        #endif
        #include <project_vertex>`);
  };
  material.customProgramCacheKey=()=>previous+'|lake-motion';
}

export function addPivots(geometry,entries){
  const roots=new THREE.InstancedBufferAttribute(new Float32Array(entries.length*4),4);
  for(let i=0;i<entries.length;i++){
    const root=entries[i].root;
    if(root)roots.setXYZW(i,...root);
  }
  geometry.setAttribute('bendRoot',roots);
  return roots;
}
