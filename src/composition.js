export const SCENE_SPOTS = [
    { id: 'willow', name: 'Willow Pier', description: 'A familiar place to begin.', position: { x: -8, y: 1.02, z: 8 }, cast: { x: -4, z: -5 }, facing: 0,
      camera: { position: [36, 32, 62], target: [0, 5, -18] } },
    { id: 'pines', name: 'Pinehaven', description: 'Deep water beneath the pines.', position: { x: -43, y: 1.02, z: -22 }, cast: { x: -28, z: -25 }, facing: -Math.PI / 2,
      camera: { position: [-7, 29, 26], target: [-34, 5, -40] } },
    { id: 'moonfall', name: 'Moonfall Cove', description: 'A little closer to the stars.', position: { x: 36, y: 1.02, z: -40 }, cast: { x: 22, z: -46 }, facing: Math.PI / 2,
      camera: { position: [71, 31, 12], target: [25, 5, -49] } },
  ];

// Keep the horizon and celestial effects in frame without clipping the
// angler; the same composition function is used by the game and tests.
export function framingForSpot(spot,width,height){
  if(width<height){
    const target=[spot.position.x,14,spot.position.z-15];
    return {target,position:target.map((v,i)=>v+[30,16,82][i]),fov:60};
  }
  const position=[...spot.camera.position],target=[...spot.camera.target];
  position[1]=31;target[1]=22;
  if(spot.id==='willow')position[0]=31;
  return {target,position,fov:58};
}

// Gameplay framing prioritizes the angler and float; scenic mode uses the
// original wide landscape camera. Adapt to the actual scene, not the window.
export function framingForPlay(spot,width,height,cast=spot.cast){
  const aspect=Math.max(.2,width/Math.max(1,height));
  const p=spot.position,dx=cast.x-p.x,dz=cast.z-p.z;
  const vx=spot.camera.position[0]-p.x,vz=spot.camera.position[2]-p.z;
  const length=Math.hypot(vx,vz),ux=vx/length,uz=vz/length;
  const span=Math.abs(dx*uz-dz*ux),depth=Math.abs(dx*ux+dz*uz);
  const distance=Math.max(29,20/aspect,span/(.70*aspect)+depth*.55);
  // Keep the camera on its established perch but leave some sky above the
  // ridge. Back off the tilt on steep, long casts toward the near edge.
  const headroom=Math.max(0,Math.min(1,(distance-depth*.5-12)/9));
  const tilt=.10*Math.max(0,Math.min(1,(1.45-aspect)/.6));
  const target=[p.x+dx*.5,6+distance*tilt*headroom,p.z+dz*.5];
  return {target,position:[target[0]+ux*distance,6+distance*.37,target[2]+uz*distance],fov:59};
}
