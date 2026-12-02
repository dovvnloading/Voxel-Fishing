import { FISH, UPGRADES, SPOTS } from './fishing.js';
import { getFightProfile } from './fight.js';
import { CAST_RANGES, CAST_LABELS, RIGS, getRig, preferredRig } from './angling.js';
import './style.css';

const icons = {
  pine: '<path d="m12 2-6 8h4l-5 7h6v5h2v-5h6l-5-7h4L12 2Z"/>',
  book: '<path d="M12 6c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Z"/><path d="M12 6v15M5 9c1.6-.3 3-.2 4 .4M5 12c1.6-.3 3-.2 4 .4M15 9c1.3-.5 2.6-.7 4-.4M15 12c1.3-.5 2.6-.7 4-.4"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5.5"/><path d="m12 8 2.5 4-2.5 4-2.5-4L12 8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  dawn: '<path d="M3 16h18M5 20h14M7 16a5 5 0 0 1 10 0M12 3v4M4 8l3 3m13-3-3 3M1 12l3 1m19-1-3 1"/>',
  sunset: '<path d="M2 16h20M5 20h14M7 16a5 5 0 0 1 10 0M12 3v4m-3-3 3 3 3-3M4 8l3 3m13-3-3 3"/>',
  moon: '<path d="M19.5 15.7A8.5 8.5 0 0 1 8.3 4.5a8.5 8.5 0 1 0 11.2 11.2Z"/><path d="m18 3 .8 2.2L21 6l-2.2.8L18 9l-.8-2.2L15 6l2.2-.8L18 3Z"/>',
  leaf: '<path d="M20 3c-8-1-15 2-15 9a6 6 0 0 0 7 6c6-1 8-7 8-15Z"/><path d="M3 21 15 9M8 16v-5m0 5h5"/>',
  flower: '<path d="M12 9c-7-10-11 1-4 3-9 7 2 11 4 4 7 9 11-2 4-4 10-7-1-11-4-3Z"/><circle cx="12" cy="12" r="2"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8.5 4l3.5 3 3.5-3M8.5 20l3.5-3 3.5 3M3.7 11.2l4.3-1.5-.8-4.5m9.6 13.6-.8-4.5 4.3-1.5M3.7 12.8 8 14.3l-.8 4.5m9.6-13.6L16 9.7l4.3 1.5"/>',
  sound: '<path d="M11 4 5 9H2v6h3l6 5V4Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 4 5 9H2v6h3l6 5V4Z"/><path d="m16 9 6 6m0-6-6 6"/>',
  settings: '<path d="m10 2-1 3-3 1-3 1 1 3-1 3 2 2 1 3 3-1 3 2 2-2 3-1 1-3 3-1-1-3 1-3-3-1-1-3-3 1-3-1Z"/><circle cx="12" cy="12" r="3"/>',
  camera: '<path d="M3 6h4l2-3h6l2 3h4v15H3V6Z"/><circle cx="12" cy="13" r="4"/>',
  pin: '<path d="M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 0 1 14 0Z"/><circle cx="12" cy="9" r="2"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  cast: '<path d="M3 21 14 5m-1 0h4m-1-2v12a4 4 0 1 0 8 0v-2"/><path d="m3 17 4 3M20 13l2 2 2-2"/>',
  float: '<path d="M12 2v4m0 13v3M8 11V8a4 4 0 0 1 8 0v3M7 11h10v3a5 5 0 0 1-10 0v-3Z"/><path d="M3 18q3-2 6 0m6 0q3-2 6 0"/>',
  reel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5m0 6v5M4 12h5m6 0h5m-2.3-5.7-3.5 3.5m-4.4 4.4-3.5 3.5m0-11.4 3.5 3.5m4.4 4.4 3.5 3.5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  fish: '<path d="M18 12c-4-8-12-8-16 0 4 8 12 8 16 0Zm0 0 4-5v10l-4-5Z"/><circle cx="6" cy="11" r=".7"/><path d="m8 6 3-3 4 4m-7 11 3 3 4-4"/>',
  waves: '<path d="M2 7q3-3 6 0t6 0 6 0M2 12q3-3 6 0t6 0 6 0M2 17q3-3 6 0t6 0 6 0"/>',
  hook: '<path d="M14 2v12a6 6 0 1 1-12 0v-3l4 3M12 2h4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 4v3"/>',
  sparkle: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01"/>',
};
const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.fish}</svg>`;
const logo = '<svg viewBox="0 0 48 58" fill="none" aria-hidden="true"><path d="M24 3 10 23h8L11 34h26l-7-11h8L24 3Z" stroke="currentColor" stroke-width="1.3"/><path d="M24 34v7M5 44q9-5 19 0t19 0M11 52q6-3 13 0t13 0" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cap = (value) => String(value || '').replace(/^./, (s) => s.toUpperCase());
const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, Number(n) || 0));
const seasons = [{id:'spring',name:'Spring',icon:'flower',note:'New beginnings'},{id:'summer',name:'Summer',icon:'sun',note:'Long, warm days'},{id:'autumn',name:'Autumn',icon:'leaf',note:'Golden & quiet'},{id:'winter',name:'Winter',icon:'snow',note:'A softer world'}];
const periods = [{id:'dawn',name:'First light',icon:'dawn',note:'06:30'},{id:'day',name:'Daylight',icon:'sun',note:'12:00'},{id:'golden',name:'Golden hour',icon:'sunset',note:'17:30'},{id:'night',name:'After dark',icon:'moon',note:'23:00'}];

export function fishIllustration(fish = {}, muted = false) {
  const color = /^#[0-9a-f]{3,8}$/i.test(fish.color || '') ? fish.color : '#9ebdb1';
  const accent = /^#[0-9a-f]{3,8}$/i.test(fish.accent || '') ? fish.accent : '#dfcb93';
  const variant = String(fish.id || 'fish').split('').reduce((n,c) => n+c.charCodeAt(0),0) % 4;
  const fins = variant === 1 ? '<path d="M66 29V16h23v6h15v7Z" fill="ACCENT"/><path d="M69 51v12h18v-6h15v-6Z" fill="ACCENT"/>' : '<path d="M72 28V18h19v5h13v5Z" fill="ACCENT"/><path d="M76 52v10h18V52Z" fill="ACCENT"/>';
  const marks = variant === 2 ? '<path d="M65 32v17m15-18v20m15-21v20" stroke="#173936" stroke-width="5" opacity=".22"/>' : variant === 3 ? '<path d="M62 34h4v4h-4Zm15 8h4v4h-4Zm8-10h4v4h-4Zm14 9h4v4h-4Z" fill="#173936" opacity=".27"/>' : '<path d="M54 42h58v5H54Z" fill="ACCENT" opacity=".55"/>';
  return `<svg class="fish-art" viewBox="0 0 180 80" role="img" aria-label="${esc(muted ? 'Undiscovered fish silhouette' : fish.name || 'Fish')}" shape-rendering="crispEdges"><g>${fins.replaceAll('ACCENT',accent)}<path d="M127 34h10V23h14v34h-14V46h-10Z" fill="${accent}"/><path d="M42 31h13v-6h49v5h17v7h10v11h-14v7h-15v4H57v-6H44v-6h-8V36h6Z" fill="${color}"/><path d="M42 31h13v-6h49v5h17v7H42Z" fill="#fff" opacity=".18"/><path d="M44 47h14v6h44v-4h15v6h-15v4H57v-6H44Z" fill="#102c31" opacity=".2"/>${marks.replaceAll('ACCENT',accent)}<path d="M65 43h15v5H65v6h-7V43Z" fill="${accent}"/><path d="M47 35h5v5h-5Z" fill="#102b30"/><path d="M48 35h2v2h-2Z" fill="#f9f2d7"/><path d="M37 44h7" stroke="#173936" stroke-width="2" opacity=".45"/><path d="M55 32v10l4 5" fill="none" stroke="#153c3a" stroke-width="2" opacity=".25"/></g></svg>`;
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
  let pressedReel = false;

  root.innerHTML = `
    <div class="hud">
      <header class="hud-top">
        <button class="brand" data-panel="help" aria-label="Stillwater — how to play">${logo}<span><span class="brand-name">STILLWATER</span><span class="brand-tagline">A LITTLE ESCAPE</span></span></button>
        <button class="location-button" data-panel="places" aria-label="Choose a fishing spot"><span class="location-top">${icon('pin')}<span id="location-name">WILLOW PIER</span>${icon('chevron','location-chevron')}</span><span class="location-bottom" id="location-subtitle">A good place to begin</span></button>
        <button class="weather-button" data-panel="environment" aria-label="Change the time and season"><span id="weather-icon">${icon('sunset')}</span><span><span class="clock-time" id="clock">5:30 PM</span><span class="weather-detail" id="day-period"><span id="day-label">DAY 01</span><span class="period-label" id="period-label"> · GOLDEN HOUR</span></span></span><span class="weather-separator"></span><span class="season-label" id="season-label">Summer<span>A gentle breeze</span></span></button>
      </header>
      <section class="action-zone" id="action-zone" aria-label="Fishing controls">
        <p class="phase-tag hidden" id="phase-tag"></p><h1 class="action-heading" id="action-heading">The lake is yours.</h1><p class="action-subtitle" id="action-subtitle">Cast a little. Stay a while.</p>
        <div class="cast-planner" id="cast-planner" hidden>
          <div class="cast-choice"><span class="cast-choice-label">Cast range</span><div class="cast-options" role="group" aria-label="Cast range">${CAST_RANGES.map((id,i)=>`<button type="button" data-range="${id}" aria-pressed="false" aria-label="${CAST_LABELS[id]} cast" title="${CAST_LABELS[id]} cast · ${i+1}">${CAST_LABELS[id]}</button>`).join('')}</div></div>
          <div class="cast-choice rig-choice" id="rig-choice" hidden><span class="cast-choice-label">Rig</span><div class="cast-options" role="group" aria-label="Fishing rig">${RIGS.map(rig=>`<button type="button" data-rig="${rig.id}" aria-pressed="false" title="${esc(rig.description)}">${esc(rig.name)}</button>`).join('')}</div></div>
          <p class="rig-hint" id="rig-hint" hidden></p>
        </div>
        <div class="presentation-panel" id="presentation-panel" hidden><div class="reel-labels"><span>Spinner presentation</span><span id="presentation-cue" role="status"></span></div><div class="presentation-track" role="progressbar" aria-label="Lure presentation" aria-valuemin="0" aria-valuemax="100" id="presentation-meter"><div class="presentation-window"></div><div class="presentation-needle" id="presentation-needle"></div></div><p id="presentation-note"></p></div>
        <div class="bite-window" id="bite-window" hidden><div class="reel-labels"><span id="bite-tip">Clean hook window</span><span id="bite-seconds"></span></div><div class="progress-track" role="progressbar" aria-label="Bite time remaining" aria-valuemin="0" aria-valuemax="100" id="bite-meter"><div class="progress-fill" id="bite-fill"></div></div></div>
        <div class="reel-panel" id="reel-panel">
          <div class="fight-header"><span id="fight-style">Learning the rhythm</span><span id="fight-move">STEADY</span></div>
          <div class="reel-labels"><span>Line retrieved</span><span id="progress-label">0%</span></div>
          <div class="progress-track" role="progressbar" aria-label="Catch progress" aria-valuemin="0" aria-valuemax="100" id="catch-progress"><div class="progress-fill" id="progress-fill"></div></div>
          <div class="tension-labels"><span>Line tension</span><span id="tension-tip">Easy does it</span></div>
          <div class="tension-track" role="meter" aria-label="Line tension" aria-valuemin="0" aria-valuemax="100" id="tension-meter"><div class="tension-needle" id="tension-needle"></div></div>
          <div class="tension-labels"><span>Fish stamina</span><span id="stamina-label">100%</span></div>
          <div class="progress-track stamina-track" role="meter" aria-label="Fish stamina remaining" aria-valuemin="0" aria-valuemax="100" id="stamina-meter"><div class="progress-fill" id="stamina-fill"></div></div>
          <div class="fight-footer"><span id="hook-status">Hook secure</span><span id="strain-status">Line stable</span></div>
        </div>
        <button class="action-button" id="action-button" aria-label="Cast your line">${icon('cast')}<span id="action-label">Cast your line</span><span class="key-hint" aria-hidden="true">SPACE</span></button>
        <button type="button" class="cancel-cast" id="cancel-cast" data-action="cancel-cast" hidden>Retrieve line · Esc</button>
      </section>
      <section class="catch-card" id="catch-card" aria-label="Your catch"></section>
      <footer class="hud-bottom"><div class="bottom-left"><button class="journal-button" data-panel="journal" aria-label="Open your field journal">${icon('book')}<span><span class="journal-label">Field journal</span><span class="journal-count" id="journal-count">0 / ${FISH.length} species</span></span></button><button class="gear-button" data-panel="gear" aria-label="Open the tackle shop">${icon('coin')}<span class="coin-amount" id="coin-amount">0</span></button></div><div class="bottom-right"><button class="icon-button photo-button" data-action="photo" aria-label="Hide interface for a scenic view" title="Scenic view · P">${icon('camera')}</button><button class="icon-button sound-off" data-action="sound" id="sound-button" aria-label="Turn ambient sound on" title="Sound · M">${icon('muted')}</button><button class="icon-button" data-panel="settings" aria-label="Open settings" title="Settings">${icon('settings')}</button></div></footer>
      <div class="quiet-note" id="quiet-note">No rush. No wrong way.</div>
    </div>
    <div class="toast-stack" id="toast-stack" role="status" aria-live="polite" aria-atomic="false"></div>
    <button class="photo-exit" data-action="photo">Return to the lake · P / Esc</button>
    <dialog class="game-dialog" id="game-dialog" aria-labelledby="dialog-title"></dialog>`;

  const $ = (id) => document.getElementById(id);
  const dom = Object.fromEntries(['location-name','location-subtitle','clock','day-period','day-label','period-label','season-label','weather-icon','action-zone','phase-tag','action-heading','action-subtitle','action-button','action-label','reel-panel','cast-planner','rig-choice','rig-hint','presentation-panel','presentation-cue','presentation-meter','presentation-needle','presentation-note','bite-window','bite-tip','bite-seconds','bite-meter','bite-fill','fight-style','fight-move','stamina-label','stamina-meter','stamina-fill','hook-status','strain-status','cancel-cast','progress-label','progress-fill','catch-progress','tension-tip','tension-needle','tension-meter','catch-card','journal-count','coin-amount','sound-button','quiet-note','toast-stack','game-dialog'].map(id=>[id,$(id)]));
  const dialog = dom['game-dialog'];
  const invoke = (name, ...args) => callbacks[name]?.(...args);
  const speciesCount = () => Object.keys(state.collection || {}).filter(id => (state.collection[id]?.count || 0) > 0).length;
  const modalTitles = {
    journal: ['THE THINGS YOU FIND','Your field journal','Every fish is a little story. There are still so many to meet.'],
    gear: ['A LITTLE BETTER, A LITTLE EASIER','The tackle box','Good company for a lifetime of quiet mornings.'],
    places: ['FOLLOW YOUR CURIOSITY','Somewhere to settle','Three corners of the same beautiful lake. Each has its secrets.'],
    environment: ['MAKE THE MOMENT YOURS','A change of scenery','Follow the sun, or stay a little longer in your favorite light.'],
    settings: ['JUST THE WAY YOU LIKE IT','Settle in','A few small things to make yourself at home.'],
    help: ['WELCOME TO STILLWATER','An unhurried kind of game','A lake, a fishing rod, and a little time to yourself.'],
  };

  function journalContent() {
    const selected = FISH.find(fish => fish.id === selectedFish);
    const record = selected && state.collection?.[selected.id];
    const detail = selected && record ? `<div class="journal-detail"><h3>${esc(selected.name)}</h3><p>${esc(selected.lore)}</p><div class="journal-detail-stats"><span>Largest · ${Number(record.bestWeight || 0).toFixed(2)} kg</span><span>Longest · ${Number(record.bestLength || 0).toFixed(1)} cm</span><span>${record.count} ${record.count === 1 ? 'encounter' : 'encounters'}</span><span>${esc(getFightProfile(selected.id).label)} · ${esc({near:'near casts',mid:'mid-range casts',far:'far casts'}[getFightProfile(selected.id).preferredZone])}</span><span>Preferred rig · ${esc(preferredRig(selected.id).name)}</span></div></div>` : '';
    return `<div class="journal-progress-row"><span class="journal-progress-title">${speciesCount()} of ${FISH.length} little discoveries</span><div class="progress-track"><div class="progress-fill" style="width:${speciesCount()/FISH.length*100}%"></div></div></div>${detail}<div class="journal-grid">${FISH.map(fish => {
      const entry = state.collection?.[fish.id];
      const found = !!entry?.count;
      return `<button class="fish-tile ${found ? 'discovered' : 'undiscovered'} ${selectedFish === fish.id ? 'selected' : ''}" data-fish="${esc(fish.id)}" ${found ? '' : 'disabled'} aria-label="${esc(found ? `${fish.name}, ${fish.rarity}, caught ${entry.count} times` : 'An undiscovered fish')}">${found ? `<span class="fish-tile-count">×${entry.count}</span>` : ''}${fishIllustration(fish,!found)}<span class="fish-tile-name">${found ? esc(fish.name) : 'Still a mystery'}</span><span class="fish-tile-rarity rarity-${esc(fish.rarity)}">${found ? esc(fish.rarity) : 'Waiting for you'}</span></button>`;
    }).join('')}</div><p class="modal-footer-note">Different seasons, times of day, and quiet corners bring different discoveries.<br>Your journal is saved automatically on this device.</p>`;
  }

  function gearContent() {
    return `<div class="shop-balance">${icon('coin')}<span>${state.coins || 0} lake tokens</span></div><div class="upgrade-list">${UPGRADES.map(upgrade => {
      const level = state.gear?.[upgrade.id] || 0;
      const max = level >= (upgrade.maxLevel || 3);
      const cost = upgrade.costs[level];
      return `<div class="upgrade-card"><div class="upgrade-icon">${icon(upgrade.id === 'rod' ? 'cast' : upgrade.id === 'line' ? 'reel' : 'hook')}</div><div class="upgrade-copy"><h3>${esc(upgrade.levels?.[level] || upgrade.name)}</h3><p>${esc(upgrade.description)}</p><div class="level-dots" aria-label="Level ${level} of ${upgrade.maxLevel || 3}">${Array.from({length:upgrade.maxLevel || 3},(_,i)=>`<span class="${i<level?'filled':''}"></span>`).join('')}</div></div><button class="primary-button" data-upgrade="${esc(upgrade.id)}" ${max || state.coins < cost || !['idle','escaped','caught'].includes(state.phase) ? 'disabled' : ''} aria-label="${max ? 'Fully upgraded' : `Upgrade ${esc(upgrade.name)} for ${cost} lake tokens`}">${max ? `${icon('check')}Complete` : `${icon('coin')}${cost}`}</button></div>`;
    }).join('')}</div><p class="modal-footer-note">Each catch earns lake tokens. New discoveries earn a little extra.<br>Keep a fish or release it; your rewards and journal entry stay with you. Finish your cast before changing tackle.</p>`;
  }

  function placesContent() {
    return `<div class="places-list">${SPOTS.map(spot => {
      const unlocked = (state.totalCatches || 0) >= spot.unlock;
      const active = state.spot === spot.id;
      return `<button class="place-card ${active?'active':''}" data-spot="${esc(spot.id)}" ${!unlocked?'disabled':''} aria-label="${esc(spot.name)}${unlocked ? active ? ', current spot' : '' : `, unlocks after ${spot.unlock} catches`}"><span class="place-art ${esc(spot.id)}">${icon(spot.id==='moonfall'?'moon':spot.id==='pines'?'pine':'waves')}</span><span class="place-copy"><h3>${esc(spot.name)}</h3><p>${esc(spot.description || spot.subtitle)}</p></span><span class="place-status">${active?`${icon('check')}You're here`:unlocked?'Settle here':`${icon('lock')}${Math.min(state.totalCatches||0,spot.unlock)} / ${spot.unlock} catches`}</span></button>`;
    }).join('')}</div><p class="modal-footer-note">Some fish prefer the shallows. Others wait where the water runs deep.</p>`;
  }

  function switchButton(action, checked, label) {
    return `<button class="switch" role="switch" aria-checked="${!!checked}" aria-label="${esc(label)}" data-action="${action}"></button>`;
  }

  function environmentContent() {
    const period = environment.period === 'dusk' ? 'golden' : environment.period;
    return `<p class="section-label">The season</p><div class="environment-grid">${seasons.map(season=>`<button class="choice-card ${environment.season===season.id?'active':''}" data-season="${season.id}" aria-pressed="${environment.season===season.id}">${icon(season.icon)}<span>${season.name}</span><small>${season.note}</small></button>`).join('')}</div><p class="section-label">The light</p><div class="environment-grid">${periods.map(time=>`<button class="choice-card ${period===time.id?'active':''}" data-time="${time.id}" aria-pressed="${period===time.id}">${icon(time.icon)}<span>${time.name}</span><small>${time.note}</small></button>`).join('')}</div><div class="setting-row"><div class="setting-copy"><strong>Let the day drift by</strong><p>The sun keeps moving, and the lake changes with it.</p></div>${switchButton('auto-time',environment.autoTime,'Let time pass automatically')}</div><p class="modal-footer-note">Look up after dark. Some nights have a little more magic.</p>`;
  }

  function settingsContent() {
    return `<div class="setting-row"><div class="setting-copy"><strong>Sounds of the lake</strong><p>Soft water, the wind in the trees, and a little birdsong.</p></div>${switchButton('sound',environment.sound,'Ambient sound')}</div><div class="setting-row"><div class="setting-copy"><strong>Scenery detail</strong><p>Choose a comfortable balance for your device.</p></div><div class="segmented" aria-label="Graphics quality">${['low','balanced','high'].map(quality=>`<button class="${environment.quality===quality?'active':''}" data-quality="${quality}" aria-pressed="${environment.quality===quality}">${quality==='low'?'Gentle':quality==='balanced'?'Balanced':'Beautiful'}</button>`).join('')}</div></div><div class="setting-row"><div class="setting-copy"><strong>Less motion</strong><p>A steadier view, with quieter movement and effects.</p></div>${switchButton('motion',environment.reducedMotion,'Reduce motion')}</div><div class="setting-actions"><button class="secondary-button" data-panel="help">${icon('help')}How to play</button><button class="secondary-button" data-action="photo">${icon('camera')}Scenic view</button></div><p class="modal-footer-note">Your fish, tokens, and tackle are saved on this device.<br>${state.persistenceAvailable === false ? 'Browser storage is unavailable. Progress will last for this visit.' : 'You can leave whenever you like. The lake will be here.'}</p>`;
  }

  function helpContent() {
    return `<div class="help-steps"><div class="help-step">${icon('cast')}<h3>Cast a little.</h3><p>Tap <strong>Cast your line</strong> or press <strong>Space</strong>. Pick Near, Middle or Far (keys 1–3), or tap water within reach. After two catches, try the free Spinner and Bottom rigs; use R to cycle.</p></div><div class="help-step">${icon('float')}<h3>Feel the bite.</h3><p>Watch for a splash and the <strong>A little nibble!</strong> prompt. The Spinner gives you an optional twitch window. Tap or press Space during the bite to hook your fish. A clean, early hook earns extra tokens, but late hooks still work.</p></div><div class="help-step">${icon('reel')}<h3>Find a rhythm.</h3><p>Hold to reel in the safe tension band. Give line on dashes and deep dives; keep a little tension during head shakes. Reel during recovery. Larger rare and legendary fish may have one final surge near the bank.</p></div></div><div class="help-controls"><div class="control-row"><kbd>SPACE</kbd><span>Cast · twitch · hook · hold to reel</span></div><div class="control-row"><kbd>1–3</kbd><span>Near · Middle · Far cast</span></div><div class="control-row"><kbd>R</kbd><span>Cycle fishing rig</span></div><div class="control-row"><kbd>ESC</kbd><span>Retrieve line / let fish go</span></div><div class="control-row"><kbd>J</kbd><span>Open your field journal</span></div><div class="control-row"><kbd>T</kbd><span>Change the light & season</span></div><div class="control-row"><kbd>G</kbd><span>Visit the tackle box</span></div><div class="control-row"><kbd>M</kbd><span>Sounds of the lake</span></div><div class="control-row"><kbd>P</kbd><span>Take in the view</span></div></div><p class="modal-footer-note">Discover ${FISH.length} species. Find your favorite spot. Upgrade when you feel like it.<br>Keep your catch or let it swim; both choices earn the same rewards.</p>`;
  }

  function renderPanel() {
    if (!panel) return;
    const [eyebrow,title,subtitle] = modalTitles[panel];
    const contents = {journal:journalContent,gear:gearContent,places:placesContent,environment:environmentContent,settings:settingsContent,help:helpContent};
    const scroll = dialog.querySelector('.dialog-body')?.scrollTop || 0;
    const active = document.activeElement;
    const activeKey = active?.dataset ? Object.entries(active.dataset).find(([key])=>['action','quality','season','time','upgrade','fish','spot'].includes(key)) : null;
    dialog.innerHTML = `<div class="dialog-shell"><header class="dialog-header"><div><p class="dialog-eyebrow">${eyebrow}</p><h2 class="dialog-title" id="dialog-title">${title}</h2><p class="dialog-subtitle">${subtitle}</p></div><button class="dialog-close" data-action="close" aria-label="Close ${esc(title)}">${icon('close')}</button></header><div class="dialog-body">${contents[panel]()}</div></div>`;
    dialog.querySelector('.dialog-body').scrollTop = scroll;
    if (activeKey) dialog.querySelector(`[data-${activeKey[0]}="${CSS.escape(activeKey[1])}"]`)?.focus({preventScroll:true});
  }

  function panelSignature() {
    return [panel, state.phase, state.coins, state.totalCatches, state.spot, JSON.stringify(state.gear), JSON.stringify(state.collection), environment.season, environment.period, environment.autoTime, environment.sound, environment.quality, environment.reducedMotion].join('|');
  }

  function openPanel(name) {
    if (!modalTitles[name]) return;
    invoke('onReelEnd');
    pressedReel = false;
    panel = name;
    renderPanel();
    lastPanelSignature = panelSignature();
    if (!dialog.open) dialog.showModal();
  }

  function closePanel() {
    if (dialog.open) dialog.close();
    panel = null;
    lastPanelSignature = '';
  }

  function showCatch(result) {
    if (!result) return;
    const fish = result.fish || FISH.find(item=>item.id===result.id) || result;
    const note = result.newSpecies ? 'A new page in your journal. A memory to keep.' : result.personalBest ? 'Your biggest one yet. A lovely little surprise.' : fish.lore || 'A little moment worth remembering.';
    dom['catch-card'].innerHTML = `<p class="catch-kicker">${result.newSpecies?'A NEW LITTLE DISCOVERY':result.personalBest?'A PERSONAL BEST':'LOOK WHAT FOUND YOU'}</p><div class="catch-art">${fishIllustration(fish)}</div><h2 class="catch-name">${esc(fish.name || result.name)}</h2><span class="catch-rarity rarity-${esc(fish.rarity)}">${esc(fish.rarity)} catch</span><div class="catch-stats"><div class="catch-stat"><strong>${Number(result.weight||0).toFixed(2)} <small style="display:inline;font-size:12px;letter-spacing:0">kg</small></strong><small>Weight</small></div><div class="catch-stat"><strong>${Number(result.length||0).toFixed(1)} <small style="display:inline;font-size:12px;letter-spacing:0">cm</small></strong><small>Length</small></div><div class="catch-stat"><strong style="color:var(--gold)">+${result.reward||0}</strong><small>Tokens</small></div></div>${result.skillBonus ? `<p class="catch-skill">${result.hookRating==='clean'?'Clean hook':''}${result.hookRating==='clean'&&result.skillBonus===4?' · ':''}${result.skillBonus===4||result.hookRating!=='clean'?'Controlled fight':''} · +${result.skillBonus} skill tokens (included)</p>` : ''}<p class="catch-tackle">${esc(getRig(result.rig).name)} rig${result.castZone?' · '+esc(CAST_LABELS[result.castZone])+' cast':''}${result.lureWorked?' · timed twitch':''}</p><p class="catch-note">${esc(note)}</p><div class="catch-actions"><button class="secondary-button" data-action="release">${icon('waves')}Let it swim</button><button class="primary-button" data-action="keep">${icon('check')}Keep the catch</button></div>`;
    dom['catch-card'].classList.add('visible');
    dom['action-zone'].style.display = 'none';
    dom['catch-card'].querySelector('[data-action="keep"]')?.focus({preventScroll:true});
  }

  function updateAction() {
    const phase = state.phase;
    const config = {
      idle: {heading:state.totalCatches?'One more quiet moment.':'The lake is yours.',sub:state.totalCatches?'There’s always another story beneath the surface.':'Cast a little. Stay a while.',button:'Cast your line',icon:'cast'},
      casting: {heading:'A little hope, out on the water.',sub:'Let the ripples settle.',button:'Casting…',icon:'cast',disabled:true},
      waiting: {heading:'Let the world slow down.',sub:'Watch your float. Something might be curious.',button:'Waiting for a bite',icon:'float',disabled:true,tag:'A MOMENT TO YOURSELF'},
      bite: {heading:'A little nibble!',sub:'Your float is dancing. Give the line a gentle tug.',button:'Hook the fish',icon:'hook',tag:'SOMETHING FOUND YOU'},
      reeling: {heading:'Easy does it.',sub:'Hold to reel. Let go when the line gets tight.',button:state.holding?'Reeling…':'Hold to reel',icon:'reel'},
      escaped: {heading:'Until next time, little fish.',sub:state.message||'Some stories swim away. There’s always another cast.',button:'Cast again',icon:'cast'},
      caught: {heading:'A lovely little catch.',sub:'',button:'Cast your line',icon:'cast'},
    }[phase] || {heading:'The lake is yours.',sub:'Cast a little. Stay a while.',button:'Cast your line',icon:'cast'};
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
    dom['action-button'].classList.remove('is-held');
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
    const actionSignature = `${state.phase}|${state.totalCatches || 0}`;
    if (lastActionSignature !== actionSignature) {
      lastActionSignature = actionSignature;
      updateAction();
    }
    const count = speciesCount();
    setText(dom['journal-count'],`${count} / ${FISH.length} species`);
    setText(dom['coin-amount'],state.coins || 0);
    dom['coin-amount'].parentElement.setAttribute('aria-label',`Open the tackle shop, ${state.coins || 0} lake tokens`);
    const spot = SPOTS.find(item=>item.id===state.spot) || SPOTS[0];
    setText(dom['location-name'],spot.name.toUpperCase());
    setText(dom['location-subtitle'],spot.subtitle || 'A good place to begin');
    const hour = ((Number(environment.hour) || 0)%24+24)%24;
    const hours = Math.floor(hour);
    const minutes = Math.floor((hour-hours)*60);
    setText(dom.clock,`${hours%12 || 12}:${String(minutes).padStart(2,'0')} ${hours>=12?'PM':'AM'}`);
    const period = environment.period === 'dusk' ? 'golden' : environment.period;
    const periodName = periods.find(item=>item.id===period)?.name || cap(period);
    setText(dom['day-label'],`DAY ${String(environment.day || 1).padStart(2,'0')}`);
    setText(dom['period-label'],` · ${periodName.toUpperCase()}`);
    const season = seasons.find(item=>item.id===environment.season) || seasons[1];
    const seasonText = `${season.name}<span>${season.id==='winter'?'Still & softly snowing':season.id==='autumn'?'Leaves on the water':'A gentle breeze'}</span>`;
    if (dom['season-label'].innerHTML !== seasonText) dom['season-label'].innerHTML = seasonText;
    const weatherIcon = periods.find(item=>item.id===period)?.icon || 'sun';
    if (dom['weather-icon'].dataset.icon !== weatherIcon) {
      dom['weather-icon'].innerHTML = icon(weatherIcon);
      dom['weather-icon'].dataset.icon = weatherIcon;
    }
    if (dom['sound-button'].dataset.enabled !== String(!!environment.sound)) {
      dom['sound-button'].innerHTML = icon(environment.sound?'sound':'muted');
      dom['sound-button'].classList.toggle('sound-off',!environment.sound);
      dom['sound-button'].dataset.enabled = String(!!environment.sound);
      dom['sound-button'].setAttribute('aria-label',`Turn ambient sound ${environment.sound?'off':'on'}`);
    }
    gameElement.classList.toggle('reduced-motion',!!environment.reducedMotion);
    gameElement.classList.toggle('photo-mode',!!environment.photoMode);
    if (['idle','escaped'].includes(state.phase)) {
      for(const button of dom['cast-planner'].querySelectorAll('[data-range]')){
        button.disabled=!(environment.castRanges||[]).includes(button.dataset.range);
        button.setAttribute('aria-pressed',String(environment.castRange===button.dataset.range));
      }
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
        const move = fight.finalSurge ? 'Final surge · '+(fight.attackName||'Run') : {cruise:'Steady',tell:(fight.attackName||'Run')+' incoming',run:fight.attackName||'Running',recover:'Recovering'}[fight.move];
        const tip = tension>=94?'Release now':tension>76?'Ease off':fight.slackWarning?'Reel in slack':tension>=22?'Safe pull':'Light tension';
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
        dom['tension-tip'].style.color = tension>76||fight.slackWarning?'#edb89c':'var(--mint)';
      }
      dom['catch-progress'].setAttribute('aria-valuenow',progress);
      dom['tension-meter'].setAttribute('aria-valuenow',tension);
      dom['action-button'].classList.toggle('is-held',!!state.holding);
      setText(dom['action-label'],state.holding?'Reeling…':'Hold to reel');
      dom['action-button'].setAttribute('aria-label',state.holding?'Reeling, release to ease tension':'Hold to reel');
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
      case 'photo':
        closePanel();
        environment.photoMode = !environment.photoMode;
        invoke('onPhoto',environment.photoMode);
        setPhotoMode(environment.photoMode);
        break;
    }
  }

  function endReel() {
    if (!pressedReel) return;
    pressedReel = false;
    invoke('onReelEnd');
  }

  root.addEventListener('click',handleClick,options);
  dom['action-button'].addEventListener('pointerdown',event=>{
    if (event.button !== 0 || event.isPrimary === false || !['bite','reeling'].includes(state.phase)) return;
    event.preventDefault();
    pressedReel = true;
    dom['action-button'].setPointerCapture?.(event.pointerId);
    invoke('onReelStart');
  },options);
  dom['action-button'].addEventListener('pointerup',endReel,options);
  dom['action-button'].addEventListener('pointercancel',endReel,options);
  dom['action-button'].addEventListener('lostpointercapture',endReel,options);
  window.addEventListener('blur',endReel,options);
  dom['action-button'].addEventListener('click',event=>{
    if (state.phase === 'reeling') return;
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
  dialog.addEventListener('close',()=>{panel=null;lastPanelSignature='';},options);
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

  function toast(message) {
    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = String(message);
    dom['toast-stack'].append(item);
    while (dom['toast-stack'].children.length > 3) dom['toast-stack'].firstElementChild.remove();
    delay(()=>{item.classList.add('leaving');delay(()=>item.remove(),320);},4200);
  }

  function setPhotoMode(enabled) {
    environment.photoMode = !!enabled;
    gameElement.classList.toggle('photo-mode',!!enabled);
  }

  update(state,environment);
  return {
    update, toast, openPanel, closePanel,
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
