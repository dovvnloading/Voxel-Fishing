import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildWorld, prepareWorldGeometry } from '../src/world.js';
import { framingForPlay, SCENE_SPOTS } from '../src/composition.js';
import { planCastTargets } from '../src/angling.js';
import { buildTerrain, rand } from '../src/world/terrain.js';
import { buildDocks } from '../src/world/docks.js';
import { WILLOW_REED_BATCH, REED_RADIUS, CAST_CLEARANCE, MAX_WILLOW_REED_SITES,
  REED_PARTS_PER_SITE, buildWillowReedSites, buildWillowReedParts } from '../src/world/willow-reeds.js';
import { lightingAt } from '../src/atmosphere.js';
import { placeForest } from '../src/world/placement.js';
import { buildPinehavenRootSites, buildPinehavenRootParts, buildPinehavenRockSites,
  buildPinehavenRockParts, pinehavenCanopyWeight, PINEHAVEN_CLEARANCE } from '../src/world/pinehaven.js';
import { CONIFER_VARIANTS } from '../src/forest.js';
import { treeCrownVariation } from '../src/broadleaf.js';
import { selectFoliageLOD } from '../src/landscape.js';
import { buildMoonfallLayout, MOONFALL_CLEARANCE, MOONFALL_AMBER_BATCH,
  MOONFALL_LIGHT, MOONFALL_AMBER_RGB } from '../src/world/moonfall.js';

// WP-3.8 adds precisely eight weathered cedar ends and two repair nails to the
// existing material batches. No other dock counts or bounds are exempted.
const dockAdditions=new Map([['Landscape / woodDark',8],['Landscape / metal',2]]);
const willowSiteCount=14;
const willowPartsPerSite={spring:10,summer:10,autumn:6,winter:4};
// WP-3.9: two nine-part root fans and five rock pockets (18 pieces).
// Subtract only their known material counts/triangle costs; retain bounds.
const pinehavenAdditions=new Map([
  ['Landscape / bark',{count:18,triangles:216}],
  ['Landscape / stone',{count:12,triangles:240}],
  ['Landscape / stoneDark',{count:6,triangles:120}]
]);

// WP-3.10: eight chipped rocks, seven metal housing pieces, one amber
// cube. The original Moonfall dock glass changes material, not geometry.
// Signed counts keep the old fixture and the global scenery ceiling intact.
const moonfallDeltas=new Map([
  ['Landscape / stone',{count:5,triangles:100}],
  ['Landscape / stoneDark',{count:3,triangles:60}],
  ['Landscape / metal',{count:8,triangles:96}],
  ['Landscape / lantern',{count:-1,triangles:-12}]
]);
const oldMoonfallGlass={x:34.3,y:2.6,z:-38.5,sx:.31,sy:.53,sz:.31,yaw:0,tilt:0};

function partMatrix(part){
  const dummy=new THREE.Object3D();
  dummy.position.set(part.x,part.y,part.z);dummy.scale.set(part.sx,part.sy,part.sz);
  dummy.rotation.set(0,part.yaw,part.tilt,'YXZ');dummy.updateMatrix();
  return dummy.matrix;
}
function matchesMatrix(actual,wanted){
  return actual.elements.every((v,i)=>Math.abs(v-wanted.elements[i])<1e-5);
}

function originalMetalBounds(world){
  // The new frame is farther north than the old metal batch. Measure the
  // actual remaining geometry rather than overwriting its bounds with a
  // fixture value. Only the eight known, individually matched rows go.
  const mesh=world.group.getObjectByName('Landscape / metal');
  const removed=[...buildMoonfallLayout().housing,oldMoonfallGlass].map(partMatrix);
  const seen=new Set(),matrix=new THREE.Matrix4(),box=new THREE.Box3();
  mesh.geometry.computeBoundingBox();
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    const j=removed.findIndex(m=>matchesMatrix(matrix,m));
    if(j>=0){assert.ok(!seen.has(j),'unique Moonfall metal instance');seen.add(j);continue;}
    box.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
  }
  assert.equal(seen.size,8);
  return bounds(box.applyMatrix4(mesh.matrixWorld));
}
function originalBatch(b,world){
  const extra=dockAdditions.get(b.key)||0;
  const pine=pinehavenAdditions.get(b.key),moon=moonfallDeltas.get(b.key);
  let originalBounds=b.bounds;
  if(b.key==='Landscape / metal')originalBounds=originalMetalBounds(world);
  if(b.key==='Landscape / lantern'){
    // The removed glass supplied the east and north extremes of this
    // batch. Check the remaining extremes, then reconstruct only that
    // known box using the uploaded instance precision.
    const edge=(c,sign)=>Math.fround(Math.fround(c)+sign*Math.fround(.31)*.5);
    assert.equal(b.bounds[3],edge(-6.075,1));
    assert.equal(b.bounds[2],edge(-23.5,-1));
    originalBounds=[...b.bounds];
    originalBounds[3]=edge(oldMoonfallGlass.x,1);
    originalBounds[2]=edge(oldMoonfallGlass.z,-1);
  }
  return {...b,bounds:originalBounds,count:b.count-extra-(pine?.count||0)-(moon?.count||0),
    triangles:b.triangles-12*extra-(pine?.triangles||0)-(moon?.triangles||0)};
}
function willowTriangles(mesh){
  if(!mesh.isInstancedMesh)return 0;
  return mesh.name===WILLOW_REED_BATCH?meshTriangles(mesh):12*(dockAdditions.get(mesh.name)||0);
}

function pinehavenTriangles(mesh){
  return mesh.isInstancedMesh?(pinehavenAdditions.get(mesh.name)?.triangles||0):0;
}
function moonfallTriangles(mesh){
  if(!mesh.isInstancedMesh)return 0;
  return mesh.name===MOONFALL_AMBER_BATCH?meshTriangles(mesh):(moonfallDeltas.get(mesh.name)?.triangles||0);
}

// Capture geometry at the authored play framing, without WebGL or shadow passes.
function meshTriangles(mesh){
  const geo=mesh.geometry;
  return (geo.index?.count??geo.attributes.position.count)/3*(mesh.isInstancedMesh?mesh.count:1);
}

