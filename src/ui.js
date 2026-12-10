import { FISH, UPGRADES, SPOTS, fishingForecast, discoveryPlan, speciesChance, speciesPlan } from './fishing.js';
import { expeditionSummary } from './fieldwork.js';
import { getFightProfile } from './fight.js';
import { CAST_RANGES, CAST_LABELS, RIGS, getRig, preferredRig } from './angling.js';
import { SCORES } from './soundtrack.js';
import './style.css';

const artRoot = import.meta.env.BASE_URL + 'art/';
const artUrl = (group, name) => artRoot + group + '/' + encodeURIComponent(name) + '.webp';
const icon = (name, cls = '') => `<img class="desk-icon ${cls}" src="${artUrl('icons',name)}" alt="" draggable="false">`;
const logo = `<img class="brand-print" src="${artUrl('desk','stillwater-print')}" alt="Stillwater" draggable="false">`;
const gearArt = (kind, level) => `<img class="gear-art" src="${artUrl('tackle',kind+'-'+level)}" alt="" draggable="false">`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cap = (value) => String(value || '').replace(/^./, (s) => s.toUpperCase());
const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, Number(n) || 0));
const seasons = [{id:'spring',name:'Spring',icon:'flower',note:'New beginnings'},{id:'summer',name:'Summer',icon:'sun',note:'Long, warm days'},{id:'autumn',name:'Autumn',icon:'leaf',note:'Golden & quiet'},{id:'winter',name:'Winter',icon:'snow',note:'A softer world'}];
const periods = [{id:'dawn',name:'First light',icon:'dawn',note:'06:30'},{id:'day',name:'Daylight',icon:'sun',note:'12:00'},{id:'golden',name:'Golden hour',icon:'sunset',note:'17:30'},{id:'night',name:'After dark',icon:'moon',note:'23:00'}];

export function fishIllustration(fish = {}, muted = false) {
  return `<img class="fish-art${muted?' mystery':''}" src="${artUrl('fish',fish.id)}" alt="${esc(muted?'Undiscovered fish silhouette':fish.name || 'Fish')}" draggable="false">`;
}

