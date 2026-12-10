/** Stillwater's deterministic fishing simulation. No rendering or browser dependency. */
import { castZone, habitatWeight, hookRating, createFight, stepFight, fightSnapshot, fightMessage } from './fight.js';
import { getRig, isRig, rigWeight, createPresentation, advancePresentation, twitchPresentation, presentationSnapshot } from './angling.js';
import { normalizeFieldwork, recordFieldCatch } from './fieldwork.js';
import { phaseStep, samePhase } from './fishing-rules.js';
export const SAVE_KEY = 'stillwater.save.v1';
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const PERIODS = ['dawn', 'day', 'dusk', 'night'];
const ALL = SEASONS;
const ANYTIME = PERIODS;

export const SPOTS = Object.freeze([
  Object.freeze({ id: 'willow', name: 'Willow Pier', subtitle: 'A familiar place to begin.', unlock: 0, description: 'Sun-warmed shallows, reeds, and the occasional surprise.' }),
  Object.freeze({ id: 'pines', name: 'Pinehaven', subtitle: 'Where the forest meets the water.', unlock: 5, description: 'Cool, clear water shelters trout beneath the pines.' }),
  Object.freeze({ id: 'moonfall', name: 'Moonfall Cove', subtitle: 'A secret worth staying up for.', unlock: 12, description: 'Deep water, quiet stars, and the lake’s rarest residents.' }),
]);

function species(id, name, rarity, color, accent, weight, length, seasons, periods, spots, lore) {
  return Object.freeze({ id, name, rarity, color, accent, weight: Object.freeze(weight), length: Object.freeze(length), seasons: Object.freeze([...seasons]), periods: Object.freeze([...periods]), spots: Object.freeze(spots), lore });
}

