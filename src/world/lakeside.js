import * as THREE from 'three';
import { anchored, PAD } from './motion.js';
import { bankTop } from '../bank.js';
import { rand } from './terrain.js';
import { tagShadowBoxes } from './shadow-casters.js';

// The stone cap shifts with the chipped profile before instance scale and yaw.
export function stoneVertex(x,y,z){
  const chip=rand(Math.round(x*20),Math.round(z*20),1)-.5;
  return [x*(1+chip*.23)+y*.13,y+chip*.14+z*.22,z*(1+chip*.22)];
}

// Each tier has a shaded collar, a drooping skirt and broken outer
// shoots. Tip coordinates stay local to the trunk even on a tilted limb.
export function growSpruce(emit,x,y,z,h,seed){
  emit=anchored(emit,x,y,z,h);
  const bark=h*.036;
  emit('bark',x,y+h*.437,z,bark,h*.926,bark,1.18);
  const width=h*(.21+.056*rand(seed,32));
  const skirt=.177+.118*rand(seed,46);
  const tiers=7+Math.floor(rand(seed,13)*2.55);
  const yaw=rand(seed,15)*6.28;
  const tone=.84+.35*rand(seed,91);
  const leaf=(a,r,cy,w,t,d,tint,tilt,exposure,snow=false)=>{
    const px=x+r*Math.cos(a),pz=z-r*Math.sin(a);
    emit('spruce',px,cy,pz,w,t,d,tint*tone,a,tilt,false,exposure);
    if(snow)emit('snow',px,cy+t*.514,pz,w*.91,h*.014,d*.91,1,a,tilt);
  };
  for(let tier=0;tier<tiers;tier++){
    const q=tier/tiers,base=y+h*(skirt+(.99-skirt)*q);
    const spacing=(1-skirt)*h/tiers;
    const whorl=yaw+tier*2.391;
    const radius=width*Math.pow(1-q,.77)*(1.11-.18*rand(seed,tier,17));
    const thickness=spacing*(.871-.398*q);
    const branches=tier===tiers-1?4:6;
    // The broad dark volume at the base anchors the ragged outer silhouette.
    leaf(whorl,0,base,radius,thickness*1.41,radius,.7+.32*q,0,0);
    for(let j=0;j<branches;j++){
      const a=whorl+j*2*Math.PI/branches+.27*rand(j,tier,seed+4);
      const length=radius*(.721+.496*rand(j,tier,seed));
      const light=.94+.54*q+.64*rand(j,seed,tier);
      const level=base+spacing*(rand(tier,j,seed)-.45)*.24;
      const drop=spacing*(.313+.446*rand(seed,tier,j))*(1-.73*q);
      const outer=level-drop;
      const thick=thickness*(.61+.31*rand(j,seed,tier+1));
      leaf(a,length*.405,level-.38*drop,length*.68,thick*1.17,radius*.64,light,-.11,.23,true);
      leaf(a,length*.753,outer+.18*drop,length*.56,thick*.93,radius*.52,light*1.34,-.123,.64,true);
      // Notch the underside and grow some of the young tips upward.
      const twig=rand(seed+44,j,tier);
      leaf(a,length*(.97+.08*twig),outer+(.44*twig-.28)*thick,length*.252,thick*(.43+.42*twig),
        radius*.287,light*1.5,.055,1);
      if(twig>.31)leaf(a+.196,length*.839,outer-thick*.44,length*.266,thick*.58,radius*.254,light,-.12,.81);
      if(twig<.65)leaf(a-.218,length*.966,outer+thick*.21,length*.175,thick*.53,radius*.206,light*1.19,.11,.96);
    }
  }
  leaf(yaw,0,y+h*.944,h*.038,h*.077,h*.039,1.74,0,.27,true);
  leaf(yaw+.65,0,y+h*.994,h*.015,h*.044,h*.018,2.1,0,.71);
  for(let j=0;j<4;j++)leaf(yaw+j*1.571,h*.022,y+h*.95,h*.034,h*.021,h*.023,2.21,-.27,.91);
}