export function createUI(callbacks = {}) {
  const root = document.getElementById('ui');
  const gameElement = document.getElementById('game');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const timers = new Set();
  let state = {phase:'idle',phaseTime:0,coins:0,totalCatches:0,collection:{},gear:{rod:0,line:0,lure:0},spot:'willow',progress:0,tension:0};
  let environment = {hour:17.5,period:'golden',season:'summer',day:1,autoTime:true,sound:false,quality:'high',reducedMotion:false,photoMode:false};
  let panel = null;
  let selectedFish = null;
  let lastActionSignature = null;
  let lastCatchId = null;
  let lastPanelSignature = '';
  let renderedPanel = null;
  let renderedPanelContent = '';
  let pressedReel = false;
  let panelOpener = null;
  let hintTimer = null;
  let pointerHooked = false;

  root.innerHTML = `
    <div class="hud">
      <header class="hud-top">
        <button class="brand" data-panel="help" aria-label="Stillwater — how to play">${logo}<span class="brand-tagline">How to play</span></button>
        <button class="location-button" data-panel="places" aria-label="Choose a fishing spot"><span class="location-top">${icon('pin')}<span id="location-name">Willow Pier</span>${icon('chevron','location-chevron')}</span><span class="location-bottom" id="location-subtitle">Fishing spot</span></button>
        <button class="weather-button" data-panel="environment" aria-label="Change the time and season"><span id="weather-icon">${icon('sunset')}</span><span><span class="clock-time" id="clock">5:30 PM</span><span class="weather-detail" id="day-period"><span id="day-label">DAY 01</span><span class="period-label" id="period-label"> · GOLDEN HOUR</span></span></span><span class="weather-separator"></span><span class="season-label" id="season-label">Summer</span></button>
      </header>
      <section class="action-zone" id="action-zone" aria-label="Fishing controls">
        <div class="rig-slip" id="rig-slip"></div>
        <div class="action-copy"><p class="phase-tag hidden" id="phase-tag"></p><h1 class="action-heading" id="action-heading">Ready to cast</h1><p class="action-subtitle" id="action-subtitle">Choose a range or tap the lake to aim.</p></div>
        <div class="cast-planner" id="cast-planner" hidden>
          <div class="cast-choice"><span class="cast-choice-label">Cast range</span><div class="cast-options" role="group" aria-label="Cast range">${CAST_RANGES.map((id,i)=>`<button type="button" data-range="${id}" aria-pressed="false" aria-label="${CAST_LABELS[id]} cast" title="${CAST_LABELS[id]} cast · ${i+1}">${CAST_LABELS[id]}</button>`).join('')}</div></div>
          <div class="cast-choice rig-choice" id="rig-choice" hidden><span class="cast-choice-label">Rig</span><div class="cast-options" role="group" aria-label="Fishing rig">${RIGS.map(rig=>`<button type="button" data-rig="${rig.id}" aria-pressed="false" title="${esc(rig.description)}">${esc(rig.name)}</button>`).join('')}</div></div>
          <p class="rig-hint" id="rig-hint" hidden></p>
          <button class="target-slip" id="target-slip" type="button" data-panel="fieldwork" hidden></button>
        </div>
        <div class="presentation-panel" id="presentation-panel" hidden><div class="reel-labels"><span>Spinner presentation</span><span id="presentation-cue" role="status"></span></div><div class="presentation-track" role="progressbar" aria-label="Lure presentation" aria-valuemin="0" aria-valuemax="100" id="presentation-meter"><div class="presentation-window"></div><div class="presentation-needle" id="presentation-needle"></div></div><p id="presentation-note"></p></div>
        <div class="bite-window" id="bite-window" hidden><div class="reel-labels"><span id="bite-tip">Clean hook window</span><span id="bite-seconds"></span></div><div class="progress-track" role="progressbar" aria-label="Bite time remaining" aria-valuemin="0" aria-valuemax="100" id="bite-meter"><div class="progress-fill" id="bite-fill"></div></div></div>
        <div class="reel-panel" id="reel-panel">
          <div class="fight-header"><span id="fight-style">Learning the rhythm</span><span id="fight-move">STEADY</span></div>
          <div class="reel-labels"><span>Line retrieved</span><span id="progress-label">0%</span></div>
          <div class="progress-track" role="progressbar" aria-label="Catch progress" aria-valuemin="0" aria-valuemax="100" id="catch-progress"><div class="progress-fill" id="progress-fill"></div></div>
          <div class="tension-labels"><span>Line tension</span><span id="tension-tip">Easy does it</span></div>
          <div class="tension-track" role="meter" aria-label="Line tension" aria-valuemin="0" aria-valuemax="100" id="tension-meter"><div class="tension-scale"><div class="tension-needle" id="tension-needle"></div></div></div>
          <div class="tension-labels"><span>Fish stamina</span><span id="stamina-label">100%</span></div>
          <div class="progress-track stamina-track" role="meter" aria-label="Fish stamina remaining" aria-valuemin="0" aria-valuemax="100" id="stamina-meter"><div class="progress-fill" id="stamina-fill"></div></div>
          <div class="fight-footer"><span id="hook-status">Hook secure</span><span id="strain-status">Line stable</span></div>
        </div>
        <button class="action-button" id="action-button" aria-label="Cast line">${icon('cast')}<span id="action-label">Cast line</span><span class="key-hint" aria-hidden="true">SPACE</span></button>
        <button type="button" class="cancel-cast" id="cancel-cast" data-action="cancel-cast" hidden>Retrieve line · Esc</button>
      </section>
      <section class="catch-card" id="catch-card" aria-label="Your catch"></section>
      <footer class="hud-bottom"><div class="bottom-left"><button class="journal-button" data-panel="journal" aria-label="Open your field journal">${icon('book')}<span><span class="journal-label">Journal</span><span class="journal-count" id="journal-count">0 / ${FISH.length}</span></span></button><button class="gear-button" data-panel="gear" aria-label="Open the tackle shop">${icon('tackle')}<span class="tackle-copy"><span class="tackle-label">Tackle</span><span class="coin-amount" id="coin-amount">0</span></span></button></div><div class="bottom-right"><button type="button" class="icon-button close-view-button" id="close-view-button" data-action="close-view" aria-label="Close-up fishing view" aria-pressed="false" title="Close-up fishing view · C">${icon('camera')}<span>Close</span></button><button class="icon-button photo-button" data-action="photo" aria-label="Hide interface for a scenic view" title="Scenic view · P">${icon('camera')}<span>Scenic</span></button><button class="icon-button sound-off" data-action="sound" id="sound-button" aria-label="Turn ambient sound on" title="Sound · M">${icon('muted')}<span>Sound</span></button><button class="icon-button" data-panel="settings" aria-label="Open settings" title="Settings">${icon('settings')}<span>Settings</span></button></div></footer>
    </div>
    <div class="toast-stack" id="toast-stack" role="status" aria-live="polite" aria-atomic="false"></div>
    <button class="photo-exit" data-action="photo">Return to controls · Esc</button>
    <dialog class="game-dialog" id="game-dialog" aria-labelledby="dialog-title"></dialog>`;

  const $ = (id) => document.getElementById(id);
  const dom = Object.fromEntries(['location-name','location-subtitle','clock','day-period','day-label','period-label','season-label','weather-icon','action-zone','phase-tag','action-heading','action-subtitle','action-button','action-label','reel-panel','cast-planner','rig-choice','rig-hint','target-slip','presentation-panel','presentation-cue','presentation-meter','presentation-needle','presentation-note','bite-window','bite-tip','bite-seconds','bite-meter','bite-fill','fight-style','fight-move','stamina-label','stamina-meter','stamina-fill','hook-status','strain-status','cancel-cast','progress-label','progress-fill','catch-progress','tension-tip','tension-needle','tension-meter','catch-card','journal-count','coin-amount','close-view-button','sound-button','toast-stack','game-dialog'].map(id=>[id,$(id)]));
  const dialog = dom['game-dialog'];
  const invoke = (name, ...args) => callbacks[name]?.(...args);
  const speciesCount = () => Object.keys(state.collection || {}).filter(id => (state.collection[id]?.count || 0) > 0).length;
  const modalTitles = {
    journal: ['Field notes','Fish journal','Discover species and revisit your records.'],
    fieldwork: ['Field notes','Fieldwork','Plan your next cast, explore gentle goals, and revisit your catches.'],
    gear: ['Equipment','Tackle box','Spend lake tokens on rod, line and lure upgrades.'],
    places: ['Lake map','Fishing spots','Find new water as you record more catches.'],
    environment: ['Conditions','Time & season','Choose the light and season, or let time pass naturally.'],
    settings: ['Preferences','Settings','Adjust sound, rendering and motion.'],
    help: ['Angler’s guide','How to fish','Cast, watch the float, hook and reel.'],
  };

  const chanceLabel=value=>{
    const percent=Math.max(0,Math.min(100,value*100));
    return percent>0&&percent<.1?'<0.1%':percent>99.9&&percent<100?'>99.9%':percent.toFixed(percent%1===0?0:1)+'%';
  };
  const lightLabel=id=>({dawn:'First light',day:'Daylight',dusk:'Golden hour',night:'After dark'}[id]||cap(id));
  const forecastOptions=()=>({...state,season:environment.season,period:environment.period==='golden'?'dusk':environment.period,zone:environment.castRange||null});
  function fieldworkLink() {
    const goals=expeditionSummary(state.fieldwork);
    return '<button class="fieldwork-entry" data-panel="fieldwork"><span>'+icon('book')+
      '<span><strong>Fieldwork</strong><small>Expeditions, forecast & recent catches</small></span></span><span class="fieldwork-entry-count">'+goals.filter(goal=>goal.complete).length+' / '+goals.length+icon('chevron')+'</span></button>';
  }
  function expeditionCard(goal) {
    return '<article class="fieldwork-goal'+(goal.complete?' complete':'')+'"><div class="fieldwork-goal-heading"><h3>'+esc(goal.title)+'</h3><span>'+
      (goal.complete?'Recorded':('+'+goal.reward+' tokens'))+'</span></div><p>'+esc(goal.description)+'</p><div class="fieldwork-progress"><progress max="'+goal.target+
      '" value="'+goal.progress+'" aria-label="'+esc(goal.title)+' progress">'+goal.progress+' / '+goal.target+'</progress><span>'+goal.progress+' / '+goal.target+'</span></div></article>';
  }
  function targetContent(options,canApply) {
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
  function fieldworkContent() {
    const options=forecastOptions();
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
      targetContent(options,canApply)+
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

  function journalContent() {
    const selected = FISH.find(fish => fish.id === selectedFish);
    const record = selected && state.collection?.[selected.id];
    const detail = selected && record ? `<div class="journal-detail">${fishIllustration(selected)}<h3>${esc(selected.name)}</h3><p>${esc(selected.lore)}</p><p class="habitat">${esc(selected.spots.map(id=>SPOTS.find(spot=>spot.id===id).name).join(' · '))}<br>${selected.seasons.map(cap).join(' · ')} / ${selected.periods.map(cap).join(' · ')}</p><div class="journal-detail-stats"><span>Largest · ${Number(record.bestWeight || 0).toFixed(2)} kg</span><span>Longest · ${Number(record.bestLength || 0).toFixed(1)} cm</span><span>${record.count} ${record.count === 1 ? 'encounter' : 'encounters'}</span><span>${esc(getFightProfile(selected.id).label)} · ${esc({near:'near casts',mid:'mid-range casts',far:'far casts'}[getFightProfile(selected.id).preferredZone])}</span><span>Preferred rig · ${esc(preferredRig(selected.id).name)}</span></div><button type="button" class="secondary-button journal-target" data-action="track-species" ${state.targetFishId===selected.id||(['idle','escaped'].includes(state.phase)&&!environment.photoMode)?'':'disabled'}>${state.targetFishId===selected.id?'View target plan':'Track this species'}</button></div>` : '';
    return `${fieldworkLink()}<div class="journal-progress-row"><span class="journal-progress-title">${speciesCount()} of ${FISH.length} little discoveries</span><div class="progress-track"><div class="progress-fill" style="width:${speciesCount()/FISH.length*100}%"></div></div></div>${detail}<div class="journal-grid">${FISH.map(fish => {
      const entry = state.collection?.[fish.id];
      const found = !!entry?.count;
      return `<button class="fish-tile ${found ? 'discovered' : 'undiscovered'} ${selectedFish === fish.id ? 'selected' : ''}" data-fish="${esc(fish.id)}" ${found ? '' : 'disabled'} aria-label="${esc(found ? `${fish.name}, ${fish.rarity}, caught ${entry.count} times` : 'An undiscovered fish')}">${found ? `<span class="fish-tile-count">×${entry.count}</span>` : ''}${fishIllustration(fish,!found)}<span class="fish-tile-name">${found ? esc(fish.name) : 'Still a mystery'}</span><span class="fish-tile-rarity rarity-${esc(fish.rarity)}">${found ? esc(fish.rarity) : 'Waiting for you'}</span></button>`;
    }).join('')}</div><p class="modal-footer-note">Different seasons, times of day, and quiet corners bring different discoveries.<br>Your journal is saved automatically on this device.</p>`;
  }

  function gearContent() {
    return `<div class="shop-balance">${icon('coin')}<span>${state.coins || 0} lake tokens</span></div><div class="upgrade-list">${UPGRADES.map(upgrade => {
      const level = state.gear?.[upgrade.id] || 0;
      const max = level >= (upgrade.maxLevel || 3);
      const busy = ['bite','reeling'].includes(state.phase);
      const cost = upgrade.costs[level];
      return `<div class="upgrade-card"><div class="upgrade-icon">${gearArt(upgrade.id,level)}</div><div class="upgrade-copy"><h3>${esc(upgrade.levels?.[level] || upgrade.name)}</h3><p>${esc(upgrade.description)}</p><div class="level-dots" aria-label="Level ${level} of ${upgrade.maxLevel || 3}">${Array.from({length:upgrade.maxLevel || 3},(_,i)=>`<span class="${i<level?'filled':''}"></span>`).join('')}</div></div><button class="primary-button" data-upgrade="${esc(upgrade.id)}" ${max || state.coins < cost || !['idle','escaped','caught'].includes(state.phase) ? 'disabled' : ''} aria-label="${max ? 'Fully upgraded' : `Upgrade ${esc(upgrade.name)} for ${cost} lake tokens`}">${max ? `${icon('check')}Complete` : `${icon('coin')}${cost}`}</button></div>`;
    }).join('')}</div><p class="modal-footer-note">Each catch earns lake tokens. New discoveries earn a little extra.<br>Keep a fish or release it; your rewards and journal entry stay with you. Finish your cast before changing tackle.</p>`;
  }

  function placesContent() {
    return `${fieldworkLink()}<div class="places-list">${SPOTS.map(spot => {
      const unlocked = (state.totalCatches || 0) >= spot.unlock;
      const active = state.spot === spot.id;
      const canTravel = ['idle','escaped'].includes(state.phase);
      return `<button class="place-card ${active?'active':''}" data-spot="${esc(spot.id)}" ${!unlocked||!canTravel?'disabled':''} aria-label="${esc(spot.name)}${unlocked ? active ? ', current spot' : '' : `, unlocks after ${spot.unlock} catches`}"><span class="place-art ${esc(spot.id)}"><img src="${artUrl('places',spot.id)}" alt=""></span><span class="place-copy"><h3>${esc(spot.name)}</h3><p>${esc(spot.description || spot.subtitle)}</p></span><span class="place-status">${active?`${icon('check')}You're here`:unlocked?'Settle here':`${icon('lock')}${Math.min(state.totalCatches||0,spot.unlock)} / ${spot.unlock} catches`}</span></button>`;
    }).join('')}</div><p class="modal-footer-note">${['idle','escaped'].includes(state.phase)?'Some fish prefer the shallows. Others wait in deeper water.':'Finish this cast before changing fishing spots.'}</p>`;
  }

  function switchButton(action, checked, label) {
    return `<button class="switch" role="switch" aria-checked="${!!checked}" aria-label="${esc(label)}" data-action="${action}">${checked?'On':'Off'}</button>`;
  }

  function environmentContent() {
    const period = environment.period === 'dusk' ? 'golden' : environment.period;
    return `<p class="section-label">The season</p><div class="environment-grid">${seasons.map(season=>`<button class="choice-card ${environment.season===season.id?'active':''}" data-season="${season.id}" aria-pressed="${environment.season===season.id}">${icon(season.icon)}<span>${season.name}</span><small>${season.note}</small></button>`).join('')}</div><p class="section-label">The light</p><div class="environment-grid">${periods.map(time=>`<button class="choice-card ${period===time.id?'active':''}" data-time="${time.id}" aria-pressed="${period===time.id}">${icon(time.icon)}<span>${time.name}</span><small>${time.note}</small></button>`).join('')}</div><div class="setting-row"><div class="setting-copy"><strong>Let the day drift by</strong><p>The sun keeps moving, and the lake changes with it.</p></div>${switchButton('auto-time',environment.autoTime,'Let time pass automatically')}</div><p class="modal-footer-note">Look up after dark. Some nights have a little more magic.</p>`;
  }

  function soundSettings() {
    const selections = [...SCORES, {id:'off', title:'Lake sounds only', genre:''}];
    const choices = selections.map(({id,title,genre}) =>
      `<button class="score-choice" data-music="${id}" aria-pressed="${environment.music===id}"><strong>${title}</strong>${genre ? `<small>${genre}</small>` : ''}</button>`
    ).join('');
    const levels = ['low', 'standard', 'full'].map(level =>
      `<button class="${environment.musicLevel===level?'active':''}" data-music-level="${level}" aria-pressed="${environment.musicLevel===level}">${cap(level)}</button>`
    ).join('');
    return `<div class="setting-row"><div class="setting-copy"><strong>Sound</strong><p>Music, water and fishing sounds.</p></div>${switchButton('sound',environment.sound,'Master sound')}</div>
      <fieldset class="score-picker"><legend>Soundtrack</legend><div class="score-choices">${choices}</div></fieldset>
      <div class="setting-row"><div class="setting-copy"><strong>Music level</strong></div><div class="segmented" role="group" aria-label="Music level">${levels}</div></div>`;
  }

  function settingsContent() {
    return `${soundSettings()}<div class="setting-row"><div class="setting-copy"><strong>Scenery detail</strong><p>Choose a comfortable balance for your device.</p></div><div class="segmented" aria-label="Graphics quality">${['low','balanced','high'].map(quality=>`<button class="${environment.quality===quality?'active':''}" data-quality="${quality}" aria-pressed="${environment.quality===quality}">${quality==='low'?'Gentle':quality==='balanced'?'Balanced':'Beautiful'}</button>`).join('')}</div></div><div class="setting-row"><div class="setting-copy"><strong>Less motion</strong><p>A steadier view, with quieter movement and effects.</p></div>${switchButton('motion',environment.reducedMotion,'Reduce motion')}</div><div class="setting-actions"><button class="secondary-button" data-panel="help">${icon('help')}How to play</button><button class="secondary-button" data-action="photo">${icon('camera')}Scenic view</button></div><p class="modal-footer-note">Your fish, tokens, and tackle are saved on this device.<br>${state.persistenceAvailable === false ? 'Browser storage is unavailable. Progress will last for this visit.' : 'You can leave whenever you like. The lake will be here.'}</p>`;
  }

  function helpContent() {
    return `<div class="help-steps"><div class="help-step">${icon('cast')}<h3>Cast a little.</h3><p>Tap <strong>Cast line</strong> or press <strong>Space</strong>. Pick Near, Middle or Far (keys 1–3), or tap water within reach. After two catches, try the free Spinner and Bottom rigs; use R to cycle.</p></div><div class="help-step">${icon('float')}<h3>Feel the bite.</h3><p>Watch for a splash and the <strong>Fish biting!</strong> prompt. The Spinner gives you an optional twitch window. Tap or press Space during the bite to hook your fish. A clean, early hook earns extra tokens, but late hooks still work.</p></div><div class="help-step">${icon('reel')}<h3>Find a rhythm.</h3><p>Hold to reel in the safe tension band. Give line on dashes and deep dives; keep a little tension during head shakes. Reel during recovery. Larger rare and legendary fish may have one final surge near the bank.</p></div></div><div class="help-controls"><div class="control-row"><kbd>SPACE</kbd><span>Cast · twitch · hook · hold to reel</span></div><div class="control-row"><kbd>1–3</kbd><span>Near · Middle · Far cast</span></div><div class="control-row"><kbd>R</kbd><span>Cycle fishing rig</span></div><div class="control-row"><kbd>ESC</kbd><span>Retrieve line / let fish go</span></div><div class="control-row"><kbd>J</kbd><span>Open your field journal</span></div><div class="control-row"><kbd>F</kbd><span>Fieldwork & fishing forecast</span></div><div class="control-row"><kbd>T</kbd><span>Change the light & season</span></div><div class="control-row"><kbd>G</kbd><span>Visit the tackle box</span></div><div class="control-row"><kbd>M</kbd><span>Sounds of the lake</span></div><div class="control-row"><kbd>C</kbd><span>Close-up / wide fishing view (focuses automatically when hooked)</span></div><div class="control-row"><kbd>P</kbd><span>Take in the view</span></div></div><p class="modal-footer-note">Discover ${FISH.length} species. Find your favorite spot. Upgrade when you feel like it.<br>Keep your catch or let it swim; both choices earn the same rewards.</p>`;
  }

  function renderPanel(resetScroll=false) {
    if (!panel) return;
    const [eyebrow,title,subtitle] = modalTitles[panel];
    const contents = {journal:journalContent,fieldwork:fieldworkContent,gear:gearContent,places:placesContent,environment:environmentContent,settings:settingsContent,help:helpContent};
    const scroll = resetScroll?0:(dialog.querySelector('.dialog-body')?.scrollTop || 0);
    const active = document.activeElement;
    const hadDialogFocus = dialog.contains(active);
    const activeKey = hadDialogFocus ? Object.entries(active.dataset).find(([key])=>['action','panel','quality','season','time','upgrade','fish','spot','music','musicLevel'].includes(key)) : null;
    // Keep the header (especially the close button) mounted while settings or
    // forecasts refresh. Replacing it during a pointer gesture loses the click.
    const content = contents[panel]();
    if (renderedPanel !== panel) {
      dialog.innerHTML = `<div class="dialog-shell"><header class="dialog-header"><div><p class="dialog-eyebrow">${eyebrow}</p><h2 class="dialog-title" id="dialog-title">${title}</h2><p class="dialog-subtitle">${subtitle}</p></div><button class="dialog-close" data-action="close" aria-label="Close ${esc(title)}">${icon('close')}</button></header><div class="dialog-body"></div></div>`;
      renderedPanel = panel;
      renderedPanelContent = '';
    }
    const body = dialog.querySelector('.dialog-body');
    if (renderedPanelContent !== content) {
      body.innerHTML = content;
      renderedPanelContent = content;
    }
    body.scrollTop = scroll;
    // Explicit settings actions already rendered the new state. Do not rebuild
    // the same content again on the next animation frame.
    lastPanelSignature = panelSignature();
    if (hadDialogFocus && !dialog.contains(active)) {
      const focusAttr = activeKey?.[0].replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      let next = activeKey && dialog.querySelector(`[data-${focusAttr}="${CSS.escape(activeKey[1])}"]`);
      if (next?.disabled && activeKey[0] === 'upgrade') {
        next = next.closest('.upgrade-card').querySelector('h3');
        next.tabIndex = -1;
      }
      if(next?.disabled)next=null;
      (next || dialog.querySelector('.dialog-close')).focus({preventScroll:true});
    }
  }

  function panelSignature() {
    return [panel, state.phase, state.coins, state.totalCatches, state.persistenceAvailable, state.spot, state.rig, state.targetFishId, JSON.stringify(environment.castRangesBySpot||{}), environment.castRange, (environment.castRanges||[]).join(','), JSON.stringify(state.gear), JSON.stringify(state.collection), environment.season, environment.period, environment.autoTime, environment.sound, environment.music, environment.musicLevel, environment.quality, environment.reducedMotion].join('|');
  }

  function openPanel(name) {
    if (!modalTitles[name]) return;
    const switching=name!==panel;
    if (switching) invoke('onPanelOpen',name);
    invoke('onReelEnd');
    pressedReel = false;
    if(!dialog.open)panelOpener=document.activeElement;
    panel = name;
    renderPanel(switching);
    lastPanelSignature = panelSignature();
    if (!dialog.open) dialog.showModal();
  }

  function restorePanelFocus(){
    const opener=panelOpener;
    panelOpener=null;
    if(!opener||environment.photoMode)return;
    if(opener instanceof HTMLElement&&opener.isConnected&&opener.getClientRects().length&&!opener.disabled){
      opener.focus({preventScroll:true});
    }else{
      const target=state.phase==='caught'?dom['catch-card'].querySelector('[data-action="keep"]'):dom['action-button'];
      if(target&&!target.disabled)target.focus({preventScroll:true});
      else document.getElementById('world')?.focus({preventScroll:true});
    }
  }
  function closePanel() {
    if (dialog.open) dialog.close();
    panel = null;
    lastPanelSignature = '';
    restorePanelFocus();
  }

  function showCatch(result) {
    if (!result) return;
    const fish = result.fish || FISH.find(item=>item.id===result.id) || result;
    const distinction = result.newSpecies ? 'New species' : result.personalBest ? 'Personal best' : 'Catch recorded';
    dom['catch-card'].innerHTML = `
      <div class="catch-summary">
        <div class="catch-heading"><p class="catch-kicker">${distinction}${result.expeditionBonus?` · <span class="fieldwork-catch-bonus" title="${esc(result.fieldworkCompleted.join(' · '))}" aria-label="${esc(result.fieldworkCompleted.join(', '))}: ${result.expeditionBonus} bonus tokens included">Fieldwork +${result.expeditionBonus}</span>`:''} </p><h2 class="catch-name">${esc(fish.name || result.name)}</h2></div>
        <figure class="catch-art">${fishIllustration(fish)}<figcaption class="catch-rarity">${esc(fish.rarity)}</figcaption></figure>
      </div>
      <div class="catch-stats">
        <div class="catch-stat"><strong>${Number(result.weight||0).toFixed(2)} kg</strong><small>Weight</small></div>
        <div class="catch-stat"><strong>${Number(result.length||0).toFixed(1)} cm</strong><small>Length</small></div>
        <div class="catch-stat"><strong>+${result.reward||0}</strong><small>Tokens</small></div>
      </div>
      ${result.skillBonus ? `<p class="catch-skill">${result.hookRating==='clean'?'Clean hook':''}${result.hookRating==='clean'&&result.skillBonus===4?' · ':''}${result.skillBonus===4||result.hookRating!=='clean'?'Controlled fight':''} · +${result.skillBonus} skill tokens (included)</p>` : ''}<p class="catch-tackle">${esc(getRig(result.rig).name)} rig${result.castZone?' · '+esc(CAST_LABELS[result.castZone])+' cast':''}${result.lureWorked?' · timed twitch':''}${result.targetMatched?' · Target caught':''}</p><div class="catch-actions"><button class="secondary-button" data-action="release">${icon('release')}Release</button><button class="primary-button" data-action="keep">${icon('check')}Keep</button></div>`;
    dom['catch-card'].classList.add('visible');
    dom['action-zone'].style.display = 'none';
    pressedReel=false;
    if(!dialog.open&&!environment.photoMode)dom['catch-card'].querySelector('[data-action="keep"]')?.focus({preventScroll:true});
  }

  function updateAction() {
    const phase = state.phase;
    if(hintTimer!==null){clearTimeout(hintTimer);timers.delete(hintTimer);hintTimer=null;}
    const config = {
      idle: {heading:'Ready to cast',sub:'Choose a range or tap the lake to aim.',button:'Cast line',icon:'cast'},
      casting: {heading:'Casting',sub:'Let the float settle.',button:'Casting…',icon:'cast',disabled:true},
      waiting: {heading:'Watch the float',sub:'Wait for a bite.',button:'Waiting…',icon:'float',disabled:true},
      bite: {heading:'Fish biting!',sub:'Hook it now.',button:'Hook fish',icon:'hook'},
      reeling: {heading:'Fish on the line',sub:'Hold to reel. Release when tight.',button:state.holding?'Reeling…':'Hold to reel',icon:'reel'},
      escaped: {heading:'Fish got away',sub:state.message||'Try another cast.',button:'Cast again',icon:'cast'},
      caught: {heading:'Catch recorded',sub:'',button:'Cast line',icon:'cast'},
    }[phase] || {heading:'Ready to cast',sub:'Tap the lake to aim.',button:'Cast line',icon:'cast'};
    dom['action-zone'].className = `action-zone ${phase}`;
    dom['action-heading'].textContent = config.heading;
    dom['action-subtitle'].textContent = config.sub;
    dom['phase-tag'].textContent = config.tag || '';
    dom['phase-tag'].classList.toggle('hidden',!config.tag);
    dom['action-button'].disabled = !!config.disabled;
    dom['action-button'].setAttribute('aria-label',config.button);
    dom['action-button'].innerHTML = `${icon(config.icon)}<span id="action-label">${config.button}</span><span class="key-hint" aria-hidden="true">SPACE</span>`;
    dom['action-label'] = $('action-label');
    dom['reel-panel'].classList.toggle('active',phase==='reeling');
    dom['bite-window'].hidden = phase!=='bite';
    dom['cast-planner'].hidden = !['idle','escaped'].includes(phase);
    dom['presentation-panel'].hidden = phase!=='waiting'||state.activeRig!=='spinner';
    const canCancel = ['casting','waiting','bite','reeling'].includes(phase);
    const cancelFocused = document.activeElement === dom['cancel-cast'];
    dom['cancel-cast'].hidden = !canCancel;
    setText(dom['cancel-cast'],phase==='reeling'||phase==='bite'?'Let fish go · Esc':'Retrieve line · Esc');
    if (!canCancel && cancelFocused && phase!=='caught') dom['action-button'].focus({preventScroll:true});
    dom['action-button'].classList.toggle('is-held',phase==='reeling'&&!!state.holding);
    if (phase !== 'caught') {
      const returnFocus = dom['catch-card'].contains(document.activeElement);
      dom['catch-card'].classList.remove('visible');
      dom['action-zone'].style.display = '';
      if (returnFocus) dom['action-button'].focus({preventScroll:true});
      lastCatchId = null;
    }
  }

  function setText(node, value) {
    if (node.textContent !== String(value)) node.textContent = String(value);
  }

  function update(nextState, nextEnvironment = {}) {
    state = nextState || state;
    environment = { ...environment, ...nextEnvironment };
    const rig = $('rig-slip');
    const lureLevel = state.gear?.lure || 0;
    if (rig.dataset.level !== String(lureLevel)) {
      rig.dataset.level = String(lureLevel);
      const lureName = UPGRADES.find(gear => gear.id === 'lure').levels[lureLevel];
      rig.innerHTML = `<button class="rig-preview" data-panel="gear" aria-label="Open tackle box, ${esc(lureName)} lure equipped">${gearArt('lure',lureLevel)}<span>${esc(lureName)} lure</span></button>`;
    }
    const actionSignature = `${state.phase}|${state.totalCatches || 0}`;
    if (lastActionSignature !== actionSignature) {
      lastActionSignature = actionSignature;
      updateAction();
    }
    const count = speciesCount();
    setText(dom['journal-count'],`${count} / ${FISH.length}`);
    setText(dom['coin-amount'],state.coins || 0);
    dom['coin-amount'].closest('button').setAttribute('aria-label',`Open the tackle shop, ${state.coins || 0} lake tokens`);
    const spot = SPOTS.find(item=>item.id===state.spot) || SPOTS[0];
    setText(dom['location-name'],spot.name);
    setText(dom['location-subtitle'],spot.subtitle || 'Fishing spot');
    const hour = ((Number(environment.hour) || 0)%24+24)%24;
    const hours = Math.floor(hour);
    const minutes = Math.floor((hour-hours)*60);
    setText(dom.clock,`${hours%12 || 12}:${String(minutes).padStart(2,'0')} ${hours>=12?'PM':'AM'}`);
    const period = environment.period === 'dusk' ? 'golden' : environment.period;
    const periodName = periods.find(item=>item.id===period)?.name || cap(period);
    setText(dom['day-label'],`DAY ${String(environment.day || 1).padStart(2,'0')}`);
    setText(dom['period-label'],` · ${periodName.toUpperCase()}`);
    const season = seasons.find(item=>item.id===environment.season) || seasons[1];
    setText(dom['season-label'],season.name);
    const weatherIcon = periods.find(item=>item.id===period)?.icon || 'sun';
    if (dom['weather-icon'].dataset.icon !== weatherIcon) {
      dom['weather-icon'].innerHTML = icon(weatherIcon);
      dom['weather-icon'].dataset.icon = weatherIcon;
    }
    if (dom['sound-button'].dataset.enabled !== String(!!environment.sound)) {
      dom['sound-button'].innerHTML = icon(environment.sound?'sound':'muted')+'<span>Sound</span>';
      dom['sound-button'].classList.toggle('sound-off',!environment.sound);
      dom['sound-button'].dataset.enabled = String(!!environment.sound);
      dom['sound-button'].setAttribute('aria-label',`Turn game sound ${environment.sound?'off':'on'}`);
    }
    const closeButton=dom['close-view-button'];
    closeButton.setAttribute('aria-pressed',String(!!environment.closeView));
    closeButton.title=environment.closeView?'Return to wide fishing view · C':'Close-up fishing view · C';
    setText(closeButton.querySelector('span'),environment.closeView?'Wide':'Close');
    gameElement.classList.toggle('reduced-motion',!!environment.reducedMotion);
    gameElement.classList.toggle('photo-mode',!!environment.photoMode);
    if (['idle','escaped'].includes(state.phase)) {
      for(const button of dom['cast-planner'].querySelectorAll('[data-range]')){
        button.disabled=!(environment.castRanges||[]).includes(button.dataset.range);
        button.setAttribute('aria-pressed',String(environment.castRange===button.dataset.range));
      }
      const target=FISH.find(item=>item.id===state.targetFishId&&state.collection?.[item.id]?.count>0);
      dom['target-slip'].hidden=!target;
      if(target)setText(dom['target-slip'],'Target: '+target.name+' · '+chanceLabel(speciesChance(forecastOptions())));
      dom['rig-choice'].hidden=!state.rigUnlocked;
      dom['rig-hint'].hidden=!state.rigUnlocked;
      if(state.rigUnlocked){
        for(const button of dom['rig-choice'].querySelectorAll('[data-rig]'))button.setAttribute('aria-pressed',String(state.rig===button.dataset.rig));
        setText(dom['rig-hint'],getRig(state.rig).description);
      }
    }
    if (state.phase==='casting'||state.phase==='waiting') {
      const cast = {near:'Near cast',mid:'Mid-range cast',far:'Far cast'}[state.castZone];
      setText(dom['action-subtitle'],[cast,getRig(state.activeRig).name+' rig',state.phase==='casting'?'Let the ripples settle.':state.nibbleCount?'A fish is investigating.':'Watch the float.'].filter(Boolean).join(' · '));
      if(state.phase==='waiting'&&state.activeRig==='spinner'&&state.presentation){
        const p=state.presentation;
        const cue={ready:'Twitch now',settling:'Let it settle',cooldown:'Give it a moment',used:'Lure worked',late:'Watch the float'}[p.cue]||'Watch the float';
        const note={ready:'A small flick will attract the fish.',settling:'Wait for the marked window, or fish passively.',cooldown:'Too early. Wait for the next opening.',used:'Good presentation — a bite is closer.',late:'No twitch needed now. Be ready to hook.'}[p.cue]||'';
        setText(dom['presentation-cue'],cue);
        setText(dom['presentation-note'],note);
        dom['presentation-panel'].dataset.cue=p.cue;
        const percent=Math.round(clamp(p.progress)*100);
        dom['presentation-needle'].style.left=percent+'%';
        dom['presentation-meter'].setAttribute('aria-valuenow',percent);
        dom['presentation-meter'].setAttribute('aria-valuetext',cue);
        dom['action-button'].disabled=!['settling','ready'].includes(p.cue);
        setText(dom['action-label'],p.cue==='ready'?'Twitch now':p.cue==='settling'?'Twitch lure':'Waiting for a bite');
        dom['action-button'].setAttribute('aria-label',dom['action-label'].textContent);
      }
    }
    if (state.phase==='bite') {
      const remaining = clamp(state.biteRemaining/state.biteDuration);
      setText(dom['bite-tip'],remaining>=.68?'Clean hook window':remaining>=.25?'Still time to hook':'Last chance');
      setText(dom['bite-seconds'],state.biteRemaining.toFixed(1)+'s');
      dom['bite-fill'].style.width = (remaining*100)+'%';
      dom['bite-meter'].setAttribute('aria-valuenow',Math.round(remaining*100));
    }
    if (state.phase === 'reeling') {
      const progress = Math.round(clamp(state.progress)*100);
      const tension = Math.round(clamp(state.tension)*100);
      dom['progress-fill'].style.width = `${progress}%`;
      dom['tension-needle'].style.left = `${tension}%`;
      setText(dom['progress-label'],`${progress}%`);
      const fight = state.fight;
      if (fight) {
        const stamina = Math.round(clamp(fight.stamina)*100);
        // The mobile deck hides the longer subtitle: retain the actual
        // response in the compact fight cue, including the landing window.
        const response=fight.attack==='shake'?'Gentle pull':'Ease off';
        const move = fight.landingReady?'At bank · reel':fight.finalSurge ? 'Final · '+response : {cruise:fight.atBank?'At bank · take up line':'Steady',tell:(fight.attackName||'Run')+' · '+response,run:(fight.attackName||'Run')+' · '+response,recover:fight.recoveryBoost>0?'Opening · reel':fight.atBank?'At bank · take up line':'Recovering'}[fight.move];
        const tip = state.tension>=.94?'Release now':state.tension>.76?'Ease off':fight.slackWarning?'Reel in slack':state.tension>=.22?'Safe pull':'Light tension';
        setText(dom['action-subtitle'],state.message);
        setText(dom['fight-style'],fight.tutorial?'Learning the rhythm':fight.style);
        setText(dom['fight-move'],move);
        setText(dom['tension-tip'],tip);
        setText(dom['stamina-label'],stamina+'%');
        setText(dom['hook-status'],fight.slackRisk>.25?'Hook slipping':fight.hookRating==='clean'?'Clean hook':'Hook set');
        setText(dom['strain-status'],fight.strain>0?'Line strain '+Math.round(fight.strain*100)+'%':'Line stable');
        dom['stamina-fill'].style.width = stamina+'%';
        dom['stamina-meter'].setAttribute('aria-valuenow',stamina);
        dom['tension-meter'].setAttribute('aria-valuetext',tip+' · '+tension+'%');
        dom['reel-panel'].dataset.move = fight.move;
        dom['reel-panel'].dataset.attack = fight.attack||'';
        dom['reel-panel'].classList.toggle('final-surge',!!fight.finalSurge);
        dom['reel-panel'].classList.toggle('tutorial',fight.tutorial);
        dom['reel-panel'].classList.toggle('danger',tension>=94);
        dom['tension-tip'].style.color = tension>76||fight.slackWarning?'#edb89c':'var(--paper)';
      }
      dom['catch-progress'].setAttribute('aria-valuenow',progress);
      dom['tension-meter'].setAttribute('aria-valuenow',tension);
      dom['action-button'].classList.toggle('is-held',!!state.holding);
      setText(dom['action-label'],state.holding?'Reeling…':fight?.landingReady?'Hold to land':'Hold to reel');
      dom['action-button'].setAttribute('aria-label',state.holding?'Reeling, release to ease tension':fight?.landingReady?'Hold to land':'Hold to reel');
    }
    if (state.phase === 'caught' && state.catchResult) {
      const catchKey = `${state.totalCatches}|${state.catchResult.id}|${state.catchResult.weight}`;
      if (catchKey !== lastCatchId) {
        lastCatchId = catchKey;
        showCatch(state.catchResult);
      }
    }
    const nextPanelSignature = panel ? panelSignature() : '';
    if (panel && nextPanelSignature !== lastPanelSignature) {
      lastPanelSignature = nextPanelSignature;
      renderPanel();
    }
  }

  function handleClick(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.range || button.dataset.rig) {
      if(button.dataset.range)invoke('onRange',button.dataset.range);else invoke('onRig',button.dataset.rig);
      if(event.detail>0)dom['action-button'].focus({preventScroll:true});
      return;
    }
    if (button.dataset.panel) return openPanel(button.dataset.panel);
    if (button.dataset.fish) {
      selectedFish = button.dataset.fish;
      return renderPanel();
    }
    if (button.dataset.season) {
      environment.season = button.dataset.season;
      invoke('onSeason',button.dataset.season);
      renderPanel();
      return;
    }
    if (button.dataset.time) {
      environment.period = button.dataset.time;
      invoke('onTime',button.dataset.time);
      renderPanel();
      return;
    }
    if (button.dataset.music || button.dataset.musicLevel) {
      if (button.dataset.music) {
        environment.music = button.dataset.music;
        invoke('onMusic', environment.music);
      } else {
        environment.musicLevel = button.dataset.musicLevel;
        invoke('onMusicLevel', environment.musicLevel);
      }
      lastPanelSignature = panelSignature();
      return renderPanel();
    }
    if (button.dataset.quality) {
      environment.quality = button.dataset.quality;
      invoke('onQuality',button.dataset.quality);
      return renderPanel();
    }
    if (button.dataset.spot) {
      invoke('onSpot',button.dataset.spot);
      return closePanel();
    }
    if (button.dataset.upgrade) return invoke('onUpgrade',button.dataset.upgrade);
    switch (button.dataset.action) {
      case 'close': closePanel(); break;
      case 'keep': invoke('onKeep'); break;
      case 'release': invoke('onRelease'); break;
      case 'cancel-cast': invoke('onCancel'); break;
      case 'close-view': invoke('onCloseView'); break;
      case 'track-species': {
        if(!state.collection?.[selectedFish]?.count)break;
        if(state.targetFishId===selectedFish||invoke('onTrackSpecies',selectedFish))openPanel('fieldwork');
        break;
      }
      case 'clear-species-target': {
        if(invoke('onTrackSpecies',null))toast('Species target cleared.');
        break;
      }
      case 'apply-species-plan': {
        if(invoke('onApplySpeciesPlan')){
          closePanel();
          toast('Target conditions set. Ready for your next cast.');
        }else toast('Target conditions are not available right now.');
        break;
      }
      case 'apply-fieldwork-plan': {
        if(!['idle','escaped'].includes(state.phase)||environment.photoMode)break;
        const current=forecastOptions();
        const plan=discoveryPlan(current,environment.castRanges||[]);
        if(plan.chance<=fishingForecast(current).unknownChance+1e-10)break;
        if(plan.season!==current.season)invoke('onSeason',plan.season);
        if(plan.period!==current.period)invoke('onTime',plan.period);
        if(plan.rig!==current.rig)invoke('onRig',plan.rig);
        if(plan.zone&&plan.zone!==current.zone)invoke('onRange',plan.zone);
        closePanel();
        toast('Discovery conditions set. Ready for your next cast.');
        break;
      }
      case 'sound':
        environment.sound = !environment.sound;
        invoke('onSound',environment.sound);
        update(state,environment);
        break;
      case 'auto-time':
        environment.autoTime = !environment.autoTime;
        invoke('onAutoTime',environment.autoTime);
        renderPanel();
        break;
      case 'motion':
        environment.reducedMotion = !environment.reducedMotion;
        invoke('onMotion',environment.reducedMotion);
        renderPanel();
        break;
      case 'photo': {
        const next = !environment.photoMode;
        closePanel();
        invoke('onPhoto',next);
        setPhotoMode(next);
        break;
      }
    }
  }

  function endReel() {
    if (!pressedReel) return;
    pressedReel = false;
    invoke('onReelEnd');
  }

  root.addEventListener('error', event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.fallback) return;
    img.dataset.fallback = '1';
    img.src = artUrl('icons',img.classList.contains('fish-art')?'fish':'pine');
  },{...options,capture:true});
  root.addEventListener('click',handleClick,options);
  dom['action-button'].addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button!==0) return;
    pointerHooked = state.phase === 'bite' || state.phase === 'reeling';
    if (!pointerHooked) return;
    event.preventDefault();
    pressedReel = true;
    dom['action-button'].setPointerCapture?.(event.pointerId);
    invoke('onReelStart');
  },options);
  dom['action-button'].addEventListener('pointerup',endReel,options);
  dom['action-button'].addEventListener('pointercancel',endReel,options);
  dom['action-button'].addEventListener('lostpointercapture',endReel,options);
  dom['action-button'].addEventListener('blur',endReel,options);
  window.addEventListener('blur',endReel,options);
  dom['action-button'].addEventListener('click',event=>{
    if (pointerHooked && event.detail > 0) {
      pointerHooked = false;
      return;
    }
    const canTwitch=state.phase==='waiting'&&state.activeRig==='spinner'&&['settling','ready'].includes(state.presentation?.cue);
    if (!['idle','escaped','bite'].includes(state.phase)&&!canTwitch) return;
    invoke('onAction');
    event.preventDefault();
  },options);
  // Enter users can hold the focused button as they would a pointer; Space is handled by the game.
  dom['action-button'].addEventListener('keydown',event=>{
    if (event.code==='Enter' && ['bite','reeling'].includes(state.phase) && !event.repeat) {
      event.preventDefault();
      pressedReel = true;
      invoke('onReelStart');
    }
  },options);
  dom['action-button'].addEventListener('keyup',event=>{
    if (event.code==='Enter' && pressedReel) {
      event.preventDefault();
      endReel();
    }
  },options);
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    panel=null;lastPanelSignature='';
    if(panelOpener)restorePanelFocus();
  },options);
  dialog.addEventListener('click',event=>{
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX<bounds.left || event.clientX>bounds.right || event.clientY<bounds.top || event.clientY>bounds.bottom) closePanel();
  },options);
  dom['action-heading'].setAttribute('aria-live','polite');
  dom['fight-move'].setAttribute('aria-live','polite');

  function delay(fn,ms) {
    const timer = setTimeout(()=>{timers.delete(timer);fn();},ms);
    timers.add(timer);
    return timer;
  }

  function hint(message){
    if(!['idle','escaped'].includes(state.phase))return;
    if(hintTimer!==null){clearTimeout(hintTimer);timers.delete(hintTimer);}
    dom['action-subtitle'].textContent=message;
    hintTimer=delay(()=>{
      hintTimer=null;
      dom['action-subtitle'].textContent=state.phase==='escaped'?'Try another cast.':'Tap the lake to aim.';
    },2600);
  }
  function toast(message) {
    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = String(message);
    dom['toast-stack'].replaceChildren(item);
    delay(()=>{item.classList.add('leaving');delay(()=>item.remove(),320);},4200);
  }

  let previousPhotoFocus=null;
  function setPhotoMode(enabled) {
    const changed = gameElement.classList.contains('photo-mode') !== !!enabled;
    if(changed&&enabled)previousPhotoFocus=document.activeElement;
    environment.photoMode = !!enabled;
    gameElement.classList.toggle('photo-mode',!!enabled);
    if(changed){
      const fallback=dom['action-button'].disabled?root.querySelector('.photo-button'):dom['action-button'];
      const focus=enabled?root.querySelector('.photo-exit'):(previousPhotoFocus?.isConnected&&previousPhotoFocus.getClientRects().length&&!previousPhotoFocus.disabled?previousPhotoFocus:fallback);
      focus?.focus({preventScroll:true});
      if(!enabled)previousPhotoFocus=null;
    }
  }

  update(state,environment);
  return {
    update, toast, hint, openPanel, closePanel,
    isModalOpen: () => dialog.open,
    setPhotoMode,
    setLoading(progress,message) {
      const value = progress <= 1 ? progress*100 : progress;
      const bar = document.getElementById('loading-progress');
      if (bar) bar.style.width = `${clamp(value,0,100)}%`;
      const label = document.getElementById('loading-message');
      if (label && message) label.textContent = message;
    },
    hideLoading() {
      const loading = document.getElementById('loading');
      if (loading) {
        loading.classList.add('loaded');
        loading.setAttribute('aria-hidden','true');
      }
    },
    destroy() {
      controller.abort();
      timers.forEach(clearTimeout);
      timers.clear();
      closePanel();
      root.innerHTML = '';
    },
  };
}
