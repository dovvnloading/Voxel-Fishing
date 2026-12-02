import * as THREE from 'three';

// A few large, asymmetric rock masses instead of repeated staircase peaks.
// Near forests retain the voxel style; the distant mountains use facets.
export const RIDGES = [
  {name:'Glacial divide',cell:8,front:119,back:80,snowline:67,haze:.12,blue:.65,base:'#405777',rock:'#6e89ad',light:'#98a9c4',
   profile:[[-510,-140,0],[-440,-185,34],[-361,-230,51],[-294,-267,62],[-250,-294,81],[-210,-317,106],[-182,-310,98],[-153,-299,69],[-103,-300,58],[-66,-311,84],[-34,-321,105],[-7,-317,100],[25,-305,68],[66,-291,52],[106,-286,85],[151,-271,73],[201,-247,47],[280,-204,42],[367,-173,26],[455,-125,0]]},
  {name:'Slate escarpment',cell:7,front:74,back:60,snowline:65,haze:.04,blue:.35,base:'#304657',rock:'#526a80',light:'#798f9c',
   profile:[[-386,-88,0],[-336,-116,24],[-282,-145,37],[-235,-179,56],[-187,-211,42],[-147,-228,67],[-116,-225,78],[-90,-218,57],[-48,-206,29],[-9,-214,40],[34,-212,64],[71,-206,53],[105,-190,36],[155,-178,47],[211,-151,30],[286,-112,24],[348,-74,0]]},
  {name:'Wooded foothills',cell:5,front:55,back:48,snowline:99,haze:0,blue:.12,base:'#20463f',rock:'#31574e',light:'#526f62',
   profile:[[-262,-38,0],[-226,-72,16],[-192,-96,22],[-165,-124,29],[-132,-140,25],[-103,-148,33],[-75,-143,22],[-45,-151,23],[-14,-144,18],[19,-147,23],[48,-151,29],[78,-144,20],[111,-130,24],[145,-112,26],[181,-88,16],[218,-58,9],[252,-35,0]]}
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

// Large shoulders, directional gullies, and a clean summit line.
export function ridgeHeight(ridge,x,z){
  const p=ridge.profile;
  if(x<=p[0][0]||x>=p.at(-1)[0])return 0;
  let i=0;while(x>p[i+1][0])i++;
  const a=p[i],b=p[i+1],t=(x-a[0])/(b[0]-a[0]);
  const height=mix(a[2],b[2],t);
  const center=mix(a[1],b[1],t)+(noise(x*.021,4,17)-.5)*17;
  const d=Math.abs(z-center)/(z>center?ridge.front:ridge.back);
  if(d>=1)return 0;
  const cross=Math.pow(1-d,.88);
  const gully=Math.pow(1-Math.abs(noise(x*.037+(z-center)*.019,z*.009,21)*2-1),5);
  const detail=(noise(x*.055,z*.038,8)-.5)*3.5;
  let h=(height+detail)*cross-gully*height*.27*Math.sin(d*Math.PI);
  if(ridge.name==='Wooded foothills')h*=smooth(Math.max(Math.abs(x)-116,-z-103)/16);
  return Math.max(0,h);
}

const linear = n => n<=.04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
function rgb(hex) {
  const n=parseInt(hex.slice(1),16);
  return [linear((n>>16&255)/255),linear((n>>8&255)/255),linear((n&255)/255)];
}
const blend = (a,b,f) => a.map((v,i)=>mix(v,b[i],f));

// Adjacent triangles use identical sampled vertices: no stacked blocks or
// internal faces. Vary grid diagonals so the silhouette does not look tiled.
export function buildRidgeData(ridge){
  const s=ridge.cell,p=ridge.profile;
  const minX=Math.floor(p[0][0]/s)*s,maxX=Math.ceil(p.at(-1)[0]/s)*s;
  const minZ=Math.floor((Math.min(...p.map(v=>v[1]))-ridge.back-14)/s)*s;
  const maxZ=Math.ceil((Math.max(...p.map(v=>v[1]))+ridge.front+14)/s)*s;
  const nx=Math.round((maxX-minX)/s),nz=Math.round((maxZ-minZ)/s);
  const vertices=[];
  for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
    const x=minX+i*s+(hash(i,j,12)-.5)*s*.46,z=minZ+j*s+(hash(i,j,13)-.5)*s*.46;
    vertices.push([x,ridgeHeight(ridge,x,z)-.7,z]);
  }
  const get=(i,j)=>vertices[i*(nz+1)+j];
  const positions=[],normals=[],colors=[],snow=[],indices=[];
  const base=rgb(ridge.base),rock=rgb(ridge.rock),light=rgb(ridge.light);
  let cells=0;
  function tri(a,b,c){
    const u=b.map((v,i)=>v-a[i]),v=c.map((w,i)=>w-a[i]);
    let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n);n=n.map(v=>v/len);
    const x=(a[0]+b[0]+c[0])/3,z=(a[2]+b[2]+c[2])/3,h=(a[1]+b[1]+c[1])/3;
    const stratum=noise(x*.018+h*.012,z*.022,19),exposed=smooth((h-11)/52);
    const tint=blend(blend(base,rock,exposed*(.48+.52*stratum)),light,Math.max(0,.50-n[1])*.15);
    const variation=.94+noise(x*.046,z*.038,16)*.12;
    for(const point of [a,b,c]){
      indices.push(positions.length/3);positions.push(...point);normals.push(...n);
      colors.push(...tint.map(c=>clamp(c*variation)));
      const drift=(noise(point[0]*.035,point[2]*.032,24)-.5)*22,adhesion=smooth((n[1]-.25)/.60);
      snow.push(smooth((point[1]-ridge.snowline+drift)/12)*adhesion,smooth((point[1]-7+drift*.45)/20)*adhesion);
    }
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const a=get(i,j),b=get(i,j+1),c=get(i+1,j+1),d=get(i+1,j);
    if(Math.max(a[1],b[1],c[1],d[1])<=-.69)continue;
    cells++;
    if(hash(i,j,31)>.5){tri(a,b,c);tri(a,c,d);}else{tri(a,b,d);tri(b,c,d);}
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
      uHorizon:{value:new THREE.Color('#f3d1a5')},uTwilight:{value:0},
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
        uniform vec3 uHaze,uSun,uSunDirection,uHorizon;
        uniform float uDaylight,uWinter,uLayerHaze,uTwilight;
        varying vec3 vTint,vNormal,vWorld;
        varying vec2 vSnow;
        void main(){
          float snow=max(vSnow.x,vSnow.y*uWinter);
          vec3 n=normalize(vNormal);
          float d=length(cameraPosition-vWorld);
          // Faint, anti-aliased mineral seams on exposed rock walls.
          float layer=vWorld.y*.46+vWorld.x*.022-vWorld.z*.014;
          float seam=sin(layer)*.7+sin(layer*2.13+.8)*.3;
          float detail=(1.-smoothstep(.17,.70,fwidth(layer)))*(1.-abs(n.y));
          vec3 rock=vTint*(1.+seam*.025*detail);
          vec3 base=mix(rock,vec3(.78,.84,.89),snow);
          vec3 key=normalize(mix(vec3(-.8,.62,.45),uSunDirection,.35));
          float direct=max(0.,dot(n,key));
          float skyFill=.56+.44*max(n.y,0.);
          vec3 ambient=mix(vec3(.28,.39,.60),vec3(.69,.79,.97),uDaylight);
          vec3 c=base*(ambient*skyFill+uSun*direct*(.23+1.28*uDaylight));
          // Lower ravines hold more haze, with clean air at the summits.
          float heightAir=.62+.38*exp(-max(vWorld.y,0.)*.030);
          float haze=1.-exp(-d*d*.0000030*heightAir);
          haze=clamp(haze+uLayerHaze*(1.-haze),0.,.72);
          vec3 view=normalize(vWorld-cameraPosition);
          float forward=pow(max(0.,dot(view,uSunDirection)),5.);
          vec3 aerial=mix(uHaze,uHorizon,forward*uTwilight*.30);
          c=mix(c,aerial,haze);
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
        if(env.horizon)u.uHorizon.value.copy(env.horizon);
        u.uTwilight.value=env.twilight??0;
        u.uDaylight.value=env.daylight??1;
        u.uWinter.value=env.season==='winter'?1:0;
      }
    },
  };
}

