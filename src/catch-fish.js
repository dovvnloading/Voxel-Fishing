import * as THREE from 'three';
import { fishModelScale } from './water-detail.js';
import { swimStyle } from './tackle-motion.js';
import { FLANK_ROLL, settlePose } from './landing.js';
import { buildCatchModel } from './fish-model.js';

// The end matches the existing landed display: centered above the water,
// turned .52 rad toward the viewer, with a slight axial roll.
const presentationPose=Object.freeze({
  along:0, across:0, y:.12, heading:.52, roll:.22, pitch:0,
  beat:4*Math.PI, strength:0, opacity:1,
});

/** Relative surface pose, with time normalized by the caller's existing
 * presentation window. Length is the measured length in cm; anatomy is the
 * existing swimStyle() profile, not a second species table. No clock, scene
 * state or settlement side effects. */
export function surfaceTurnPose(style, length, normalizedTime, reducedMotion=false) {
  const t=THREE.MathUtils.clamp(Number.isFinite(normalizedTime)?normalizedTime:0,0,1);
  if(t===1)return {...presentationPose};
  if(reducedMotion){
    // A short stationary fade-in replaces all translation and rotation.
    return {...presentationPose,opacity:THREE.MathUtils.smoothstep(t,0,.24)};
  }
  const size=fishModelScale(Number.isFinite(length)&&length>0?length:30);
  const angularSize=.65+.25*size;
  // Cadence shifts the peak earlier for darting fish and later for slower
  // fish; the warp is monotonic and all styles share the same endpoints.
  const quick=THREE.MathUtils.clamp((style.cadence-1.75)/(5-1.75),0,1);
  const p=t+.65*(2*quick-1)*t*(1-t);
  const envelope=Math.sin(Math.PI*p)**2;
  const beat=4*Math.PI*p;
  const flick=Math.sin(2*Math.PI*p*style.cadence/3.2);
  // One broad lateral arc for panfish, repeated flicks for minnows, and
  // restrained sideways motion for salmonids. Keep WP-2.10's common
  // endpoints, time warp, measured scale and reduced-motion fade.
  const arc=style.surfaceArc??0;
  const lateral=arc+(1-arc)*flick*Math.min(1,style.flick??1);
  return {
    // Lift also controls forward reach: salmonids surge along the line.
    along:.23*size*style.lift**2*envelope,
    across:.15*size*style.sweep*envelope*lateral,
    y:.12+.20*size*style.lift*envelope,
    heading:.52*THREE.MathUtils.smoothstep(t,0,1)+.50*angularSize*style.sweep*(style.turn??1)*envelope*(.30+.70*lateral),
    roll:.22+.64*angularSize*style.roll*envelope*(.82+.18*Math.cos(2*Math.PI*p)),
    pitch:-.22*angularSize*style.pitch*envelope*Math.cos(Math.PI*p),
    beat,
    strength:.12*style.sweep*envelope,
    opacity:1,
  };
}

// Deform the entire animal identically on both sides of the waterline.
// Joint weights are signed for the left/right fins and opercula. Keep the
// upper lip fixed so the lure stays attached as the fish breathes.
const deformation=`
  attribute vec3 joint;
  // Start flexion behind the skull. The relaxed fish curves toward
  // the observer while the tail can still sweep to either side.
  float spine(float x){return clamp((x+.36)/.86,0.,1.);}
  float arch(float beat,float bend){return min(.21,4.*abs(bend))*(.63+.37*cos(beat));}
  vec3 poseFish(vec3 p,float beat,float bend){
    float tuck=max(-joint.y,0.)*smoothstep(.094,.226,abs(bend));
    p.xy+=vec2(.48,-.98)*tuck;
    float u=spine(p.x);
    float breath=sin(beat*1.3);
    p.z+=bend*u*u*u*sin(beat-u*5.2)-arch(beat,bend)*u*(1.-u);
    p.z+=joint.x*(.025*sin(beat*1.57)+.012)+joint.z*.004*breath;
    p.y-=(.0036+.003*breath)*max(joint.y,0.)+.011*abs(joint.x)*cos(beat*1.57);
    return p;
  }`;

// Trunk UVs are positive. Zero marks untextured details, -1 marks
// the eyes, and values below -1 encode the rays of the different fins.
const pigment=`
  vec3 pigment(sampler2D skin,vec2 coords){
    vec3 c=texture2D(skin,coords).rgb;
    float width=fwidth(coords.x);
    if(coords.x>=.001)return c;
    if(coords.x>=-1.5)return vec3(1.);
    float ray=-coords.x-2.;
    float lengthwise=coords.y;
    float distanceToRay=abs(fract(ray+.5)-.5);
    float split=smoothstep(.41,.93,lengthwise)*.19;
    float vein=1.-smoothstep(.018,.123,abs(distanceToRay-split));
    float shade=1.-smoothstep(.078,.21,distanceToRay);
    float fibre=sin(ray*28.+sin(ray+lengthwise*5.))*.077;
    float contrast=1.-smoothstep(.17,.55,width);
    return vec3(1.)+contrast*(vec3(.41,.39,.33)*vein-.33*shade+fibre);
  }`;

