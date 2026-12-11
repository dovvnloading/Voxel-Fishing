import { icon, switchButton } from './shared.js';

export const seasons = [{id:'spring',name:'Spring',icon:'flower',note:'New beginnings'},{id:'summer',name:'Summer',icon:'sun',note:'Long, warm days'},{id:'autumn',name:'Autumn',icon:'leaf',note:'Golden & quiet'},{id:'winter',name:'Winter',icon:'snow',note:'A softer world'}];
export const periods = [{id:'dawn',name:'First light',icon:'dawn',note:'06:30'},{id:'day',name:'Daylight',icon:'sun',note:'12:00'},{id:'golden',name:'Golden hour',icon:'sunset',note:'17:30'},{id:'night',name:'After dark',icon:'moon',note:'23:00'}];

export function environmentContent(environment) {
  const period = environment.period === 'dusk' ? 'golden' : environment.period;
  return `<p class="section-label">The season</p><div class="environment-grid">${seasons.map(season=>`<button class="choice-card ${environment.season===season.id?'active':''}" data-season="${season.id}" aria-pressed="${environment.season===season.id}">${icon(season.icon)}<span>${season.name}</span><small>${season.note}</small></button>`).join('')}</div><p class="section-label">The light</p><div class="environment-grid">${periods.map(time=>`<button class="choice-card ${period===time.id?'active':''}" data-time="${time.id}" aria-pressed="${period===time.id}">${icon(time.icon)}<span>${time.name}</span><small>${time.note}</small></button>`).join('')}</div><div class="setting-row"><div class="setting-copy"><strong>Let the day drift by</strong><p>The sun keeps moving, and the lake changes with it.</p></div>${switchButton('auto-time',environment.autoTime,'Let time pass automatically')}</div><p class="modal-footer-note">Look up after dark. Some nights have a little more magic.</p>`;
}
