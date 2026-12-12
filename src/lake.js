import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { MAIN_ONLY_LAYER, REFLECTION_CAMERA_MASK, CULLED_REFLECTION_CATEGORIES, tagWorldReflectionLayers, markReflectionDetail } from './world/reflection-layers.js';
import { createCatchFish } from './catch-fish.js';
import { BED_TILE_SIZE, makeBedTexture, waterSeason } from './water-habitat.js';
import { swimStyle, looseLeader, floatMotion, floatCueRings, rippleEnvelope } from './tackle-motion.js';
import { createTackleActor, floatBandEmissiveIntensity, withoutFloatBandEmission } from './tackle-actor.js';
import { WAVE_SLOTS, WAKE_VERTEX_CAPACITY, visualRandom, writeWaveSlots, createRetrieveWake, writeRetrieveWake, advanceTailPhase } from './surface-response.js';
import { buildShoreMap, shoreDistanceAt, waterFootprint, clearWaterPath, detailWaterShader, writeFishingLine, ambientFishPose, ambientRouteClear, fishModelScale, fightPose, fightTravel } from './water-detail.js';
import { createFishApproach, shadowMask, wakeRibbon, writeWakePositions, bendShadow, SHADOW_LENGTH, SHADOW_WIDTH, MASK_WIDTH, MASK_HEIGHT } from './fish-approach.js';

// Keep the high tier's original detail; smaller square targets are still
// linearly sampled, with the same distortion/normal shader at every tier.
const REFLECTION_TIERS=Object.freeze({
  high:Object.freeze({desktop:512,mobile:384,interval:1}),
  balanced:Object.freeze({desktop:384,mobile:320,interval:2}),
  low:Object.freeze({desktop:256,mobile:256,interval:3}),
});
const CULLED_LAYERS=Object.freeze([MAIN_ONLY_LAYER]);
export function getReflectionConfig(quality,mobile=false){
  const tier=REFLECTION_TIERS[quality];
  if(!Object.hasOwn(REFLECTION_TIERS,quality))throw new RangeError('Unknown reflection quality: '+quality);
  const size=mobile?tier.mobile:tier.desktop;
  return {quality,mobile,textureWidth:size,textureHeight:size,interval:tier.interval,
    culledLayers:CULLED_LAYERS,culledCategories:CULLED_REFLECTION_CATEGORIES};
}

// Compare with the last actual mirror render, not the previous frame.
// Exact world/projection matrices catch orbit, zoom, camera transitions,
// FOV and aspect changes. A stationary camera alone may reuse a texture.
export function createReflectionCadence(){
  const world=new THREE.Matrix4(),projection=new THREE.Matrix4();
  let dirty=true,framesSince=0;
  return {
    invalidate(){dirty=true;},
    shouldRefresh(camera,interval){
      return dirty||!world.equals(camera.matrixWorld)||
        !projection.equals(camera.projectionMatrix)||++framesSince>=interval;
    },
    rendered(camera){
      world.copy(camera.matrixWorld);projection.copy(camera.projectionMatrix);
      framesSince=0;dirty=false;
    },
  };
}

