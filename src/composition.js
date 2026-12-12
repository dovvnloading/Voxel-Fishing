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

const playViews={
  willow:{yaw:.68,pitch:.125,fov:58,offsetLimit:2.52,pan:.46,backstop:13.4},
  pines:{yaw:.675,pitch:.20,fov:59,offsetLimit:6.35,pan:.54,backstop:31.75},
  moonfall:{yaw:.39,pitch:.145,fov:58,offsetLimit:3.9,pan:.46,backstop:17},
};

// Compose from the angler's feet. A low, slightly tilted camera keeps the
// summits, water and handrail in separate bands. Fit off-axis casts in camera
// space before applying the player's zoom (the closest stop is 0.88).
export function framingForPlay(spot,width,height,cast=spot.cast){
  const aspect=Math.max(.2,width/Math.max(1,height));
  const p=spot.position,dx=cast.x-p.x,dz=cast.z-p.z;
  const {yaw,pitch,fov:baseFov,offsetLimit,pan,backstop}=playViews[spot.id]??playViews.willow;
  const ux=Math.sin(yaw),uz=Math.cos(yaw);
  const span=dx*uz-dz*ux,depth=-dx*ux-dz*uz;
  // Give the setting sun and the boathouse room on opposite edges
  // of a narrow screen. A bounded lens keeps the angler legible.
  const baseTan=Math.tan(Math.PI*baseFov/360);
  const wide=spot.id==='willow'?Math.min(1.38,Math.max(1,.92/aspect)):1;
  const tan=baseTan*wide;
  const fov=wide===1?baseFov:Math.atan(tan)*360/Math.PI;
  const sideLimit=tan*aspect*.83;
  const offset=Math.sign(span)*Math.min(offsetLimit,Math.abs(span)*pan);
  const sideFit=Math.abs(span-offset)/sideLimit-depth;
  const verticalFit=(p.y+1-.61*depth)/.21;
  const back=Math.max(backstop,sideFit/.88,Math.abs(offset)/sideLimit/.88,verticalFit);
  const rise=back*Math.tan(pitch+Math.atan(tan*.42));
  const position=[p.x+uz*offset+ux*back,p.y+rise,p.z-ux*offset+uz*back];
  // Zoom around the depth of the float when looking out over the water.
  const pivot=back+Math.max(0,depth);
  const target=[position[0]-ux*pivot,position[1]-pivot*Math.tan(pitch),position[2]-uz*pivot];
  return {target,position,fov};
}
