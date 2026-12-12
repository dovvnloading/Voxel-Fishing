import assert from 'node:assert/strict';
import { url } from '../server-context.mjs';
import { state, ready, nextFrame, waitForBite } from '../state.mjs';
import { assertDeskControls } from './dock.mjs';

const cases = ['double-click', 'space-click', 'held-enter'];
const actions = ['keep', 'release'];
const selector = action => '#catch-card [data-action="' + action + '"]';
const credit = ({ coins, totalCatches, collection, fieldwork, streak, bestStreak }) =>
  ({ coins, totalCatches, collection, fieldwork, streak, bestStreak });

async function landFish(page) {
  await page.locator('#action-button').click();
  await waitForBite(page);
  // A fresh tutorial catch with upgraded rod/line is safe to reel continuously.
  // This goes through real controls and simulation, not a diagnostics mutation.
  await page.keyboard.down('Space');
  try {
    await page.waitForFunction(() => {
      const phase = window.stillwaterDiagnostics?.().fishing.phase;
      return phase === 'caught' || phase === 'escaped';
    }, null, { timeout: 120000 });
  } finally {
    await page.keyboard.up('Space');
  }
  const { fishing } = await state(page);
  assert.equal(fishing.phase, 'caught', 'receipt fixture failed to land a fish');
  await page.locator('#catch-card').waitFor({ state: 'visible' });
  return fishing;
}

async function assertReceiptLayout(page) {
  await assertDeskControls(page, ['#catch-card', selector('keep'), selector('release'), '.hud-bottom'], { fullyVisible: true });
  const layout = await page.locator('#catch-card').evaluate(card => {
    const plate = card.querySelector('.catch-art');
    const heading = card.querySelector('.catch-heading');
    const box = element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const button = action => {
      const node = card.querySelector('[data-action="' + action + '"]');
      const style = getComputedStyle(node);
      return { ...box(node), border: style.borderImageSource, color: style.color, font: style.fontWeight };
    };
    return { plateFirst: plate === plate.parentElement.firstElementChild,
      plate: box(plate), heading: box(heading), keep: button('keep'), release: button('release') };
  });
  assert.ok(layout.plateFirst, 'the specimen plate must lead the receipt in DOM order');
  assert.ok(layout.plate.y + layout.plate.height <= layout.heading.y + 1 ||
    layout.plate.x + layout.plate.width <= layout.heading.x + 1, 'the specimen must appear before its heading');
  assert.ok(Math.abs(layout.keep.width - layout.release.width) < 1);
  assert.ok(Math.abs(layout.keep.height - layout.release.height) < 1);
  assert.ok(layout.keep.height >= 44 && layout.release.height >= 44);
  for (const property of ['border', 'color', 'font']) {
    assert.equal(layout.keep[property], layout.release[property], 'unequal action prominence: ' + property);
  }
}

async function duplicateInput(page, button, kind) {
  if (kind === 'double-click') {
    // Coordinate-based double-click continues even when the first click hides
    // the receipt, unlike retrying a locator click on the vanished button.
    const { x, y, width, height } = await button.boundingBox();
    await page.mouse.dblclick(x + width / 2, y + height / 2);
  } else if (kind === 'space-click') {
    await button.focus();
    await page.keyboard.down('Space');
    try {
      await button.click();
    } finally {
      await page.keyboard.up('Space');
    }
  } else {
    await button.focus();
    await page.keyboard.down('Enter');
    try {
      // Playwright marks consecutive downs without an up as repeat events.
      for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
    } finally {
      await page.keyboard.up('Enter');
    }
  }
}

