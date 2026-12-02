import * as THREE from 'three';

// Art-directed, asymmetric ridge lines. The side ridges turn toward the lake,
// so the landscape has a horizon even on ultrawide displays.
export const RIDGES = [
  { name:'Glacial divide', cell:5.8, step:2.1, front:100, back:76, snowline:63,
    haze:.18, blue:.52, base:'#536880', rock:'#77869b', light:'#a1abb5',
    profile:[[-510,-140,0],[-460,-164,43],[-393,-205,68],[-348,-240,52],[-294,-274,89],[-246,-290,68],[-204,-310,98],[-175,-300,85],[-137,-316,105],[-106,-311,78],[-62,-307,92],[-25,-295,68],[18,-305,87],[64,-295,59],[113,-280,94],[143,-270,75],[196,-250,85],[243,-234,58],[298,-210,73],[367,-174,42],[455,-125,0]] },
  { name:'Slate escarpment', cell:4.2, step:1.65, front:67, back:54, snowline:54,
    haze:.075, blue:.25, base:'#3f5962', rock:'#60717b', light:'#929a9c',
    profile:[[-386,-88,0],[-336,-111,29],[-285,-143,48],[-235,-176,39],[-187,-201,61],[-151,-214,48],[-122,-217,70],[-92,-224,56],[-61,-207,45],[-28,-204,68],[5,-212,74],[39,-207,49],[77,-200,64],[105,-187,42],[145,-180,59],[186,-164,42],[232,-143,49],[286,-112,28],[348,-74,0]] },
  { name:'Wooded foothills', cell:3.5, step:1.35, front:49, back:47, snowline:99,
    haze:.015, blue:.08, base:'#294f49', rock:'#496765', light:'#71817c',
    profile:[[-262,-38,0],[-226,-71,24],[-192,-93,31],[-165,-119,38],[-132,-139,31],[-103,-146,41],[-75,-142,28],[-45,-151,36],[-14,-144,25],[19,-147,32],[48,-151,40],[78,-144,29],[111,-130,34],[145,-112,37],[181,-88,26],[218,-58,16],[252,-35,0]] },
];

const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b,x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = x => { x=clamp(x); return x*x*(3-2*x); };
const hash = (x,z,s=0) => {
  const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453123;
  return n-Math.floor(n);
};
function noise(x,z,s=0) {
  const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
  return mix(mix(hash(i,j,s),hash(i+1,j,s),u),mix(hash(i,j+1,s),hash(i+1,j+1,s),u),v);
}

// Height field: long continuous spines, offset shoulders, erosion gullies,
// and much finer terraces than the old stack of independent square cones.
export function ridgeHeight(ridge,x,z) {
  const p=ridge.profile;
  if(x<=p[0][0] || x>=p[p.length-1][0]) return 0;
  let i=0;
  while(x>p[i+1][0]) i++;
  const a=p[i],b=p[i+1],t=(x-a[0])/(b[0]-a[0]);
  const height=mix(a[2],b[2],t);
  const center=mix(a[1],b[1],t)+(noise(x*.037,4,17)-.5)*13;
  const slope=z>center?ridge.front:ridge.back;
  const d=Math.abs(z-center)/slope;
  if(d>=1) return 0;
  const cross=Math.pow(1-d,1.16);
  const relief=(noise(x*.049,z*.043,5)-.5)*10+(noise(x*.14,z*.12,8)-.5)*3.6;
  // Gullies follow the fall line instead of sprinkling white/noisy cubes.
  const cut=Math.pow(1-Math.abs(noise(x*.092+(z-center)*.018,z*.026,21)*2-1),3);
  const h=(height+relief)*cross-cut*8.5*cross*Math.sin(d*Math.PI);
  return Math.max(0,Math.floor(h/ridge.step)*ridge.step);
}

const linear = n => n<=.04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
function rgb(hex) {
  const n=parseInt(hex.slice(1),16);
  return [linear((n>>16&255)/255),linear((n>>8&255)/255),linear((n&255)/255)];
}
const blend = (a,b,f) => a.map((v,i)=>mix(v,b[i],f));

