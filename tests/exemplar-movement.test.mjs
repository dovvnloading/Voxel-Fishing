import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { swimStyle } from '../src/tackle-motion.js';
import { createFishApproach, planApproach, approachPose, samplePath } from '../src/fish-approach.js';
import { fightPose, fightTravel } from '../src/water-detail.js';
import { surfaceTurnPose } from '../src/catch-fish.js';
import { getFightProfile } from '../src/fight.js';
import { FISH } from '../src/fishing.js';
import { createLake } from '../src/lake.js';
import { lightingAt } from '../src/atmosphere.js';

const ids=['reed-minnow','yellow-perch','brook-trout'];
const styles=ids.map(swimStyle);
const target={x:0,z:0},origin={x:-8,z:0},water=()=>-4;
const samples=240;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const peak=(poses,fn)=>Math.max(...poses.map(fn));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Three-point circumradius in world units (or in normalized fight-travel
// units). Collinear samples represent a straight run, not a zero radius.
function radius(a,b,c){
  const cross=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x));
  return cross<1e-12?Infinity:distance(a,b)*distance(b,c)*distance(c,a)/(2*cross);
}
function travelStats(points,dt){
  let length=0,peakSpeed=0;
  for(let i=1;i<points.length;i++){
    const step=distance(points[i-1],points[i]);
    length+=step;peakSpeed=Math.max(peakSpeed,step/dt);
  }
  return {length,peakSpeed};
}

test('approach: quick minnow tail, wider perch turn, longer and faster straight trout glide',()=>{
  // Hold the cast, progress schedule, frame rate, terrain and side fixed
  // between styles. Measure the actual actor, not just the style constants.
  const dt=2/samples;
  const paths=styles.map(style=>{
    const actor=createFishApproach(),poses=[];
    for(let i=0;i<=samples;i++){
      poses.push(actor.update({phase:'waiting',desired:i/samples,dt:i?dt:0,
        target,origin,groundHeight:water,style}));
    }
    let radians=0,seconds=0;
    for(let i=1;i<poses.length;i++){
      if(poses[i-1].progress>=.28&&poses[i].progress<=.44){
        radians+=(poses[i].tailBeat-poses[i-1].tailBeat+2*Math.PI)%(2*Math.PI);
        seconds+=dt;
      }
    }
    near(poses.at(-1).distance,.86);
    assert.equal(poses.at(-1).wake,0);
    return {...travelStats(poses,dt),cadence:radians/seconds};
  });
  const [minnow,perch,trout]=paths;
  assert.ok(minnow.cadence>perch.cadence*1.25&&minnow.cadence>trout.cadence*1.4);
  assert.ok(trout.length>perch.length*1.10&&trout.length>minnow.length*1.5);
  assert.ok(trout.peakSpeed>perch.peakSpeed*1.05&&trout.peakSpeed>minnow.peakSpeed*1.5);

  for(const variant of [0,1,2,3]){
    const [dart,panfish,salmonid]=styles.map(style=>{
      const plan=planApproach(target,origin,water,variant,style);
      const middle=(plan.distance+approachPose(plan,1).distance)/2;
      const p=samplePath(plan,middle);
      return {radius:radius(samplePath(plan,middle-.02),p,samplePath(plan,middle+.02)),
        bow:Math.abs(p.x*plan.z-p.z*plan.x)};
    });
    assert.ok(panfish.bow>dart.bow*1.5&&panfish.bow>salmonid.bow*5);
    assert.ok(panfish.radius>dart.radius*1.2,'perch bends on a wider radius than minnow');
    assert.ok(salmonid.radius>panfish.radius*5,'trout is nearly straight');
  }
});

test('approach styles keep stationary shore/reduced-motion fallbacks and shared bite arrival',()=>{
  const pool=(x,z)=>Math.hypot(x,z)<.85?-4:1;
  for(const style of styles){
    const actor=createFishApproach();
    const update=(phase,overrides={})=>actor.update({phase,desired:.4,dt:.25,
      target,origin,groundHeight:water,style,...overrides});
    const before=update('waiting');
    assert.deepEqual(update('waiting',{paused:true,desired:.9}),before);
    const bite=update('bite',{dt:0});
    near(bite.distance,before.distance);
    assert.equal(bite.shadow,1);assert.equal(bite.wake,0);
    update('bite',{dt:.15});
    near(update('bite',{dt:.15}).distance,.86);
    actor.reset();
    const narrow=update('waiting',{groundHeight:pool});
    assert.equal(narrow.mode,'stationary');assert.equal(narrow.wake,0);
    actor.reset();
    const quiet=update('waiting',{reducedMotion:true});
    assert.equal(quiet.mode,'stationary');assert.equal(quiet.tailSwing,0);
    assert.equal(update('waiting',{reducedMotion:false}).mode,'stationary');
  }
});

