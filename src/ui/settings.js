import { SCORES } from '../soundtrack.js';
import { cap, icon, switchButton } from './shared.js';

function soundSettings(environment) {
  const selections = [...SCORES, {id:'off', title:'Lake sounds only', genre:''}];
  const choices = selections.map(({id,title,genre}) =>
    `<button class="score-choice" data-music="${id}" aria-pressed="${environment.music===id}"><strong>${title}</strong>${genre ? `<small>${genre}</small>` : ''}</button>`
  ).join('');
  const levels = ['low', 'standard', 'full'].map(level =>
    `<button class="${environment.musicLevel===level?'active':''}" data-music-level="${level}" aria-pressed="${environment.musicLevel===level}">${cap(level)}</button>`
  ).join('');
  return `<div class="setting-row"><div class="setting-copy"><strong>Sound</strong><p>Music, water and fishing sounds.</p></div>${switchButton('sound',environment.sound,'Master sound')}</div>
      <fieldset class="score-picker"><legend>Soundtrack</legend><div class="score-choices">${choices}</div></fieldset>
      <div class="setting-row"><div class="setting-copy"><strong>Music level</strong></div><div class="segmented" role="group" aria-label="Music level">${levels}</div></div>`;
}

export function settingsContent(state,environment) {
  return `${soundSettings(environment)}<div class="setting-row"><div class="setting-copy"><strong>Scenery detail</strong><p>Choose a comfortable balance for your device.</p></div><div class="segmented" aria-label="Graphics quality">${['low','balanced','high'].map(quality=>`<button class="${environment.quality===quality?'active':''}" data-quality="${quality}" aria-pressed="${environment.quality===quality}">${quality==='low'?'Gentle':quality==='balanced'?'Balanced':'Beautiful'}</button>`).join('')}</div></div><div class="setting-row"><div class="setting-copy"><strong>Less motion</strong><p>A steadier view, with quieter movement and effects.</p></div>${switchButton('motion',environment.reducedMotion,'Reduce motion')}</div><div class="setting-actions"><button class="secondary-button" data-panel="help">${icon('help')}How to play</button><button class="secondary-button" data-action="photo">${icon('camera')}Scenic view</button></div><p class="modal-footer-note">Your fish, tokens, and tackle are saved on this device.<br>${state.persistenceAvailable === false ? 'Browser storage is unavailable. Progress will last for this visit.' : 'You can leave whenever you like. The lake will be here.'}</p>`;
}