// The near banks need a distinct silhouette at the height of a standing
// angler. Build them once into the same instanced batches as the far shore.
export function buildLakeside(emit,groundHeight,bankCells) {
  const box=tagShadowBoxes(emit,'ground');
  const bough=tagShadowBoxes(emit,'tree');
  function branch(draw,a,b,diameter,key='bark',tint=1) {
    const [x,y,z]=a,dx=b[0]-x,dy=b[1]-y,dz=b[2]-z;
    const yaw=Math.atan2(-dz,dx),angle=-Math.atan2(Math.hypot(dx,dz),dy);
    draw(key,x+dx*.5,y+dy*.5,z+dz*.5,diameter,Math.hypot(dx,dy,dz),diameter,tint,yaw,angle);
  }
  function foliage(draw,x,y,z,spread,seed) {
    for(let i=0;i<47;i++){
      const a=i*2.4,r=spread*Math.sqrt(i/47),size=spread*(.085+.24*rand(i,seed));
      const ox=Math.cos(a)*r,oz=Math.sin(a)*r,oy=spread*(rand(i,seed,6)*.64-.22)-r*.25;
      const tint=(1.21+(.43*ox-.47*oz+.68*oy)/spread)*(.59+1.63*rand(i,seed,8));
      draw('aspen',x+ox,y+oy,z+oz,size,size*(.69+rand(i,seed,7)*.52),size*.89,tint,a*.13,.05*Math.sin(a));
    }
  }
  function aspen(x,z,h,lean=.055) {
    const y=groundHeight(x,z),root=[x,y-.21,z],fork=[x+h*lean,y+.57*h,z];
    const crown=anchored(bough,x,y,z,h);
    branch(crown,root,fork,h*.049);
    for(let i=0;i<8;i++){
      const a=i*2.4;
      const spread=h*(.264-.028*i)*(.79+.51*rand(i,x,452));
      const end=[fork[0]+Math.cos(a)*spread,y+h*(.595+.046*i+.051*rand(i,x,24)),z+Math.sin(a)*spread];
      branch(crown,fork,end,h*.018);
      foliage(crown,...end,h*(.117+.041*rand(i,x,45)),i+x);
    }
  }
  // A split trunk leans over the boathouse pool. All limbs, even those
  // above the normal camera, have real roots visible from scenic view.
  const root=[-19,groundHeight(-19,12)-.41,12],crook=[-18.4,8.1,10.9],fork=[-16.6,11.92,8.7];
  const canopy=anchored(bough,...root,15-root[1]);
  branch(canopy,root,crook,1.16);branch(canopy,crook,fork,.71);
  for(const [i,end] of [[-13.4,13.7,4.1],[-17.4,12.4,6.9],[-17.5,11.4,8.5],[-12.5,13.8,7.2],
    [-19,13,8],[-15,13.1,9.1],[-18,10.2,10.7],[-16.3,13.9,5.9],[-16.5,15,6]].entries()){
    branch(canopy,fork,end,.19+.1*rand(i,2));
    foliage(canopy,...end,1.47,i+4);
    const tip=[end[0]+1.26,end[1]+.33,end[2]-.7];
    branch(canopy,end,tip,.096);
    foliage(canopy,...tip,1.02,i+22);
  }
  // Leave the full sweep of each crown outside the gables and porch.
  for(const site of [[-52,-29,11],[-45,-3,8.4],[-57,-28,11],[-56,-20,8],
    [-61,-18,8],[-66,-30,13],[-72,-58,8.4],[-67,-67,12],[-53,-74,10],[-40,-81,8],
    [-59,-69,7],[-22,-85,10],[-75,-41,15],[-74,-51,7],[-61,-68,9],[-55,-76,7],
    [-45,-81,10],[-26,-86,10],[-16,-89,7],[-80,-45,11],[-26,-92,11],[-42.6,-12.5,10]])if(groundHeight(...site)>0)aspen(...site);

  // Two older trees on the stone island, then groups at different
  // elevations along the far bank. Leave a notch across the sunset.
  const firSites=[
    [-31.8,-54.7,12.57],[-26.7,-58.1,15.73],[-44.5,.2,13],[-46,-6.5,13.25],
    [-50,-24,15],[-54,-29,12],[-58,-35,19],[-64,-14,15],[45,-46,12],[49,-46,14],
    [-75,-55,18],[-71,-62,14],[-64,-73,21],[-56,-81,14],[-47,-80,15],[-42,-89,16],
    [-29,-87,11],[-20,-90,15],[-15,-94,13],[-81,-43,14],[-74,-69,22],
    [-90,-53,19],[-87,-59,16],[-87,-67,20],[-76,-65,16],[-69,-70,18],
    [-64,-67,14],[-59,-77,17],[-57,-74,12],[-52,-83,17],[-43,-84,12],
    [-39,-81,14],[-33,-89,11],[-23,-88,10],[-18,-86,16],[-13,-91,19],
    [-47,-9,14],[-53,-15,11],[-49,-17,15]
  ];
  for(const [seed,[x,z,h]] of firSites.entries()){
    const y=groundHeight(x,z);
    if(y>=0)growSpruce(bough,x,y,z,h,seed);
  }

  // Shelving ledges turn the far bank into distinct headlands. Sink
  // their feet into the mapped bank and leave openings between spurs.
  for(const [x,z,h] of [[-74,-56,5],[-66,-65,3.9],[-55,-74,5.8],[-47,-78,2.9],
    [-30,-86,5.2],[-21,-87,3],[-9,-90,4.1],[-64,-34,3.1],[13,-87,4.6],[28,-84,3.5]]){
    for(let i=0;i<22;i++){
      const a=i*2.4,r=Math.sqrt(i)*1.53;
      const px=x+r*Math.cos(a),pz=z+r*Math.sin(a);
      const y=groundHeight(px,pz);
      if(y<0)continue;
      const w=1.4+rand(i,x,34)*2.55,sy=h*(1.-r*.093)*(.55+rand(x,i,443)*.78);
      box(i%4?'stone':'stoneDark',px,y+.26*sy,pz,w*1.26,sy*1.56,w,1.6+rand(x,i,725)*2.76,a);
      const top=y+sy;
      box('moss',px,top,pz,w*.87,.42,w*.84,1.46+rand(i,z,13),a);
      for(let j=0;j<3;j++){
        const ox=Math.cos(a+j*2.4),oz=Math.sin(a+j*2.4),drop=.48+rand(i,j,14);
        box('stoneDark',px+ox*w*.49,top-drop-.37,pz+oz*w*.57,w*.72,1.96,w*.67,1.3+rand(i,j)*1.61,a+.4);
        box('moss',px+ox*w*.49,top-drop+.51,pz+oz*w*.57,w*.55,.19,w*.6,1.03+rand(i,j,5),a+.4);
      }
      box('snow',px,top+.21,pz,w*.75,.18,w*.75,1,a);
      if(i%2)grass(px,top+.11,pz,.65+rand(i,x)*.55,i+x);
    }
  }

  function grass(x,y,z,h,seed,bloom=false){
    const a=rand(seed,x)*6.28;
    const fine=h<.8;
    const stem=anchored(box,x,y,z,-h);
    for(let j=0;j<8;j++){
      const angle=j*2.4+a,delta=h*(.12+.68*rand(j,seed,322)),height=h*(.4+rand(j,seed,388)*.97);
      const mid=[x+delta*.39*Math.cos(angle),y+height*.73,z+delta*.39*Math.sin(angle)];
      const end=[x+delta*Math.cos(angle),y+height,z+delta*Math.sin(angle)];
      branch(stem,[x,y-.08,z],mid,h*.09,'grass',.74+rand(seed,j,4));
      branch(stem,mid,end,h*.059,'grassLight',.91+rand(j,seed,5));
      if(fine && j%2){
        const sprig=[mid[0]+h*.06,mid[1]+h*.35,mid[2]+h*.15];
        branch(stem,mid,sprig,h*.042,'grassLight',1.6);
        if(bloom)stem('flower',...sprig,h*.168,h*.141,h*.172,1.7,angle);
      }
    }
    if(!bloom)return;
    for(let i=0;i<4;i++){
      const ox=x+Math.sin(i*2.4)*h*.39,oz=z+Math.cos(i*2.4)*h*.39;
      const top=y+h*(1.1+.92*rand(seed,i,400));
      branch(stem,[x,y,z],[ox,top,oz],.025,'grassLight');
      for(let j=0;j<5;j++){
        const r=h*(.21-.022*j);
        stem(i===0?'flower':'foxglove',ox+r*.45*Math.cos(j*2.4),top-.39*h+j*.117*h,oz+r*.45*Math.sin(j*2.4),r,r*.97,r,1+j*.35,j);
      }
    }
  }
  // Leave the centres of the grassy shelves open, with bare stones
  // around the waterline. The stone shader supplies snow in winter.
  const [,cy]=stoneVertex(0,.5,0);
  for(const [x,z,top,width,yaw] of [
    [-4.22,14.32,1.03,1.16,-.24],[-5.58,14.98,.87,1.21,1.2],
    [-4.12,13.19,.74,1.12,2.73],[-6.17,14.04,.55,.81,1.12],
    [-5.02,15.26,.57,1.34,.63],[-3.79,14.03,.44,.97,-.85],
    [.24,8.25,1.12,1.12,.36],[1.69,7.96,1.03,1.45,1.96],
    [1.92,6.46,.7,1.18,-.73],[.19,7.64,.68,.78,1.01],
    [.87,8.95,.65,1.25,2.45],[2.14,7.27,.57,1.23,-.61],
    [.63,5.67,.54,1.18,1.47]
  ]){
    const height=top+.47;
    box(top>1?'stone':'stoneDark',x,top-cy*height,z,width,height,width*.91,1.71,yaw);
  }

  // Dark wet flanks below a broken, sun-catching cap of lichen.
  for(const [x,z,r,n,outcrop] of [[-27,2,4.6,27],
    [-21,9.9,3.32,19],[-15.9,13,1.92,10],[-29,-56,6.86,31,true],[-51,-26,5.2,16],[41,-41,3.9,11]]){
    // Pale outcrops break through the turf on the little spruce island.
    for(let i=0;i<n;i++){
      const a=i*2.4,l=Math.sqrt(i/n)*r,bx=x+l*Math.cos(a),bz=z+l*Math.sin(a);
      const w=(.72+rand(i,z)*.82)*Math.min(1.74,r*.55);
      // Reserve the full width of the cottage porch and the descending steps.
      const spread=.93*w;
      if(bx-spread<-26.8&&bx+spread>-39.3&&Math.abs(bz+1)<4.24+spread)continue;
      if(bx-spread<-24.72&&bx+spread>-27.4&&Math.abs(bz+1)<1.17+spread)continue;
      const top=Math.max(.07,groundHeight(bx,bz))+w*(.17+.34*rand(x,i,222));
      box(i%4?'stone':'stoneDark',bx,top-w*.61,bz,w*1.29,w*1.3,w,(outcrop?3.1:.96)+rand(i,x,36)*1.31,a);
      if(i%4!==0){
        if(outcrop)box('moss',bx,top+.086,bz,w*1.01,.202,w*.84,2.6+rand(i,x,36),a);
        for(let t=0;t<7;t++)box('moss',bx+.31*w*Math.sin(t*3),top+.044,bz+.23*w*Math.cos(t*5),w*.32,.09,w*.27,.65+rand(i+t,z,72),a+t);
        box('snow',bx,top+.15,bz,w*.78,.114,w*.74,.96,a);
        if(outcrop&&i%2)grass(bx,top+.15,bz,.59+w*.18,i+x);
      }
    }
  }
  // Plant on the actual turf cells. Keep the grass and blossoms together
  // at the soil line, independent of the neighbouring boulders' heights.
  for(const [x,z,h] of [
    [-5.2,14,.54],[-5.2,12.8,.29],[.8,6.8,.59],[-.4,5.6,.34],
    [-30.4,6.8,.63],[-29.2,8,.46],[-26.8,9.2,.7],[-25.6,8,.57],
    [-25.6,11.6,.69],[-18.4,14,.51],[-14.8,16.4,.6],[-13.6,15.2,.37],
    [-53.2,-30.4,.59],[44,-43.6,.49],[44,-41.2,.67]
  ]){
    const soil=bankCells.find(c=>Math.abs(c.x-x)<.001&&Math.abs(c.z-z)<.001);
    if(!soil)continue;
    const y=bankTop(soil)-.025;
    grass(x,y,z,h,x+z,true);
    for(const side of [-1,1])grass(x+side*.22,y,z-side*.18,h*.58,z+side);
  }
  for(const [x,z,h] of [[-1.25,7.60,1.66],[-.96,9.44,1.12],[-1.45,6.34,2.15],[-4.59,11.4,1.32],
    [-5.4,11.15,1.82],[-13.1,11.4,1.6],[-15.1,10.7,1.36],[-26,4.85,1.76]]){
    // Keep the blades within the water pocket even at full bend.
    grass(x,.068,z,Math.min(.87,h*.8),x);
    for(let i=0;i<4;i++){
      const a=i*2.4,px=x+Math.sin(a)*.36,pz=z+Math.cos(a)*.387;
      const y=h*(.76+rand(i,x)*.49);
      const stalk=anchored(box,x,-.1,z,-y);
      branch(stalk,[x,-.1,z],[px,y,pz],.033,'reed',1.7);
      stalk('woodDark',px,y,pz,.095,.35,.094,1.41,a,.11);
      stalk('reed',px,y+.195,pz,.025,.14,.025,1.33);
    }
  }
  for(const [x,z,scale] of [[-2.03,8.93,1],[-2.44,7.81,.84],[-2.82,2.89,1],[-1.87,3.21,.86],
    [-13.2,8.11,1.3],[-14.86,8.54,1.1],[-16.69,8.33,.97],[-41,-29,1.17],[32,-44,1.2]]){
    for(let i=0;i<9;i++){
      const a=i*2.399,l=Math.sqrt(i)*.42*scale;
      const px=x+l*Math.cos(a),pz=z+l*Math.sin(a),r=(.26+rand(i,x)*.27)*scale;
      if(groundHeight(px,pz)>=0)continue;
      const floating=anchored(box,px,0,pz,PAD);
      floating('lily',px,.034+i*.003,pz,r,.045,r*.76,.81+rand(i,z),a);
      floating('lily',px,.04+i*.003,pz,r*.78,.044,r*.96,.99+rand(i,z),a+.25);
      if(i>0)continue;
      for(let j=0;j<9;j++){
        const angle=j*2.399;
        floating(j%2?'petal':'flower',x+.118*scale*Math.cos(angle),.114,z-.118*scale*Math.sin(angle),
          .26*scale,.055,.095,1.35,angle,.41+j*.061);
      }
      floating('petal',x,.15,z,.117,.096,.115,1.6);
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
  positions.push([x+5.13,y+6.41,z]);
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
