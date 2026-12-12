import * as THREE from 'three';
import { shouldCastShadow } from './shadow-policy.js';

// Keep the authored box emitter and its material batches intact. Record a
// parallel row per emitted instance, in exactly the same order as the batch.
const boxRows=new WeakMap(),groupRows=new WeakMap(),smallMeshes=new WeakMap();
export function registerShadowBoxes(group,box){
  const rows=new Map();
  boxRows.set(box,rows);groupRows.set(group,rows);
}
// Reflection tagging reads the authored rows before the shadow controller
// partitions instances. It never mutates the shadow policy or row order.
export function getShadowBoxRows(group){return groupRows.get(group);}
export function tagShadowBoxes(box,category,root){
  const rows=boxRows.get(box);
  if(!rows)return box;
  return (key,x,y,z,sx,sy,sz,...rest)=>{
    if(!rows.has(key))rows.set(key,[]);
    rows.get(key).push({category,size:Math.max(sx,sy,sz),x:Math.fround(root?.x??x),z:Math.fround(root?.z??z)});
    return box(key,x,y,z,sx,sy,sz,...rest);
  };
}
export function tagShadowProp(mesh,size){
  if(mesh?.isMesh)smallMeshes.set(mesh,{category:'prop',size});
}

function channel(source,target,stride=source.itemSize,from=source.array,to=target.array){
  return {data:from.slice(),stride,buffers:[from,to],owners:[source,target]};
}

// Split only mixed batches, only when a lower tier needs it. Both parts
// render the same geometry/material and receive the same shadows. The
// non-casting part is a child so the original batch's seasonal visibility
// still governs it; it also bypasses the initial alder-variation add hook.
function makePartition(mesh,total){
  const attributes=Object.entries(mesh.geometry.attributes)
    .filter(([,attribute])=>attribute.isInstancedBufferAttribute);
  const geometry=attributes.length?mesh.geometry.clone():mesh.geometry;
  const other=new THREE.InstancedMesh(geometry,mesh.material,total);
  other.name=mesh.name;
  other.userData={...mesh.userData};
  other.receiveShadow=mesh.receiveShadow;
  other.castShadow=false;
  other.frustumCulled=mesh.frustumCulled;
  other.renderOrder=mesh.renderOrder;
  other.layers.mask=mesh.layers.mask;
  other.customDepthMaterial=mesh.customDepthMaterial;
  other.customDistanceMaterial=mesh.customDistanceMaterial;
  const channels=[channel(mesh.instanceMatrix,other.instanceMatrix)];
  if(mesh.instanceColor){
    other.instanceColor=mesh.instanceColor.clone();
    channels.push(channel(mesh.instanceColor,other.instanceColor));
  }
  for(const [name,attribute] of attributes)
    channels.push(channel(attribute,geometry.getAttribute(name)));

  // Alder shapes use a per-instance morph texture, not just matrix/color.
  // Copy complete rows so the chosen crown profile stays with its instance.
  if(mesh.morphTexture){
    const source=mesh.morphTexture,{data,width,height}=source.image;
    const target=new THREE.DataTexture(data.slice(),width,height,source.format,source.type);
    other.morphTexture=target;
    channels.push(channel(source,target,width,data,target.image.data));
  }
  other.count=0;other.visible=false;
  mesh.add(other);
  function write(part,indices){
    for(const {data,stride,buffers,owners} of channels){
      const buffer=buffers[part];
      if(indices.length===total)buffer.set(data);
      else for(let i=0;i<indices.length;i++){
        const offset=indices[i]*stride;
        buffer.set(data.subarray(offset,offset+stride),i*stride);
      }
      owners[part].needsUpdate=true;
    }
    const target=part?other:mesh;
    target.count=indices.length;
    target.computeBoundingSphere();target.computeBoundingBox();
  }
  return {other,write};
}

function batchSelection(mesh){
  const total=mesh.count,all=Array.from({length:total},(_,i)=>i);
  let partition;
  return (keep,drop)=>{
    if(!keep.length||!drop.length){
      if(partition){
        partition.write(0,all);
        const {other}=partition;
        mesh.remove(other);
        other.dispose();
        if(other.geometry!==mesh.geometry)other.geometry.dispose();
        partition=undefined;
      }
      mesh.castShadow=keep.length>0;
      return;
    }
    partition??=makePartition(mesh,total);
    partition.write(0,keep);partition.write(1,drop);
    mesh.castShadow=true;
    partition.other.visible=true;
  };
}

function crownRows(mesh){
  const m=mesh.instanceMatrix.array;
  return Array.from({length:mesh.count},(_,i)=>{
    const k=i*16;
    return {category:'tree',size:Math.hypot(m[k+4],m[k+5],m[k+6]),x:m[k+12],z:m[k+14]};
  });
}

// Construct once after buildWorld. No per-frame traversal or camera-based
// decisions: main calls setView only on a quality or fishing-spot change.
export function createShadowCasterController(group){
  const boxes=groupRows.get(group),batches=[],objects=[];
  for(const mesh of group.children){
    // Existing non-casters (including far/coarse crowns and far alder
    // batches) must never be turned on by this policy.
    if(!mesh.castShadow)continue;
    if(mesh.isInstancedMesh){
      const rows=mesh.userData.crownLOD==='near'?crownRows(mesh):
        mesh.name.startsWith('Landscape / ')?boxes?.get(mesh.name.slice('Landscape / '.length)):null;
      // Unknown batches are left unchanged rather than guessing a category.
      if(!rows||rows.length!==mesh.count)continue;
      if(!rows.some(row=>['ground','tree','prop','rock'].includes(row.category)))continue;
      batches.push({rows,select:batchSelection(mesh)});
    }else if(smallMeshes.has(mesh))objects.push({mesh,row:smallMeshes.get(mesh)});
  }
  let lastQuality='high',lastX,lastZ;
  return {
    setView(quality,spot){
      const {x,z}=spot;
      if(lastQuality===quality&&(quality==='high'||lastX===x&&lastZ===z))return false;
      lastQuality=quality;lastX=x;lastZ=z;
      for(const {rows,select} of batches){
        const keep=[],drop=[];
        for(let i=0;i<rows.length;i++){
          const row=rows[i];
          const distance=Math.hypot(row.x-x,row.z-z);
          (shouldCastShadow(quality,{...row,distance})?keep:drop).push(i);
        }
        select(keep,drop);
      }
      for(const {mesh,row} of objects)mesh.castShadow=shouldCastShadow(quality,row);
      return true;
    }
  };
}