function meshBounds(mesh){
  if(mesh.isInstancedMesh){
    mesh.computeBoundingBox();
    return mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  }
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
}

// Canonicalize bounds to the precision of the uploaded vertex/instance data.
// The fixture is compared exactly, with no epsilon or auto-update path.
function bounds(box){
  return [...box.min.toArray(),...box.max.toArray()].map(n=>{
    if(!Number.isFinite(n))throw new Error('Non-finite geometry bounds');
    return Math.fround(n)||0;
  });
}

function captureWorldGeometry(){
  const scene=new THREE.Scene();
  const world=buildWorld(scene,{},prepareWorldGeometry());
  world.group.updateMatrixWorld(true);
  const batches=[],farRoots=[],matrix=new THREE.Matrix4();
  world.group.traverse(mesh=>{
    if(mesh.isInstancedMesh&&mesh.name&&mesh.count){
      batches.push({key:mesh.name,count:mesh.count,triangles:meshTriangles(mesh),bounds:bounds(meshBounds(mesh))});
      if(mesh.userData.crownLOD==='far')for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        farRoots.push({key:mesh.name,x:matrix.elements[12],z:matrix.elements[14]});
      }
    }
  });
  // Individual non-instanced scenery meshes include the ropes and cabin roof.
  const structures=world.group.children.filter(mesh=>mesh.isMesh&&!mesh.isInstancedMesh).map(mesh=>({
    key:mesh.name||mesh.geometry.type,triangles:meshTriangles(mesh),bounds:bounds(meshBounds(mesh))
  }));
  const spots={};
  for(const season of ['summer','winter']){
    world.setSeason(season);
    for(const spot of world.spots){
      world.movePlayer(spot.id);
      world.update(0,0,lightingAt(12,season));
      world.group.updateMatrixWorld(true);
      const frame=framingForPlay(spot,1280,720);
      const camera=new THREE.PerspectiveCamera(frame.fov,1280/720,1,1000);
      camera.position.fromArray(frame.position);
      camera.lookAt(...frame.target);
      camera.updateMatrixWorld(true);
      // The real renderer calls this hook before collecting renderables.
      // Exercise the same high-tier selection without WebGL.
      scene.onBeforeRender(null,scene,camera);
      scene.onAfterRender(null,scene,camera);
      const activeCrowns=[];
      world.group.traverse(mesh=>{
        if(mesh.isInstancedMesh&&mesh.count&&isCrown(mesh.name)){
          activeCrowns.push({key:mesh.name,count:mesh.count,triangles:meshTriangles(mesh)});
        }
      });
      const expectedFar=new Map();
      for(const {key,x,z} of farRoots){
        const lod=selectFoliageLOD(Math.hypot(x-camera.position.x,z-camera.position.z),'high');
        const id=key+'/'+(lod==='coarse'?36:64);
        const count=expectedFar.get(id)||0;
        expectedFar.set(id,count+1);
      }
      const frustum=new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const viewBounds=new THREE.Box3(),worldBounds=new THREE.Box3(),batchKeys=[];
      let triangles=0,worldTriangles=0,willowTotal=0,willowVisible=0,pinehavenTotal=0,pinehavenVisible=0,moonfallTotal=0;
      world.group.traverseVisible(mesh=>{
        if(!mesh.isMesh)return;
        const box=meshBounds(mesh),count=meshTriangles(mesh);
        worldBounds.union(box);
        worldTriangles+=count;willowTotal+=willowTriangles(mesh);pinehavenTotal+=pinehavenTriangles(mesh);moonfallTotal+=moonfallTriangles(mesh);
        if(mesh.frustumCulled){
          if(mesh.isInstancedMesh)mesh.computeBoundingSphere();
          else mesh.geometry.computeBoundingSphere();
          if(!frustum.intersectsObject(mesh))return;
        }
        viewBounds.union(box);
        triangles+=count;willowVisible+=willowTriangles(mesh);pinehavenVisible+=pinehavenTriangles(mesh);
        if(mesh.isInstancedMesh&&mesh.name)batchKeys.push(mesh.name);
      });
      spots[season+'/'+spot.id]={
        triangles,worldTriangles,willowTotal,willowVisible,pinehavenTotal,pinehavenVisible,moonfallTotal,batchKeys,activeCrowns,expectedFar,viewBounds:bounds(viewBounds),worldBounds:bounds(worldBounds),
        playerBounds:bounds(new THREE.Box3().setFromObject(world.player))
      };
    }
  }
  return {batches,structures,spots,world};
}

// Recorded on main at 975dbdd77dd68106d5d302a1799617aa3cdda4ac, after PR #15 and before WP-1.3.
// Captured using the project's Node 24 CI runtime.
const expected=JSON.parse(readFileSync(new URL('./fixtures/world-geometry.json',import.meta.url),'utf8'));

// WP-3.6 intentionally changes crown bounds and conifer variant batching.
// Retain the original fixture for every unaffected mesh and the total
// budget; compare crown counts by species/LOD rather than by variant batch.
const isCrown=key=>key.startsWith('Voxel canopy / ')||
  /^Landscape \/ (far_)?(leaf|leafLight|twig)$/.test(key);

function crownCounts(batches){
  const totals=new Map();
  for(const {key,count,triangles} of batches.filter(b=>isCrown(b.key))){
    const lod=triangles/count, id=key+'/'+lod;
    const total=totals.get(id)||{count:0,triangles:0};
    total.count+=count;total.triangles+=triangles;totals.set(id,total);
  }
  return [...totals.entries()].sort(([a],[b])=>a.localeCompare(b));
}

