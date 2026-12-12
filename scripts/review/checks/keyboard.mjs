import assert from 'node:assert/strict';
import { ready, nextFrame } from '../state.mjs';

const modal = page => page.locator('#game-dialog');
const closeButton = page => modal(page).locator('.dialog-close');

async function focused(locator, description) {
  assert.ok(await locator.evaluate(element => document.activeElement === element),
    'Unexpected keyboard focus: ' + description);
}

async function tabTo(page, locator) {
  for (let i = 0; i < 32; i++) {
    if (await locator.evaluate(element => document.activeElement === element)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab could not reach ' + locator);
}

async function openFrom(page, opener, loadedContent) {
  // Anchor the walk at the keyboard-accessible lake, not at the desired button.
  await page.locator('#world').focus();
  await tabTo(page, opener);
  await page.keyboard.press('Enter');
  await modal(page).waitFor({state:'visible'});
  await modal(page).locator(loadedContent).first().waitFor({state:'visible'});
  await focused(closeButton(page), 'initial dialog close button');
}

async function escapeTo(page, opener) {
  await page.keyboard.press('Escape');
  await modal(page).waitFor({state:'hidden'});
  assert.equal(await modal(page).evaluate(dialog => dialog.open), false);
  await focused(opener, 'restored panel opener');
}

async function walkPanel(page, name, selectors) {
  // Expected order is authored per panel, independently of the application's
  // tab-stop helper. Only unavailable (disabled/hidden/absent optional) controls
  // are skipped. Read-only content has its own keyboard scroll stop.
  const stops = [closeButton(page)];
  for (const selector of selectors) {
    const matches = modal(page).locator(selector);
    for (let i = 0; i < await matches.count(); i++) {
      const control = matches.nth(i);
      if (await control.isVisible() && await control.isEnabled()) stops.push(control);
    }
  }
  if (stops.length === 1) stops.push(modal(page).locator('.dialog-body'));
  await focused(stops[0], name + ': initial focus');
  for (let i = 1; i < stops.length; i++) {
    await page.keyboard.press('Tab');
    await focused(stops[i], name + ': forward stop ' + i + ' (' + stops[i] + ')');
  }
  await page.keyboard.press('Tab');
  await focused(stops[0], name + ': forward wrap');
  for (let i = stops.length - 1; i >= 0; i--) {
    await page.keyboard.press('Shift+Tab');
    await focused(stops[i], name + ': reverse stop ' + i + ' (' + stops[i] + ')');
  }
  assert.equal(await modal(page).evaluate(dialog => dialog.matches(':modal')), true, name + ': not modal');
}

const orders = {
  journal: ['.fieldwork-entry','[data-action="journal-back"]','[data-action="track-species"]','[data-fish="reed-minnow"]','[data-fish="bluegill"]'],
  gear: ['[data-upgrade="rod"]','[data-upgrade="line"]','[data-upgrade="lure"]'],
  places: ['.fieldwork-entry',...['willow','pines','moonfall'].flatMap(spot=>[
    `[data-spot="${spot}"]`,...['near','mid','far','rise'].map(range=>`[data-shore="${spot}/${range}"]`),
  ])],
  fieldwork: ['[data-panel="journal"]','[data-panel="places"]','[data-action="apply-species-plan"]','[data-action="clear-species-target"]','.fieldwork-forecast summary','[data-action="apply-fieldwork-plan"]','.dialog-body > details summary'],
  settings: ['[data-action="sound"]','[data-music="docklight"]','[data-music="cutbank-waltz"]','[data-music="porch-radio"]','[data-music="under-blue-ice"]','[data-music="the-narrows"]','[data-music="off"]','[data-music-level="low"]','[data-music-level="standard"]','[data-music-level="full"]','[data-quality="low"]','[data-quality="balanced"]','[data-quality="high"]','[data-action="motion"]','[data-panel="help"]','[data-action="photo"]'],
  environment: ['[data-season="spring"]','[data-season="summer"]','[data-season="autumn"]','[data-season="winter"]','[data-time="dawn"]','[data-time="day"]','[data-time="golden"]','[data-time="night"]','[data-action="auto-time"]'],
  help: [],
};

export async function checkKeyboard(page, width, height) {
  // The original screenshot/fishing checks have finished. Reload only this
  // isolated review context with a small, affordable/discovered journal fixture.
  await page.setViewportSize({width,height});
  await page.evaluate(() => sessionStorage.setItem('stillwater.keyboard-review','1'));
  await page.reload({waitUntil:'domcontentloaded',timeout:60000});
  await ready(page);
  await nextFrame(page,s => {
    assert.equal(s.phase,'idle');
    assert.equal(s.fishing.coins,45);
    assert.equal(s.fishing.collection['bluegill'].count,1);
  });

  const dialog = modal(page);
  const journal = page.locator('.journal-button');
  await openFrom(page,journal,'.journal-grid');
  assert.equal(await dialog.locator('[data-fish]:enabled').count(),2);
  await walkPanel(page,'journal',orders.journal);
  const bluegill = dialog.locator('[data-fish="bluegill"]');
  await tabTo(page,bluegill);
  await page.keyboard.press('Enter');
  await dialog.locator('[data-action="track-species"]').waitFor({state:'visible'});
  await focused(dialog.locator('.journal-detail h3'),'selected species detail');
  await page.keyboard.press('Shift+Tab');
  await focused(dialog.locator('[data-action="journal-back"]'),'back to collection');
  await page.keyboard.press('Enter');
  await focused(bluegill,'returned to the selected fish');
  await page.keyboard.press('Shift+Tab');
  await focused(dialog.locator('[data-fish="reed-minnow"]'),'previous discovered fish');
  await page.keyboard.press('Tab');
  await focused(bluegill,'next discovered fish');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const track = dialog.locator('[data-action="track-species"]');
  await focused(track,'new journal detail action');
  await page.keyboard.press('Enter');
  await dialog.locator('.fieldwork-nav').waitFor({state:'visible'});
  await walkPanel(page,'fieldwork',orders.fieldwork);
  const odds = dialog.locator('.fieldwork-forecast summary');
  await tabTo(page,odds);
  await page.keyboard.press('Space');
  assert.equal(await odds.evaluate(summary => summary.parentElement.open),true,'keyboard could not expand bite odds');
  await escapeTo(page,journal); // The link inside the replaced panel no longer exists.

  const world = page.locator('#world');
  await world.focus();
  await page.keyboard.press('KeyF');
  await dialog.locator('.fieldwork-nav').waitFor({state:'visible'});
  await focused(closeButton(page),'shortcut opens fieldwork at the close button');
  await escapeTo(page,world);

  const places = page.locator('.location-button');
  await openFrom(page,places,'.places-list');
  assert.equal(await dialog.locator('[data-spot]:enabled').count(),3);
  await walkPanel(page,'places',orders.places);
  await escapeTo(page,places);

  const settings = page.locator('.hud [data-panel="settings"]');
  await openFrom(page,settings,'.score-picker');
  await walkPanel(page,'settings',orders.settings);
  const quality = dialog.locator('[data-quality="low"]');
  await tabTo(page,quality);
  await page.keyboard.press('Enter');
  await nextFrame(page,s => assert.equal(s.quality,'low'));
  await focused(quality,'settings refresh retains the selected quality control');
  const help = dialog.locator('[data-panel="help"]');
  await tabTo(page,help);
  await page.keyboard.press('Enter');
  await dialog.locator('.help-steps').waitFor({state:'visible'});
  await walkPanel(page,'help',orders.help);
  await escapeTo(page,settings);

  const environment = page.locator('.weather-button');
  await openFrom(page,environment,'.environment-grid');
  await walkPanel(page,'environment',orders.environment);
  const autumn = dialog.locator('[data-season="autumn"]');
  await tabTo(page,autumn);
  await page.keyboard.press('Enter');
  await nextFrame(page,s => assert.equal(s.season,'autumn'));
  await focused(autumn,'environment refresh retains the selected season');
  await escapeTo(page,environment);

  const gear = page.locator('.gear-button');
  await openFrom(page,gear,'.upgrade-list');
  assert.equal(await dialog.locator('[data-upgrade]:enabled').count(),3);
  await walkPanel(page,'tackle',orders.gear);
  await escapeTo(page,gear);
  // A purchase can disable the focused control and replace the HUD lure
  // preview. Exercise both restoration paths without affecting the real save.
  const rigPreview = page.locator('.rig-preview');
  const gearOpener = await rigPreview.isVisible() ? rigPreview : gear;
  await openFrom(page,gearOpener,'.upgrade-list');
  const lure = dialog.locator('[data-upgrade="lure"]');
  await tabTo(page,lure);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#game-dialog [data-upgrade="lure"]')?.disabled);
  const heading = lure.locator('xpath=..').locator('h3');
  await focused(heading,'disabled upgrade leaves focus on its heading');
  await page.keyboard.press('Tab');
  await focused(closeButton(page),'Tab after the last upgrade heading wraps');
  await walkPanel(page,'unaffordable tackle',orders.gear);
  await page.keyboard.press('Enter'); // Keyboard activation of the close button, too.
  await dialog.waitFor({state:'hidden'});
  await focused(gearOpener,'restored tackle opener after its refresh');

  // A modal Escape must not also be interpreted as retrieve/let go.
  const cast = page.locator('#action-button');
  await world.focus();
  await tabTo(page,cast);
  await page.keyboard.press('Enter');
  await nextFrame(page,s => assert.ok(['casting','waiting','bite'].includes(s.phase)));
  await page.keyboard.press('KeyF');
  await dialog.locator('.fieldwork-nav').waitFor({state:'visible'});
  const before = await page.evaluate(() => window.stillwaterDiagnostics().phase);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  const after = await page.evaluate(() => window.stillwaterDiagnostics().phase);
  assert.ok(['casting','waiting','bite'].includes(before) && ['casting','waiting','bite'].includes(after),
    'Escape closing the modal cancelled the cast: ' + before + ' -> ' + after);
  await page.keyboard.press('Escape');
  await nextFrame(page,s => assert.ok(['idle','escaped'].includes(s.phase)));
}

// The existing desktop fishing check lands a real fish, then resizes the
// same receipt to 390x844. It calls this at both sizes before resolving it.
export async function checkReceiptKeyboard(page) {
  const keep = page.locator('#catch-card [data-action="keep"]');
  const release = page.locator('#catch-card [data-action="release"]');
  const journal = page.locator('.journal-button');
  await keep.waitFor({state:'visible'});
  await focused(keep,'receipt focuses the existing default Keep action');
  await page.keyboard.press('Shift+Tab');
  await focused(release,'receipt Release precedes Keep');
  await page.keyboard.press('Tab');
  await focused(keep,'receipt Release -> Keep');
  await page.keyboard.press('Tab');
  await focused(journal,'non-modal receipt does not trap focus');
  await page.keyboard.press('Enter');
  await modal(page).locator('.journal-grid').waitFor({state:'visible'});
  await escapeTo(page,journal);
  await page.keyboard.press('Shift+Tab');
  await focused(keep,'return from navigation to receipt');
}

export async function dismissReceiptKeyboard(page) {
  await page.keyboard.press('Escape');
  await page.locator('#catch-card').waitFor({state:'hidden'});
  await focused(page.locator('#action-button'),'receipt dismissal restores cast control');
}
