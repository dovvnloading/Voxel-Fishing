import * as THREE from 'three';
import { AERIAL_PERSPECTIVE, CLEAR_AIR_DENSITY } from './atmosphere.js';
import { treeCrownVariation, installAlderVariation } from './broadleaf.js';

export const CROWN_SPECIES = [
  {name:'silver fir',height:10.6,width:.55,base:.14,tiers:10},
  {name:'blue spruce',height:9.4,width:.66,base:.12,tiers:11},
  {name:'old pine',height:8.9,width:.83,base:.32,tiers:8}
];

// Different crown profiles, not just different branch noise. Keep the same
// envelope topology for all profiles at each distance level.
const CROWN_PROFILES=[
  {spread:1,base:0,taper:0,lean:1,phase:0,asymmetry:0},
  {spread:.88,base:-.025,taper:.14,lean:.7,phase:.45,asymmetry:0},
  {spread:1.04,base:.06,taper:-.14,lean:1.4,phase:1.1,asymmetry:.06},
  {spread:1,base:.025,taper:.02,lean:1.7,phase:1.7,asymmetry:.26}
];
export const CONIFER_VARIANTS=CROWN_PROFILES.length;

const W=48,H=76,D=48;
const address=(x,y,z)=>x+W*(y+H*z);
const clamp=THREE.MathUtils.clamp;
const TAU=Math.PI*2;
const cache=new Map();

// Branches and their side shoots are sculpted into the same occupied lattice.
// Air between forks is preserved through every view, the light and reflection.
function grow(kind,variant){
  const key=kind*CONIFER_VARIANTS+variant;
  if(cache.has(key))return cache.get(key);
  const spec=CROWN_SPECIES[kind],profile=CROWN_PROFILES[variant],density=new Uint8Array(W*H*D);
  let seed=7231+kind*691+variant*31;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const lean=(rand()-.5)*(kind===2?4:2)*profile.lean;
  const trunkX=y=>W*.50+lean*(y/H)**2;
  const trunkZ=y=>D*.5+1.2*Math.sin(y/H*3+variant)*y/H;
  function brush(x,y,z,rx,ry,rz,value){
    for(let iz=Math.max(0,Math.ceil(z-rz));iz<=Math.min(D-1,z+rz);iz++){
      for(let iy=Math.max(0,Math.ceil(y-ry));iy<=Math.min(H-1,y+ry);iy++){
        for(let ix=Math.max(0,Math.ceil(x-rx));ix<=Math.min(W-1,x+rx);ix++){
          const rr=((ix-x)/rx)**2+((iy-y)/ry)**2+((iz-z)/rz)**2;
          if(rr<=1)density[address(ix,iy,iz)]=value;
        }
      }
    }
  }
  for(let y=0;y<H-2;y+=.65){
    const radius=1.0+1.30*(1-y/H)**1.5;
    brush(trunkX(y),y,trunkZ(y),radius,1.4,radius,13);
  }
  const bottom=(spec.base+profile.base)*H, pitch=(H-bottom-3)/spec.tiers;
  for(let tier=0;tier<spec.tiers;tier++){
    const f=tier/spec.tiers, root=bottom+(tier+.28)*pitch;
    const radius=(W*.43)*profile.spread*(1-f)**((kind===2?.58:.83)+profile.taper);
    const branches=Math.round((kind===2?7:10)*(1-.44*f));
    const phase=tier*2.4+rand()*.85+profile.phase;
    for(let j=0;j<branches;j++){
      const a=phase+(j+rand()*.48)*TAU/branches;
      const length=radius*(.66+rand()*.34)*(1-profile.asymmetry*(.5+.5*Math.cos(a-profile.phase)));
      const drop=(kind===2?.15:.27)*length*(.7+rand()*.65);
      const rise=kind===2?length*.21:length*.05;
      const base=root+(rand()-.5)*pitch*.9;
      const dx=Math.cos(a),dz=Math.sin(a);
      const tone=100+rand()*66;
      const pos=t=>[trunkX(base)+dx*length*t,base-drop*t+rise*t*t+Math.max(0,t-.76)*length*.34,trunkZ(base)+dz*length*t];
      for(let r=0;r<=length;r+=.65){
        const t=r/length,[x,y,z]=pos(t);
        const width=.48+1.18*(1-t);
        brush(x,y,z,width,.62+width*.69,width, t<.36?18:tone);
      }
      // Fine tapered sprays grow forward and out in pairs along each bough.
      for(let r=length*.16;r<length;r+=1.4+rand()*.64){
        const t=r/length,[x,y,z]=pos(t);
        for(const side of [-1,1]){
          const spread=a+side*(.68+rand()*.49);
          const reach=(1-t*.79)*length*(.27+rand()*.25)+.65;
          const lift=(kind===2?.34:.23)*reach*(rand()+.4);
          const tips=tone+rand()*46;
          for(let h=0;h<=reach;h+=.71){
            const u=h/reach, w=.54+(1-u)*(.93+length*.048);
            const up=y+lift*u+Math.sin(Math.PI*u)*1.05-u*u*(kind===0?1.4:.70);
            brush(x+Math.cos(spread)*h,up,z+Math.sin(spread)*h,w,.77+w*.70,w,tips+22*u);
          }
        }
      }
    }
  }
  for(let y=H-6;y<H-1;y++)brush(trunkX(y),y,trunkZ(y),1.3-(y-H+6)*.10,1.45,1.26,191);
  const rgba=new Uint8Array(W*H*D*4),radii=new Float32Array(H);
  const sky=new Float32Array(W*D);
  const solid=(x,y,z)=>x>=0&&x<W&&y>=0&&y<H&&z>=0&&z<D&&density[address(x,y,z)]>0?1:0;
  for(let y=H-1;y>=0;y--)for(let z=0;z<D;z++)for(let x=0;x<W;x++){
    const i=address(x,y,z),val=density[i];
    if(!val)continue;
    radii[y]=Math.max(radii[y],Math.hypot(x+.5-W/2,z+.5-D/2)+1.48);
    let nx=0,ny=0,nz=0;
    for(let k=1;k<=3;k++){
      const weight=1/k;
      nx+=(solid(x-k,y,z)-solid(x+k,y,z))*weight;
      ny+=(solid(x,y-k,z)-solid(x,y+k,z))*weight;
      nz+=(solid(x,y,z-k)-solid(x,y,z+k))*weight;
    }
    nx+=(x-W/2)*.018;nz+=(z-D/2)*.018;ny+=.28;
    const norm=Math.hypot(nx,ny,nz)||1;
    // Two angles encode the local needle normal. Alpha stores sky exposure.
    rgba[i*4]=Math.round(255*(Math.atan2(nz,nx)/TAU+.5));
    rgba[i*4+1]=Math.round(255*(.5+.5*ny/norm));
    rgba[i*4+2]=val;
    const column=x+W*z;
    rgba[i*4+3]=Math.round(35+220*Math.max(.06,1-sky[column]*.095));
    sky[column]+=solid(x,y+1,z)? .28 : 1;
  }
  const volume={rgba,radii,spec};cache.set(key,volume);return volume;
}

