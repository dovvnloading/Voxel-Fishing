// Camera presentation is independent of the fishing simulation.
export function createFishingCamera(){
  return {close:false,preferred:false,manualOverride:false};
}

// Automatic focus respects a manual choice for the rest of the current cast.
// Between casts, the player's selected view is restored.
export function fishingCameraTransition(view,event,phase){
  switch(event){
    case 'toggle': {
      const close=!view.close;
      const betweenCasts=phase==='idle'||phase==='escaped';
      return {close,preferred:betweenCasts?close:view.preferred,manualOverride:!betweenCasts};
    }
    case 'cast': return {...view,close:view.preferred,manualOverride:false};
    case 'hook':
    case 'catch': return view.manualOverride?view:{...view,close:true};
    case 'keep':
    case 'release':
    case 'cancel':
    case 'escape':
    case 'spot': return {...view,close:view.preferred,manualOverride:false};
    default:return view;
  }
}

// Elevated, offset behind the casting shoulder. Aim along the actual cast,
// rather than a fixed world axis, and fit the current fishing action.
export function framingForClose(spot,width,height,cast=spot.cast,focus=cast,casting=false){
  const p=spot.position;
  let dx=cast.x-p.x,dz=cast.z-p.z;
  if(Math.hypot(dx,dz)<.01){
    dx=-Math.sin(spot.facing||0);dz=-Math.cos(spot.facing||0);
  }
  const length=Math.hypot(dx,dz),fx=dx/length,fz=dz/length;
  const sx=-fz,sz=fx; // right shoulder, in the player's casting direction
  const pitch=58*Math.PI/180,side=.40,sideLength=Math.hypot(1,side);
  const bx=(-fx+sx*side)/sideLength,bz=(-fz+sz*side)/sideLength;
  const back=[bx*Math.cos(pitch),Math.sin(pitch),bz*Math.cos(pitch)];
  const right=[bz,0,-bx];
  const up=[-bx*Math.sin(pitch),Math.cos(pitch),-bz*Math.sin(pitch)];
  const target=[(p.x+focus.x)*.5,(p.y+1.45)*.5,(p.z+focus.z)*.5];
  const fov=50,tan=Math.tan(fov*Math.PI/360),aspect=Math.max(.2,width/Math.max(1,height));
  const points=[
    [p.x,p.y,p.z],[p.x,p.y+2.55,p.z],
    [p.x+fx*2.95+sx*.65,p.y+3.15,p.z+fz*2.95+sz*.65],
    [focus.x,0,focus.z],[focus.x,1.2,focus.z],
    [focus.x+sx*1.15,.25,focus.z+sz*1.15],
    [focus.x-sx*1.15,.25,focus.z-sz*1.15],
    [focus.x+fx*1.15,.25,focus.z+fz*1.15],
    [focus.x-fx*1.15,.25,focus.z-fz*1.15],
  ];
  if(casting)points.push([(p.x+cast.x)*.5,Math.max(5.8,p.y+3.15),(p.z+cast.z)*.5]);
  // Fit the angler, rod and actual float/landed fish with breathing room,
  // even at the tightest supported manual zoom (.88).
  const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
  let distance=7.4;
  for(const point of points){
    const relative=point.map((v,i)=>v-target[i]);
    const required=dot(relative,back)+Math.max(Math.abs(dot(relative,right))/(tan*aspect*.78),Math.abs(dot(relative,up))/(tan*.76),1.5);
    distance=Math.max(distance,required/.88);
  }
  return {target,position:target.map((v,i)=>v+back[i]*distance),fov};
}
