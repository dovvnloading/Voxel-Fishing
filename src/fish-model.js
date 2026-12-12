import * as THREE from 'three';
import { paintSkin, profiles } from './fish-skin.js';

const {sin,cos,PI,sqrt,abs}=Math;
const {smoothstep,lerp,clamp}=THREE.MathUtils;
const V=THREE.Vector3;
const point=(x,y,z)=>new V(x,y,z);
const color=hex=>new THREE.Color(hex);
const white=color(0xffffff),still=[0,0,0];
const turn=2*PI;

// Landmark measurements from the field guide, as fractions of total
// length. Eye station, iris radius, mouth length and fall to the hinge.
// The sturgeons feed through a separate opening below the rostrum.
const skulls={
  dace:    [.107,.017,.060,.022],
  perch:   [.100,.018,.081,.037],
  bluegill:[.099,.019,.055,.030],
  bream:   [.108,.019,.064,.028],
  trout:   [.109,.015,.116,.043],
  carp:    [.119,.014,.050,.023],
  bass:    [.124,.017,.129,.056],
  pike:    [.164,.013,.141,.035],
  sterlet: [.163,.011,0,0],
  sail:    [.100,.016,.071,.028],
  cat:     [.104,.011,.098,.035],
  veil:    [.113,.016,.068,.024],
};

// Local -X is the nose. Sweep transverse sections along the spine.
function bodyPlan(p,id){
  const {form,depth,girth}=p;
  const [eye,radius,gape,fall]=skulls[id]??skulls[form];
  const long=form==='pike'||form==='sterlet',flat=form==='cat';
  const high=form==='bream'||form==='carp'||form==='perch';
  const jaw=form==='sterlet'?-.13:form==='carp'?-.16:flat?-.056:form==='bass'||form==='pike'?.106:.022;
  // Station, half-height, half-width, centre offset. Long snouts and
  // broad flat skulls need different cross sections even at the same length.
  const sections=[
    [0,.092,flat?.42:long?.27:.19,jaw],
    [.008,flat?.16:long?.137:.157,flat?.57:long?.38:.308,jaw*.83-.025],
    [.022,flat?.26:long?.192:.247,flat?.74:long?.44:.448,jaw*.7-.042],
    [.042,long?.235:flat?.41:high?.365:.379,flat?.87:long?.48:.587,jaw*.58-.052],
    [.075,long?.284:flat?.55:high?.508:.53,flat?.976:long?.518:.726,jaw*.43-.042],
    [.12,long?.435:high?.63:.646,flat?1:long?.67:.84,jaw*.24-.018],
    [.18,long?.66:.748,flat?.987:.891,.007],
    [.238,.836,.953,.024],[.296,.944,.985,high?.062:.035],
    [.37,1,1,high?.078:.045],[.448,.983,.94,high?.057:.042],
    [.54,.855,.8,.029],[.62,.655,.612,.003],[.7,.441,.398,.002],
    [.773,high?.303:.36,.245,.018],[.811,high?.265:.33,.184,.027],
    [.846,.265,.107,.03],[.863,.203,.054,.03]
  ];
  if(form==='sterlet'){
    sections[0]=[0,.022,.046,-.065];
    sections[1]=[.008,.061,.114,-.06];
    sections[2]=[.022,.103,.205,-.058];
    sections[3]=[.042,.165,.316,-.05];
  }
  function sample(u){
    let i=1;
    while(i<sections.length-1&&sections[i][0]<u)i++;
    const a=sections[i-1],b=sections[i],f=clamp((u-a[0])/(b[0]-a[0]),0,1);
    return {h:depth*lerp(a[1],b[1],f),w:girth*lerp(a[2],b[2],f),y:depth*lerp(a[3],b[3],f)};
  }
  function skin(u,v,side,extra=0){
    const s=sample(u);
    return point(u-.5,s.y+s.h*v,side*(s.w*sqrt(Math.max(0,1-v*v))+extra));
  }
  // The sturgeon's mouth sits underneath the projecting rostrum.
  const mouth=gape?point(-.5,jaw*depth,0):skin(.103,-.96,0);
  return {eye,radius,gape,fall,sections,sample,skin,mouth};
}

