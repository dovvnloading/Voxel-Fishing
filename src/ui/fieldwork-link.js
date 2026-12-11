import { expeditionSummary } from '../fieldwork.js';
import { icon } from './shared.js';

export function fieldworkLink(state) {
  const goals=expeditionSummary(state.fieldwork);
  return '<button class="fieldwork-entry" data-panel="fieldwork"><span>'+icon('book')+
    '<span><strong>Fieldwork</strong><small>Expeditions, forecast & recent catches</small></span></span><span class="fieldwork-entry-count">'+goals.filter(goal=>goal.complete).length+' / '+goals.length+icon('chevron')+'</span></button>';
}
