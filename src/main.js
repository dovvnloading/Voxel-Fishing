import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createLakeFinish } from './finish.js';
import { buildWorld, prepareWorldGeometry } from './world.js';
import { loadLight,installLight } from './baked-light.js';
import { createShadowCasterController } from './world/shadow-casters.js';
import { loadWorldSurfaces } from './surfaces.js';
import { framingForSpot, framingForPlay } from './composition.js';
import { createFishingCamera, fishingCameraTransition, framingForClose } from './fishing-camera.js';
import { landingView } from './landing.js';
import { createAtmosphere, lightingAt, getPeriod, CLEAR_AIR_DENSITY } from './atmosphere.js';
import { createLake } from './lake.js';
import { withoutFloatBandEmission } from './tackle-actor.js';
import { createFishingGame, speciesPlan } from './fishing.js';
import { parseReviewSeed, createSeededRandom } from './review-seed.js';
import { castZone, DRAGS } from './fight.js';
import { shoreSurvey, TRAILS } from './shore-trails.js';
import { planCastTargets, CAST_RANGES, RIGS } from './angling.js';
import { createFrameClock, advanceFishing } from './timing.js';
import { createFrameIntervals } from './frame-diagnostics.js';
import { createAudio } from './audio.js';
import { scoreId, SCORE_LEVELS } from './soundtrack.js';
import { createUI } from './ui.js';
import { createSpaceInput } from './ui/space-input.js';
import { clientToNdc } from './viewport.js';
import './style.css';
import './interface.css';

