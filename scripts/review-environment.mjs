// Production browser gate. Uses test-only localStorage in isolated contexts;
// never touches the user's existing game data or the public deployment.
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { caseName, selectCases } from './review/cases.mjs';
import { url, startPreview, waitForPreview, launchBrowser, createReviewContext } from './review/server-context.mjs';
import { state, renderPerformance } from './review/state.mjs';
import { checkPlateau } from './review/checks/plateau.mjs';
import { checkScene } from './review/checks/scene.mjs';
import { checkSettings } from './review/checks/settings.mjs';
import { captureScenicView } from './review/checks/scenic.mjs';
import { checkFieldwork } from './review/checks/fieldwork.mjs';
import { checkSpeciesTarget } from './review/checks/species-target.mjs';
import { checkDesktopFishing } from './review/checks/desktop-fishing.mjs';
import { checkMobileFishing } from './review/checks/mobile-fishing.mjs';
import { checkKeyboard } from './review/checks/keyboard.mjs';
import { checkNightFloat } from './review/checks/night-float.mjs';
import { checkReceipt } from './review/checks/receipt.mjs';
import { checkCastStates } from './review/checks/cast-states.mjs';

const cases=selectCases();
const output='artifacts/environment-review';
await mkdir(output,{recursive:true});
const server=startPreview();
let browser;
const report=[];
const errors=[];

try{
  await waitForPreview();
  browser=await launchBrowser();
  if(process.env.STILLWATER_QUICK_REVIEW!=='1'&&!process.env.STILLWATER_CASES)await checkPlateau(browser,url,report,errors,output);
  for(const reviewCase of cases){
    const [spot,season,hour,quality,width,height]=reviewCase;
    const name=caseName(reviewCase);
    const {context,page,sceneErrors,performanceSamples,fishingReview,fieldworkReview}=await createReviewContext(browser,{spot,season,hour,quality,width,height});
    let castStates;
    try{
      await checkScene(page,{url,spot,season,hour,quality,name,output});
      // Use existing low-quality remaining-scene fixtures so software WebGL
      // does not starve cast input. Keep the quick first-look partition unchanged.
      if(process.env.STILLWATER_QUICK_REVIEW!=='1'&&quality==='low'&&(
        (spot==='pines'&&season==='summer'&&hour===17.5&&width===1440&&height===810)||
        (spot==='pines'&&season==='winter'&&hour===12&&width===390&&height===844)
      )){
        castStates={};
        await checkCastStates(page,name,output,castStates);
      }
      if(spot==='willow'&&season==='summer'&&hour===17.5){
        await checkSettings(page,name,output);
      }
      const {snap,metrics}=await captureScenicView(page,name,output);
      const performance=renderPerformance(snap);
      assert.ok(performance,'missing render diagnostics: '+name);
      // Preserve the original scenic screenshot before changing the fixture's settings.
      if(fieldworkReview){
        await checkFieldwork(page,name,output);
        await checkSpeciesTarget(page,name,output);
      }
      // One dedicated night cast, after preserving the original scenic frame.
      const nightFloat=spot==='willow'&&season==='winter'&&hour===23&&quality==='high'&&width===1440
        ?await checkNightFloat(page,name,output):null;
      // Exercise public controls on one full-quality desktop scene.
      if(fishingReview){
        await checkDesktopFishing(page,name,output);
      }
      // Actual phone-sized deck, including the expanded rig and fight HUD.
      if(spot==='willow'&&season==='summer'&&hour===17.5&&width===390&&height===844){
        await checkMobileFishing(page,name,output);
      }
      if (fishingReview || (spot==='willow'&&season==='summer'&&hour===17.5&&width===390&&height===844)) {
        await checkKeyboard(page,width,height);
      }
      assert.deepEqual(sceneErrors,[]);
      report.push({name,status:'pass',snapshot:snap,metrics,performance,...(nightFloat?{nightFloat}:{}),...(castStates?{castStates}:{})});
      console.log(name,'PASS',JSON.stringify(metrics));
    }catch(e){
      const failureState=await state(page).catch(()=>null);
      errors.push({name,error:String(e),cause:e.cause?String(e.cause):null,sceneErrors,fishing:failureState?.fishing??null,performance:renderPerformance(failureState),performanceSamples,...(castStates?{castStates}:{})});
      await page.screenshot({path:output+'/'+name+'-failed.png',timeout:15000}).catch(()=>{});
      console.error(name,'FAIL',e);
    }finally{await context.close();}
  }
  // Receipt review owns its contexts and must run once even when the
  // first-look desktop scene is excluded from the remaining-scenes job.
  if(!process.env.STILLWATER_QUICK_REVIEW){
    const name='receipt';
    try{
      await checkReceipt(browser,output);
      report.push({name,status:'pass'});
      console.log(name,'PASS');
    }catch(e){
      errors.push({name,error:String(e),cause:e.cause?String(e.cause):null});
      console.error(name,'FAIL',e);
    }
  }
}finally{
  await browser?.close();
  server.kill('SIGTERM');
  await writeFile(output+'/report.json',JSON.stringify({passed:report,failed:errors},null,2));
}
assert.deepEqual(errors,[],'One or more environment scenarios failed');
console.log(report.length+' production review checks passed');
