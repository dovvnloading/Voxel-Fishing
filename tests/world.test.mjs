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
import { selectFoliageLOD } from '../src/landscape.js';

// WP-3.8 adds precisely eight weathered cedar ends and two repair nails to the
// existing material batches. No other counts or bounds are exempted.
const dockAdditions=new Map([['Landscape / woodDark',8],['Landscape / metal',2]]);
const willowSiteCount=14;
const willowPartsPerSite={spring:10,summer:10,autumn:6,winter:4};

function originalBatch(b){
  const extra=dockAdditions.get(b.key)||0;
  return {...b,count:b.count-extra,triangles:b.triangles-12*extra};
}
function willowTriangles(mesh){
  if(!mesh.isInstancedMesh)return 0;
  return mesh.name===WILLOW_REED_BATCH?meshTriangles(mesh):12*(dockAdditions.get(mesh.name)||0);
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
      let triangles=0,worldTriangles=0,willowTotal=0,willowVisible=0;
      world.group.traverseVisible(mesh=>{
        if(!mesh.isMesh)return;
        const box=meshBounds(mesh),count=meshTriangles(mesh);
        worldBounds.union(box);
        worldTriangles+=count;willowTotal+=willowTriangles(mesh);
        if(mesh.frustumCulled){
          if(mesh.isInstancedMesh)mesh.computeBoundingSphere();
          else mesh.geometry.computeBoundingSphere();
          if(!frustum.intersectsObject(mesh))return;
        }
        viewBounds.union(box);
        triangles+=count;willowVisible+=willowTriangles(mesh);
        if(mesh.isInstancedMesh&&mesh.name)batchKeys.push(mesh.name);
      });
      spots[season+'/'+spot.id]={
        triangles,worldTriangles,willowTotal,willowVisible,batchKeys,activeCrowns,expectedFar,viewBounds:bounds(viewBounds),worldBounds:bounds(worldBounds),
        playerBounds:bounds(new THREE.Box3().setFromObject(world.player))
      };
    }
  }
  return {batches,structures,spots};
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

test('world geometry retains the baseline outside crowns and the explicit Willow additions',()=>{
  const actual=captureWorldGeometry();
  assert.deepEqual(actual.structures,expected.structures);
  const reeds=actual.batches.filter(b=>b.key===WILLOW_REED_BATCH);
  assert.equal(reeds.length,1);
  assert.equal(reeds[0].count,willowSiteCount*willowPartsPerSite.summer);
  assert.equal(reeds[0].triangles,12*reeds[0].count);
  // Leave the PR #15 fixture intact. Subtract only the known Willow
  // dock additions, retaining their original batch bounds exactly.
  assert.deepEqual(actual.batches.filter(b=>!isCrown(b.key)&&b.key!==WILLOW_REED_BATCH).map(originalBatch),
    expected.batches.filter(b=>!isCrown(b.key)));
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
    assert.equal(view.worldTriangles-view.willowTotal,baseline.worldTriangles-merged*(64-36),key);
    assert.ok(view.triangles<=baseline.triangles,key);
    assert.deepEqual(view.batchKeys.filter(k=>!isCrown(k)&&k!==WILLOW_REED_BATCH),
      baseline.batchKeys.filter(k=>!isCrown(k)),key);
    assert.deepEqual(view.playerBounds,baseline.playerBounds,key);
    assert.deepEqual(view.worldBounds,baseline.worldBounds,key);
    assert.deepEqual(view.viewBounds,baseline.viewBounds,key);
  }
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
