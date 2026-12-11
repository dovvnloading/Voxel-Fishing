import { SPOTS } from '../fishing.js';
import { artUrl, esc, icon } from './shared.js';
import { fieldworkLink } from './fieldwork-link.js';

export function placesContent(state) {
  return `${fieldworkLink(state)}<div class="places-list">${SPOTS.map(spot => {
    const unlocked = (state.totalCatches || 0) >= spot.unlock;
    const active = state.spot === spot.id;
    const canTravel = ['idle','escaped'].includes(state.phase);
    return `<button class="place-card ${active?'active':''}" data-spot="${esc(spot.id)}" ${!unlocked||!canTravel?'disabled':''} aria-label="${esc(spot.name)}${unlocked ? active ? ', current spot' : '' : `, unlocks after ${spot.unlock} catches`}"><span class="place-art ${esc(spot.id)}"><img src="${artUrl('places',spot.id)}" alt=""></span><span class="place-copy"><h3>${esc(spot.name)}</h3><p>${esc(spot.description || spot.subtitle)}</p></span><span class="place-status">${active?`${icon('check')}You're here`:unlocked?'Settle here':`${icon('lock')}${Math.min(state.totalCatches||0,spot.unlock)} / ${spot.unlock} catches`}</span></button>`;
  }).join('')}</div><p class="modal-footer-note">${['idle','escaped'].includes(state.phase)?'Some fish prefer the shallows. Others wait in deeper water.':'Finish this cast before changing fishing spots.'}</p>`;
}