export function prepareConifers(){
  for(let kind=0;kind<CROWN_SPECIES.length;kind++){
    for(let variant=0;variant<CONIFER_VARIANTS;variant++)grow(kind,variant);
  }
}

// A closed, conservative envelope bounds the traversal. The surface that
// writes color, depth and shadow is the first occupied voxel on each ray.
export function buildCrownData(kind,variant=0,distant=false){
  const {radii,spec}=grow(kind,variant);
  const sides=distant?8:12, bands=distant?4:9;
  const data={positions:[],normals:[],tone:[],snow:[]};
  const ringRadius=[];
  for(let i=0;i<bands;i++){
    const from=Math.max(0,Math.floor((i-1)*H/(bands-1))-1);
    const to=Math.min(H,Math.ceil((i+1)*H/(bands-1))+2);
    ringRadius.push(Math.max(1,...radii.slice(from,to))*spec.width/W/Math.cos(Math.PI/sides));
  }
  const rings=ringRadius.map((radius,i)=>Array.from({length:sides},(_,j)=>{
    const a=j*TAU/sides;return [Math.cos(a)*radius,i/(bands-1),Math.sin(a)*radius];
  }));
  function face(a,b,c){
    const u=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
    const v=new THREE.Vector3().fromArray(c).sub(new THREE.Vector3().fromArray(a));
    const n=u.cross(v).normalize();
    for(const vertex of [a,b,c]){
      data.positions.push(...vertex);data.normals.push(n.x,n.y,n.z);
      data.tone.push(clamp(.5+.5*n.y,0,1));data.snow.push(Math.max(0,n.y));
    }
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    face([0,0,0],rings[0][i],rings[0][j]);
    face([0,1,0],rings.at(-1)[j],rings.at(-1)[i]);
    for(let k=1;k<bands;k++){
      const a=rings[k-1][i],b=rings[k][i],c=rings[k][j],d=rings[k-1][j];
      face(a,b,c);face(a,c,d);
    }
  }
  return data;
}

const vertexShader=`
  varying vec3 startPoint,rayVector;
  flat varying mat4 treeToClip;
  flat varying vec3 localSun;
  flat varying vec3 variation;
  flat varying vec2 treeElevation;
  uniform vec3 sunDirection;
  void main(){
    mat4 tree=modelMatrix*instanceMatrix;
    mat4 viewTree=viewMatrix*tree;
    treeToClip=projectionMatrix*viewTree;
    startPoint=position;
    mat4 invView=inverse(viewTree);
    rayVector=projectionMatrix[3][3]==1. ? mat3(invView)*vec3(0.,0.,-1.) : position-invView[3].xyz;
    localSun=normalize(mat3(inverse(tree))*sunDirection);
    variation=instanceColor;
    treeElevation=vec2(tree[3].y, tree[1].y);
    gl_Position=treeToClip*vec4(position,1.);
  }`;

