import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { startPreview,waitForPreview,launchBrowser,createReviewContext,url } from './server-context.mjs';
import { state } from './state.mjs';

// Single seeded frames, including the legacy path on a failed asset load.
const preview=startPreview();
let browser;
try{
  await mkdir('artifacts/lighting',{recursive:true});
  await waitForPreview();
  browser=await launchBrowser();
  for(const [spot,season,hour,quality,baked] of [
    ['willow','summer',17.5,'high',true],
    ['willow','summer',17.5,'high',false],
    ['pines','autumn',6.5,'balanced',true],
    ['moonfall','winter',22,'low',true],
  ]){
    const {context,page,sceneErrors}=await createReviewContext(browser,{spot,season,hour,quality,width:1280,height:720});
    try{
      if(!baked)await page.route('**/lighting/lake.bin',route=>route.fulfill({status:503,body:''}));
      page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,2000));});
      await page.goto(url+'?diagnostics&seed=42&reviewStep',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.stillwaterReviewStep||document.querySelector('.render-error'),null,{timeout:90000});
      const snap=await state(page);
      const label=spot+(baked?'-baked':'-fallback');
      console.log(label,snap.rendererInfo,{baked:snap.bakedLighting,shadows:snap.shadowMap});
      await page.screenshot({path:'artifacts/lighting/'+label+'.png',animations:'disabled',timeout:60000});
      assert.deepEqual(sceneErrors,[]);
      assert.equal(snap.bakedLighting,baked);
      assert.equal(snap.shadowMap,!baked);
      assert.equal(snap.contextLost,false);
      assert.equal(snap.sceneSpot,spot);
    }finally{await context.close();}
  }
}finally{
  await browser?.close();
  preview.kill();
}
