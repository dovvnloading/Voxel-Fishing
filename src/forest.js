import * as THREE from 'three';

// A small authored family of closed evergreen meshes. Each crown is one
// connected surface, with irregular bough lobes and tapered branch skirts.
// No coincident box faces, open trunks between tiers, or thin snow overlays.
export const CROWN_SPECIES=[
 {name:'silver fir',height:10.6,width:.39,tiers:7,base:.16,curve:1.18},
 {name:'blue spruce',height:9.4,width:.48,tiers:6,base:.17,curve:1.02},
 {name:'old pine',height:8.4,width:.62,tiers:5,base:.27,curve:.80}
];
const fract=x=>x-Math.floor(x);
const rand=(a,b,c)=>fract(Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453123);
const clamp=x=>Math.max(0,Math.min(1,x));
export function buildCrownData(species,variant=0,distant=false){
 const spec=CROWN_SPECIES[species],tiers=distant?4:spec.tiers,segments=distant?8:12;
 const pitch=(.98-spec.base)/tiers,profile=[[spec.base-pitch*.27,.23,-1]];
 for(let i=0;i<tiers;i++){
  const f=i/tiers,r=Math.pow(1-f,spec.curve),y=spec.base+i*pitch;
  // The wide, downturned branch edge is followed by a longer tapered
  // surface. The next whorl grows from that surface rather than floating.
  profile.push([y,r,i],[y+pitch*.21,r*.88,i],[y+pitch*.79,r*.38,i]);
 }
 profile.push([1.015,.035,tiers]);
 const rings=profile.map(([y,r,t],ri)=>Array.from({length:segments},(_,j)=>{
  const angle=j/segments*Math.PI*2+(variant-.5)*.17;
  const square=Math.pow(1/Math.max(Math.abs(Math.cos(angle)),Math.abs(Math.sin(angle))),.22);
  const lobe=.90+.12*Math.sin(angle*3+t*.63+variant*1.7)+.11*(rand(j,t,variant+11)-.5);
  const reach=spec.width*.5*r*square*lobe;
  const lift=t<0||t===tiers?0:(rand(j,t,variant+27)-.5)*pitch*.15;
  const lean=(variant===0?-.024:.025)*Math.pow(y,1.7);
  return [Math.cos(angle)*reach+lean,y+lift,Math.sin(angle)*reach+Math.sin(y*2+species)*.012*y];
 }));
 const positions=[],normals=[],tone=[],snow=[];
 function tri(a,b,c){
  const u=b.map((v,i)=>v-a[i]),v=c.map((w,i)=>w-a[i]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const length=Math.hypot(...n);
  if(length<1e-10)throw new Error('Degenerate crown face');
  const normal=n.map(x=>x/length),h=(a[1]+b[1]+c[1])/3;
  const shade=clamp(.40+.30*normal[1]+.25*h+.07*normal[0]);
  const frost=clamp((normal[1]-.12)*1.20)*(.58+.42*h);
  for(const p of [a,b,c]){positions.push(...p);normals.push(...normal);tone.push(shade);snow.push(frost);}
 }
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<segments;j++){
  const k=(j+1)%segments,a=rings[i][j],b=rings[i+1][j],c=rings[i+1][k],d=rings[i][k];
  tri(a,b,c);tri(a,c,d);
 }
 const first=rings[0],last=rings.at(-1),center=r=>r.reduce((a,p)=>a.map((x,i)=>x+p[i]/r.length),[0,0,0]);
 const bottom=center(first),top=center(last);
 for(let j=0;j<segments;j++){const k=(j+1)%segments;tri(bottom,first[j],first[k]);tri(top,last[k],last[j]);}
 return {positions,normals,tone,snow};
}
const PALETTE={
 spring:['#254e40','#729b64'],summer:['#224d3b','#64936a'],
 autumn:['#344f3e','#819363'],winter:['#31574e','#769d91']
};
export function createConiferForest(group){
 const entries=new Map(),meshes=[];
 function plant(x,y,z,scale,random,distant){
  const v=random(250),kind=v<.34?0:v>.78?2:1,variant=random(254)>.5?1:0;
  const height=CROWN_SPECIES[kind].height*(.85+random(70)*.28)*scale;
  const key=[kind,variant,distant?1:0].join(':');
  if(!entries.has(key))entries.set(key,[]);
  entries.get(key).push({x,y,z,height,turn:random(277)*Math.PI*2,tint:.88+random(75)*.20});
  return height;
 }
 function finalize(){
  const dummy=new THREE.Object3D(),tint=new THREE.Color();
  for(const [key,list] of entries){
   const [species,variant,far]=key.split(':').map(Number),d=buildCrownData(species,variant,!!far);
   const geometry=new THREE.BufferGeometry();
   geometry.setAttribute('position',new THREE.Float32BufferAttribute(d.positions,3));
   geometry.setAttribute('normal',new THREE.Float32BufferAttribute(d.normals,3));
   const color=new THREE.Float32BufferAttribute(new Float32Array(d.tone.length*3),3);geometry.setAttribute('color',color);
   const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0});
   const mesh=new THREE.InstancedMesh(geometry,material,list.length);
   for(let i=0;i<list.length;i++){
    const v=list[i];dummy.position.set(v.x,v.y,v.z);dummy.scale.setScalar(v.height);dummy.rotation.y=v.turn;dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    tint.setRGB(v.tint,v.tint,v.tint);mesh.setColorAt(i,tint);
   }
   mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
   mesh.name='Forest / '+CROWN_SPECIES[species].name+(far?' / distant':'');
   mesh.castShadow=!far;
   // Use baked crown occlusion instead of high-frequency self-shadow acne.
   mesh.receiveShadow=false;group.add(mesh);meshes.push({mesh,d,color,far});
  }
  setSeason('summer');
 }
 function setSeason(season){
  const p=(PALETTE[season]||PALETTE.summer).map(s=>new THREE.Color(s)),c=new THREE.Color(),ice=new THREE.Color('#d3e1e4');
  for(const {d,color,far} of meshes){
   for(let i=0;i<d.tone.length;i++){
    c.copy(p[0]).lerp(p[1],d.tone[i]);
    if(season==='winter')c.lerp(ice,d.snow[i]*.92);
    c.multiplyScalar(far?.80:1);color.setXYZ(i,c.r,c.g,c.b);
   }
   color.needsUpdate=true;
  }
 }
 return {plant,finalize,setSeason};
}
