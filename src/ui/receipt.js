import { FISH, SPOTS } from '../fishing.js';
import { TRAILS } from '../shore-trails.js';
import { CAST_LABELS, getRig } from '../angling.js';
import { esc, fishIllustration, icon } from './shared.js';

const settlementButton = 'button[data-action="keep"],button[data-action="release"]';

// The HUD renders this element afresh for each catch and delegates clicks to
// its existing root handler. Claim the first click before it reaches that
// handler; do not set native disabled yet, since the HUD checks it and needs
// to restore focus synchronously when the receipt closes.
if (typeof customElements !== 'undefined' && !customElements.get('catch-receipt-actions')) {
  customElements.define('catch-receipt-actions', class extends HTMLElement {
    #settled = false;

    constructor() {
      super();
      this.addEventListener('click', event => {
        const button = event.target.closest?.(settlementButton);
        if (!button) return;
        if (this.#settled || !this.closest('#catch-card.visible')) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        this.#settled = true;
        for (const action of this.querySelectorAll(settlementButton)) {
          action.setAttribute('aria-disabled', 'true');
        }
        // A second physical click can now hit the newly revealed Cast button.
        // Suppress only the continuation of this click sequence at the same
        // point, never a fresh click (detail === 1).
        if (event.detail === 1) {
          const { clientX, clientY } = event;
          this.ownerDocument.addEventListener('click', next => {
            if (next.detail > 1 && Math.abs(next.clientX - clientX) <= 4 &&
                Math.abs(next.clientY - clientY) <= 4) {
              next.preventDefault();
              next.stopImmediatePropagation();
            }
          }, { capture: true, once: true });
        }
      }, { capture: true });

      this.addEventListener('keydown', event => {
        const button = event.target.closest?.(settlementButton);
        const key = event.key;
        if (!button || (key !== 'Enter' && key !== ' ')) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat || this.#settled || !this.closest('#catch-card.visible')) return;

        // Focus moves out of the receipt on settlement. Consume the remainder
        // of this physical key press even if the next keydown targets Cast.
        // Enter activates on down; Space activates on up, like native buttons.
        const doc = this.ownerDocument;
        const held = new AbortController();
        const options = { capture: true, signal: held.signal };
        doc.addEventListener('keydown', next => {
          if (next.key !== key) return;
          next.preventDefault();
          next.stopImmediatePropagation();
        }, options);
        doc.addEventListener('keyup', next => {
          if (next.key !== key) return;
          next.preventDefault();
          next.stopImmediatePropagation();
          held.abort();
          if (key === ' ' && !this.#settled && this.closest('#catch-card.visible') &&
              doc.activeElement === button) button.click();
        }, options);
        doc.defaultView.addEventListener('blur', () => held.abort(), { once: true, signal: held.signal });
        if (key === 'Enter') button.click();
      }, { capture: true });
    }
  });
}

export function receiptContent(result) {
  const fish = result.fish || FISH.find(item=>item.id===result.id) || result;
  const distinction = result.newSpecies ? 'New species' : result.personalBest ? 'Personal best' : 'Catch recorded';
  const milestones=[
    result.rise&&TRAILS[result.rise].title+' complete',
    result.surveyReady&&'Survey complete · Signature fish ready',
    result.rigsUnlocked&&'Spinner, Bottom and reel drag unlocked',
    ...(result.unlocked||[]).map(id=>SPOTS.find(spot=>spot.id===id)?.name+' unlocked'),
  ].filter(Boolean);
  return `
      <div class="catch-summary">
        <figure class="catch-art">${fishIllustration(fish)}<figcaption class="catch-rarity">${esc(fish.rarity)}</figcaption></figure>
        <div class="catch-heading"><p class="catch-kicker">${distinction}${result.expeditionBonus?` · <span class="fieldwork-catch-bonus" title="${esc(result.fieldworkCompleted.join(' · '))}" aria-label="${esc(result.fieldworkCompleted.join(', '))}: ${result.expeditionBonus} bonus tokens included">Fieldwork +${result.expeditionBonus}</span>`:''} </p><h2 class="catch-name">${esc(fish.name || result.name)}</h2></div>
      </div>
      ${milestones.length?`<p class="catch-milestone">${esc(milestones.join(' · '))}</p>`:''}
      <div class="catch-stats">
        <div class="catch-stat"><strong>${Number(result.weight||0).toFixed(2)} kg</strong><small>Weight</small></div>
        <div class="catch-stat"><strong>${Number(result.length||0).toFixed(1)} cm</strong><small>Length</small></div>
        <div class="catch-stat"><strong>+${result.reward||0}</strong><small>Tokens</small></div>
      </div>
      ${result.skillBonus ? `<p class="catch-skill">${result.mastered?'Mastered · ':''}${result.hookRating==='clean'?'Clean hook':''}${result.hookRating==='clean'&&result.skillBonus===4?' · ':''}${result.skillBonus===4||result.hookRating!=='clean'?'Controlled fight':''} · +${result.skillBonus} skill tokens (included)</p>` : ''}<p class="catch-tackle">${esc(getRig(result.rig).name)} rig${result.castZone?' · '+esc(CAST_LABELS[result.castZone])+' cast':''}${result.lureWorked?' · timed twitch':''}${result.targetMatched?' · Target caught':''}</p><catch-receipt-actions class="catch-actions"><button type="button" class="primary-button" data-action="release">${icon('release')}Release</button><button type="button" class="primary-button" data-action="keep">${icon('check')}Keep</button></catch-receipt-actions>`;
}
