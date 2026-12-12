import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Representative light cloth and dark paper/stock tones for the textured
// surfaces. The tests guard CSS colors, not every pixel of the WebP artwork.
// CI screenshots remain necessary for bitmap glyphs, artwork and focus rings.
const cloth = '#3b3938';
const paperStock = '#c8c5c2';
const grayStock = '#aaa8a5';
const tabStock = '#807e78';

const css = ['style.css', 'interface.css']
  .map(file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'))
  .join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({
  selectors: selectors.split(/,(?![^()]*\))/).map(s => s.trim().replace(/\s+/g, ' ')),
  declarations: new Map(body.split(';').filter(s => s.includes(':')).map(s => {
    const colon = s.indexOf(':');
    return [s.slice(0, colon).trim(), s.slice(colon + 1).trim()];
  })),
}));

function decl(selector, property, optional = false) {
  const value = rules.filter(r => r.selectors.includes(selector) && r.declarations.has(property))
    .at(-1)?.declarations.get(property);
  if (!optional) assert.ok(value, 'Missing ' + property + ' on ' + selector);
  return value;
}

function resolve(value, seen = new Set()) {
  const match = /^var\((--[\w-]+)\)$/.exec(value ?? '');
  if (!match) return value;
  assert.ok(!seen.has(match[1]), 'Circular CSS token: ' + match[1]);
  return resolve(decl(':root', match[1], true), new Set([...seen, match[1]]));
}

const token = name => decl(':root', name);
// A missing custom property in a color declaration inherits the surrounding
// desk text color (e.g. the pre-existing --accent and --mint references).
function color(selector) {
  return resolve(decl(selector, 'color')) ?? resolve(decl(':root', 'color'));
}

function rgb(value) {
  if (Array.isArray(value)) return value;
  const v = resolve(value);
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(v ?? '');
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    return digits.match(/../g).map(c => Number.parseInt(c, 16));
  }
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(v ?? '');
  assert.ok(rgba, 'Unsupported or undefined CSS color: ' + value);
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

const onCloth = (label, fg, minimum = 4.5) => {
  pair(label + ' / desk token', fg, token('--desk'), minimum);
  pair(label + ' / light cloth', fg, cloth, minimum);
};
const onPaper = (label, fg, minimum = 4.5) => {
  pair(label + ' / paper fallback', fg, token('--paper'), minimum);
  pair(label + ' / dark paper', fg, paperStock, minimum);
};

test('desk labels, meter copy, receipt and paper text meet AA', () => {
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

  // Meter labels and receipt headings with no color declaration inherit this.
  onCloth('inherited meter and receipt text', color(':root'));
  for (const selector of [
    '.toast', '.fish-tile', '.choice-card', '.place-card', '.upgrade-card',
    '.journal-detail', '.help-step', '.catch-art figcaption', '.rig-preview',
    '.fieldwork-entry', '.fieldwork-forecast', '.fieldwork-forecast .section-label',
    '.fieldwork-chance small', '.fieldwork-forecast .fieldwork-note',
    '.fieldwork-plan small', '.fieldwork-log-row', '.fieldwork-log-row small',
    '.key-hint', 'kbd', '.primary-button', '.score-choice',
  ]) onPaper(selector, color(selector));

  for (const selector of ['.fish-tile', '.choice-card']) {
    pair(selector + ' selected stock', color(selector), grayStock);
  }
  // Rarity, disabled mystery/locked-place copy and catch rarity inherit ink.
  pair('journal rarity label', color('.fish-tile'), paperStock);
  pair('receipt rarity label', color('.catch-art figcaption'), paperStock);
  pair('receipt kicker', color('.catch-kicker'), tabStock);
  pair('receipt fieldwork bonus', color('.fieldwork-catch-bonus'), tabStock);

  for (const selector of [
    '.toast', '.rig-preview', '.catch-art', '.fish-tile', '.choice-card',
    '.upgrade-card', '.journal-detail', '.help-step', '.place-card', '.key-hint',
    'kbd', '.fieldwork-entry', '.fieldwork-forecast', '.fieldwork-log-row',
  ]) {
    assert.match(decl(selector, 'background'), /var\(--paper\)\s+var\(--paper-grain\)/,
      selector + ' must retain paper fallback and texture');
  }
});

