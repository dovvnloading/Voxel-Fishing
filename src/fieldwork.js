/** Optional, one-time field expeditions and a bounded catch log.
 * Nothing here depends on wall-clock schedules, rendering or browser storage.
 * Catch progress and bonus tokens are committed with the landed fish. */
const SEASONS = ['spring','summer','autumn','winter'];
const PERIODS = ['dawn','day','dusk','night'];
const SPOTS = ['willow','pines','moonfall'];
const RIGS = ['float','spinner','bottom'];
const ZONES = ['near','mid','far'];
const LOG_LIMIT = 12;
const count = (id, title, description, target, reward, matches) =>
  Object.freeze({id,title,description,target,reward,matches});
const unique = (id, title, description, target, reward, key, values, matches = () => true) =>
  Object.freeze({id,title,description,target,reward,key,values,matches});

const GOALS = Object.freeze([
  count('pier-regular','Pier regular','Land 3 fish at Willow Pier.',3,12,c=>c.spot==='willow'),
  count('first-light','First light','Land 3 fish at dawn.',3,15,c=>c.period==='dawn'),
  count('night-watch','Night watch','Land 3 fish after dark.',3,18,c=>c.period==='night'),
  unique('casting-study','Casting study','Land a fish at each of the three cast ranges.',3,18,'zone',ZONES),
  unique('tackle-study','Tackle study','Land a fish with each of the three rigs.',3,20,'rig',RIGS),
  count('spinner-study','The little flick','Land 2 fish after a well-timed spinner twitch.',2,16,c=>c.rig==='spinner'&&c.lureWorked),
  count('steady-hands','Steady hands','Land 3 fish with a clean hook and controlled fight, after the tutorial.',3,24,c=>c.experienced&&c.hookRating==='clean'&&c.cleanFight),
  unique('four-seasons','Four seasons','Land a fish in each season.',4,30,'season',SEASONS),
  unique('pinehaven','Pinehaven survey','Land 3 different species at Pinehaven.',3,24,'fishId',null,c=>c.spot==='pines'),
  unique('moonfall','Moonfall survey','Record 4 different species on new casts at Moonfall Cove.',4,36,'fishId',null,c=>c.spot==='moonfall'),
  unique('across-lake','Across the lake','Land a fish at all three fishing spots.',3,30,'spot',SPOTS),
  unique('rare-finds','Rare finds','Land 2 different rare or legendary species.',2,35,'fishId',null,c=>['rare','legendary'].includes(c.rarity)),
  unique('living-journal','Living journal','Land 10 different species on new casts.',10,45,'fishId',null),
]);

const bounded = (n,max) => Number.isFinite(n)?Math.min(max,Math.max(0,Math.floor(n))):0;
const valid = (list,value) => list.includes(value);
const freeze = (progress,recent) => Object.freeze({progress:Object.freeze(progress),recent:Object.freeze(recent)});
const clamp = (n,[min,max])=>Math.min(max,Math.max(min,n));
function cleanEntry(entry,fishById) {
  if (!entry || typeof entry!=='object') return null;
  const fish=fishById.get(entry.fishId);
  if (!fish || !valid(SPOTS,entry.spot) || !valid(SEASONS,entry.season) ||
      !valid(PERIODS,entry.period) || !valid(RIGS,entry.rig) ||
      !Number.isFinite(entry.weight) || !Number.isFinite(entry.length)) return null;
  if (!fish.spots.includes(entry.spot) || !fish.seasons.includes(entry.season) || !fish.periods.includes(entry.period)) return null;
  return Object.freeze({
    fishId:fish.id,spot:entry.spot,season:entry.season,period:entry.period,rig:entry.rig,
    zone:valid(ZONES,entry.zone)?entry.zone:null,weight:clamp(entry.weight,fish.weight),length:clamp(entry.length,fish.length),
  });
}

/** Version 1 journals predate fieldwork. Missing data starts empty; unknown IDs,
 * invalid values, oversized logs and duplicate unique progress are discarded. */
export function normalizeFieldwork(value,fishCatalog) {
  const fishById=new Map(fishCatalog.map(fish=>[fish.id,fish]));
  const progress={};
  for(const goal of GOALS) {
    const raw=value?.progress?.[goal.id];
    if(goal.key) {
      const allowed=goal.values||fishCatalog.filter(fish=>
        goal.id==='rare-finds'?['rare','legendary'].includes(fish.rarity):
        goal.id==='pinehaven'?fish.spots.includes('pines'):
        goal.id==='moonfall'?fish.spots.includes('moonfall'):true
      ).map(fish=>fish.id);
      progress[goal.id]=Object.freeze(Array.isArray(raw)?[...new Set(raw.filter(item=>allowed.includes(item)))].slice(0,goal.target):[]);
    } else progress[goal.id]=bounded(raw,goal.target);
  }
  const recent=Array.isArray(value?.recent)?value.recent.slice(0,LOG_LIMIT).map(entry=>cleanEntry(entry,fishById)).filter(Boolean):[];
  return freeze(progress,recent);
}

export function expeditionSummary(fieldwork) {
  return GOALS.map(({id,title,description,target,reward,key})=>{
    const value=fieldwork?.progress?.[id];
    const progress=key?(Array.isArray(value)?value.length:0):bounded(value,target);
    return {id,title,description,target,reward,progress,complete:progress>=target};
  });
}

/** Advance only on a landed catch, not on a bite, escape or keep/release click. */
export function recordFieldCatch(fieldwork,entry,fishCatalog) {
  const fishById=new Map(fishCatalog.map(fish=>[fish.id,fish]));
  const log=cleanEntry(entry,fishById);
  if(!log) return {fieldwork,bonus:0,completed:[]};
  // Goals consume the same validated conditions as the log. Rarity comes
  // from the catalog, never an untrusted field on a catch.
  const caught={...log,rarity:fishById.get(log.fishId).rarity,lureWorked:entry.lureWorked===true,
    hookRating:entry.hookRating,cleanFight:entry.cleanFight===true,experienced:entry.experienced===true};
  const progress={...fieldwork.progress};
  const completed=[];
  for(const goal of GOALS) {
    const before=progress[goal.id];
    const previous=goal.key?before.length:before;
    if(previous>=goal.target || !goal.matches(caught)) continue;
    if(goal.key) {
      const value=caught[goal.key];
      if(value==null || before.includes(value)) continue;
      progress[goal.id]=Object.freeze([...before,value]);
    } else progress[goal.id]=previous+1;
    const after=goal.key?progress[goal.id].length:progress[goal.id];
    if(after===goal.target) completed.push({id:goal.id,title:goal.title,reward:goal.reward});
  }
  return {fieldwork:freeze(progress,[log,...fieldwork.recent].slice(0,LOG_LIMIT)),
    bonus:completed.reduce((sum,goal)=>sum+goal.reward,0),completed};
}
