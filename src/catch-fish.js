import * as THREE from 'three';
import { fishModelScale } from './water-detail.js';
import { mouthFromMask, swimStyle } from './tackle-motion.js';
import { FLANK_ROLL, settlePose } from './landing.js';

import { publicAssetUrl } from './asset-url.js';

// Inflate the illustrated silhouette into a closed body. Distance from the
// outline gives the flank depth. The thin caudal web and fins stay connected.
export function buildFishGeometry(mask, width, height) {
  const stride = width + 2;
  const distance = new Float32Array(stride * (height + 2));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      distance[(y + 1) * stride + x + 1] = mask[y * width + x] ? width : 0;
    }
  }
  for (let y = 1; y <= height; y++) {
    for (let x = 1; x <= width; x++) {
      const i = y * stride + x;
      distance[i] = Math.min(distance[i], distance[i-1]+1, distance[i-stride]+1,
        distance[i-stride-1]+Math.SQRT2, distance[i-stride+1]+Math.SQRT2);
    }
  }
  for (let y = height; y > 0; y--) {
    for (let x = width; x > 0; x--) {
      const i = y * stride + x;
      distance[i] = Math.min(distance[i], distance[i+1]+1, distance[i+stride]+1,
        distance[i+stride+1]+Math.SQRT2, distance[i+stride-1]+Math.SQRT2);
    }
  }
  const positions = [], uv = [], indices = [];
  const belly=new Float32Array(width+1);
  const vertical=Math.cos(FLANK_ROLL),lateral=Math.abs(Math.sin(FLANK_ROLL));
  const corners = new Int32Array((width + 1) * (height + 1)).fill(-1);
  const splitCorners = new Int32Array(corners.length).fill(-1);
  function corner(x, y, sourceX, sourceY) {
    const key = y * (width + 1) + x;
    const i = (y + 1) * stride + x + 1;
    const neighbors = [distance[i-stride-1],distance[i-stride],distance[i],distance[i-1]];
    const occupied=neighbors.map(d=>d>0);
    const diagonal=occupied[0]===occupied[2] && occupied[1]===occupied[3] && occupied[0]!==occupied[1];
    // Fork tips can touch just at one image corner. Give each fin its own
    // edge so the two volumes do not share a nonmanifold seam.
    const cache=diagonal && sourceX===x ? splitCorners : corners;
    if(cache[key]!==-1)return cache[key];
    const index=positions.length/3;
    const interior = occupied.every(Boolean);
    const depth = neighbors.reduce((sum,d)=>sum+d,0) / (4 * width);
    const px=diagonal?x+(sourceX+.5-x)*.32:x;
    const py=diagonal?y+(sourceY+.5-y)*.32:y;
    const u = px / width, v = 1 - py / height;
    const heightRatio = height / width;
    const maxDepth = Math.min(.106, heightRatio * .235);
    const tail = 1 - .87 * THREE.MathUtils.smoothstep(u,.56,.90);
    const fullness = Math.sqrt(Math.max(0, 1 - Math.max(0, 1-depth/(heightRatio*.32))**2));
    const thickness = interior ? .003 + maxDepth * tail * fullness : .0018;
    belly[x]=Math.max(belly[x],(.5-v)*heightRatio*vertical+thickness*lateral);
    // Move edge UVs half a texel inside the painting, away from empty alpha.
    let sampleX = 0, sampleY = 0, count = 0;
    for (const [dx,dy] of [[-1,-1],[0,-1],[0,0],[-1,0]]) {
      if (distance[i+dy*stride+dx] > 0 && (!diagonal || (x+dx===sourceX && y+dy===sourceY))) {
        sampleX += x+dx+.5; sampleY += y+dy+.5; count++;
      }
    }
    for (const sign of [1,-1]) {
      positions.push(u-.5, (v-.5)*heightRatio, sign*thickness);
      uv.push(sampleX/count/width, 1-sampleY/count/height);
    }
    cache[key] = index;
    return index;
  }
  function edge(a,b) { indices.push(a,b,b+1,a,b+1,a+1); }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = (y+1)*stride+x+1;
      if (!distance[cell]) continue;
      const a=corner(x,y,x,y), b=corner(x+1,y,x,y), c=corner(x+1,y+1,x,y), d=corner(x,y+1,x,y);
      indices.push(a,c,b,a,d,c, a+1,b+1,c+1,a+1,c+1,d+1);
      if (!distance[cell-stride]) edge(a,b);
      if (!distance[cell+1]) edge(b,c);
      if (!distance[cell+stride]) edge(c,d);
      if (!distance[cell-1]) edge(d,a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.mouth=mouthFromMask(mask,width,height);
  // Measure the rolled flank once per illustration. A median through the
  // trunk ignores long ventral fins and whiskers when setting the waterline.
  const trunk=belly.slice(Math.round(width*.17),Math.round(width*.61)).sort();
  geometry.userData.restHeight=.85*(trunk[Math.floor(trunk.length/2)]||.16);
  return geometry;
}

