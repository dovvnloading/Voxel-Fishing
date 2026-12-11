import { UPGRADES } from '../fishing.js';
import { esc, gearArt, icon } from './shared.js';

export function gearContent(state) {
  return `<div class="shop-balance">${icon('coin')}<span>${state.coins || 0} lake tokens</span></div><div class="upgrade-list">${UPGRADES.map(upgrade => {
    const level = state.gear?.[upgrade.id] || 0;
    const max = level >= (upgrade.maxLevel || 3);
    const busy = ['bite','reeling'].includes(state.phase);
    const cost = upgrade.costs[level];
    return `<div class="upgrade-card"><div class="upgrade-icon">${gearArt(upgrade.id,level)}</div><div class="upgrade-copy"><h3>${esc(upgrade.levels?.[level] || upgrade.name)}</h3><p>${esc(upgrade.description)}</p><div class="level-dots" aria-label="Level ${level} of ${upgrade.maxLevel || 3}">${Array.from({length:upgrade.maxLevel || 3},(_,i)=>`<span class="${i<level?'filled':''}"></span>`).join('')}</div></div><button class="primary-button" data-upgrade="${esc(upgrade.id)}" ${max || state.coins < cost || !['idle','escaped','caught'].includes(state.phase) ? 'disabled' : ''} aria-label="${max ? 'Fully upgraded' : `Upgrade ${esc(upgrade.name)} for ${cost} lake tokens`}">${max ? `${icon('check')}Complete` : `${icon('coin')}${cost}`}</button></div>`;
  }).join('')}</div><p class="modal-footer-note">Each catch earns lake tokens. New discoveries earn a little extra.<br>Keep a fish or release it; your rewards and journal entry stay with you. Finish your cast before changing tackle.</p>`;
}