export const FISH = Object.freeze([
  species('reed-minnow', 'Reed Minnow', 'common', '#a5c8ab', '#e4e6b0', [.08, .32], [8, 16], ALL, ANYTIME, ['willow', 'pines', 'moonfall'], 'A tiny flash of silver between the reeds. Every adventure starts somewhere.'),
  species('yellow-perch', 'Yellow Perch', 'common', '#d7ad53', '#617c46', [.25, 1.15], [16, 34], ALL, ['dawn', 'day', 'dusk'], ['willow', 'pines'], 'Always curious. Often hungry. A very good friend to a patient angler.'),
  species('bluegill', 'Bluegill', 'common', '#6fadae', '#e6ba69', [.18, .75], [12, 27], ['spring', 'summer', 'autumn'], ANYTIME, ['willow'], 'Its blue cheeks catch the light like a little piece of the sky.'),
  species('silver-bream', 'Silver Bream', 'common', '#b4c7cb', '#e9d7b7', [.35, 1.8], [18, 38], ALL, ANYTIME, ['willow', 'pines', 'moonfall'], 'Moves through the lake in unhurried silver clouds.'),
  species('brook-trout', 'Brook Trout', 'uncommon', '#6e9d8a', '#d68a78', [.4, 2.1], [20, 44], ['spring', 'autumn', 'winter'], ['dawn', 'day', 'dusk'], ['pines', 'moonfall'], 'Cool water and quiet mornings are its favorite things, too.'),
  species('rainbow-trout', 'Rainbow Trout', 'uncommon', '#8aafbc', '#d99b9f', [.55, 2.7], [23, 51], ['spring', 'summer', 'autumn'], ANYTIME, ['willow', 'pines'], 'A soft pink ribbon runs along its side, like the last light of sunset.'),
  species('mirror-carp', 'Mirror Carp', 'uncommon', '#b99357', '#e7c88c', [1.2, 5.6], [32, 67], ['spring', 'summer', 'autumn'], ANYTIME, ['willow', 'moonfall'], 'An old soul with polished scales and absolutely nowhere to be.'),
  species('smallmouth-bass', 'Smallmouth Bass', 'uncommon', '#8c9d58', '#d2c77c', [.65, 3.2], [25, 49], ['summer', 'autumn'], ['dawn', 'day', 'dusk'], ['willow', 'pines'], 'A spirited little resident of the rocky shallows.'),
  species('lake-whitefish', 'Lake Whitefish', 'common', '#b9d5d4', '#819da7', [.5, 2.4], [23, 47], ['autumn', 'winter', 'spring'], ANYTIME, ['pines', 'moonfall'], 'Pale as winter sunlight, with a fondness for the lake’s quieter corners.'),
  species('golden-tench', 'Golden Tench', 'rare', '#d7ae4b', '#f4db88', [1.1, 4.8], [31, 62], ['spring', 'summer'], ['dawn', 'dusk'], ['willow', 'pines'], 'They say a glimpse of its golden scales brings a week of good weather.'),
  species('petal-koi', 'Petal Koi', 'rare', '#e3a2a1', '#f3e5cc', [1.3, 4.3], [29, 59], ['spring'], ANYTIME, ['willow', 'moonfall'], 'Soft blossoms seem to drift across its scales. Spring, made into a fish.'),
  species('ember-salmon', 'Ember Salmon', 'rare', '#ce7c57', '#e5ba84', [1.6, 5.8], [38, 76], ['autumn'], ['dawn', 'day', 'dusk'], ['pines', 'moonfall'], 'Returns with the red leaves, carrying the colors of the whole forest.'),
  species('arctic-char', 'Arctic Char', 'uncommon', '#91b9bd', '#e8a48b', [.7, 3.5], [26, 55], ['winter'], ANYTIME, ['pines', 'moonfall'], 'The colder the morning, the brighter its little copper belly.'),
  species('starlight-dace', 'Starlight Dace', 'uncommon', '#8fa8d7', '#d9e6f3', [.2, .9], [14, 28], ALL, ['dusk', 'night'], ['willow', 'pines', 'moonfall'], 'Look closely. Those little specks could almost be constellations.'),
  species('moon-jellyfin', 'Moon Jellyfin', 'rare', '#a9b2e4', '#eee0fa', [.5, 2.2], [21, 45], ['summer', 'autumn', 'winter'], ['night'], ['moonfall'], 'A shy, luminous creature that only swims beneath an open night sky.'),
  species('ghost-koi', 'Ghost Koi', 'rare', '#d7ded5', '#a5d9ca', [1.8, 6.4], [36, 72], ['autumn', 'winter'], ['dusk', 'night'], ['willow', 'moonfall'], 'A white shape below the surface. A ripple. Then nothing at all.'),
  species('sunscale-pike', 'Sunscale Pike', 'rare', '#b6b25b', '#f1da87', [2.1, 7.2], [47, 91], ['summer'], ['dawn', 'day'], ['pines', 'moonfall'], 'It keeps a little of the longest day tucked beneath every scale.'),
  species('aurora-trout', 'Aurora Trout', 'legendary', '#70d9c4', '#b6a1ed', [1.5, 4.9], [34, 66], ['winter', 'spring'], ['night'], ['pines', 'moonfall'], 'Green and violet shimmer down its sides. The northern lights have come to visit.'),
  species('crystal-sturgeon', 'Crystal Sturgeon', 'legendary', '#b9d9d5', '#d8ebf3', [4.5, 12.8], [70, 124], ALL, ['dawn', 'dusk', 'night'], ['moonfall'], 'Older than the pier, perhaps older than the pines. A rare, gentle giant.'),
  species('heart-of-the-lake', 'Heart of the Lake', 'legendary', '#e8c271', '#91d6c1', [6.2, 15.4], [82, 145], ALL, ANYTIME, ['moonfall'], 'Some stories are best told with a full journal and a very quiet smile.'),
]);

export const UPGRADES = Object.freeze([
  Object.freeze({ id: 'rod', name: 'Cedar Rod', description: 'A little more strength. A little less effort.', effect: 'Reel fish in faster', costs: Object.freeze([35, 90, 180]), maxLevel: 3, levels: Object.freeze(['Birch', 'Cedar', 'Willow', 'Heartwood']) }),
  Object.freeze({ id: 'line', name: 'Silk Line', description: 'A softer touch when a fish makes a dash.', effect: 'Tension builds more slowly', costs: Object.freeze([30, 80, 165]), maxLevel: 3, levels: Object.freeze(['Cotton', 'Silk', 'Braided', 'Moonthread']) }),
  Object.freeze({ id: 'lure', name: 'Lucky Lure', description: 'For the curious fish you haven’t met yet.', effect: 'More unusual fish, shorter waits', costs: Object.freeze([45, 110, 210]), maxLevel: 3, levels: Object.freeze(['Feather', 'Copper', 'Pearl', 'Starlight']) }),
]);

