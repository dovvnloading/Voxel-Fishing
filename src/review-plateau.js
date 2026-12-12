// Loaded only by the explicit seeded diagnostics review. No production clock
// changes: advance the same tick/advanceFishing path in <=250 ms steps and
// render every phase boundary plus the final frame of each requested batch.
export function stepReview({tick,draw,phase},{seconds=0,until=[]}={}){
  if(!Number.isFinite(seconds)||seconds<0||seconds>12||
    !Array.isArray(until)||until.some(value=>typeof value!=='string'))
    throw new RangeError('Invalid review clock step');
  let elapsed=0,frames=0,previous=phase(),drew=false;
  // A UI event (e.g. keeping a catch) can already have reached the target
  // phase before this call. Update its scene even if no time must elapse.
  if(seconds===0||until.includes(previous))tick(0,false);
  while(elapsed+1e-9<seconds&&!until.includes(previous)){
    const dt=Math.min(.25,seconds-elapsed);
    tick(dt,false);elapsed+=dt;
    const next=phase();
    drew=next!==previous;
    if(drew){draw();frames++;}
    previous=next;
  }
  if(!drew){draw();frames++;}
  return {elapsed,frames,phase:phase()};
}

function describe(geometry,object){
  return {id:geometry.id,type:geometry.type,
    name:geometry.name||object?.name||object?.parent?.name||object?.type||'Unnamed geometry',
    plateId:geometry.userData?.fishPlateId??null};
}

// Observe actual draws (including reflection/postprocessing) and disposal,
// not just objects currently reachable from the scene. Store scalar metadata
// only: the diagnostic must not itself hold detached GPU resources alive.
// renderer.info also counts geometry uploaded but not drawn, so publish the
// counter difference rather than pretending the observed IDs are exhaustive.
export function createGeometryAudit(renderer,scene){
  const live=new Map(),disposed=[];
  const original=renderer.renderBufferDirect;
  renderer.renderBufferDirect=function(camera,renderScene,geometry,material,object,group){
    if(geometry?.isBufferGeometry){
      let row=live.get(geometry.id);
      if(!row){
        row={...describe(geometry,object),plateTextureId:null};
        live.set(geometry.id,row);
        const release=()=>{
          disposed.push({...row});
          live.delete(geometry.id);
          geometry.removeEventListener('dispose',release);
        };
        geometry.addEventListener('dispose',release);
      }
      if(row.plateId&&material?.map?.userData?.fishPlateId===row.plateId)
        row.plateTextureId=material.map.id;
    }
    return original.call(this,camera,renderScene,geometry,material,object,group);
  };
  return ()=>{
    const reachable=new Map();
    scene.traverse(object=>{
      const geometry=object.geometry;
      if(geometry&&!reachable.has(geometry.id))reachable.set(geometry.id,describe(geometry,object));
    });
    const rendererCount=renderer.info.memory.geometries;
    return {rendererCount,sceneCount:reachable.size,observedCount:live.size,
      unattributed:rendererCount-live.size,
      scene:[...reachable.values()],live:[...live.values()].map(row=>({...row,inScene:reachable.has(row.id)})),
      disposed:disposed.splice(0)};
  };
}