test('world geometry retains the baseline outside crowns and the explicit local identity changes',()=>{
  const actual=captureWorldGeometry();
  assert.deepEqual(actual.structures,expected.structures);
  const reeds=actual.batches.filter(b=>b.key===WILLOW_REED_BATCH);
  assert.equal(reeds.length,1);
  assert.equal(reeds[0].count,willowSiteCount*willowPartsPerSite.summer);
  assert.equal(reeds[0].triangles,12*reeds[0].count);
  const amber=actual.batches.filter(b=>b.key===MOONFALL_AMBER_BATCH);
  assert.equal(amber.length,1);
  assert.equal(amber[0].count,1);
  assert.equal(amber[0].triangles,12);
  // Leave the PR #15 fixture intact. Account only for the exact authored
  // local changes; unaffected batches, counts and bounds still match.
  assert.deepEqual(actual.batches.filter(b=>!isCrown(b.key)&&b.key!==WILLOW_REED_BATCH&&b.key!==MOONFALL_AMBER_BATCH)
    .map(b=>originalBatch(b,actual.world)),expected.batches.filter(b=>!isCrown(b.key)));
  assert.deepEqual(crownCounts(actual.batches),crownCounts(expected.batches));
  assert.deepEqual(Object.keys(actual.spots),Object.keys(expected.spots));
  for(const [key,view] of Object.entries(actual.spots)){
    const baseline=expected.spots[key];
    // Near conifers and alder retain their exact baseline counts. The
    // original far conifers partition by species into 64/36-triangle LODs.
    const farConifer=({key,triangles,count})=>key.startsWith('Voxel canopy / ')&&triangles/count!==216;
    assert.deepEqual(crownCounts(view.activeCrowns.filter(b=>!farConifer(b))),
      crownCounts(expected.batches.filter(b=>!farConifer(b))),key);
    const actualFar=crownCounts(view.activeCrowns.filter(farConifer));
    const wanted=[...view.expectedFar.entries()].sort(([a],[b])=>a.localeCompare(b));
    assert.deepEqual(actualFar.map(([id,value])=>[id,value.count]),wanted,key);
    const merged=actualFar.filter(([id])=>id.endsWith('/36')).reduce((sum,[,v])=>sum+v.count,0);
    assert.ok(merged>0,key);
    const season=key.split('/')[0];
    assert.equal(view.willowTotal,12*(10+willowSiteCount*willowPartsPerSite[season]),key);
    assert.ok(view.willowVisible<=view.willowTotal,key);
    assert.equal(view.pinehavenTotal,576,key);
    assert.ok(view.pinehavenVisible<=view.pinehavenTotal,key);
    assert.equal(view.moonfallTotal,256,key);
    assert.ok(view.moonfallTotal<=576,'same local triangle allowance as Pinehaven');
    assert.equal(view.worldTriangles-view.willowTotal-view.pinehavenTotal-view.moonfallTotal,
      baseline.worldTriangles-merged*(64-36),key);
    assert.ok(view.triangles<=baseline.triangles,key);
    // Removing the easternmost dock glass can cull the remaining lantern
    // batch in Moonfall. Its original rows/bounds were checked above.
    const unchanged=k=>!isCrown(k)&&k!==WILLOW_REED_BATCH&&k!==MOONFALL_AMBER_BATCH&&k!=='Landscape / lantern';
    assert.deepEqual(view.batchKeys.filter(unchanged),baseline.batchKeys.filter(unchanged),key);
    assert.deepEqual(view.playerBounds,baseline.playerBounds,key);
    assert.deepEqual(view.worldBounds,baseline.worldBounds,key);
    assert.deepEqual(view.viewBounds,baseline.viewBounds,key);
  }
  assertMoonfallWorld(actual.world);
});

function segmentDistance(x,z,a,b){
  const dx=b.x-a.x,dz=b.z-a.z;
  const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a.x-u*dx,z-a.z-u*dz);
}

function castCorridors(groundHeight){
  return SCENE_SPOTS.flatMap(spot=>[spot.cast,...Object.values(planCastTargets(spot,groundHeight))]
    .map(target=>[spot.position,target]));
}

// The 1440x810 desktop review has a 288px desk beside the scene. Use the
// real default middle-range target, not just the wide scenery frustum.
const reviewWidth=1152,reviewHeight=810;
function willowReviewCamera(groundHeight){
  const spot=SCENE_SPOTS.find(s=>s.id==='willow');
  const targets=planCastTargets(spot,groundHeight);
  assert.ok(targets.near&&targets.mid&&targets.far);
  const frame=framingForPlay(spot,reviewWidth,reviewHeight,targets.mid);
  const camera=new THREE.PerspectiveCamera(frame.fov,reviewWidth/reviewHeight,1,1000);
  camera.position.fromArray(frame.position);
  camera.lookAt(...frame.target);camera.updateMatrixWorld(true);
  return camera;
}

function expandScreenBounds(box,point,camera){
  const ndc=point.clone().project(camera);
  assert.ok(ndc.z>-1&&ndc.z<1,'geometry in front of camera');
  box.expandByPoint(new THREE.Vector2(ndc.x,ndc.y));
}
function assertScreenFootprint(box,minWidth,minHeight){
  const size=box.getSize(new THREE.Vector2());
  assert.ok(box.min.x>-.98&&box.max.x<.98&&box.min.y>-.98&&box.max.y<.98,
    'individual detail must be inside the default scene viewport');
  assert.ok(size.x*reviewWidth/2>=minWidth,'detail needs readable screen width');
  assert.ok(size.y*reviewHeight/2>=minHeight,'detail needs readable screen height');
}

