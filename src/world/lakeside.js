import * as THREE from 'three';
import { rand } from './terrain.js';
import { tagShadowBoxes } from './shadow-casters.js';

// The near banks need a distinct silhouette at the height of a standing
// angler. Build them once into the same instanced batches as the far shore.
export function buildLakeside(emit,groundHeight) {
  const box=tagShadowBoxes(emit,'ground');
  const bough=tagShadowBoxes(emit,'tree');
  function branch(a,b,diameter,key='bark',tint=1) {
    const [x,y,z]=a,dx=b[0]-x,dy=b[1]-y,dz=b[2]-z;
    const yaw=Math.atan2(-dz,dx),angle=-Math.atan2(Math.hypot(dx,dz),dy);
    box(key,x+dx*.5,y+dy*.5,z+dz*.5,diameter,Math.hypot(dx,dy,dz),diameter,tint,yaw,angle);
  }
  function foliage(x,y,z,spread,seed) {
    for(let i=0;i<47;i++){
      const a=i*2.4,r=spread*Math.sqrt(i/47),size=spread*(.11+.23*rand(i,seed));
      const ox=Math.cos(a)*r,oz=Math.sin(a)*r,oy=spread*(rand(i,seed,6)*.64-.22)-r*.25;
      const tint=(1.06-.4*oz/spread+oy*.12)*(.25+1.22*rand(i,seed,8));
      bough('aspen',x+ox,y+oy,z+oz,size,size*(.69+rand(i,seed,7)*.52),size*.89,tint,a*.13,.05*Math.sin(a));
    }
  }
  function aspen(x,z,h,lean=.13) {
    const y=groundHeight(x,z),root=[x,y-.21,z],fork=[x+h*lean,y+.57*h,z];
    branch(root,fork,h*.049);
    for(let i=0;i<8;i++){
      const a=i*2.4;
      const spread=h*(.26-.024*i);
      const end=[fork[0]+Math.cos(a)*spread,y+h*(.72+.035*i),z+Math.sin(a)*spread];
      branch(fork,end,h*.018);
      foliage(...end,h*.158,i+x);
    }
  }
  // A split trunk leans over the boathouse pool. All limbs, even those
  // above the normal camera, have real roots visible from scenic view.
  const root=[-19,groundHeight(-19,12)-.41,12],crook=[-18.4,8.1,10.9],fork=[-16.6,11.92,8.7];
  branch(root,crook,1.16);branch(crook,fork,.71);
  for(const [i,end] of [[-13.4,13.7,4.1],[-16,11,6.1],[-17.5,10.4,8.5],[-12.5,13.8,7.2],
    [-19,13,8],[-15,12.5,9.1],[-18,10.2,10.7],[-14.9,13.4,3.4],[-16.5,15,6]].entries()){
    branch(fork,end,.19+.1*rand(i,2));
    foliage(...end,1.47,i+4);
    const tip=[end[0]+1.26,end[1]+.33,end[2]-.7];
    branch(end,tip,.096);
    foliage(...tip,1.02,i+22);
  }
  for(const site of [[-30,-7,8.5],[-40,-4,10],[-57,-28,11],[-56,-20,8],
    [-61,-18,8],[-66,-30,13],[-72,-53,11],[-66,-68,8],[-51,-73,11],[-41,-79,12],[-59,-66,15],[-22,-85,14],[-75,-37,12]])if(groundHeight(...site)>0)aspen(...site);

  function fir(x,z,h,seed){
    const y=groundHeight(x,z);
    if(y<0)return;
    box('bark',x,y+h*.48,z,h*.038,h,h*.043,1.22);
    // Broken whorls. Each bough droops out from the stem, then a
    // thinner spray turns up at its tip. Keep daylight between tiers.
    for(let tier=0;tier<7;tier++){
      const k=tier/7,radius=(.206-.155*k)*h,base=y+h*(.229+.116*tier);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3+tier*2.43+.24*rand(j,tier,seed+4);
        const length=radius*(.68+.56*rand(j,tier,seed));
        const tint=(.43+.58*k+rand(j,seed,tier)*.74);
        const height=base+h*(rand(tier,j,seed)-.5)*.054;
        for(let step=0;step<4;step++){
          const r=length*(.13+.24*step),cx=x+r*Math.cos(a),cz=z-r*Math.sin(a);
          const w=radius*(.54-.082*step),cy=height-r*.34;
          bough('spruce',cx,cy,cz,w,h*(.094-.017*step),w,tint*(.68+step*.32),a,-.14);
          if(step===3)bough('spruce',cx,cy+.019*h,cz,w*.48,h*.071,w*.66,tint*1.9,a);
          if(step===2)box('snow',cx,cy+.03*h,cz,w*1.23,h*.017,w*1.12,.96,a);
        }
      }
    }
    bough('spruce',x,y+h*.958,z,h*.026,h*.117,h*.031,1.51);
  }
  for(const [i,site] of [[-32,-55,12.1],[-27,-59,14.9],[-42,0,16],[-39,-7,14],
     [-50,-24,15],[-54,-29,12],[-58,-35,19],[-64,-14,15],[45,-46,12],[49,-46,14]].entries())fir(...site,i);

  function grass(x,y,z,h,seed,bloom=false){
    const a=rand(seed,x)*6.28;
    for(let j=0;j<8;j++){
      const angle=j*2.4+a,delta=h*(.12+.68*rand(j,seed,322)),height=h*(.4+rand(j,seed,388)*.97);
      const mid=[x+delta*.39*Math.cos(angle),y+height*.73,z+delta*.39*Math.sin(angle)];
      const end=[x+delta*Math.cos(angle),y+height,z+delta*Math.sin(angle)];
      branch([x,y-.08,z],mid,h*.09,'grass',.74+rand(seed,j,4));
      branch(mid,end,h*.059,'grassLight',.91+rand(j,seed,5));
    }
    if(!bloom)return;
    for(let i=0;i<4;i++){
      const ox=x+Math.sin(i*2.4)*h*.39,oz=z+Math.cos(i*2.4)*h*.39;
      const top=y+h*(1.1+.92*rand(seed,i,400));
      branch([x,y,z],[ox,top,oz],.025,'grassLight');
      for(let j=0;j<5;j++){
        const r=h*(.21-.022*j);
        box(i===0?'flower':'foxglove',ox+r*.45*Math.cos(j*2.4),top-.39*h+j*.117*h,oz+r*.45*Math.sin(j*2.4),r,r*.97,r,1+j*.35,j);
      }
    }
  }
  // Dark wet flanks below a broken, sun-catching cap of lichen.
  for(const [x,z,r,n] of [[1.23,7.53,1.28,17],[-4.92,14.05,1.49,19],[-27,2,4.6,27],
    [-21,9.9,3.32,19],[-15.9,13,1.92,10],[-29,-56,6.4,24],[-51,-26,5.2,16],[41,-41,3.9,11]]){
    for(let i=0;i<n;i++){
      const a=i*2.4,l=Math.sqrt(i/n)*r,bx=x+l*Math.cos(a),bz=z+l*Math.sin(a);
      const w=(.72+rand(i,z)*.82)*Math.min(1.74,r*.55);
      const top=Math.max(.07,groundHeight(bx,bz))+w*(.17+.34*rand(x,i,222));
      box(i%4?'stone':'stoneDark',bx,top-w*.61,bz,w*1.29,w*1.3,w,.96+rand(i,x,36)*1.31,a);
      if(i%4!==0){
        for(let t=0;t<7;t++)box('moss',bx+.31*w*Math.sin(t*3),top+.044,bz+.23*w*Math.cos(t*5),w*.32,.09,w*.27,.65+rand(i+t,z,72),a+t);
        box('snow',bx,top+.15,bz,w*.78,.114,w*.74,.96,a);
        if(i%2)grass(bx,top+.05,bz,.23+w*.18,i+x,i%3===0);
      }
    }
  }
  for(let i=0;i<24;i++){
    const x=-26.8+rand(i,134)*9,z=6.7+rand(i,134)*5+rand(i,43)*1.9;
    const y=groundHeight(x,z);
    if(y>0)grass(x,y+.26,z,.61+rand(i,53)*.41,i,true);
  }
  for(const [x,z,h] of [[-.58,8.61,1.66],[-.54,8.89,1.12],[.62,5.97,2.15],[-4.62,12.42,1.32],
    [-5.51,13.47,1.82],[-13.1,11.4,1.6],[-15.1,10.7,1.36],[-26,4.85,1.76]]){
    grass(x,.068,z,h*.8,x);
    for(let i=0;i<4;i++){
      const a=i*2.4,px=x+Math.sin(a)*.36,pz=z+Math.cos(a)*.387;
      const y=h*(.76+rand(i,x)*.49);
      branch([x,-.1,z],[px,y,pz],.033,'reed',1.7);
      box('woodDark',px,y,pz,.095,.35,.094,1.41,a,.11);
      box('reed',px,y+.195,pz,.025,.14,.025,1.33);
    }
  }
  for(const [x,z,scale] of [[-2.03,8.93,1],[-2.44,7.81,.84],[-2.82,2.89,1],[-1.87,3.21,.86],
    [-13.2,8.11,1.3],[-14.86,8.54,1.1],[-16.69,8.33,.97],[-41,-29,1.17],[32,-44,1.2]]){
    for(let i=0;i<9;i++){
      const a=i*2.399,l=Math.sqrt(i)*.42*scale;
      const px=x+l*Math.cos(a),pz=z+l*Math.sin(a),r=(.26+rand(i,x)*.27)*scale;
      if(groundHeight(px,pz)>=0)continue;
      box('lily',px,.034+i*.003,pz,r,.045,r*.76,.81+rand(i,z),a);
      box('lily',px,.04+i*.003,pz,r*.78,.044,r*.96,.99+rand(i,z),a+.25);
      if(i>0)continue;
      for(let j=0;j<9;j++){
        const angle=j*2.399;
        box(j%2?'petal':'flower',x+.118*scale*Math.cos(angle),.114,z-.118*scale*Math.sin(angle),
          .26*scale,.055,.095,1.35,angle,.41+j*.061);
      }
      box('petal',x,.15,z,.117,.096,.115,1.6);
    }
  }
}

