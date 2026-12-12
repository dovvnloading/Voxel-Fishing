import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// WP-1.7: the seed is enabled only in diagnostics mode. Keep this fixture
// independent of the scenic, keyboard and receipt scenarios.
const seed=42, tripCount=10, warmup=4;
const budgetMs=5*60_000;
const tolerances={geometries:2,textures:2,programs:2,totalBytes:2*1024*1024};

// Allow small drawdowns (e.g. a different fish plate) but not a cumulative
// upward run. Inspect suffixes as well, so an early drop cannot mask a later
// leak. Also reject sustained noisy growth, even with larger reversals.
export function detectPlateau(values,{warmup=0,tolerance=0}={}){
  assert.ok(Number.isInteger(warmup)&&warmup>=0,'invalid warm-up');
  assert.ok(Number.isFinite(tolerance)&&tolerance>=0,'invalid tolerance');
  assert.ok(Array.isArray(values)&&values.length>=warmup+3,'need at least three post-warm-up samples');
  assert.ok(values.every(value=>Number.isFinite(value)&&value>=0),'invalid resource sample');
  const tail=values.slice(warmup);
  const growth=tail.at(-1)-tail[0];
  let monotonicGrowth=false;
  for(let start=0;start<=tail.length-3;start++){
    let peak=tail[start],drawdown=0;
    for(const value of tail.slice(start+1)){
      drawdown=Math.max(drawdown,peak-value);
      peak=Math.max(peak,value);
    }
    if(tail.at(-1)-tail[start]>tolerance&&drawdown<=tolerance)monotonicGrowth=true;
  }
  const sustainedGrowth=tail.length>=4&&
    Math.min(...tail.slice(-2))-Math.max(...tail.slice(0,2))>tolerance;
  return {ok:!monotonicGrowth&&!sustainedGrowth,growth,monotonicGrowth,sustainedGrowth,warmup,tolerance};
}

const panels=[
  ['.brand[data-panel="help"]','How to fish'],
  ['.location-button[data-panel="places"]','Fishing spots'],
  ['.weather-button[data-panel="environment"]','Time & season'],
  ['.journal-button[data-panel="journal"]','Fish journal'],
  ['.gear-button[data-panel="gear"]','Tackle box'],
  ['button[data-panel="settings"]','Settings'],
];