// Bake the entire animal into a single indexed mesh. Hinge weights travel
// with vertices so both the air and water passes use the same skeleton.
function builder(){
  const positions=[],colors=[],uv=[],joints=[],indices=[];
  function vertex(v,c,weights=still,s=0,t=0){
    const i=positions.length/3;
    positions.push(v.x,v.y,v.z);colors.push(c.r,c.g,c.b);uv.push(s,t);joints.push(...weights);
    return i;
  }
  function stitch(first,second,n){
    for(let k=0;k<n;k++){
      const next=(k+1)%n;
      indices.push(first+k,first+next,second+k,second+k,first+next,second+next);
    }
  }
  function cap(start,center,n,flip){
    for(let j=0;j<n;j++){
      const a=start+j,b=start+(j+1)%n;
      indices.push(center,flip?b:a,flip?a:b);
    }
  }
  // Join the matching edges across the front of the snout so the
  // crease and the hinge weights continue around the end of the lips.
  function closeSnout(start,n){
    for(let i=0;i<n/2;i++){
      const a=start+i,b=a+1,c=start+n-i-1,d=start+n-i;
      if(i>0)indices.push(a,d,c);
      if(i+1<n/2)indices.push(a,c,b);
    }
  }
  function orb(origin,rx,ry,rz,c,weights=still,n=12){
    const left=vertex(origin.clone().add(point(-rx,0,0)),c,weights);
    const bands=Math.max(5,n/2);
    let prev;
    for(let i=1;i<bands;i++){
      const angle=i/bands*PI,ring=positions.length/3;
      for(let j=0;j<n;j++){
        const a=turn*j/n;
        vertex(point(origin.x-rx*cos(angle),origin.y+ry*sin(angle)*cos(a),origin.z+rz*sin(angle)*sin(a)),c,weights);
      }
      if(i===1)cap(ring,left,n,true);else stitch(prev,ring,n);
      prev=ring;
    }
    cap(prev,vertex(origin.clone().add(point(rx,0,0)),c,weights),n,false);
  }
  function tube(path,radius,c,end=.6,weights=still,n=6){
    let prev,axis;
    for(let i=0;i<path.length;i++){
      const t=i/(path.length-1),r=radius*lerp(1,end,t);
      const tangent=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize();
      axis??=abs(tangent.y)<.9?point(0,1,0):point(1,0,0);
      const binormal=tangent.clone().cross(axis).normalize();
      axis=binormal.clone().cross(tangent).normalize();
      const ring=positions.length/3;
      for(let j=0;j<n;j++){
        const a=turn*j/n;
        vertex(path[i].clone().addScaledVector(axis,r*cos(a)).addScaledVector(binormal,r*sin(a)),c,weights);
      }
      if(i===0)cap(ring,vertex(path[i],c,weights),n,true);else stitch(prev,ring,n);
      prev=ring;
    }
    cap(prev,vertex(path.at(-1),c,weights),n,false);
  }
  // A fin is a fan of rays with a thin web between them. Give each ray
  // a raised ridge, sweep it back, and curl the trailing edge.
  function fan(rays,shape,pigment,{hinge=0,thickness=.0031,gill=0,skinUV=null,fold=false}={}){
    const count=2*rays,steps=5;
    const rows=[];
    for(let i=0;i<=count;i++){
      const row=[],s=i/count;
      for(let k=0;k<=steps;k++){
        const t=k/steps,rib=i%2===0;
        row.push(shape(s,t,rib));
      }
      rows.push(row);
    }
    // Each layer has opposite winding. Bridge the boundary to meet the
    // other layer even when viewed directly along the dorsal ridge.
    const base=positions.length/3,stride=steps+1,layer=(count+1)*stride;
    for(const sign of [1,-1])for(let i=0;i<=count;i++)for(let k=0;k<=steps;k++){
      const s=i/count,t=k/steps,rib=i%2===0;
      const dir=rows[Math.min(count,i+1)][k].clone().sub(rows[Math.max(0,i-1)][k]);
      const ray=rows[i][Math.min(steps,k+1)].clone().sub(rows[i][Math.max(0,k-1)]);
      const offset=dir.cross(ray).normalize().multiplyScalar(sign*thickness*(rib?1:.45)*(1-.73*t));
      const pigmentHere=pigment(s,t,rib);
      const coords=skinUV?.(s,t);
      // A negative jaw weight stores the sail height above its hinge.
      const sail=fold?Math.min(0,rows[i][0].y-rows[i][k].y):0;
      // A negative U encodes the ray and V measures distance along it.
      // This keeps the stripes attached as the web folds or curls.
      const index=vertex(offset.add(rows[i][k]),pigmentHere,[hinge*t*t,sail,gill*t],
        coords?.[0]??-2-i*.5,coords?.[1]??t);
      if(i<count&&k<steps){
        const a=index,b=a+stride,c=a+1,d=b+1;
        if(sign>0)indices.push(a,b,c,b,d,c);else indices.push(a,c,b,b,c,d);
      }
    }
    function wall(a,b){indices.push(b,a,a+layer,b,a+layer,b+layer);}
    for(let k=0;k<steps;k++){
      const a=base+k,b=a+count*stride;
      wall(a+1,a);wall(b,b+1);
    }
    for(let i=0;i<count;i++){
      const a=base+i*stride,b=a+steps;
      wall(a,a+stride);wall(b+stride,b);
    }
  }
  // A scute has a low diamond base and a raised, swept-back keel.
  function scute(center,side,k,p){
    const across=side?point(0,side,0):point(0,0,-1);
    const up=side?point(0,0,side):point(0,1,0);
    const ridge=vertex(center.clone().add(point(.01*k,0,0)).addScaledVector(up,.021*k),color(p.mark));
    const under=vertex(center.clone().addScaledVector(up,-.008*k),color(p.back));
    const base=positions.length/3;
    const c=color(p.side).lerp(color(p.mark),.22);
    for(let i=0;i<4;i++){
      const a=i*PI/2;
      vertex(center.clone().add(point(.032*k*cos(a),0,0)).addScaledVector(across,.014*k*sin(a)),c);
    }
    cap(base,ridge,4,false);cap(base,under,4,true);
  }
  function finish(){
    const geometry=new THREE.BufferGeometry();
    for(const [name,array,size] of [['position',positions,3],['color',colors,3],['uv',uv,2],['joint',joints,3]])
      geometry.setAttribute(name,new THREE.Float32BufferAttribute(array,size));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return {vertex,stitch,cap,closeSnout,orb,tube,fan,scute,finish};
}

function trunk(mesh,plan,p){
  const n=32,half=n/2;
  const {gape,fall,mouth}=plan;
  // End the mouth on its own cross section, even for a very short snout.
  const stations=plan.sections.map(([u])=>u);
  if(gape)stations.push(gape*.67,gape*.90,gape*1.04);
  stations.sort((a,b)=>a-b);
  let prev;
  for(const u of stations){
    const {h,w,y}=plan.sample(u);
    const t=gape?Math.min(1,u/gape):1;
    // Terminate the crease before redistributing the ring vertices over
    // the cheek. Otherwise its last triangles turn upward into the eye.
    const edge=1-smoothstep(t,.57,1);
    const shape=gape?1-smoothstep(u,gape,gape+.102):0;
    const hinge=1-smoothstep(t,0,1);
    const seam=clamp((mouth.y-.002-fall*t*(.89+.11*t)-y)/h,-.68,.12);
    const lip=Math.min(.155,.0033/h)*(1-.54*t);
    let ring;
    for(let j=0;j<n;j++){
      const k=Math.min(j,n-j),side=j<half?1:-1;
      let v=cos(k*PI/half),tint=white,jaw=0,recess=0;
      if(shape>0){
        // Sample both halves of the skull all the way to the lip.
        // The three middle rows turn inward into the mouth. Only the
        // mandible opens, tapering to zero motion at the articulation.
        let contour;
        if(k<6)contour=cos(Math.acos(seam+2*lip)*k/6);
        else if(k>10)contour=-cos(Math.acos(-seam+2*lip)*(half-k)/6);
        else{
          contour=seam+(8-k)*lip;
          const band=abs(k-8);
          recess=edge*(band===0?.0038:band===1?-.0015:0);
          const shade=band===0?.115:k===7?.83:k>8?1.24:.92;
          tint=white.clone().multiplyScalar(lerp(1,shade,edge));
        }
        v=lerp(v,contour,shape);
        jaw=hinge*(k>8?1:k===8?.5:0);
      }
      const span=sqrt(Math.max(0,1-v*v));
      const pt=point(u-.5+recess*hinge,y+h*v,side*(w*span-recess));
      const gill=u>.12&&u<.28?side*span*smoothstep(u,.12,.238):0;
      const index=mesh.vertex(pt,tint,[0,jaw,gill],.002+u,.5+.5*v);
      ring??=index;
    }
    if(prev!==undefined)mesh.stitch(prev,ring,n);
    else if(gape)mesh.closeSnout(ring,n);
    else mesh.cap(ring,mesh.vertex(point(-.5,y,0),color(p.back)),n,true);
    prev=ring;
  }
  const end=stations.at(-1);
  mesh.cap(prev,mesh.vertex(point(end-.5,plan.sample(end).y,0),color(p.fin)),n,false);
}

// Concentric rings follow the local cheek curvature. A low convex cornea
// meets a narrow mottled iris and a bony rim that sinks into the skull.
function orbit(mesh,plan,p,id,side){
  const {eye,radius,skin,sample}=plan;
  const {h,y}=sample(eye);
  const center=y+h*(p.form==='cat'?.29:p.form==='pike'?.41:.27);
  const iris=color(id==='willow-rudd'?0xa14d34:p.form==='sterlet'?0x988e78:
    p.form==='bass'?0x935a42:0xad935d);
  const pupil=color(0x081012),rim=color(p.back).multiplyScalar(.38);
  const bone=color(p.side).lerp(color(p.belly),.24);
  const lens=(r,a,e,c)=>{
    const u=eye+radius*r*cos(a),s=sample(u);
    const v=(center-side*.94*radius*r*sin(a)-s.y)/s.h;
    return mesh.vertex(skin(u,v,side,e*radius),c,still,-1,0);
  };
  const n=20,front=lens(0,0,.345,pupil);
  let prev;
  for(const [r,e,c] of [
    [.54,.278,pupil],[.62,.229,rim],[.69,.21,iris],[.91,.108,iris],
    [1,.044,rim],[1.09,.077,bone],[1.24,-.01,color(p.side)],[1.47,-.33,color(p.back)]
  ]){
    let ring;
    for(let j=0;j<n;j++){
      const a=turn*j/n,upper=-side*sin(a);
      const shade=(c===iris?.88+.20*cos(11*a)+.13*sin(7*a):1)*(.81-.30*upper);
      const i=lens(r,a,e,c.clone().multiplyScalar(shade));
      ring??=i;
    }
    if(prev===undefined)mesh.cap(ring,front,n,true);
    else mesh.stitch(prev,ring,n);
    prev=ring;
  }
  mesh.cap(prev,lens(0,0,-.64,rim),n,false);
}

function head(mesh,plan,p,id){
  const {form,girth}=p,{skin,eye,mouth}=plan;
  const armored=form==='sterlet';
  const back=color(p.back),pale=color(p.belly),dark=back.clone().multiplyScalar(.29);
  const lip=pale.clone().lerp(back,.43);
  if(armored){
    // The feeding aperture lies flat against the underside of the head.
    const chin=[0,1,0];
    mesh.orb(mouth.clone().add(point(.012,-.002,0)),.021,.009,girth*.31,lip,chin);
    mesh.orb(mouth.clone().add(point(.012,-.009,0)),.014,.003,girth*.205,dark,chin);
  }
  for(const side of [-1,1]){
    orbit(mesh,plan,p,id,side);
    const nostril=skin(eye*.54,.39,side,.0004);
    mesh.orb(nostril,.004,.0021,.0014,dark,still,8);
    // The operculum wraps from throat to temple, following the contour
    // of the head. Its dark rear edge opens to reveal the gill slit.
    function cheekUV(s,t){
      const u=eye+lerp(.012,.044+.058*sin(PI*s)+.015*s,t);
      const v=lerp(-.56+.62*s,-.76+1.46*s,t);
      return [.002+u,.5+.5*v];
    }
    mesh.fan(8,(s,t)=>{
      const [u,v]=cheekUV(s,t);
      const crown=.0065*sin(t*PI*.76)*sin(s*PI);
      return skin(u-.002,v*2-1,side,crown+.002*t-.012*(1-t)**2);
    },(s,t)=>{
      if(t>.96)return white.clone().multiplyScalar(.35);
      return white.clone().multiplyScalar(1+.31*t+.09*sin(s*PI*5));
    },{thickness:.0016,gill:side,skinUV:cheekUV});
    if(id==='bluegill')mesh.orb(skin(.218,.26,side,.004),.023,.023,.006,color(0x142129),[0,0,side]);
    if(form==='cat'||form==='carp'||form==='sterlet'){
      const reach=form==='cat'?.215:form==='carp'?.069:.04;
      for(let j=0;j<2;j++){
        const u=(form==='sterlet'?.071:.013)+.025*j;
        const start=skin(u,armored?-.89:j?-.65:-.13,side);
        const span=reach*(1-.34*j);
        const path=[];
        for(let k=0;k<=10;k++){
          const t=k/10;
          if(armored){
            path.push(start.clone().add(point(.01*t,-span*t*(1.3-.49*t),side*span*t*.71)));
            continue;
          }
          path.push(start.clone().add(point(span*t*(1.61*t-.68),
            span*t*((j?-.69:.21)-.61*t),side*span*t*(1.48-.47*t))));
        }
        mesh.tube(path,.0049,lip,.17);
      }
    }
  }
}

function fins(mesh,plan,p,id){
  const {form,depth,fin,back,belly,mark}=p,{skin,sample}=plan;
  const sail=form==='sail',veil=form==='veil',armored=form==='sterlet';
  const spiny=form==='perch'||form==='bass';
  const rake=form==='carp'||form==='bream'||veil;
  const stain=color(fin),shade=color(back),pearl=color(belly);
  // Rays carry pigment farther than the web. The dorsal rays pick up
  // the back colour, while the lower fins retain the warmer belly tones.
  function tissue(s,t,rib,dorsal=false){
    const grain=sin(71*s+3*t)*.07+cos(37*s-5*t)*.05;
    const c=stain.clone().lerp(shade,.36*(1-t)+.12*s);
    if(dorsal)c.lerp(shade,spiny?.64:.37);
    const bone=rib?.095+.08*t:.026+.046*t;
    c.lerp(pearl,bone).multiplyScalar((rib?1.04:.89)*(.72+.28*t+grain));
    if(form==='trout'||form==='pike'){
      const spots=sin(s*66+t*19)+sin(s*25-t*23);
      if(spots>.57)c.lerp(shade,dorsal?.85:.41);
    }
    if(t>.96)c.lerp(shade,rib?.38:.15);
    if((id==='brook-trout'||id==='arctic-char')&&s<.056&&!dorsal)c.lerp(pearl,.77);
    if(veil||id==='aurora-trout')c.lerp(color(mark),.49*t*t);
    return c;
  }
  // Fork, rounded paddle, or an extended upper lobe on the sturgeons.
  const tailHeight=clamp(depth*.91,.101,.143)*(veil?1.28:1);
  mesh.fan(18,(s,t,rib)=>{
    const k=2*s-1,lobe=abs(k);
    const root=.817+.012*(1-k*k);
    const tip=1-p.fork*(1-k*k)-.025*lobe**11-(armored?.042*(1-k):0)+.0025*sin(57*s);
    const spread=tailHeight*(armored?(1+.3*k):1);
    return point(lerp(root,tip,t)-.5-(rib?0:.004*t),depth*.03+
      k*lerp(.254*depth,spread,t)+.017*sin(PI*t)*k,.014*sin(PI*t)*k+.009*t*t);
  },(s,t,rib)=>tissue(s,t,rib,form==='trout'),{thickness:.0038});
  function median(start,end,rise,lean,up,spikes=false,show=false){
    const dorsal=up>0;
    mesh.fan(show?18:spikes?12:11,(s,t,rib)=>{
      const u=lerp(start,end,s);
      const arch=sin(PI*(.12+.88*s));
      const arc=show?.6+.43*sin(PI*s):.26+.78*arch**.79-.13*s;
      const cut=(spikes&&!rib?.67:1)*(.965+.036*sin(29*s)+.015*cos(47*s));
      const top=sample(u);
      return point(u-.5+lean*t*(.86+.28*s)+.017*sin(PI*t),
        top.y+up*(top.h*.93+rise*arc*t*cut),.007*sin(PI*t)*(dorsal?1:-1));
    },(s,t,rib)=>{
      const c=tissue(s,t,rib,dorsal);
      if(show){
        if(t>.92||(!rib&&t>.33&&t<.68))c.lerp(color(mark),.9);
        else if(rib)c.lerp(color(0x608aaa),.27);
      }else if(dorsal&&spikes&&!rib)c.lerp(pearl,.096);
      return c;
    },{fold:show});
  }
  if(spiny){
    median(.234,.474,.114,.058,1,true);
    median(.493,.681,.087,.058,1);
  }else if(form==='pike'||armored)median(.61,.728,.093,.088,1);
  else if(form==='cat')median(.289,.42,.078,.047,1);
  else if(sail)median(.279,.634,.167,.079,1,false,true);
  else median(form==='carp'?.317:.405,form==='carp'?.685:.573,veil?.132:.107,rake?.098:.063,1);
  if(form==='trout'||form==='cat'||sail)median(.648,.711,.034,.034,1);
  median(form==='cat'?.453:.584,.696,form==='bream'?.092:.061,.067,-1);
  for(const side of [-1,1]){
    // Each paired fin comes away from the body, so even a head-on
    // view shows its base and how far it is folded against the flank.
    for(const pelvic of [false,true]){
      const base=pelvic?(spiny?.302:.456):.212;
      const reach=pelvic?.114:veil?.214:.16;
      mesh.fan(pelvic?7:11,(s,t,rib)=>{
        const u=base+.074*s;
        const root=skin(u,pelvic?-.84:-.04-.34*s,side,-.009);
        const length=reach*(.82-.59*s+.37*sin(PI*s)**.63)*(rib?1:.985);
        const reachOut=pelvic?.038:veil?.132:.065;
        return root.add(point(length*t,t*((pelvic?-.06:.022)-s*.054)+.009*sin(PI*t),
          side*(t*reachOut*(1-.41*s)+.024*sin(PI*t))));
      },tissue,{hinge:side});
    }
  }
  if(armored){
    for(let i=0;i<11;i++){
      const u=.255+i*.05,k=1-i*.049;
      for(const side of [-1,0,1]){
        const pos=skin(u,side?.09:.99,side,.001);
        mesh.scute(pos,side,k,p);
      }
    }
  }
}

export function buildCatchModel(id,roll=0){
  const profile=profiles[id]??profiles['silver-bream'];
  const mesh=builder(),plan=bodyPlan(profile,id);
  trunk(mesh,plan,profile);
  head(mesh,plan,profile,id);
  fins(mesh,plan,profile,id);
  const geometry=mesh.finish(),texture=paintSkin(id,profile);
  geometry.userData.mouth=plan.mouth;
  // Only the body sets buoyancy. Fin length, barbels and crests cannot
  // lift the catch out of the water.
  geometry.userData.restHeight=.42*Math.hypot(
    profile.depth*Math.cos(roll),profile.girth*Math.sin(roll));
  geometry.name=texture.name='Catch / '+id;
  // Keep the resource audit keyed to the catalog throughout reuse.
  geometry.userData.fishPlateId=texture.userData.fishPlateId=id;
  return {geometry,texture};
}
