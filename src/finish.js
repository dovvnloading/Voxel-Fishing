import { DepthTexture } from 'three';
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
    },
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform sampler2D tDiffuse,depthMap;
      uniform float near,far,quality;
      varying vec2 vUv;
      float depth(vec2 uv) {
        float z=texture2D(depthMap,uv).x;
        return near*far/(far-z*(far-near));
      }
      float recess(vec2 stepUV,float base,float reach){
        float a=base-depth(vUv+stepUV);
        float b=base-depth(vUv-stepUV);
        float bend=max(0.,a+b-.008*reach);
        float mask=1.-smoothstep(1.1,3.7,max(abs(a),abs(b))/reach);
        return mask*min(1.,bend/(.39*reach));
      }
      void main(){
        vec2 texel=1./vec2(textureSize(tDiffuse,0));
        vec3 color=texture2D(tDiffuse,vUv).rgb;
        float d=depth(vUv);
        if(quality>.1 && d<134.){
          float reach=clamp(d*.025,.12,2.);
          vec2 tap=texel*clamp(.165/(d*texel.y),2.4,12.);
          float occlusion=recess(tap*vec2(1.,.18),d,reach)
            +recess(tap*vec2(.23,-1.),d,reach)
            +recess(tap*vec2(.36,.47),d,reach*.6)
            +recess(tap*vec2(.46,-.3),d,reach*.6);
          color*=1.-min(.55,occlusion*.184)*(1.-smoothstep(45.,135.,d)*.86);
        }
        // A restrained soft fringe on HDR facets and water sparkles.
        if(quality>.1){
          vec3 light=vec3(0.);
          for(int i=0;i<8;i++){
            float a=float(i)*2.39996;
            vec2 stepUV=texel*(1.6+float(i)*.84)*vec2(cos(a),sin(a));
            vec3 sampleLight=texture2D(tDiffuse,vUv+stepUV).rgb;
            light+=max(vec3(0.),min(sampleLight,vec3(5.))-.78);
          }
          color+=light*.017;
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
  const render=pass.render;
  pass.render=function(renderer,write,read,...args){
    this.uniforms.depthMap.value=read.depthTexture;
    render.call(this,renderer,write,read,...args);
  };
  return pass;
}