// A second pass of the same flexing body for the part below the surface.
// Trace the apparent point back to the water plane for the depth test. This
// leaves the solid shore, dock, float and dry part of the flank in front.
function throughWater(actor,phase,amplitude){
  const uniforms={phase,amplitude,plate:{value:null},light:{value:1},opacity:{value:1}};
  const wet=new THREE.ShaderMaterial({
    uniforms,vertexColors:true,depthWrite:false,transparent:true,
    vertexShader:`
      ${deformation}
      varying vec3 tint;
      uniform float phase,amplitude;
      varying vec2 pattern;
      varying vec3 world;
      varying float slope;
      void main(){
        vec3 p=poseFish(position,phase,amplitude);
        pattern=uv;
        tint=color;
        world=(modelMatrix*vec4(p,1.)).xyz;
        slope=normalize(mat3(modelMatrix)*normal).y;
        vec3 q=world;
        q.y-=min(0.,q.y)*.29;
        vec3 ray=q-cameraPosition;
        float hit=clamp((cameraPosition.y-.012)/max(.001,-ray.y),0.,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+hit*ray,1.);
      }`,
    fragmentShader:`
      ${pigment}
      varying vec3 tint;
      uniform sampler2D plate;
      uniform float phase,light,opacity;
      varying vec2 pattern;
      varying vec3 world;
      varying float slope;
      void main(){
        if(world.y>=0.||cameraPosition.y<=0.)discard;
        float water=-world.y;
        float look=normalize(cameraPosition-world).y;
        float falloff=exp(-water*(1.41+.33/max(.19,look)));
        vec3 flank=tint*pigment(plate,pattern);
        float caustic=sin(world.x*24.+world.z*17.+phase*.24);
        vec3 scattering=vec3(.003,.093,.094);
        vec3 through=flank*vec3(.48,.84,.76)*(.82+slope*.28+.17*caustic);
        vec3 c=mix(scattering,through,falloff)*(.23+.77*light);
        gl_FragColor=vec4(c,opacity*(.42+.49*smoothstep(.17,.59,look))*falloff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const model=new THREE.Mesh(actor.geometry,wet);
  model.name='Refracted flank';model.visible=false;model.renderOrder=3.5;
  actor.add(model);
  return {
    update(texture,opacity){
      model.visible=Boolean(texture)&&opacity>0;
      model.geometry=actor.geometry;
      uniforms.plate.value=texture;
      uniforms.opacity.value=opacity;
    },
    daylight(value){uniforms.light.value=value;}
  };
}

export function createCatchFish(scene) {
  const models=new Map();
  const phase={value:0}, amplitude={value:0};
  const fill={value:.10},size={value:1};
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.43});
  material.onBeforeCompile=shader=>{
    shader.uniforms.swimPhase=phase;shader.uniforms.sweep=amplitude;
    shader.uniforms.fishFill=fill;shader.uniforms.fishSize=size;
    shader.vertexShader=deformation+'\nvarying vec3 fishWorld; uniform float swimPhase,sweep;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float along=spine(position.x);
      float wave=swimPhase-along*5.2;
      float weight=along*along*along;
      float slope=sweep*(3.*along*along*sin(wave)-5.2*weight*cos(wave));
      if(along>0.)slope-=arch(swimPhase,sweep)*(1.-2.*along);
      objectNormal.x-=slope*objectNormal.z/.86;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed=poseFish(transformed,swimPhase,sweep);
      fishWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    `);
    shader.fragmentShader=pigment+'\nvarying vec3 fishWorld; uniform float swimPhase,fishFill,fishSize;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`
        #ifdef USE_MAP
          vec3 skinColour=pigment(map,vMapUv);
          diffuseColor.rgb*=skinColour;
        #endif`).replace(
      '#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        #ifdef USE_MAP
          if(vMapUv.x<-.5&&vMapUv.x> -1.5)roughnessFactor=.23;
          else if(vMapUv.x<=0.)roughnessFactor=.55;
        #endif`).replace(
      '#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        #ifdef USE_MAP
          // Break up the broad highlight with fine skin relief. Derivatives
          // follow the mip-filtered scale pattern on either side of the fish.
          float grain=dot(skinColour,vec3(.27,.59,.14));
          vec2 slope=clamp(vec2(dFdx(grain),dFdy(grain)),vec2(-.1),vec2(.1));
          normal=normalize(normal-vec3(slope*.84,0.));
        #endif`).replace(
      '#include <opaque_fragment>',`
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        float wash=sin(fishWorld.x*34.+fishWorld.z*19.+swimPhase*.21);
        float height=abs(fishWorld.y)/fishSize;
        float wetEdge=1.-smoothstep(.0,.046,height);
        outgoingLight+=diffuseColor.rgb*fishFill;
        #ifdef USE_MAP
          // Thin membranes transmit some of the skylight from behind.
          if(vMapUv.x< -1.5){
            outgoingLight+=diffuseColor.rgb*(.14+.35*vMapUv.y);
          }
        #endif
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.56,.83,.86),wetEdge);
        // Sky reflected in the strip of water clinging to the scales.
        float film=1.-smoothstep(.001,.009,height);
        outgoingLight+=vec3(.26,.41,.43)*film*(.68+.32*wash);
        outgoingLight+=vec3(.089,.139,.145)*rim*rim*rim*(.72+.28*wash);
        #include <opaque_fragment>`);
  };
  const actor=new THREE.Mesh(new THREE.BufferGeometry(),material);
  actor.name='Hooked fish';actor.visible=false;scene.add(actor);
  const submerged=throughWater(actor,phase,amplitude);
  let current,length=1,lengthCm=30,anatomy=swimStyle(null);
  function setDaylight(daylight){
    submerged.daylight(daylight);
    fill.value=.10+.30*(1-daylight);
  }
  function setSpecies(fish) {
    if(!fish||fish.id===current)return;
    const id=fish.id;
    if(!models.has(id))models.set(id,buildCatchModel(id,FLANK_ROLL));
    const model=models.get(id);
    actor.geometry=model.geometry;
    if(!material.map)material.needsUpdate=true;
    material.map=model.texture;
    submerged.update(material.map,0);
    current=id;
    anatomy=swimStyle(id);
    setLength(fish.length[1]);
  }
  function applyPose(x,y,z,heading,roll,beat,strength,visible,pitch,opacity) {
    actor.visible=visible && Boolean(current);
    // Reset material even on a hidden swim frame (e.g. keeping a catch
    // before its fade finishes), so the next fish cannot inherit the fade.
    const fading=opacity<1;
    if(material.transparent!==fading){
      material.transparent=fading;material.depthWrite=!fading;material.needsUpdate=true;
    }
    material.opacity=opacity;
    submerged.update(material.map,actor.visible?opacity:0);
    if (!actor.visible) return;
    actor.position.set(x,y,z);actor.rotation.set(roll,heading,pitch,'YXZ');
    actor.scale.setScalar(length);size.value=length;phase.value=beat;amplitude.value=strength;
  }
  function swim(x,y,z,heading,roll,beat,strength,visible,pitch=0) {
    applyPose(x,y,z,heading,roll,beat,strength,visible,pitch,1);
  }
  // A presentation caller supplies its real time and motion preference;
  // do not infer either from fight or release poses.
  function surfaceTurn(x,z,heading,normalizedTime,reducedMotion=false,age=null,night=0) {
    const turn=surfaceTurnPose(anatomy,lengthCm,normalizedTime,reducedMotion);
    const pose=age===null?turn:settlePose(turn,age,length,anatomy,reducedMotion,actor.geometry.userData.restHeight);
    fill.value=.10+night*.30;
    const cos=Math.cos(heading),sin=Math.sin(heading);
    applyPose(x-cos*pose.along+sin*pose.across,pose.y,z+sin*pose.along+cos*pose.across,
      heading+pose.heading,pose.roll,pose.beat,pose.strength,true,pose.pitch,pose.opacity);
    return {x:actor.position.x,z:actor.position.z,y:pose.y,heading:heading+pose.heading,
      roll:pose.roll,pitch:pose.pitch,beat:pose.beat,strength:pose.strength};
  }
  function setLength(cm){
    if(Number.isFinite(cm)&&cm>0){lengthCm=cm;length=fishModelScale(cm);}
  }
  function mouthWorld(out){
    if(!actor.visible)return null;
    return actor.localToWorld(out.copy(actor.geometry.userData.mouth));
  }
  return {setSpecies,setLength,swim,surfaceTurn,mouthWorld,setDaylight,
    plateDiagnostics:()=>({id:current??null,ready:Boolean(current),cacheSize:models.size,
      geometryId:actor.geometry.id,textureId:material.map?.id??null})};
}