// Generate only the exposed tops and cliff faces. No buried boxes or interior
// faces, no extra draw calls for snow. Flat normals preserve the voxel style.
export function buildRidgeData(ridge) {
  const s=ridge.cell,p=ridge.profile;
  const minX=Math.floor(p[0][0]/s)*s,maxX=Math.ceil(p.at(-1)[0]/s)*s;
  const minZ=Math.floor((Math.min(...p.map(v=>v[1]))-ridge.back-9)/s)*s;
  const maxZ=Math.ceil((Math.max(...p.map(v=>v[1]))+ridge.front+9)/s)*s;
  const nx=Math.round((maxX-minX)/s),nz=Math.round((maxZ-minZ)/s);
  const heights=new Float32Array(nx*nz);
  let cells=0;
  for(let i=0;i<nx;i++) for(let j=0;j<nz;j++){
    const h=ridgeHeight(ridge,minX+(i+.5)*s,minZ+(j+.5)*s);
    heights[i*nz+j]=h;if(h>0)cells++;
  }
  const get=(i,j)=>i<0||i>=nx||j<0||j>=nz?0:heights[i*nz+j];
  const positions=[],normals=[],colors=[],snow=[],indices=[];
  const base=rgb(ridge.base),rock=rgb(ridge.rock),light=rgb(ridge.light);
  function quad(verts,n,x,z,h,top,steep){
    const index=positions.length/3;
    const grain=noise(x*.063,z*.06,13);
    const seam=noise(x*.032,h*.105,19);
    const exposed=smooth((h-13)/48)*(.66+grain*.34);
    let tint=blend(base,rock,exposed);
    tint=blend(tint,light,Math.max(0,seam-.46)*.55+steep*.11);
    const variation=.87+noise(x*.19,z*.17,9)*.22;
    const drift=(noise(x*.075,z*.057,24)-.5)*21+noise(x*.19,z*.18,27)*6;
    for(const v of verts){
      positions.push(...v);normals.push(...n);
      const strata=top?1:mix(.74,1,clamp((v[1]-(h-8))/8));
      colors.push(...tint.map(c=>c*variation*strata));
      const snowAltitude=v[1]-ridge.snowline+drift;
      const winterAltitude=v[1]-9+drift*.55;
      const adhesion=top?mix(.88,.53,steep):.28;
      snow.push(smooth(snowAltitude/12)*adhesion,smooth(winterAltitude/13)*adhesion);
    }
    indices.push(index,index+1,index+2,index,index+2,index+3);
  }
  for(let i=0;i<nx;i++) for(let j=0;j<nz;j++){
    const h=get(i,j);if(h<=0)continue;
    const x0=minX+i*s,x1=x0+s,z0=minZ+j*s,z1=z0+s,x=x0+s/2,z=z0+s/2;
    const neighbors=[get(i-1,j),get(i+1,j),get(i,j-1),get(i,j+1)];
    const steep=clamp(Math.max(...neighbors.map(y=>Math.abs(h-y)))/(s*2.3));
    quad([[x0,h,z0],[x0,h,z1],[x1,h,z1],[x1,h,z0]],[0,1,0],x,z,h,true,steep);
    const [west,east,north,south]=neighbors.map(y=>y>0?y:-1);
    if(west<h)quad([[x0,west,z1],[x0,h,z1],[x0,h,z0],[x0,west,z0]],[-1,0,0],x,z,h,false,steep);
    if(east<h)quad([[x1,east,z0],[x1,h,z0],[x1,h,z1],[x1,east,z1]],[1,0,0],x,z,h,false,steep);
    if(north<h)quad([[x0,north,z0],[x0,h,z0],[x1,h,z0],[x1,north,z0]],[0,0,-1],x,z,h,false,steep);
    if(south<h)quad([[x1,south,z1],[x1,h,z1],[x0,h,z1],[x0,south,z1]],[0,0,1],x,z,h,false,steep);
  }
  return {positions,normals,colors,snow,indices,cells};
}