const fragmentShader=`
  precision highp sampler3D;
  varying vec3 startPoint,rayVector;
  flat varying mat4 treeToClip;
  flat varying vec3 localSun;
  flat varying vec3 variation;
  flat varying vec2 treeElevation;
  uniform sampler3D cells;
  uniform sampler2D needleMap;
  uniform float width, winter, daylight, species;
  uniform vec3 tipColor, lightColor;
  ${AERIAL_PERSPECTIVE}
  void main(){
    vec3 dims=vec3(48.,76.,48.);
    vec3 coordScale=dims/vec3(width,1.,width);
    vec3 origin=startPoint*coordScale+vec3(24.,0.,24.);
    vec3 ray=normalize(rayVector*coordScale);
    vec3 inv=sign(ray+vec3(1.e-12))/max(abs(ray),vec3(1.e-7));
    vec3 a=(vec3(0.)-origin)*inv, b=(dims-origin)*inv;
    vec3 nearFace=min(a,b), farFace=max(a,b);
    float t=max(0.,max(nearFace.x,max(nearFace.y,nearFace.z)))+.001;
    float end=min(farFace.x,min(farFace.y,farFace.z));
    if(end<t)discard;
    ivec3 cell=ivec3(clamp(floor(origin+ray*t),vec3(0.),dims-1.));
    ivec3 stepDir=ivec3(sign(ray));
    vec3 boundary=(vec3(cell)+step(vec3(0.),ray)-origin)*inv;
    vec3 axis=abs(inv);
    vec3 faceNormal=-ray;
    for(int i=0;i<174;i++){
      vec4 sampleCell=texelFetch(cells,cell,0);
      if(sampleCell.a>.001){
        vec3 hit=(origin+ray*t-vec3(24.,0.,24.))/coordScale;
        vec4 clip=treeToClip*vec4(hit,1.);
        gl_FragDepth=.5+.5*clip.z/clip.w;
        #ifdef TREE_SHADOW
          gl_FragColor=vec4(1.);
        #else
          float angle=(sampleCell.r-.5)*6.283185;
          float y=sampleCell.g*2.-1.;
          float radial=sqrt(max(0.,1.-y*y));
          vec3 n=normalize(mix(vec3(cos(angle)*radial,y,sin(angle)*radial),faceNormal,.21));
          float light=max(0.,dot(n,localSun));
          vec3 key=normalize(localSun*coordScale);
          vec3 samplePos=vec3(cell)+.5;
          float shade=1.;
          for(int j=0;j<4;j++){
            samplePos+=key*(1.75+float(j)*.58);
            if(all(greaterThanEqual(samplePos,vec3(0.))) && all(lessThan(samplePos,dims))){
              shade*=texelFetch(cells,ivec3(samplePos),0).a>.01?.67:1.;
            }
          }
          float exposed=sampleCell.a;
          float leaf=step(.12,sampleCell.b);
          vec3 needle=mix(vec3(.012,.029,.015),tipColor,clamp(sampleCell.b*.94,0.,1.));
          needle*=species==1.?vec3(.75,.93,1.13):(species==0.?vec3(.93,1.,.87):vec3(1.10,.91,.76));
          vec3 base=mix(vec3(.077,.044,.024)*variation.g,needle*variation,leaf);
          #ifdef HAS_NEEDLES
            float grain=dot(textureLod(needleMap,vec2(hit.x+hit.z,hit.y)*4.,2.).rgb,vec3(.21,.72,.07));
            base*=.81+clamp(grain*1.55,0.,.40);
          #endif
          float snow=leaf*winter*smoothstep(.44,.98,n.y*.65+exposed*.50)*(.28+.52*exposed);
          base=mix(base,vec3(.60,.67,.72),snow);
          vec3 ambient=mix(vec3(.14,.18,.24),vec3(.44,.52,.61),daylight);
          vec3 fill=ambient*(.48+.52*exposed)*(.84+.16*n.y);
          // Sunlight passes through the thin last spray on a bough. The
          // local shadow samples keep the interior and snow-covered wood dark.
          float backlight=pow(max(0.,dot(normalize(rayVector),localSun)),2.);
          float tip=leaf*exposed*shade*(1.-snow)*smoothstep(.28,.96,sampleCell.b);
          vec3 through=vec3(.20,.17,.040)*daylight*backlight*tip;
          vec3 lit = base*fill + lightColor*(base*(.34+2.15*daylight)*light*shade+through);
          gl_FragColor=vec4(throughLakeAir(lit,clip.w,treeElevation.x+hit.y*treeElevation.y),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        #endif
        return;
      }
      if(boundary.x<=min(boundary.y,boundary.z)){
        t=boundary.x;boundary.x+=axis.x;cell.x+=stepDir.x;faceNormal=vec3(-stepDir.x,0,0);
      }else if(boundary.y<=boundary.z){
        t=boundary.y;boundary.y+=axis.y;cell.y+=stepDir.y;faceNormal=vec3(0,-stepDir.y,0);
      }else{
        t=boundary.z;boundary.z+=axis.z;cell.z+=stepDir.z;faceNormal=vec3(0,0,-stepDir.z);
      }
      if(t>end || any(lessThan(cell,ivec3(0))) || any(greaterThanEqual(cell,ivec3(dims))))break;
    }
    discard;
  }`;

