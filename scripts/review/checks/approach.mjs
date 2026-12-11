import assert from 'node:assert/strict';
import { state, nextFrame } from '../state.mjs';

// Read actual scene mesh visibility through the read-only diagnostics.
// Pause with the normal settings dialog so a slow screenshot cannot use
// up the hook window on software WebGL.
export function assertApproachHidden(snapshot){
  assert.equal(snapshot.approach.shadowVisible,false,'stray fish shadow');
  assert.equal(snapshot.approach.wakeVisible,false,'stray fish wake');
}
export async function captureApproach(page,name,output){
  // Open the actual settings control in the same browser task as the
  // matching frame. A second remote click can race the bite on a busy GPU.
  await page.waitForFunction(()=>{
    const d=window.stillwaterDiagnostics?.();
    if(d?.phase!=='waiting'||!d.approach.wakeVisible||!d.approach.shadowVisible||d.approach.progress<.32)return false;
    const settings=document.querySelector('button[aria-label="Open settings"]');
    if(!settings)return false;
    settings.click();
    return true;
  },null,{timeout:90000});
  const snap=await state(page);
  assert.equal(snap.phase,'waiting','approach passed before capture');
  assert.equal(snap.approach.mode,'glide');
  assert.ok(snap.approach.shadowVisible&&snap.approach.wakeVisible);
  assert.ok(snap.approach.wakeOpacity>0&&snap.approach.shadowOpacity>0);
  assert.ok(snap.approach.shadowPosition.every(Number.isFinite));
  await page.locator('#scene-viewport').screenshot({path:output+'/'+name+'-approach.png',animations:'disabled',timeout:90000});
  const frozen=await state(page);
  assert.equal(frozen.approach.progress,snap.approach.progress,'paused encounter advanced');
  assert.equal(frozen.approach.tailBeat,snap.approach.tailBeat,'paused tail advanced');
  assert.deepEqual(frozen.approach.shadowPosition,snap.approach.shadowPosition,'paused shadow moved');
  await page.locator('[data-action="close"]').click();
}
export async function enableApproachMotion(page){
  await page.getByRole('button',{name:'Open settings'}).click();
  const toggle=page.getByRole('switch',{name:'Reduce motion'});
  if(await toggle.getAttribute('aria-checked')==='true')await toggle.click();
  await page.locator('[data-action="close"]').click();
  await nextFrame(page,s=>assert.equal(s.reducedMotion,false));
}