const SETTINGS_KEY='stillwater.settings.v1';
const SEASONS=['spring','summer','autumn','winter'];
const presets={dawn:6.5,day:12,golden:17.5,dusk:17.5,night:23};
const sceneViewport=document.getElementById('scene-viewport');
const mobile=matchMedia('(max-width: 720px)').matches;
const diagnostics=new URLSearchParams(location.search).has('diagnostics');
const reviewSeed=parseReviewSeed(location.search);
const reviewStepMode=diagnostics&&reviewSeed!==null&&new URLSearchParams(location.search).has('reviewStep');
let savedSettings={};
try{savedSettings=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}')||{};}catch{}
const environment={hour:savedSettings.autoTime===false&&Number.isFinite(savedSettings.hour)?THREE.MathUtils.clamp(savedSettings.hour,0,23.999):17.5,period:'dusk',season:SEASONS.includes(savedSettings.season)?savedSettings.season:'summer',day:1,autoTime:savedSettings.autoTime!==false,sound:savedSettings.sound!==false,quality:['high','balanced','low'].includes(savedSettings.quality)?savedSettings.quality:(mobile?'balanced':'high'),reducedMotion:typeof savedSettings.reducedMotion==='boolean'?savedSettings.reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,photoMode:false,closeView:false};
environment.music=scoreId(savedSettings.music);
environment.musicLevel=Object.hasOwn(SCORE_LEVELS,savedSettings.musicLevel)?savedSettings.musicLevel:'standard';
const saveSettings=()=>{try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({hour:environment.hour,season:environment.season,autoTime:environment.autoTime,sound:environment.sound,music:environment.music,musicLevel:environment.musicLevel,quality:environment.quality,reducedMotion:environment.reducedMotion}));}catch{}};
const audio=createAudio({enabled:environment.sound,volume:.46,music:environment.music,musicLevel:environment.musicLevel});
let world,lake,renderer,composer,ui,scene,camera,atmosphere,shadowCasters,updateLight;
let castTargets={};
let elapsed=0,visualTime=0,zoom=1,desiredZoom=1,uiAccumulator=0,shadowAccumulator=0,lastPeriod='',running=true;
let updateAir;
let renderedFrames=0,lastUiPhase='',fovGoal=59,framedClose=false;
let fishingCamera=createFishingCamera();
const soundPosition=new THREE.Vector3();
const pointer=new THREE.Vector2(),cameraGoal=new THREE.Vector3(36,32,62),lookGoal=new THREE.Vector3(0,5,-18),cameraBase=cameraGoal.clone(),lookBase=lookGoal.clone();
// Events arrive before the next lake update. Use the last displayed float
// and camera, except splashdown where the landing point is known exactly.
function floatScreenX(type){
  if(!lake||!camera)return 0;
  camera.updateMatrixWorld(true);
  return soundPosition.copy(type==='splash'?lake.target:lake.bobber.position).project(camera).x;
}
const game=createFishingGame({random:reviewSeed===null?Math.random:createSeededRandom(reviewSeed),onEvent(event){
  audio.event(event.type,{...event,screenX:floatScreenX(event.type)});
  if(event.type==='release'&&lake)lake.release(fishingCamera.close&&!environment.reducedMotion,environment.reducedMotion);
  fishingCamera=fishingCameraTransition(fishingCamera,event.type);
  environment.closeView=fishingCamera.close;
  if(event.type==='upgrade')ui?.toast(`${event.name} is ready for the next cast.`);
  if(event.type==='spot')moveToSpot(event.spot);
}});
function wakeAudio(){if(environment.sound)audio.unlock();}
function syncFishingUI(){ui?.update(game.getState(),environment);}
function castDistance(){return lake&&world?Math.hypot(lake.target.x-world.player.position.x,lake.target.z-world.player.position.z):undefined;}
function act(){if(environment.photoMode||ui?.isModalOpen()||!lake)return;wakeAudio();game.action({distance:castDistance()});syncFishingUI();}
function planRange(id){
  if(environment.photoMode||!['idle','escaped'].includes(game.getState().phase)||!castTargets[id]||!lake)return false;
  const t=castTargets[id];
  if(TRAILS[game.getState().rise]?.zone!==id)game.leaveRise();
  lake.setTarget(t.x,t.z);lake.ripple(t.x,t.z,.9,1.6);
  environment.castRange=castZone(castDistance());
  const spot=world.spots.find(item=>item.id===game.getState().spot);
  if(spot)frameSpot(spot);
  syncFishingUI();return true;
}
function selectRig(id){
  if(environment.photoMode)return;
  if(game.setRig(id))syncFishingUI();
}
function fishShore(spot,range){
  const state=game.getState();
  if(environment.photoMode||!['idle','escaped'].includes(state.phase)||!state.unlockedSpots.includes(spot))return false;
  const survey=shoreSurvey(state,spot),follow=range==='rise';
  if(follow&&!survey.ready)return false;
  const zone=follow?survey.trail.zone:range;
  if(!environment.castRangesBySpot?.[spot]?.includes(zone)||!game.setSpot(spot))return false;
  game.leaveRise();
  if(!planRange(zone))return false;
  if(follow){
    const {season,period,rig}=survey.trail;
    if(state.season!==season)setSeason(season);
    setTime(period);
    game.setRig(rig);
    if(!game.followRise(zone))return false;
  }
  syncFishingUI();
  return true;
}
function trackSpecies(id){
  if(environment.photoMode||!game.setTargetFish(id))return false;
  syncFishingUI();return true;
}
function applySpeciesPlan(){
  const state=game.getState();
  if(environment.photoMode||!world||!lake||!['idle','escaped'].includes(state.phase))return false;
  const plan=speciesPlan({...state,zone:castZone(castDistance())},environment.castRangesBySpot);
  if(!plan||plan.chance<=0)return false;
  const moving=plan.spot!==state.spot;
  // Preflight travel and aim before mutating settings. The same static terrain
  // and preset search are used by moveToSpot and the planner.
  if((moving||plan.zone!==castZone(castDistance()))&&
      (!plan.zone||!environment.castRangesBySpot?.[plan.spot]?.includes(plan.zone)))return false;
  if(moving&&!game.setSpot(plan.spot))return false;
  if(plan.zone!==castZone(castDistance())&&!planRange(plan.zone))return false;
  if(plan.rig!==state.rig&&!game.setRig(plan.rig))return false;
  if(plan.season!==state.season)setSeason(plan.season);
  // Freeze the advertised light for the next cast, even when the period is
  // already correct but automatic time is running.
  if(plan.period!==state.period||environment.autoTime)setTime(plan.period);
  syncFishingUI();
  return true;
}
function syncFishingPeriod(){
  const p=getPeriod(environment.hour);environment.period=p==='golden'?'dusk':p;
  if(lastPeriod!==environment.period){game.setEnvironment({period:environment.period});lastPeriod=environment.period;}
}
function reelStart(){if(environment.photoMode||ui?.isModalOpen())return;wakeAudio();game.setReeling(true);syncFishingUI();}
function reelEnd(){game.setReeling(false);syncFishingUI();}
function changeDrag(id){
  if(environment.photoMode||ui?.isModalOpen()||!game.setDrag(id))return;
  syncFishingUI();
}
function cancelFishing(){if(environment.photoMode)return;game.cancelCast();syncFishingUI();}
function setSeason(season){if(!SEASONS.includes(season))return;environment.season=season;world?.setSeason(season);if(renderer?.shadowMap.enabled)renderer.shadowMap.needsUpdate=true;game.setEnvironment({season});saveSettings();}
function setTime(period){if(presets[period]===undefined)return;environment.hour=presets[period];environment.autoTime=false;syncFishingPeriod();if(renderer?.shadowMap.enabled)renderer.shadowMap.needsUpdate=true;saveSettings();}
function toggleCloseView(){
  if(environment.photoMode||ui?.isModalOpen()||!world||!lake)return;
  lake.stopFollowing();
  const state=game.getState();
  fishingCamera=fishingCameraTransition(fishingCamera,'toggle',state.phase);
  environment.closeView=fishingCamera.close;
  const spot=world.spots.find(s=>s.id===state.spot);
  if(spot)frameSpot(spot,state);
  syncFishingUI();
}
function setPhoto(enabled){
  const next=enabled??!environment.photoMode;
  if(next===environment.photoMode)return;
  environment.photoMode=next;
  game.setReeling(false);
  ui?.setPhotoMode(next);
  zoom=desiredZoom=1;
  resize();
  syncFishingUI();
}
function moveToSpot(id){
  if(!world)return;const aliases={pines:'pine',moonfall:'moon'};const spot=world.spots.find(s=>s.id===id)||world.spots.find(s=>s.id===aliases[id])||world.spots[0];
  world.movePlayer(spot.id);
  if(shadowCasters?.setView(environment.quality,spot.position))renderer.shadowMap.needsUpdate=true;
  castTargets=planCastTargets(spot,world.groundHeight);
  const authoredRange=castZone(Math.hypot(spot.cast.x-spot.position.x,spot.cast.z-spot.position.z));
  const target=castTargets[authoredRange]||castTargets.mid||Object.values(castTargets)[0]||spot.cast;
  lake.setTarget(target.x,target.z);environment.castRange=castZone(castDistance());environment.castRanges=Object.keys(castTargets);
  frameSpot(spot);desiredZoom=1;syncFishingUI();
}
ui=createUI({onAction:act,onRange:planRange,onRig:selectRig,onTrackSpecies:trackSpecies,onApplySpeciesPlan:applySpeciesPlan,onCancel:cancelFishing,onReelStart:reelStart,onReelEnd:reelEnd,onKeep:()=>{game.keepCatch();syncFishingUI();},onRelease:()=>{game.releaseCatch();syncFishingUI();},onSeason:setSeason,onTime:setTime,onAutoTime:value=>{environment.autoTime=Boolean(value);saveSettings();},onSpot:id=>{if(!game.setSpot(id))ui.toast('Finish this cast before finding another spot.');},onUpgrade:id=>{if(!game.purchase(id))ui.toast('A few more catches will get you there.');},
  onDrag:changeDrag,onFishShore:fishShore,onLeaveRise:()=>{game.leaveRise();syncFishingUI();},
  onPanelOpen:name=>{wakeAudio();if(name==='journal'||name==='fieldwork'||name==='gear') audio.event(name==='gear'?'tackle':'journal');},
  onMusic:id=>{environment.music=scoreId(id);audio.setMusic(environment.music);wakeAudio();saveSettings();},
  onMusicLevel:value=>{if(Object.hasOwn(SCORE_LEVELS,value)){environment.musicLevel=value;audio.setMusicLevel(value);wakeAudio();saveSettings();}},
  onSound:value=>{environment.sound=typeof value==='boolean'?value:!environment.sound;audio.setEnabled(environment.sound);if(environment.sound)audio.unlock();saveSettings();},onQuality:quality=>{environment.quality=quality;applyQuality();saveSettings();},onMotion:value=>{environment.reducedMotion=Boolean(value);saveSettings();},onPhoto:value=>setPhoto(value),onCloseView:toggleCloseView});
