import * as THREE from 'three';

const castEase=p=>p*p*(3-2*p);

/** Extra radiance on the existing float band, not a scene light.
 * The atmosphere supplies a continuous night factor (zero in full daylight). */
export function floatBandEmissiveIntensity(night){
  return Number.isFinite(night)?.32*THREE.MathUtils.clamp(night,0,1):0;
}

/** Keep the night-only radiance out of the planar water reflection.
 * Also used for a matched, band-disabled diagnostic render. */
export function withoutFloatBandEmission(material,render){
  const intensity=material.emissiveIntensity;
  material.emissiveIntensity=0;
  try{return render();}
  finally{material.emissiveIntensity=intensity;}
}

/** Cast-only pitch (radians) and rod flex, relative to the rest pose.
 * Progress is elapsed cast time / CAST_DURATION (from fishing.js), not visual
 * time or a frame accumulator. Smoothstep joins keep both offsets continuous.
 * The forward swing crosses the existing release at .23s. */
export function castPoseEnvelope(progress,reducedMotion=false){
  if(!Number.isFinite(progress)||progress<=0||progress>=1)return {pitch:0,bend:0};
  if(reducedMotion){
    // A short, gentle forward nod around release instead of a full swing.
    if(progress<=.16||progress>=.36)return {pitch:0,bend:0};
    const f=progress<.23?castEase((progress-.16)/.07):1-castEase((progress-.23)/.13);
    return {pitch:-.07*f,bend:.025*f};
  }
  if(progress<.12){
    // Anticipation: raise the rod back before the float leaves the tip.
    return {pitch:.90*castEase(progress/.12),bend:0};
  }
  if(progress<.28){
    // Release: swing forward and load the rod.
    const f=castEase((progress-.12)/.16);
    return {pitch:.90*(1-f)-.48*f,bend:.38*f};
  }
  if(progress<.90){
    // Follow-through and recovery, complete before the landing transition.
    const f=1-castEase((progress-.28)/.62);
    return {pitch:-.48*f,bend:.38*f};
  }
  return {pitch:0,bend:0};
}

/** A single reusable leader and lure assembly. The opaque lake naturally
 * occludes submerged hardware; nothing is painted through the shoreline. */
export function createTackleActor(scene){
  const leaderGeometry=new THREE.BufferGeometry();
  const vertices=new Float32Array(9*3);
  leaderGeometry.setAttribute('position',new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage));
  const leader=new THREE.Line(leaderGeometry,new THREE.LineBasicMaterial({
    color:'#d9e4d0',transparent:true,opacity:.68,depthWrite:false,
  }));
  leader.name='Tackle leader';leader.renderOrder=4;leader.frustumCulled=false;leader.visible=false;scene.add(leader);
  const lure=new THREE.Group();lure.name='Rig hardware';lure.visible=false;scene.add(lure);
  const steel=new THREE.MeshStandardMaterial({color:'#bfcbd0',metalness:.65,roughness:.28});
  const brass=new THREE.MeshStandardMaterial({color:'#d8b569',metalness:.54,roughness:.33});
  const weight=new THREE.MeshStandardMaterial({color:'#63727a',metalness:.37,roughness:.55});
  const beadMaterial=new THREE.MeshStandardMaterial({color:'#bc7047',roughness:.4});
  const hookCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0,0),new THREE.Vector3(0,-.045,0),new THREE.Vector3(.017,-.086,0),
    new THREE.Vector3(.048,-.077,0),new THREE.Vector3(.051,-.039,0),
  ]);
  const hook=new THREE.Mesh(new THREE.TubeGeometry(hookCurve,12,.008,5,false),steel);
  hook.name='Hook';lure.add(hook);
  const blade=new THREE.Mesh(new THREE.SphereGeometry(.065,10,6),brass);
  blade.name='Spinner blade';blade.scale.set(.62,1.35,.18);blade.position.y=.105;lure.add(blade);
  const sinker=new THREE.Mesh(new THREE.OctahedronGeometry(.066),weight);
  sinker.name='Bottom sinker';sinker.scale.set(.8,1.5,.8);sinker.position.y=.12;lure.add(sinker);
  const bead=new THREE.Mesh(new THREE.SphereGeometry(.031,8,5),beadMaterial);
  bead.name='Float bead';bead.position.y=.035;lure.add(bead);
  const up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),startWorld=new THREE.Vector3(),endWorld=new THREE.Vector3();
  let activeRig=null,hooked=false;
  return {
    hide(){leader.visible=lure.visible=false;activeRig=null;hooked=false;},
    update(rig,start,end,spin,isHooked){
      activeRig=rig;hooked=isHooked;leader.visible=lure.visible=true;
      blade.visible=rig==='spinner';sinker.visible=rig==='bottom';bead.visible=rig==='float';
      startWorld.copy(start);endWorld.copy(end);
      const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z;
      const sag=isHooked?.015:.055;
      for(let i=0;i<9;i++){
        const f=i/8,j=i*3,curve=i===0||i===8?0:Math.sin(f*Math.PI);
        vertices[j]=start.x+dx*f;vertices[j+1]=start.y+dy*f-sag*curve;vertices[j+2]=start.z+dz*f;
      }
      leaderGeometry.attributes.position.needsUpdate=true;
      lure.position.copy(end);
      axis.subVectors(start,end);
      if(axis.lengthSq()>1e-8)lure.quaternion.setFromUnitVectors(up,axis.normalize());
      else lure.quaternion.identity();
      blade.rotation.y=spin;
    },
    diagnostics(){
      if(!leader.visible)return {visible:false,rig:null,hooked:false,attachmentError:0,leaderLength:0};
      const startError=Math.hypot(vertices[0]-startWorld.x,vertices[1]-startWorld.y,vertices[2]-startWorld.z);
      const endError=Math.hypot(vertices[24]-lure.position.x,vertices[25]-lure.position.y,vertices[26]-lure.position.z);
      return {visible:true,rig:activeRig,hooked,attachmentError:Math.max(startError,endError),
        leaderLength:startWorld.distanceTo(endWorld),start:startWorld.toArray(),end:endWorld.toArray()};
    },
  };
}