test('Willow reeds hug the visible bank and clear preset and open-water manual cast corridors',()=>{
  const group=new THREE.Group();
  const {groundHeight,bankCells,bankStep,bank}=buildTerrain(group,()=>{}, {},'summer');
  const ox=-124,oz=-112;
  const sites=buildWillowReedSites(bankCells,bankStep,ox,oz,groundHeight);
  assert.deepEqual(sites,buildWillowReedSites([...bankCells].reverse(),bankStep,ox,oz,groundHeight));
  assert.equal(sites.length,willowSiteCount);
  assert.equal(MAX_WILLOW_REED_SITES,willowSiteCount);
  assert.deepEqual(REED_PARTS_PER_SITE,willowPartsPerSite);
  for(const side of ['cabin','pier']){
    const bankCount=side==='cabin'?4:3;
    assert.equal(sites.filter(s=>s.side===side&&s.kind==='bank').length,bankCount);
    assert.equal(sites.filter(s=>s.side===side&&s.kind==='water').length,7-bankCount);
  }
  const camera=willowReviewCamera(groundHeight);
  const cellKey=(i,j)=>i+','+j;
  const cells=new Map(bankCells.map(c=>[cellKey(Math.round((c.x-ox)/bankStep),Math.round((c.z-oz)/bankStep)),c]));
  const dirs=[[1,0],[-1,0],[0,1],[0,-1]],corridors=castCorridors(groundHeight);
  const footprintCells=[];
  for(const site of sites){
    const c=cells.get(cellKey(site.i,site.j)),[dx,dz]=dirs[site.direction];
    assert.ok(c&&c.h>=0&&c.h<=2.3);
    assert.ok(!cells.has(cellKey(site.i+dx,site.j+dz)),'exposed water-facing bank cell');
    // Prevent the former out-of-frame solution: all clumps are in the
    // local bank between the cabin and pier, well inside manual reach.
    assert.ok(Math.hypot(site.x+8,site.z-8)<19);
    assert.ok(site.x>=-25&&site.x<=-10.8&&site.z>=13.8&&site.z<=21.5);
    assert.ok(Math.abs(site.x+8)>=2.8);
    assert.ok(Math.hypot(site.x+11.5,site.z-16)>=2.65);
    assert.ok(Math.abs(site.x+20)>=6.2||Math.abs(site.z-22)>=5.4);
    for(const [a,b] of corridors)
      assert.ok(segmentDistance(site.x,site.z,a,b)>REED_RADIUS+CAST_CLEARANCE);
    const wet=site.kind==='water';
    footprintCells.push([site.cellX+(wet?dx*bankStep:0),site.cellZ+(wet?dz*bankStep:0)]);
    if(wet){
      assert.ok(groundHeight(site.x,site.z)<0);
      assert.ok(site.y<0);
      // Root lies in the first water cell, less than half a unit past
      // its exposed bank face. No offshore islands of reeds.
      assert.ok(Math.hypot(site.x-site.cellX,site.z-site.cellZ)-bankStep/2<=.49);
    }else assert.ok(Math.abs(site.y-c.h-.30)<1e-9);
    // Independent Cartesian sampling, not the generator's angular scan.
    // Manual targets in the first water-cell fringe are allowed; targets
    // in open water must never have the reed envelope along their path.
    for(const {position:p} of SCENE_SPOTS){
      if(Math.hypot(site.x-p.x,site.z-p.z)>26+REED_RADIUS)continue;
      for(let x=p.x-26;x<=p.x+26;x+=.25)for(let z=p.z-26;z<=p.z+26;z+=.25){
        const d=Math.hypot(x-p.x,z-p.z);
        if(d<=4||d>26||segmentDistance(site.x,site.z,p,{x,z})>REED_RADIUS||
          groundHeight(x,z)>=0)continue;
        const i=Math.round((x-ox)/bankStep),j=Math.round((z-oz)/bankStep);
        const fringe=[-1,0,1].some(a=>[-1,0,1].some(b=>cells.has(cellKey(i+a,j+b))));
        assert.ok(fringe,'open-water manual cast corridor intersects a reed pocket');
      }
    }
  }
  for(let i=0;i<sites.length;i++)for(let j=0;j<i;j++)
    assert.ok(Math.hypot(sites[i].x-sites[j].x,sites[i].z-sites[j].z)>2*REED_RADIUS);

  const meshes=group.children.filter(m=>m.name===WILLOW_REED_BATCH);
  assert.equal(meshes.length,1);
  const mesh=meshes[0],geometry=mesh.geometry,material=mesh.material,matrices=mesh.instanceMatrix;
  const dummy=new THREE.Object3D(),matrix=new THREE.Matrix4(),corner=new THREE.Vector3();
  assert.ok(mesh.isInstancedMesh&&mesh.receiveShadow&&!mesh.castShadow);
  assert.equal(meshTriangles(mesh),1680);
  const summerColor=mesh.instanceColor.array.slice();
  for(const season of ['summer','autumn','winter','spring','summer']){
    bank.setSeason(season);
    const parts=buildWillowReedParts(sites,season),perSite=willowPartsPerSite[season];
    assert.deepEqual(parts,buildWillowReedParts(sites,season));
    assert.equal(mesh.count,sites.length*perSite);
    assert.equal(mesh.count,parts.length);
    assert.equal(meshTriangles(mesh),12*parts.length);
    assert.equal(mesh.geometry,geometry);assert.equal(mesh.material,material);
    assert.equal(mesh.instanceMatrix,matrices);
    assert.equal(parts.filter(p=>p.role==='snow').length,season==='winter'?sites.length:0);
    if(season==='autumn'||season==='winter')
      assert.notDeepEqual(mesh.instanceColor.array.slice(0,mesh.count*3),summerColor.slice(0,mesh.count*3));
    const screenBounds=sites.map(()=>new THREE.Box2());
    for(let i=0;i<parts.length;i++){
      const part=parts[i],siteIndex=Math.floor(i/perSite),site=sites[siteIndex];
      const [cellX,cellZ]=footprintCells[siteIndex];
      dummy.position.set(part.x,part.y,part.z);dummy.scale.set(part.sx,part.sy,part.sz);
      dummy.rotation.set(0,part.yaw,part.tilt,'YXZ');dummy.updateMatrix();
      mesh.getMatrixAt(i,matrix);
      for(let j=0;j<16;j++)assert.ok(Math.abs(matrix.elements[j]-dummy.matrix.elements[j])<.00001);
      for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
        corner.set(x,y,z).applyMatrix4(matrix);
        assert.ok(Math.hypot(corner.x-site.x,corner.z-site.z)<=REED_RADIUS);
        assert.ok(Math.abs(corner.x-cellX)<=bankStep/2+1e-5);
        assert.ok(Math.abs(corner.z-cellZ)<=bankStep/2+1e-5);
        for(const [a,b] of corridors)
          assert.ok(segmentDistance(corner.x,corner.z,a,b)>CAST_CLEARANCE);
        expandScreenBounds(screenBounds[siteIndex],corner,camera);
      }
    }
    // Guard against nominally visible batches with all clumps off-screen,
    // or tiny clumps which disappear at normal review distance.
    for(const box of screenBounds)
      assertScreenFootprint(box,season==='winter'?8:14,season==='winter'?20:season==='autumn'?24:28);
  }
  assert.deepEqual(mesh.instanceColor.array,summerColor);
});

