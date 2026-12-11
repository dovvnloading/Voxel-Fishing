import assert from 'node:assert/strict';
import { nextFrame } from '../state.mjs';
import { assertDock } from './dock.mjs';

export async function checkFieldwork(page,name,output){
  await page.keyboard.press('Escape');
  await nextFrame(page,s=>assert.equal(s.photoMode,false));
  await page.getByRole('button',{name:'Open your field journal'}).click();
  await page.locator('.fieldwork-entry').click();
  await assertDock(page,{panel:true});
  assert.equal(await page.locator('.fieldwork-goal').count(),13);
  assert.equal(await page.locator('.fieldwork-chance strong').innerText(),'0%');
  assert.ok(await page.getByText('Your next landed fish starts this log.',{exact:false}).isVisible());
  assert.ok(await page.locator('.dialog-body').evaluate(el=>el.scrollWidth-el.clientWidth)<=1,'Fieldwork panel has horizontal overflow');
  const suggested=await page.locator('.fieldwork-plan > strong').innerText();
  await page.screenshot({path:output+'/'+name+'-fieldwork.png',animations:'disabled',timeout:90000});
  await page.locator('[data-action="close"]').click();
  // The forecast is readable while fishing, but applying a plan is blocked.
  await page.locator('#action-button').click();
  await page.keyboard.press('f');
  assert.equal(await page.locator('[data-action="apply-fieldwork-plan"]').isDisabled(),true);
  await page.locator('[data-action="close"]').click();
  await page.locator('#cancel-cast').click();
  await page.keyboard.press('f');
  await page.locator('[data-action="apply-fieldwork-plan"]').click();
  await nextFrame(page,s=>{
    assert.ok(['spring','winter'].includes(s.season));
    assert.equal(s.hour,23);
    assert.equal(s.fishing.period,'night');
  });
  await page.keyboard.press('f');
  await assertDock(page,{panel:true});
  assert.equal(await page.locator('.fieldwork-conditions').innerText(),suggested);
  assert.ok(parseFloat(await page.locator('.fieldwork-chance strong').innerText())>0);
  assert.equal(await page.locator('[data-action="apply-fieldwork-plan"]').count(),0);
  await page.screenshot({path:output+'/'+name+'-fieldwork-applied.png',animations:'disabled',timeout:90000});
  await page.locator('[data-action="close"]').click();
}