export function createConiferForest(group,surfaces={}){
  const entries=new Map();
  installAlderVariation(group);
  const environment={
    winter:{value:0},daylight:{value:1},sunDirection:{value:new THREE.Vector3(-.4,.6,-.7).normalize()},
    lightColor:{value:new THREE.Color('#ffc17b')},tipColor:{value:new THREE.Color('#81944d')},
    uAirColor:{value:new THREE.Color('#90a8bd')},uAirDensity:{value:CLEAR_AIR_DENSITY}
  };
  function plant(x,y,z,scale,randomAt,distant,habitat){
    const pick=habitat*.64+randomAt(250)*.36;
    const kind=pick<.42?0:pick>.65?2:1;
    const {variant,yaw,scale:jitter,hue,value}=treeCrownVariation(x,z,CONIFER_VARIANTS);
    // Preserve the existing height (also used by the separately emitted bark)
    // and vary the horizontal scale about the original root.
    const height=CROWN_SPECIES[kind].height*(.83+randomAt(70)*.31)*scale;
    const key=[kind,variant,Number(distant)].join('/');
    if(!entries.has(key))entries.set(key,[]);
    entries.get(key).push({x,y,z,height,width:(.87+randomAt(35)*.27)*jitter,angle:yaw,hue,value});
    return height;
  }
  function finalize(){
    const pose=new THREE.Object3D(),color=new THREE.Color(),materials=new Map();
    for(const [key,trees] of entries){
      const [kind,variant,far]=key.split('/').map(Number),id=kind*CONIFER_VARIANTS+variant;
      if(!materials.has(id)){
        const {rgba,spec}=grow(kind,variant);
        const cells=new THREE.Data3DTexture(rgba,W,H,D);
        cells.format=THREE.RGBAFormat;cells.minFilter=cells.magFilter=THREE.NearestFilter;cells.needsUpdate=true;
        const uniforms={...environment,cells:{value:cells},species:{value:kind},width:{value:spec.width},needleMap:{value:surfaces.spruce}};
        const mat=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines:surfaces.spruce?{HAS_NEEDLES:1}:{}});
        mat.shadowSide=THREE.FrontSide;
        const depth=new THREE.ShaderMaterial({vertexShader,fragmentShader,defines:{TREE_SHADOW:1},uniforms});
        materials.set(id,{mat,depth});
      }
      const {mat,depth}=materials.get(id), data=buildCrownData(kind,variant,!!far);
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
      const mesh=new THREE.InstancedMesh(geo,mat,trees.length);
      for(const [i,tree] of trees.entries()){
        pose.position.set(tree.x,tree.y,tree.z);pose.rotation.y=tree.angle;
        pose.scale.set(tree.height*tree.width,tree.height,tree.height*tree.width);pose.updateMatrix();
        mesh.setMatrixAt(i,pose.matrix);
        mesh.setColorAt(i,color.setRGB(tree.value*(1+tree.hue),tree.value,tree.value*(1-tree.hue)));
      }
      mesh.name='Voxel canopy / '+CROWN_SPECIES[kind].name;
      mesh.userData.crownVariant=variant;
      mesh.customDepthMaterial=depth;mesh.castShadow=!far;mesh.computeBoundingSphere();group.add(mesh);
    }
  }
  function setSeason(season){
    environment.winter.value=season==='winter'?1:0;
    environment.tipColor.value.set(({spring:'#92a759',summer:'#647f58',autumn:'#8e9856',winter:'#536e62'})[season]||'#82974f');
  }
  function update(light){
    environment.uAirColor.value.copy(light.fog);
    environment.uAirDensity.value=light.airDensity;
    if(light.sunDirection)environment.sunDirection.value.copy(light.sunDirection);
    if(light.sun)environment.lightColor.value.copy(light.sun);
    environment.daylight.value=light.daylight??1;
  }
  return {plant,finalize,setSeason,update};
}