const RARITY_WEIGHT = { common: 1, uncommon: .5, rare: .12, legendary: .025 };
const RARITY_REWARD = { common: 9, uncommon: 17, rare: 33, legendary: 70 };
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const integer = (v, fallback = 0, max = 1000000) => typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, max) : fallback;
const round = (n, places = 2) => Number(n.toFixed(places));

export function describePeriod(period) {
  return { dawn: 'Early light', day: 'Sunlit hours', dusk: 'Golden hour', night: 'Under the stars' }[period] || 'Sunlit hours';
}

export function availableFish({ season = 'summer', period = 'day', spot = 'willow' } = {}) {
  return FISH.filter(fish => fish.seasons.includes(season) && fish.periods.includes(period) && fish.spots.includes(spot));
}

/** The same weighted candidate pool drives selection and the field forecast.
 * Forecasting never consumes a random number or reveals undiscovered species
 * in the UI. It describes the next cast, not a fish already on the line. */
function weightedFish({season='summer',period='day',spot='willow',totalCatches=0,gear={},collection={},zone=null,rig='float'}={}) {
  let candidates=availableFish({season,period,spot});
  if(totalCatches<2) candidates=candidates.filter(item=>item.rarity==='common');
  if(!candidates.length) candidates=[FISH[0]];
  const activeRig=getRig(totalCatches<2?'float':rig).id;
  return candidates.map(fish=>{
    const rarityBonus=fish.rarity==='common'?1:1+integer(gear.lure,0,3)*.42;
    const discoveryBonus=collection[fish.id]?1:1.16;
    const habitat=totalCatches<2?1:habitatWeight(fish.id,zone);
    return {fish,weight:RARITY_WEIGHT[fish.rarity]*rarityBonus*discoveryBonus*habitat*rigWeight(fish.id,activeRig),discovered:Boolean(collection[fish.id])};
  });
}

export function fishingForecast(options={}) {
  const pool=weightedFish(options);
  const total=pool.reduce((sum,item)=>sum+item.weight,0);
  const entries=pool.map(({fish,weight,discovered})=>({fish,discovered,probability:weight/total}));
  const unknownCount=entries.filter(item=>!item.discovered).length;
  const unknownChance=unknownCount===entries.length?1:
    clamp(entries.reduce((sum,item)=>sum+(item.discovered?0:item.probability),0),0,1);
  return {entries,unknownCount,unknownChance};
}

/** Compare legal tackle and time/season choices at the current location.
 * Ties favor fewer changes; a recommendation never changes player settings. */
export function discoveryPlan(options={},ranges=[]) {
  const season=SEASONS.includes(options.season)?options.season:'summer';
  const period=PERIODS.includes(options.period)?options.period:'day';
  const rig=options.totalCatches>=2&&isRig(options.rig)?options.rig:'float';
  const zone=['near','mid','far'].includes(options.zone)?options.zone:null;
  // A manually aimed cast may not have a corresponding range preset.
  // Keeping that aim is legal; switching to an unavailable preset is not.
  const zones=[...new Set([zone,...ranges.filter(zone=>['near','mid','far'].includes(zone))])];
  const current={...options,season,period,rig,zone};
  let best={season,period,rig,zone,chance:fishingForecast(current).unknownChance,changes:0};
  for(const s of SEASONS) for(const p of PERIODS)
    for(const r of (options.totalCatches>=2?['float','spinner','bottom']:['float']))
      for(const z of zones) {
        const chance=fishingForecast({...current,season:s,period:p,rig:r,zone:z}).unknownChance;
        const changes=Number(s!==season)+Number(p!==period)+Number(r!==rig)+Number(z!==zone);
        if(chance>best.chance+1e-10 || (Math.abs(chance-best.chance)<1e-10&&changes<best.changes))
          best={season:s,period:p,rig:r,zone:z,chance,changes};
      }
  return best;
}

