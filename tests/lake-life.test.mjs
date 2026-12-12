import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { SCENE_SPOTS } from '../src/composition.js';
import { buildTerrain } from '../src/world/terrain.js';
import { pools, loonPose, addLoons } from '../src/world/loons.js';
import { PAD } from '../src/world/motion.js';
import { growSpruce, buildLakeside } from '../src/world/lakeside.js';
import { buildTimberline } from '../src/landscape.js';
import { dressAngler } from '../src/world/angler.js';
import { createLakeFinish } from '../src/finish.js';
import { leaderReach } from '../src/water-detail.js';

test('swimming pairs and wakes clear the bank and all manual casts throughout their circuit',()=>{
  const {groundHeight}=buildTerrain(new Group(),()=>{},{},'summer');
  const group=new Group(),swim=addLoons(group);
  for(let i=0;i<=200;i++){
    const time=i*.18;
    swim(i===0?0:.18,{season:'summer'},false);
    for(const pool of pools){
      const a=loonPose(pool,time),b=loonPose(pool,time,true);
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>1.8);
      for(const {x,z} of [a,b]){
        for(const {position} of SCENE_SPOTS){
          assert.ok(Math.hypot(position.x-x,position.z-z)>26+1.1);
        }
        for(let j=0;j<12;j++){
          const angle=j*Math.PI/6;
          assert.ok(groundHeight(x+1.1*Math.cos(angle),z+1.1*Math.sin(angle))<0);
        }
      }
    }
    for(const wake of group.children.filter(node=>node.name==='Loon wake')){
      const vertices=wake.geometry.attributes.position;
      for(let j=0;j<vertices.count;j+=3){
        assert.ok(groundHeight(vertices.getX(j),vertices.getZ(j))<0);
      }
    }
  }
});

test('loons dive in turn and return to the surface as the partner swims on',()=>{
  const scene=new Group(),swim=addLoons(scene);
  const [lead,partner]=scene.children.filter(node=>node.name==='Loon');
  let submerged=false,surfaced=false;
  for(let i=0;i<185;i++){
    swim(.1,{season:'summer',daylight:1},false);
    if(lead.position.y<-.8)submerged=true;
    if(submerged&&lead.position.y>-.05)surfaced=true;
    assert.ok(Math.max(lead.position.y,partner.position.y)>-.05);
  }
  assert.ok(submerged&&surfaced);
});

test('motion freeze holds the swimming pose and wake while daylight and seasons still change',()=>{
  const group=new Group(),swim=addLoons(group);
  const bird=group.getObjectByName('Loon'),wake=group.getObjectByName('Loon wake');
  swim(1,{season:'summer',daylight:1},false);
  const position=bird.position.clone(),opacity=wake.material.opacity;
  const buffer=wake.geometry.attributes.position,version=buffer.version;
  swim(2,{season:'autumn',daylight:0},true);
  assert.ok(bird.position.equals(position));
  assert.equal(buffer.version,version);
  assert.ok(wake.material.opacity<opacity);
  swim(2,{season:'winter'},false);
  assert.ok(group.children.every(node=>!node.visible));
  swim(1,{season:'spring'},false);
  assert.ok(group.children.every(node=>node.visible));
  assert.ok(!bird.position.equals(position));
  assert.ok(buffer.version>version);
});

test('tree crowns clear the cabin through a gust and shore flowers grow on open turf',()=>{
  const stones=[];
  function recordStone(kind,x,y,z,w,h,d){
    if(kind==='stone'||kind==='stoneDark')
      stones.push({x,z,top:y+h*.67,radius:.67*Math.max(w,d)});
  }
  const {groundHeight,bankCells}=buildTerrain(new Group(),recordStone,{},'summer');
  const flowers=new Set(),reeds=new Set();
  let trees=0;
  buildLakeside((kind,x,y,z,w,h,d,tint,yaw,tilt,post,tip,root)=>{
    if(root?.[3]>0){
      // Bound the rotated branch and reserve extra space for peak wind.
      const reach=.5*Math.hypot(w+h*Math.abs(Math.sin(tilt||0)),d)+.97;
      const near=Math.abs(z+1)<6.3+reach&&Math.abs(x+34)<5.46+reach;
      assert.ok(!near||y-h*.5>10.75||y+h*.5<2.75,kind+' at '+[x,y,z]);
      trees++;
    }
    recordStone(kind,x,y,z,w,h,d);
    if((kind==='foxglove'||kind==='flower')&&root&&root[3]!==PAD)flowers.add(root);
    if(x< -6.8||x>3||z<4||z>16)return;
    if(kind==='reed'&&root)reeds.add(root);
    assert.notEqual(kind,'moss','no floating plates on the sloping dock stones');
  },groundHeight,bankCells);
  assert.ok(trees>0&&reeds.size>0);
  assert.ok([...flowers].some(([x,,z])=>x<0&&x>-7&&z>12));
  assert.ok([...flowers].some(([x,,z])=>x>0&&z>5&&z<10));
  for(const [x,y,z] of flowers){
    const soil=bankCells.find(c=>Math.hypot(c.x-x,c.z-z)<.001);
    assert.ok(soil&&y<=soil.h+.32&&y>soil.h+.27,'roots just below the turf');
    assert.ok(stones.every(s=>s.top<y||Math.hypot(x-s.x,z-s.z)>s.radius+.17),
      'bare ground around flowers at '+[x,z]);
  }
  for(const [x,,z] of reeds){
    assert.ok(groundHeight(x,z)<0,'reed root in open water');
    for(const stone of stones){
      assert.ok(Math.hypot(x-stone.x,z-stone.z)>stone.radius+.84,'clearance around the waving reed bed');
    }
  }
});

