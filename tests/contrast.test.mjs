import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The desk and paper art are textured WebPs. These conservative reference
// tones represent light cloth and dark paper/tab areas, not a pixel audit.
// Keep screenshot checks for the texture, bitmap glyphs and rendered cascade.
const cloth = '#3b3938';
const paperStock = '#c8c5c2';
const grayStock = '#aaa8a5';
const tabStock = '#807e78';

const css = ['style.css', 'interface.css']
  .map(file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'))
  .join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

// Read the actual declarations (including nested media rules); split selector
// lists outside :is()/other simple functional selectors. A missing audited
// declaration is a failure rather than silently falling back to a fixture.
const normalize = s => s.trim().replace(/\s+/g, ' ');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({
  selectors: selectors.split(/,(?![^()]*\))/).map(normalize),
  declarations: new Map(body.split(';').filter(s => s.includes(':')).map(s => {
    const colon = s.indexOf(':');
    return [s.slice(0, colon).trim(), s.slice(colon + 1).trim()];
  })),
}));

function decl(selector, property) {
  const found = rules.filter(r => r.selectors.includes(normalize(selector)) && r.declarations.has(property));
  assert.ok(found.length, 'Missing ' + property + ' on ' + selector);
  return found.at(-1).declarations.get(property);
}

function resolve(value, seen = new Set()) {
  const match = /^var\((--[\w-]+)\)$/.exec(value);
  if (!match) return value;
  assert.ok(!seen.has(match[1]), 'Circular CSS token: ' + match[1]);
  return resolve(decl(':root', match[1]), new Set([...seen, match[1]]));
}

function rgb(value) {
  if (Array.isArray(value)) return value;
  const v = resolve(value);
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(v);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    return digits.match(/../g).map(c => Number.parseInt(c, 16));
  }
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(v);
  assert.ok(rgba, 'Unsupported CSS color: ' + v);
  return rgba.slice(1, 4).map(Number).concat(rgba[4] === undefined ? 1 : Number(rgba[4]));
}

function composite(foreground, background, opacity = 1) {
  const [r, g, b, a = 1] = rgb(foreground);
  const alpha = a * opacity;
  return [r, g, b].map((c, i) => c * alpha + rgb(background)[i] * (1 - alpha));
}