/** Probability of encountering a known species, from the actual cast pool.
 * Tracking is purely advisory: it never changes the weights or consumes RNG. */
export function speciesChance(options={},fishId=options.targetFishId) {
  if(!FISH.some(fish=>fish.id===fishId)||!(options.collection?.[fishId]?.count>0))return 0;
  return fishingForecast(options).entries.find(entry=>entry.fish.id===fishId)?.probability??0;
}

/** Find the best repeat-catch conditions across unlocked, reachable water.
 * rangesBySpot contains terrain-validated presets; the current manual aim
 * remains legal even if it is not among those presets. Unknown fish are hidden. */
export function speciesPlan(options={},rangesBySpot={},fishId=options.targetFishId) {
  const fish=FISH.find(item=>item.id===fishId);
  if(!fish||!(options.collection?.[fishId]?.count>0))return null;
  const totalCatches=integer(options.totalCatches);
  const unlocked=SPOTS.filter(item=>item.unlock<=totalCatches);
  const spot=unlocked.some(item=>item.id===options.spot)?options.spot:'willow';
  const season=SEASONS.includes(options.season)?options.season:'summer';
  const period=PERIODS.includes(options.period)?options.period:'day';
  const rig=totalCatches>=2&&isRig(options.rig)?options.rig:'float';
  const zone=['near','mid','far'].includes(options.zone)?options.zone:null;
  const current={...options,totalCatches,spot,season,period,rig,zone};
  let best={spot,season,period,rig,zone,chance:speciesChance(current,fishId),changes:0};
  // Search the current spot first, then others; ties favor fewer changes.
  const spots=[spot,...unlocked.map(item=>item.id).filter(id=>id!==spot)];
  for(const location of spots) {
    if(!fish.spots.includes(location))continue;
    const available=Array.isArray(rangesBySpot?.[location])?rangesBySpot[location].filter(id=>['near','mid','far'].includes(id)):[];
    const zones=[...new Set(location===spot?[zone,...available]:available)];
    for(const s of fish.seasons) for(const p of fish.periods)
      for(const r of (totalCatches>=2?['float','spinner','bottom']:['float']))
        for(const z of zones) {
          const chance=speciesChance({...current,spot:location,season:s,period:p,rig:r,zone:z},fishId);
          const changes=Number(location!==spot)+Number(s!==season)+Number(p!==period)+Number(r!==rig)+Number(z!==zone);
          if(chance>best.chance+1e-10||(Math.abs(chance-best.chance)<1e-10&&changes<best.changes))
            best={spot:location,season:s,period:p,rig:r,zone:z,chance,changes};
        }
  }
  return best;
}

function browserStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function blankSave() {
  return { version: 1, coins: 0, totalCatches: 0, released: 0, streak: 0, bestStreak: 0, collection: {}, gear: { rod: 0, line: 0, lure: 0 }, spot: 'willow', rig: 'float', targetFishId: null, fieldwork: normalizeFieldwork(null,FISH) };
}

function validatedSave(value) {
  const clean = blankSave();
  if (!value || typeof value !== 'object' || value.version !== 1) return clean;
  clean.coins = integer(value.coins, 0, 1000000000);
  clean.totalCatches = integer(value.totalCatches);
  if (clean.totalCatches >= 2 && isRig(value.rig)) clean.rig = value.rig;
  clean.released = integer(value.released, 0, clean.totalCatches);
  clean.streak = integer(value.streak, 0, clean.totalCatches);
  clean.bestStreak = Math.max(clean.streak, integer(value.bestStreak, 0, clean.totalCatches));
  for (const key of ['rod', 'line', 'lure']) clean.gear[key] = integer(value.gear?.[key], 0, 3);
  for (const fish of FISH) {
    const item = value.collection?.[fish.id];
    if (!item || typeof item !== 'object') continue;
    const count = integer(item.count);
    if (!count) continue;
    clean.collection[fish.id] = {
      fishId: fish.id, count,
      bestWeight: typeof item.bestWeight === 'number' && Number.isFinite(item.bestWeight) ? clamp(item.bestWeight, fish.weight[0], fish.weight[1]) : fish.weight[0],
      bestLength: typeof item.bestLength === 'number' && Number.isFinite(item.bestLength) ? clamp(item.bestLength, fish.length[0], fish.length[1]) : fish.length[0],
      firstCaught: typeof item.firstCaught === 'string' ? item.firstCaught.slice(0, 32) : '',
      lastCaught: typeof item.lastCaught === 'string' ? item.lastCaught.slice(0, 32) : '',
    };
  }
  if (FISH.some(fish => fish.id === value.targetFishId && clean.collection[fish.id])) clean.targetFishId = value.targetFishId;
  clean.fieldwork = normalizeFieldwork(value.fieldwork,FISH);
  if (SPOTS.some(spot => spot.id === value.spot && spot.unlock <= clean.totalCatches)) clean.spot = value.spot;
  return clean;
}