test('tab ink and disabled cast labels retain text contrast', () => {
  const hover = Number(/^brightness\(([\d.]+)\)$/.exec(
    decl('button:is(.action-button,.primary-button,.secondary-button,.photo-exit,.switch,.segmented button):hover:enabled', 'filter'))?.[1]);
  assert.ok(Number.isFinite(hover));
  const brighten = value => rgb(value).slice(0, 3).map(c => Math.min(255, c * hover));
  for (const selector of [
    '.secondary-button', '.switch[aria-checked=false]', '.segmented button:not(.active)',
    '.action-button.is-held', '.action-button:active', '.action-button:disabled', '.primary-button:disabled',
  ]) {
    pair(selector, color(selector), tabStock);
    pair(selector + ' hover', brighten(color(selector)), brighten(tabStock));
  }

  const cast = '.cast-options button';
  const selected = cast + '[aria-pressed=true]';
  const disabled = cast + ':disabled';
  for (const desk of [cloth, token('--desk')]) {
    const normalBg = composite(decl(cast, 'background'), desk);
    const hoverBg = composite(decl(cast + ':hover:not(:disabled)', 'background'), desk);
    const selectedBg = composite(decl(selected, 'background'), desk);
    pair('cast label', color(cast), normalBg);
    pair('cast hover label', color(cast), hoverBg);
    pair('selected cast label', color(selected), selectedBg);
    const opacity = Number(decl(disabled, 'opacity'));
    for (const bg of [normalBg, selectedBg]) {
      pair('disabled cast label', composite(composite(color(disabled), bg), desk, opacity),
        composite(bg, desk, opacity));
    }
  }
});

test('filtered paper and tab glyphs retain 3:1 contrast', () => {
  function filteredWhite(selector) {
    const match = /^brightness\(([\d.]+)\)$/.exec(decl(selector, 'filter'));
    assert.ok(match, 'Expected brightness filter on ' + selector);
    return Array(3).fill(255 * Number(match[1]));
  }
  for (const selector of [
    '.primary-button .desk-icon', '.choice-card .desk-icon', '.help-step .desk-icon',
    '.place-status .desk-icon', '.fieldwork-entry .desk-icon',
  ]) onPaper(selector, filteredWhite(selector), 3);
  pair('selected choice glyph', filteredWhite('.choice-card .desk-icon'), grayStock, 3);
  for (const selector of [
    '.secondary-button .desk-icon', '.primary-button:disabled .desk-icon',
    '.action-button:disabled .desk-icon', '.action-button.is-held .desk-icon', '.action-button:active .desk-icon',
  ]) pair(selector, filteredWhite(selector), tabStock, 3);

  const dot = '.level-dots span';
  onPaper('filled level glyph', filteredWhite(dot), 3);
  pair('unfilled level glyph', composite(filteredWhite(dot), paperStock, Number(decl(dot, 'opacity'))), paperStock, 3);

  // Details use currentColor on both paper and cloth.
  assert.match(decl('.fieldwork-details summary:focus-visible', 'outline'), /solid currentColor/);
  onCloth('cloth details focus', color(':root'), 3);
  onPaper('paper details focus', color('.fieldwork-forecast'), 3);
});

test('authored meter and focus artwork is retained', () => {
  assert.match(decl('.progress-track', 'background'), /var\(--trough\)/);
  assert.match(decl('.loading-track', 'background'), /var\(--trough\)/);
  assert.match(decl('.progress-fill', 'background'), /var\(--float-label\)/);
  assert.match(decl('.loading-track span', 'background'), /var\(--float-label\)/);
  for (const selector of [
    '.bite-window .progress-fill', '.stamina-track .progress-fill',
  ]) assert.equal(decl(selector, 'background'), 'var(--gold)');
  for (const selector of [
    '#game .bite-window .progress-fill', '#game .stamina-track .progress-fill',
  ]) assert.equal(decl(selector, 'background'), 'var(--accent)');
  assert.match(decl('button:focus-visible::after', 'border-image'), /var\(--paper-label\)/);
  assert.equal(decl('#game .catch-skill', 'color'), 'var(--accent)');
});
