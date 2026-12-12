import { FISH, SPOTS, habitatNote } from '../fishing.js';
import { getFightProfile } from '../fight.js';
import { CAST_RANGES, CAST_LABELS, preferredRig } from '../angling.js';
import { esc, fishIllustration, speciesCount } from './shared.js';
import { fieldworkLink } from './fieldwork-link.js';

function recordWaters(state,fish) {
  const marks=new Set(state.collection[fish.id].waters);
  for(const {fishId,spot,zone} of state.fieldwork?.recent||[]){
    if(fishId===fish.id&&zone)marks.add(spot+'/'+zone);
  }
  const entries=SPOTS.map(({id,name})=>{
    const zones=CAST_RANGES.filter(zone=>marks.has(id+'/'+zone));
    return zones.length?'<div><dt>'+esc(name)+'</dt><dd>'+zones.map(zone=>CAST_LABELS[zone]).join(' · ')+'</dd></div>':'';
  }).join('');
  return entries?'<dl class="record-waters" aria-label="Where you landed this species">'+entries+'</dl>':'';
}

export function journalContent(state,environment,selectedFish) {
  const selected = FISH.find(fish => fish.id === selectedFish);
  const record = selected && state.collection?.[selected.id];
  const mastered=Object.values(state.collection||{}).filter(entry=>entry.mastered).length;
  const discovered=fish=>Number(!!state.collection?.[fish.id]?.count);
  const ordered=[...FISH].sort((a,b)=>discovered(b)-discovered(a));
  const detail = selected && record?.count > 0 ? `<div class="journal-detail">
    <button type="button" class="journal-back" data-action="journal-back">‹ Back to collection</button>
    ${fishIllustration(selected)}<h3 tabindex="-1">${esc(selected.name)}</h3>
    ${record.mastered?'<p class="journal-seal">Mastered · Clean hook and controlled fight</p>':''}${record.rise?'<p class="journal-seal">Signature trail complete</p>':''}
    <p>${esc(selected.lore)}</p><p class="habitat">${esc(habitatNote(selected.id))}</p>
    <div class="journal-detail-stats"><span>Largest · ${Number(record.bestWeight || 0).toFixed(2)} kg</span><span>Longest · ${Number(record.bestLength || 0).toFixed(1)} cm</span><span>${record.count} ${record.count === 1 ? 'encounter' : 'encounters'}</span><span>${esc(getFightProfile(selected.id).label)} · ${esc({near:'near casts',mid:'mid-range casts',far:'far casts'}[getFightProfile(selected.id).preferredZone])}</span><span>Preferred rig · ${esc(preferredRig(selected.id).name)}</span></div>
    ${recordWaters(state,selected)}
    <button type="button" class="secondary-button journal-target" data-action="track-species" ${state.targetFishId===selected.id||(['idle','escaped'].includes(state.phase)&&!environment.photoMode)?'':'disabled'}>${state.targetFishId===selected.id?'View target plan':'Track this species'}</button></div>` : '';
  return `${fieldworkLink(state)}<div class="journal-progress-row"><span class="journal-progress-title">${speciesCount(state)} of ${FISH.length} species · ${mastered} mastered</span><div class="progress-track"><div class="progress-fill" style="width:${speciesCount(state)/FISH.length*100}%"></div></div></div>${detail}<div class="journal-grid">${ordered.map(fish => {
    const entry = state.collection?.[fish.id];
    const found = !!entry?.count;
    return `<button class="fish-tile ${found ? 'discovered' : 'undiscovered'} ${selectedFish === fish.id ? 'selected' : ''}" data-fish="${esc(fish.id)}" ${found ? '' : 'disabled'} aria-label="${esc(found ? `${fish.name}, ${fish.rarity}, caught ${entry.count} ${entry.count===1?'time':'times'}${entry.mastered?', mastered':''}` : 'An undiscovered fish')}">${found ? `<span class="fish-tile-count">${entry.mastered?'Mastered · ':''}×${entry.count}</span>` : ''}${fishIllustration(fish,!found)}<span class="fish-tile-name">${found ? esc(fish.name) : 'Still a mystery'}</span><span class="fish-tile-rarity rarity-${esc(fish.rarity)}">${found ? esc(fish.rarity) : 'Waiting for you'}</span></button>`;
  }).join('')}</div><p class="modal-footer-note">Master a species with a clean hook and a controlled fight after the first two catches.<br>${state.persistenceAvailable===false?'Storage is unavailable. Records last for this visit.':'Your journal is saved automatically on this device.'}</p>`;
}
