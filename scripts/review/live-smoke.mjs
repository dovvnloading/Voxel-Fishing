import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { launchBrowser } from './server-context.mjs';
import { ready, state, nextFrame } from './state.mjs';
import { screenshot } from './screenshot.mjs';
import { isFatalConsoleMessage } from './live-smoke-helpers.mjs';

const liveUrl='https://dovvnloading.github.io/Voxel-Fishing/';
const output='artifacts/live-smoke';

// Retry propagation only, before loading any game code. Never retry away a
// browser exception, a shader failure, or a failed cast on the expected build.
async function waitForPublishedBuild(expectedIndex){
  const attempts=12;
  let reason='not yet checked';
  for(let attempt=1;attempt<=attempts;attempt++){
    const url=new URL(liveUrl);
    url.searchParams.set('diagnostics','');
    url.searchParams.set('smoke',Date.now()+'-'+attempt);
    try{
      const response=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
      const body=Buffer.from(await response.arrayBuffer());
      if(!response.ok)reason='HTTP '+response.status;
      else if(!response.headers.get('content-type')?.includes('text/html'))reason='expected HTML';
      else if(expectedIndex&&!expectedIndex.equals(body))reason='Pages still serves a different index';
      else return url.href;
    }catch(error){reason=String(error);}
    console.log('Pages attempt '+attempt+'/'+attempts+': '+reason);
    if(attempt<attempts)await delay(5000);
  }
  throw new Error('Live Pages build not available: '+reason);
}

await mkdir(output,{recursive:true});
const errors=[];
function recordError(message){
  errors.push(message);
  console.error(message);
}
let browser,page,reached;
try{
  // Manual dispatch checks the currently published site, without tying it to
  // an unrelated checkout. Automatic runs supply the exact deployed index.
  const expectedIndex=process.env.STILLWATER_EXPECTED_INDEX
    ?await readFile(process.env.STILLWATER_EXPECTED_INDEX):null;
  if(expectedIndex)assert.ok(expectedIndex.length,'Expected Pages index is empty');
  const url=await waitForPublishedBuild(expectedIndex);
  browser=await launchBrowser();
  // Fresh storage and default settings: exercise the first-time player UI.
  // The modest desktop viewport matches the CPU-rendered fishing review.
  const context=await browser.newContext({viewport:{width:1100,height:640},deviceScaleFactor:1});
  page=await context.newPage();
  page.on('pageerror',error=>recordError('pageerror: '+String(error)));
  page.on('console',message=>{
    if(isFatalConsoleMessage(message.type(),message.text(),{
      sourceUrl:message.location().url,documentUrl:page.url(),
    })){
      recordError('console '+message.type()+': '+message.text());
    }
  });
  page.on('crash',()=>recordError('Chromium page crashed'));

  const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  assert.ok(response?.ok(),'Live navigation failed: '+response?.status());
  const served=new URL(response.url());
  assert.equal(served.origin+served.pathname,liveUrl,'Unexpected Pages destination');
  if(expectedIndex)assert.ok(expectedIndex.equals(await response.body()),'Browser received a different Pages index after propagation check');
  await ready(page);
  await page.locator('#loading.loaded').waitFor({state:'attached',timeout:15000});
  const initial=await state(page);
  if(expectedIndex)assert.equal(initial.bakedLighting,true,'Live lake light field did not load');
  assert.ok(initial.programs>0,'No rendered WebGL programs');
  assert.ok(!initial.contextLost,'WebGL context lost');
  assert.equal(initial.phase,'idle','Fresh game must be ready to cast');
  assert.equal(await page.locator('.render-error').count(),0);
  assert.deepEqual(errors,[],'Errors while loading the live scene');

  // One actual click; diagnostics are read-only and never drive the game.
  await page.getByRole('button',{name:'Cast line',exact:true}).click({timeout:15000});
  const transition=await page.waitForFunction(()=>{
    const phase=window.stillwaterDiagnostics?.().fishing?.phase;
    return ['waiting','bite'].includes(phase)&&document.getElementById('action-zone')?.classList.contains(phase)?phase:false;
  },null,{timeout:90000});
  reached=await transition.jsonValue();
  await transition.dispose();
  await nextFrame(page);
  await screenshot(page,'cast',output);
  assert.equal(await page.locator('.render-error').count(),0);
  assert.ok(!(await state(page)).contextLost,'WebGL context lost after casting');
  assert.deepEqual(errors,[],'Errors during the live cast');
}catch(error){
  console.error('Live smoke failed',error);
  if(page)await page.screenshot({path:output+'/failed.png',timeout:15000}).catch(screenshotError=>console.error('Failure screenshot unavailable',screenshotError));
  throw error;
}finally{
  await browser?.close();
}
assert.deepEqual(errors,[],'Errors before browser shutdown');
console.log('Live smoke passed: cast reached '+reached);