test('Willow-only cedar contrast and readable plank ends preserve existing dock transforms',()=>{
  const entries=[],emit=(...args)=>entries.push(args);
  const docks=buildDocks(emit,rand,()=>{},()=>{});
  const again=[];
  assert.deepEqual(buildDocks((...args)=>again.push(args),rand,()=>{},()=>{}),docks);
  assert.deepEqual(again,entries);
  const marks=entries.slice(-10),original=entries.slice(0,-10);
  assert.equal(marks.filter(p=>p[0]==='woodDark').length,8);
  assert.equal(marks.filter(p=>p[0]==='metal').length,2);
  const d=docks[0],corridors=SCENE_SPOTS.map(spot=>[spot.position,spot.cast]);
  const {groundHeight}=buildTerrain(new THREE.Group(),()=>{}, {},'summer');
  const camera=willowReviewCamera(groundHeight);
  const pitch=d.length/Math.round(d.length/.65);
  for(const [key,x,y,z,sx,sy,sz,tone,yaw] of marks){
    assert.ok(z>10.5&&z<d.cz+d.length/2);
    assert.ok(Math.abs(x-d.cx)+sx/2<d.width/2);
    assert.ok(y-sy/2>=.959&&y+sy/2<.98);
    assert.equal(yaw,d.angle);
    for(const [a,b] of corridors)
      assert.ok(segmentDistance(x,z,a,b)>CAST_CLEARANCE+Math.hypot(sx,sz)/2);
    if(key==='woodDark'){
      assert.ok(sx>=.86&&sx<=1.22&&sz>=.55&&sz<pitch);
      assert.ok(Math.abs(x-d.cx)+sx/2>d.width/2-.04,'wear reaches the plank end');
      assert.ok(tone>=.94&&tone<=1.16);
      const plank=(z-(d.cz-d.length/2))/pitch-.5;
      assert.ok(Math.abs(plank-Math.round(plank))<1e-8);
      const screen=new THREE.Box2();
      for(const a of [-1,1])for(const b of [-1,1])
        expandScreenBounds(screen,new THREE.Vector3(x+a*sx/2,y+sy/2,z+b*sz/2),camera);
      assertScreenFootprint(screen,24,14);
    }else assert.ok(tone>0&&tone<=1);
  }
  for(let index=0;index<docks.length;index++){
    const {cx,cz,length,width,angle}=docks[index],planks=Math.round(length/.65);
    const cos=Math.cos(angle),sin=Math.sin(angle),tints=[];
    for(let i=0;i<planks;i++){
      const v=-length/2+(i+.5)*length/planks,x=cx+v*sin,z=cz+v*cos;
      const p=original.find(row=>row[0]===(i%4?'wood':'woodLight')&&row[2]===.82&&
        Math.abs(row[1]-x)<1e-9&&Math.abs(row[3]-z)<1e-9);
      assert.ok(p);
      assert.deepEqual(p.slice(4,7),[width,.28,length/planks-.035]);
      assert.equal(p[8],angle);
      if(index)assert.equal(p[7],.9+rand(i,cx)*.15);
      else{
        assert.ok(p[7]>=.58&&p[7]<=1.31);
        tints.push(p[7]);
      }
    }
    if(!index){
      assert.ok(new Set(tints).size>20);
      // The first 23 planks span the visible deck. Demand meaningful
      // variation between full planks of the same material, not merely
      // a few tiny accessories or the pre-existing light-wood cadence.
      const visible=tints.slice(0,23),cedar=visible.filter((_,i)=>i%4!==0);
      assert.ok(Math.min(...cedar)<.68&&Math.max(...cedar)>1.14);
      assert.ok(Math.max(...cedar)-Math.min(...cedar)>.50);
      assert.ok(visible.slice(1).filter((v,i)=>Math.abs(v-visible[i])>.22).length>=6);
    }
  }
});


