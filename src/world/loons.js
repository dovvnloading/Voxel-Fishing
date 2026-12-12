import * as THREE from 'three';
import { voxelParts } from './voxel-parts.js';

// The pools belong to the landscape. The same birds stay in place when
// travelling or zooming. Each circuit clears the bank and manual cast range.
export const pools=[
  {x:-11.5,z:-24.1,rx:3.6,rz:2.46,offset:3.24},
  {x:-23,z:-46,rx:2.93,rz:1.72,offset:1.05},
  {x:22,z:-70.4,rx:3.92,rz:2.25,offset:4.12}
];

export function loonPose(pool,time,follower=false,pose={}){
  // The pair shares a cadence and keeps its spacing through a turn.
  const rate=.304;
  const a=pool.offset+time*rate+.093*Math.sin(time*1.24)-(follower?1.22:0);
  const c=Math.cos(a),s=Math.sin(a);
  const x=pool.x+pool.rx*s,z=pool.z+pool.rz*c;
  pose.x=x;pose.z=z;pose.yaw=Math.atan2(pool.rz*s,pool.rx*c);
  return pose;
}

// Surface ribbons follow the bird's previous positions as it turns.
// Fade at both edges and taper the wake into the open lake.
const steps=18;
function makeWake(){
  const geometry=new THREE.BufferGeometry();
  const vertex=new THREE.BufferAttribute(new Float32Array((steps+1)*18),3);
  vertex.setUsage(THREE.DynamicDrawUsage);
  const colors=[],indices=[];
  for(let side=0;side<2;side++)for(let i=0;i<=steps;i++){
    const t=i/steps,v=3*(side*(steps+1)+i);
    for(let j=0;j<3;j++){
      colors.push(.88,.97,1,j===1?(1-t)**1.4:0);
      if(i<steps&&j<2)indices.push(v+j,v+j+1,v+j+3,v+j+1,v+j+4,v+j+3);
    }
  }
  geometry.setAttribute('position',vertex);
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  const wake=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true,vertexColors:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true
  }));
  wake.name='Loon wake';wake.frustumCulled=false;wake.renderOrder=3;
  return wake;
}

export function addLoons(group){
  const plumage=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.69});
  const dark='#172027',neck='#153738',white='#f5f4de';
  const body=voxelParts('Loon',box=>{
    box(white,.043,.065,0,1.18,.294,.543);
    box(dark,-.126,.193,0,1.13,.254,.584);
    box('#243340',-.15,.334,0,.826,.121,.402);
    box(dark,-.73,.155,0,.461,.119,.28,0,0,-.24);
    box(white,.427,.213,0,.458,.35,.423);
    for(const side of [-1,1]){
      box(dark,-.22,.178,.267*side,.794,.22,.132);
      for(let i=0;i<5;i++)for(let k=0;k<2;k++){
        box(white,-.517+i*.156+.03*k,.201+k*.108,(k?.237:.331)*side,.081,.055,.062);
      }
    }
  },plumage);
  const head=voxelParts('Loon head',box=>{
    box(neck,0,.178,0,.271,.486,.283);
    box(white,0,.216,0,.274,.109,.299);
    box(dark,.038,.439,0,.387,.253,.296);
    box(neck,.019,.555,0,.29,.104,.216);
    box('#342822',.329,.408,0,.274,.078,.102);
    box('#c6b791',.382,.446,0,.254,.023,.06);
    for(const s of [-1,1])box('#ed6336',.115,.478,s*.154,.053,.054,.028);
  },plumage);
  let time=0,drawnTime;
  const sample={};
  const swimmers=pools.flatMap(pool=>[false,true].map(follower=>{
    const bird=body.clone(),face=head.clone(),wake=makeWake();
    face.position.set(.449,.235,0);
    bird.add(face);bird.castShadow=face.castShadow=false;
    group.add(bird,wake);
    const size=follower?.78:1.12;
    bird.scale.setScalar(size);
    return {bird,face,pool,wake,follower,size};
  }));
  return (dt,env,frozen)=>{
    if(!frozen)time+=dt;
    const active=env.season!=='winter';
    for(const {bird,face,pool,wake,follower,size} of swimmers){
      bird.visible=wake.visible=active;
      if(!active)continue;
      // Submerge head first, then emerge farther around the circuit.
      // The birds take turns so the partner stays visible.
      const cycle=(time+pool.offset+(follower?9:0))%18;
      const dive=THREE.MathUtils.smoothstep(cycle,5.1,5.96)*(1-THREE.MathUtils.smoothstep(cycle,7,7.94));
      const dip=Math.sin(cycle*1.94)*dive;
      wake.material.opacity=(.18+.54*(env.daylight??1))*(1-dive*.81);
      if(time===drawnTime)continue;
      const {x,z,yaw}=loonPose(pool,time,follower,sample);
      const beat=time+pool.offset*2+(follower?5:0);
      bird.position.set(x,.036*Math.sin(beat*1.94)-1.09*dive,z);
      bird.rotation.set(.053*Math.sin(beat*2.23),yaw,.068*Math.cos(beat*1.71)+.67*dip,'YXZ');
      face.rotation.y=.47*Math.sin(beat*.83);
      face.rotation.z=-.23-.74*dive-.81*Math.pow(Math.max(0,Math.sin(beat*.71)),9);
      const vertex=wake.geometry.attributes.position;
      for(let i=0;i<=steps;i++){
        const t=i/steps;
        const prior=loonPose(pool,time-t*2.9,follower,sample);
        for(let side=0;side<2;side++)for(let k=0;k<3;k++){
          const width=(.28+.89*t+(k-1)*(.139+t*.19))*size*(side?1:-1);
          const px=prior.x+Math.sin(prior.yaw)*width;
          const pz=prior.z+Math.cos(prior.yaw)*width;
          vertex.setXYZ(3*(side*(steps+1)+i)+k,px,.021,pz);
        }
      }
      vertex.needsUpdate=true;
    }
    if(active)drawnTime=time;
  };
}
