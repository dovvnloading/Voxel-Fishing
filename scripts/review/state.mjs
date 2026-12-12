import assert from 'node:assert/strict';

export const state=page=>page.evaluate(()=>window.stillwaterDiagnostics());
export const ready=page=>page.waitForFunction(()=>window.stillwaterDiagnostics?.().renderedFrames>=3,{},{timeout:90000});
export async function nextFrame(page,check){
  const prior=(await state(page)).renderedFrames;
  await page.waitForFunction(n=>window.stillwaterDiagnostics?.().renderedFrames>n,prior,{timeout:90000});
  const snapshot=await state(page);
  assert.ok(!snapshot.contextLost);
  if(check)check(snapshot);
  return snapshot;
}

// Keep the per-scene report's performance section independent of game state.
export function renderPerformance(snapshot){
  if(!snapshot?.frameTimeMs||!snapshot.renderPassMs||!snapshot.rendererInfo)return null;
  const {frameTimeMs,renderPassMs,rendererInfo,gpuMemory,reflectionSettings}=snapshot;
  return {frameTimeMs,renderPassMs,rendererInfo,gpuMemory,...(reflectionSettings?{reflectionSettings}:{})};
}

// Fail at the phase transition that went wrong, with the real game snapshot.
export async function waitForBite(page){
  try{
    const handle=await page.waitForFunction(()=>{
      const f=window.stillwaterDiagnostics?.().fishing;
      if(!f)return false;
      if(f.phase==='bite'||['escaped','idle','caught','reeling'].includes(f.phase))return f;
      return false;
    },null,{timeout:90000});
    const f=await handle.jsonValue();await handle.dispose();
    assert.equal(f.phase,'bite','cast ended before a bite: '+JSON.stringify({phase:f.phase,escapeReason:f.escapeReason,rig:f.activeRig}));
    await page.locator('#bite-window').waitFor({state:'visible',timeout:10000});
  }catch(error){
    const snapshot=await state(page).catch(()=>null);
    throw new Error('Waiting for bite failed: '+JSON.stringify(snapshot?.fishing??null),{cause:error});
  }
}
