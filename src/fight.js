/** Pure angling mechanics; all randomness is supplied by the fishing game.
 * Archetypes are independent of rarity, so even common fish have personality.
 */
import { createTackleDynamics, moveTackle, finishTackle, tackleSnapshot } from './tackle-dynamics.js';
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const profile = (label, preferredZone, cruise, tell, run, recovery, power, burst, drain, slack, attacks) =>
  Object.freeze({ label, preferredZone, cruise, tell, run, recovery, power, burst, drain, slack, attacks:Object.freeze(attacks) });
const attack = (label,releaseRate,efficiency,exertion) => Object.freeze({label,releaseRate,efficiency,exertion});
export const ATTACKS = Object.freeze({
  dash:attack('Dash',.68,.43,.13),
  dive:attack('Dive',.48,.54,.10),
  shake:attack('Head shake',.96,.66,.09),
});
const ATTACK_IDS=['dash','dive','shake'];
export const FIGHT_PROFILES = Object.freeze({
  flutter: profile('Quick dart', 'near', 2.2, .85, .85, 1.65, .89, 2.1, 1.15, 1.65, [.73,.05,.22]),
  sprinter: profile('Fast runner', 'mid', 2.8, .95, 1.65, 2.0, 1.03, 2.35, 1, 1.85, [.76,.19,.05]),
  anchor: profile('Deep pull', 'far', 3.6, 1.15, 2.6, 2.45, 1.15, 1.75, .80, 2.15, [.12,.82,.06]),
  dancer: profile('Head shaker', 'near', 1.8, .8, 1.15, 1.4, 1.05, 2.25, 1.1, 1.55, [.12,.08,.80]),
  elusive: profile('Slippery runner', 'far', 2.6, 1.0, 1.35, 1.85, .98, 2.1, .95, 1.35, [.33,.20,.47]),
});
const SPECIES_PROFILE = Object.freeze({
  'reed-minnow':'flutter', 'yellow-perch':'flutter', bluegill:'dancer', 'silver-bream':'anchor',
  'brook-trout':'sprinter', 'rainbow-trout':'sprinter', 'mirror-carp':'anchor', 'smallmouth-bass':'dancer',
  'lake-whitefish':'anchor', 'golden-tench':'anchor', 'petal-koi':'elusive', 'ember-salmon':'sprinter',
  'arctic-char':'sprinter', 'starlight-dace':'flutter', 'moon-jellyfin':'elusive', 'ghost-koi':'elusive',
  'sunscale-pike':'dancer', 'aurora-trout':'sprinter', 'crystal-sturgeon':'anchor', 'heart-of-the-lake':'anchor',
});
const RARITY_DIFFICULTY = { common:.8, uncommon:1, rare:1.2, legendary:1.38 };
const MOVES = ['cruise','tell','run','recover'];

export function getFightProfile(id) {
  return FIGHT_PROFILES[SPECIES_PROFILE[id] || 'flutter'];
}

/** Cast zones represent distance, not actual bathymetry. All eligible fish remain possible. */
export function castZone(distance) {
  if (!Number.isFinite(distance)) return null;
  return distance < 10 ? 'near' : distance < 19 ? 'mid' : 'far';
}
export function habitatWeight(id, zone) {
  if (!zone) return 1;
  return getFightProfile(id).preferredZone === zone ? 1.65 : .85;
}

/** A broad timing window rewards anticipation without making late bites unplayable. */
export function hookRating(elapsed, window) {
  const fraction = clamp(elapsed / window);
  return fraction <= .32 ? 'clean' : fraction <= .75 ? 'steady' : 'late';
}

