import { FISH, UPGRADES, SPOTS, fishingForecast, discoveryPlan, speciesChance } from './fishing.js';
import { CAST_RANGES, CAST_LABELS, RIGS, getRig } from './angling.js';
import { artUrl, icon, gearArt, esc, cap, fishIllustration, speciesCount } from './ui/shared.js';
import { chanceLabel, forecastOptions, seasons, periods } from './ui/hud-data.js';
import { createPanelLoader } from './ui/panel-loader.js';
import { receiptContent } from './ui/receipt.js';
import { focusIfAvailable, tabStops, trapTab } from './ui/focus.js';
import { readReducedMotionSetting } from './save.js';
import { DRAGS } from './fight.js';
import { shoreSurvey, TRAILS } from './shore-trails.js';
import './style.css';

const logo = `<img class="brand-print" src="${artUrl('desk','stillwater-print')}" alt="Stillwater" draggable="false">`;
const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, Number(n) || 0));

export { fishIllustration };

export function createUI(callbacks = {}) {
  const root = document.getElementById('ui');
  const gameElement = document.getElementById('game');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const timers = new Set();
  const panels = createPanelLoader();
  let state = {phase:'idle',phaseTime:0,coins:0,totalCatches:0,collection:{},gear:{rod:0,line:0,lure:0},spot:'willow',progress:0,tension:0};
  const motionSetting = readReducedMotionSetting();
  let environment = {hour:17.5,period:'golden',season:'summer',day:1,autoTime:true,sound:false,quality:'high',reducedMotion:motionSetting.reducedMotion,photoMode:false};
  let panel = null;
  let panelRequest = 0;
  let selectedFish = null;
  let lastActionSignature = null;
  let lastCatchId = null;
  let lastPanelSignature = '';
  let renderedPanel = null;
  let renderedPanelContent = '';
  let pressedReel = false;
  let panelOpener = null;
  let receiptOpener = null;
  let resolvingReceipt = false;
  let hintTimer = null;
  let pointerHooked = false;

  function syncMotionPreference() {
    const reduced = !!environment.reducedMotion;
    // Include loading, top-layer dialogs/backdrops and any UI outside #game.
    document.documentElement.classList.toggle('reduced-motion', reduced);
    gameElement.classList.toggle('reduced-motion', reduced);
  }
  syncMotionPreference();
  // Reuse the game's settings callback to synchronize the scene and persist
  // a first-visit or legacy default before loading progress starts. A saved
  // boolean is already applied by the game and must not be rewritten here.
  if (motionSetting.needsSave) callbacks.onMotion?.(environment.reducedMotion);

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
          <div class="tension-labels tension-caption"><span>Line tension</span><strong id="tension-tip">Easy does it</strong></div>
          <div class="tension-track" role="meter" aria-label="Line tension" aria-valuemin="0" aria-valuemax="100" id="tension-meter"><div class="tension-scale"><div class="tension-needle" id="tension-needle"></div></div></div>
          <div class="tension-labels stamina-caption"><span>Fish stamina</span><span id="stamina-label">100%</span></div>
          <div class="progress-track stamina-track" role="meter" aria-label="Fish stamina remaining" aria-valuemin="0" aria-valuemax="100" id="stamina-meter"><div class="progress-fill" id="stamina-fill"></div></div>
          <div class="fight-footer"><span id="hook-status">Hook secure</span><span id="strain-status">Line stable</span></div>
        </div>
        <div class="cast-choice drag-choice" id="drag-choice" hidden><span class="cast-choice-label">Drag</span><div class="cast-options" role="group" aria-label="Reel drag">${DRAGS.map((drag,index)=>`<button type="button" aria-pressed="false" data-drag="${drag.id}" aria-keyshortcuts="${index+1}" title="${index+1} · ${drag.description}">${drag.name}</button>`).join('')}</div></div>
        <button class="action-button" id="action-button" aria-label="Cast line">${icon('cast')}<span id="action-label">Cast line</span><span class="key-hint" aria-hidden="true">SPACE</span></button>
        <button type="button" class="survey-link" data-panel="places" id="survey-link">${icon('pin')}<span id="survey-label">Explore the shores</span>${icon('chevron')}</button>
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
  const dragChoice=$('drag-choice'),surveyLink=$('survey-link'),surveyLabel=$('survey-label');
  const invoke = (name, ...args) => callbacks[name]?.(...args);
  const modalTitles = {
    journal: ['Field notes','Fish journal','Discover species and revisit your records.'],
    fieldwork: ['Field notes','Fieldwork','Plan your next cast, explore gentle goals, and revisit your catches.'],
    gear: ['Equipment','Tackle box','Spend lake tokens on rod, line and lure upgrades.'],
    places: ['Lake map','Fishing spots','Land a fish at each range to find a signature fish.'],
    environment: ['Conditions','Time & season','Choose the light and season, or let time pass naturally.'],
    settings: ['Preferences','Settings','Adjust sound, rendering and motion.'],
    help: ['Angler’s guide','How to fish','Cast, watch the float, hook and reel.'],
  };

  function renderPanel(resetScroll=false) {
    if (!panel) return;
    const [eyebrow,title,subtitle] = modalTitles[panel];
    const render = panels.get(panel);
    const scroll = resetScroll?0:(dialog.querySelector('.dialog-body')?.scrollTop || 0);
    const active = document.activeElement;
    const samePanel = renderedPanel === panel;
    const hadDialogFocus = samePanel && dialog.contains(active);
    const summaries = [...dialog.querySelectorAll('summary')];
    const activeSummary = summaries.indexOf(active);
    const openDetails = [...dialog.querySelectorAll('details')].map(details => details.open);
    const activeKey = hadDialogFocus ? Object.entries(active.dataset).find(([key])=>['action','panel','quality','season','time','upgrade','fish','spot','shore','music','musicLevel'].includes(key)) : null;
    // Keep the header (especially the close button) mounted while settings or
    // forecasts refresh. Replacing it during a pointer gesture loses the click.
    const content = render ? render(state,environment,selectedFish) : '<p role="status">Loading…</p>';
    if (renderedPanel !== panel) {
      dialog.innerHTML = `<div class="dialog-shell"><header class="dialog-header"><div><p class="dialog-eyebrow">${eyebrow}</p><h2 class="dialog-title" id="dialog-title">${title}</h2><p class="dialog-subtitle">${subtitle}</p></div><button class="dialog-close" data-action="close" aria-label="Close ${esc(title)}">${icon('close')}</button></header><div class="dialog-body"></div></div>`;
      renderedPanel = panel;
      renderedPanelContent = '';
    }
    const body = dialog.querySelector('.dialog-body');
    if (renderedPanelContent !== content) {
      body.innerHTML = content;
      if (samePanel) body.querySelectorAll('details').forEach((details, i) => { details.open = !!openDetails[i]; });
      renderedPanelContent = content;
    }
    // Give read-only panels (and the unaffordable tackle list) a keyboard
    // scroll stop, without adding an extra stop before interactive content.
    body.tabIndex = dialog.open && render && !tabStops(body).length ? 0 : -1;
    body.scrollTop = scroll;
    // Explicit settings actions already rendered the new state. Do not rebuild
    // the same content again on the next animation frame.
    lastPanelSignature = panelSignature();
    if (hadDialogFocus && !dialog.contains(active)) {
      const focusAttr = activeKey?.[0].replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      let next = activeKey ? dialog.querySelector(`[data-${focusAttr}="${CSS.escape(activeKey[1])}"]`) :
        activeSummary >= 0 ? body.querySelectorAll('summary')[activeSummary] : null;
      if (next?.disabled && activeKey[0] === 'upgrade') {
        next = next.closest('.upgrade-card').querySelector('h3');
        next.tabIndex = -1;
      }
      if (!focusIfAvailable(next)) focusIfAvailable(dialog.querySelector('.dialog-close'));
    }
  }

  function panelSignature() {
    return [panel, state.phase, state.coins, state.totalCatches, state.persistenceAvailable, state.spot, state.rig, state.rise, state.targetFishId, JSON.stringify(environment.castRangesBySpot||{}), environment.castRange, (environment.castRanges||[]).join(','), JSON.stringify(state.gear), JSON.stringify(state.collection), environment.season, environment.period, environment.autoTime, environment.sound, environment.music, environment.musicLevel, environment.quality, environment.reducedMotion].join('|');
  }

  function openPanel(name, opener = document.activeElement) {
    if (!Object.hasOwn(modalTitles,name)) return;
    const request = ++panelRequest;
    const switching=name!==panel;
    const wasOpen = dialog.open;
    // A panel-to-panel link replaces the dialog body, not the original HUD
    // opener. Retain that opener for the entire modal session.
    if (!wasOpen) panelOpener = { element: opener, rigPreview: opener?.matches?.('.rig-preview') };
    if (switching) invoke('onPanelOpen',name);
    invoke('onReelEnd');
    pressedReel = false;
    panel = name;
    renderPanel(switching);
    lastPanelSignature = panelSignature();
    if (!dialog.open) {
      dialog.showModal();
      const body = dialog.querySelector('.dialog-body');
      body.tabIndex = panels.get(name) && !tabStops(body).length ? 0 : -1;
    }
    if (switching || !wasOpen) focusIfAvailable(dialog.querySelector('.dialog-close'));
    // Warm panels open synchronously. A very early click shares the prefetch
    // (or starts its own import) and retains normal modal pause/focus behavior.
    if (!panels.get(name)) {
      const stillOpen = () => request === panelRequest && panel === name && dialog.open && !controller.signal.aborted;
      panels.load(name).then(() => {
        if (stillOpen()) renderPanel();
      }, error => {
        if (!stillOpen()) return;
        console.error('Could not load panel:', name, error);
        closePanel();
        toast('Could not open this panel. Try again, or reload when online.');
      });
    }
  }

  function restorePanelFocus(){
    const opener=panelOpener;
    panelOpener=null;
    if(!opener||environment.photoMode)return;
    if (opener.element !== document.body && focusIfAvailable(opener.element)) return;
    // Buying a lure replaces the rig preview button in the HUD.
    if (opener.rigPreview && focusIfAvailable(root.querySelector('.rig-preview'))) return;
    const target=state.phase==='caught'?dom['catch-card'].querySelector('[data-action="keep"]'):dom['action-button'];
    if (!focusIfAvailable(target)) focusIfAvailable($('world'));
  }
  function closePanel() {
    panelRequest++;
    panel = null;
    lastPanelSignature = '';
    if (dialog.open) dialog.close();
    restorePanelFocus();
  }

  function resolveReceipt(action) {
    resolvingReceipt = true;
    try { invoke(action); }
    finally { resolvingReceipt = false; }
  }

  function showCatch(result) {
    if (!result) return;
    dom['catch-card'].innerHTML = receiptContent(result);
    dom['catch-card'].classList.add('visible');
    dom['action-zone'].style.display = 'none';
    pressedReel=false;
    if(!dialog.open&&!environment.photoMode)focusIfAvailable(dom['catch-card'].querySelector('[data-action="keep"]'));
  }

  function updateAction() {
    const phase = state.phase;
    if (phase === 'casting') {
      // Landing is asynchronous; remember the keyboard cast control before
      // the action button becomes disabled and the receipt replaces it.
      receiptOpener = document.activeElement === $('world') ? $('world') : dom['action-button'];
    }
    if(hintTimer!==null){clearTimeout(hintTimer);timers.delete(hintTimer);hintTimer=null;}
    const config = {
      idle: {heading:state.rise?'Follow the rise':'Ready to cast',sub:state.rise?TRAILS[state.rise].title:'Choose a range or tap the lake to aim.',button:'Cast line',icon:'cast'},
      casting: {heading:'Casting',sub:'Let the float settle.',button:'Casting…',icon:'cast',disabled:true},
      waiting: {heading:'Watch the float',sub:'Wait for a bite.',button:'Waiting…',icon:'float',disabled:true},
      bite: {heading:'Fish biting!',sub:'Hook it now.',button:'Hook fish',icon:'hook'},
      reeling: {heading:'Fish on the line',sub:'Hold to reel. Release when tight.',button:state.holding?'Reeling…':'Hold to reel',icon:'reel'},
      escaped: {heading:'Fish got away',sub:state.message||'Try another cast.',button:'Cast again',icon:'cast'},
      caught: {heading:'Catch recorded',sub:'',button:'Cast line',icon:'cast'},
    }[phase] || {heading:'Ready to cast',sub:'Tap the lake to aim.',button:'Cast line',icon:'cast'};
    dom['action-zone'].className = `action-zone ${phase}`;
    setText(dom['action-heading'],config.heading);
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
    surveyLink.hidden=dom['cast-planner'].hidden;
    dragChoice.hidden=phase!=='reeling'||!!state.fight?.tutorial;
    root.classList.toggle('starter',!state.rigUnlocked);
    dom['presentation-panel'].hidden = phase!=='waiting'||state.activeRig!=='spinner';
    const canCancel = ['casting','waiting','bite','reeling'].includes(phase);
    const cancelFocused = document.activeElement === dom['cancel-cast'];
    dom['cancel-cast'].hidden = !canCancel;
    const cancelLabel=phase==='reeling'||phase==='bite'?'Let fish go':'Retrieve line';
    dom['cancel-cast'].innerHTML=cancelLabel+'<span class="key-hint">Esc</span>';
    dom['cancel-cast'].setAttribute('aria-label',cancelLabel+' · Esc');
    if (phase==='casting') dom['toast-stack'].replaceChildren();
    if (!canCancel && cancelFocused && phase!=='caught') dom['action-button'].focus({preventScroll:true});
    dom['action-button'].classList.toggle('is-held',phase==='reeling'&&!!state.holding);
    if (phase !== 'caught') {
      const returnFocus = resolvingReceipt || dom['catch-card'].contains(document.activeElement);
      dom['catch-card'].classList.remove('visible');
      dom['action-zone'].style.display = '';
      if (returnFocus && !dialog.open && !environment.photoMode) {
        if (!focusIfAvailable(receiptOpener) && !focusIfAvailable(dom['action-button'])) focusIfAvailable($('world'));
      }
      if (phase === 'idle' || phase === 'escaped') receiptOpener = null;
      lastCatchId = null;
    }
  }

  function setText(node, value) {
    if (node.textContent !== String(value)) node.textContent = String(value);
  }

  function update(nextState, nextEnvironment = {}) {
    state = nextState || state;
    environment = { ...environment, ...nextEnvironment };
    syncMotionPreference();
    const rig = $('rig-slip');
    const lureLevel = state.gear?.lure || 0;
    if (rig.dataset.level !== String(lureLevel)) {
      rig.dataset.level = String(lureLevel);
      const lureName = UPGRADES.find(gear => gear.id === 'lure').levels[lureLevel];
      rig.innerHTML = `<button class="rig-preview" data-panel="gear" aria-label="Open tackle box, ${esc(lureName)} lure equipped">${gearArt('lure',lureLevel)}<span>${esc(lureName)} lure</span></button>`;
    }
    const actionSignature = `${state.phase}|${state.totalCatches || 0}|${state.rise||''}`;
    if (lastActionSignature !== actionSignature) {
      lastActionSignature = actionSignature;
      updateAction();
    }
    const count = speciesCount(state);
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
    gameElement.classList.toggle('photo-mode',!!environment.photoMode);
    if (['idle','escaped'].includes(state.phase)) {
      const survey=shoreSurvey(state,state.spot);
      const next=survey.complete&&SPOTS.find(item=>!shoreSurvey(state,item.id).complete);
      const left=next?next.unlock-state.totalCatches:0;
      const destination=!next?'All shores complete · Lake map':left<=0?'Explore '+next.name:
        next.name+' · '+left+(left===1?' catch':' catches')+' to go';
      const message=state.rise?'Signature fish · Return to open water':survey.ready?'Signature fish · Follow the rise':
        survey.complete?destination:
        `Shore survey · ${survey.ranges.length} / ${CAST_RANGES.length} ranges`;
      setText(surveyLabel,message);
      surveyLink.setAttribute('aria-label',message);
      surveyLink.dataset.short=state.rise?'Leave trail':survey.ready?'Follow rise':survey.complete?'Lake map':'Map '+survey.ranges.length+'/'+CAST_RANGES.length;
      surveyLink.classList.toggle('ready',survey.ready);
      for(const button of dom['cast-planner'].querySelectorAll('[data-range]')){
        button.disabled=!(environment.castRanges||[]).includes(button.dataset.range);
        button.setAttribute('aria-pressed',String(environment.castRange===button.dataset.range));
      }
      const target=FISH.find(item=>item.id===state.targetFishId&&state.collection?.[item.id]?.count>0);
      dom['target-slip'].hidden=!target||!!state.rise;
      if(target)setText(dom['target-slip'],'Target: '+target.name+' · '+chanceLabel(speciesChance(forecastOptions(state,environment))));
      dom['rig-choice'].hidden=!state.rigUnlocked;
      dom['rig-hint'].hidden=false;
      if(state.rigUnlocked){
        for(const button of dom['rig-choice'].querySelectorAll('[data-rig]'))button.setAttribute('aria-pressed',String(state.rig===button.dataset.rig));
        setText(dom['rig-hint'],state.rise?'Cast here to meet the signature fish.':getRig(state.rig).description);
      }else setText(dom['rig-hint'],state.totalCatches?'One more catch unlocks new rigs and reel drag.':'When the float dips, hook the fish.');
    }
    if (state.phase==='casting'||state.phase==='waiting') {
      const cast = {near:'Near cast',mid:'Mid-range cast',far:'Far cast'}[state.castZone];
      setText(dom['action-subtitle'],[cast,getRig(state.activeRig).name+' rig'].filter(Boolean).join(' · '));
      if(state.phase==='waiting')setText(dom['action-heading'],state.nibbleCount?'A nibble…':'Watch the float');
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
        setText(dom['action-label'],p.cue==='ready'?'Twitch now':p.cue==='settling'?'Twitch lure':'Waiting…');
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
      const progress = Math.floor(clamp(state.progress)*100);
      const tension = Math.round(clamp(state.tension)*100);
      dom['progress-fill'].style.width = `${progress}%`;
      dom['tension-needle'].style.left = `${clamp(state.tension)*100}%`;
      setText(dom['progress-label'],`${progress}%`);
      const fight = state.fight;
      if (fight) {
        const stamina = Math.round(clamp(fight.stamina)*100);
        const move = fight.finalSurge ? 'Final surge · '+(fight.attackName||'Run') : {cruise:'Steady',tell:(fight.attackName||'Run')+' incoming',run:fight.attackName||'Running',recover:'Recovering'}[fight.move];
        const tip = state.tension>=.94?'Release now':state.tension>.76?'Ease off':fight.slackWarning?'Reel in slack':fight.slipping?'Drag slipping':state.tension>.72?'Rising':state.tension>=.22?'Safe pull':'Light tension';
        const urgent=state.tension>.76||fight.slackWarning;
        const active=fight.move==='tell'||fight.move==='run';
        const advice=urgent?tip:fight.slipping?'Ease off or tighten drag':active?
          ({dash:'Release to give line',dive:'Ease off the reel',shake:'Keep gentle tension'}[fight.attack]||'Prepare to release'):
          fight.move==='recover'?'Reel while it rests':state.holding?'Ease off at the red marks':'Hold to take up line';
        setText(dom['action-subtitle'],advice);
        for(const button of dragChoice.querySelectorAll('[data-drag]')){
          const pressed=String(button.dataset.drag===fight.drag);
          if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
        }
        setText(dom['fight-style'],fight.tutorial?'Learning the rhythm':state.rise?'Signature fish':fight.style);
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
        dom['reel-panel'].classList.toggle('danger',state.tension>=.94);
        dom['tension-tip'].style.color = urgent?'#ffb69c':'var(--paper)';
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
    if (button===surveyLink&&state.rise) {
      invoke('onLeaveRise');
      focusIfAvailable(dom['action-button']);
      return;
    }
    if (button.dataset.shore) {
      if(invoke('onFishShore',...button.dataset.shore.split('/'))){
        closePanel();
        focusIfAvailable(dom['action-button']);
      }
      return;
    }
    if (button.dataset.drag) {
      invoke('onDrag',button.dataset.drag);
      if(event.detail>0)focusIfAvailable(dom['action-button']);
      return;
    }
    if (button.dataset.range || button.dataset.rig) {
      if(button.dataset.range)invoke('onRange',button.dataset.range);else invoke('onRig',button.dataset.rig);
      if(event.detail>0)dom['action-button'].focus({preventScroll:true});
      return;
    }
    if (button.dataset.panel) return openPanel(button.dataset.panel, button);
    if (button.dataset.fish) {
      selectedFish = button.dataset.fish;
      renderPanel();
      const detail=dialog.querySelector('.journal-detail');
      focusIfAvailable(detail?.querySelector('h3'));
      detail?.scrollIntoView({block:'start'});
      return;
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
      closePanel();
      if (['idle','escaped'].includes(state.phase))focusIfAvailable(dom['action-button']);
      return;
    }
    if (button.dataset.upgrade) return invoke('onUpgrade',button.dataset.upgrade);
    switch (button.dataset.action) {
      case 'close': closePanel(); break;
      case 'journal-back': {
        const id=selectedFish;
        selectedFish=null;
        renderPanel();
        const tile=dialog.querySelector('[data-fish="'+CSS.escape(id)+'"]');
        focusIfAvailable(tile);
        tile?.scrollIntoView({block:'center'});
        break;
      }
      case 'keep': resolveReceipt('onKeep'); break;
      case 'release': resolveReceipt('onRelease'); break;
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
          focusIfAvailable(dom['action-button']);
          toast('Target conditions set. Ready for your next cast.');
        }else toast('Target conditions are not available right now.');
        break;
      }
      case 'apply-fieldwork-plan': {
        if(!['idle','escaped'].includes(state.phase)||environment.photoMode)break;
        const current=forecastOptions(state,environment);
        const plan=discoveryPlan(current,environment.castRanges||[]);
        if(plan.chance<=fishingForecast(current).unknownChance+1e-10)break;
        if(plan.season!==current.season)invoke('onSeason',plan.season);
        if(plan.period!==current.period)invoke('onTime',plan.period);
        if(plan.rig!==current.rig)invoke('onRig',plan.rig);
        if(plan.zone&&plan.zone!==current.zone)invoke('onRange',plan.zone);
        closePanel();
        focusIfAvailable(dom['action-button']);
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
        syncMotionPreference();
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
  dialog.addEventListener('keydown', event => {
    if (!dialog.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // Do not also retrieve an active cast.
      if (!event.repeat) closePanel();
    } else trapTab(event, dialog);
  },options);
  dialog.addEventListener('cancel', event => {
    // Native dismiss requests (e.g. platform back) take the same cleanup path.
    event.preventDefault();
    if (dialog.open) closePanel();
  },options);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || dialog.open || environment.photoMode || state.phase !== 'caught') return;
    event.preventDefault();
    event.stopPropagation();
    // The receipt is non-modal. Escape dismisses it through the existing Keep
    // action (the catch is already recorded; do not silently count a release).
    if (!event.repeat) resolveReceipt('onKeep');
  },options);
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    panelRequest++;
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
  dom['action-subtitle'].setAttribute('aria-live','polite');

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
      dom['action-subtitle'].textContent=state.phase==='escaped'?'Try another cast.':state.rise?TRAILS[state.rise].title:'Choose a range or tap the lake to aim.';
    },2600);
  }
  function toast(message) {
    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = String(message);
    dom['toast-stack'].replaceChildren(item);
    delay(()=>{
      // Keep the same reading time; only skip the exit-animation allowance.
      if (environment.reducedMotion) item.remove();
      else { item.classList.add('leaving'); delay(()=>item.remove(),320); }
    },4200);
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
    prefetchPanels: panels.prefetch,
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
