import assert from 'node:assert/strict';
import { nextFrame } from '../state.mjs';
import { assertDock } from './dock.mjs';

export async function checkSettings(page,name,output){
  await page.getByRole('button',{name:'Open settings'}).click();
  await assertDock(page,{panel:true});
  await page.screenshot({path:output+'/'+name+'-settings.png',animations:'disabled',timeout:90000});
  await page.locator('[data-action="close"]').click();
  await assertDock(page);
}

export async function checkGentleQuality(page){
  await page.getByRole('button',{name:'Open settings'}).click();
  // A settings refresh must not detach the dialog's close button.
  const settingsClose=await page.locator('[data-action="close"]').elementHandle();
  const gentle=page.locator('[data-quality="low"]');
  await gentle.click();
  await nextFrame(page,s=>assert.equal(s.quality,'low'));
  assert.equal(await gentle.getAttribute('aria-pressed'),'true','Gentle quality button did not reflect the applied setting');
  assert.ok(await settingsClose.evaluate(button=>button.isConnected&&button===document.querySelector('#game-dialog .dialog-close')),'Settings refresh replaced the close button');
  await settingsClose.dispose();
  await page.locator('[data-action="close"]').click();
  await nextFrame(page,s=>{assert.equal(s.quality,'low');assert.equal(s.shadowMap,false);assert.equal(s.reflectionInterval,3);assert.equal(s.reflectionSettings.textureWidth,256);assert.equal(s.reflectionSettings.textureHeight,256);});
}