ui.setLoading(12,'Finding a quiet place…');ui.update(game.getState(),environment);
function applyQuality(){
  if(!renderer)return;const quality=environment.quality;
  world?.setQuality(quality);
  if(world)shadowCasters?.setView(quality,world.player.position);
  renderer.setPixelRatio(Math.min(devicePixelRatio,quality==='high'?1.75:quality==='low'?1:1.25));renderer.shadowMap.enabled=!updateLight&&quality!=='low';renderer.shadowMap.needsUpdate=renderer.shadowMap.enabled;if(lake)lake.water.userData.reflectionInterval=quality==='low'?4:2;
  if(atmosphere){atmosphere.setQuality(quality);const size=quality==='high'?2048:1024;if(atmosphere.sun.shadow.mapSize.x!==size){atmosphere.sun.shadow.mapSize.setScalar(size);atmosphere.sun.shadow.map?.dispose();atmosphere.sun.shadow.map=null;}atmosphere.sun.shadow.needsUpdate=true;}resize();
}
function frameSpot(spot,state=game.getState()){
  const w=Math.max(1,sceneViewport.clientWidth),h=Math.max(1,sceneViewport.clientHeight);
  const cast=lake?.target||spot.cast;
  const showcase=lake&&((state.phase==='caught'&&environment.closeView)||(!environment.reducedMotion&&lake.followingRelease));
  framedClose=!environment.photoMode&&(environment.closeView||showcase);
  // The bobber retains its final position when the landed fish is shown.
  const focus=lake&&['reeling','caught'].includes(state.phase)?lake.bobber.position:cast;
  const view=environment.photoMode?framingForSpot(spot,w,h):showcase
    ?landingView(lake.landingFocus,lake.landingHeading,lake.landingLength,w,h):framedClose
    ?framingForClose(spot,w,h,cast,focus,state.phase==='casting')
    :framingForPlay(spot,w,h,cast);
  cameraGoal.fromArray(view.position);lookGoal.fromArray(view.target);
  fovGoal=view.fov;
}
function resize(){
  if(!renderer||!camera)return;
  const w=sceneViewport.clientWidth,h=sceneViewport.clientHeight;
  if(!w||!h)return;
  const spot=world?.spots.find(s=>s.id===game.getState().spot);
  const wasClose=framedClose;
  if(spot){
    frameSpot(spot);
    // Retain the existing immediate layout correction in wide/scenic mode
    // and for reduced motion. A close-up transition must survive the fight
    // deck or catch receipt resizing the canvas.
    if(environment.reducedMotion||(!framedClose&&!wasClose&&camera.fov>=58)){
      cameraBase.copy(cameraGoal);lookBase.copy(lookGoal);
      camera.position.copy(cameraBase).sub(lookBase).multiplyScalar(zoom).add(lookBase);
      camera.lookAt(lookBase);camera.fov=fovGoal;
    }
  }
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // CSS owns the scene rectangle; Three.js owns only the drawing buffer.
  renderer.setSize(w,h,false);
  composer?.setPixelRatio(renderer.getPixelRatio());
  composer?.setSize(w,h);
}
// Only installed in diagnostics mode. Water's reflection is a nested
// renderer.render(scene, mirrorCamera) inside the main scene render.
function installRenderDiagnostics(){
  const info=renderer.info;
  const render=renderer.render,renderFrame=composer.render;
  let main=null,reflection=null,lastReflection=null,renderingMain=false;
  // Accumulate the whole composer frame (reflection, scene and postprocessing)
  // instead of reporting only the last renderer.render() call.
  info.autoReset=false;
  renderer.render=function(renderScene,renderCamera){
    if(renderScene!==scene)return render.call(this,renderScene,renderCamera);
    if(renderingMain){
      const start=performance.now();
      try{return render.call(this,renderScene,renderCamera);}
      finally{reflection=(reflection??0)+(performance.now()-start);}
    }
    if(renderCamera!==camera)return render.call(this,renderScene,renderCamera);
    renderingMain=true;
    const start=performance.now();
    try{return render.call(this,renderScene,renderCamera);}
    finally{
      // CPU wall time, exclusive of the nested reflection render call.
      main=Math.max(0,performance.now()-start-(reflection??0));
      renderingMain=false;
    }
  };
  composer.render=function(...args){
    info.reset();
    main=reflection=null;
    const result=renderFrame.apply(this,args);
    if(reflection!==null)lastReflection=reflection;
    return result;
  };
  return ()=>({
    // null means the reflection did not render this frame. Retain the latest
    // actual reflection measurement even when quality throttles the pass.
    renderPassMs:{main,reflection,lastReflection},
    rendererInfo:{calls:info.render.calls,triangles:info.render.triangles,
      geometries:info.memory.geometries,textures:info.memory.textures},
  });
}