export function createFight({ fish, size, gear, catches, rating, random, distance }) {
  const p = getFightProfile(fish.id);
  const tutorial = catches < 2;
  const duration=tutorial?Infinity:p.cruise*(.85+random()*.3);
  const f = {
    profile:p, tutorial, rating, random, gear:{...gear},
    trophy:!tutorial&&(fish.rarity==='legendary'||(fish.rarity==='rare'&&size>=.78)),
    finalRun:false, finalSurge:false, attack:null, depth:0,
    difficulty:catches === 0 ? .63 : tutorial ? .8 : RARITY_DIFFICULTY[fish.rarity] * (.92 + size*.16),
    move:'cruise', remaining:duration, duration,
    direction:random()<.5 ? -1 : 1, stamina:1, security:rating==='late' ? .83 : 1,
    tension:rating==='late' ? .22 : .16, progress:rating==='clean' ? .08 : .06,
    strain:0, slackTime:0, clean:true, pull:0, sway:0, outcome:null,
    pressure:.5, lastAttack:null, readTime:0, readCorrect:0, lastRead:null, recoveryBoost:0,
  };
  f.tackle=createTackleDynamics(distance,f.progress,f.tension,gear.line);
  return f;
}

function chooseAttack(f) {
  // Keep the first attack faithful to the species. Later attacks respond to
  // recent reel pressure without excluding any of its natural behaviors.
  const weights=ATTACK_IDS.map((id,i)=>{
    if(!f.lastAttack)return f.profile.attacks[i];
    const pressure=id==='shake'?1.35-.70*f.pressure:.80+.40*f.pressure;
    return f.profile.attacks[i]*pressure*(id===f.lastAttack?.58:1);
  });
  let pick=f.random()*weights.reduce((sum,weight)=>sum+weight,0);
  for(let i=0;i<ATTACK_IDS.length;i++){
    pick-=weights[i];
    if(pick<0)return ATTACK_IDS[i];
  }
  return ATTACK_IDS.at(-1);
}

// Preserve event payloads at the boundary, even if one update crosses
// multiple moves. Keep the public string-event return for existing callers.
function moveEvent(f,type,events,details){
  events.push(type);
  if(details)details.push({type,style:f.profile.label,attack:f.attack,
    finalSurge:f.finalSurge,recoveryBoost:f.recoveryBoost});
}
function enterMove(f,move,events,details) {
  f.move=move;
  const p=f.profile;
  const seconds={cruise:p.cruise,tell:p.tell,run:p.run,recover:p.recovery}[move];
  const fatigue=move==='run'?.76+.24*f.stamina:move==='recover'?1+.20*(1-f.stamina):1;
  f.duration=f.remaining=seconds*(.85+f.random()*.3)*fatigue;
  if(move==='tell'){
    f.attack=chooseAttack(f);
    f.lastAttack=f.attack;
    f.lastRead=null;
    f.recoveryBoost=0;
    f.direction=f.random()<.5?-1:1;
    moveEvent(f,f.finalSurge?'final':'tell',events,details);
  }else if(move==='run'){
    f.readTime=0;f.readCorrect=0;
    moveEvent(f,'rush',events,details);
  }else if(move==='recover'){
    // Responding well creates an opening rather than adding a new input or
    // failure condition. Score time, not taps or rendered frames.
    f.lastRead=f.readTime>0?clamp(f.readCorrect/f.readTime):null;
    f.recoveryBoost=f.lastRead!==null&&f.lastRead>=.70-1e-9?f.lastRead:0;
    f.stamina=clamp(f.stamina-.08*f.recoveryBoost*p.drain);
    f.finalSurge=false;
    moveEvent(f,'recover',events,details);
  }else{
    f.attack=null;
    f.recoveryBoost=0;
    f.lastRead=null;
  }
}
function nextMove(f,events,details) {
  enterMove(f,MOVES[(MOVES.indexOf(f.move)+1)%MOVES.length],events,details);
}

/** Envelope shapes create distinct loads, not merely different timers. */
function runEnvelope(id,fraction) {
  if(id==='dash')return .84+.40*Math.sin(fraction*Math.PI);
  if(id==='dive')return .91+.22*fraction;
  return .77+.49*Math.sin(fraction*Math.PI*3)**2;
}

