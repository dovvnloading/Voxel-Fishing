import { CAST_RANGES } from './angling.js';

// Each shore tells a different story. A normal cast can find the fish in its
// native window. A completed survey also earns one directed encounter.
export const TRAILS=Object.freeze({
  willow:Object.freeze({
    id:'willow-rudd',title:'Fire in the reeds',season:'summer',period:'dusk',zone:'near',rig:'spinner',
    clue:'At sundown a flash of red cuts across the reed beds. Look close to the pier.',
    opening:'shake',finish:'dash',
  }),
  pines:Object.freeze({
    id:'sailfin-grayling',title:'The sail at first light',season:'autumn',period:'dawn',zone:'mid',rig:'spinner',
    clue:'When the larches turn, a speckled fin breaks the surface halfway across the channel.',
    opening:'dash',finish:'shake',
  }),
  moonfall:Object.freeze({
    id:'moonveil-catfish',title:'Beneath the moon',season:'winter',period:'night',zone:'far',rig:'bottom',
    clue:'After dark the water beyond the ledge stirs. Something down there wears a chain of moons.',
    opening:'dive',finish:'dive',
  }),
});

export function validWaters(waters,fish,count) {
  if(!Array.isArray(waters))return [];
  const legal=fish.spots.flatMap(spot=>CAST_RANGES.map(zone=>spot+'/'+zone));
  return [...new Set(waters.filter(key=>legal.includes(key)))].slice(0,count);
}

export function shoreSurvey({collection={},fieldwork,totalCatches=0},spot) {
  const trail=TRAILS[spot];
  const marks=new Set();
  for(const record of Object.values(collection)){
    for(const key of record.waters||[])marks.add(key);
  }
  // Older saves may have exact ranges in the field log. A species count
  // alone cannot tell us which shores the player actually fished.
  for(const entry of fieldwork?.recent||[]){
    if(collection[entry.fishId]?.count)marks.add(entry.spot+'/'+entry.zone);
  }
  const ranges=CAST_RANGES.filter(zone=>marks.has(spot+'/'+zone));
  const complete=!!collection[trail.id]?.rise;
  const ready=!complete&&totalCatches>=CAST_RANGES.length&&ranges.length===CAST_RANGES.length;
  return {trail,ranges,complete,ready};
}

export function recordWater(collection,fishId,spot,zone){
  if(!CAST_RANGES.includes(zone)||!collection[fishId])return;
  const key=spot+'/'+zone,record=collection[fishId];
  if(!record.waters?.includes(key)){
    record.waters=Object.freeze([...(record.waters||[]),key]);
  }
}

export function matchesRise({spot,season,period,zone,rig,rise}) {
  const trail=TRAILS[spot];
  return !!trail&&rise===spot&&trail.season===season&&trail.period===period&&trail.zone===zone&&trail.rig===rig;
}
