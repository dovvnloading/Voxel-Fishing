import * as THREE from 'three';
import { getShadowBoxRows } from './shadow-casters.js';

// Layer 0 remains the shared scenery/actors/lights. Layer 1 is main-view
// detail, layer 2 holds the retained subset of a mixed instanced batch.
// The main and shadow cameras use 0+1; Water's mirror camera uses 0+2.
export const MAIN_ONLY_LAYER=1;
export const MIRROR_ONLY_LAYER=2;
export const REFLECTION_CAMERA_MASK=(1<<0)|(1<<MIRROR_ONLY_LAYER);
export const CULLED_REFLECTION_CATEGORIES=Object.freeze([
  'nails','reeds','small-rocks','rope','tackle-hardware','fieldwork-props',
  'low-vegetation','shore-detail',
]);

// Classify the authored rows, not a whole shared material. Keep every tree
// (including Pinehaven's exposed roots), structural plank/post, cabin
// footing/chimney and larger rock silhouette. Unknown categories stay in.
export function reflectionDetailCategory(key,{category,size}){
  if(category==='prop'||category==='fieldwork')return 'fieldwork-props';
  if(category==='rock'&&size<=1)return 'small-rocks';
  if((category==='dock'||category==='structure')&&key==='metal'&&size<=.1)return 'nails';
  if(category==='ground'){
    if(key==='bark'&&size>.3)return null; // authored tree roots, not reed heads
    return key==='reed'||key==='bark'?'reeds':'low-vegetation';
  }
  return null;
}

export function markReflectionDetail(object,category){
  let count=0;
  object?.traverse(part=>{
    part.layers.set(MAIN_ONLY_LAYER);
    part.userData.reflectionDetail=category;
    if(part.isMesh||part.isLine||part.isPoints)count+=part.isInstancedMesh?part.count:1;
  });
  return count;
}

// Preserve the original main-view instance rows, bounds, material and
// shadow partition controller. Only mixed batches need a static mirror
// subset; an entirely culled batch needs no second mesh or buffer upload.
// The child inherits seasonal visibility and world transforms from its
// original; the renderer visits children even if the parent layer is hidden.
function mirrorSubset(mesh,keep){
  const attributes=Object.entries(mesh.geometry.attributes)
    .filter(([,attribute])=>attribute.isInstancedBufferAttribute);
  const geometry=attributes.length?mesh.geometry.clone():mesh.geometry;
  const mirror=new THREE.InstancedMesh(geometry,mesh.material,keep.length);
  mirror.name=mesh.name+' / reflection';
  mirror.layers.set(MIRROR_ONLY_LAYER);
  mirror.userData.reflectionSubset=true;
  mirror.receiveShadow=mesh.receiveShadow;
  mirror.castShadow=false;
  mirror.frustumCulled=mesh.frustumCulled;
  mirror.renderOrder=mesh.renderOrder;
  const matrix=new THREE.Matrix4(),color=new THREE.Color();
  for(const [i,source] of keep.entries()){
    mesh.getMatrixAt(source,matrix);mirror.setMatrixAt(i,matrix);
    if(mesh.instanceColor){
      mesh.getColorAt(source,color);mirror.setColorAt(i,color);
    }
  }
  for(const [name,attribute] of attributes){
    const target=geometry.getAttribute(name),stride=attribute.itemSize;
    // Own the per-instance waterline flag data: the main shadow controller
    // may repartition the original attribute on quality or spot changes.
    const data=new attribute.array.constructor(keep.length*stride);
    for(const [i,source] of keep.entries())
      data.set(attribute.array.subarray(source*stride,(source+1)*stride),i*stride);
    geometry.setAttribute(name,new THREE.InstancedBufferAttribute(data,stride,target.normalized,attribute.meshPerAttribute));
  }
  if(mesh.morphTexture){
    const source=mesh.morphTexture,{data,width}=source.image;
    const rows=new data.constructor(width*keep.length);
    for(const [i,index] of keep.entries())
      rows.set(data.subarray(index*width,(index+1)*width),i*width);
    mirror.morphTexture=new THREE.DataTexture(rows,width,keep.length,source.format,source.type);
    mirror.morphTexture.needsUpdate=true;
  }
  mirror.instanceMatrix.needsUpdate=true;
  if(mirror.instanceColor)mirror.instanceColor.needsUpdate=true;
  mirror.computeBoundingSphere();
  mesh.add(mirror);
  return mirror;
}

const taggedWorlds=new WeakMap();
export function tagWorldReflectionLayers(group){
  if(group&&taggedWorlds.has(group))return taggedWorlds.get(group);
  const stats={mixedBatches:0,retainedMirrorInstances:0,culledByCategory:{}};
  const record=(category,count)=>{
    stats.culledByCategory[category]=(stats.culledByCategory[category]??0)+count;
  };
  if(!group)return stats;
  const batches=getShadowBoxRows(group);
  for(const mesh of group.children){
    if(mesh.name.startsWith('Shore detail / ')){
      record('shore-detail',markReflectionDetail(mesh,'shore-detail'));continue;
    }
    if(mesh.name==='Willow Pier / reed shallows'){
      record('reeds',markReflectionDetail(mesh,'reeds'));continue;
    }
    // World-level tubes are the authored dock/boat/net ropes; the rod is
    // nested under the angler and is deliberately not in this selection.
    if(mesh.isMesh&&mesh.geometry?.type==='TubeGeometry'){
      record('rope',markReflectionDetail(mesh,'rope'));continue;
    }
    if(!mesh.isInstancedMesh||!mesh.name.startsWith('Landscape / '))continue;
    const key=mesh.name.slice('Landscape / '.length),rows=batches?.get(key);
    if(!rows||rows.length!==mesh.count)continue; // never guess at mixed geometry
    const keep=[],culled=new Set();
    for(const [i,row] of rows.entries()){
      const category=reflectionDetailCategory(key,row);
      if(category){record(category,1);culled.add(category);}
      else keep.push(i);
    }
    if(keep.length===mesh.count)continue;
    markReflectionDetail(mesh,culled.size===1?[...culled][0]:'mixed-detail');
    if(keep.length){
      mirrorSubset(mesh,keep);
      stats.mixedBatches++;
      stats.retainedMirrorInstances+=keep.length;
    }
  }
  const reel=group.getObjectByName('Rod reel hardware');
  if(reel)record('tackle-hardware',markReflectionDetail(reel,'tackle-hardware'));
  taggedWorlds.set(group,stats);
  return stats;
}