test('fight: same dash input produces a quick flick, broad arc and long straight run',()=>{
  // Minnow and perch share the flutter combat profile; trout's longer
  // simulation run already exists. Isolate anatomy with the SAME sway
  // signal and duration rather than relying on these combat differences.
  assert.equal(getFightProfile(ids[0]),getFightProfile(ids[1]));
  assert.ok(getFightProfile(ids[2]).run>getFightProfile(ids[0]).run*1.5);
  const metrics=styles.map(style=>{
    const point=s=>{const p=fightTravel(s,style);return {x:p.along,z:p.across};};
    const path=Array.from({length:samples+1},(_,i)=>{
      const t=i/samples;return point(t*t*(3-2*t));
    });
    const poses=Array.from({length:samples+1},(_,i)=>{
      const t=2*i/samples;
      return fightPose({phaseTime:t,fight:{move:'run',attack:'dash',sway:.75,depth:0}},
        t,style.cadence,false,style);
    });
    const end=path.at(-1);
    const mirrored=point(-1);
    near(mirrored.x,end.x);near(mirrored.z,-end.z);
    return {...travelStats(path,1/samples),end,radius:radius(point(.23),point(.25),point(.27)),
      yaw:peak(poses,p=>Math.abs(p.heading)),rate:poses[0].rate};
  });
  const [minnow,perch,trout]=metrics;
  assert.ok(minnow.rate>perch.rate*1.25&&minnow.rate>trout.rate*1.4);
  assert.ok(perch.end.z>minnow.end.z*1.5&&perch.radius>minnow.radius*1.5);
  assert.ok(perch.yaw>minnow.yaw*1.2&&perch.yaw>trout.yaw*2);
  assert.ok(trout.end.x>perch.end.x*2&&trout.end.x>trout.end.z*3);
  assert.equal(trout.radius,Infinity);
  assert.ok(trout.length>perch.length*1.08&&trout.length>minnow.length*1.5);
  assert.ok(trout.peakSpeed>perch.peakSpeed*1.05&&trout.peakSpeed>minnow.peakSpeed*1.5);
});

test('surface turn: visible minnow flicks, one broad perch turn, strong straight trout surge',()=>{
  // Use equal measured length to isolate style; seconds use the existing
  // 1.25s presentation window, not a new animation timer.
  const stats=styles.map(style=>{
    const poses=Array.from({length:samples+1},(_,i)=>surfaceTurnPose(style,30,i/samples));
    let sign=0,reversals=0,forwardSpeed=0;
    for(let i=0;i<poses.length;i++){
      const p=poses[i];
      if(Math.abs(p.across)>.005){
        const next=Math.sign(p.across);
        if(sign&&next!==sign)reversals++;
        sign=next;
      }
      if(i)forwardSpeed=Math.max(forwardSpeed,(p.along-poses[i-1].along)/(1.25/samples));
    }
    return {reversals,forwardSpeed,reach:peak(poses,p=>p.along),
      cross:peak(poses,p=>Math.abs(p.across)),heading:peak(poses,p=>p.heading),
      roll:peak(poses,p=>p.roll)};
  });
  const [minnow,perch,trout]=stats;
  assert.ok(minnow.reversals>=2&&minnow.reversals>trout.reversals);
  assert.equal(perch.reversals,0);
  assert.ok(perch.cross>.035&&perch.heading>minnow.heading+.07&&perch.heading>trout.heading+.07);
  assert.ok(perch.roll>minnow.roll&&perch.roll>trout.roll);
  assert.ok(trout.reach>minnow.reach*2&&trout.reach>perch.reach*2);
  assert.ok(trout.reach>trout.cross*4);
  assert.ok(trout.forwardSpeed>minnow.forwardSpeed*1.3&&trout.forwardSpeed>perch.forwardSpeed*1.3);
  for(const style of styles){
    assert.deepEqual(surfaceTurnPose(style,30,1),surfaceTurnPose(styles[0],30,1));
    assert.deepEqual(surfaceTurnPose(style,30,.12,true),surfaceTurnPose(styles[0],30,.12,true));
  }
});

test('lake applies the selected anatomy to the approach and to the rendered fight path',()=>{
  const scene=new Scene(),lake=createLake(scene,false,water),light=lightingAt(12);
  const rod=new Vector3(-8,3,0);
  lake.setTarget(0,0);
  const results=ids.map(id=>{
    const fish=FISH.find(f=>f.id===id),style=swimStyle(id);
    const state={fish,activeRig:'float',tension:.4,progress:.4,fishLength:30};
    lake.update(0,.1,light,{...state,phase:'casting',phaseTime:.5},rod,water);
    lake.update(.1,.1,light,{...state,phase:'waiting',phaseTime:1,
      presentation:{progress:.4}},rod,water);
    const approach=lake.approachDiagnostics();
    const fight={move:'run',attack:'dash',sway:.8,depth:0};
    lake.update(.2,.1,light,{...state,phase:'reeling',phaseTime:.8,fight},rod,water);
    const f=state.progress*Math.min(.86,1-1.7/8),reach=8*.12*(1-state.progress*.65);
    const travel=fightTravel(fight.sway,style);
    near(lake.bobber.position.x,-8*f+travel.along*reach);
    near(lake.bobber.position.z,travel.across*reach);
    const mesh=scene.getObjectByName('Hooked fish');
    const pose=fightPose({phaseTime:.8,fight},0,style.cadence,false,style);
    const leader=.55+.53*(.12+.014*state.fishLength);
    const heading=pose.heading-.93;
    near(mesh.rotation.y,heading);
    near(mesh.position.x,lake.bobber.position.x+leader*Math.cos(heading));
    near(mesh.position.z,lake.bobber.position.z-leader*Math.sin(heading));
    const {mouthPosition,tackle}=lake.surfaceDiagnostics();
    for(let i=0;i<3;i++)near(tackle.end[i],mouthPosition[i]);
    assert.equal(lake.approachDiagnostics().mode,null);
    return approach;
  });
  assert.ok(results[0].distance<results[1].distance&&results[1].distance<results[2].distance);
  assert.ok(results[0].tailBeat>results[1].tailBeat&&results[1].tailBeat>results[2].tailBeat);
});
