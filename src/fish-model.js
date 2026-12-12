import * as THREE from 'three';
import { paintSkin, profiles } from './fish-skin.js';

const {sin,cos,PI,sqrt,abs}=Math;
const {smoothstep,lerp,clamp}=THREE.MathUtils;
const V=THREE.Vector3;
const point=(x,y,z)=>new V(x,y,z);
const color=hex=>new THREE.Color(hex);
const white=color(0xffffff),still=[0,0,0];
const turn=2*PI;

// Local -X is the nose. Sweep transverse sections along the spine, with
// individual sections for the snout, skull, shoulder and caudal peduncle.
function bodyPlan(p){
  const {form,depth,girth}=p;
  const long=form==='pike'||form==='sterlet',flat=form==='cat';
  const high=form==='bream'||form==='carp'||form==='perch';
  const eye=long?.169:flat?.096:form==='bass'?.132:.114;
  const jaw=form==='sterlet'?-.13:form==='carp'?-.21:form==='bass'||form==='pike'?.12:-.045;
  // Station, half-height, half-width, centre offset. Long snouts and
  // broad flat skulls need different cross sections even at the same length.
  const sections=[
    [0,.05,.11,jaw],[.012,flat?.19:long?.112:.142,flat?.53:.30,jaw],
    [.038,long?.158:flat?.34:high?.324:.294,flat?.82:long?.29:.52,jaw*.9],
    [.075,long?.221:flat?.55:high?.479:.45,flat?.97:long?.42:.718,jaw*.62],
    [.12,long?.37:high?.625:.596,flat?1:long?.57:.84,jaw*.35],
    [.18,long?.62:.702,flat?.987:.891,.007],
    [.238,.836,.953,.024],[.296,.944,.985,high?.062:.035],
    [.37,1,1,high?.078:.045],[.448,.983,.94,high?.057:.042],
    [.54,.855,.8,.029],[.62,.655,.612,.003],[.7,.441,.398,.002],
    [.773,high?.26:.32,.225,.018],[.811,high?.233:.298,.167,.027],
    [.846,.265,.107,.03],[.863,.203,.054,.03]
  ];
  if(form==='sterlet'){
    sections[0]=[0,.022,.046,-.065];
    sections[1]=[.015,.065,.132,-.06];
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
  const mouth=form==='sterlet'?skin(.103,-.96,0):point(-.499,jaw*depth-.004,0);
  return {eye,sections,sample,skin,mouth};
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
      const index=vertex(offset.add(rows[i][k]),pigmentHere,[hinge*t*t,sail,gill*t],coords?.[0],coords?.[1]);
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
  return {vertex,stitch,cap,orb,tube,fan,scute,finish};
}

function trunk(mesh,plan,p){
  const n=24;
  let prev;
  for(const [u] of plan.sections){
    const {h,w,y}=plan.sample(u);
    let ring;
    for(let j=0;j<n;j++){
      const a=turn*j/n;
      const v=cos(a);
      const pointOnBody=point(u-.5,y+h*v,w*sin(a));
      const gill=u>.12&&u<.28?sin(a)*smoothstep(u,.12,.238):0;
      const id=mesh.vertex(pointOnBody,white,[0,0,gill],.002+u,.5+.5*v);
      ring??=id;
    }
    if(prev===undefined)mesh.cap(ring,mesh.vertex(point(-.5,y,0),color(p.back)),n,true);
    else mesh.stitch(prev,ring,n);
    prev=ring;
  }
  mesh.cap(prev,mesh.vertex(point(-.5+plan.sections.at(-1)[0],plan.sample(.86).y,0),color(p.fin)),n,false);
}

function head(mesh,plan,p,id){
  const {form,depth,girth}=p,{skin,eye,mouth:anchor}=plan;
  const armored=form==='sterlet',jaw=anchor.y+.004;
  const back=color(p.back),pale=color(p.belly),dark=back.clone().multiplyScalar(.25);
  const bronze=color(0xffbc4b),ink=color(0x060e17);
  const eyeSize=clamp(depth*.176,.02,.028)*(form==='cat'||form==='sterlet'?.68:1);
  const gape=form==='bass'||form==='pike'||form==='cat'?.128:.074;
  // Recess the mouth between two lips. The lower jaw and gill covers
  // flex independently of the tail beat.
  const lip=pale.clone().lerp(back,.37);
  const chin=[0,1,0],width=girth*(form==='cat'?.63:.38);
  const lipPoint=(x,y)=>anchor.clone().add(point(x,y,0));
  mesh.orb(lipPoint(.018,-.010),.021,.013,width,lip,chin);
  mesh.orb(lipPoint(.007,0),.009,.007,width*.95,ink);
  mesh.orb(lipPoint(.012,.009),.015,.008,width,back.clone().lerp(lip,.41));
  for(const side of [-1,1]){
    const iris=form==='veil'||form==='sterlet'?color(p.mark):id==='willow-rudd'?color(0xff6439):bronze;
    const center=skin(eye,form==='cat'?.22:.32,side,.0007);
    const at=d=>center.clone().add(point(0,0,side*d*eyeSize));
    mesh.orb(at(-.27),eyeSize*1.31,eyeSize*1.29,eyeSize*.72,back,still,16);
    mesh.orb(at(.17),eyeSize*1.04,eyeSize*1.07,eyeSize*.61,iris,still,16);
    mesh.orb(at(.58),eyeSize*.78,eyeSize*.83,eyeSize*.49,ink,still,16);
    mesh.orb(at(.992).add(point(-.25*eyeSize,.34*eyeSize,0)),eyeSize*.226,eyeSize*.212,eyeSize*.112,white,still,8);
    mesh.orb(skin(eye*.51,.41,side,.001),.006,.003,.0038,dark,still,8);
    const mouth=armored?[lipPoint(0,0),lipPoint(.012,-.003).add(point(0,0,side*width)),
      skin(.139,-.90,side,.003),skin(.157,-.76,side,.001)]:
      [point(-.498,jaw-.003,side*width*.58),skin(.023,-.25,side,.002),
      skin(gape*.63,-.31,side,.002),skin(gape,-.154,side,.001)];
    mesh.tube(mouth,.0043,ink,.33);
    mesh.tube(mouth.map(v=>v.clone().add(point(.003,-.008,side*.001))),.006,lip,.46,chin);
    // The operculum wraps from throat to temple, following the contour
    // of the head. Its dark rear edge opens to reveal the gill slit.
    function cheekUV(s,t){
      const u=eye+lerp(.012,.044+.058*sin(PI*s)+.015*s,t);
      const v=lerp(-.56+.62*s,-.76+1.46*s,t);
      return [.002+u,.5+.5*v];
    }
    mesh.fan(8,(s,t)=>{
      const [u,v]=cheekUV(s,t);
      const crown=.011*sin(t*PI*.77)*sin(s*PI);
      return skin(u-.002,v*2-1,side,crown+.002*t-.012*(1-t)**2);
    },(s,t)=>{
      if(t>.96)return white.clone().multiplyScalar(.24);
      return white.clone().multiplyScalar(1+.23*t+.065*sin(s*PI*5));
    },{thickness:.0016,gill:side,skinUV:cheekUV});
    if(id==='bluegill')mesh.orb(skin(.217,.23,side,.008),.026,.019,.009,ink,[0,0,side]);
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
  function tissue(s,t,rib){
    const c=stain.clone().lerp(shade,.49*(1-t)+.17*s);
    if(rib)c.lerp(pearl,.17+.12*(1-s));
    c.multiplyScalar((rib?1.04:.74)*(.64+.53*t));
    if(t>.96)c.lerp(shade,.51);
    if((id==='brook-trout'||id==='arctic-char')&&s<.056)c.copy(pearl);
    if(veil||id==='aurora-trout')c.lerp(color(mark),.77*t*t);
    return c;
  }
  // Fork, rounded paddle, or an extended upper lobe on the sturgeons.
  const tailHeight=clamp(depth*.91,.101,.143)*(veil?1.28:1);
  mesh.fan(15,(s,t,rib)=>{
    const k=2*s-1,lobe=abs(k);
    const root=.817+.012*(1-k*k);
    const tip=1-p.fork*(1-k*k)-.012*lobe**9-(armored?.042*(1-k):0);
    const spread=tailHeight*(armored?(1+.3*k):1);
    return point(lerp(root,tip,t)-.5-(rib?0:.004*t),depth*.03+
      k*lerp(.243*depth,spread,t)+.021*sin(PI*t)*k,.014*sin(PI*t)*k+.009*t*t);
  },tissue,{thickness:.006});
  function median(start,end,rise,lean,up,spikes=false,show=false){
    const dorsal=up>0;
    mesh.fan(show?15:spikes?10:8,(s,t,rib)=>{
      const u=lerp(start,end,s);
      const arc=show?.69+.31*sin(PI*s):.098+.902*(1-s)**.64;
      const cut=spikes&&!rib?.71:1;
      const top=sample(u);
      return point(u-.5+lean*t*(.86+.28*s)+.017*sin(PI*t),
        top.y+up*(top.h*.93+rise*arc*t*cut),.007*sin(PI*t)*(dorsal?1:-1));
    },(s,t,rib)=>{
      const c=tissue(s,t,rib);
      if(show){
        if(t>.92||(!rib&&t>.33&&t<.68))c.lerp(color(mark),.9);
        else if(rib)c.lerp(color(0x4ddcfe),.36);
      }else if(dorsal&&spikes)c.lerp(shade,.34);
      return c;
    },{fold:show});
  }
  if(spiny){
    median(.245,.462,.097,.074,1,true);
    median(.47,.655,.098,.083,1);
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
      mesh.fan(pelvic?5:8,(s,t,rib)=>{
        const u=base+.074*s;
        const root=skin(u,pelvic?-.84:-.04-.34*s,side,-.009);
        const length=reach*(1-.58*s+.17*sin(PI*s))*(rib?1:.973);
        const reachOut=pelvic?.051:veil?.132:.092;
        return root.add(point(length*t,-t*((pelvic?.053:.005)+s*.062)+.011*sin(PI*t),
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
  const mesh=builder(),plan=bodyPlan(profile);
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
