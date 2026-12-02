import * as THREE from 'three';

// A continuous surface with exactly one quad for each exposed cell face.
export function buildBankData(cells,step,originX,originZ){
  const grid=new Map(cells.map(c=>[Math.round((c.x-originX)/step)+':'+Math.round((c.z-originZ)/step),c]));
  const pos=[],normal=[],indices=[],tint=[],types=[];
  const height=c=>c?c.h+.32:-2;
  function face(vertices,n,type,shade){
    const i=pos.length/3;
    for(let j=0;j<4;j++){pos.push(...vertices[j]);normal.push(...n);tint.push(shade);types.push(type);}
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(const [key,c] of grid){
    const [i,j]=key.split(':').map(Number);
    const x=originX+(i-.5)*step,X=originX+(i+.5)*step,z=originZ+(j-.5)*step,Z=originZ+(j+.5)*step;
    const y=height(c),shade=c.tint??1;
    face([[x,y,z],[x,y,Z],[X,y,Z],[X,y,z]],[0,1,0],0,shade);
    const neighbors=[grid.get((i-1)+':'+j),grid.get((i+1)+':'+j),grid.get(i+':'+(j-1)),grid.get(i+':'+(j+1))];
    const [w,e,n,s]=neighbors.map(height);
    if(w<y)face([[x,w,Z],[x,y,Z],[x,y,z],[x,w,z]],[-1,0,0],neighbors[0]?1:2,shade*.81);
    if(e<y)face([[X,e,z],[X,y,z],[X,y,Z],[X,e,Z]],[1,0,0],neighbors[1]?1:2,shade*.83);
    if(n<y)face([[x,n,z],[x,y,z],[X,y,z],[X,n,z]],[0,0,-1],neighbors[2]?1:2,shade*.78);
    if(s<y)face([[X,s,Z],[X,y,Z],[x,y,Z],[x,s,Z]],[0,0,1],neighbors[3]?1:2,shade*.86);
  }
  return {pos,normal,indices,tint,types};
}
const PALETTES={
 spring:['#59875a','#415f49','#877e62'],summer:['#486c43','#365440','#8b7c62'],
 autumn:['#8a7446','#68563e','#87725a'],winter:['#c9d8d8','#87999c','#8e9694']
};
export function createBankMesh(group,cells,step,originX,originZ){
 const d=buildBankData(cells,step,originX,originZ),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(d.pos,3));
 geo.setAttribute('normal',new THREE.Float32BufferAttribute(d.normal,3));geo.setIndex(d.indices);
 const colors=new THREE.Float32BufferAttribute(new Float32Array(d.tint.length*3),3);geo.setAttribute('color',colors);
 const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
 mesh.name='Continuous bank surface';mesh.receiveShadow=true;group.add(mesh);
 function setSeason(season){
  const p=(PALETTES[season]||PALETTES.summer).map(c=>new THREE.Color(c));
  for(let i=0;i<d.tint.length;i++){const c=p[d.types[i]],t=d.tint[i];colors.setXYZ(i,c.r*t,c.g*t,c.b*t);}colors.needsUpdate=true;
 }
 setSeason('summer');return {mesh,setSeason};
}
