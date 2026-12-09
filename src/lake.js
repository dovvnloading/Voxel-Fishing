import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { createCatchFish } from './catch-fish.js';
import { createFishApproach, shadowMask, wakeRibbon, writeWakePositions, bendShadow, SHADOW_LENGTH, SHADOW_WIDTH, MASK_WIDTH, MASK_HEIGHT } from './fish-approach.js';

export function createLake(scene, mobile = false, groundHeight) {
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
  const water=new Water(new THREE.PlaneGeometry(900,900),{textureWidth:mobile?384:512,textureHeight:mobile?384:512,waterNormals:normals,sunDirection:new THREE.Vector3(-.6,.7,-.4),sunColor:'#ffdb9a',waterColor:'#246e6b',distortionScale:.55,fog:true,alpha:1});
  water.rotation.x=-Math.PI/2;water.receiveShadow=false;water.material.uniforms.size.value=3.8;
  water.material.uniforms.uDaylight={value:1};
  water.material.fragmentShader=water.material.fragmentShader.replace('uniform float alpha;','uniform float alpha; uniform float uDaylight;').replace('float rf0 = 0.02;','float rf0 = 0.027;').replace('100.0, 2.0, 0.5','118.0, 0.24, 0.5').replace('vec3 outgoingLight = albedo;',`float caustic=pow(max(0.,sin(worldPosition.x*.83+worldPosition.z*.71+time*.42)*sin(worldPosition.z*1.23-worldPosition.x*.27-time*.32)),12.); float nearWater=1.-smoothstep(45.,130.,distance); vec3 outgoingLight=albedo+waterColor*caustic*.055*nearWater*uDaylight;`);
  if(groundHeight){
    // Distance to land in lake-space texels. Two sweeps keep shore lookup
    // constant-cost in the water shader at every quality setting.
    const side=192,meters=1.5,dist=new Float32Array(side*side);
    for(let z=0;z<side;z++)for(let x=0;x<side;x++){
      dist[z*side+x]=groundHeight((x+.5)*meters-144,(z+.5)*meters-168)>=0?0:255;
    }
    for(let i=0;i<dist.length;i++){
      const x=i%side;
      if(x)dist[i]=Math.min(dist[i],dist[i-1]+1);
      if(i>=side)dist[i]=Math.min(dist[i],dist[i-side]+1,x?dist[i-side-1]+1.414:255);
    }
    for(let i=dist.length-1;i>=0;i--){
      const x=i%side;
      if(x+1<side)dist[i]=Math.min(dist[i],dist[i+1]+1);
      if(i+side<dist.length)dist[i]=Math.min(dist[i],dist[i+side]+1,x+1<side?dist[i+side+1]+1.414:255);
    }
    const mask=new THREE.DataTexture(Uint8Array.from(dist,d=>Math.min(255,d*18)),side,side,THREE.RedFormat);
    mask.minFilter=mask.magFilter=THREE.LinearFilter;mask.needsUpdate=true;
    water.material.uniforms.bankDepth={value:mask};
    water.material.fragmentShader=water.material.fragmentShader
      .replace('uniform float uDaylight;','uniform float uDaylight; uniform sampler2D bankDepth;')
      .replace('vec3 scatter =',`float depthBand=texture2D(bankDepth,(worldPosition.xz+vec2(144.,168.))/288.).r;
        vec3 shallows=mix(vec3(.10,.19,.13),vec3(.018,.08,.085),smoothstep(.04,.9,depthBand));
        vec3 scatter =`)
      .replace('* waterColor;', '* mix(waterColor,shallows,.54*uDaylight);')
      .replace('sunColor * diffuseLight * 0.3','sunColor * diffuseLight * 0.10');
  }
  // The sky and shore move slowly. Reusing the reflection on alternate frames
  // halves its scene cost while surface normals still animate every frame.
  const reflect=water.onBeforeRender;let reflectionFrame=0;
  water.userData.reflectionInterval=2;
  water.onBeforeRender=function(...args){if(reflectionFrame++%water.userData.reflectionInterval===0)reflect.apply(this,args);};
  scene.add(water);
  const rings=[];
  const ringGeo=new THREE.RingGeometry(.92,1,64);ringGeo.rotateX(-Math.PI/2);
  for(let i=0;i<28;i++){
    const mesh=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:'#c3e5da',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));mesh.visible=false;mesh.renderOrder=5;scene.add(mesh);rings.push({mesh,age:10,life:1,size:1});
  }
  const splashCount=100;
  const splashMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.065,.085,.065),new THREE.MeshBasicMaterial({color:'#d4f7ed',transparent:true,opacity:.8}),splashCount);
  splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);splashMesh.frustumCulled=false;scene.add(splashMesh);
  const drops=Array.from({length:splashCount},()=>({active:false,x:0,y:-20,z:0,vx:0,vy:0,vz:0,age:0,life:1}));
  const dummy=new THREE.Object3D();let nextDrop=0,nextRing=0;
  function ripple(x,z,size=1,life=2){const r=rings[nextRing++%rings.length];r.age=0;r.life=life;r.size=size;r.mesh.position.set(x,.035+Math.random()*.004,z);r.mesh.visible=true;}
  function splash(x,z,strength=1){ripple(x,z,strength*1.8,2.3);ripple(x,z,strength*.85,1.6);for(let i=0;i<Math.min(26,Math.round(15*strength));i++){const d=drops[nextDrop++%drops.length],a=Math.random()*Math.PI*2,s=(.4+Math.random()*1.2)*strength;Object.assign(d,{active:true,x,y:.05,z,vx:Math.cos(a)*s,vy:(1.7+Math.random()*2.4)*strength,vz:Math.sin(a)*s,age:0,life:1.6});}}
  const bobber=new THREE.Group();
  const block=(w,h,d,c,y)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:c,roughness:.45}));m.position.y=y;m.castShadow=true;bobber.add(m);return m;};
  block(.21,.12,.21,'#fff1c8',.075);block(.19,.16,.19,'#e65e3d',.21);block(.025,.32,.025,'#384942',.42);
  const tip=block(.06,.065,.06,'#ffdd86',.6);tip.material.emissive.set('#ffc46b');tip.material.emissiveIntensity=.65;
  scene.add(bobber);bobber.visible=false;
  bobber.scale.setScalar(1.37);
  const lineGeo=new THREE.BufferGeometry();lineGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(99),3));
  const line=new THREE.Line(lineGeo,new THREE.LineBasicMaterial({color:'#f5e8bb',transparent:true,opacity:.63,depthWrite:false}));line.frustumCulled=false;line.renderOrder=4;scene.add(line);line.visible=false;
  const fishGeo=new THREE.BufferGeometry();fishGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-.65,0,0,-.25,0,.2,.5,0,0, -.65,0,0,.5,0,0,-.25,0,-.2, .4,0,0,.8,0,.18,.8,0,-.18]),3));fishGeo.computeVertexNormals();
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
  const fishCount=22;
  const fishMesh=new THREE.InstancedMesh(fishGeo,new THREE.MeshBasicMaterial({color:'#102f35',side:THREE.DoubleSide,transparent:true,opacity:.18,depthWrite:false}),fishCount);fishMesh.renderOrder=3;fishMesh.frustumCulled=false;scene.add(fishMesh);
  const fishSeeds=Array.from({length:fishCount},(_,i)=>({x:Math.sin(i*8.74)*37,z:-14+Math.cos(i*3.31)*29,phase:i*2.312,speed:.08+(i%5)*.015}));
  const glintGeo=new THREE.PlaneGeometry(.18,.022);glintGeo.rotateX(-Math.PI/2);
  const glintCount=42;
  const glints=new THREE.InstancedMesh(glintGeo,new THREE.MeshBasicMaterial({color:'#f8e9b2',transparent:true,opacity:.45,depthWrite:false,blending:THREE.AdditiveBlending}),glintCount);glints.frustumCulled=false;glints.renderOrder=4;scene.add(glints);
  const glintSeeds=Array.from({length:glintCount},(_,i)=>({x:Math.sin(i*9.72)*55,z:-15+Math.cos(i*5.18)*60,p:i*3.79}));
  const hookedFish=createCatchFish(scene),landing=new THREE.Vector3(),flightStart=new THREE.Vector3();
  let lastAmbient=0,lastBobber=0,phase='idle',lastNibble=0,lastMove='',lastTwitchAge=null,releaseAge=10;
  const target=new THREE.Vector3(-4,0,-5),castOrigin=new THREE.Vector3();
  const encounter=createFishApproach(),terrainHeight=groundHeight;
  let approachCue=null;
  return {
    water,bobber,target,splash,ripple,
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
      water.material.uniforms.time.value=t*.27;water.material.uniforms.sunDirection.value.copy(env.sunDirection);water.material.uniforms.sunColor.value.copy(env.sun).multiplyScalar(.48+env.daylight*.52);water.material.uniforms.waterColor.value.copy(env.water);water.material.uniforms.uDaylight.value=env.daylight;
      if(state.phase!==phase){
        if(state.phase==='casting'){castOrigin.copy(rodTip);flightStart.copy(rodTip);hookedFish.setSpecies(state.fish);releaseAge=10;lastNibble=0;lastMove='';lastTwitchAge=null;}
        if(state.phase==='waiting')splash(target.x,target.z,.65);
        if(state.phase==='bite')splash(target.x,target.z,.55);
        if(state.phase==='caught'){landing.copy(bobber.position);splash(landing.x,landing.z,1.05);}
        phase=state.phase;
      }
      releaseAge+=dt;
      const slender=state.fish?.length[1]<22;
      const trout=/trout|char|salmon/.test(state.fish?.id??'');
      const cadence=slender?5.3:trout?3.2:2.15;
      const beat=state.phaseTime*cadence;
      const active=['casting','waiting','bite','reeling'].includes(state.phase);
      bobber.visible=line.visible=active;
      approachCue=encounter.update({phase:state.phase,desired:state.presentation?.progress,dt,target,
        origin:rodTip,groundHeight:groundHeight??terrainHeight,reducedMotion,paused});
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
        const dx=target.x-rodTip.x,dz=target.z-rodTip.z,distance=Math.max(.01,Math.hypot(dx,dz));
        if(casting){
          if(state.phaseTime<.23)flightStart.copy(rodTip);
          const f=THREE.MathUtils.clamp((state.phaseTime-.23)/.78,0,1);
          bobber.position.lerpVectors(flightStart,target,f);
          bobber.position.y+=Math.sin(f*Math.PI)*THREE.MathUtils.clamp(distance*.29,2.5,6)+.05;
        }else{
          bobber.position.copy(target);
          bobber.position.y=.03+Math.sin(t*3.1)*.035;
          if(state.phase==='waiting'&&state.nibbleCount){
            const since=state.nibbleAge??0;
            if(since<.6)bobber.position.y-=Math.sin(Math.max(0,since)/.6*Math.PI)*.12*motion;
            if(state.nibbleCount!==lastNibble){ripple(target.x,target.z,.45+state.nibbleCount*.15,1.2);lastNibble=state.nibbleCount;}
          }
          if(state.phase==='waiting'&&state.presentation?.age!=null){
            const age=state.presentation.age;
            if(lastTwitchAge==null||age<lastTwitchAge)ripple(target.x,target.z,state.presentation.result==='clean'?.85:.5,1.2);
            lastTwitchAge=age;
            if(age<.55){const flick=Math.sin(age/.55*Math.PI)*motion;bobber.position.x-=dx/distance*.5*flick;bobber.position.z-=dz/distance*.5*flick;bobber.position.y+=.18*flick;}
          }
          if(state.phase==='bite')bobber.position.y+=Math.sin(state.phaseTime*15)*.085*motion-.12;
          if(reeling){
            const f=state.progress*Math.min(.86,Math.max(0,1-1.7/distance));
            const sway=(state.fight?.sway||0)*Math.min(1.8,distance*.12)*(1-state.progress*.65)*motion;
            const nx=target.x-dx*f-dz/distance*sway,nz=target.z-dz*f+dx/distance*sway;
            if(!groundHeight||groundHeight(nx,nz)<0){bobber.position.x=nx;bobber.position.z=nz;}
            else if(groundHeight(oldX,oldZ)<0){bobber.position.x=oldX;bobber.position.z=oldZ;}
            bobber.position.y+=Math.sin(t*15)*.035*motion-state.tension*.09-(state.fight?.depth||0)*.18;
            if(state.fight?.move==='run'&&lastMove!=='run'){const force={dash:.90,dive:.48,shake:1.05}[state.fight.attack]||.75;splash(bobber.position.x,bobber.position.z,force*motion*(state.fight.finalSurge?1.3:1));}
            lastMove=state.fight?.move||'';
          }
        }
        bobber.rotation.z=Math.sin(t*2)*.09*motion+(state.phase==='bite'?Math.sin(state.phaseTime*16)*.2*motion:0)+(reeling?(state.fight?.sway||0)*.25*motion:0);
        const pos=lineGeo.attributes.position.array;
        const sag=casting?.25:reeling?THREE.MathUtils.lerp(.85,.035,state.tension):.55;
        for(let i=0;i<33;i++){const f=i/32,j=i*3;pos[j]=THREE.MathUtils.lerp(rodTip.x,bobber.position.x,f);pos[j+1]=THREE.MathUtils.lerp(rodTip.y,bobber.position.y+.32,f)-Math.sin(f*Math.PI)*sag;pos[j+2]=THREE.MathUtils.lerp(rodTip.z,bobber.position.z,f);}
        lineGeo.attributes.position.needsUpdate=true;
        line.material.color.lerpColors(lineCalm,lineStrained,reeling?THREE.MathUtils.smoothstep(state.tension,.72,1):0);
        line.material.opacity=reeling?.75+state.tension*.15:.63;
        if(!casting&&t-lastBobber>(reeling?(state.rush?.16:.42):state.phase==='bite'?.22:1.35)){ripple(bobber.position.x,bobber.position.z,state.phase==='waiting'?.55:state.rush?1.15:.8,1.7);lastBobber=t;}
      }
      // The paintings face left. Local -X is the snout in both the fight and release.
      const homeHeading=Math.atan2(castOrigin.z-target.z,target.x-castOrigin.x);
      const swimBeat=t*cadence*(state.rush?4.0:2.9);
      if(state.phase==='reeling'){
        const lift=Math.max(0,Math.sin(beat*.73))*(trout?.48:slender?.24:.34);
        hookedFish.swim(bobber.position.x,-.21+lift,bobber.position.z,homeHeading+Math.sin(beat)*.60,
          .22+lift,swimBeat,state.rush?.22:.12,true);
      }else if(state.phase==='caught'){
        const arc=Math.min(1,state.phaseTime/1.25);
        hookedFish.swim(landing.x,.12+Math.sin(arc*Math.PI)*.45,landing.z,homeHeading+arc*.52,
          .22+Math.sin(arc*Math.PI)*.69,t*5.4,.038,true);
      }else{
        const dist=releaseAge*2.45, outward=homeHeading+Math.PI;
        hookedFish.swim(landing.x-Math.cos(outward)*dist,.12-releaseAge*.30,landing.z+Math.sin(outward)*dist,
          outward,.16,t*11,.17,releaseAge<1.3);
      }
      if(t-lastAmbient>3.1){const f=fishSeeds[Math.floor((t*.73)%fishCount)];ripple(f.x,f.z,1.1,3.6);lastAmbient=t;}
      for(const r of rings){if(!r.mesh.visible)continue;r.age+=dt;const p=r.age/r.life;if(p>=1){r.mesh.visible=false;continue;}r.mesh.scale.setScalar((.12+p*r.size)*1.2);r.mesh.material.opacity=Math.sin(p*Math.PI)*(1-p)*(.28+env.daylight*.14);}
      for(let i=0;i<drops.length;i++){const d=drops[i];if(d.active){d.age+=dt;d.vy-=8*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;if(d.y<0||d.age>d.life)d.active=false;}dummy.position.set(d.x,d.active?d.y:-30,d.z);dummy.scale.setScalar(d.active?1-d.age/d.life:0);dummy.rotation.set(d.age*2,i,d.age);dummy.updateMatrix();splashMesh.setMatrixAt(i,dummy.matrix);}splashMesh.instanceMatrix.needsUpdate=true;
      for(let i=0;i<fishCount;i++){const f=fishSeeds[i],a=t*f.speed+f.phase;dummy.position.set(f.x+Math.sin(a)*4,.018,f.z+Math.cos(a)*2);dummy.rotation.set(0,-a+.5,0);dummy.scale.setScalar(.6+(i%4)*.13);dummy.updateMatrix();fishMesh.setMatrixAt(i,dummy.matrix);}fishMesh.instanceMatrix.needsUpdate=true;fishMesh.material.opacity=.055+env.daylight*.11;
      for(let i=0;i<glintCount;i++){const s=glintSeeds[i],pulse=Math.pow(Math.max(0,Math.sin(t*.8+s.p)),15);dummy.position.set(s.x,.048,s.z);dummy.rotation.set(0,.25,0);dummy.scale.set(1+pulse*2.1,1,pulse);dummy.updateMatrix();glints.setMatrixAt(i,dummy.matrix);}glints.instanceMatrix.needsUpdate=true;glints.material.opacity=.02+env.daylight*.09;
    },
  };
}
