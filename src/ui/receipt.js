import { FISH } from '../fishing.js';
import { CAST_LABELS, getRig } from '../angling.js';
import { esc, fishIllustration, icon } from './shared.js';

export function receiptContent(result) {
  const fish = result.fish || FISH.find(item=>item.id===result.id) || result;
  const distinction = result.newSpecies ? 'New species' : result.personalBest ? 'Personal best' : 'Catch recorded';
  return `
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
}