test('Pinehaven root fans attach to planted conifers and fractured rocks hug exposed bank faces',()=>{
  const group=new THREE.Group(),entries=[],emit=(...args)=>entries.push(args);
  const {groundHeight,land,bankCells,bankStep}=buildTerrain(group,emit,{},'summer');
  const rockSites=buildPinehavenRockSites(bankCells,bankStep);
  assert.equal(rockSites.length,5);
  assert.deepEqual(rockSites,buildPinehavenRockSites([...bankCells].reverse(),bankStep));
  const rocks=buildPinehavenRockParts(rockSites,groundHeight);
  assert.deepEqual(rocks,buildPinehavenRockParts(rockSites,groundHeight));
  const args=p=>[p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt];
  assert.equal(rocks.length,18);
  assert.deepEqual(entries.slice(-18),rocks.map(args));
  const cellKey=(i,j)=>i+','+j;
  const cells=new Map(bankCells.map(c=>[cellKey(Math.round((c.x+124)/bankStep),
    Math.round((c.z+112)/bankStep)),c]));
  for(const s of rockSites){
    assert.ok(cells.has(cellKey(s.i,s.j)));
    assert.ok(!cells.has(cellKey(s.i+s.dx,s.j+s.dz)));
    assert.ok(s.h>=0&&s.h<=2.3);
    const parts=rocks.filter(p=>p.site===s.id);
    const index=Number(s.id.slice(5));
    assert.equal(parts.length,index%2===0?4:3);
    assert.equal(parts.filter(p=>p.key==='stoneDark').length,index===2?2:1);
    const [footing,slab,fragment]=parts;
    assert.ok(groundHeight(footing.x,footing.z)<0,'footing reaches the water');
    assert.ok(groundHeight(fragment.x,fragment.z)<0&&fragment.y<.5,'wet fragment');
    assert.ok(footing.y-footing.sy*.5*Math.cos(footing.tilt)<0,'partly submerged footing');
    assert.ok(slab.sy>1.5&&Math.abs(slab.tilt)>=.48,'readable tilted slab');
    assert.ok(slab.y+slab.sy*.5*Math.cos(slab.tilt)>s.h+.32+.25,'slab rises above the bank lip');
    assert.ok(slab.tone>footing.tone+.4,'contrast between fracture and wet footing');
    assert.ok(Math.hypot(fragment.x-s.x,fragment.z-s.z)<3,'fragment stays at bank');
  }

  assert.ok(Math.max(...rockSites.map(s=>s.scale))/Math.min(...rockSites.map(s=>s.scale))>=1.3);
  for(let i=0;i<rockSites.length;i++)for(let j=0;j<i;j++){
    const a=rockSites[i],b=rockSites[j];
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>4,'distinct rock pockets, not a continuous wall');
  }

  const before=entries.length;
  const forest=placeForest(group,{},emit,{bark:'far_bark',leaf:'far_leaf',leafLight:'far_leafLight',twig:'far_twig'},
    groundHeight,land,bankStep);
  const forestEntries=entries.slice(before);
  const rootsEmitted=forestEntries.slice(-18);
  // Only the existing, upright conifer trunks (not ground reeds or roots).
  const trees=forestEntries.slice(0,-18).filter(p=>p[0]==='bark'&&p.length===8&&p[5]>1&&p[4]===p[6]&&p[7]===.88)
    .map(p=>({x:p[1],y:p[2]-p[5]/2,z:p[3]}));
  const rootSites=buildPinehavenRootSites(trees);
  assert.equal(rootSites.length,2);
  assert.deepEqual(rootSites,buildPinehavenRootSites([...trees].reverse()));
  const roots=buildPinehavenRootParts(rootSites,groundHeight,bankStep);
  assert.equal(roots.length,18);
  assert.deepEqual(roots,buildPinehavenRootParts(rootSites,groundHeight,bankStep));
  // Reconstructing a root from trunk centre and length can round by an ulp.
  for(const [i,part] of roots.entries()){
    const actual=rootsEmitted[i],wanted=args(part);
    assert.equal(actual[0],'bark');
    for(let j=1;j<wanted.length;j++)assert.ok(Math.abs(actual[j]-wanted[j])<1e-9);
  }
  const pines=SCENE_SPOTS.find(s=>s.id==='pines'),targets=planCastTargets(pines,groundHeight);
  assert.ok(targets.near&&targets.mid&&targets.far);
  const frame=framingForPlay(pines,reviewWidth,reviewHeight,targets.mid);
  const camera=new THREE.PerspectiveCamera(frame.fov,reviewWidth/reviewHeight,1,1000);
  camera.position.fromArray(frame.position);camera.lookAt(...frame.target);camera.updateMatrixWorld(true);
  const corridors=castCorridors(groundHeight);
  const sightlines=Object.values(targets).flatMap(target=>{
    const f=framingForPlay(pines,reviewWidth,reviewHeight,target),[x,,z]=f.position;
    return [[{x,z},pines.position],[{x,z},target]];
  });
  const screenBounds=new Map([...rockSites,...rootSites].map(s=>[s.id,new THREE.Box2()]));
  const dummy=new THREE.Object3D(),corner=new THREE.Vector3();
  for(const part of [...rocks,...roots]){
    dummy.position.set(part.x,part.y,part.z);dummy.scale.set(part.sx,part.sy,part.sz);
    dummy.rotation.set(0,part.yaw,part.tilt,'YXZ');dummy.updateMatrix();
    // The chipped cylinder is contained by this conservative local cube.
    // Bark is the original unit box. Check the entire rotated envelope.
    const extent=part.key==='bark'?.5:.75;
    for(const x of [-extent,extent])for(const y of [-extent,extent])for(const z of [-extent,extent]){
      corner.set(x,y,z).applyMatrix4(dummy.matrix);
      for(const [a,b] of [...corridors,...sightlines])
        assert.ok(segmentDistance(corner.x,corner.z,a,b)>PINEHAVEN_CLEARANCE,part.site);
      assert.ok(corner.x<-58.5||corner.x>-40.5||Math.abs(corner.z+22)>1.55,part.site);
      expandScreenBounds(screenBounds.get(part.site),corner,camera);
    }
  }
  // The first pass passed a tiny silhouette test while disappearing in
  // review. Require a readable footprint on the left of the default frame
  // for every individual pocket/fan, not just the full landscape batch.
  for(const s of rockSites){
    const box=screenBounds.get(s.id);
    assertScreenFootprint(box,60,45);
    assert.ok(box.max.x<-.15,'left of the dock/float framing');
  }
  for(const s of rootSites){
    const box=screenBounds.get(s.id);
    assertScreenFootprint(box,95,55);
    assert.ok(box.max.x<-.24,'left bank root flare');
  }
  const nearPockets=rockSites.filter(s=>s.z>-22).map(s=>screenBounds.get(s.id).getCenter(new THREE.Vector2()));
  assert.equal(nearPockets.length,3);
  for(let i=0;i<nearPockets.length;i++)for(let j=0;j<i;j++)
    assert.ok(Math.abs(nearPockets[i].x-nearPockets[j].x)*reviewWidth/2>85,'separate near-bank silhouettes');
  for(const s of rootSites){
    const fan=roots.filter(p=>p.site===s.id);
    assert.equal(fan.length,9);
    for(let i=0;i<fan.length;i+=3){
      assert.ok(fan[i].sx>fan[i+1].sx&&fan[i+1].sx>fan[i+2].sx);
      assert.ok(fan[i].sx>=1.1&&fan[i+1].sx>=.8&&fan[i+2].sx>=.5,'chunky taper');
      assert.ok(Math.hypot(fan[i].x-s.x,fan[i].z-s.z)<1,'root starts at trunk');
      assert.ok(Math.hypot(fan[i+2].x-s.x,fan[i+2].z-s.z)>4.2,'root fans toward shore');
      const floor=p=>groundHeight(-124+Math.round((p.x+124)/bankStep)*bankStep,
        -112+Math.round((p.z+112)/bankStep)*bankStep)+.32;
      // Guard against long but almost buried beams: the root's middle
      // really arches above the rendered shelf, then returns into the bank.
      assert.ok(fan[i].y-floor(fan[i])>1,'raised trunk flare');
      assert.ok(fan[i+1].y-floor(fan[i+1])>=.64,'exposed root arch');
      const tip=fan[i+2];
      assert.ok(floor(tip)>0&&Math.abs(tip.y-floor(tip))<.8,'root follows bank shelf');
      const end=new THREE.Vector3(0,tip.sy/2-.135,0).applyEuler(
        new THREE.Euler(0,tip.yaw,tip.tilt,'YXZ')).add(new THREE.Vector3(tip.x,tip.y,tip.z));
      assert.ok(Math.abs(end.y-floor(end))<.03,'taper ends in the actual shelf');
    }
  }

  // Verify the tint on the actual shared canopy instances, including the
  // original unmodified trees elsewhere; green/wood and season are preserved.
  const matrix=new THREE.Matrix4(),color=new THREE.Color();
  let cooled=0,unchanged=0,regionalTrees=0;
  const colors=[];
  for(const mesh of group.children.filter(m=>m.name.startsWith('Voxel canopy / ')&&m.count)){
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,color);
      const [x,,z]=matrix.elements.slice(12,15);
      // Position variation is seeded at 1/1024. Use the full-precision
      // authored root for near trees when available.
      const tree=trees.find(t=>Math.abs(t.x-x)<1e-5&&Math.abs(t.z-z)<1e-5);
      if(!tree)continue;
      const weight=pinehavenCanopyWeight(tree.x,tree.z);
      const {value,hue}=treeCrownVariation(tree.x,tree.z,CONIFER_VARIANTS);
      const expected=[value*(1+hue)*(1-.13*weight),value,value*(1-hue)*(1+.48*weight)].map(Math.fround);
      assert.deepEqual(color.toArray(),expected);
      if(tree.x>=-100&&tree.x<=-55&&tree.z>=-48&&tree.z<=2){
        // Cover the inland trees as well as the two shoreline root sites.
        assert.equal(weight,1,'consistent tint throughout Pinehaven woodland');
        regionalTrees++;
      }
      if(weight>.99){
        cooled++;
        // Compare relative to the original hue, not a single species color.
        // These bounds deliberately reject the saturated first revision.
        assert.ok(color.r/(value*(1+hue))>=.869&&color.r/(value*(1+hue))<=.872);
        assert.ok(color.b/(value*(1-hue))>=1.474&&color.b/(value*(1-hue))<=1.481);
      }
      if(weight===0)unchanged++;
    }
    colors.push([mesh,mesh.instanceColor.array.slice()]);
  }
  assert.ok(cooled>=regionalTrees&&regionalTrees>=6&&unchanged>0);
  // Full strength across shoreline, mid-forest and inland slopes, then a
  // smooth fade toward other fishing spots, not a small near-shore island.
  for(const [x,z] of [[-43,-22],[-64,-23],[-46,-23],[-98,-45],[-110,-15],[-76,-60],[-76,12]])
    assert.equal(pinehavenCanopyWeight(x,z),1);
  for(const [x,z] of [[-8,8],[-20,22],[36,-40]])
    assert.equal(pinehavenCanopyWeight(x,z),0);
  const fringe=[-34,-28,-22,-16,-10,-7].map(x=>pinehavenCanopyWeight(x,-23));
  assert.equal(fringe[0],1);
  assert.equal(fringe.at(-1),0);
  for(let i=1;i<fringe.length;i++)assert.ok(fringe[i]<fringe[i-1],'gradual regional falloff');
  // No discontinuity at either edge of the feather.
  for(const distance of [1,1.55]){
    const a=pinehavenCanopyWeight(-76+44*(distance-.001),-23);
    const b=pinehavenCanopyWeight(-76+44*(distance+.001),-23);
    assert.ok(Math.abs(a-b)<.00002);
  }
  for(const season of ['spring','autumn','winter','summer']){
    forest.setSeason(season);
    for(const [mesh,original] of colors)assert.deepEqual(mesh.instanceColor.array,original);
    const mesh=colors[0][0];
    assert.equal(mesh.material.uniforms.winter.value,season==='winter'?1:0);
    if(season==='autumn'){
      const tip=mesh.material.uniforms.tipColor.value;
      assert.equal(tip.getHexString(),'8e9856','original seasonal tip palette');
      // Preserve the seasonal olive-green tip palette, with a modest
      // increase in blue relative to green (well short of teal).
      const blue=tip.b*1.48/tip.g,red=tip.r*.87/tip.g;
      assert.ok(blue>.35&&blue<.55);
      assert.ok(red>.65&&red<.85);
    }
  }
});


