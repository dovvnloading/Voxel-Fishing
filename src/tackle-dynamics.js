/** Compliant tackle proxy, in gameplay world units. No rendering or RNG.
 * Radial retrieval retains the tuned fight controller; transverse swimming
 * changes the effective path length and therefore the line load.
 */
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const TAU=2*Math.PI;
function boundedSpring(x,v,target,omega,dt,lo,hi){
  const error=x-target, a=v+omega*error, decay=Math.exp(-omega*dt);
  const next=target+(error+a*dt)*decay, velocity=(v-omega*a*dt)*decay;
  return next<lo?[lo,0]:next>hi?[hi,0]:[next,velocity];
}
// Shared cast frame: reserve water in front of the pier, rather than
// reeling the fish underneath the deck. The 14% far-cast floor remains.
export function retrieveRadius(distance,progress){
  const landing=Math.min(distance,Math.max(3.2,distance*.14));
  return landing+(distance-landing)*(1-clamp(progress));
}
function geometry(distance,progress,sway,depth){
  const radial=retrieveRadius(distance,progress);
  const lateral=sway*Math.min(1.8,distance*.12)*(1-clamp(progress)*.65);
  return {radial,lateral,path:Math.hypot(radial,lateral,depth*.85)};
}
function compliance(line){return .90+.15*clamp(line,0,3);}
/** Pure line geometry at a normalized load; shared by simulation and verification. */
export function lineState(path,tension,line){
  // Slack warning starts at 10% load. Model excess deployed line below
  // that point; above it the line stretches. The two cannot coexist.
  const extension=compliance(line)*clamp((tension-.10)/.90);
  const slack=Math.min(.45,.12+path*.025)*clamp((.10-tension)/.06);
  return {extension,slack,length:path-extension+slack};
}
export function createTackleDynamics(distance,progress,tension,line){
  const castDistance=Number.isFinite(distance)?clamp(distance,4,26):14;
  const g=geometry(castDistance,progress,0,0);
  const {extension,slack,length}=lineState(g.path,tension,line);
  return {castDistance,sway:0,depth:0,swayVelocity:0,depthVelocity:0,
    radialDistance:g.radial,lateralDistance:g.lateral,pathLength:g.path,
    lineLength:length,extension,slack,priorLength:length,
    priorTension:tension,rodBend:tension,rodVelocity:0,reelRate:0,dragRate:0,
    vibration:0,phase:0,reelAngle:0,dragAngle:0};
}
/** Integrate a critically damped swim response; the change in transverse path
 * contributes a bounded extension impulse before the normal tension rules.
 */
export function moveTackle(t,dt,{sway,depth,progress,tension,line,tutorial}){
  const before=geometry(t.castDistance,progress,t.sway,t.depth);
  t.priorLength=lineState(before.path,tension,line).length;
  t.priorTension=tension;
  [t.sway,t.swayVelocity]=boundedSpring(t.sway,t.swayVelocity,clamp(sway,-1,1),8,dt,-1,1);
  [t.depth,t.depthVelocity]=boundedSpring(t.depth,t.depthVelocity,clamp(depth),8,dt,0,1);
  const after=geometry(t.castDistance,progress,t.sway,t.depth);
  return tutorial?0:clamp((after.path-before.path)*.55/compliance(line),-dt*.22,dt*.22);
}
/** Derive effective deployed length and velocity from the same extension
 * used by the fight. Rod bend and vibration respond to the shared load.
 */
export function finishTackle(t,dt,{progress,tension,pull,line,holding,running}){
  const g=geometry(t.castDistance,progress,t.sway,t.depth);
  t.radialDistance=g.radial;t.lateralDistance=g.lateral;t.pathLength=g.path;
  const length=lineState(g.path,tension,line);
  t.extension=length.extension;t.slack=length.slack;t.lineLength=length.length;
  const speed=(t.priorLength-t.lineLength)/dt,reference=t.castDistance*.10;
  t.reelRate=holding?clamp(Math.max(0,speed)/reference,0,1.8):0;
  t.dragRate=!holding&&running&&t.extension>0?clamp(Math.max(0,-speed)/reference,0,1.8):0;
  t.reelAngle+=dt*t.reelRate*6;
  t.dragAngle+=dt*t.dragRate*14;
  const load=clamp(tension*(.87+.21*pull),0,1.5);
  [t.rodBend,t.rodVelocity]=boundedSpring(t.rodBend,t.rodVelocity,load,12,dt,0,1.5);
  const shock=clamp(Math.abs(tension-t.priorTension)/dt*.14+
    Math.abs(t.swayVelocity)*.10+Math.abs(t.depthVelocity)*.08)*tension;
  t.vibration+=(shock-t.vibration)*(1-Math.exp(-dt*14));
  t.phase=(t.phase+dt*(7+11*tension)*TAU)%TAU;
}
export function tackleSnapshot(t){
  return {castDistance:t.castDistance,radialDistance:t.radialDistance,lateralDistance:t.lateralDistance,
    pathLength:t.pathLength,lineLength:t.lineLength,extension:t.extension,slack:t.slack,
    reelAngle:t.reelAngle,dragAngle:t.dragAngle,
    rodBend:t.rodBend,rodVibration:t.vibration*Math.sin(t.phase),
    vibration:t.vibration,phase:t.phase,reelRate:t.reelRate,dragRate:t.dragRate,
    swayVelocity:t.swayVelocity,depthVelocity:t.depthVelocity};
}