// Diagnostics only: compare two renders of the very same simulation/camera
// state. Force both mirror passes to refresh, and leave the enabled frame on
// screen. Read the drawing buffer synchronously before the browser clears it.
function captureNightFloat(){
  const canvas=renderer.domElement,{width,height}=canvas;
  const material=lake.floatBand.material;
  if(game.getState().phase!=='waiting'||!lake.bobber.visible||material.emissiveIntensity<=0)return null;
  camera.updateMatrixWorld(true);
  const bounds=object=>{
    const {min,max}=new THREE.Box3().setFromObject(object);
    const xs=[],ys=[];
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
      const p=new THREE.Vector3(x,y,z).project(camera);
      xs.push((p.x+1)*width*.5);ys.push((1-p.y)*height*.5);
    }
    return {left:Math.floor(Math.min(...xs)),top:Math.floor(Math.min(...ys)),
      right:Math.ceil(Math.max(...xs)),bottom:Math.ceil(Math.max(...ys))};
  };
  const bandBounds=bounds(lake.floatBand),floatBounds=bounds(lake.bobber);
  const interval=lake.water.userData.reflectionInterval;
  lake.water.userData.reflectionInterval=1;
  try{
    const disabled=withoutFloatBandEmission(material,()=>{
      composer.render(0);
      return canvas.toDataURL('image/png');
    });
    composer.render(0);
    return {enabled:canvas.toDataURL('image/png'),disabled,width,height,bandBounds,floatBounds};
  }finally{lake.water.userData.reflectionInterval=interval;}
}

