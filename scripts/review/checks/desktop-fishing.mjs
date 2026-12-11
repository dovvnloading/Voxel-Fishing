import assert from 'node:assert/strict';
import { state, nextFrame, waitForBite } from '../state.mjs';
import { assertDock, assertDeskControls } from './dock.mjs';
import { assertApproachHidden, captureApproach, enableApproachMotion } from './approach.mjs';

export async function checkDesktopFishing(page,name,output){
  await page.keyboard.press('Escape');
  await nextFrame(page,s=>assert.equal(s.photoMode,false));
  await assertDock(page);
  await page.getByRole('button',{name:'Open settings'}).click();
  // A settings refresh must not detach the dialog's close button.
  const settingsClose=await page.locator('[data-action="close"]').elementHandle();
  await page.locator('[data-quality="low"]').click();
  await nextFrame(page,s=>assert.equal(s.quality,'low'));
  assert.ok(await settingsClose.evaluate(button=>button.isConnected&&button===document.querySelector('#game-dialog .dialog-close')),'Settings refresh replaced the close button');
  await settingsClose.dispose();
  await page.locator('[data-action="close"]').click();
  await nextFrame(page,s=>{assert.equal(s.quality,'low');assert.equal(s.shadowMap,false);assert.equal(s.reflectionInterval,4);});
  // The full-resolution desktop scene and dock were already verified.
  // Exercise timed controls in a real, smaller desktop viewport so the
  // CPU-only WebGL renderer cannot starve the interaction clock.
  await page.setViewportSize({width:1100,height:640});
  await assertDock(page);
  await page.getByRole('button',{name:'Change the time and season'}).click();
  await page.locator('[data-season="winter"]').click();
  await page.locator('[data-time="night"]').click();
  await page.locator('[data-action="close"]').click();
  await nextFrame(page,s=>{assert.equal(s.season,'winter');assert.equal(s.hour,23);});
  await page.locator('[data-rig="spinner"]').click();
  await page.keyboard.press('Digit3');
  assert.equal(await page.locator('[data-range="far"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-rig="spinner"]').getAttribute('aria-pressed'),'true');
  await page.locator('#action-button').click();
  await nextFrame(page,s=>{assert.ok(['casting','waiting','bite'].includes(s.phase));assert.equal(s.fishing.castZone,'far');assert.equal(s.fishing.activeRig,'spinner');});
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.presentation?.cue==='ready',null,{timeout:90000});
  // Regression: the on-screen button must twitch the spinner, not only Space.
  await page.locator('#action-button').click();
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.presentation?.used===true,null,{timeout:15000});
  // Exercise the real fishing HUD and physical input, not a debug mutation.
  await waitForBite(page);
  const stillBite=await state(page);
  assert.equal(stillBite.reducedMotion,true);
  assert.equal(stillBite.approach.mode,'stationary');
  assert.equal(stillBite.approach.wakeVisible,false);
  assert.equal(stillBite.approach.shadowVisible,true);
  await assertDeskControls(page,['#bite-window','#action-button']);
  await page.keyboard.down('Space');
  await page.waitForFunction(()=>{const f=window.stillwaterDiagnostics?.().fishing;return f?.phase==='reeling'&&f.holding&&f.progress>.1;},null,{timeout:30000});
  await page.keyboard.up('Space');
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
  const reducedFight=await state(page);
  assertApproachHidden(reducedFight);
  assert.equal(reducedFight.surface.wakeTriangles,0,'reduced-motion retrieval produced a wake');
  assert.ok(reducedFight.surface.activeWaves<=reducedFight.surface.waveLimit);
  assert.equal(reducedFight.surface.tackle.rig,'spinner');
  assert.equal(reducedFight.surface.tackle.hooked,true);
  assert.ok(reducedFight.surface.tackle.attachmentError<.0001);
  assert.ok(reducedFight.surface.tackle.leaderLength>0);
  assert.ok(reducedFight.surface.mouthPosition?.every(Number.isFinite));
  assert.ok(reducedFight.surface.tackle.end.every((v,i)=>Math.abs(v-reducedFight.surface.mouthPosition[i])<.0001),'leader detached from fish mouth');
  assert.ok(await page.locator('#stamina-meter').isVisible());
  assert.equal((await state(page)).closeView,true,'hook should automatically focus the fishing camera');
  await page.keyboard.press('KeyC');
  assert.equal((await state(page)).closeView,false,'C should back out during a fight');
  await page.keyboard.press('KeyC');
  assert.equal((await state(page)).closeView,true,'C should re-enter the close view during a fight');
  await assertDeskControls(page,['#reel-panel','#stamina-meter','#action-button','#cancel-cast']);
  await page.screenshot({path:output+'/'+name+'-1100x640-fight.png',animations:'disabled',timeout:90000});
  const before=(await state(page)).fishing.progress;
  await page.locator('#action-button').hover();
  await page.mouse.down();
  await page.waitForFunction(p=>{const f=window.stillwaterDiagnostics?.().fishing;return f?.holding&&f.progress>p;},before,{timeout:30000});
  await page.mouse.up();
  await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
  await page.locator('#cancel-cast').click();
  await nextFrame(page,s=>{assert.equal(s.phase,'escaped');assert.equal(s.closeView,false);assert.equal(s.fishing.escapeReason,'cancelled');assert.equal(s.fishing.totalCatches,12);assert.equal(s.fishing.coins,0);});
  assertApproachHidden(await state(page));
  // Complete a second cast through the actual DOM and keyboard input.
  await enableApproachMotion(page);
  await page.locator('[data-rig="float"]').click();
  assert.equal(await page.locator('[data-rig="float"]').getAttribute('aria-pressed'),'true');
  await page.locator('#action-button').click();
  await nextFrame(page,s=>{assert.ok(['casting','waiting','bite'].includes(s.phase),'second cast did not start: '+s.phase);assert.equal(s.fishing.activeRig,'float');});
  await captureApproach(page,name+'-night',output);
  await waitForBite(page);
  assert.equal((await state(page)).approach.wakeVisible,false);
  await page.keyboard.down('Space');
  let held=true;
  try{
    for(let transition=0;transition<100;transition++){
      const handle=await page.waitForFunction(held=>{
        const f=window.stillwaterDiagnostics?.().fishing;
        if(!f)return false;
        if(f.phase!=='reeling'&&f.phase!=='bite')return {done:true,phase:f.phase};
        if(f.phase!=='reeling')return false;
        const fight=f.fight;
        const shaking=fight.move==='run'&&fight.attack==='shake';
        const running=fight.move==='run'&&!shaking;
        const rest=running||f.tension>.64||(fight.move==='tell'&&fight.attack!=='shake'&&f.tension>.38)||(shaking&&f.tension>.50);
        const want=held?!rest:f.tension<.22&&!running;
        return want!==held?{done:false,want}:false;
      },held,{timeout:120000});
      const change=await handle.jsonValue();await handle.dispose();
      if(change.done){assert.equal(change.phase,'caught');break;}
      held=change.want;
      if(held)await page.keyboard.down('Space');else await page.keyboard.up('Space');
    }
  }finally{await page.keyboard.up('Space');}
  const landed=(await state(page)).fishing;
  assert.equal(landed.phase,'caught');assert.equal(landed.totalCatches,13);
  const surface=(await state(page)).surface;
  assert.equal(surface.wakeTriangles,0,'landed fish left a retrieval wake');
  assert.ok(surface.peakWakeTriangles>0&&surface.peakWakeTriangles<=152,'normal-motion retrieval wake did not render within its bound');
  assert.ok(surface.peakActiveWaves>0&&surface.peakActiveWaves<=surface.waveLimit,'wave response slots did not activate within quality limit');
  assert.ok(Number.isFinite(surface.tailPhase));
  assert.equal(surface.tackle.visible,false,'tackle should hide on landing');
  assert.ok(surface.seasonWater.every(Number.isFinite));
  assert.equal((await state(page)).closeView,true,'landed fish should retain close framing');
  assert.ok(landed.coins>0);assert.equal(landed.coins,landed.catchResult.reward);
  assert.equal(landed.catchResult.expeditionBonus,12);
  const bonus=page.locator('.fieldwork-catch-bonus');
  assert.equal(await bonus.innerText(),'FIELDWORK +12'); // receipt uses CSS uppercase
  assert.equal(await bonus.getAttribute('aria-label'),'Pier regular: 12 bonus tokens included');
  assert.equal(landed.collection[landed.catchResult.id].count,1);
  await assertDeskControls(page,['#catch-card','[data-action="keep"]','[data-action="release"]']);
  await page.screenshot({path:output+'/'+name+'-1100x640-catch.png',animations:'disabled',timeout:90000});
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>{const r=document.querySelector('#world').getBoundingClientRect();return Math.abs(r.width-390)<1&&Math.abs(r.height-window.stillwaterDiagnostics().viewport[1])<1;});
  await assertDeskControls(page,['#catch-card','[data-action="keep"]','[data-action="release"]','.hud-bottom','.photo-button','#close-view-button'],{fullyVisible:true});
  const receiptOverlap=await page.evaluate(()=>document.querySelector('.catch-card').getBoundingClientRect().bottom-document.querySelector('.hud-bottom').getBoundingClientRect().top);
  assert.ok(receiptOverlap<=1,'Bonus receipt overlaps navigation');
  await page.screenshot({path:output+'/'+name+'-390x844-bonus-catch.png',animations:'disabled',timeout:90000});
  // The same toggle must remain usable alongside the phone catch receipt.
  await page.locator('#close-view-button').click();
  assert.equal(await page.locator('#close-view-button').getAttribute('aria-pressed'),'false');
  assert.equal((await state(page)).phase,'caught');
  await page.locator('#close-view-button').click();
  assert.equal(await page.locator('#close-view-button').getAttribute('aria-pressed'),'true');
  // Actually resolve the bonus receipt at phone size, not just on desktop.
  await page.locator('[data-action="keep"]').click();
  await nextFrame(page,s=>{assert.equal(s.phase,'idle');assert.equal(s.closeView,false);assert.equal(s.fishing.coins,landed.coins);});
  await page.setViewportSize({width:1100,height:640});
  const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')));
  assert.equal(persisted.totalCatches,13);assert.equal(persisted.coins,landed.coins);
  assert.equal(persisted.fieldwork.progress['pier-regular'],3);
  assert.equal(persisted.fieldwork.recent.length,1);
  assert.equal(persisted.fieldwork.recent[0].fishId,landed.catchResult.id);
  await page.keyboard.press('f');
  await assertDock(page,{panel:true});
  assert.equal(await page.locator('.fieldwork-log-row').count(),1);
  assert.ok(await page.locator('.fieldwork-log-row').getByText(landed.catchResult.name,{exact:true}).isVisible());
  await page.locator('[data-action="close"]').click();
}