test('spruce tiers taper, carry snow on the branches and expose only their outer tips',()=>{
  function plant(seed,height=1,x=0,y=0,z=0){
    const parts=[];
    growSpruce((kind,px,py,pz,w,h,d,tint,yaw,tilt,post,tip)=>{
      parts.push({kind,x:(px-x)/height,y:(py-y)/height,z:(pz-z)/height,
        width:w/height,height:h/height,depth:d/height,tint,yaw,tilt,tip});
    },x,y,z,height,seed);
    return parts;
  }
  const tree=plant(0);
  assert.deepEqual(tree,plant(0));
  assert.notDeepEqual(tree,plant(1));
  const island=plant(0,12.57,-31.8,2.9,-54.7);
  assert.equal(tree.length,island.length);
  for(const [i,part] of tree.entries()){
    for(const k of ['x','y','z','width','height','depth']){
      assert.ok(Math.abs(part[k]-island[i][k])<1e-12);
    }
    assert.ok(part.width>0&&part.depth>0&&part.height>0);
    if(part.kind==='snow'){
      const limb=tree[i-1];
      assert.equal(limb.kind,'spruce');
      assert.equal(part.x,limb.x);
      assert.equal(part.z,limb.z);
      assert.ok(part.y>limb.y&&part.y-limb.y<(limb.height+part.height)/2);
    }
  }
  const sprays=tree.filter(p=>p.kind==='spruce');
  assert.ok(sprays.every(p=>p.tip>=0&&p.tip<=1));
  const collars=sprays.filter(p=>p.tip===0);
  assert.ok(collars.length>1&&collars.every(p=>p.x===0&&p.z===0));
  assert.ok(collars.at(-1).width<collars[0].width);
  const tips=sprays.filter(p=>p.tip===1);
  assert.ok(tips.length>collars.length&&tips.every(p=>Math.hypot(p.x,p.z)>0));
  assert.ok(tree.some(p=>p.kind==='snow'));
});

test('timberline crowns grow out of the source slope with a repeatable canopy',()=>{
  // Plane y = 32 + x / 8 over two triangles sharing their diagonal.
  const slope={positions:[-32,28,-130,32,36,-130,32,36,-90,-32,28,-90],indices:[0,1,2,0,2,3]};
  const trees=buildTimberline(slope,false);
  assert.deepEqual(trees,buildTimberline(slope,false));
  const p=trees.positions;
  assert.ok(p.length>0);
  assert.equal(p.length,trees.colors.length);
  assert.equal(trees.indices.length,p.length/12*9);
  for(let i=0;i<p.length;i+=12){
    const x=(p[i]+p[i+3]+p[i+6])/3;
    const ground=32+x/8;
    assert.ok(Math.abs(p[i+1]+.79-ground)<1e-5);
    assert.ok(p[i+10]>ground);
  }
  assert.equal(buildTimberline({...slope,positions:slope.positions.map((n,i)=>i%3===1?90:n)},true).positions.length,0);
});

test('the hooked fish swings out in clear water and returns to its float at shore or landing',()=>{
  const origin={x:1,z:2},straight={...origin,heading:0};
  const open=leaderReach(origin,0,30,0,()=>-1);
  assert.ok(open.x>origin.x&&open.z>origin.z&&open.heading<0);
  assert.deepEqual(leaderReach(origin,0,30,.4,()=>1),straight);
  assert.deepEqual(leaderReach(origin,0,30,1,()=>-1),straight);
});

test('the angler leans into a pull without sliding the boots or fluttering a still scarf',()=>{
  const player=new Group(),{body,pose}=dressAngler(player);
  const feet=player.getObjectByName('Stance'),scarf=body.getObjectByName('Knotted scarf');
  pose(0,0,0,'waiting',0,true);
  player.updateMatrixWorld(true);
  const stance=feet.matrixWorld.clone(),rest=body.matrixWorld.clone();
  pose(0,.9,.55,'reeling',1,true);
  player.updateMatrixWorld(true);
  assert.ok(!body.matrixWorld.equals(rest));
  assert.ok(feet.matrixWorld.equals(stance));
  const angle=scarf.rotation.clone();
  pose(0,.9,.55,'reeling',2,true);
  assert.ok(scarf.rotation.equals(angle));
  pose(0,.9,.55,'reeling',2,false);
  assert.ok(!scarf.rotation.equals(angle));
});

test('twilight shafts track the camera, fade behind it, and disappear at night',()=>{
  const camera=new PerspectiveCamera(58,1.6,1,1000);
  const pass=createLakeFinish({renderTarget1:{width:100,height:100},renderTarget2:{width:100,height:100}},camera,{value:1});
  const light={solarDirection:new Vector3(0,0,-1),twilight:.5,daylight:.8};
  pass.setAir(light,1);
  const sun=pass.uniforms.lightShaft.value;
  assert.deepEqual(sun.toArray(),[.5,.5,camera.aspect,.4]);
  camera.rotation.y=Math.PI;
  pass.setAir(light,2);
  assert.equal(sun.w,0);
  camera.rotation.y=0;
  pass.setAir({...light,daylight:0},3);
  assert.equal(sun.w,0);
  assert.equal(pass.uniforms.viewToWorld.value,camera.matrixWorld);
  assert.equal(pass.uniforms.lens.value,camera.projectionMatrixInverse);
  pass.dispose();
});
