import { FISH, SPOTS } from '../fishing.js';
import { getFightProfile } from '../fight.js';
import { preferredRig } from '../angling.js';
import { cap, esc, fishIllustration, speciesCount } from './shared.js';
import { fieldworkLink } from './fieldwork.js';

export function journalContent(state,environment,selectedFish) {
  const selected = FISH.find(fish => fish.id === selectedFish);
  const record = selected && state.collection?.[selected.id];
  const detail = selected && record ? `<div class="journal-detail">${fishIllustration(selected)}<h3>${esc(selected.name)}</h3><p>${esc(selected.lore)}</p><p class="habitat">${esc(selected.spots.map(id=>SPOTS.find(spot=>spot.id===id).name).join(' · '))}<br>${selected.seasons.map(cap).join(' · ')} / ${selected.periods.map(cap).join(' · ')}</p><div class="journal-detail-stats"><span>Largest · ${Number(record.bestWeight || 0).toFixed(2)} kg</span><span>Longest · ${Number(record.bestLength || 0).toFixed(1)} cm</span><span>${record.count} ${record.count === 1 ? 'encounter' : 'encounters'}</span><span>${esc(getFightProfile(selected.id).label)} · ${esc({near:'near casts',mid:'mid-range casts',far:'far casts'}[getFightProfile(selected.id).preferredZone])}</span><span>Preferred rig · ${esc(preferredRig(selected.id).name)}</span></div><button type="button" class="secondary-button journal-target" data-action="track-species" ${state.targetFishId===selected.id||(['idle','escaped'].includes(state.phase)&&!environment.photoMode)?'':'disabled'}>${state.targetFishId===selected.id?'View target plan':'Track this species'}</button></div>` : '';
  return `${fieldworkLink(state)}<div class="journal-progress-row"><span class="journal-progress-title">${speciesCount(state)} of ${FISH.length} little discoveries</span><div class="progress-track"><div class="progress-fill" style="width:${speciesCount(state)/FISH.length*100}%"></div></div></div>${detail}<div class="journal-grid">${FISH.map(fish => {
    const entry = state.collection?.[fish.id];
    const found = !!entry?.count;
    return `<button class="fish-tile ${found ? 'discovered' : 'undiscovered'} ${selectedFish === fish.id ? 'selected' : ''}" data-fish="${esc(fish.id)}" ${found ? '' : 'disabled'} aria-label="${esc(found ? `${fish.name}, ${fish.rarity}, caught ${entry.count} times` : 'An undiscovered fish')}">${found ? `<span class="fish-tile-count">×${entry.count}</span>` : ''}${fishIllustration(fish,!found)}<span class="fish-tile-name">${found ? esc(fish.name) : 'Still a mystery'}</span><span class="fish-tile-rarity rarity-${esc(fish.rarity)}">${found ? esc(fish.rarity) : 'Waiting for you'}</span></button>`;
  }).join('')}</div><p class="modal-footer-note">Different seasons, times of day, and quiet corners bring different discoveries.<br>Your journal is saved automatically on this device.</p>`;
}