export function createLake(scene, mobile = false, groundHeight, worldGroup) {
  let reflectionConfig=getReflectionConfig(mobile?'balanced':'high',mobile);
  const cadence=createReflectionCadence(),reflectionLayers=tagWorldReflectionLayers(worldGroup);
  let reflectionUpdates=0,reflectionSkips=0;
  const n=256, bytes=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const a=x/n*Math.PI*2,b=y/n*Math.PI*2;
    const wind=a*9+b*4+.86*Math.sin(a*2-b*3)+.52*Math.cos(b*4+a);
    const cross=a*13-b*7+1.3*Math.sin(b*3+a*2);
    const nx=Math.cos(wind)*.075+Math.sin(cross)*.045+Math.sin(a*23+b*11)*.02;
    const ny=Math.cos(a*3+b*11+.92*Math.sin(b*2-a*3))*.07+Math.sin(a*7-b*15)*.04+Math.cos(a*17+b*23)*.02;
    const inv=1/Math.sqrt(nx*nx+ny*ny+1),i=(y*n+x)*4;
    bytes[i]=(nx*inv*.5+.5)*255;bytes[i+1]=(ny*inv*.5+.5)*255;bytes[i+2]=(inv*.5+.5)*255;bytes[i+3]=255;
  }
  const normals=new THREE.DataTexture(bytes,n,n,THREE.RGBAFormat);
  normals.wrapS=normals.wrapT=THREE.RepeatWrapping;normals.magFilter=THREE.LinearFilter;normals.minFilter=THREE.LinearMipmapLinearFilter;normals.generateMipmaps=true;normals.needsUpdate=true;
  const water=new Water(new THREE.PlaneGeometry(900,900),{textureWidth:reflectionConfig.textureWidth,textureHeight:reflectionConfig.textureHeight,waterNormals:normals,sunDirection:new THREE.Vector3(-.6,.7,-.4),sunColor:'#ffdb9a',waterColor:'#246e6b',distortionScale:.55,fog:true,alpha:1});
  water.rotation.x=-Math.PI/2;water.receiveShadow=false;water.material.uniforms.size.value=3.8;
  // A single, shared shoreline lookup supports water color, crests and
  // terrain-safe surface actors. Its texel centers match world coordinates.
  const shoreMap=buildShoreMap(groundHeight);
  const mask=new THREE.DataTexture(shoreMap.bytes,shoreMap.side,shoreMap.side,THREE.RedFormat);
  mask.minFilter=mask.magFilter=THREE.LinearFilter;mask.needsUpdate=true;
  const extent=shoreMap.side*shoreMap.cell;
  water.material.uniforms.uDaylight={value:1};
  water.material.uniforms.bankDepth={value:mask};
  water.material.uniforms.lakeBounds={value:new THREE.Vector4(shoreMap.minX,shoreMap.minZ,extent,extent)};
  const waveCenters=Array.from({length:WAVE_SLOTS},()=>new THREE.Vector4(0,0,0,0));
  const waveAxes=Array.from({length:WAVE_SLOTS},()=>new THREE.Vector4(1,0,1,0));
  water.material.uniforms.waveCenters={value:waveCenters};
  water.material.uniforms.waveAxes={value:waveAxes};
  const bedTexture=new THREE.DataTexture(makeBedTexture(),BED_TILE_SIZE,BED_TILE_SIZE,THREE.RGBAFormat);
  bedTexture.wrapS=bedTexture.wrapT=THREE.RepeatWrapping;bedTexture.magFilter=THREE.LinearFilter;
  bedTexture.minFilter=THREE.LinearMipmapLinearFilter;bedTexture.generateMipmaps=true;bedTexture.needsUpdate=true;
  const seasonUniform=new THREE.Vector4(1,1,1,0),seasonTarget=new THREE.Vector4();
  water.material.uniforms.lakeBed={value:bedTexture};
  water.material.uniforms.uWaterSeason={value:seasonUniform};
  water.material.fragmentShader=detailWaterShader(water.material.fragmentShader);
  // Three r187 exposes the actual target on mirrorSampler's texture, but
  // keeps its mirror camera private. The scene render hook is called before
  // the renderer collects objects; scope the mask to this exact target.
  const reflectionTarget=water.material.uniforms.mirrorSampler.value.renderTarget;
  const beforeSceneRender=scene.onBeforeRender;
  let mirrorRendered=false;
  scene.onBeforeRender=function(renderer,renderScene,renderCamera,target){
    beforeSceneRender.call(this,renderer,renderScene,renderCamera,target);
    if(target===reflectionTarget){
      renderCamera.layers.mask=REFLECTION_CAMERA_MASK;
      mirrorRendered=true;
    }
  };
  const reflect=water.onBeforeRender;
  water.userData.reflectionInterval=reflectionConfig.interval;
  water.onBeforeRender=function(renderer,renderScene,camera,...rest){
    if(!cadence.shouldRefresh(camera,reflectionConfig.interval)){
      reflectionSkips++;return;
    }
    mirrorRendered=false;
    // Keep the reflected float, but never reflect its night-only radiance.
    withoutFloatBandEmission(floatBand.material,()=>reflect.call(this,renderer,renderScene,camera,...rest));
    if(mirrorRendered){cadence.rendered(camera);reflectionUpdates++;}
  };
  function setReflectionQuality(quality){
    if(quality===reflectionConfig.quality)return;
    reflectionConfig=getReflectionConfig(quality,mobile);
    reflectionTarget.setSize(reflectionConfig.textureWidth,reflectionConfig.textureHeight);
    water.userData.reflectionInterval=reflectionConfig.interval;
    cadence.invalidate();
  }
  // Wave budgets are independent of mirror cadence, including forced
  // refreshes and the diagnostic night-float capture.
  const waveLimit=()=>reflectionConfig.quality==='low'?4:mobile?6:WAVE_SLOTS;
  scene.add(water);
  const rings=[];
  // Feather the radial crest rather than drawing hard-edged white circles.
  const ringGeo=new THREE.RingGeometry(.72,1,64,4);ringGeo.rotateX(-Math.PI/2);
  const ringColors=new Float32Array(ringGeo.attributes.position.count*4);
  for(let i=0;i<ringGeo.attributes.position.count;i++){
    const p=ringGeo.attributes.position;
    const radius=Math.hypot(p.getX(i),p.getZ(i));
    ringColors.set([1,1,1,Math.sin(Math.PI*THREE.MathUtils.clamp((radius-.72)/.28,0,1))],i*4);
  }
  ringGeo.setAttribute('color',new THREE.BufferAttribute(ringColors,4));
  for(let i=0;i<28;i++){
    const mesh=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:'#c3e5da',vertexColors:true,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true}));mesh.visible=false;mesh.renderOrder=5;scene.add(mesh);rings.push({mesh,age:10,life:1,size:1,stretch:1,clearance:0,waveStrength:0,serial:0});
  }
  const retrieveWake=createRetrieveWake(),wakeVertices=new Float32Array(WAKE_VERTEX_CAPACITY*3),wakeColors=new Float32Array(WAKE_VERTEX_CAPACITY*4);
  const retrieveGeometry=new THREE.BufferGeometry();
  retrieveGeometry.setAttribute('position',new THREE.BufferAttribute(wakeVertices,3).setUsage(THREE.DynamicDrawUsage));
  retrieveGeometry.setAttribute('color',new THREE.BufferAttribute(wakeColors,4).setUsage(THREE.DynamicDrawUsage));
  retrieveGeometry.setDrawRange(0,0);
  const retrieveMesh=new THREE.Mesh(retrieveGeometry,new THREE.MeshBasicMaterial({
    color:'#c3e5da',vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
  }));
  retrieveMesh.name='Float retrieval wake';retrieveMesh.frustumCulled=false;retrieveMesh.renderOrder=4;retrieveMesh.visible=false;scene.add(retrieveMesh);
  const clearance=(x,z)=>shoreDistanceAt(shoreMap,x,z);
  let activeWaves=0,wakeVerticesUsed=0,peakWakeTriangles=0,peakActiveWaves=0,tailPhase=0;
  const splashRandom=visualRandom();
  const splashCount=100;
  const splashMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.065,.085,.065),new THREE.MeshBasicMaterial({color:'#d4f7ed',transparent:true,opacity:.8}),splashCount);
  splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);splashMesh.frustumCulled=false;scene.add(splashMesh);
  const drops=Array.from({length:splashCount},()=>({active:false,x:0,y:-20,z:0,vx:0,vy:0,vz:0,age:0,life:1}));
  const dummy=new THREE.Object3D();let nextDrop=0,nextRing=0;
  function ripple(x,z,size=1,life=2,heading=0,stretch=1,ambient=false,profile=null,age=0){
    if(!waterFootprint(groundHeight,x,z))return;
    const r=rings[nextRing++%rings.length];
    const clearance=shoreDistanceAt(shoreMap,x,z);
    const startRadius=profile?.startRadius??.12,strength=profile?.strength??1;
    Object.assign(r,{age,life,size,startRadius,strength,stretch,clearance,x,z,heading,ambient,serial:nextRing,waveStrength:0,radius:startRadius});
    r.mesh.position.set(x,.035+(nextRing%4)*.002,z);
    r.mesh.rotation.y=heading;r.mesh.visible=true;
    r.mesh.scale.set(startRadius*stretch,1,startRadius);r.mesh.material.opacity=0;
  }
  function cueRipples(x,z,kind,age,reducedMotion,advance){
    for(const profile of floatCueRings(kind,reducedMotion)){
      if(age<profile.life)ripple(x,z,profile.size,profile.life,0,1,false,profile,age-advance);
    }
  }
  function splash(x,z,strength=1){
    if(!waterFootprint(groundHeight,x,z))return;
    ripple(x,z,strength*1.8,2.3);ripple(x,z,strength*.85,1.6);
    for(let i=0;i<Math.min(26,Math.round(15*strength));i++){
      const d=drops[nextDrop++%drops.length],a=splashRandom()*Math.PI*2,s=(.4+splashRandom()*1.2)*strength;
      Object.assign(d,{active:true,x,y:.05,z,vx:Math.cos(a)*s,vy:(1.7+splashRandom()*2.4)*strength,vz:Math.sin(a)*s,age:0,life:1.6,echo:i%6===0});
    }
  }
  const bobber=new THREE.Group();
  const block=(w,h,d,c,y)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:c,roughness:.45}));m.position.y=y;m.castShadow=true;bobber.add(m);return m;};
  block(.21,.12,.21,'#fff1c8',.075);
  const floatBand=block(.19,.16,.19,'#e65e3d',.21);floatBand.name='Float night band';
  // Match the vermilion pigment, rather than washing it out with amber light.
  floatBand.material.emissive.copy(floatBand.material.color);floatBand.material.emissiveIntensity=0;
  block(.025,.32,.025,'#384942',.42);
  const tip=block(.06,.065,.06,'#ffdd86',.6);tip.material.emissive.set('#ffc46b');tip.material.emissiveIntensity=.65;
  const eyeMaterial=new THREE.MeshStandardMaterial({color:'#b8c6c0',metalness:.6,roughness:.38});
  const eyeGeometry=new THREE.TorusGeometry(.028,.008,5,10);
  for(const [y,z] of [[.31,.105],[-.025,0]]){
    const eye=new THREE.Mesh(eyeGeometry,eyeMaterial);eye.position.set(0,y,z);bobber.add(eye);
  }
  scene.add(bobber);bobber.visible=false;
  bobber.scale.setScalar(1.37);
  const lineGeo=new THREE.BufferGeometry();lineGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(99),3).setUsage(THREE.DynamicDrawUsage));
  const lineOrigin=new THREE.Vector3(),lineEnd=new THREE.Vector3();
  const line=new THREE.Line(lineGeo,new THREE.LineBasicMaterial({color:'#f5e8bb',transparent:true,opacity:.63,depthWrite:false}));line.name='Fishing line';line.frustumCulled=false;line.renderOrder=4;scene.add(line);line.visible=false;
  const fishGeo=new THREE.PlaneGeometry(SHADOW_LENGTH,SHADOW_WIDTH);fishGeo.rotateX(-Math.PI/2);
  const shadowTexture=new THREE.DataTexture(shadowMask(),MASK_WIDTH,MASK_HEIGHT,THREE.RGBAFormat);
  shadowTexture.minFilter=THREE.LinearMipmapLinearFilter;shadowTexture.magFilter=THREE.LinearFilter;
  shadowTexture.generateMipmaps=true;shadowTexture.needsUpdate=true;
  const shadowGeo=new THREE.PlaneGeometry(SHADOW_LENGTH,SHADOW_WIDTH,24,1);shadowGeo.rotateX(-Math.PI/2);
  const shadowPosition=shadowGeo.attributes.position;
  const shadowRest=shadowPosition.array.slice();shadowPosition.setUsage(THREE.DynamicDrawUsage);
  const hookedShadow=new THREE.Mesh(shadowGeo,new THREE.MeshBasicMaterial({
    color:'#102f35',map:shadowTexture,transparent:true,opacity:0,depthWrite:false,
  }));
  hookedShadow.name='Approaching fish shadow';hookedShadow.frustumCulled=false;hookedShadow.visible=false;hookedShadow.renderOrder=3;scene.add(hookedShadow);
  const wakeData=wakeRibbon(),wakeGeo=new THREE.BufferGeometry();
  const wakePosition=new THREE.BufferAttribute(wakeData.positions,3);wakePosition.setUsage(THREE.DynamicDrawUsage);
  wakeGeo.setAttribute('position',wakePosition);
  wakeGeo.setAttribute('color',new THREE.Float32BufferAttribute(wakeData.colors,4));
  wakeGeo.setIndex(wakeData.indices);
  const approachWake=new THREE.Mesh(wakeGeo,new THREE.MeshBasicMaterial({
    color:'#c3e5da',vertexColors:true,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
  }));
  approachWake.name='Approaching fish wake';approachWake.frustumCulled=false;approachWake.visible=false;approachWake.renderOrder=4;scene.add(approachWake);
  const lineCalm=new THREE.Color('#f5e8bb'),lineStrained=new THREE.Color('#e7a17e');
  const fishSeeds=Array.from({length:22},(_,i)=>({x:Math.sin(i*8.74)*37,z:-14+Math.cos(i*3.31)*29,phase:i*2.312,speed:.08+(i%5)*.015}))
    .filter(seed=>ambientRouteClear(shoreMap,seed));
  const fishCount=fishSeeds.length;
  const fishMesh=new THREE.InstancedMesh(fishGeo,new THREE.MeshBasicMaterial({color:'#102f35',map:shadowTexture,side:THREE.DoubleSide,transparent:true,opacity:.18,depthWrite:false,forceSinglePass:true}),Math.max(1,fishCount));fishMesh.count=fishCount;fishMesh.renderOrder=3;fishMesh.frustumCulled=false;fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(fishMesh);
  // The hooked fish can be read through the water during a deep dive.
  // This is distinct from the species-neutral pre-bite approach cue.
  const fightShadow=new THREE.Mesh(fishGeo,new THREE.MeshBasicMaterial({
    color:'#102f35',map:shadowTexture,transparent:true,opacity:0,depthWrite:false,
  }));
  fightShadow.name='Submerged hooked fish';fightShadow.visible=false;
  fightShadow.renderOrder=3;scene.add(fightShadow);
  const glintGeo=new THREE.PlaneGeometry(.18,.022);glintGeo.rotateX(-Math.PI/2);
  const glintCount=42;
  const glints=new THREE.InstancedMesh(glintGeo,new THREE.MeshBasicMaterial({color:'#f8e9b2',transparent:true,opacity:.45,depthWrite:false,blending:THREE.AdditiveBlending}),glintCount);glints.frustumCulled=false;glints.renderOrder=4;glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(glints);
  const glintSeeds=Array.from({length:glintCount},(_,i)=>({x:Math.sin(i*9.72)*55,z:-15+Math.cos(i*5.18)*60,p:i*3.79}));
  const hookedFish=createCatchFish(scene),tackle=createTackleActor(scene),landing=new THREE.Vector3(),flightStart=new THREE.Vector3();
  // Keep the leader and main line; the hook, blade, sinker and bead are
  // separate from the float silhouette and don't need mirror draws.
  const tackleDetails=markReflectionDetail(scene.getObjectByName('Rig hardware'),'tackle-hardware');
  reflectionLayers.culledByCategory['tackle-hardware']=(reflectionLayers.culledByCategory['tackle-hardware']??0)+tackleDetails;
  const leaderStart=new THREE.Vector3(),leaderEnd=new THREE.Vector3(),diagnosticMouth=new THREE.Vector3();
  let anatomy=swimStyle(null);
  let lastAmbient=0,lastBobber=0,fishingTime=0,phase='idle',lastNibble=0,lastMove='',lastTwitchAge=null,releaseAge=10;
  const target=new THREE.Vector3(-4,0,-5),castOrigin=new THREE.Vector3();
  const encounter=createFishApproach(),terrainHeight=groundHeight;
  let approachCue=null;
  return {
    water,bobber,floatBand,target,splash,ripple,fishPlateDiagnostics:hookedFish.plateDiagnostics,
    setReflectionQuality,refreshReflection:()=>cadence.invalidate(),
    reflectionDiagnostics(){return {...reflectionConfig,textureWidth:reflectionTarget.width,
      textureHeight:reflectionTarget.height,updates:reflectionUpdates,skips:reflectionSkips,...reflectionLayers};},
    surfaceDiagnostics(){return {activeWaves,waveLimit:waveLimit(),
      wakePoints:retrieveWake.points.length,wakeTriangles:wakeVerticesUsed/3,peakWakeTriangles,peakActiveWaves,tailPhase,
      seasonWater:seasonUniform.toArray(),tackle:tackle.diagnostics(),
      mouthPosition:phase==='reeling'?hookedFish.mouthWorld(diagnosticMouth)?.toArray()??null:null};},
    approachDiagnostics(){return {mode:approachCue?.mode??null,progress:approachCue?.progress??0,
      distance:approachCue?.distance??null,shadowVisible:hookedShadow.visible,wakeVisible:approachWake.visible,
      shadowOpacity:hookedShadow.visible?hookedShadow.material.opacity:0,wakeOpacity:approachWake.visible?approachWake.material.opacity:0,
      shadowPosition:hookedShadow.visible?hookedShadow.position.toArray():null,
      heading:approachCue?.heading??null,tailBeat:approachCue?.tailBeat??null,tailSwing:approachCue?.tailSwing??0};},
    release(){
      releaseAge=0;splash(landing.x,landing.z,.65);
    },
    setTarget(x,z){target.set(x,0,z);},
    update(t,dt,env,state,rodTip,groundHeight=null,reducedMotion=false,paused=false){
      floatBand.material.emissiveIntensity=floatBandEmissiveIntensity(env.night);
      water.material.uniforms.time.value=t*.27;water.material.uniforms.sunDirection.value.copy(env.sunDirection);water.material.uniforms.sunColor.value.copy(env.sun).multiplyScalar(.48+env.daylight*.52);water.material.uniforms.waterColor.value.copy(env.water);water.material.uniforms.uDaylight.value=env.daylight;
      const seasonal=waterSeason(env.season);
      seasonTarget.set(seasonal.wind,seasonal.clarity,seasonal.plants,seasonal.warmth);
      seasonUniform.lerp(seasonTarget,dt>0?1-Math.exp(-dt*2.2):1);
      if(!paused)fishingTime+=dt*(reducedMotion?.25:1);
      const terrain=groundHeight??terrainHeight;
      const landed=state.phase==='waiting'&&phase!==state.phase;
      const biting=state.phase==='bite'&&phase!==state.phase;
      // Discontinuous phases and rapid float/line motion must not reuse
      // the previous pose. Waiting drift still uses the stationary cadence.
      if(state.phase!==phase||(!paused&&['casting','bite','reeling'].includes(state.phase)))cadence.invalidate();
      if(state.phase!==phase){
        if(state.phase==='casting'){castOrigin.copy(rodTip);flightStart.copy(rodTip);hookedFish.setSpecies(state.fish);anatomy=swimStyle(state.fish?.id);releaseAge=10;lastNibble=0;lastMove='';lastTwitchAge=null;tailPhase=0;peakWakeTriangles=0;peakActiveWaves=0;}
        if(state.phase==='reeling'){
          if(Number.isFinite(state.fishLength))hookedFish.setLength(state.fishLength);
          splash(bobber.position.x,bobber.position.z,reducedMotion?.25:.48);
          retrieveWake.reset();
        }
        if(state.phase==='caught'){landing.copy(bobber.position);splash(landing.x,landing.z,1.05);}
        phase=state.phase;
      }
      if(!paused)releaseAge+=dt;
      const cadence=anatomy.cadence;
      const active=['casting','waiting','bite','reeling'].includes(state.phase);
      bobber.visible=line.visible=active;
      approachCue=encounter.update({phase:state.phase,desired:state.presentation?.progress,dt,target,
        origin:rodTip,groundHeight:groundHeight??terrainHeight,reducedMotion,paused,
        style:state.fish?anatomy:null});
      hookedShadow.visible=Boolean(approachCue&&approachCue.shadow>.005);
      approachWake.visible=Boolean(approachCue&&approachCue.wake>.005);
      if(hookedShadow.visible){
        hookedShadow.position.set(approachCue.x,.025,approachCue.z);
        hookedShadow.rotation.y=approachCue.heading;hookedShadow.scale.setScalar(approachCue.scale);
        hookedShadow.material.opacity=(.29+env.daylight*.18)*approachCue.shadow;
        bendShadow(shadowPosition.array,shadowRest,approachCue.tailBeat,approachCue.tailSwing);
        shadowPosition.needsUpdate=true;
      }
      if(approachWake.visible){
        approachWake.position.set(approachCue.anchorX,.032,approachCue.anchorZ);
        writeWakePositions(wakePosition.array,approachCue.plan,approachCue.distance);
        wakePosition.needsUpdate=true;
        // Moonlit crests retain contrast when the darker shadow is subtle.
        approachWake.material.opacity=(.50-env.daylight*.10)*approachCue.wake;
      }
      if(active){
        const casting=state.phase==='casting', reeling=state.phase==='reeling';
        const motion=reducedMotion?.45:1;
        const oldX=bobber.position.x,oldZ=bobber.position.z;
        const pose=floatMotion(state,fishingTime,reducedMotion);
        const dx=target.x-rodTip.x,dz=target.z-rodTip.z,distance=Math.max(.01,Math.hypot(dx,dz));
        if(casting){
          if(state.phaseTime<.23)flightStart.copy(rodTip);
          const f=THREE.MathUtils.clamp((state.phaseTime-.23)/.78,0,1);
          if(f===1)bobber.position.copy(target);
          else bobber.position.lerpVectors(flightStart,target,f);
          bobber.position.y+=Math.sin(f*Math.PI)*THREE.MathUtils.clamp(distance*.29,2.5,6)+.05;
        }else{
          bobber.position.copy(target);
          bobber.position.y=pose.y;
          const driftX=target.x+(dx*pose.along-dz*pose.across)/distance;
          const driftZ=target.z+(dz*pose.along+dx*pose.across)/distance;
          // Land at the selected point even if the last flight frame was skipped.
          // Idle drift starts on the following frame, not at splashdown.
          if(!landed&&!reeling&&clearWaterPath(terrain,target.x,target.z,driftX,driftZ)){
            bobber.position.x=driftX;bobber.position.z=driftZ;
          }
          if(landed)splash(bobber.position.x,bobber.position.z,reducedMotion?.35:state.activeRig==='bottom'?.82:state.activeRig==='spinner'?.48:.65);
          // Simulation phase/count start the cues; the age comes from the
          // same snapshot as the float motion, not the slowed visual clock.
          if(biting){
            cueRipples(bobber.position.x,bobber.position.z,'bite',state.phaseTime??0,reducedMotion,paused?0:dt);
            lastBobber=fishingTime;
          }
          if(state.phase==='waiting'&&state.nibbleCount!==lastNibble){
            if(state.nibbleCount){
              cueRipples(bobber.position.x,bobber.position.z,'nibble',state.nibbleAge??0,reducedMotion,paused?0:dt);
              lastBobber=fishingTime;
            }
            lastNibble=state.nibbleCount;
          }
          if(state.phase==='waiting'&&state.presentation?.age!=null){
            const age=state.presentation.age;
            if(lastTwitchAge==null||age<lastTwitchAge)ripple(target.x,target.z,state.presentation.result==='clean'?.85:.5,1.2);
            lastTwitchAge=age;
          }
          if(reeling){
            const f=state.progress*Math.min(.86,Math.max(0,1-1.7/distance));
            const reach=Math.min(1.8,distance*.12)*(1-state.progress*.65)*motion;
            const travel=fightTravel(state.fight?.sway??0,anatomy);
            const along=travel.along*reach,across=travel.across*reach;
            const nx=target.x-dx*f+(dx*along-dz*across)/distance,
              nz=target.z-dz*f+(dz*along+dx*across)/distance;
            // Never jump across a piece of bank to reach another wet point.
            const previousWet=waterFootprint(terrain,oldX,oldZ);
            const fromX=previousWet?oldX:target.x,fromZ=previousWet?oldZ:target.z;
            if(clearWaterPath(terrain,fromX,fromZ,nx,nz)){bobber.position.x=nx;bobber.position.z=nz;}
            else if(previousWet){bobber.position.x=oldX;bobber.position.z=oldZ;}
            if(state.fight?.move==='run'&&lastMove!=='run'){const force={dash:.90,dive:.48,shake:1.05}[state.fight.attack]||.75;splash(bobber.position.x,bobber.position.z,force*motion*(state.fight.finalSurge?1.3:1));}
            lastMove=state.fight?.move||'';
          }
        }
        bobber.rotation.z=pose.tilt;
        // Anchor the line object at the live rod tip every frame. Its first
        // vertex stays at local zero, independent of the frozen flight start.
        // The other endpoint is the actual tilted, scaled float eye.
        line.position.copy(rodTip);
        bobber.localToWorld(lineEnd.set(0,.31,.105)).sub(rodTip);
        writeFishingLine(lineGeo.attributes.position.array,lineOrigin,lineEnd,{
          casting,reeling,tension:state.tension,bow:reeling?(state.fight?.sway??0):Math.sin(fishingTime*.75)*motion
        });
        lineGeo.attributes.position.needsUpdate=true;
        line.material.color.lerpColors(lineCalm,lineStrained,reeling?THREE.MathUtils.smoothstep(state.tension,.72,1):0);
        line.material.opacity=reeling?.75+state.tension*.15:.63;
        // A moving float leaves a continuous path, not stamped circles.
        if(!paused&&!casting&&state.phase!=='bite'&&fishingTime-lastBobber>(reeling?(state.rush?.32:.68):1.35)){
          const vx=bobber.position.x-oldX,vz=bobber.position.z-oldZ;
          const moving=reeling&&!reducedMotion&&Math.hypot(vx,vz)>.006;
          if(!moving||state.rush)ripple(bobber.position.x,bobber.position.z,state.phase==='waiting'?.55:state.rush?1.05:.7,1.7,
            moving?-Math.atan2(vz,vx):0,moving?1.65:1);
          lastBobber=fishingTime;
        }
      }
      if(!paused||state.phase!=='reeling'||reducedMotion)retrieveWake.update(bobber.position.x,bobber.position.z,fishingTime,state.phase==='reeling'&&!reducedMotion);
      wakeVerticesUsed=writeRetrieveWake(wakeVertices,wakeColors,retrieveWake.points,fishingTime,clearance,env.daylight);
      retrieveGeometry.setDrawRange(0,wakeVerticesUsed);retrieveMesh.visible=wakeVerticesUsed>0;
      peakWakeTriangles=Math.max(peakWakeTriangles,wakeVerticesUsed/3);
      if(retrieveMesh.visible){retrieveGeometry.attributes.position.needsUpdate=true;retrieveGeometry.attributes.color.needsUpdate=true;}
      // The paintings face left. Local -X is the snout in both the fight and release.
      const homeHeading=Math.atan2(castOrigin.z-target.z,target.x-castOrigin.x);
      fightShadow.visible=false;
      if(state.phase==='reeling'){
        const pose=fightPose(state,fishingTime,cadence,reducedMotion,anatomy);
        tailPhase=advanceTailPhase(tailPhase,pose.rate,paused?0:dt,reducedMotion);
        hookedFish.swim(bobber.position.x,pose.y,bobber.position.z,homeHeading+pose.heading,
          pose.roll,tailPhase,pose.strength,true,pose.pitch);
        const shadowScale=fishModelScale(state.fishLength??state.fish?.length[1]??30)*1.15/SHADOW_LENGTH;
        const submerged=THREE.MathUtils.smoothstep(-pose.y,.03,.38);
        if(submerged>.01&&shoreDistanceAt(shoreMap,bobber.position.x,bobber.position.z)>shadowScale*1.3+.65){
          fightShadow.visible=true;fightShadow.position.set(bobber.position.x,.024,bobber.position.z);
          fightShadow.rotation.y=homeHeading+pose.heading;fightShadow.scale.setScalar(shadowScale);
          fightShadow.material.opacity=submerged*(.22+env.daylight*.22)*(1-(state.fight?.depth??0)*.32);
        }
      }else if(state.phase==='caught'){
        const arc=Math.min(1,state.phaseTime/1.25);
        hookedFish.surfaceTurn(landing.x,landing.z,homeHeading,arc,reducedMotion);
      }else{
        const dist=releaseAge*(reducedMotion?1.1:2.45),outward=homeHeading+Math.PI;
        const x=landing.x-Math.cos(outward)*dist,z=landing.z+Math.sin(outward)*dist;
        const visible=releaseAge<1.3&&clearWaterPath(terrain,landing.x,landing.z,x,z,.12);
        hookedFish.swim(x,.12-releaseAge*.30,z,outward,.16,fishingTime*cadence*3.5,.17*anatomy.sweep,visible);
      }
      // The main line terminates on the top eye; the separate leader
      // begins at the bottom eye and follows the real fish snout when hooked.
      if(active){
        bobber.localToWorld(leaderStart.set(0,-.025,0));
        const rig=state.activeRig??'float';
        const loose=looseLeader(rig,state.phase,state.phaseTime,fishingTime,reducedMotion);
        const attached=state.phase==='reeling'&&hookedFish.mouthWorld(leaderEnd);
        if(!attached){
          const dx=target.x-rodTip.x,dz=target.z-rodTip.z,d=Math.max(.01,Math.hypot(dx,dz));
          leaderEnd.set(leaderStart.x+(dx*loose.along-dz*loose.across)/d,
            leaderStart.y-loose.down,leaderStart.z+(dz*loose.along+dx*loose.across)/d);
        }
        tackle.update(rig,leaderStart,leaderEnd,loose.spin,Boolean(attached));
      }else tackle.hide();
      if(fishCount&&!reducedMotion&&t-lastAmbient>3.1){
        const f=ambientFishPose(fishSeeds[Math.floor((t*.73)%fishCount)],t);
        if(shoreDistanceAt(shoreMap,f.x,f.z)>2)ripple(f.x,f.z,1.1,3.6,f.heading,1.35,true);
        lastAmbient=t;
      }
      for(const r of rings){
        if(!r.mesh.visible)continue;
        r.age+=paused&&!r.ambient?0:dt;const p=r.age/r.life;
        if(p>=1){r.mesh.visible=false;r.waveStrength=0;continue;}
        // Shorten and fade a crest before its footprint reaches the shore.
        // The conservative atlas margin also avoids blinking on voxel banks.
        const limit=Math.max(.20,r.clearance-.55)/r.stretch;
        const envelope=rippleEnvelope(r,r.age,env.daylight,reducedMotion,limit);
        r.mesh.scale.set(envelope.radius*r.stretch,1,envelope.radius);
        r.mesh.material.opacity=envelope.opacity;
        r.radius=envelope.radius;r.waveStrength=envelope.waveStrength;
      }
      let echoes=0;
      for(let i=0;i<drops.length;i++){
        const d=drops[i];
        if(d.active&&!paused){
          d.age+=dt;d.vy-=8*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;
          const wet=shoreDistanceAt(shoreMap,d.x,d.z)>0;
          if(d.y<0&&wet&&d.echo&&echoes<3&&!reducedMotion){
            ripple(d.x,d.z,.27,.65);echoes++;
          }
          if(d.y<0||d.age>d.life||!wet)d.active=false;
        }
        dummy.position.set(d.x,d.active?d.y:-30,d.z);
        dummy.scale.setScalar(d.active?1-d.age/d.life:0);dummy.rotation.set(d.age*2,i,d.age);dummy.updateMatrix();splashMesh.setMatrixAt(i,dummy.matrix);
      }
      splashMesh.instanceMatrix.needsUpdate=true;
      activeWaves=writeWaveSlots(rings,waveCenters,waveAxes,waveLimit());
      if(active)peakActiveWaves=Math.max(peakActiveWaves,activeWaves);
      for(let i=0;i<fishCount;i++){
        const f=ambientFishPose(fishSeeds[i],t),scale=.37+(i%4)*.085;
        dummy.position.set(f.x,.018,f.z);dummy.rotation.set(0,f.heading,0);
        dummy.scale.setScalar(scale);dummy.updateMatrix();fishMesh.setMatrixAt(i,dummy.matrix);
      }
      fishMesh.instanceMatrix.needsUpdate=true;fishMesh.material.opacity=.10+env.daylight*.18;
      for(let i=0;i<glintCount;i++){
        const s=glintSeeds[i],pulse=Math.pow(Math.max(0,Math.sin(t*.8+s.p)),15);
        const wet=shoreDistanceAt(shoreMap,s.x,s.z)>1.4;
        dummy.position.set(s.x,wet?.048:-30,s.z);dummy.rotation.set(0,.25,0);
        dummy.scale.set(wet?1+pulse*2.1:0,1,wet?pulse:0);dummy.updateMatrix();glints.setMatrixAt(i,dummy.matrix);
      }
      glints.instanceMatrix.needsUpdate=true;glints.material.opacity=(.02+env.daylight*.09)*(reducedMotion?.4:1);
    },
  };
}