test('Moonfall ledges are deterministic, tied to the island lip and clear the dock, cast and play sightlines',()=>{
  const group=new THREE.Group(),entries=[];
  const {groundHeight}=buildTerrain(group,(...args)=>entries.push(args),{},'summer');
  const layout=buildMoonfallLayout(),{rocks,housing,amber}=layout;
  assert.deepEqual(layout,buildMoonfallLayout());
  assert.equal(rocks.length,8);assert.equal(housing.length,7);
  assert.equal(rocks.filter(p=>p.key==='stone').length,5);
  assert.equal(rocks.filter(p=>p.key==='stoneDark').length,3);
  const args=p=>[p.key,p.x,p.y,p.z,p.sx,p.sy,p.sz,p.tone,p.yaw,p.tilt];
  // Pinehaven remains the final 18 emitted rocks. Match every new row.
  assert.deepEqual(entries.slice(-18-15,-18),[...rocks,...housing].map(args));
  const [footing,middle,crown]=rocks;
  assert.ok(footing.y-footing.sy/2<0,'submerged footing');
  assert.ok(rocks.some(p=>groundHeight(p.x-p.sx*.45,p.z)<0),'west edge reaches water');
  const tie=rocks.find(p=>p.role==='bank tie');
  assert.ok(groundHeight(tie.x,tie.z)>0,'formation ties into the existing islet');
  assert.ok(Math.hypot(crown.x-tie.x,crown.z-tie.z)<2);
  assert.ok(footing.sx>middle.sx&&middle.sx>crown.sx&&crown.sx>=2.7);
  assert.ok(footing.sz>middle.sz&&middle.sz>crown.sz);
  assert.ok(middle.y-footing.y>=1&&crown.y-middle.y>=1);
  assert.ok(footing.x<middle.x&&middle.x<crown.x&&footing.z>middle.z&&middle.z>crown.z);
  assert.ok(footing.y+footing.sy/2>middle.y-middle.sy/2);
  assert.ok(middle.y+middle.sy/2>crown.y-crown.sy/2);
  assert.ok(middle.tone-footing.tone>.35&&crown.tone-footing.tone>.5);
  assert.equal(amber.x,crown.x);assert.equal(amber.z,crown.z);
  assert.ok(amber.y>crown.y+crown.sy/2);

  const spot=SCENE_SPOTS.find(s=>s.id==='moonfall'),targets=planCastTargets(spot,groundHeight);
  assert.ok(targets.near&&targets.mid&&targets.far);
  const sightlines=Object.values(targets).flatMap(target=>{
    const frame=framingForPlay(spot,reviewWidth,reviewHeight,target),[x,,z]=frame.position;
    return [[{x,z},spot.position],[{x,z},target]];
  });
  const corridors=[...castCorridors(groundHeight),...sightlines];
  const corner=new THREE.Vector3();
  for(const p of [...rocks,...housing,amber]){
    const matrix=partMatrix(p),extent=p.key.startsWith('stone')?.75:.5;
    for(const x of [-extent,extent])for(const y of [-extent,extent])for(const z of [-extent,extent]){
      corner.set(x,y,z).applyMatrix4(matrix);
      for(const [a,b] of corridors)
        assert.ok(segmentDistance(corner.x,corner.z,a,b)>MOONFALL_CLEARANCE,p.role);
      assert.ok(corner.x<34.3-MOONFALL_CLEARANCE||corner.x>45.7+MOONFALL_CLEARANCE||
        Math.abs(corner.z+40)>1.55+MOONFALL_CLEARANCE,'clear full dock and access: '+p.role);
    }
  }
});

