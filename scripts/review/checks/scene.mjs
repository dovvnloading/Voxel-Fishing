import assert from 'node:assert/strict';
import { state, ready } from '../state.mjs';
import { assertDock } from './dock.mjs';

export async function checkScene(page,{url,spot,season,hour,quality,name,output}){
  await page.goto(url+'?diagnostics',{waitUntil:'domcontentloaded',timeout:60000});
  await ready(page);
  const snap=await state(page);
  assert.equal(snap.spot,spot);assert.equal(snap.season,season);assert.equal(snap.hour,hour);assert.equal(snap.quality,quality);
  assert.ok(snap.programs>0);assert.ok(snap.sceneryTriangles>50000&&snap.sceneryTriangles<650000);
  assert.equal(snap.skyDetail,quality==='high'?1:quality==='balanced'?.5:0);
  assert.equal(snap.shadowMap,!snap.bakedLighting&&quality!=='low');assert.equal(snap.reflectionInterval,quality==='low'?4:2);
  assert.ok(snap.camera.every(Number.isFinite)&&snap.cameraRemaining<.1);
  assert.equal(await page.locator('.render-error').count(),0);
  await assertDock(page);
  await page.screenshot({path:output+'/'+name+'-interface.png',animations:'disabled',timeout:90000});
}