export function createMountainBackdrop(group) {
  const layers=RIDGES.map(ridge=>{
    const data=buildRidgeData(ridge);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
    geometry.setAttribute('aSnow',new THREE.Float32BufferAttribute(data.snow,2));
    geometry.setIndex(data.indices);geometry.computeBoundingSphere();
    const uniforms={
      uHaze:{value:new THREE.Color('#aabfc0')},uSun:{value:new THREE.Color('#ffb86f')},
      uSunDirection:{value:new THREE.Vector3(-.4,.5,-.7).normalize()},
      uDaylight:{value:1},uWinter:{value:0},uLayerHaze:{value:ridge.haze},
    };
    const material=new THREE.ShaderMaterial({vertexColors:true,uniforms,fog:false,
      vertexShader:`
        attribute vec2 aSnow;
        varying vec3 vTint,vNormal,vWorld;
        varying vec2 vSnow;
        void main(){
          vTint=color;vSnow=aSnow;
          vNormal=normalize(mat3(modelMatrix)*normal);
          vec4 world=modelMatrix*vec4(position,1.);
          vWorld=world.xyz;
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader:`
        uniform vec3 uHaze,uSun,uSunDirection;
        uniform float uDaylight,uWinter,uLayerHaze;
        varying vec3 vTint,vNormal,vWorld;
        varying vec2 vSnow;
        void main(){
          float snow=max(vSnow.x,vSnow.y*uWinter);
          vec3 base=mix(vTint,vec3(.69,.76,.79),snow);
          float direct=max(0.,dot(normalize(vNormal),uSunDirection));
          vec3 ambient=mix(vec3(.19,.26,.40),vec3(.71,.79,.87),uDaylight);
          vec3 c=base*(ambient+uSun*direct*(.20+.77*uDaylight));
          float d=length(cameraPosition-vWorld);
          float haze=1.-exp(-d*d*.0000024);
          haze=clamp(haze+uLayerHaze*(1.-haze),0.,.88);
          // Distant ranges are lit by the air, not a flat global gray fog.
          c=mix(c,uHaze,haze);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Horizon / '+ridge.name;
    group.add(mesh);
    return {ridge,uniforms,mesh};
  });
  return {
    update(env){
      for(const {ridge,uniforms:u} of layers){
        if(env.fog)u.uHaze.value.copy(env.fog).lerp(env.zenith||env.fog,ridge.blue);
        if(env.sun)u.uSun.value.copy(env.sun);
        if(env.sunDirection)u.uSunDirection.value.copy(env.sunDirection);
        u.uDaylight.value=env.daylight??1;
        u.uWinter.value=env.season==='winter'?1:0;
      }
    },
  };
}

// Three silhouettes share the existing seasonal materials and instance batches.
// Branch pads are offset, with different widths, heights and sun-facing tips.
export function emitConifer(box,rand,x,y,z,scale=1,shade=0,distant=false) {
  const r=s=>rand(x,z,s);
  const species=r(250);
  const old=species>.78, fir=species<.32;
  const h=(fir?9.1:old?7.4:8.1)*(0.82+r(70)*.4)*scale;
  const width=h*(fir?.39:old?.61:.49);
  const yaw=(r(254)-.5)*.36;
  const cs=Math.cos(yaw),sn=Math.sin(yaw);
  const emit=(mat,lx,ly,lz,sx,sy,sz,tint=1,ry=0)=>
    box(mat,x+lx*cs+lz*sn,y+ly,z-lx*sn+lz*cs,sx,sy,sz,tint,yaw+ry);
  const tint=.83+r(75)*.28;
  const trunk=.35*scale*(old?1.45:1);
  emit('bark',0,h*.43,0,trunk,h*.86,trunk,tint);
  if(!distant&&old) {
    emit('bark',trunk*.6,.17*scale,0,trunk*2.5,.34*scale,trunk*.8,tint);
    emit('bark',0,.14*scale,-trunk*.65,trunk*.8,.28*scale,trunk*2.6,tint*.9);
  }
  const tiers=distant?5:fir?7:6;
  const start=old?.36:fir?.22:.27;
  for(let i=0;i<tiers;i++){
    const f=i/(tiers-1);
    const cy=h*(start+f*(.94-start));
    const w=width*Math.pow(1-f*.91,old?.72:fir?1.1:.94)*(0.89+r(260+i)*.20);
    const leanX=(r(277)-.5)*h*.065*f,leanZ=(r(278)-.5)*h*.065*f;
    const depth=h*(fir?.114:.137)*(1-f*.34);
    const core=shade>.72||i===0?'pineDark':'pine';
    emit(core,leanX,cy,leanZ,w*.59,depth,w*.59,tint*(.91+f*.16));
    const count=distant?2:old?3:3;
    const axis=Math.floor(r(289+i)*4);
    for(let k=0;k<count;k++){
      const a=((axis+k+(i%2))%4)*Math.PI/2;
      const radius=w*(.22+r(310+i*5+k)*.095);
      const lx=leanX+Math.cos(a)*radius,lz=leanZ+Math.sin(a)*radius;
      const lift=depth*(.04+k*.105);
      const sx=w*(.48+r(355+i*5+k)*.09),sz=w*(.31+r(400+i*5+k)*.13);
      const sy=depth*(.63+r(445+i*5+k)*.24);
      const mat=k===0&&i>0&&shade<.83?'pineLight':k===count-1?'pineDark':'pine';
      emit(mat,lx,cy+lift,lz,sx,sy,sz,tint*(.89+r(490+i*5+k)*.19),-a);
      // Snow sits on individual branch shelves, not floating above the crown.
      if(k===0&&(i%2===0||!distant&&r(535+i)>.62)){
        emit('snow',lx,cy+lift+sy*.5+.075*scale,lz,sx*.78,.15*scale,sz*.84,.96,-a);
      }
    }
    if(i===tiers-1) {
      emit('pineLight',leanX,h*.994,leanZ,.30*scale,.49*scale,.30*scale,tint);
    }
  }
}

export function emitBroadleaf(box,rand,x,y,z,scale=1) {
  const r=s=>rand(x,z,s),h=(3.5+r(94)*2.3)*scale;
  const wide=r(541)>.47, yaw=(r(542)-.5)*.6;
  const cs=Math.cos(yaw),sn=Math.sin(yaw);
  const emit=(mat,lx,ly,lz,sx,sy,sz,tint=1,ry=0)=>
    box(mat,x+lx*cs+lz*sn,y+ly,z-lx*sn+lz*cs,sx,sy,sz,tint,yaw+ry);
  emit('bark',0,h*.5,0,.43*scale,h,.48*scale,.94);
  const reach=(wide?1.6:1.05)*scale;
  emit('bark',reach*.48,h*.78,0,reach*1.45,.27*scale,.31*scale,.93);
  emit('bark',-reach*.38,h*.87,-.18*scale,reach*1.15,.23*scale,.29*scale,.87);
  const lobes=wide?9:8;
  for(let i=0;i<lobes;i++){
    const a=i*2.399963+r(550+i)*.27;
    const d=i===0?0:reach*(.55+r(570+i)*.62);
    const w=(i===0?2.45:1.45+r(590+i)*.8)*scale;
    const lift=(i===0?1.05:wide?.24:.66)+r(610+i)*.74;
    const cy=h+lift*scale,sy=w*(.63+r(630+i)*.18);
    const lx=Math.cos(a)*d,lz=Math.sin(a)*d;
    emit(i<3||i%3===0?'leafLight':'leaf',lx,cy,lz,w,sy,w*.84,.82+r(650+i)*.27);
    if(i%3===0)emit('snow',lx,cy+sy*.5+.075*scale,lz,w*.86,.15*scale,w*.73,.96);
  }
}
