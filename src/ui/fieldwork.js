import { FISH, SPOTS, fishingForecast, discoveryPlan, speciesChance, speciesPlan } from '../fishing.js';
import { expeditionSummary } from '../fieldwork.js';
import { CAST_LABELS, getRig } from '../angling.js';
import { cap, esc, fishIllustration, icon } from './shared.js';

export const chanceLabel=value=>{
  const percent=Math.max(0,Math.min(100,value*100));
  return percent>0&&percent<.1?'<0.1%':percent>99.9&&percent<100?'>99.9%':percent.toFixed(percent%1===0?0:1)+'%';
};
const lightLabel=id=>({dawn:'First light',day:'Daylight',dusk:'Golden hour',night:'After dark'}[id]||cap(id));
export const forecastOptions=(state,environment)=>({...state,season:environment.season,period:environment.period==='golden'?'dusk':environment.period,zone:environment.castRange||null});
export function fieldworkLink(state) {
  const goals=expeditionSummary(state.fieldwork);
  return '<button class="fieldwork-entry" data-panel="fieldwork"><span>'+icon('book')+
    '<span><strong>Fieldwork</strong><small>Expeditions, forecast & recent catches</small></span></span><span class="fieldwork-entry-count">'+goals.filter(goal=>goal.complete).length+' / '+goals.length+icon('chevron')+'</span></button>';
}
function expeditionCard(goal) {
  return '<article class="fieldwork-goal'+(goal.complete?' complete':'')+'"><div class="fieldwork-goal-heading"><h3>'+esc(goal.title)+'</h3><span>'+
    (goal.complete?'Recorded':('+'+goal.reward+' tokens'))+'</span></div><p>'+esc(goal.description)+'</p><div class="fieldwork-progress"><progress max="'+goal.target+
    '" value="'+goal.progress+'" aria-label="'+esc(goal.title)+' progress">'+goal.progress+' / '+goal.target+'</progress><span>'+goal.progress+' / '+goal.target+'</span></div></article>';
}
function targetContent(state,environment,options,canApply) {
  const fish=FISH.find(item=>item.id===state.targetFishId&&state.collection?.[item.id]?.count>0);
  if(!fish)return '<p class="fieldwork-note">Looking for a personal best? Select a discovered fish in your journal to plan a repeat catch.</p>';
  const chance=speciesChance(options),plan=speciesPlan(options,environment.castRangesBySpot||{});
  const improved=plan&&plan.chance>chance+1e-10;
  const location=SPOTS.find(item=>item.id===plan?.spot);
  const suggested=plan?[location?.name,cap(plan.season),lightLabel(plan.period),getRig(plan.rig).name+' rig',plan.zone?CAST_LABELS[plan.zone]+' cast':'Current aim'].filter(Boolean).join(' · '):'';
  const guide=plan?.chance>0?
    '<p>'+ (improved?'Best reachable conditions':'Best conditions already selected') +': <strong>'+esc(chanceLabel(plan.chance))+'</strong></p><p>'+esc(suggested)+'</p>'+
    ((improved||environment.autoTime)?'<button type="button" class="primary-button" data-action="apply-species-plan"'+(canApply&&environment.castRangesBySpot?'':' disabled')+'>Use target conditions</button><small>Sets the fishing spot, tackle, season and light as needed; pauses automatic time. You still make the cast.</small>':'<small>Ready for a cast, or change conditions yourself.</small>'):
    '<p>No reachable conditions for this species yet. Unlock more water or finish the tutorial.</p>';
  return '<section class="fieldwork-forecast species-target" aria-label="Tracked species"><p class="section-label">Target species</p><div class="fieldwork-chance"><strong>'+esc(chanceLabel(chance))+'</strong><span>chance to encounter<br><strong>'+esc(fish.name)+'</strong></span></div>'+
    '<div class="fieldwork-plan">'+guide+'<button type="button" class="secondary-button" data-action="clear-species-target"'+(canApply?'':' disabled')+'>Clear target</button>'+
    (!canApply?'<small>Finish the active cast or catch to change targets or conditions.</small>':'')+'</div><p class="fieldwork-note">Tracking is optional. Other fish can still bite, and every catch keeps its normal rewards.</p></section>';
}
export function fieldworkContent(state,environment) {
  const options=forecastOptions(state,environment);
  const forecast=fishingForecast(options),plan=discoveryPlan(options,environment.castRanges||[]);
  const spot=SPOTS.find(item=>item.id===state.spot)||SPOTS[0];
  const canApply=['idle','escaped'].includes(state.phase)&&!environment.photoMode;
  const improvement=plan.chance>forecast.unknownChance+1e-10;
  const known=forecast.entries.filter(entry=>entry.discovered).sort((a,b)=>b.probability-a.probability);
  const goals=expeditionSummary(state.fieldwork),complete=goals.filter(goal=>goal.complete),incomplete=goals.filter(goal=>!goal.complete);
  const recent=state.fieldwork?.recent||[];
  const conditions=cap(options.season)+' · '+lightLabel(options.period)+' · '+getRig(state.rig).name+(options.zone?' · '+CAST_LABELS[options.zone]+' cast':'');
  const suggested=cap(plan.season)+' · '+lightLabel(plan.period)+' · '+getRig(plan.rig).name+(plan.zone?' · '+CAST_LABELS[plan.zone]+' cast':'');
  const guide=improvement?
    '<div class="fieldwork-plan"><p class="section-label">A better discovery cast</p><strong>'+esc(suggested)+'</strong><p>Estimated new-species chance rises to '+esc(chanceLabel(plan.chance))+'.</p>'+
    '<button type="button" class="primary-button" data-action="apply-fieldwork-plan"'+(canApply?'':' disabled')+'>Use these conditions</button>'+
    '<small>'+(canApply?(plan.period!==options.period?'Changes the light and pauses automatic time.':'Updates your season or tackle; automatic time keeps its current setting.'):'Finish the active cast or catch before applying.')+'</small></div>':
    '<p class="fieldwork-note">'+(plan.chance===0?'No new species available at this spot with your current unlocks. Try a different spot or finish the tutorial.':'These conditions already offer the best discovery chance at this spot with your available tackle.')+'</p>';
  const breakdown=known.map(entry=>'<div class="fieldwork-odds-row"><span>'+esc(entry.fish.name)+'</span><span>'+esc(chanceLabel(entry.probability))+'</span></div>').join('')+
    (forecast.unknownCount?'<div class="fieldwork-odds-row mystery-odds"><span>'+forecast.unknownCount+' undiscovered species</span><span>'+esc(chanceLabel(forecast.unknownChance))+'</span></div>':'');
  const logs=recent.map(entry=>{
    const fish=FISH.find(item=>item.id===entry.fishId);
    if(!fish)return '';
    const location=SPOTS.find(item=>item.id===entry.spot)?.name||'The lake';
    return '<article class="fieldwork-log-row">'+fishIllustration(fish)+'<div><strong>'+esc(fish.name)+'</strong><span>'+Number(entry.weight).toFixed(2)+' kg · '+Number(entry.length).toFixed(1)+' cm</span><small>'+esc(location)+' · '+esc(cap(entry.season))+' · '+esc(lightLabel(entry.period))+'</small><small>'+esc(getRig(entry.rig).name)+' rig'+(entry.zone?' · '+esc(CAST_LABELS[entry.zone])+' cast':'')+'</small></div></article>';
  }).join('');
  return '<div class="fieldwork-nav"><button class="secondary-button" data-panel="journal">'+icon('book')+'Fish journal</button><button class="secondary-button" data-panel="places">'+icon('pin')+'Lake map</button></div>'+
    targetContent(state,environment,options,canApply)+
    '<section class="fieldwork-forecast" aria-label="Next-cast forecast"><p class="section-label">Next-cast forecast · '+esc(spot.name)+'</p><div class="fieldwork-chance"><strong>'+esc(chanceLabel(forecast.unknownChance))+'</strong><span>chance of a new species<br><small>'+forecast.unknownCount+' undiscovered in these conditions</small></span></div><p class="fieldwork-conditions">'+esc(conditions)+'</p>'+
    (state.totalCatches<2?'<p class="fieldwork-note">Your first two catches use a forgiving common-fish pool. More possibilities open afterward.</p>':'')+
    '<details class="fieldwork-details"><summary>See the bite odds</summary><div class="fieldwork-odds">'+breakdown+'</div></details>'+guide+
    '<p class="fieldwork-note">Odds describe the fish selected on your next cast, not a guarantee of landing it. Unknown species stay hidden.</p></section>'+
    '<div class="fieldwork-section-heading"><h3>Expeditions</h3><span>'+complete.length+' / '+goals.length+' complete</span></div><p class="fieldwork-note">No deadlines, no penalties. Every qualifying catch counts from this update onward, and each bonus is paid once, automatically.</p>'+
    '<div class="fieldwork-goals">'+incomplete.map(expeditionCard).join('')+'</div>'+
    (complete.length?'<details class="fieldwork-details"><summary>Completed expeditions ('+complete.length+')</summary><div class="fieldwork-goals">'+complete.map(expeditionCard).join('')+'</div></details>':'')+
    '<div class="fieldwork-section-heading"><h3>Recent catches</h3><span>Last '+recent.length+' / 12</span></div>'+
    (logs?'<div class="fieldwork-log">'+logs+'</div>':'<p class="fieldwork-note">Your next landed fish starts this log. Earlier records are still safe in the fish journal.</p>')+
    '<p class="modal-footer-note">'+(state.persistenceAvailable===false?'Storage is unavailable; fieldwork is kept for this visit.':'Fieldwork is saved with your journal on this device.')+'</p>';
}