// When antialiased outlines are sampled at game resolution, isolated dots
// would turn into free-floating cubes. Keep the largest edge-connected body.
export function connectedSilhouette(rgba,width,height,cutoff=110) {
  const pixels=width*height;
  const labels=new Uint32Array(pixels),queue=new Uint32Array(pixels);
  let largest=0,component=0,body=0,end=0;
  function enqueue(i){
    if(!labels[i]&&rgba[4*i+3]>=cutoff){
      labels[i]=component;
      queue[end++]=i;
    }
  }
  for(let i=0;i<pixels;i++){
    if(labels[i]||rgba[4*i+3]<cutoff)continue;
    component++;
    end=0;
    enqueue(i);
    for(let j=0;j<end;j++){
      const k=queue[j];
      if(k%width)enqueue(k-1);
      if(k%width<width-1)enqueue(k+1);
      if(k>=width)enqueue(k-width);
      if(k+width<pixels)enqueue(k+width);
    }
    if(end>largest){largest=end;body=component;}
  }
  return Uint8Array.from(labels,label=>label!==0&&label===body);
}

function meshFromPlate(image,id) {
  const canvas = document.createElement('canvas');
  const whiskers=id==='moonveil-catfish';
  canvas.width=whiskers?192:112;
  canvas.height=Math.max(8,Math.round(canvas.width*image.height/image.width));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const mask=connectedSilhouette(rgba,canvas.width,canvas.height,whiskers?42:110);
  const geometry=buildFishGeometry(mask,canvas.width,canvas.height);
  if(whiskers){
    // The barbels extend farther forward than the jaw on this plate.
    const head=mask.subarray(0,canvas.width*Math.round(canvas.height*.58));
    geometry.userData.mouth=mouthFromMask(head,canvas.width,canvas.height);
  }
  return geometry;
}

// The end matches the existing landed display: centered above the water,
// turned .52 rad toward the viewer, with a slight axial roll.
const presentationPose=Object.freeze({
  along:0, across:0, y:.12, heading:.52, roll:.22, pitch:0,
  beat:4*Math.PI, strength:0, opacity:1,
});

/** Relative surface pose, with time normalized by the caller's existing
 * presentation window. Length is the measured length in cm; anatomy is the
 * existing swimStyle() profile, not a second species table. No clock, scene
 * state or settlement side effects. */
export function surfaceTurnPose(style, length, normalizedTime, reducedMotion=false) {
  const t=THREE.MathUtils.clamp(Number.isFinite(normalizedTime)?normalizedTime:0,0,1);
  if(t===1)return {...presentationPose};
  if(reducedMotion){
    // A short stationary fade-in replaces all translation and rotation.
    return {...presentationPose,opacity:THREE.MathUtils.smoothstep(t,0,.24)};
  }
  const size=fishModelScale(Number.isFinite(length)&&length>0?length:30);
  const angularSize=.65+.25*size;
  // Cadence shifts the peak earlier for darting fish and later for slower
  // fish; the warp is monotonic and all styles share the same endpoints.
  const quick=THREE.MathUtils.clamp((style.cadence-1.75)/(5-1.75),0,1);
  const p=t+.65*(2*quick-1)*t*(1-t);
  const envelope=Math.sin(Math.PI*p)**2;
  const beat=4*Math.PI*p;
  const flick=Math.sin(2*Math.PI*p*style.cadence/3.2);
  // One broad lateral arc for panfish, repeated flicks for minnows, and
  // restrained sideways motion for salmonids. Keep WP-2.10's common
  // endpoints, time warp, measured scale and reduced-motion fade.
  const arc=style.surfaceArc??0;
  const lateral=arc+(1-arc)*flick*Math.min(1,style.flick??1);
  return {
    // Lift also controls forward reach: salmonids surge along the line.
    along:.23*size*style.lift**2*envelope,
    across:.15*size*style.sweep*envelope*lateral,
    y:.12+.20*size*style.lift*envelope,
    heading:.52*THREE.MathUtils.smoothstep(t,0,1)+.50*angularSize*style.sweep*(style.turn??1)*envelope*(.30+.70*lateral),
    roll:.22+.64*angularSize*style.roll*envelope*(.82+.18*Math.cos(2*Math.PI*p)),
    pitch:-.22*angularSize*style.pitch*envelope*Math.cos(Math.PI*p),
    beat,
    strength:.12*style.sweep*envelope,
    opacity:1,
  };
}