async function boot(){
  try{
    const canvas=document.getElementById('world');
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
    scene=new THREE.Scene();scene.fog=new THREE.FogExp2('#66869c',CLEAR_AIR_DENSITY);
    camera=new THREE.PerspectiveCamera(45,Math.max(1,sceneViewport.clientWidth)/Math.max(1,sceneViewport.clientHeight),1,1000);camera.position.copy(cameraBase);camera.lookAt(lookBase);atmosphere=createAtmosphere(scene);
    const surfacesReady=loadWorldSurfaces(renderer);
    const lightReady=loadLight(renderer);
    composer=new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene,camera));
    const grading=createLakeFinish(composer,camera,atmosphere.sky.material.uniforms.uQuality);
    updateAir=grading.setAir;
    // Warm the sky while textures download and the CPU builds the bank.
    // Match the offscreen target of RenderPass so the program is reusable.
    renderer.setRenderTarget(composer.readBuffer);
    renderer.compile(atmosphere.sky,camera,scene);
    renderer.setRenderTarget(null);
    ui.setLoading(32,'Letting the light in…');await new Promise(requestAnimationFrame);
    const ridgeData=prepareWorldGeometry();
    const surfaces=await surfacesReady;
    if(diagnostics)performance.mark('lake-surfaces-ready');
    world=buildWorld(scene,surfaces,ridgeData,environment.season);
    const baked=await lightReady;
    if(!baked)shadowCasters=createShadowCasterController(world.group);
    environment.castRangesBySpot=Object.fromEntries(world.spots.map(spot=>[spot.id,Object.keys(planCastTargets(spot,world.groundHeight))]));
    if(diagnostics)performance.mark('landscape-ready');
    ui.setLoading(64,'Waking the lake…');lake=createLake(scene,mobile,world.groundHeight);
    if(baked){
      updateLight=installLight(baked,world,lake.water,grading);
      atmosphere.sun.castShadow=false;
    }
    world.setWaterlineLevel(lake.water.position.y);
    moveToSpot(game.getState().spot);cameraBase.copy(cameraGoal);lookBase.copy(lookGoal);
    composer.addPass(grading);composer.addPass(new OutputPass());applyQuality();game.setEnvironment({season:environment.season});syncFishingPeriod();
    const light=lightingAt(environment.hour,environment.season);atmosphere.update(0,0,light);world.update(0,0,light);updateLight?.(environment.hour);lake.update(0,0,light,game.getState(),world.rodTip);
    // The first rendered frame must use the actual selected spot camera.
    cameraBase.copy(cameraGoal);lookBase.copy(lookGoal);
    camera.fov=fovGoal;camera.updateProjectionMatrix();
    camera.position.copy(cameraBase);camera.lookAt(lookBase);camera.updateMatrixWorld(true);
    grading.setAir(light,visualTime);
    const estimateGpuMemory=diagnostics?(await import('./gpu-memory.js')).estimateGpuMemory:null;
    const frameIntervals=diagnostics?createFrameIntervals():null;
    const review=reviewStepMode?await import('./review-plateau.js'):null;
    const geometryAudit=review?.createGeometryAudit(renderer,scene);
    const sceneSpot=()=>world.spots.find(({position})=>Math.abs(position.x-world.player.position.x)<.001&&Math.abs(position.z-world.player.position.z)<.001)?.id??null;
    const renderDiagnostics=diagnostics?installRenderDiagnostics():null;
    if(diagnostics)Object.defineProperty(window,'stillwaterDiagnostics',{configurable:true,value:()=>({
      seed:reviewSeed,
      renderedFrames,quality:environment.quality,season:environment.season,hour:environment.hour,
      spot:game.getState().spot,sceneSpot:sceneSpot(),phase:game.getState().phase,photoMode:environment.photoMode,closeView:environment.closeView,cameraFov:camera.fov,
      fishing:game.getState(),
      approach:lake.approachDiagnostics(),surface:lake.surfaceDiagnostics(),
      reducedMotion:environment.reducedMotion,
      contextLost:renderer.getContext().isContextLost(),
      camera:camera.position.toArray(),target:lookBase.toArray(),
      viewport:[sceneViewport.clientWidth,sceneViewport.clientHeight],cameraAspect:camera.aspect,
      holding:game.getState().holding,progress:game.getState().progress,tension:game.getState().tension,
      totalCatches:game.getState().totalCatches,castTarget:lake.target.toArray(),
      anglerFeet:world.player.position.clone().project(camera).toArray(),
      anglerHead:world.player.position.clone().add(new THREE.Vector3(0,2.45,0)).project(camera).toArray(),
      floatScreen:(environment.closeView&&!environment.photoMode&&['reeling','caught'].includes(game.getState().phase)?lake.bobber.position:lake.target).clone().add(new THREE.Vector3(0,.4,0)).project(camera).toArray(),
      cameraRemaining:cameraBase.distanceTo(cameraGoal)+lookBase.distanceTo(lookGoal),
      reflectionInterval:lake.water.userData.reflectionInterval,
      frameTimeMs:frameIntervals.snapshot(),...renderDiagnostics(),
      gpuMemory:estimateGpuMemory(scene,composer,lake.water),
      shadowMap:renderer.shadowMap.enabled,bakedLighting:!!updateLight,
      skyDetail:atmosphere.sky.material.uniforms.uQuality.value,
      programs:renderer.info.programs?.length??0,
      textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,
      sceneryTriangles:world.group.children.reduce((sum,mesh)=>{
        if(!mesh.isMesh||!mesh.visible||!mesh.geometry)return sum;
        mesh.traverseVisible(part=>{
          if(!part.isMesh||!part.geometry)return;
          const count=part.geometry.index?.count??part.geometry.attributes.position.count;
          sum+=count/3*(part.isInstancedMesh?part.count:1);
        });
        return sum;
      },0),
    })});
    if(diagnostics)Object.defineProperty(window,'stillwaterNightFloatCapture',{configurable:true,value:captureNightFloat});
    if(diagnostics)performance.mark('lake-ready-to-render');
    ui.setLoading(90,'Your spot is ready.');
    renderer.setRenderTarget(composer.readBuffer);
    const programsReady=renderer.compileAsync(scene,camera);
    renderer.setRenderTarget(null);
    await programsReady;
    composer.render();renderedFrames++;
    if(diagnostics)performance.mark('lake-first-render');
    ui.prefetchPanels();
    await new Promise(requestAnimationFrame);ui.hideLoading();setupInput(canvas);audio.preload();
    const initialTime=performance.now(),frameClock=createFrameClock();
    frameClock.sample(initialTime,!document.hidden);
    document.addEventListener('visibilitychange',()=>frameClock.reset());
    if(review){
      // Only the seeded plateau review opts out of the wall-clock animation
      // loop. Public DOM input still drives the real game; no state injection.
      const size=new THREE.Vector2();
      const draw=()=>{
        renderer.getSize(size);
        if(size.x!==sceneViewport.clientWidth||size.y!==sceneViewport.clientHeight)resize();
        composer.render();renderedFrames++;
      };
      Object.defineProperties(window,{
        stillwaterReviewStep:{configurable:true,value:options=>review.stepReview({tick,draw,phase:()=>game.getState().phase},options)},
        stillwaterReviewState:{configurable:true,value:()=>{
          const fishing=game.getState();
          return {seed:reviewSeed,spot:fishing.spot,sceneSpot:sceneSpot(),phase:fishing.phase,fishing,
            renderedFrames,quality:environment.quality,reducedMotion:environment.reducedMotion,
            closeView:environment.closeView,contextLost:renderer.getContext().isContextLost(),
            cameraRemaining:cameraBase.distanceTo(cameraGoal)+lookBase.distanceTo(lookGoal),
            castTarget:lake.target.toArray(),plate:lake.fishPlateDiagnostics()};
        }},
        stillwaterGeometryAudit:{configurable:true,value:geometryAudit}
      });
    }else if(diagnostics){
      let sampleStart=initialTime,frames=0,renderMilliseconds=0,maxFrame=0;
      document.addEventListener('visibilitychange',()=>frameIntervals.breakInterval());
      renderer.setAnimationLoop(now=>{
        const visible=running&&!document.hidden,dt=frameClock.sample(now,visible);
        if(!visible){frameIntervals.breakInterval();return;}
        const interval=frameIntervals.sample(now);
        const renderStart=performance.now();tick(dt);
        frames++;renderMilliseconds+=performance.now()-renderStart;maxFrame=Math.max(maxFrame,interval??0);
        if(now-sampleStart>5000){
          console.info('Stillwater performance',JSON.stringify({fps:+(frames*1000/(now-sampleStart)).toFixed(1),cpuMs:+(renderMilliseconds/frames).toFixed(1),maxFrameMs:Math.round(maxFrame),quality:environment.quality,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}));
          sampleStart=now;frames=0;renderMilliseconds=0;maxFrame=0;
        }
      });
    }else{
      // No extra clocks, samples, wrappers or renderer.info changes in play.
      renderer.setAnimationLoop(now=>{
        const visible=running&&!document.hidden,dt=frameClock.sample(now,visible);
        if(visible)tick(dt);
      });
    }
  }catch(error){console.error('Stillwater could not initialize',error);ui.hideLoading();const message=document.createElement('section');message.className='render-error';message.setAttribute('role','alert');message.innerHTML='<h1>A little trouble reaching the lake.</h1><p>Stillwater needs WebGL 2. Try a current browser with hardware acceleration enabled.</p><button type="button">Try again</button>';message.querySelector('button').addEventListener('click',()=>location.reload());document.body.append(message);}
}
function tick(dt,render=true){
  elapsed+=dt;const paused=ui.isModalOpen()||environment.photoMode;
  if(!paused){advanceFishing(game,dt);if(environment.autoTime){environment.hour+=dt*24/1080;if(environment.hour>=24){environment.hour-=24;environment.day++;if(environment.day%3===0)setSeason(SEASONS[(SEASONS.indexOf(environment.season)+1)%4]);}}}
  syncFishingPeriod();
  visualTime+=dt*(environment.reducedMotion?.25:1);
  const light=lightingAt(environment.hour,environment.season),state=game.getState();
  atmosphere.update(visualTime,dt,light);world.update(visualTime,dt,light,state,lake.target,environment.reducedMotion,paused);updateLight?.(environment.hour);lake.update(visualTime,dt,light,state,world.rodTip,world.groundHeight,environment.reducedMotion,paused);
  world.setWaterlineLevel(lake.water.position.y);
  audio.setEnvironment({night:light.night,wind:light.wind,spot:state.spot,season:light.season});
  audio.update(elapsed);if(state.holding && !paused)audio.event('reel',state);
  if(!environment.photoMode&&(environment.closeView||framedClose||lake.followingRelease)){
    const spot=world.spots.find(s=>s.id===state.spot);
    if(spot)frameSpot(spot,state);
  }
  const blend=environment.reducedMotion?1:1-Math.exp(-dt*2.4);cameraBase.lerp(cameraGoal,blend);lookBase.lerp(lookGoal,blend);zoom=THREE.MathUtils.lerp(zoom,desiredZoom,blend);
  const fov=Math.abs(camera.fov-fovGoal)<.01?fovGoal:THREE.MathUtils.lerp(camera.fov,fovGoal,blend);
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  camera.position.copy(cameraBase).sub(lookBase).multiplyScalar(zoom).add(lookBase);
  if(!environment.reducedMotion&&!framedClose){camera.position.x+=pointer.x*.48;camera.position.y+=pointer.y*.22;}
  camera.lookAt(lookBase);renderer.toneMappingExposure=1.04+light.night*.04;
  if(renderer.shadowMap.enabled){
    shadowAccumulator+=dt;
    if(shadowAccumulator>.4){renderer.shadowMap.needsUpdate=true;shadowAccumulator=0;}
  }
  updateAir(light,visualTime);
  if(render){composer.render();renderedFrames++;}
  uiAccumulator+=dt;if(uiAccumulator>.08||state.phase!==lastUiPhase){ui.update(state,environment);uiAccumulator=0;lastUiPhase=state.phase;}
}
function setupInput(canvas){
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),intersection=new THREE.Vector3();
  const localPointer=event=>clientToNdc(event.clientX,event.clientY,canvas.getBoundingClientRect());
  canvas.addEventListener('pointermove',event=>{const {x,y}=localPointer(event);pointer.set(x,y);});
  canvas.addEventListener('pointerleave',()=>pointer.set(0,0));
  canvas.addEventListener('pointerdown',event=>{
    if(ui.isModalOpen()||environment.photoMode||event.button!==0||event.isPrimary===false)return;canvas.setPointerCapture(event.pointerId);
    const s=game.getState();
    if(s.phase==='idle'||s.phase==='escaped'){
      const {x,y}=localPointer(event);
      ray.setFromCamera(new THREE.Vector2(x,y),camera);
      if(ray.ray.intersectPlane(plane,intersection)&&intersection.distanceTo(world.player.position)<26&&intersection.distanceTo(world.player.position)>4&&world.groundHeight(intersection.x,intersection.z)<0){
        if(castZone(Math.hypot(intersection.x-world.player.position.x,intersection.z-world.player.position.z))!==TRAILS[s.rise]?.zone)game.leaveRise();
        lake.setTarget(intersection.x,intersection.z);
        environment.castRange=castZone(castDistance());
        const spot=world.spots.find(item=>item.id===s.spot);
        if(spot)frameSpot(spot);
        act();
      }else{
        ui.hint('Choose nearby water, or use Cast line.');
      }
    }else if(s.phase==='bite'||s.phase==='reeling')reelStart();else if(s.phase==='waiting'&&s.activeRig==='spinner')act();
  });
  canvas.addEventListener('pointerup',reelEnd);canvas.addEventListener('pointercancel',reelEnd);canvas.addEventListener('lostpointercapture',reelEnd);
  const minZoom=()=>environment.photoMode ? .72 : .88;
  canvas.addEventListener('wheel',event=>{event.preventDefault();desiredZoom=THREE.MathUtils.clamp(desiredZoom+event.deltaY*.00035,minZoom(),1.3);},{passive:false});
  const space=createSpaceInput({getPhase:()=>game.getState().phase,isModalOpen:()=>ui.isModalOpen(),isPhotoMode:()=>environment.photoMode,act,reelStart,reelEnd});
  window.addEventListener('keydown',event=>{
    if(event.code==='Space'){
      const target=event.target;
      const button=target instanceof Element?target.closest('button'):null;
      const nativeControl=(target instanceof Element&&target.matches('input,select,textarea'))||
        (!!button&&button.id!=='action-button');
      space.keydown(event,nativeControl);
      return;
    }
    if(event.target instanceof Element&&event.target.matches('input,select,textarea'))return;
    if(event.code==='Escape'&&environment.photoMode){setPhoto(false);return;}
    if(ui.isModalOpen())return;
    if(event.code==='Escape'&&!event.repeat){cancelFishing();return;}
    if(event.code==='KeyC'&&!event.repeat){event.preventDefault();toggleCloseView();return;}
    if(!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&['Digit1','Digit2','Digit3'].includes(event.code)){
      const index=Number(event.code.at(-1))-1;
      const phase=game.getState().phase;
      if(phase==='reeling'){event.preventDefault();changeDrag(DRAGS[index].id);}
      else if(['idle','escaped'].includes(phase)){event.preventDefault();planRange(CAST_RANGES[index]);}
      return;
    }
    if(!event.repeat&&event.code==='KeyR'&&['idle','escaped'].includes(game.getState().phase)){
      const s=game.getState();if(s.rigUnlocked){event.preventDefault();selectRig(RIGS[(RIGS.findIndex(r=>r.id===s.rig)+1)%RIGS.length].id);}return;
    }
    if(!event.repeat&&['KeyJ','KeyF','KeyG','KeyT'].includes(event.code)){ui.openPanel({KeyJ:'journal',KeyF:'fieldwork',KeyG:'gear',KeyT:'environment'}[event.code]);return;}
    if(event.code==='KeyP'&&!event.repeat)setPhoto();
    if(event.code==='KeyM'&&!event.repeat){environment.sound=!environment.sound;audio.setEnabled(environment.sound);wakeAudio();saveSettings();}
    if(event.code==='Equal')desiredZoom=Math.max(minZoom(),desiredZoom-.08);
    if(event.code==='Minus')desiredZoom=Math.min(1.3,desiredZoom+.08);
  });
  window.addEventListener('keyup',space.keyup);
  window.addEventListener('blur',space.reset);
  document.addEventListener('visibilitychange',()=>space.reset());
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();running=false;ui.toast('The lake is taking a breath. Restoring the scene…');});
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  // Desk, dialog and scenic-mode changes can resize the actual canvas independently of the window.
  new ResizeObserver(resize).observe(sceneViewport);
  window.addEventListener('resize',resize);
}
boot();