function advance(f, dt, holding) {
  const { profile:p, gear, difficulty, tutorial, move } = f;
  const running = move === 'run';
  if(!tutorial)f.pressure+=(Number(holding)-f.pressure)*(1-Math.exp(-dt*1.5));
  const recovering = move === 'recover';
  const id=f.attack||'dash', pattern=ATTACKS[id];
  const runFraction=running?clamp(1-f.remaining/f.duration):0;
  const power = tutorial ? 1 : p.power * (.78 + .22*f.stamina);
  const pull = tutorial ? 1 : running ? p.burst*runEnvelope(id,runFraction)*(f.finalSurge?1.12:1) : recovering ? .52 : move==='tell' ? 1.18 : 1;
  f.pull = power*pull;
  // Dashes travel laterally; dives load downwards; head shakes alternate sides.
  const lateral=id==='dash'?1:id==='dive'?.25:Math.sin(runFraction*Math.PI*6)*.65;
  const desiredSway = tutorial ? 0 : f.direction * (running ? lateral : move==='tell' ? .25 : 0) * (.35+.65*f.stamina);
  const desiredDepth=running?(id==='dive'?.9:id==='shake'?.18:.12)*Math.sin(runFraction*Math.PI):0;
  f.tension+=moveTackle(f.tackle,dt,{sway:desiredSway,depth:desiredDepth,
    progress:f.progress,tension:f.tension,line:gear.line,tutorial});
  f.sway=f.tackle.sway;f.depth=f.tackle.depth;
  if (holding) {
    f.tension += dt * (.075 + difficulty*.055) * power * pull * (1-gear.line*.15);
    const sweet = f.tension>=.22 && f.tension<=.72;
    const reelEfficiency = tutorial ? 1 : (running ? pattern.efficiency : recovering ? 1.24*(1+.25*f.recoveryBoost) : 1) * (.86+.42*(1-f.stamina)) * (sweet ? 1.12 : f.tension>.76 ? .44 : f.tension<=.10 ? .35 : .9);
    f.progress += dt * (.085+gear.rod*.019)/difficulty * reelEfficiency;
    f.stamina -= dt * (tutorial ? .055 : (.042 + (sweet ? .025 : 0) + (recovering ? .025 : 0))*p.drain);
    if (f.tension<.85&&(tutorial||f.tension>=.16)) f.security += dt*.055;
  } else {
    f.tension -= dt * (.30+gear.line*.035) * (running ? pattern.releaseRate : 1);
    if (!tutorial && running) {
      // Let a running fish spend energy instead of fighting its strongest pull.
      f.stamina -= dt*pattern.exertion*p.drain;
      if(id==='dash')f.progress-=dt*.018*(.5+.5*f.stamina);
    } else if (!tutorial && move==='cruise') {
      f.stamina += dt*.009;
    }
  }
  // A tiny reel tap must not erase slack history or magically secure a hook.
  // Yielding to a dash/dive remains protected, as in the original fight.
  const shaking=running&&id==='shake';
  if (!tutorial && f.tension<=.10 && move!=='tell' && (!running||shaking)) {
    f.slackTime += dt;
    const grace=shaking?.55+gear.line*.10:p.slack+gear.line*.15;
    if (f.slackTime > grace) {
      f.clean = false;
      f.security -= dt*(shaking?.13:.22);
      if(!shaking)f.progress -= dt*.036;
    }
  } else {
    f.slackTime = 0;
  }
  if(!tutorial&&running){
    f.readTime+=dt;
    // Dash/dive: yield line. Shake: maintain a gentle load, not simply a hold.
    const correct=id==='shake'?f.tension>=.16&&f.tension<=.72:!holding&&f.tension<=.76;
    if(correct)f.readCorrect+=dt;
  }
  f.stamina = clamp(f.stamina);
  f.security = clamp(f.security);
  f.tension = clamp(f.tension,.04,1);
  f.progress = clamp(f.progress);
  // A trophy's final telegraph/run must resolve before the fish can land.
  if((f.trophy&&!f.finalRun)||f.finalSurge)f.progress=Math.min(.98,f.progress);
  // Retrieval is not landing. A fish at the bank must be out of its attack
  // and the line must be safe before a deliberate final reel can finish it.
  // The first two tutorial fights retain their original forgiving finish.
  if(!tutorial&&(!holding||!safeLanding(f)))f.progress=Math.min(.99,f.progress);
  if (f.tension >= .94) {
    f.clean = false;
    f.strain += dt;
  } else if (f.tension < .88) {
    f.strain = Math.max(0,f.strain-dt*2.5);
  }
  finishTackle(f.tackle,dt,{progress:f.progress,tension:f.tension,pull:f.pull,
    line:gear.line,holding,running});
  if (f.strain >= .58 + gear.line*.13) f.outcome = 'tension';
  else if (f.security<=0) f.outcome = 'slack';
  else if (f.progress>=1) f.outcome = 'land';
}