export async function checkPlateau(browser,url,report,errors,output){
  const name='long-session-resource-plateau';
  const samples=[],sceneErrors=[];
  const summary={name,seed,quality:'low',viewport:{width:960,height:600},
    warmup,tolerances,samples};
  let context,page;
  let step='unit tests';
  const started=Date.now();
  const timeout=(limit=15_000)=>{
    const left=budgetMs-(Date.now()-started);
    assert.ok(left>0,'plateau scenario exceeded its five-minute budget');
    return Math.min(left,limit);
  };
  try{
    // npm test only discovers tests/*.test.mjs. Keep this unit test in
    // scripts/review and run it in the Environment gate without editing CI.
    execFileSync(process.execPath,['--test',fileURLToPath(new URL('./plateau.test.mjs',import.meta.url))],
      {stdio:'inherit',timeout:10_000});
    step='load seeded scene';
    context=await browser.newContext({viewport:summary.viewport,deviceScaleFactor:1});
    await context.addInitScript(()=>{
      localStorage.setItem('stillwater.settings.v1',JSON.stringify({
        hour:12,autoTime:false,season:'winter',sound:false,quality:'low',reducedMotion:true
      }));
      // All spots unlocked, upgraded rod/line for short real fights. The
      // small winter/day Willow pool bounds legitimate species-plate caching.
      localStorage.setItem('stillwater.save.v1',JSON.stringify({
        version:1,totalCatches:12,spot:'willow',coins:0,collection:{},
        gear:{rod:3,line:3,lure:0},rig:'float'
      }));
    });
    page=await context.newPage();
    page.on('pageerror',error=>sceneErrors.push(String(error)));
    page.on('console',message=>{
      if(message.type()==='error'&&/shader|webgl|stillwater could not initialize|GL_INVALID|Could not load panel/i.test(message.text()))
        sceneErrors.push(message.text());
    });
    const state=()=>page.evaluate(()=>window.stillwaterDiagnostics());
    const wait=async(fn,arg,limit=15_000)=>{
      const handle=await page.waitForFunction(fn,arg,{polling:200,timeout:timeout(limit)});
      await handle.dispose();
    };
    const frames=async(count=5)=>{
      const before=(await state()).renderedFrames;
      await wait(({before,count})=>window.stillwaterDiagnostics?.().renderedFrames>=before+count,
        {before,count},30_000);
    };
    const click=locator=>locator.click({timeout:timeout()});
    const visible=locator=>locator.waitFor({state:'visible',timeout:timeout(45_000)});
    const closed=()=>page.locator('#game-dialog[open]').waitFor({state:'hidden',timeout:timeout()});
    const panelReady=title=>wait(title=>{
      const dialog=document.querySelector('#game-dialog[open]');
      const body=dialog?.querySelector('.dialog-body');
      return dialog?.querySelector('#dialog-title')?.textContent===title&&
        body?.children.length>0&&!body.querySelector(':scope > p[role="status"]');
    },title);
    const openPanel=async(selector,title)=>{
      await click(page.locator(selector));
      await panelReady(title);
    };
    const closePanel=async()=>{
      await click(page.locator('#game-dialog [data-action="close"]'));
      await closed();
    };
    const cyclePanels=async()=>{
      for(const [selector,title] of panels){
        await openPanel(selector,title);
        await closePanel();
      }
      // Fieldwork is reached from the journal (or the F shortcut).
      await openPanel('.journal-button[data-panel="journal"]','Fish journal');
      await click(page.locator('#game-dialog .fieldwork-entry'));
      await panelReady('Fieldwork');
      await closePanel();
    };
    const travel=async spot=>{
      await openPanel('.location-button[data-panel="places"]','Fishing spots');
      await click(page.locator('#game-dialog [data-spot="'+spot+'"]'));
      await closed();
      assert.equal((await state()).spot,spot,'spot did not change');
    };

    await page.goto(url+'?diagnostics&seed='+seed,{waitUntil:'domcontentloaded',timeout:timeout(60_000)});
    await wait(()=>window.stillwaterDiagnostics?.().renderedFrames>=3,null,90_000);
    const initial=await state();
    assert.equal(initial.seed,seed);
    assert.equal(initial.quality,'low');
    assert.equal(initial.spot,'willow');
    assert.equal(initial.reducedMotion,true);
    assert.ok(!initial.contextLost);
    await visible(page.locator('#action-button'));

    for(let trip=1;trip<=tripCount;trip++){
      step='trip '+trip+': travel';
      // Warm all three views; return to the same spot for every sample.
      // Revisit the other spots after warm-up to exercise repeated travel.
      const spot=trip===2?'pines':trip===3?'moonfall':'willow';
      if(spot!=='willow')await travel(spot);
      if(trip===8){await travel('pines');await travel('moonfall');await travel('willow');}

      step='trip '+trip+': cast and bite';
      const action=page.locator('#action-button');
      await visible(page.locator('#action-zone.idle #action-button'));
      await click(action);
      await visible(page.locator('#bite-window'));
      const bite=await state();
      assert.equal(bite.phase,'bite');
      assert.equal(bite.spot,spot);
      const fishId=bite.fishing.fish?.id;
      assert.ok(fishId,'bite did not identify a fish');

      step='trip '+trip+': hook and finish';
      // Real keyboard hold, as in the desktop review. Alternate full fights
      // with the on-screen "Let fish go" action to bound CPU review time.
      await action.focus({timeout:timeout()});
      await page.keyboard.down('Space');
      try{
        await visible(page.locator('#action-zone.reeling #reel-panel'));
        if(trip%2===1){
          await wait(()=>{
            const zone=document.querySelector('#action-zone');
            return zone?.classList.contains('caught')||zone?.classList.contains('escaped')||
              zone?.classList.contains('idle');
          },null,45_000);
        }else{
          // Give the hooked model several real frames to upload resources.
          await frames(4);
        }
      }finally{await page.keyboard.up('Space');}
      if(trip%2===0){
        assert.equal((await state()).phase,'reeling');
        await click(page.locator('#cancel-cast'));
      }
      const finished=await state();
      assert.ok(['caught','escaped','idle'].includes(finished.phase),'trip did not finish: '+finished.phase);
      let outcome;
      if(finished.phase==='caught'){
        outcome='landed';
        await click(page.locator('#catch-card [data-action="keep"]'));
      }else{
        assert.ok(finished.fishing.escapeReason,'trip did not land or escape');
        outcome=finished.fishing.escapeReason;
      }

      step='trip '+trip+': panels and idle sample';
      if(spot!=='willow')await travel('willow');
      await visible(page.locator('#action-zone.idle #action-button'));
      await cyclePanels();
      // Same idle camera/viewport/quality every time, with at least one
      // low-quality reflection pass after the UI/scene has settled.
      await frames();
      const snap=await state();
      assert.equal(snap.seed,seed);
      assert.equal(snap.spot,'willow');
      assert.equal(snap.phase,'idle');
      assert.equal(snap.quality,'low');
      assert.equal(snap.closeView,false);
      assert.ok(!snap.contextLost);
      // rendererInfo exposes memory counts; programs is a top-level
      // renderer.info.programs.length snapshot in WP-7.3.
      const sample={trip,spot,sampleSpot:snap.spot,fishId,outcome,renderedFrames:snap.renderedFrames,
        geometries:snap.rendererInfo?.geometries,textures:snap.rendererInfo?.textures,
        programs:snap.programs,totalBytes:snap.gpuMemory?.totalBytes};
      samples.push(sample);
      for(const metric of Object.keys(tolerances)){
        assert.ok(Number.isFinite(sample[metric])&&sample[metric]>0,'missing/invalid '+metric+' at trip '+trip);
      }
      console.log(name,'sample',JSON.stringify(sample));
      assert.deepEqual(sceneErrors,[]);
    }

    step='assert plateau';
    assert.equal(samples.length,tripCount);
    summary.plateau=Object.fromEntries(Object.entries(tolerances).map(([metric,tolerance])=>
      [metric,detectPlateau(samples.map(sample=>sample[metric]),{warmup,tolerance})]));
    const growing=Object.entries(summary.plateau).filter(([,result])=>!result.ok).map(([metric])=>metric);
    assert.deepEqual(growing,[],'resources did not plateau: '+growing.join(', '));
    assert.deepEqual(sceneErrors,[]);
    report.push({...summary,status:'pass',elapsedMs:Date.now()-started});
    console.log(name,'PASS',JSON.stringify(summary.plateau));
  }catch(error){
    // Use the existing passed/failed report arrays so CI uploads the samples
    // even when an assertion or UI action fails partway through the run.
    errors.push({...summary,status:'fail',elapsedMs:Date.now()-started,step,error:String(error),sceneErrors});
    if(page)await page.screenshot({path:output+'/'+name+'-failed.png',timeout:10_000}).catch(()=>{});
    console.error(name,'FAIL',step,error);
  }finally{
    await context?.close();
  }
}
