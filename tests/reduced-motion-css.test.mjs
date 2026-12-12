import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// PostCSS is already installed and lockfile-pinned through Vite.
import postcss from 'postcss';

const scope = ':root.reduced-motion';
const coveredPseudos = ['before', 'after', 'backdrop'];
const guardSelectors = [scope, scope + ' *', ...coveredPseudos.flatMap(pseudo => [
  scope + '::' + pseudo, scope + ' *::' + pseudo,
])].sort();
const guardValues = new Map([
  ['animation', 'none'],
  ['transition', 'none'],
  ['scroll-behavior', 'auto'],
]);

function auditMotion(roots) {
  const guards = [];
  for (const root of roots) {
    root.walkRules(rule => {
      const selectors = rule.selectors.map(selector => selector.trim()).sort();
      if (JSON.stringify(selectors) === JSON.stringify(guardSelectors)) guards.push(rule);
    });
  }
  assert.equal(guards.length, 1, 'Missing or duplicate universal reduced-motion guard');
  const [guard] = guards;
  assert.equal(guard.parent.type, 'root', 'Reduced-motion guard must be unconditional');
  assert.equal(guard.nodes.filter(node => node.type !== 'comment').length, guardValues.size);
  for (const [property, value] of guardValues) {
    const declarations = guard.nodes.filter(node => node.type === 'decl' && node.prop === property);
    assert.equal(declarations.length, 1, 'Missing reduced-motion override for ' + property);
    assert.equal(declarations[0].value, value);
    assert.ok(declarations[0].important, property + ' must override normal declarations');
  }

  // A universal important shorthand covers all normal shorthand/longhand
  // declarations, including rules inside responsive media queries. Reject
  // anything that can evade that guarantee rather than silently allow it.
  for (const root of roots) {
    root.walkAtRules('media', rule => {
      assert.doesNotMatch(rule.params, /prefers-reduced-motion/i,
        'CSS must follow the saved game setting, not an independent OS media query');
    });
    root.walkDecls(decl => {
      if (decl.parent === guard) return;
      const property = decl.prop.toLowerCase();
      const motion = /^(?:-[a-z]+-)?(?:animation|transition)(?:-|$)|^scroll-behavior$/.test(property);
      const where = (decl.source.input.file || 'CSS') + ':' + decl.source.start.line + ' ' + decl.toString();
      if (property === 'all' && decl.important) {
        assert.fail('Important all shorthand can bypass reduced motion: ' + where);
      }
      if (!motion) return;
      assert.ok(!decl.important, 'Competing important motion declaration: ' + where);
      assert.ok(!property.startsWith('-'), 'Audit vendor-prefixed motion explicitly: ' + where);
      // Universal element selectors do not match pseudo-elements. Check the
      // whole rule ancestry, including future nested selectors.
      for (let parent = decl.parent; parent && parent.type !== 'root'; parent = parent.parent) {
        if (parent.type !== 'rule') continue;
        for (const match of parent.selector.matchAll(/::([\w-]+)|:(before|after|first-line|first-letter)\b/gi)) {
          const pseudo = (match[1] || match[2]).toLowerCase();
          assert.ok(coveredPseudos.includes(pseudo), 'Uncovered pseudo-element ' + pseudo + ': ' + where);
        }
      }
    });
  }
}

function parseFile(file) {
  const url = new URL('../src/' + file, import.meta.url);
  return postcss.parse(readFileSync(url, 'utf8'), { from: url.pathname });
}

test('all interface CSS motion is covered by the game reduced-motion rule', () => {
  auditMotion(['style.css', 'interface.css'].map(parseFile));
});

// Exercise the audit even if a stylesheet currently has no motion rules.
const fixtureGuard = guardSelectors.join(', ') + ' { animation: none !important; transition: none !important; scroll-behavior: auto !important; }';
const auditFixture = (...sheets) => auditMotion(sheets.map(css => postcss.parse(css)));

test('audit covers ordinary motion, responsive rules, keyframes and dialog pseudo-elements', () => {
  auditFixture(fixtureGuard, `
    .toast { animation: enter 1s; }
    @keyframes enter { from { opacity: 0; } to { opacity: 1; } }
    @media (max-width: 600px) { .meter { transition-duration: 1s; } }
    dialog::backdrop { animation-name: enter; }
    button::after { transition: opacity 1s; }
  `);
});

test('audit rejects missing guards and declarations that escape the guard', () => {
  assert.throws(() => auditFixture('.toast { animation: enter 1s; }'), /Missing or duplicate/);
  assert.throws(() => auditFixture(fixtureGuard.replace('transition: none !important', 'transition: none')), /must override/);
  assert.throws(() => auditFixture(fixtureGuard, '.toast { animation: enter 1s !important; }'), /Competing important/);
  assert.throws(() => auditFixture(fixtureGuard, 'dialog::backdrop { transition-duration: 2s !important; }'), /Competing important/);
  assert.throws(() => auditFixture(fixtureGuard, 'li::marker { animation: enter 1s; }'), /Uncovered pseudo-element/);
  assert.throws(() => auditFixture(fixtureGuard, '@media (prefers-reduced-motion: reduce) { * { transition: none; } }'), /saved game setting/);
});
