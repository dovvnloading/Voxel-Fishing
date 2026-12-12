import * as THREE from 'three';
import { SCENE_SPOTS } from './composition.js';
import { castPoseEnvelope } from './tackle-actor.js';
import { CAST_DURATION } from './fishing.js';
import { reelSpeed } from './fight.js';
import { buildRidgeData, createMountainBackdrop, RIDGES } from './landscape.js';
import { prepareConifers } from './forest.js';
import { buildAlderSpray } from './broadleaf.js';
import { addPivots, applyBreeze } from './world/motion.js';
import { applyRakingSun, applySpruceLight, cladTimber, applyWaterline, createWaterlineState, applyFaceSnow, createFaceSnowState } from './surfaces.js';
import { createShoreDetail } from './shore-detail.js';
import { addLoons } from './world/loons.js';
import { dressAngler } from './world/angler.js';
import { buildDocks } from './world/docks.js';
import { buildLakeside, createLampHalos } from './world/lakeside.js';
import { buildCabin } from './world/cabin.js';
import { createStructureProps, buildPierProps, buildBoat } from './world/props.js';
import { rand, buildTerrain, buildRockPoint } from './world/terrain.js';
import { placeForest, placeLowVegetation } from './world/placement.js';

// The lake is deliberately built as a place, rather than a floating diorama.
// All of the little blocks below share a small set of instanced draw calls.
export function prepareWorldGeometry() {
  prepareConifers();
  return RIDGES.map(buildRidgeData);
}

