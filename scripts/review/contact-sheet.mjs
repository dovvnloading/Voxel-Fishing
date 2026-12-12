// Manual-only production scenic review. No settings/fishing interaction checks.
import assert from 'node:assert/strict';
import { mkdir,rm,writeFile } from 'node:fs/promises';
import { contactSheetCases } from './cases.mjs';
import { url,startPreview,waitForPreview,launchBrowser,createReviewContext } from './server-context.mjs';
import { state,ready } from './state.mjs';
import { captureScenicView } from './checks/scenic.mjs';
import { stitchContactSheet } from './stitch-contact-sheet.mjs';

const cases=contactSheetCases();
const output='artifacts/environment-review/contact-sheet';
await mkdir(output,{recursive:true});
// Only remove files owned by this mode, so a local repeat cannot use stale tiles.
for(const name of [...cases.map(entry=>entry.name),'contact-sheet']){
  await rm(output+'/'+name+'.png',{force:true});
}
const server=startPreview();
let browser;
const report=[],errors=[];
try{
  await waitForPreview();
  browser=await launchBrowser();
  for(const entry of cases){
    const {name}=entry;
    let review;
    try{
      review=await createReviewContext(browser,entry);
      const {page,sceneErrors}=review;
      await page.goto(url+'?diagnostics',{waitUntil:'domcontentloaded',timeout:60000});
      await ready(page);
      const snapshot=await state(page);
      for(const key of ['spot','season','hour','quality']){
        assert.equal(snapshot[key],entry[key],name+' '+key);
      }
      assert.ok(!snapshot.contextLost);
      assert.equal(await page.locator('.render-error').count(),0);
      const {snap,metrics}=await captureScenicView(page,name,output);
      assert.deepEqual(sceneErrors,[]);
      report.push({name,status:'pass',snapshot:snap,metrics});
      console.log(name,'PASS',JSON.stringify(metrics));
    }catch(error){
      errors.push({name,error:String(error),sceneErrors:review?.sceneErrors??[],performanceSamples:review?.performanceSamples??[]});
      console.error(name,'FAIL',error);
    }finally{await review?.context.close();}
  }
  // Preserve a labelled grid even when a scene fails; the job still fails below.
  await stitchContactSheet(browser,cases,output,new Set(errors.map(entry=>entry.name)));
}finally{
  await browser?.close();
  server.kill('SIGTERM');
  await writeFile(output+'/report.json',JSON.stringify({passed:report,failed:errors},null,2));
}
assert.deepEqual(errors,[],'One or more contact-sheet scenes failed');
assert.equal(report.length,48);
console.log(report.length+' contact-sheet scenes captured');
