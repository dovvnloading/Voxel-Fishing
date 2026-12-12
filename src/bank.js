import * as THREE from 'three';
import { applyWaterline, createWaterlineState } from './surfaces.js';

export const bankTop=cell=>cell?cell.h+.32:-2;

// A continuous surface with exactly one quad for each exposed cell face.
export function buildBankData(cells,step,originX,originZ){
 let first=Infinity,last=-Infinity;
 for(const c of cells){
   const i=Math.round((c.x-originX)/step);
   first=Math.min(first,i);last=Math.max(last,i);
 }
 const stride=last-first+3, grid=new Map();
 for(const c of cells){
   const i=Math.round((c.x-originX)/step),j=Math.round((c.z-originZ)/step);
   grid.set(i+j*stride,c);
 }
  const pos=[],normal=[],indices=[],tint=[],types=[];
  function face(vertices,n,type,shade){
    const i=pos.length/3;
    for(let j=0;j<4;j++){pos.push(...vertices[j]);normal.push(...n);tint.push(shade);types.push(type);}
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(const [key,c] of grid){
    const i=Math.round((c.x-originX)/step),j=Math.round((c.z-originZ)/step);
    const x=originX+(i-.5)*step,X=originX+(i+.5)*step,z=originZ+(j-.5)*step,Z=originZ+(j+.5)*step;
    const y=bankTop(c),shade=c.tint??1;
    face([[x,y,z],[x,y,Z],[X,y,Z],[X,y,z]],[0,1,0],0,shade);
    const neighbors=[grid.get(key-1),grid.get(key+1),grid.get(key-stride),grid.get(key+stride)];
    const [w,e,n,s]=neighbors.map(bankTop);
    if(w<y)face([[x,w,Z],[x,y,Z],[x,y,z],[x,w,z]],[-1,0,0],neighbors[0]?1:2,shade*.81);
    if(e<y)face([[X,e,z],[X,y,z],[X,y,Z],[X,e,Z]],[1,0,0],neighbors[1]?1:2,shade*.83);
    if(n<y)face([[x,n,z],[x,y,z],[X,y,z],[X,n,z]],[0,0,-1],neighbors[2]?1:2,shade*.78);
    if(s<y)face([[X,s,Z],[X,y,Z],[x,y,Z],[x,s,Z]],[0,0,1],neighbors[3]?1:2,shade*.86);
  }
  return {pos,normal,indices,tint,types};
}
// One texture tile spans two world units along either tangent of a bank face.
const BANK_UV_SCALE=.5;

// The bank vertices are already in world coordinates. Project onto the
// dominant normal's tangent plane, without resetting the phase per cell.
// The unsigned axes keep opposing faces in the same world-space frame.
export function buildBankUVs(positions,normals){
 const uv=new Float32Array(positions.length/3*2);
 for(let i=0,j=0;i<positions.length;i+=3,j+=2){
   // Match the uploaded position precision even when chunk origins differ.
   const x=Math.fround(positions[i]),y=Math.fround(positions[i+1]),z=Math.fround(positions[i+2]);
   const nx=Math.abs(normals[i]),ny=Math.abs(normals[i+1]),nz=Math.abs(normals[i+2]);
   if(ny>=nx&&ny>=nz){
     uv[j]=x*BANK_UV_SCALE;uv[j+1]=z*BANK_UV_SCALE;
   }else{
     const along=nx>=nz?z:x;
     const plane=nx>=nz?x:z;
     // The dropped coordinate is constant on an axial wall. Use it only
     // as a phase offset so X and Z walls also meet at the same UV at a
     // vertical corner, while U stays horizontal and V stays vertical.
     uv[j]=(along+plane)*BANK_UV_SCALE;uv[j+1]=y*BANK_UV_SCALE;
   }
 }
 return uv;
}

const PALETTES={
 spring:['#59875a','#415f49','#877e62'],summer:['#486c43','#365440','#8b7c62'],
 autumn:['#8a7446','#68563e','#87725a'],winter:['#c9d8d8','#87999c','#8e9694']
};
export function createBankMesh(group,cells,step,originX,originZ,surfaces={},initialSeason='summer',waterline=createWaterlineState(initialSeason)){
 const d=buildBankData(cells,step,originX,originZ),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(d.pos,3));
 geo.setAttribute('normal',new THREE.Float32BufferAttribute(d.normal,3));
 const uv=buildBankUVs(d.pos,d.normal),top=[],sides=[];
 for(let i=0;i<d.indices.length;i+=6){
   const batch=d.types[d.indices[i]]===0?top:sides;
   for(let j=i;j<i+6;j++)batch.push(d.indices[j]);
 }
 geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 geo.setIndex(top.concat(sides));
 geo.addGroup(0,top.length,0);
 geo.addGroup(top.length,sides.length,1);
 const colors=new THREE.Float32BufferAttribute(new Float32Array(d.tint.length*3),3);geo.setAttribute('color',colors);
 const meadow=new THREE.MeshStandardMaterial({vertexColors:true,map:surfaces.meadow||null,roughness:.96});
 const ledge=new THREE.MeshStandardMaterial({vertexColors:true,map:surfaces.schist||null,normalMap:surfaces['schist-normal']||null,roughness:.96});
 ledge.normalScale.setScalar(.55);
 if(surfaces.schist)ledge.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', `
     vec3 stone=texture2D(map,vMapUv).rgb;
     diffuseColor.rgb*=vec3(.075,.072,.064)+stone*.88;
   `);
 };
 applyWaterline(meadow,waterline);
 applyWaterline(ledge,waterline);
 // A continuous layer of snow has its own geometry, depth and neutral
 // albedo. A dark patch in the underlying grass cannot punch through it.
 const powderGeometry=new THREE.BufferGeometry();
 const powderPosition=new Float32Array(d.pos.length);
 const powderNormals=new Float32Array(d.normal);
 const powderColors=new Float32Array(d.pos.length);
 // The snowpack keeps its authored texture scale and phase, independent
 // of the finer bank detail (including the UVs on its vertical lips).
 const powderUV=new Float32Array(d.types.length*2);
 // Adjacent tops and vertical lips meet at the same horizontal corner.
 // Evaluate its drift height and analytic slope once for all adjoining faces.
 const cornerRows=new Map();
 function drift(x,z){
   let row=cornerRows.get(z);
   if(!row){row=new Map();cornerRows.set(z,row);}
   if(row.has(x))return row.get(x);
   const a=x*.63+z*.24,b=z*.87-x*.38,c=x*1.37+z*1.53;
   const depth=.19+.043*Math.sin(a)+.032*Math.cos(b)+.018*Math.sin(c);
   const dx=-(.043*.63*Math.cos(a)+.032*.38*Math.sin(b)+.018*1.37*Math.cos(c));
   const dz=-(.043*.24*Math.cos(a)-.032*.87*Math.sin(b)+.018*1.53*Math.cos(c));
   const inv=1/Math.hypot(dx,1,dz);
   const sample={depth,nx:dx*inv,ny:inv,nz:dz*inv};
   row.set(x,sample);return sample;
 }
 for(let i=0;i<d.pos.length;i+=12){
   const upper=d.types[i/3]===0;
   const topY=Math.max(d.pos[i+1],d.pos[i+4],d.pos[i+7],d.pos[i+10]);
   for(let j=i;j<i+12;j+=3){
     const x=d.pos[j],y=d.pos[j+1],z=d.pos[j+2],atTop=y===topY;
     const k=j/3*2;
     powderUV[k]=upper?x*.22:(d.normal[j]===0?x:z)*.21;
     powderUV[k+1]=upper?z*.22:y*.38;
     const sample=drift(x,z),thickness=sample.depth;
     powderPosition[j]=x;powderPosition[j+1]=topY+(atTop?thickness:-.008);powderPosition[j+2]=z;
     if(upper){
       powderNormals[j]=sample.nx;powderNormals[j+1]=sample.ny;powderNormals[j+2]=sample.nz;
     }
     const brightness=(upper?.90:.79)+(thickness-.10)*.35;
     powderColors[j]=brightness*.94;powderColors[j+1]=brightness*.975;powderColors[j+2]=brightness;
   }
 }
 cornerRows.clear();
 powderGeometry.setAttribute('position',new THREE.BufferAttribute(powderPosition,3));
 powderGeometry.setAttribute('uv',new THREE.BufferAttribute(powderUV,2));
 powderGeometry.setAttribute('normal',new THREE.BufferAttribute(powderNormals,3));
 powderGeometry.setAttribute('color',new THREE.BufferAttribute(powderColors,3));
 powderGeometry.setIndex(d.indices);
 const powder=new THREE.Mesh(powderGeometry,new THREE.MeshLambertMaterial({
   color:surfaces.snow?'#ffffff':'#e4eaf0',map:surfaces.snow||null,vertexColors:true
 }));
 powder.name='Winter snowpack';powder.receiveShadow=true;group.add(powder);
 const mesh=new THREE.Mesh(geo,[meadow,ledge]);
 mesh.name='Continuous bank surface';mesh.receiveShadow=true;group.add(mesh);
 const faceTypes=Uint8Array.from(d.types);
 // Height-dependent shading now happens per fragment, not at the ends
 // of a bank face. Preserve the authored cell and face tints.
 const albedo=Float32Array.from(d.tint);
 let currentSeason;
 function setSeason(season){
  if(currentSeason===season)return;
  currentSeason=season;
  waterline.setSeason(season);
  const p=(PALETTES[season]||PALETTES.summer).map(c=>new THREE.Color(c));
  powder.visible=season==='winter';
  meadow.visible=!powder.visible;
  const meadowTint=new THREE.Color(season==='autumn'?'#e9c79c':season==='spring'?'#e5ffc9':'#eee8bf');
  const cliffTint=new THREE.Color(season==='winter'?'#c3d2d8':'#dfd3bd');
  for(let i=0;i<faceTypes.length;i++){
    const topFace=faceTypes[i]===0;
    const c=topFace&&surfaces.meadow?meadowTint:!topFace&&surfaces.schist?cliffTint:p[faceTypes[i]];
    const t=albedo[i];
    colors.setXYZ(i,c.r*t,c.g*t,c.b*t);
  }
  colors.needsUpdate=true;
 }
 setSeason(initialSeason);return {mesh,setSeason};
}