function safeLanding(f){
  return f.tension>=.16&&f.tension<=.76&&f.move!=='tell'&&f.move!=='run'&&!f.finalSurge&&(!f.trophy||f.finalRun);
}

/** Integrate move boundaries without discarding the remainder of a frame. */
export function stepFight(f, dt, holding, details=null) {
  const events = [];
  if(!Number.isFinite(dt)||dt<=0)return events;
  let left = dt;
  while (left > 1e-9 && !f.outcome) {
    if(f.remaining<=1e-9){nextMove(f,events,details);continue;}
    const step = Math.min(left, f.remaining);
    advance(f,step,holding);
    left -= step;
    f.remaining -= step;
    if (f.remaining<=1e-9 && !f.outcome) nextMove(f,events,details);
    if(f.trophy&&!f.finalRun&&!f.outcome&&f.progress>=.82&&!['tell','run'].includes(f.move)){
      f.finalRun=true;f.finalSurge=true;
      enterMove(f,'tell',events,details);
    }
  }
  return events;
}

export function fightSnapshot(f) {
  return {
    style:f.profile.label, tutorial:f.tutorial, move:f.move, stamina:f.stamina,
    hookRating:f.rating, strain:clamp(f.strain/(.58+f.gear.line*.13)),
    slackRisk:1-f.security, slackWarning:slackWarning(f),
    pull:f.pull, sway:f.sway, depth:f.depth, clean:f.clean,
    attack:f.attack, attackName:f.attack?ATTACKS[f.attack].label:null, finalSurge:f.finalSurge,
    readQuality:f.move==='recover'?f.lastRead:null, recoveryBoost:f.move==='recover'?f.recoveryBoost:0,
    tackle:tackleSnapshot(f.tackle),
    atBank:!f.tutorial&&f.progress>=.98, landingReady:!f.tutorial&&f.progress>=.98&&safeLanding(f),
  };
}

function slackWarning(f) {
  return !f.tutorial && f.slackTime>(f.move==='run'&&f.attack==='shake'?.30:f.profile.slack*.7);
}

export function fightMessage(f, holding) {
  if (f.tension>=.94) return 'Line at its limit — release now!';
  if (f.tension>.76) return 'Ease off. Let the line breathe.';
  if (slackWarning(f)) return 'Too much slack — reel to secure the hook.';
  if (f.move==='tell') return (f.finalSurge?'Final surge! ':'')+({dash:'A dash is coming. Give it room.',dive:'A deep dive is coming. Ease off early.',shake:'Head shake coming. Keep a little tension.'}[f.attack]||'Be ready to release.');
  if (f.move==='run') return {dash:'Let it run. A little line will pay out.',dive:'Let the deep pull ease. Don’t force it.',shake:'Keep gentle tension. Don’t let the hook go slack.'}[f.attack]||'Let it run.';
  if (!f.tutorial&&f.progress>=.98) {
    if(safeLanding(f))return 'At the bank — reel gently to land the fish.';
    if(f.tension<.16)return 'Take up the slack to land the fish.';
  }
  if (f.move==='recover') return f.recoveryBoost>0?'Good read — reel while the fish rests.':'It’s tiring. Reel while the water is calm.';
  return holding ? 'Keep a steady pull.' : 'Hold to reel; release when tension rises.';
}