async function checkCombination(page, action, kind, screenshotPath) {
  const label = action + ' / ' + kind;
  const before = (await state(page)).fishing;
  const landed = await landFish(page);
  const result = landed.catchResult;
  assert.ok(result.reward > 0, label);
  assert.equal(landed.coins, before.coins + result.reward, label);
  assert.equal(landed.totalCatches, before.totalCatches + 1, label);
  assert.equal(landed.collection[result.id].count, (before.collection[result.id]?.count ?? 0) + 1, label);
  assert.equal(Object.values(landed.collection).reduce((sum, item) => sum + item.count, 0),
    Object.values(before.collection).reduce((sum, item) => sum + item.count, 0) + 1, label);
  assert.equal(landed.fieldwork.recent.length, before.fieldwork.recent.length + 1, label);
  await assertReceiptLayout(page);
  if (screenshotPath) await page.screenshot({ path: screenshotPath, animations: 'disabled', timeout: 90000 });

  // Observe only receipt clicks that reach the delegated HUD handler's
  // ancestor, so an idempotent game alone cannot hide a missing UI guard.
  await page.evaluate(() => {
    window.receiptForwardedClicks = 0;
    document.addEventListener('click', event => {
      if (event.target.closest?.('#catch-card [data-action="keep"],#catch-card [data-action="release"]')) {
        window.receiptForwardedClicks++;
      }
    });
  });
  const button = page.locator(selector(action));
  await duplicateInput(page, button, kind);
  await page.locator('#catch-card').waitFor({ state: 'hidden' });

  // Also exercise a stale event already queued against either original
  // receipt button; they remain mounted but hidden until the next catch.
  await button.dispatchEvent('click', { bubbles: true, cancelable: true, detail: 2 });
  await page.locator(selector(action === 'keep' ? 'release' : 'keep'))
    .dispatchEvent('click', { bubbles: true, cancelable: true });
  assert.equal(await page.evaluate(() => window.receiptForwardedClicks), 1, label + ': duplicate reached HUD');
  for (const name of actions) {
    assert.equal(await page.locator(selector(name)).getAttribute('aria-disabled'), 'true', label);
  }

  const { fishing: after } = await nextFrame(page);
  assert.notEqual(after.phase, 'caught', label + ': receipt did not settle');
  if (kind === 'held-enter' || kind === 'space-click') assert.equal(after.phase, 'idle', label + ': key leaked into Cast');
  const released = before.released + Number(action === 'release');
  assert.deepEqual(credit(after), credit(landed), label + ': duplicate live credit');
  assert.equal(after.released, released, label + ': duplicate release');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('stillwater.save.v1')));
  assert.deepEqual(credit(saved), credit(landed), label + ': duplicate persisted credit');
  assert.equal(saved.released, released, label + ': persisted release count');
}

// Standalone exported production check. Call checkReceipt(browser, output)
// from the review runner; isolated contexts leave scene-review saves alone.
// Each input kind starts from the same save and seeded real cast.
// Alternate actions across the six catches so every kind exercises both
// Keep and Release across the desktop and phone viewports.
export async function checkReceipt(browser, output) {
  const viewports = [{ width: 1100, height: 640 }, { width: 390, height: 844 }];
  for (const [viewportIndex, viewport] of viewports.entries()) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await context.addInitScript(() => {
      localStorage.setItem('stillwater.settings.v1', JSON.stringify({
        hour: 17.5, autoTime: false, season: 'summer', sound: false, quality: 'low', reducedMotion: true,
      }));
      localStorage.setItem('stillwater.save.v1', JSON.stringify({
        version: 1, totalCatches: 0, coins: 17, collection: {}, spot: 'willow',
        gear: { rod: 3, line: 3, lure: 0 },
      }));
    });
    try {
      for (const [caseIndex, kind] of cases.entries()) {
        const action = actions[(viewportIndex + caseIndex) % actions.length];
        await page.goto(url + '?diagnostics&seed=211', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await ready(page);
        const screenshotPath = output && kind === 'double-click'
          ? output + '/receipt-' + viewport.width + 'x' + viewport.height + '.png' : null;
        await checkCombination(page, action, kind, screenshotPath);
        assert.deepEqual(errors, []);
      }
    } finally {
      await context.close();
    }
  }
}
