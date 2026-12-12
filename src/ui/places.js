import { FISH, SPOTS } from '../fishing.js';
import { CAST_RANGES, CAST_LABELS, getRig } from '../angling.js';
import { shoreSurvey } from '../shore-trails.js';
import { artUrl, cap, esc, icon, fishIllustration } from './shared.js';
import { fieldworkLink } from './fieldwork-link.js';
import { periods } from './hud-data.js';

function surveyCard(state,environment,spot,canTravel) {
  const {trail,ranges,ready,complete}=shoreSurvey(state,spot.id);
  const fish=FISH.find(item=>item.id===trail.id);
  const local=FISH.filter(item=>item.spots.includes(spot.id));
  const known=local.filter(item=>state.collection?.[item.id]?.count).length;
  const canSet=zone=>canTravel&&environment.castRangesBySpot?.[spot.id]?.includes(zone);
  const controls=CAST_RANGES.map(zone=>{
    const done=ranges.includes(zone);
    return `<button type="button" class="secondary-button" data-shore="${spot.id}/${zone}" aria-label="${spot.name}, ${CAST_LABELS[zone]} cast, ${done?'recorded':'to survey'}" ${canSet(zone)?'':'disabled'}>${done?icon('check'):''}${CAST_LABELS[zone]}</button>`;
  }).join('');
  const time=periods.find(item=>item.id===(trail.period==='dusk'?'golden':trail.period)).name;
  const clues=ready?`<p>${esc(trail.clue)}</p>
    <p class="trail-season">${cap(trail.season)} · ${time} · ${getRig(trail.rig).name} · ${CAST_LABELS[trail.zone]}</p>
    <button type="button" class="primary-button trail-start" data-shore="${spot.id}/rise" ${canSet(trail.zone)?'':'disabled'}>Follow the rise</button>
    <small>Sets this spot, season, time and tackle. Time pauses. Cast to hook the signature fish. Try again until you land it.</small>`:
    complete?`<div class="shore-signature">${fishIllustration(fish)}<p><strong>${esc(fish.name)}</strong>Shore complete · ${Number(state.collection[fish.id].bestWeight||0).toFixed(2)} kg best</p></div>`:
    '<p>Choose a range to line up your cast. Land a fish at each distance to reveal the trail.</p>';
  return `<section class="shore-survey ${complete?'complete':''}">
    <div class="shore-status"><span>${ranges.length} / ${CAST_RANGES.length} ranges</span><span>${known} / ${local.length} species known</span></div>
    <div class="shore-ranges">${controls}</div>
    <h3>${esc(trail.title)}</h3>${clues}</section>`;
}

export function placesContent(state,environment={}) {
  const canTravel=['idle','escaped'].includes(state.phase)&&!environment.photoMode;
  const ordered=[...SPOTS].sort((a,b)=>Number(b.id===state.spot)-Number(a.id===state.spot));
  return `${fieldworkLink(state)}<div class="places-list">${ordered.map(spot=>{
    const unlocked=(state.totalCatches||0)>=spot.unlock;
    const active=state.spot===spot.id;
    const status=active?`${icon('check')}You're here`:unlocked?'Settle here':`${icon('lock')}${state.totalCatches||0} / ${spot.unlock} catches`;
    return `<article class="shore-card">
      <button class="place-card ${active?'active':''}" data-spot="${spot.id}" ${!unlocked||!canTravel?'disabled':''} aria-label="${esc(spot.name)}${unlocked?active?', current spot':'':`, unlocks after ${spot.unlock} catches`}">
        <span class="place-art ${spot.id}"><img src="${artUrl('places',spot.id)}" alt=""></span>
        <span class="place-title"><strong>${esc(spot.name)}</strong><span class="place-status">${status}</span></span>
        <span class="place-description">${esc(spot.description)}</span>
      </button>
      ${unlocked?surveyCard(state,environment,spot,canTravel):''}
    </article>`;
  }).join('')}</div><p class="modal-footer-note">${canTravel?'Catches count equally whether you keep or release them.':'Finish this cast before changing fishing spots.'}</p>`;
}