// A second pass of the same flexing body for the part below the surface.
// Trace the apparent point back to the water plane for the depth test. This
// leaves the solid shore, dock, float and dry part of the flank in front.
function throughWater(actor,phase,amplitude){
  const uniforms={phase,amplitude,plate:{value:null},light:{value:1},opacity:{value:1}};
  const wet=new THREE.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,
    vertexShader:`
      uniform float phase,amplitude;
      varying vec2 pattern;
      varying vec3 world;
      varying float slope;
      void main(){
        float u=clamp(position.x+.5,0.,1.);
        vec3 p=position;
        p.z+=amplitude*u*u*u*sin(phase-u*5.2);
        pattern=uv;
        world=(modelMatrix*vec4(p,1.)).xyz;
        slope=normalize(mat3(modelMatrix)*normal).y;
        vec3 q=world;
        q.y-=min(0.,q.y)*.29;
        vec3 ray=q-cameraPosition;
        float hit=clamp((cameraPosition.y-.012)/max(.001,-ray.y),0.,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+hit*ray,1.);
      }`,
    fragmentShader:`
      uniform sampler2D plate;
      uniform float phase,light,opacity;
      varying vec2 pattern;
      varying vec3 world;
      varying float slope;
      void main(){
        if(world.y>=0.||cameraPosition.y<=0.)discard;
        float water=-world.y;
        float look=normalize(cameraPosition-world).y;
        float falloff=exp(-water*(1.41+.33/max(.19,look)));
        vec3 flank=texture2D(plate,pattern).rgb;
        float caustic=sin(world.x*24.+world.z*17.+phase*.24);
        vec3 scattering=vec3(.003,.093,.094);
        vec3 through=flank*vec3(.48,.84,.76)*(.82+slope*.28+.17*caustic);
        vec3 c=mix(scattering,through,falloff)*(.23+.77*light);
        gl_FragColor=vec4(c,opacity*(.42+.49*smoothstep(.17,.59,look))*falloff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const model=new THREE.Mesh(actor.geometry,wet);
  model.name='Refracted flank';model.visible=false;model.renderOrder=3.5;
  actor.add(model);
  return {
    update(texture,opacity){
      model.visible=Boolean(texture)&&opacity>0;
      model.geometry=actor.geometry;
      uniforms.plate.value=texture;
      uniforms.opacity.value=opacity;
    },
    daylight(value){uniforms.light.value=value;}
  };
}

export function createCatchFish(scene) {
  const loader=new THREE.TextureLoader(), plates=new Map();
  const phase={value:0}, amplitude={value:0};
  const material=new THREE.MeshStandardMaterial({roughness:.34});
  material.onBeforeCompile=shader=>{
    shader.uniforms.swimPhase=phase;shader.uniforms.sweep=amplitude;
    shader.vertexShader='varying vec3 fishWorld; uniform float swimPhase,sweep;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float along=clamp(position.x+.5,0.,1.);
      float wave=swimPhase-along*5.2;
      float weight=along*along*along;
      float slope=sweep*(3.*along*along*sin(wave)-5.2*weight*cos(wave));
      objectNormal.x-=slope*objectNormal.z;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.z+=sweep*weight*sin(wave);
      fishWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    `);
    shader.fragmentShader='varying vec3 fishWorld; uniform float swimPhase;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        float wash=sin(fishWorld.x*34.+fishWorld.z*19.+swimPhase*.21);
        float wetEdge=1.-smoothstep(.0,.044,abs(fishWorld.y));
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.56,.83,.86),wetEdge);
        outgoingLight+=vec3(.17,.27,.29)*rim*rim*rim*(.72+.28*wash);
        #include <opaque_fragment>`);
  };
  // The fallback keeps landing and release visible if a plate fails to load.
  const fallback=new THREE.SphereGeometry(.5,12,8);
  fallback.scale(1,.37,.24);fallback.userData.mouth={x:-.48,y:0,z:0};
  const actor=new THREE.Mesh(fallback,material);
  actor.name='Hooked fish';actor.visible=false;scene.add(actor);
  const submerged=throughWater(actor,phase,amplitude);
  let current,plateReady=false, length=1, lengthCm=30, anatomy=swimStyle(null);
  async function setSpecies(fish) {
    material.emissive.setScalar(0);
    if (!fish || (fish.id===current && plateReady)) return;
    current=fish.id;plateReady=false;
    actor.geometry=fallback;material.map=material.emissiveMap=null;material.color.set(fish.color);material.needsUpdate=true;
    anatomy=swimStyle(fish.id);setLength(fish.length[1]);
    if (!plates.has(current)) {
      plates.set(current,loader.loadAsync(publicAssetUrl('webp','art','fish',current)).then(texture=>{
        texture.colorSpace=THREE.SRGBColorSpace;
        const geometry=meshFromPlate(texture.image,fish.id);
        // One retained geometry/texture pair per catalog species, not per cast.
        geometry.name=texture.name='Fish plate / '+fish.id;
        geometry.userData.fishPlateId=texture.userData.fishPlateId=fish.id;
        return {texture,geometry};
      }).catch(()=>null));
    }
    const id=fish.id;
    const plate=await plates.get(id);
    if (!plate) { plates.delete(id); return; }
    if (current!==id) return;
    actor.geometry=plate.geometry;material.map=material.emissiveMap=plate.texture;material.color.set(0xffffff);material.needsUpdate=true;
    plateReady=true;
  }
  function applyPose(x,y,z,heading,roll,beat,strength,visible,pitch,opacity) {
    actor.visible=visible && Boolean(current);
    // Reset material even on a hidden swim frame (e.g. keeping a catch
    // before its fade finishes), so the next fish cannot inherit the fade.
    const fading=opacity<1;
    if(material.transparent!==fading){
      material.transparent=fading;material.depthWrite=!fading;material.needsUpdate=true;
    }
    material.opacity=opacity;
    submerged.update(plateReady?material.map:null,actor.visible?opacity:0);
    if (!actor.visible) return;
    actor.position.set(x,y,z);actor.rotation.set(roll,heading,pitch,'YXZ');
    actor.scale.setScalar(length);phase.value=beat;amplitude.value=strength;
  }
  function swim(x,y,z,heading,roll,beat,strength,visible,pitch=0) {
    applyPose(x,y,z,heading,roll,beat,strength,visible,pitch,1);
  }
  // A presentation caller supplies its real time and motion preference;
  // do not infer either from fight or release poses.
  function surfaceTurn(x,z,heading,normalizedTime,reducedMotion=false,age=null,night=0) {
    const turn=surfaceTurnPose(anatomy,lengthCm,normalizedTime,reducedMotion);
    const pose=age===null?turn:settlePose(turn,age,length,anatomy,reducedMotion,actor.geometry.userData.restHeight);
    material.emissive.setScalar(plateReady?.14+night*.28:0);
    const cos=Math.cos(heading),sin=Math.sin(heading);
    applyPose(x-cos*pose.along+sin*pose.across,pose.y,z+sin*pose.along+cos*pose.across,
      heading+pose.heading,pose.roll,pose.beat,pose.strength,true,pose.pitch,pose.opacity);
    return {x:actor.position.x,z:actor.position.z,y:pose.y,heading:heading+pose.heading,
      roll:pose.roll,pitch:pose.pitch,beat:pose.beat,strength:pose.strength};
  }
  function setLength(cm){
    if(Number.isFinite(cm)&&cm>0){lengthCm=cm;length=fishModelScale(cm);}
  }
  function mouthWorld(out){
    if(!actor.visible)return null;
    const mouth=actor.geometry.userData.mouth??fallback.userData.mouth;
    // Mirror the shader's small tail deformation at the anchor, including
    // the fallback and any asymmetrically cropped fish painting.
    const along=THREE.MathUtils.clamp(mouth.x+.5,0,1);
    const z=mouth.z+amplitude.value*along**3*Math.sin(phase.value-along*5.2);
    return actor.localToWorld(out.set(mouth.x,mouth.y,z));
  }
  return {setSpecies,setLength,swim,surfaceTurn,mouthWorld,setDaylight:submerged.daylight,
    plateDiagnostics:()=>({id:current??null,ready:plateReady,cacheSize:plates.size,
      geometryId:actor.geometry.id,textureId:material.map?.id??null})};
}
