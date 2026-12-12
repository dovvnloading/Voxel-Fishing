import assert from 'node:assert/strict';
import { state, nextFrame, waitForBite } from '../state.mjs';
import { assertDock, assertDeskControls } from './dock.mjs';
import { assertApproachHidden, captureApproach, enableApproachMotion } from './approach.mjs';

export async function checkMobileFishing(page,name,output){
  await page.keyboard.press('Escape');
  await nextFrame(page,s=>assert.equal(s.photoMode,false));
  await assertDock(page);
  await assertDeskControls(page,['#cast-planner','#action-button','[data-rig="spinner"]'],{fullyVisible:true});
  await enableApproachMotion(page);
  await page.locator('[data-rig="bottom"]').click();
  await page.locator('[data-range="near"]').click();
  const action=page.locator('#action-button');
  const start=await action.boundingBox();
  async function assertStableAction() {
    const box=await action.boundingBox();
    for(const key of ['x','y','width','height'])assert.ok(Math.abs(box[key]-start[key])<=1,'action button moved or resized at '+key);
  }
  await page.locator('#action-button').click();
  await nextFrame(page,s=>{assert.ok(['casting','waiting','bite'].includes(s.phase));assert.equal(s.fishing.activeRig,'bottom');assert.equal(s.fishing.castZone,'near');});
  await captureApproach(page,name+'-golden-hour',output);
  await waitForBite(page);
  assert.equal((await state(page)).approach.wakeVisible,false);
  await assertDeskControls(page,['#bite-window','#action-button'],{fullyVisible:true});
  await assertStableAction();
  await page.locator('#action-button').hover();
  await page.mouse.down();
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===true,null,{timeout:15000});
  await page.mouse.up();
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
  await assertStableAction();
  await page.locator('[data-drag="light"]').click();
  await nextFrame(page,s=>assert.equal(s.fishing.fight.drag,'light'));
  await assertStableAction();
  await assertDeskControls(page,['#reel-panel','#action-button','#cancel-cast','.hud-bottom','.photo-button','#sound-button'],{fullyVisible:true});
  await page.screenshot({path:output+'/'+name+'-fight.png',animations:'disabled',timeout:90000});
  await page.locator('#cancel-cast').click();
  await nextFrame(page,s=>{assert.equal(s.fishing.escapeReason,'cancelled');assertApproachHidden(s);});
  await assertStableAction();
}