// Use uploaded instance matrices and real geometry vertices, rather than a
// generous bounding cube, to demand a readable default-camera silhouette.
function assertMoonfallWorld(world){
  const {rocks,housing,amber}=buildMoonfallLayout();
  const spot=SCENE_SPOTS.find(s=>s.id==='moonfall'),targets=planCastTargets(spot,world.groundHeight);
  assert.ok(targets.near&&targets.mid&&targets.far);
  const frame=framingForPlay(spot,reviewWidth,reviewHeight,targets.mid);
  const camera=new THREE.PerspectiveCamera(frame.fov,reviewWidth/reviewHeight,1,1000);
  camera.position.fromArray(frame.position);camera.lookAt(...frame.target);camera.updateMatrixWorld(true);
  const matrix=new THREE.Matrix4(),corner=new THREE.Vector3(),color=new THREE.Color();
  function footprint(p,mesh){
    const wanted=partMatrix(p),indices=[];
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      if(matchesMatrix(matrix,wanted))indices.push(i);
    }
    assert.equal(indices.length,1,'exact authored instance: '+p.role);
    mesh.getMatrixAt(indices[0],matrix);
    if(mesh.instanceColor){
      mesh.getColorAt(indices[0],color);
      assert.deepEqual(color.toArray(),[p.tone,p.tone,p.tone].map(Math.fround));
    }
    const screen=new THREE.Box2(),positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)
      expandScreenBounds(screen,corner.fromBufferAttribute(positions,i).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld),camera);
    return screen;
  }
  const ledges=new THREE.Box2(),tiers=[];
  for(const [i,p] of rocks.entries()){
    const mesh=world.group.getObjectByName('Landscape / '+p.key);
    const screen=footprint(p,mesh);ledges.union(screen);
    if(i<3){assertScreenFootprint(screen,42,18);tiers.push(screen);}
  }
  assertScreenFootprint(ledges,105,75);
  for(let i=1;i<tiers.length;i++)
    assert.ok((tiers[i].max.y-tiers[i-1].max.y)*reviewHeight/2>=14,'separate readable tread heights');
  for(const p of housing)footprint(p,world.group.getObjectByName('Landscape / metal'));

  const cores=[],lights=[];
  world.group.traverse(o=>{
    if(o.name===MOONFALL_AMBER_BATCH)cores.push(o);
    if(o.isLight&&o.position.x>30&&o.position.z<-30)lights.push(o);
  });
  assert.equal(cores.length,1);assert.equal(lights.length,1);
  const [core]=cores,[light]=lights;
  assert.equal(core.count,1);assert.equal(meshTriangles(core),12);
  const screen=footprint(amber,core);
  assertScreenFootprint(screen,8,8);
  const player=new THREE.Vector3(spot.position.x,2.2,spot.position.z).project(camera);
  const target=new THREE.Vector3(targets.mid.x,.3,targets.mid.z).project(camera);
  assert.ok(screen.min.x>Math.max(player.x,target.x)+.12,'amber clear of angler and float');
  assert.ok(screen.min.y>tiers[2].max.y-.05,'amber sits visibly on the crown');
  assert.equal(light.name,MOONFALL_LIGHT);assert.ok(light.isPointLight&&!light.castShadow);
  assert.deepEqual(light.position.toArray(),[amber.x,amber.y,amber.z]);
  assert.equal(light.distance,1.8);assert.equal(light.decay,2);
  assert.ok(light.position.y-light.distance>1,'light cutoff never reaches water');
  assert.ok(!world.lanterns.includes(light),'not boosted by shared dock animation');
  const old=world.group.getObjectByName('Landscape / lantern');
  assert.equal(old.count,4);
  assert.ok(world.lanternPositions.every(p=>p.x<30||p.z>-30),'no second glowing dock glass');
  const material=core.material;
  assert.ok(material.isMeshBasicMaterial&&material.toneMapped&&!material.transparent);
  assert.equal(material.opacity,1);assert.equal(material.blending,THREE.NormalBlending);
  assert.ok(!core.castShadow&&!core.receiveShadow);
  for(const season of ['spring','summer','autumn','winter']){
    for(const hour of [12,17.5,19.5,23,0]){
      world.update(7,.016,lightingAt(hour,season));
      assert.equal(core.material,material);
      assert.deepEqual(material.color.toArray(),MOONFALL_AMBER_RGB);
      const [r,g,b]=material.color.toArray();
      assert.ok(r<=.18&&r>3*g&&g>4*b);
      assert.ok(.2126*r+.7152*g+.0722*b<.075,'bounded linear luminance');
      assert.equal(light.intensity,.18,'no dusk/night boost or flicker');
    }
  }
}