function luminance(color) {
  const linear = rgb(color).slice(0, 3).map(c => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function pair(label, foreground, background, minimum = 4.5) {
  const fg = luminance(composite(foreground, background));
  const bg = luminance(background);
  const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  assert.ok(ratio >= minimum, label + ': ' + ratio.toFixed(3) + ':1 < ' + minimum + ':1');
}

const color = selector => decl(selector, 'color');
const token = name => decl(':root', name);
const onCloth = (label, fg, minimum = 4.5) => {
  pair(label + ' / desk token', fg, token('--desk'), minimum);
  pair(label + ' / light cloth', fg, cloth, minimum);
};
const onPaper = (label, fg, minimum = 4.5) => {
  pair(label + ' / paper token', fg, token('--paper'), minimum);
  pair(label + ' / dark paper', fg, paperStock, minimum);
};

test('desk, meter labels, receipt and paper text meet AA', () => {
  for (const selector of [
    ':root', '.game-dialog', '.brand-tagline', '.weather-detail', '.season-label',
    '.journal-count', '.coin-amount', '.action-subtitle', '.dialog-subtitle',
    '.dialog-eyebrow', '.section-label', '.catch-stat small', '.modal-footer-note',
    '#game .cast-choice-label', '#game .rig-hint', '#game .presentation-panel p',
    '#game .fight-footer', '.fight-header span:first-child', '#fight-move',
    '.reel-panel[data-move=tell] #fight-move', '.reel-panel[data-move=recover] #fight-move',
    '.reel-panel.final-surge #fight-move', '.presentation-panel[data-cue=ready] #presentation-cue',
    '#game .catch-skill', '#game .catch-tackle', '#game .cancel-cast',
    '#game .target-slip', '.fieldwork-note', '.fieldwork-section-heading > span',
    '.fieldwork-goal-heading > span', '.fieldwork-goal p', '.setting-copy p',
    '.help-controls', '.loading-message',
  ]) onCloth(selector, color(selector));
  // Unstyled reel labels, tension/stamina labels, receipt values and headings
  // inherit the root text color; warning tension text is assigned by the UI.
  onCloth('inherited meter and receipt text', color(':root'));
  onCloth('warning tension label', decl('#game .reel-panel.danger', 'border-color'));
  const goalBg = composite(decl('.fieldwork-goal', 'background'), cloth);
  pair('expedition text', color('.fieldwork-goal p'), goalBg);
  pair('cancel hover', color('#game .cancel-cast:hover'), decl('#game .cancel-cast:hover', 'background'));

  for (const selector of [
    '.toast', '.fish-tile', '.choice-card', '.place-card', '.upgrade-card',
    '.journal-detail', '.help-step', '.catch-art figcaption', '.rig-preview',
    '.fieldwork-entry', '.fieldwork-forecast', '.fieldwork-forecast .section-label',
    '.fieldwork-chance small', '.fieldwork-forecast .fieldwork-note',
    '.fieldwork-plan small', '.fieldwork-log-row', '.fieldwork-log-row small',
    '.key-hint', 'kbd', '.primary-button', '.score-choice',
  ]) onPaper(selector, color(selector));
  // Rarity labels, disabled mystery/place labels and descriptions inherit ink.
  pair('selected rarity label', color('.fish-tile'), grayStock);
  pair('selected environment label', color('.choice-card'), grayStock);
  pair('receipt kicker', color('.catch-kicker'), tabStock);
  pair('receipt fieldwork bonus', color('.fieldwork-catch-bonus'), tabStock);
});

test('control text and focus rings on each surface, including disabled and hover states', () => {
  assert.equal(decl('button:focus-visible::after', 'border'), '3px solid var(--focus-color)');
  onCloth('cloth focus ring', token('--focus-color'), 3);

  for (const selector of [
    '.primary-button', '.photo-exit', '.score-choice', '.rig-preview',
    '.fish-tile', '.choice-card', '.place-card', '.fieldwork-entry',
  ]) onPaper(selector + ' focus', decl(selector, '--focus-color'), 3);
  for (const selector of ['.fish-tile', '.choice-card']) {
    pair(selector + ' selected focus', decl(selector, '--focus-color'), grayStock, 3);
  }

  const brightness = value => Number(/^brightness\(([\d.]+)\)$/.exec(value)?.[1]);
  const hover = brightness(decl('button:is(.action-button,.primary-button,.secondary-button,.photo-exit,.switch,.segmented button):hover:enabled', 'filter'));
  assert.ok(Number.isFinite(hover));
  const brighten = (value, factor) => rgb(value).slice(0, 3).map(c => Math.min(255, c * factor));

  for (const selector of ['.action-button', '.segmented button.active', '.switch[aria-checked=true]', '.score-choice[aria-pressed=true]']) {
    const bg = decl(selector, 'background-color');
    assert.equal(decl(selector, 'border-image-slice'), '20', 'Red label center must expose the tested fill');
    pair(selector + ' label', color(selector), bg);
    pair(selector + ' focus', decl(selector, '--focus-color'), bg, 3);
    pair(selector + ' hover label', brighten(color(selector), hover), brighten(bg, hover));
    pair(selector + ' hover focus', brighten(decl(selector, '--focus-color'), hover), brighten(bg, hover), 3);
  }
  for (const selector of ['.secondary-button', '.switch[aria-checked=false]', '.segmented button:not(.active)', '.action-button.is-held', '.action-button:active', '.action-button:disabled', '.primary-button:disabled']) {
    pair(selector + ' label', color(selector), tabStock);
    pair(selector + ' focus', decl(selector, '--focus-color'), tabStock, 3);
    pair(selector + ' hover label', brighten(color(selector), hover), brighten(tabStock, hover));
  }

  const cast = '.cast-options button';
  const selected = cast + '[aria-pressed=true]';
  const disabled = cast + ':disabled';
  const normalBg = composite(decl(cast, 'background'), cloth);
  const hoverBg = composite(decl(cast + ':hover:not(:disabled)', 'background'), cloth);
  const selectedBg = composite(decl(selected, 'background'), cloth);
  pair('cast option', color(cast), normalBg);
  pair('cast hover', color(cast), hoverBg);
  pair('selected cast option', color(selected), selectedBg);
  pair('selected cast border', decl(selected, 'border-color'), selectedBg, 3);
  const opacity = Number(decl(disabled, 'opacity'));
  for (const bg of [normalBg, selectedBg]) {
    pair('disabled cast option', composite(composite(color(disabled), bg), cloth, opacity),
      composite(bg, cloth, opacity));
  }
  pair('cast focus', token('--focus-color'), selectedBg, 3);
  onCloth('cancel control boundary', token('--desk-edge'), 3);

  assert.equal(decl('.fieldwork-details summary:focus-visible', 'outline'), '2px solid currentColor');
  onCloth('cloth details focus', color(':root'), 3);
  onPaper('paper details focus', color('.fieldwork-forecast'), 3);
});

test('meaningful meter colors and filtered glyphs have at least 3:1', () => {
  const track = decl('.progress-track', 'background');
  onCloth('meter track', track, 3);
  for (const selector of [
    '.progress-fill', '.loading-track span', '.bite-window .progress-fill',
    '.stamina-track .progress-fill', '#game .bite-window .progress-fill',
    '#game .stamina-track .progress-fill',
  ]) pair(selector, decl(selector, 'background'), track, 3);

  const presentationTrack = decl('.presentation-track', 'background');
  const window = decl('.presentation-window', 'background');
  const needle = decl('.presentation-needle', 'background');
  onCloth('presentation track', presentationTrack, 3);
  pair('presentation window', window, presentationTrack, 3);
  pair('presentation needle / track', needle, presentationTrack, 3);
  pair('presentation needle / window', needle, window, 3);

  assert.equal(decl('.tension-needle', 'filter'), 'brightness(0) invert(1)');
  for (const selector of ['#game .reel-panel .tension-track', '#game .reel-panel.tutorial .tension-track']) {
    const zones = decl(selector, 'background').match(/#[\da-f]{6}/gi);
    assert.ok(zones && zones.length >= 3, 'Missing tension zone colors');
    for (const zone of zones) pair('tension pointer / ' + zone, '#fff', zone, 3);
  }

  const brightness = selector => {
    const match = /^brightness\(([\d.]+)\)$/.exec(decl(selector, 'filter'));
    assert.ok(match, 'Expected brightness filter on ' + selector);
    return Number(match[1]);
  };
  const darkest = selector => Array(3).fill(255 * brightness(selector));
  for (const selector of ['.primary-button .desk-icon', '.choice-card .desk-icon', '.help-step .desk-icon', '.place-status .desk-icon', '.fieldwork-entry .desk-icon']) {
    onPaper(selector, darkest(selector), 3);
  }
  pair('selected choice icon', darkest('.choice-card .desk-icon'), grayStock, 3);
  for (const selector of ['.secondary-button .desk-icon', '.primary-button:disabled .desk-icon',
    '.action-button:disabled .desk-icon', '.action-button.is-held .desk-icon', '.action-button:active .desk-icon']) {
    pair(selector, darkest(selector), tabStock, 3);
  }
  const dot = '.level-dots span';
  onPaper('filled level dot', darkest(dot), 3);
  pair('unfilled level dot', composite(darkest(dot), paperStock, Number(decl(dot, 'opacity'))), paperStock, 3);
  const silhouette = /^brightness\(0\) opacity\(([\d.]+)\)$/.exec(decl('.fish-tile .mystery', 'filter'));
  assert.ok(silhouette, 'Expected a dark mystery silhouette');
  pair('mystery silhouette', composite('#000', paperStock, Number(silhouette[1])), paperStock, 3);
});