export function buildWorld(scene,surfaces,ridgeData,initialSeason='summer') {
  const group = new THREE.Group();
  group.name = 'Stillwater landscape';
  scene.add(group);

  const materials = {};
  const batches = new Map();
  const waterline=createWaterlineState(initialSeason);
  const faceSnow=createFaceSnowState(initialSeason,waterline.uniforms.waterlineLevel);
  const makeMat = (key, color, extra = {}) => {
    materials[key] = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, ...extra });
    batches.set(key, []);
  };
  makeMat('earth', '#786850');
  makeMat('shore', '#a59a78');
  makeMat('grass', '#6c925b');
  makeMat('grassLight', '#8baf70');
  makeMat('moss', '#7d932c');
  makeMat('stone', '#8b9896');
  makeMat('stoneDark', '#627879');
  makeMat('snow', '#e8ede6');
  makeMat('bark', '#665142');
  makeMat('pine', '#37716a');
  makeMat('pineLight', '#50836a');
  makeMat('pineDark', '#2d605e');
  makeMat('leaf', '#829f54');
  makeMat('leafLight', '#a1b66a');
  makeMat('twig', '#615444');
  makeMat('wood', '#a67a52');
  makeMat('woodLight', '#bf9464');
  makeMat('woodDark', '#6e5544');
  makeMat('roof', '#576d66');
  makeMat('metal', '#344b4c', { roughness: 0.55, metalness: 0.4 });
  makeMat('flower', '#ead8b1');
  makeMat('petal', '#d8aba7');
  makeMat('reed', '#8f9863');
  makeMat('lily', '#578234');
  makeMat('window', '#ffbd65', { emissive: '#ff7611', emissiveIntensity: 1.2, roughness: 0.5 });
  makeMat('cord','#efb76b');
  makeMat('brass','#ffb54d',{roughness:.36,metalness:.38});
  makeMat('enamel','#fff1cb');
  makeMat('aspen','#ffac1d',{emissive:'#a43c03',emissiveIntensity:.17});
  makeMat('spruce','#385b44');
  makeMat('foxglove','#cb75ee');
  makeMat('lantern', '#ffdda0', { emissive: '#ff992a', emissiveIntensity: 2.2, roughness: 0.4 });
  for (const [key,tint] of Object.entries({wood:'#e4d1ab',woodLight:'#fff0cc',woodDark:'#a58c71',bark:'#8e816c'})) {
    cladTimber(materials[key],surfaces,tint);
  }
  if (surfaces.schist) {
    for (const [key,tint] of Object.entries({stone:'#d1cebd',stoneDark:'#a1aaa0',roof:'#76867c'})) {
      const mat=materials[key];
      mat.map=surfaces.schist;mat.color.set(tint);
      mat.normalMap=surfaces['schist-normal'];mat.normalScale.setScalar(.38);
    }
  }

  const rakingSun={value:0},spraySun={value:new THREE.Vector3()};
  applySpruceLight(materials.spruce,spraySun,rakingSun);
  for(const key of ['spruce','aspen','grass','grassLight','lily','moss']){
    applyRakingSun(materials[key],rakingSun,true,key==='aspen' ? .57 : key==='spruce' ? .06 : .41);
  }
  for(const key of ['cord','reed','wood','woodDark','woodLight','roof','stone','stoneDark']){
    applyRakingSun(materials[key],rakingSun,false,key.startsWith('stone') ? .49 : .26);
  }
  const breeze={value:0};
  const windDepth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  applyBreeze(windDepth,breeze);
  for(const name of ['stone','stoneDark'])applyWaterline(materials[name],waterline);
  applyWaterline(materials.woodDark,waterline,true);

  // Separate distant crowns from the shadow-casting foreground batches.
  // Distant foliage uses a lower-albedo version of the same seasonal palette.
  const farKeys = {};
  for (const key of ['pine','pineLight','pineDark','bark','twig','snow','leaf','leafLight']) {
    const far = 'far_' + key;
    farKeys[key] = far;
    materials[far] = materials[key].clone();
    batches.set(far, []);
  }

  // Snow settles on exposed stone, logs, deck planks, posts and slate
  // edges without changing the existing roof/drift geometry or draw calls.
  for(const key of ['stone','stoneDark','roof'])applyFaceSnow(materials[key],faceSnow);
  // Leave some cedar grain visible, especially in the walked dock strip.
  for(const key of ['wood','woodLight','woodDark','bark','far_bark'])
    applyFaceSnow(materials[key],faceSnow,.85);

  function box(key, x, y, z, sx, sy, sz, variation = 1, ry = 0, tilt = 0, waterlinePost = false, tipExposure = 0, root) {
    batches.get(key).push({ x, y, z, sx, sy, sz, variation, ry, tilt, waterlinePost, tipExposure, root });
  }

  const { groundHeight, land, bankCells, bankStep, bank } = buildTerrain(group,box,surfaces,initialSeason,waterline,breeze);
  const forest = placeForest(group,surfaces,box,farKeys,groundHeight,land,bankStep);
  const mountains = createMountainBackdrop(group,surfaces,ridgeData);

  buildRockPoint(box);

  const { rope, lantern, lanterns, lanternPositions } = createStructureProps(group,box);
  const detailDocks = buildDocks(box,rand,rope,lantern);
  // Keep the light budget fixed across all three shores. The second lamp
  // follows travel, leaving the home pier lit in the distance.
  const dockLamps={willow:lanternPositions[1],pines:lanternPositions[2],moonfall:lanternPositions[3]};
  buildPierProps(box,rope);
  buildBoat(box,rope);
  const { cabinX, cabinY, cabinZ, roofSnow, cabinGlow, chimney } = buildCabin(group,box,groundHeight,surfaces,lantern);

  buildLakeside(box,groundHeight);
  const setHalo=createLampHalos(group,lanternPositions,{cabinX,cabinY,cabinZ});
  placeLowVegetation(box,groundHeight);

  const shoreDetail=createShoreDetail(group,bankCells,bankStep,-124,-112,detailDocks,{x:cabinX,z:cabinZ},initialSeason,breeze);

  // Static scenery is uploaded once. Seasonal recoloring never rebuilds it.
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const spray=buildAlderSpray();
  const farSpray=buildAlderSpray(true);
  const rockGeo=new THREE.CylinderGeometry(.43,.58,1,5,1,false, .29);
  const vertices=rockGeo.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const chip=rand(Math.round(x*20),Math.round(z*20),1)-.5;
    vertices.setXYZ(i,x*(1+chip*.23)+y*.13,y+chip*.14+z*.22,z*(1+chip*.22));
  }
  rockGeo.computeVertexNormals();
  for(const key of ['leaf','leafLight','far_leaf','far_leafLight']){
    materials[key].vertexColors=true;
    materials[key].side=THREE.DoubleSide;
    materials[key].shadowSide=THREE.DoubleSide;
  }
  const shapes={leaf:spray.leaves,leafLight:spray.leaves,twig:spray.twigs,stone:rockGeo,stoneDark:rockGeo,
    far_leaf:farSpray.leaves,far_leafLight:farSpray.leaves,far_twig:farSpray.twigs};
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  const orientation=new THREE.Euler(0,0,0,'YXZ');
  const color = new THREE.Color();
  const staticMeshes = {};
  for (const [key, entries] of batches) {
    if (!entries.length) continue;
    // Give per-instance masks their own geometry so the other batches
    // sharing boxGeo do not inherit a buffer with the wrong instance count.
    const moving=entries.some(b=>b.root);
    const shape=shapes[key]||boxGeo;
    const geo=moving||key==='woodDark'||key==='spruce'?shape.clone():shape;
    if(moving){
      addPivots(geo,entries);
      applyBreeze(materials[key],breeze);
    }
    if(key==='spruce')geo.setAttribute('tipExposure',new THREE.InstancedBufferAttribute(
      Float32Array.from(entries,b=>b.tipExposure),1));
    if(key==='woodDark')geo.setAttribute('waterlinePost',new THREE.InstancedBufferAttribute(
      Float32Array.from(entries,b=>b.waterlinePost?1:0),1));
    const mesh=new THREE.InstancedMesh(geo,materials[key],entries.length);
    if(moving)mesh.customDepthMaterial=windDepth;
    mesh.name = `Landscape / ${key}`;
    for (let i = 0; i < entries.length; i++) {
      const b = entries[i];
      position.set(b.x, b.y, b.z);
      quaternion.setFromEuler(orientation.set(0,b.ry,b.tilt));
      scale.set(b.sx, b.sy, b.sz);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      color.setRGB(b.variation, b.variation, b.variation);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !key.startsWith('far_') && !['snow', 'earth', 'shore'].includes(key);
    mesh.receiveShadow = !key.startsWith('far_') && !['lantern', 'window'].includes(key);
    mesh.frustumCulled = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    staticMeshes[key] = mesh;
  }

  function littleBox(parent, material, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const player = new THREE.Group();
  player.name = 'The angler';
  player.position.set(-8, 1.02, 8);
  group.add(player);
  const {body,pose}=dressAngler(player);
  const leather=new THREE.MeshStandardMaterial({color:'#632d18',roughness:.8});
  const cream=new THREE.MeshStandardMaterial({color:'#fff1d4'});
  const skin=new THREE.MeshStandardMaterial({color:'#d2a27b'});
  const shoulder=new THREE.Vector3(-.42,1.35,-.06),elbow=new THREE.Vector3(),wrist=new THREE.Vector3();
  const upperSleeve=littleBox(body,cream,0,0,0,.24,1,.26);
  const cuff=littleBox(body,cream,0,0,0,.19,1,.21);
  const crankHand=littleBox(body,skin,0,0,0,.17,.17,.19);
  const rodArm=new THREE.Group();
  rodArm.position.set(.51,1.42,-.12);
  body.add(rodArm);
  littleBox(rodArm, cream, 0,-.23,-.14,.25,.47,.31).rotation.x=-.65;
  littleBox(rodArm, skin, -.02,-.40,-.35,.23,.24,.25);
  littleBox(rodArm, cream,0,-.377,-.255,.273,.128,.32).rotation.x=-.65;
  littleBox(rodArm,leather,-.01,-.427,-.303,.233,.063,.266).rotation.x=-.65;
  const restTip = new THREE.Vector3(.59,2.8,-2.85).sub(rodArm.position);
  const localRodTip = restTip.clone();
  const rodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.48, 1.08, -.35), new THREE.Vector3(.56, 1.8, -1.18),
    new THREE.Vector3(.62, 2.5, -2.05),new THREE.Vector3(.59,2.8,-2.85),
  ].map(p=>p.sub(rodArm.position)));
  const rod = new THREE.Mesh(new THREE.TubeGeometry(rodCurve,18,.041,6,false),leather);
  // Taper from the grip to the last guide before recording the flex pose.
  const tube=rod.geometry.attributes.position,point=new THREE.Vector3();
  for(let i=0;i<tube.count;i++){
    const t=rod.geometry.attributes.uv.getX(i);
    point.fromBufferAttribute(tube,i).lerp(rodCurve.getPointAt(t),t*.56);
    tube.setXYZ(i,point.x,point.y,point.z);
  }
  rod.frustumCulled=false;
  rodArm.add(rod);
  const wraps=[.07,.34,.62,.86,1].map(f=>{
    const point=rodCurve.getPointAt(f);
    const band=littleBox(rodArm,materials.brass,point.x,point.y,point.z,.089,.079,.09);
    return {point,band,flex:THREE.MathUtils.clamp((-point.z-.20)/2.53,0,1)**2};
  });
  const rodVertices=rod.geometry.attributes.position,restRod=rodVertices.array.slice();
  rodVertices.setUsage(THREE.DynamicDrawUsage);
  const reel=new THREE.Group();
  reel.position.set(-.14,-.37,-.38);rodArm.add(reel);
  const spool=new THREE.Mesh(new THREE.CylinderGeometry(.102,.102,.16,12),materials.metal);
  spool.rotation.z=Math.PI/2;reel.add(spool);
  littleBox(reel,materials.metal,-.105,-.050,0,.036,.148,.035);
  const crankGrip=littleBox(reel,materials.woodLight,-.155,-.11,0,.10,.05,.052);
  const forearmAxis=new THREE.Vector3();
  function poseLimb(mesh,from,to) {
    forearmAxis.subVectors(to,from);
    mesh.position.copy(from).addScaledVector(forearmAxis,.5);
    mesh.scale.y=forearmAxis.length();
    mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,forearmAxis.normalize());
  }
  let bend=0;
  const rodTip = new THREE.Vector3().copy(localRodTip).add(player.position);

  const smokeCount = 15;
  const smokeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: '#dae0d5', transparent: true, opacity: .055, depthWrite: false });
  const smoke = new THREE.InstancedMesh(smokeGeometry, smokeMaterial, smokeCount);
  smoke.name='Chimney smoke';
  smoke.frustumCulled = false;
  group.add(smoke);

  const fireflyCount = 42;
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflySeeds = [];
  for (let i = 0; i < fireflyCount; i++) {
    const x = -50 + rand(i, 245) * 56, z = -12 + rand(i, 247) * 27;
    fireflySeeds.push({ x, z, y: Math.max(.5, groundHeight(x, z)) + 1 + rand(i, 249) * 2, phase: rand(i, 251) * 6.28 });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({ color: '#ffdc87', size: .082, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflies.frustumCulled = false;
  group.add(fireflies);

  const swimLoons=addLoons(group);
  swimLoons(0,{season:initialSeason},true);

  // The flock banks at each turn with alternating bursts of flight and gliding.
  const birds = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: '#25202b' });
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    littleBox(bird, birdMat, 0, 0, 0, .16, .13, .45);
    const left = littleBox(bird, birdMat, -.35, .03, 0, .7, .07, .19);
    const right = littleBox(bird, birdMat, .35, .03, 0, .7, .07, .19);
    group.add(bird);
    birds.push({ bird, left, right, phase: i * 1.6 });
  }

  const spots = SCENE_SPOTS;
  let currentSeason, currentSpot = spots[0];
  const palettes = {
    spring: { moss: '#648440', grass: '#79a570', grassLight: '#9cba7f', pine: '#397d70', pineLight: '#59957a', pineDark: '#326e65', leaf: '#d5a8ac', leafLight: '#e5c4b5', reed: '#8ba36d', flower: '#efdcaf', petal: '#e8b1b2', earth: '#7f725a' },
    summer: { moss: '#7d932c', grass: '#678128', grassLight: '#a1b341', pine: '#37716a', pineLight: '#50836a', pineDark: '#2d605e', leaf: '#db9634', leafLight: '#ecb342', reed: '#8f9863', flower: '#ead8b1', petal: '#d8aba7', earth: '#786850' },
    autumn: { moss: '#87823c', grass: '#a09158', grassLight: '#c0aa68', pine: '#4c7564', pineLight: '#71866a', pineDark: '#375e59', leaf: '#bd7949', leafLight: '#d8a35e', reed: '#b5a578', flower: '#dcca94', petal: '#c7896c', earth: '#877056' },
    winter: { moss: '#bccacf', grass: '#849d94', grassLight: '#a2b2a0', pine: '#4e7c77', pineLight: '#6c9690', pineDark: '#3c6769', leaf: '#8d9e8f', leafLight: '#b1b7a6', reed: '#a4a79b', flower: '#e5e7dc', petal: '#d7dcd6', earth: '#83918c' },
  };
  function setSeason(season) {
    if (!palettes[season]) season = 'summer';
    if(currentSeason===season)return;
    currentSeason = season;
    faceSnow.setSeason(season);
    for (const [key, value] of Object.entries(palettes[season])) materials[key].color.set(value);
    bank.setSeason(season);forest.setSeason(season);shoreDetail.setSeason(season);
    for(const [key,far] of Object.entries(farKeys)) materials[far].color.copy(materials[key].color).multiplyScalar(key==='snow'?1:.60);
    for(const name of ['leaf','leafLight','far_leaf','far_leafLight','grass','grassLight'])if(staticMeshes[name])staticMeshes[name].visible=season!=='winter';
    materials.aspen.color.set(({spring:'#ffbbbc',summer:'#ffa210',autumn:'#fe621b',winter:'#b1ceda'})[season]);
    materials.aspen.emissiveIntensity=season==='winter'?0:.27;
    staticMeshes.foxglove.visible=season!=='winter';
    roofSnow.visible = season === 'winter';
    if (staticMeshes.snow) staticMeshes.snow.visible = season === 'winter';
    if (staticMeshes.far_snow) staticMeshes.far_snow.visible = season === 'winter';
    if (staticMeshes.flower) staticMeshes.flower.visible = season !== 'winter';
    if (staticMeshes.petal) staticMeshes.petal.visible = season !== 'winter';
    if (staticMeshes.lily) staticMeshes.lily.visible = season !== 'winter';
  }
  function movePlayer(id) {
    const spot = typeof id === 'string' ? spots.find(s => s.id === id) : id;
    if (!spot) return;
    currentSpot = spot;
    lanterns[1].position.copy(dockLamps[spot.id]);lanterns[1].position.y+=.05;
    player.position.set(spot.position.x, spot.position.y, spot.position.z);
    player.rotation.y = spot.facing || 0;
    player.updateMatrixWorld(true);
    rodTip.copy(localRodTip).applyMatrix4(rodArm.matrixWorld);
    return spot;
  }

  const smokeDummy = new THREE.Object3D();
  function update(t, dt, env = {}, state = {}, target, reducedMotion=false, paused=false) {
    if (env.season && env.season !== currentSeason) setSeason(env.season);
    faceSnow.update(dt);
    if(!reducedMotion)breeze.value+=dt*(.65+(env.wind??.35));
    swimLoons(dt,env,reducedMotion);
    mountains.update(env);forest.update(env,breeze.value);
    const night = env.night ?? (1 - (env.daylight ?? 1));
    const glow = Math.max((env.twilight??0)*.73,THREE.MathUtils.smoothstep(night, .12, .9));
    setHalo(.16+glow*1.65);
    rakingSun.value=(env.twilight??0)*(env.daylight??1);
    if(env.sunDirection)spraySun.value.copy(env.sunDirection);
    for (const light of lanterns) light.intensity = 4 + glow * 17 + night*26 + Math.sin(t * 3.7 + light.position.x) * .6;
    materials.lantern.emissiveIntensity = 2 + glow * 7;
    materials.window.emissiveIntensity = .84 + glow * 6;
    cabinGlow.intensity = 2.1 + glow * 17;
    player.position.y=currentSpot.position.y;
    const fighting=state.phase==='reeling',casting=state.phase==='casting';
    const castPose=castPoseEnvelope(casting?state.phaseTime/CAST_DURATION:0,reducedMotion);
    const load=fighting?state.tension*(.87+.21*(state.fight?.pull??Number(state.rush))):0;
    const actionDt=paused?0:dt;
    // Keep fight damping separate: cast flex is absolute, with no residual
    // load if a render skips the final recovery frames.
    bend=casting?0:THREE.MathUtils.damp(bend,load,12,actionDt);
    const rodBend=casting?castPose.bend:bend;
    const aim=target?Math.atan2(player.position.x-target.x,player.position.z-target.z):currentSpot.facing;
    const turn=Math.atan2(Math.sin(aim-player.rotation.y),Math.cos(aim-player.rotation.y));
    player.rotation.y+=turn*(1-Math.exp(-7*actionDt));
    const lift=fighting?.18+state.tension*.30:0;
    const pressure=fighting&&!reducedMotion?state.fight?.sway??0:0;
    rodArm.rotation.y=THREE.MathUtils.damp(rodArm.rotation.y,-pressure*.29,9,actionDt);
    rodArm.rotation.x=castPose.pitch+lift+Math.sin((fighting?state.phaseTime:t)*1.7)*.022;
    if(fighting&&state.holding)reel.rotation.x+=actionDt*reelSpeed(state.tension,state.fight?.drag);
    reel.updateMatrix();rodArm.updateMatrix();
    wrist.copy(crankGrip.position).applyMatrix4(reel.matrix).applyMatrix4(rodArm.matrix);
    elbow.lerpVectors(shoulder,wrist,.45);
    elbow.x-=.095;elbow.y-=.22;elbow.z+=.105;
    crankHand.position.copy(wrist);
    poseLimb(upperSleeve,shoulder,elbow);poseLimb(cuff,elbow,wrist);
    for(let i=0;i<rodVertices.count;i++){
      const j=i*3,flex=THREE.MathUtils.clamp((-restRod[j+2]-.20)/2.53,0,1)**2;
      rodVertices.setXYZ(i,restRod[j]+flex*pressure*rodBend*.32,restRod[j+1]-flex*rodBend*.91,restRod[j+2]-flex*rodBend*.20);
    }
    rodVertices.needsUpdate=true;
    if(!paused)pose(castPose.pitch,Math.min(1,rodBend),pressure,state.phase,t,reducedMotion);
    for(const {point,band,flex} of wraps)band.position.set(point.x+flex*pressure*rodBend*.32,point.y-flex*rodBend*.91,point.z-flex*rodBend*.20);
    localRodTip.copy(restTip);localRodTip.x+=pressure*rodBend*.32;localRodTip.y-=rodBend*.91;localRodTip.z-=rodBend*.20;
    player.updateMatrixWorld(true);
    rodTip.copy(localRodTip).applyMatrix4(rodArm.matrixWorld);
    for (let i = 0; i < smokeCount; i++) {
      const p=(t*.089+i/smokeCount)%1;
      const fade=(1-Math.pow(p,2.8))*Math.min(1,p*23);
      const s=(.46+p*1.68)*fade*(.83+.31*rand(i,39));
      smokeDummy.position.set(
        chimney.x + p*(5.29+Math.sin(t*.82-p*4)*.78) + .18*Math.sin(i*2.41),
        chimney.y + p*6.1,
        chimney.z - p*(2.18+.77*Math.cos(t*.58-p*5)) + .22*Math.cos(i*2.41));
      smokeDummy.scale.set(s*1.21,s*.82,s);
      smokeDummy.rotation.set(p*.27,p*1.47+rand(i,2),p*.38);
      smokeDummy.updateMatrix();
      smoke.setMatrixAt(i, smokeDummy.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
    smokeMaterial.opacity=.26*(1-night*.7);
    smokeMaterial.color.setRGB(.32+.46*glow,.38+.23*glow,.44+.072*glow);
    fireflyMaterial.opacity = glow * (currentSeason === 'winter' ? 0 : .69);
    for (let i = 0; i < fireflyCount; i++) {
      const f = fireflySeeds[i];
      fireflyPositions[i * 3] = f.x + Math.sin(t * .32 + f.phase) * 1.5;
      fireflyPositions[i * 3 + 1] = f.y + Math.sin(t * .77 + f.phase) * .45;
      fireflyPositions[i * 3 + 2] = f.z + Math.cos(t * .25 + f.phase) * 1.1;
    }
    fireflyGeometry.attributes.position.needsUpdate = true;
    birds.forEach(({ bird, left, right, phase }) => {
      const clock=breeze.value,a=clock*.138+Math.abs(phase-3.2)*.152;
      const glide=THREE.MathUtils.smoothstep(Math.sin(clock*1.31+phase*.24),-.36,.47);
      const beat=clock*9.35+phase;
      bird.position.set(-74+32*Math.sin(a),31.8+Math.sin(a*3.7)*2.3+phase*.33+.12*glide*Math.cos(beat),
        -59+Math.cos(a)*17-phase*2.29);
      bird.rotation.set(0,Math.atan2(-32*Math.cos(a),17*Math.sin(a)),.39*Math.sin(a),'YXZ');
      bird.scale.setScalar(1.56);
      const sweep=.24+glide*.61*Math.sin(beat);
      left.rotation.z=-sweep;
      right.rotation.z=sweep;
      left.position.set(-.35*Math.cos(sweep),.03+.35*Math.sin(sweep),0);
      right.position.set(-left.position.x,left.position.y,0);
      bird.visible = night < .8;
    });
  }
  setSeason(initialSeason);
  movePlayer('willow');
  return { group, update, setSeason, movePlayer, player, rodTip, spots, lanterns, lanternPositions, groundHeight, materials,
    setQuality(quality){waterline.setQuality(quality);faceSnow.setQuality(quality);},setWaterlineLevel:waterline.setLevel };
}
