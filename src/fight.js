/** Pure angling mechanics; all randomness is supplied by the fishing game.
 * Archetypes are independent of rarity, so even common fish have personality.
 */
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const profile = (label, preferredZone, cruise, tell, run, recovery, power, burst, drain, slack) =>
  Object.freeze({ label, preferredZone, cruise, tell, run, recovery, power, burst, drain, slack });
export const FIGHT_PROFILES = Object.freeze({
  flutter: profile('Quick dart', 'near', 2.2, .85, .85, 1.65, .89, 2.1, 1.15, 1.65),
  sprinter: profile('Fast runner', 'mid', 2.8, .95, 1.65, 2.0, 1.03, 2.35, 1, 1.85),
  anchor: profile('Deep pull', 'far', 3.6, 1.15, 2.6, 2.45, 1.15, 1.75, .80, 2.15),
  dancer: profile('Head shaker', 'near', 1.8, .8, 1.15, 1.4, 1.05, 2.25, 1.1, 1.55),
  elusive: profile('Slippery runner', 'far', 2.6, 1.0, 1.35, 1.85, .98, 2.1, .95, 1.35),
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

export function createFight({ fish, size, gear, catches, rating, random }) {
  const p = getFightProfile(fish.id);
  const tutorial = catches < 2;
  const f = {
    profile:p, tutorial, rating, random, gear:{...gear},
    difficulty:catches === 0 ? .63 : tutorial ? .8 : RARITY_DIFFICULTY[fish.rarity] * (.92 + size*.16),
    move:'cruise', remaining:tutorial ? Infinity : p.cruise * (.85 + random()*.3),
    direction:random()<.5 ? -1 : 1, stamina:1, security:rating==='late' ? .83 : 1,
    tension:rating==='late' ? .22 : .16, progress:rating==='clean' ? .08 : .06,
    strain:0, slackTime:0, clean:true, pull:0, sway:0, outcome:null,
  };
  return f;
}

function nextMove(f, events) {
  f.move = MOVES[(MOVES.indexOf(f.move)+1)%MOVES.length];
  const p = f.profile;
  const seconds = { cruise:p.cruise, tell:p.tell, run:p.run, recover:p.recovery }[f.move];
  f.remaining = seconds * (.85 + f.random()*.3);
  if (f.move === 'tell') {
    f.direction = f.random()<.5 ? -1 : 1;
    events.push('tell');
  } else if (f.move === 'run') {
    events.push('rush');
  } else if (f.move === 'recover') {
    events.push('recover');
  }
}

function advance(f, dt, holding) {
  const { profile:p, gear, difficulty, tutorial, move } = f;
  const running = move === 'run';
  const recovering = move === 'recover';
  const power = tutorial ? 1 : p.power * (.78 + .22*f.stamina);
  const pull = tutorial ? 1 : running ? p.burst : recovering ? .52 : move==='tell' ? 1.18 : 1;
  f.pull = power*pull;
  // Exponential smoothing keeps lateral movement continuous through telegraphs.
  const desiredSway = tutorial ? 0 : f.direction * (running ? .95 : move==='tell' ? .25 : 0) * (.35+.65*f.stamina);
  f.sway += (desiredSway-f.sway) * (1-Math.exp(-dt*4));
  if (holding) {
    f.tension += dt * (.075 + difficulty*.055) * power * pull * (1-gear.line*.15);
    const sweet = f.tension>=.22 && f.tension<=.72;
    const reelEfficiency = tutorial ? 1 : (running ? .48 : recovering ? 1.24 : 1) * (.86+.42*(1-f.stamina)) * (sweet ? 1.12 : .9);
    f.progress += dt * (.085+gear.rod*.019)/difficulty * reelEfficiency;
    f.stamina -= dt * (tutorial ? .055 : (.042 + (sweet ? .025 : 0) + (recovering ? .025 : 0))*p.drain);
    f.slackTime = 0;
    if (f.tension<.85) f.security += dt*.055;
  } else {
    f.tension -= dt * (.30+gear.line*.035) * (running ? .72 : 1);
    if (!tutorial && running) {
      // Let a running fish spend energy instead of fighting its strongest pull.
      f.stamina -= dt*.11*p.drain;
    } else if (!tutorial && move==='cruise') {
      f.stamina += dt*.009;
    }
    if (!tutorial && f.tension<=.10 && move!=='run' && move!=='tell') {
      f.slackTime += dt;
      if (f.slackTime > p.slack + gear.line*.15) {
        f.clean = false;
        f.security -= dt*.22;
        f.progress -= dt*.036;
      }
    } else {
      f.slackTime = 0;
    }
  }
  f.stamina = clamp(f.stamina);
  f.security = clamp(f.security);
  f.tension = clamp(f.tension,.04,1);
  f.progress = clamp(f.progress);
  if (f.tension >= .94) {
    f.clean = false;
    f.strain += dt;
  } else if (f.tension < .88) {
    f.strain = Math.max(0,f.strain-dt*2.5);
  }
  if (f.strain >= .58 + gear.line*.13) f.outcome = 'tension';
  else if (f.security<=0) f.outcome = 'slack';
  else if (f.progress>=1) f.outcome = 'land';
}

/** Integrate move boundaries without discarding the remainder of a frame. */
export function stepFight(f, dt, holding) {
  const events = [];
  let left = dt;
  while (left > 1e-9 && !f.outcome) {
    const step = Math.min(left, f.remaining);
    advance(f,step,holding);
    left -= step;
    f.remaining -= step;
    if (f.remaining<=1e-9 && !f.outcome) nextMove(f,events);
  }
  return events;
}

export function fightSnapshot(f) {
  return {
    style:f.profile.label, tutorial:f.tutorial, move:f.move, stamina:f.stamina,
    hookRating:f.rating, strain:clamp(f.strain/(.58+f.gear.line*.13)),
    slackRisk:1-f.security, slackWarning:!f.tutorial && f.slackTime > f.profile.slack*.7,
    pull:f.pull, sway:f.sway, clean:f.clean,
  };
}

export function fightMessage(f, holding) {
  if (f.tension>=.94) return 'Line at its limit — release now!';
  if (f.tension>.76) return 'Ease off. Let the line breathe.';
  if (!f.tutorial && f.slackTime>f.profile.slack*.7) return 'Too much slack — reel to secure the hook.';
  if (f.move==='tell') return 'A run is coming. Be ready to release.';
  if (f.move==='run') return 'Let it run. The fish is spending energy.';
  if (f.move==='recover') return 'It’s tiring. Reel while the water is calm.';
  return holding ? 'Keep a steady pull.' : 'Hold to reel; release when tension rises.';
}
