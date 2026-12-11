import assert from 'node:assert/strict';
import { nextFrame } from '../state.mjs';
import { assertDock } from './dock.mjs';
import { screenshot } from '../screenshot.mjs';

export async function captureScenicView(page,name,output){
  await page.keyboard.press('p');
  const snap=await nextFrame(page,s=>assert.equal(s.photoMode,true));
  await assertDock(page,{photo:true});
  const metrics=await screenshot(page,name,output);
  return {snap,metrics};
}
