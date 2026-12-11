const artRoot = (import.meta.env?.BASE_URL ?? './') + 'art/';
export const artUrl = (group, name) => artRoot + group + '/' + encodeURIComponent(name) + '.webp';
export const icon = (name, cls = '') => `<img class="desk-icon ${cls}" src="${artUrl('icons',name)}" alt="" draggable="false">`;
export const gearArt = (kind, level) => `<img class="gear-art" src="${artUrl('tackle',kind+'-'+level)}" alt="" draggable="false">`;
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const cap = (value) => String(value || '').replace(/^./, (s) => s.toUpperCase());
export const speciesCount = (state) => Object.keys(state.collection || {}).filter(id => (state.collection[id]?.count || 0) > 0).length;

export function fishIllustration(fish = {}, muted = false) {
  return `<img class="fish-art${muted?' mystery':''}" src="${artUrl('fish',fish.id)}" alt="${esc(muted?'Undiscovered fish silhouette':fish.name || 'Fish')}" draggable="false">`;
}

export function switchButton(action, checked, label) {
  return `<button class="switch" role="switch" aria-checked="${!!checked}" aria-label="${esc(label)}" data-action="${action}">${checked?'On':'Off'}</button>`;
}