// One additive point batch. A small view-space offset places the halo in
// front of the lamp glass, while solid posts and trees still occlude it.
export function createLampHalos(group,lanternPositions,cabin){
  const {cabinX:x,cabinY:y,cabinZ:z}=cabin;
  const positions=lanternPositions.map(v=>v.toArray());
  for(const s of [-1,1]){
    positions.push([x+4.88,y+2.71,z+s*1.95],[x+s*2.45,y+2.71,z+4.29]);
  }
  positions.push([x,y+6.41,z+5.13]);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions.flat(),3));
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{intensity:{value:1},height:{value:900}},
    vertexShader:`
      uniform float height;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.xyz-=normalize(p.xyz)*.42;
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(height*projectionMatrix[1][1]*1.61/(-p.z),12.,198.);
      }`,
    fragmentShader:`
      uniform float intensity;
      void main(){
        float r=2.*length(gl_PointCoord-.5);
        float glow=exp(-r*r*5.)*.13+exp(-r*r*28.)*.33+exp(-r*r*172.)*1.66;
        gl_FragColor=vec4(vec3(1.,.268,.026)*intensity,glow);
      }`
  });
  const lights=new THREE.Points(geometry,material);
  lights.name='Lantern halos';
  const size=new THREE.Vector2();
  lights.onBeforeRender=renderer=>{
    material.uniforms.height.value=renderer.getRenderTarget()?.height??renderer.getDrawingBufferSize(size).y;
  };
  group.add(lights);
  return intensity=>{material.uniforms.intensity.value=intensity;};
}