// Compact, continuous evergreen silhouettes; sparse branch accents are
// reserved for the near trees. No exposed trunk gaps between crown tiers.
export function emitConifer(box,rand,x,y,z,scale=1,shade=0,distant=false){
  const r=s=>rand(x,z,s),species=r(250),fir=species<.34,old=species>.78;
  const h=(fir?10.6:old?8.3:9.5)*(.83+r(70)*.32)*scale;
  const w=h*(fir?.38:old?.58:.47),yaw=(r(254)-.5)*.34;
  const cs=Math.cos(yaw),sn=Math.sin(yaw),tint=.82+r(75)*.24;
  const emit=(mat,lx,ly,lz,sx,sy,sz,t=1,ry=0)=>box(mat,x+lx*cs+lz*sn,y+ly,z-lx*sn+lz*cs,sx,sy,sz,t,yaw+ry);
  const trunk=.40*scale*(old?1.35:1);
  emit('bark',0,h*.41,0,trunk,h*.82,trunk,tint*.87);
  const count=distant?5:fir?9:old?7:8,start=old?.28:.19,top=.94;
  const pitch=h*(top-start)/(count-1);
  const leanX=(r(277)-.5)*h*.045,leanZ=(r(278)-.5)*h*.045;
  for(let i=0;i<count;i++){
    const f=i/(count-1),cy=h*(start+f*(top-start));
    const width=w*(.12+.88*Math.pow(1-f,old?.76:1.02))*(.94+r(260+i)*.12);
    const cx=leanX*f,cz=leanZ*f,depth=pitch*1.31;
    const mat=i<2||shade>.8?'pineDark':i===count-1?'pineLight':'pine';
    emit(mat,cx,cy,cz,width,depth,width*.87,tint*(.90+f*.10));
    if(!distant&&i>0&&i<count-2&&i%2===0){
      const sign=r(289+i)>.5?1:-1,ox=width*.30*sign;
      emit('pine',cx+ox,cy-.10*depth,cz+width*.12,width*.61,depth*.68,width*.69,tint*.94,.07*sign);
      if(i%4===0)emit('pineLight',cx-ox*.66,cy+depth*.27,cz-width*.15,width*.51,depth*.50,width*.52,tint*.99,-.09*sign);
    }
    if(i%2===0&&i<count-1)emit('snow',cx,cy+depth*.5+.06*scale,cz,width*.76,.12*scale,width*.66,.96);
  }
  const capH=pitch*.95;
  emit('pineLight',leanX,h*top+pitch*.32,leanZ,w*.085,capH,w*.078,tint);
}

export function emitBroadleaf(box,rand,x,y,z,scale=1) {
  const r=s=>rand(x,z,s),h=(3.5+r(94)*2.3)*scale;
  const wide=r(541)>.47, yaw=(r(542)-.5)*.6;
  const cs=Math.cos(yaw),sn=Math.sin(yaw);
  const emit=(mat,lx,ly,lz,sx,sy,sz,tint=1,ry=0)=>
    box(mat,x+lx*cs+lz*sn,y+ly,z-lx*sn+lz*cs,sx,sy,sz,tint,yaw+ry);
  emit('bark',0,h*.57,0,.43*scale,h*1.14,.48*scale,.94);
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
