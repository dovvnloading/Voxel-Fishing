import * as THREE from 'three';
import { SCENE_SPOTS } from './composition.js';
import { castPoseEnvelope } from './tackle-actor.js';
import { CAST_DURATION } from './fishing.js';
import { reelSpeed } from './fight.js';
import { buildRidgeData, createMountainBackdrop, RIDGES } from './landscape.js';
import { prepareConifers } from './forest.js';
import { buildAlderSpray } from './broadleaf.js';
import { applyRakingSun, cladTimber, applyWaterline, createWaterlineState, applyFaceSnow, createFaceSnowState } from './surfaces.js';
import { createShoreDetail } from './shore-detail.js';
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
  makeMat('spruce','#255948');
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

  const rakingSun={value:0};
  for(const key of ['spruce','aspen','grass','grassLight','lily','moss']){
    applyRakingSun(materials[key],rakingSun,true,key==='aspen' ? .94 : .46);
  }
  for(const key of ['cord','reed','wood','woodDark','woodLight','roof']){
    applyRakingSun(materials[key],rakingSun,false,.26);
  }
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

  function box(key, x, y, z, sx, sy, sz, variation = 1, ry = 0, tilt = 0, waterlinePost = false) {
    batches.get(key).push({ x, y, z, sx, sy, sz, variation, ry, tilt, waterlinePost });
  }

  const { groundHeight, land, bankCells, bankStep, bank } = buildTerrain(group,box,surfaces,initialSeason,waterline);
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
  const { cabinX, cabinY, cabinZ, roofSnow, cabinGlow } = buildCabin(group,box,groundHeight,surfaces,lantern);

  buildLakeside(box,groundHeight);
  const setHalo=createLampHalos(group,lanternPositions,{cabinX,cabinY,cabinZ});
  placeLowVegetation(box,groundHeight);

  const shoreDetail=createShoreDetail(group,bankCells,bankStep,-124,-112,detailDocks,{x:cabinX,z:cabinZ},initialSeason);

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
    // Only this batch needs an extra per-instance shading attribute. Keep
    // the original positions, indices, transforms and draw call intact.
    const geo=key==='woodDark'?boxGeo.clone():shapes[key]||boxGeo;
    if(key==='woodDark')geo.setAttribute('waterlinePost',new THREE.InstancedBufferAttribute(
      Float32Array.from(entries,b=>b.waterlinePost?1:0),1));
    const mesh=new THREE.InstancedMesh(geo,materials[key],entries.length);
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
  const cloth = new THREE.MeshStandardMaterial({ color: '#d19c53', roughness: 1 });
  const pack = new THREE.MeshStandardMaterial({ color: '#698145', roughness: .89 });
  const scarf = new THREE.MeshStandardMaterial({ color: '#ef2814', roughness:.89 });
  const leather = new THREE.MeshStandardMaterial({ color:'#583021',roughness:.84 });
  const trouser = new THREE.MeshStandardMaterial({ color: '#4c6466', roughness: 1 });
  const cream = new THREE.MeshStandardMaterial({ color: '#fff1d4', roughness: 1 });
  const skin = new THREE.MeshStandardMaterial({ color: '#d2a27b', roughness: 1 });
  const hat = new THREE.MeshStandardMaterial({ color: '#ffbd4e', roughness: 1 });
  const boots = leather;
  littleBox(player, boots, -.21, .16, .03, .32, .32, .5);
  littleBox(player, boots, .21, .16, .03, .32, .32, .5);
  littleBox(player, trouser, -.21, .55, .07, .32, .61, .36);
  littleBox(player, trouser, .21, .55, .07, .32, .61, .36);
  littleBox(player, cloth, 0, 1.08, 0, .83, .75, .5);
  const shoulder=new THREE.Vector3(-.42,1.35,-.06),elbow=new THREE.Vector3(),wrist=new THREE.Vector3();
  const upperSleeve=littleBox(player,cloth,0,0,0,.24,1,.26);
  const cuff=littleBox(player,cream,0,0,0,.19,1,.21);
  const crankHand=littleBox(player,skin,0,0,0,.17,.17,.19);
  const rodArm=new THREE.Group();
  rodArm.position.set(.51,1.42,-.12);
  player.add(rodArm);
  littleBox(rodArm, cream, 0,-.23,-.14,.25,.47,.31).rotation.x=-.65;
  littleBox(rodArm, skin, -.02,-.40,-.35,.23,.24,.25);
  littleBox(player, skin, 0, 1.71, -.03, .58, .59, .54);
  littleBox(player, boots, 0, 1.91, .05, .64, .21, .57);
  littleBox(player, hat, 0, 2.08, -.02, 1.02, .13, .93);
  littleBox(player, hat, 0, 2.28, .01, .63, .33, .61);
  littleBox(player, materials.roof, 0, 2.14, .01, .65, .08, .63);
  littleBox(player, materials.woodDark, -.21, 1.14, .27, .06, .69, .05);
  littleBox(player, materials.woodDark, .21, 1.14, .27, .06, .69, .05);
  // Travel pack, leather straps, fly pin and a two-piece windblown scarf.
  littleBox(player, pack,0,1.064,.433,.685,.682,.354);
  littleBox(player,pack,0,1.297,.483,.72,.225,.342);
  littleBox(player,leather,0,1.041,.614,.36,.203,.086);
  littleBox(player,materials.brass,0,1.087,.661,.071,.056,.032);
  for(const s of [-1,1]){
    littleBox(player,leather,s*.235,1.045,.643,.069,.653,.055);
    littleBox(player,materials.brass,s*.235,1.16,.689,.096,.106,.051);
    littleBox(player,leather,s*.235,1.162,.722,.049,.048,.025);
    littleBox(player,leather,s*.20,.086,.015,.35,.136,.553);
    littleBox(player,leather,s*.30,1.771,.092,.066,.21,.351);
    littleBox(player,skin,s*.305,1.74,-.017,.103,.125,.12);
    littleBox(player,leather,s*.165,1.787,-.305,.056,.084,.04);
  }
  littleBox(player,leather,0,1.789,.236,.551,.267,.13);
  littleBox(player,hat,0,2.082,.008,1.18,.112,.68);
  littleBox(player,hat,0,2.073,.006,.832,.117,1.067);
  littleBox(player,pack,0,2.196,.01,.658,.13,.657);
  littleBox(player,materials.brass,.343,2.19,-.156,.054,.078,.093);
  littleBox(player,scarf,0,1.472,.005,.754,.165,.69);
  littleBox(player,scarf,-.23,1.489,.367,.249,.191,.25);
  const tail=new THREE.Group();
  tail.position.set(-.234,1.53,.392);player.add(tail);
  littleBox(tail,scarf,-.124,0,.249,.18,.153,.58).rotation.y=-.46;
  littleBox(tail,scarf,-.31,-.066,.62,.155,.148,.37).rotation.x=.33;
  const restTip = new THREE.Vector3(.59,2.8,-2.85).sub(rodArm.position);
  const localRodTip = restTip.clone();
  const rodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.48, 1.08, -.35), new THREE.Vector3(.56, 1.8, -1.18),
    new THREE.Vector3(.62, 2.5, -2.05),new THREE.Vector3(.59,2.8,-2.85),
  ].map(p=>p.sub(rodArm.position)));
  const rod = new THREE.Mesh(new THREE.TubeGeometry(rodCurve,18,.041,6,false),leather);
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

  const smokeCount = 7;
  const smokeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: '#dae0d5', transparent: true, opacity: .055, depthWrite: false });
  const smoke = new THREE.InstancedMesh(smokeGeometry, smokeMaterial, smokeCount);
  smoke.frustumCulled = false;
  group.add(smoke);

  const fireflyCount = 42;
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflySeeds = [];
  for (let i = 0; i < fireflyCount; i++) {
    const x = -40 + rand(i, 245) * 65, z = 17 + rand(i, 247) * 21;
    fireflySeeds.push({ x, z, y: Math.max(.5, groundHeight(x, z)) + 1 + rand(i, 249) * 2, phase: rand(i, 251) * 6.28 });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({ color: '#ffdc87', size: .15, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflies.frustumCulled = false;
  group.add(fireflies);

  // Slow gulls above the far tree line.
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
    spring: { grass: '#79a570', grassLight: '#9cba7f', pine: '#397d70', pineLight: '#59957a', pineDark: '#326e65', leaf: '#d5a8ac', leafLight: '#e5c4b5', reed: '#8ba36d', flower: '#efdcaf', petal: '#e8b1b2', earth: '#7f725a' },
    summer: { grass: '#678128', grassLight: '#a1b341', pine: '#37716a', pineLight: '#50836a', pineDark: '#2d605e', leaf: '#db9634', leafLight: '#ecb342', reed: '#8f9863', flower: '#ead8b1', petal: '#d8aba7', earth: '#786850' },
    autumn: { grass: '#a09158', grassLight: '#c0aa68', pine: '#4c7564', pineLight: '#71866a', pineDark: '#375e59', leaf: '#bd7949', leafLight: '#d8a35e', reed: '#b5a578', flower: '#dcca94', petal: '#c7896c', earth: '#877056' },
    winter: { grass: '#849d94', grassLight: '#a2b2a0', pine: '#4e7c77', pineLight: '#6c9690', pineDark: '#3c6769', leaf: '#8d9e8f', leafLight: '#b1b7a6', reed: '#a4a79b', flower: '#e5e7dc', petal: '#d7dcd6', earth: '#83918c' },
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
    materials.aspen.emissiveIntensity=season==='winter'?0:.14;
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
    mountains.update(env);forest.update(env);
    const night = env.night ?? (1 - (env.daylight ?? 1));
    const glow = Math.max((env.twilight??0)*.73,THREE.MathUtils.smoothstep(night, .12, .9));
    setHalo(.16+glow*1.65);
    rakingSun.value=(env.twilight??0)*(env.daylight??1);
    for (const light of lanterns) light.intensity = 4 + glow * 17 + night*26 + Math.sin(t * 3.7 + light.position.x) * .6;
    materials.lantern.emissiveIntensity = 2 + glow * 7;
    materials.window.emissiveIntensity = .84 + glow * 6;
    cabinGlow.intensity = 2.1 + glow * 17;
    player.position.y = currentSpot.position.y + Math.sin(t * 1.6) * .012;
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
    player.rotation.y+=turn*(1-Math.exp(-7*dt));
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
    tail.rotation.x=.035+Math.sin(t*2.1)*.113;
    tail.rotation.y=-.19+.12*Math.sin(t*1.74);
    for(const {point,band,flex} of wraps)band.position.set(point.x+flex*pressure*rodBend*.32,point.y-flex*rodBend*.91,point.z-flex*rodBend*.20);
    localRodTip.copy(restTip);localRodTip.x+=pressure*rodBend*.32;localRodTip.y-=rodBend*.91;localRodTip.z-=rodBend*.20;
    player.updateMatrixWorld(true);
    rodTip.copy(localRodTip).applyMatrix4(rodArm.matrixWorld);
    for (let i = 0; i < smokeCount; i++) {
      const p = ((t * .042 + i / smokeCount) % 1);
      const fade = Math.sin(Math.PI * p) ** .7;
      const s = (.4 + p * 1.8) * fade;
      smokeDummy.position.set(cabinX - 1.9 + p * 5.5 + Math.sin(t * .32 + i) * p * .65, cabinY + 10.2 + p * 5.47, cabinZ - .9 + p * 2 + Math.cos(t * .23 + i) * p * .35);
      smokeDummy.scale.set(s * 1.25, s * .77, s);
      smokeDummy.rotation.y = p * .8;
      smokeDummy.updateMatrix();
      smoke.setMatrixAt(i, smokeDummy.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
    smokeMaterial.opacity = .39 * (1 - night * .6);
    fireflyMaterial.opacity = glow * (currentSeason === 'winter' ? 0 : .8);
    for (let i = 0; i < fireflyCount; i++) {
      const f = fireflySeeds[i];
      fireflyPositions[i * 3] = f.x + Math.sin(t * .32 + f.phase) * 1.5;
      fireflyPositions[i * 3 + 1] = f.y + Math.sin(t * .77 + f.phase) * .45;
      fireflyPositions[i * 3 + 2] = f.z + Math.cos(t * .25 + f.phase) * 1.1;
    }
    fireflyGeometry.attributes.position.needsUpdate = true;
    birds.forEach(({ bird, left, right, phase }) => {
      const a = t * .036 + phase*.099;
      bird.position.set(-74+25*Math.sin(a), 35 + Math.sin(a * 3.7) * 1.6 + phase*.54, -59 + Math.cos(a) * 11-phase*.6);
      bird.rotation.y = .77-a;
      bird.scale.setScalar(1.16);
      left.rotation.z = Math.sin(t * 3.6 + phase) * .2;
      right.rotation.z = -left.rotation.z;
      bird.visible = night < .8;
    });
  }
  setSeason(initialSeason);
  movePlayer('willow');
  return { group, update, setSeason, movePlayer, player, rodTip, spots, lanterns, lanternPositions, groundHeight, materials,
    setQuality(quality){waterline.setQuality(quality);faceSnow.setQuality(quality);},setWaterlineLevel:waterline.setLevel };
}
