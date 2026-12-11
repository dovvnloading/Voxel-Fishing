import assert from 'node:assert/strict';
import { nextFrame } from '../state.mjs';
import { assertDeskControls } from './dock.mjs';

export async function checkSpeciesTarget(page,name,output){
  // A discovered Willow-only fish links the journal to an actual travel,
  // tackle and conditions plan from Pinehaven, on desktop and mobile.
  await page.getByRole('button',{name:'Open your field journal'}).click();
  await page.locator('[data-fish="bluegill"]').click();
  await page.locator('[data-action="track-species"]').click();
  const target=page.locator('.species-target');
  assert.equal(await target.locator('.fieldwork-chance > strong').innerText(),'0%');
  const best=await target.locator('.fieldwork-plan > p > strong').innerText();
  assert.ok(parseFloat(best)>0);
  assert.ok(await target.getByText('Willow Pier',{exact:false}).isVisible());
  assert.ok(await page.locator('.dialog-body').evaluate(el=>el.scrollWidth-el.clientWidth)<=1,'Target plan has horizontal overflow');
  await page.screenshot({path:output+'/'+name+'-species-target.png',animations:'disabled',timeout:90000});
  await page.locator('[data-action="apply-species-plan"]').click();
  await nextFrame(page,s=>{
    assert.equal(s.spot,'willow');
    assert.equal(s.fishing.targetFishId,'bluegill');
    assert.equal(s.phase,'idle');
    assert.ok(['spring','summer','autumn'].includes(s.season));
  });
  await assertDeskControls(page,['#target-slip','#action-button'],{fullyVisible:true});
  await page.locator('#target-slip').click();
  assert.equal(await target.locator('.fieldwork-chance > strong').innerText(),best);
  assert.equal(await page.locator('[data-action="apply-species-plan"]').count(),0);
  await page.locator('[data-action="close"]').click();
  await page.locator('#action-button').click();
  await page.keyboard.press('f');
  assert.equal(await page.locator('[data-action="clear-species-target"]').isDisabled(),true);
  await page.locator('[data-action="close"]').click();
  await page.locator('#cancel-cast').click();
  await page.keyboard.press('f');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')).targetFishId),'bluegill');
  await page.locator('[data-action="clear-species-target"]').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')).targetFishId),null);
  await page.locator('[data-action="close"]').click();
  assert.equal(await page.locator('#target-slip').isVisible(),false);
}
