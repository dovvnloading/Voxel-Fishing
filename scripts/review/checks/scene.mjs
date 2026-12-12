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
  assert.equal(snap.shadowMap,quality!=='low');assert.equal(snap.reflectionInterval,{high:1,balanced:2,low:3}[quality]);
  const mirror=snap.reflectionSettings;
  assert.equal(mirror.quality,quality);assert.equal(mirror.interval,snap.reflectionInterval);
  const size=(mirror.mobile?{high:384,balanced:320,low:256}:{high:512,balanced:384,low:256})[quality];
  assert.equal(mirror.textureWidth,size);assert.equal(mirror.textureHeight,size);
  assert.ok(mirror.updates>0);assert.deepEqual(mirror.culledLayers,[1]);
  assert.ok(mirror.culledByCategory.nails>0&&mirror.culledByCategory.reeds>0&&mirror.culledByCategory['small-rocks']>0);
  assert.ok(snap.camera.every(Number.isFinite)&&snap.cameraRemaining<.1);
  assert.equal(await page.locator('.render-error').count(),0);
  await assertDock(page);
  await page.screenshot({path:output+'/'+name+'-interface.png',animations:'disabled',timeout:90000});
}
