// Shadow budgets are independent of camera, season and foliage LOD.
// Distances and sizes are in world units; a tree's position is its root.
export const SHADOW_LIMITS=Object.freeze({
  low:Object.freeze({treeRadius:48,tinySize:1.2}),
  balanced:Object.freeze({treeRadius:64,tinySize:.9}),
});

export function shouldCastShadow(quality,{category,size=0,distance=0,casts=true}){
  // Never promote an existing non-caster, even at high quality.
  if(!casts)return false;
  const limits=Object.hasOwn(SHADOW_LIMITS,quality)?SHADOW_LIMITS[quality]:null;
  if(!limits)return true;
  if(category==='ground')return false;
  if(category==='tree')return distance<=limits.treeRadius;
  if(category==='prop'||category==='rock')return size>limits.tinySize;
  // Structures (including their small fittings), angler, rod and float
  // keep their existing flags regardless of their size or distance.
  return true;
}