export function createFishingGame({ onEvent = () => {}, random = Math.random, storage = browserStorage() } = {}) {
  let saved = blankSave();
  let persistenceAvailable = Boolean(storage);
  let raw;
  try { raw = storage?.getItem(SAVE_KEY); }
  catch {
    // A blocked read may conceal an existing journal. Keep this visit in
    // memory so its first catch cannot replace the previous save.
    persistenceAvailable = false;
    storage = null;
  }
  if (raw) {
    try { saved = validatedSave(JSON.parse(raw)); }
    catch { /* A malformed save starts a fresh journal. */ }
  }

  let phase = 'idle';
  let phaseRevision = 0;
  let updating = false;
  let phaseTime = 0;
  let tension = 0;
  let progress = 0;
  let holding = false;
  let fish = null;
  let catchResult = null;
  let season = 'summer';
  let period = 'day';
  let waitDuration = 4;
  let biteDuration = 4.6;
  let nibbleCount = 0;
  let nibbleAge = 0;
  let activeRig = getRig('float');
  let presentation = null;
  let rush = false;
  let fight = null;
  let size = 0;
  let zone = null;
  let castDistance;
  let castContext = null;
  let escapeReason = null;
  let lastMessage = 'A little time, a little patience.';

  const emit = (type, data = {}) => onEvent({ type, ...data });
  const rnd = () => clamp(Number(random()) || 0, 0, .999999999);
  const save = () => {
    if (!storage) return;
    try { storage.setItem(SAVE_KEY, JSON.stringify(saved)); persistenceAvailable = true; }
    catch { persistenceAvailable = false; }
  };
  const transition = event => {
    const next = phaseStep(phase, event);
    if (next === null) throw new Error(`Illegal fishing transition: ${phase} / ${event}`);
    phase = next;
    phaseRevision += 1;
    phaseTime = 0;
  };
  // Callbacks may cancel, recast, or resolve synchronously. A phase name alone
  // cannot distinguish an old encounter from a new one in the same phase.
  const currentPhase = revision => samePhase(revision, phaseRevision);
  const copyReceipt = receipt => ({
    ...receipt, unlocked: [...receipt.unlocked], fieldworkCompleted: [...receipt.fieldworkCompleted],
  });

  function selectFish() {
    const pool=weightedFish({season,period,spot:saved.spot,totalCatches:saved.totalCatches,gear:saved.gear,
      collection:saved.collection,zone,rig:activeRig.id});
    let pick=rnd()*pool.reduce((sum,item)=>sum+item.weight,0);
    for(const item of pool) {
      pick-=item.weight;
      if(pick<=0) return item.fish;
    }
    return pool[pool.length-1].fish;
  }

  function cast(options = {}) {
    if (phase !== 'idle' && phase !== 'escaped') return false;
    tension = 0;
    progress = 0;
    holding = false;
    catchResult = null;
    fight = null;
    escapeReason = null;
    castDistance=Number.isFinite(options?.distance)?options.distance:undefined;
    zone = castZone(castDistance);
    activeRig = getRig(saved.totalCatches < 2 ? 'float' : saved.rig);
    castContext = { season, period, spot: saved.spot, targetFishId: saved.targetFishId };
    fish = selectFish();
    waitDuration = (saved.totalCatches === 0 ? 2.8 : 3.4 + rnd() * 3.6) * (1 - saved.gear.lure * .065) * activeRig.wait;
    biteDuration = (saved.totalCatches < 3 ? 5.2 : 4.6) * activeRig.bite;
    presentation = createPresentation(activeRig.id,waitDuration);
    nibbleCount = 0;
    nibbleAge = 0;
    // A fish's size is fixed before the fight and affects its strength.
    size = (rnd() + rnd()) / 2;
    rush = false;
    lastMessage = 'A small cast. A quiet moment.';
    transition('cast');
    emit('cast', { spot: saved.spot, zone, rig:activeRig.id });
    return true;
  }

  function hook(held = true) {
    if (phase !== 'bite') return false;
    const rating = hookRating(phaseTime, biteDuration);
    fight = createFight({ fish, size, gear: saved.gear, catches: saved.totalCatches, rating, random: rnd, distance:castDistance });
    tension = fight.tension;
    progress = fight.progress;
    holding = held;
    lastMessage = rating === 'clean' ? 'Clean hook. Keep a steady pull.' : 'Fish on. Keep a steady pull.';
    transition('hook');
    emit('hook', { fish, rating });
    return true;
  }

  function escape(reason) {
    holding = false;
    rush = false;
    saved.streak = 0;
    escapeReason = reason;
    lastMessage = ({ tension:'The line gave way. Release sooner on the next run.', slack:'The hook slipped free. Keep a little tension next time.', missed:'The bite passed. Watch the float for the next one.', cancelled:'The fish swam free. Ready when you are.' })[reason];
    transition('escape');
    save();
    emit('escape', { reason, fish });
  }

  const hookedLength=()=>fish?round(fish.length[0]+size*(fish.length[1]-fish.length[0]),1):null;

  function land() {
    if (phase !== 'reeling' || !fish) return;
    holding = false;
    rush = false;
    const weight = round(fish.weight[0] + size * (fish.weight[1] - fish.weight[0]));
    const length = hookedLength();
    const record = saved.collection[fish.id];
    const newSpecies = !record;
    const personalBest = !record || weight > record.bestWeight;
    const discoveryBonus = newSpecies ? 5 : 0;
    const streakBonus = Math.min(6, Math.floor((saved.streak + 1) / 3));
    const skillBonus = (fight?.rating === 'clean' ? 2 : 0) + (fight?.clean && !fight.tutorial ? 2 : 0);
    const work=recordFieldCatch(saved.fieldwork,{
      ...castContext,fishId:fish.id,rarity:fish.rarity,weight,length,rig:activeRig.id,zone,
      lureWorked:presentation?.used??false,hookRating:fight?.rating,cleanFight:fight?.clean??false,experienced:!fight?.tutorial,
    },FISH);
    saved.fieldwork=work.fieldwork;
    const reward = RARITY_REWARD[fish.rarity] + Math.round(size * 6) + discoveryBonus + streakBonus + skillBonus + work.bonus;
    const now = new Date().toISOString();
    const unlockedBefore = SPOTS.filter(spot => spot.unlock <= saved.totalCatches).map(spot => spot.id);
    saved.totalCatches += 1;
    saved.streak += 1;
    saved.bestStreak = Math.max(saved.bestStreak, saved.streak);
    saved.coins += reward;
    saved.collection[fish.id] = {
      fishId: fish.id,
      count: (record?.count || 0) + 1,
      bestWeight: Math.max(weight, record?.bestWeight || 0),
      bestLength: Math.max(length, record?.bestLength || 0),
      firstCaught: record?.firstCaught || now,
      lastCaught: now,
    };
    const unlocked = SPOTS.filter(spot => spot.unlock <= saved.totalCatches && !unlockedBefore.includes(spot.id));
    catchResult = { fish, id: fish.id, name: fish.name, color: fish.color, rarity: fish.rarity, weight, length, newSpecies, personalBest, reward, discoveryBonus, streakBonus, skillBonus, expeditionBonus:work.bonus, fieldworkCompleted:work.completed.map(goal=>goal.title), ...castContext, targetMatched:castContext.targetFishId===fish.id, rig:activeRig.id, castZone:zone, lureWorked:presentation?.used??false, hookRating: fight?.rating, cleanFight: fight?.clean ?? false, unlocked: unlocked.map(spot => spot.id), resolved: false };
    progress = 1;
    lastMessage = newSpecies ? 'A new page for your field journal.' : personalBest ? 'Your biggest one yet. What a lovely surprise.' : 'One more little story from the lake.';
    transition('land');
    save(); // Landed fish and rewards survive refresh while the result is open.
    // Snapshot the committed transaction before any listener can mutate state.
    const receipt = copyReceipt(catchResult);
    const landedBalance = saved.coins;
    emit('catch', { ...copyReceipt(receipt), result: copyReceipt(receipt) });
    emit('reward', { amount: reward, coins: landedBalance });
    for (const spot of unlocked) emit('unlock', { spot });
    if(work.completed.length) emit('fieldwork',{completed:work.completed,bonus:work.bonus});
  }

  function resolveCatch(released) {
    if (phase !== 'caught' || !catchResult || catchResult.resolved) return false;
    catchResult.resolved = true;
    catchResult.released = released;
    if (released) saved.released += 1;
    const result = copyReceipt(catchResult);
    lastMessage = released ? 'Back to the lake. The memory is yours to keep.' : 'Safely in your journal. Ready for one more?';
    fish = null;
    fight = null;
    tension = 0;
    progress = 0;
    transition(released ? 'release' : 'keep');
    save();
    emit(released ? 'release' : 'keep', { result });
    return true;
  }

  function message() {
    if (phase === 'waiting') return nibbleCount > 0 ? 'A little ripple. Something is curious…' : 'Breathe. Watch the ripples.';
    if (phase === 'bite') return 'A bite! Give your line a gentle pull.';
    if (phase === 'reeling' && fight) return fightMessage(fight, holding);
    return lastMessage;
  }

  const api = {
    action(options) {
      if (phase === 'idle' || phase === 'escaped') return cast(options);
      if (phase === 'waiting') {
        const result=twitchPresentation(presentation);
        if (!result) return false;
        emit('lure',{result});
        return true;
      }
      // A click arrives after pointerup; commit the released input before
      // notifying listeners. A listener may then deliberately change it.
      if (phase === 'bite') return hook(false);
      // A one-shot click must never latch the reel on. Holds use setReeling.
      if (phase === 'reeling') return false;
      return false;
    },
    cast,
    setTargetFish(id) {
      if (!['idle','escaped'].includes(phase)) return false;
      if (id!==null&&!FISH.some(fish=>fish.id===id&&saved.collection[fish.id])) return false;
      if (saved.targetFishId===id) return true;
      saved.targetFishId=id;
      save();
      return true;
    },
    setRig(id) {
      if (!isRig(id) || saved.totalCatches<2 || !['idle','escaped'].includes(phase)) return false;
      if (saved.rig===id) return true;
      saved.rig=id;
      save();
      emit('rig',{rig:id});
      return true;
    },
    cancelCast() {
      if (phase === 'reeling' || phase === 'bite') { escape('cancelled'); return true; }
      if (phase !== 'casting' && phase !== 'waiting') return false;
      fish = null; fight = null; holding = false; rush = false;
      tension = 0; progress = 0; nibbleCount = 0;
      transition('cancel');
      lastMessage = 'Line retrieved. Try another cast.';
      emit('cancel');
      return true;
    },
    setReeling(value) {
      if (value && phase === 'bite') return hook();
      holding = phase === 'reeling' && Boolean(value);
      return phase === 'reeling';
    },
    update(delta) {
      if (updating || typeof delta !== 'number' || !Number.isFinite(delta) || delta <= 0) return;
      // A callback can issue commands but cannot integrate a second frame
      // inside this frame. Always release the guard, including on exceptions.
      updating = true;
      try {
        const revision = phaseRevision;
        // A background-tab pause advances by at most 100 ms, never losing a fish.
        const dt = Math.min(delta, .1);
        phaseTime += dt;
        if (phase === 'casting' && phaseTime >= 1.05) {
          transition('splash');
          emit('splash', { spot: saved.spot });
        } else if (phase === 'waiting') {
          advancePresentation(presentation,dt);
          nibbleAge+=dt;
          if (nibbleCount === 0 && presentation.elapsed >= waitDuration * .52) {
            nibbleCount = 1; nibbleAge = 0; emit('nibble', { strength: .4 });
            if (!currentPhase(revision)) return;
          }
          if (nibbleCount === 1 && presentation.elapsed >= waitDuration * .82) {
            nibbleCount = 2; nibbleAge = 0; emit('nibble', { strength: .7 });
            if (!currentPhase(revision)) return;
          }
          if (presentation.elapsed >= waitDuration) { transition('bite'); emit('bite'); }
        } else if (phase === 'bite' && phaseTime >= biteDuration) {
          escape('missed');
        } else if (phase === 'reeling') {
          const details=[];
          stepFight(fight, dt, holding, details);
          tension = fight.tension;
          progress = fight.progress;
          rush = fight.move === 'run';
          for (const {type,...data} of details) {
            emit(type,data);
            // Event listeners may cancel the current encounter synchronously.
            if (!currentPhase(revision)) return;
          }
          if (fight.outcome === 'land') land();
          else if (fight.outcome) escape(fight.outcome);
        } else if (phase === 'escaped' && phaseTime >= 3.2) {
          fish = null;
          fight = null;
          tension = 0;
          progress = 0;
          transition('expire');
        }
      } finally {
        updating = false;
      }
    },
    setEnvironment(value = {}) {
      if (SEASONS.includes(value.season)) season = value.season;
      if (PERIODS.includes(value.period)) period = value.period;
      if (value.spot && value.spot !== saved.spot) api.setSpot(value.spot);
    },
    setSpot(id) {
      const next = SPOTS.find(spot => spot.id === id);
      if (!next || next.unlock > saved.totalCatches) return false;
      if (phase !== 'idle' && phase !== 'escaped') return false;
      if (saved.spot === id) return true;
      saved.spot = id;
      fish = null;
      fight = null;
      zone = null;
      holding = false;
      tension = 0;
      progress = 0;
      transition('spot');
      lastMessage = `A quiet moment at ${next.name}.`;
      save();
      emit('spot', { spot: id, location: next });
      return true;
    },
    purchase(id) {
      const upgrade = UPGRADES.find(item => item.id === id);
      if (!upgrade || !['idle', 'escaped', 'caught'].includes(phase)) return false;
      const level = saved.gear[id];
      const cost = upgrade.costs[level];
      if (level >= upgrade.maxLevel || cost === undefined || saved.coins < cost) return false;
      saved.coins -= cost;
      saved.gear[id] += 1;
      save();
      emit('upgrade', { id, level: saved.gear[id], cost, name: upgrade.levels[saved.gear[id]] });
      return true;
    },
    getUpgradeCost(id) {
      const upgrade = UPGRADES.find(item => item.id === id);
      return upgrade?.costs[saved.gear[id]] ?? null;
    },
    keepCatch: () => resolveCatch(false),
    releaseCatch: () => resolveCatch(true),
    getState() {
      return {
        phase, phaseTime, tension, progress, holding, fish,
        fishLength:phase==='reeling'||phase==='caught'?hookedLength():null,
        catchResult: catchResult ? copyReceipt(catchResult) : null,
        coins: saved.coins, totalCatches: saved.totalCatches, released: saved.released,
        collection: Object.fromEntries(Object.entries(saved.collection).map(([id, item]) => [id, { ...item }])),
        fieldwork:saved.fieldwork,
        gear: { ...saved.gear }, streak: saved.streak, bestStreak: saved.bestStreak,
        season, period, spot: saved.spot, message: message(),
        unlockedSpots: SPOTS.filter(item => item.unlock <= saved.totalCatches).map(item => item.id),
        speciesCount: Object.keys(saved.collection).length,
        level: 1 + Math.floor(saved.totalCatches / 5),
        rush, castZone: zone, escapeReason,
        fight: phase === 'reeling' && fight ? fightSnapshot(fight) : null,
        biteRemaining: phase === 'bite' ? Math.max(0, biteDuration - phaseTime) : 0,
        biteDuration, waitDuration, nibbleCount, nibbleAge, persistenceAvailable,
        targetFishId:saved.targetFishId,
        rig:saved.rig, rigUnlocked:saved.totalCatches>=2, activeRig:activeRig.id,
        presentation:phase==='waiting'?presentationSnapshot(presentation):null,
      };
    },
  };
  return api;
}
