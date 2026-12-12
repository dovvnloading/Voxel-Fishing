import { DepthTexture, Vector3, Vector4 } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Grade the HDR frame before OutputPass. Reuse the scene depth attachment
// to ground the dock furniture, stones and overlapping sprays of foliage.
// The paired taps cancel on flat slopes. Reject depth jumps at silhouettes.
export function createLakeFinish(composer,camera,quality) {
  for(const target of [composer.renderTarget1,composer.renderTarget2]){
    target.depthTexture=new DepthTexture(target.width,target.height);
  }
  const pass=new ShaderPass({
    uniforms:{
      tDiffuse:{value:null},depthMap:{value:null},quality,
      near:{value:camera.near},far:{value:camera.far},
      viewToWorld:{value:camera.matrixWorld},lens:{value:camera.projectionMatrixInverse},
      lightShaft:{value:new Vector4()},air:{value:new Vector3()},
    },
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform sampler2D tDiffuse,depthMap;
      uniform float near,far,quality;
      uniform mat4 viewToWorld,lens;
      uniform vec4 lightShaft;
      uniform vec3 air;
      varying vec2 vUv;
      float depth(vec2 uv) {
        // Single-level render attachments also serve divergent depth taps.
        float z=textureLod(depthMap,uv,0.).x;
        return near*far/(far-z*(far-near));
      }
      float recess(vec2 stepUV,float base,float reach){
        float a=base-depth(vUv+stepUV);
        float b=base-depth(vUv-stepUV);
        float bend=max(0.,a+b-.008*reach);
        float mask=1.-smoothstep(1.1,3.7,max(abs(a),abs(b))/reach);
        return mask*min(1.,bend/(.39*reach));
      }
      // Integrate a thin band of mist over the far shoreline. Stop at
      // the depth of the first solid surface, including reflected water.
      vec3 lakeMist(vec3 color,float d){
        vec3 ray=mat3(viewToWorld)*(lens*vec4(vUv*2.-1.,1.,1.)).xyz;
        vec3 eye=viewToWorld[3].xyz;
        float reach=clamp(d-49.,0.,131.);
        float optical=0.;
        for(int i=0;i<5;i++){
          vec3 p=eye+ray*(49.+reach*(float(i)+.5)*.2);
          float eddy=sin(dot(p.xz,vec2(.164,-.064))+air.z*.075)
                    +.45*sin(dot(p.xz,vec2(.108,.178))-air.z*.123);
          float h=p.y-3.87-eddy*1.12;
          // Low ribbons hug the cold lake, and a lifted bank of cloud
          // catches the light between the nearer firs and the foothills.
          float valley=smoothstep(92.,158.,distance(eye,p));
          optical+=exp(-abs(h-19.-eddy*1.63)*.34)*valley*1.97;
          optical+=exp(-abs(h)*.58)*(.91+eddy*.17);
        }
        float haze=min(.36,optical*reach*.00049);
        vec3 vapor=mix(vec3(.03,.071,.137),vec3(.48,.614,.695),air.x);
        vapor=mix(vapor,vec3(1.,.437,.202),air.y);
        return mix(color,vapor,haze);
      }
      // Short radial samples of the real depth silhouette. Only clear
      // sky can scatter through an opening. The sun behind a peak goes dark.
      float shafts(float d){
        vec2 toLight=lightShaft.xy-vUv;
        float glow=exp(-length(toLight*vec2(lightShaft.z,1.))*4.7);
        if(glow<.035||d<39.)return 0.;
        float sum=0.;
        for(int i=0;i<12;i++){
          float t=(float(i)+.5)/12.;
          vec2 tap=vUv+toLight*t*.81;
          sum+=smoothstep(.9996,.99998,textureLod(depthMap,tap,0.).x)*(1.-t*.68);
        }
        return glow*sum*.069*lightShaft.w*smoothstep(39.,122.,d);
      }
      void main(){
        vec2 texel=1./vec2(textureSize(tDiffuse,0));
        vec3 color=texture2D(tDiffuse,vUv).rgb;
        float d=depth(vUv);
        #ifndef BAKED_OCCLUSION
        if(quality>.1 && d<134.){
          float reach=clamp(d*.025,.12,2.);
          // At landing distance a 12-pixel depth tap imprints a second
          // silhouette of every fin on the water. Keep contact local.
          float radius=mix(2.,12.,smoothstep(4.,10.,d));
          vec2 tap=texel*min(radius,max(2.4,.165/(d*texel.y)));
          float occlusion=recess(tap*vec2(1.,.18),d,reach)
            +recess(tap*vec2(.23,-1.),d,reach)
            +recess(tap*vec2(.36,.47),d,reach*.6)
            +recess(tap*vec2(.46,-.3),d,reach*.6);
          color*=1.-min(.55,occlusion*.184)*(1.-smoothstep(45.,135.,d)*.86);
        }
        #endif
        // A restrained soft fringe on HDR facets and water sparkles.
        if(quality>.1){
          vec3 light=vec3(0.);
          for(int i=0;i<8;i++){
            float a=float(i)*2.39996;
            vec2 stepUV=texel*(1.6+float(i)*.84)*vec2(cos(a),sin(a));
            vec3 sampleLight=textureLod(tDiffuse,vUv+stepUV,0.).rgb;
            light+=max(vec3(0.),min(sampleLight,vec3(5.))-.78);
          }
          color+=light*.017;
        }
        if(quality>.1&&d>49.)color=lakeMist(color,d);
        if(quality>.5&&lightShaft.w>.005){
          color+=vec3(.83,.237,.034)*shafts(d);
        }
        vec2 c=vUv-.5;
        float edge=1.-.61*dot(c,c);
        float l=dot(color,vec3(.2126,.7152,.0722));
        color=mix(vec3(l),color,1.115);
        color=pow(max(color,vec3(0.)),vec3(1.06))*edge;
        color+=vec3(.0015,.003,.006)*exp(-5.*l);
        gl_FragColor=vec4(color,1.);
      }`
  });
  // EffectComposer swaps targets after the color pass. Follow that swap
  // instead of retaining the depth texture of the previous frame.
  pass.uniforms.quality=quality;
  pass.uniforms.viewToWorld.value=camera.matrixWorld;
  pass.uniforms.lens.value=camera.projectionMatrixInverse;
  const solar=new Vector3();
  pass.setAir=(light,time)=>{
    const strength=light.twilight*light.daylight;
    pass.uniforms.air.value.set(light.daylight,strength,time);
    camera.updateMatrixWorld();
    solar.copy(light.solarDirection).transformDirection(camera.matrixWorldInverse);
    const front=-solar.z;
    if(front<=.1){
      pass.uniforms.lightShaft.value.set(0,0,camera.aspect,0);
      return;
    }
    solar.applyMatrix4(camera.projectionMatrix);
    const inView=Math.max(0,Math.min(1,(1.15-Math.max(Math.abs(solar.x),Math.abs(solar.y)))*5));
    pass.uniforms.lightShaft.value.set(solar.x*.5+.5,solar.y*.5+.5,camera.aspect,
      strength*inView);
  };
  const render=pass.render;
  pass.render=function(renderer,write,read,...args){
    this.uniforms.depthMap.value=read.depthTexture;
    render.call(this,renderer,write,read,...args);
  };
  return pass;
}
