import assert from 'node:assert/strict';
import { FISH, SPOTS } from '../../../src/fishing.js';

// The first three trips visit every spot. The third idle sample is the
// baseline, not an allowance for additional first-render uploads later.
const seed=42,warmup=3;
const speciesIds=new Set(FISH.map(fish=>fish.id));
const spotIds=SPOTS.map(spot=>spot.id).sort();
// Revisit every destination after warm-up; the comparable idle sample is
// always Willow, while destination/cast/scene spot IDs are checked separately.
const itinerary=['willow','pines','moonfall','willow','pines','moonfall','willow','pines','moonfall','willow'];
const tripCount=itinerary.length;
// Leave 15s of the 300s CI scenario allowance for failure capture/cleanup.
const budgetMs=285_000;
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

// Count metrics have a stricter contract than the noisy byte estimate:
// every sample in the warmed range must fit inside the original tolerance.
// Include the last warm-up sample as the first point in that range.
export function detectCountPlateau(values,options={}){
  const trend=detectPlateau(values,options);
  const tail=values.slice(trend.warmup);
  const min=Math.min(...tail),max=Math.max(...tail),spread=max-min;
  return {...trend,min,max,spread,ok:spread<=trend.tolerance};
}

// Exempt only actually drawn, uniquely identified species plates. Never
// subtract a blanket per-trip allowance or hide duplicate plates for one fish.
// Static scenery first uploaded in a new view is covered by the warm-up;
// subsequent visits to all three spots must plateau at the original tolerances.
export function plateCacheCounts(live,seenFish){
  const species=new Set(),geometryIds=new Set(),textureIds=new Set();
  for(const row of live){
    if(row.plateId==null)continue;
    assert.ok(seenFish.has(row.plateId),'unvisited species plate: '+row.plateId);
    assert.ok(!species.has(row.plateId),'duplicate live plate geometry: '+row.plateId);
    assert.ok(Number.isInteger(row.id)&&Number.isInteger(row.plateTextureId),'unidentified plate resources: '+row.plateId);
    assert.ok(!geometryIds.has(row.id)&&!textureIds.has(row.plateTextureId),'duplicate plate resource ID');
    species.add(row.plateId);geometryIds.add(row.id);textureIds.add(row.plateTextureId);
  }
  return {geometries:geometryIds.size,textures:textureIds.size,species:[...species].sort()};
}

// The actor requests art before the fight resolves, so a cancelled/released
// fish also counts as a distinct encountered species, not a landed receipt.
// Bound the actual cache independently of the drawn GPU resources: an
// undrawn entry cannot be hidden by the geometry/texture adjustment.
export function assertPlateCacheBounds(cache,cacheSize,seenFish){
  assert.ok(Number.isInteger(cacheSize)&&cacheSize>=0,'missing/invalid plate cache size');
  assert.ok(cacheSize<=FISH.length,'plate cache exceeds catalog species count');
  assert.ok(cacheSize<=seenFish.size,'plate cache exceeds distinct hooked species');
  assert.ok(cache.geometries<=cacheSize&&cache.textures<=cacheSize,
    'drawn plate resources exceed actual plate cache size');
}

// Put the standalone places panel on Willow trips 4 and 10: travel already
// uses that panel on the other spots. All panels recur after warm-up.
const panels=[
  ['.brand[data-panel="help"]','How to fish'],
  ['.weather-button[data-panel="environment"]','Time & season'],
  ['.journal-button[data-panel="journal"]','Fish journal'],
  ['.location-button[data-panel="places"]','Fishing spots'],
  ['.gear-button[data-panel="gear"]','Tackle box'],
  ['button[data-panel="settings"]','Settings'],
];

export async function checkPlateau(browser,url,report,errors,output){
  const name='long-session-resource-plateau';
  const samples=[],sceneErrors=[],seenFish=new Set();
  // Stay in the desktop layout with its visible Help control; reduce the
  // pixel workload without changing quality or skipping any UI control.
  const summary={name,seed,quality:'low',viewport:{width:960,height:660},
    clock:'seeded-stepped-real-simulation',budgetMs,warmup,firstPlateauTrip:warmup,tolerances,itinerary,
    speciesCount:FISH.length,samples,geometryTrace:[],travel:[],panelVisits:[],tripTiming:[]};
  let context,page,previousAudit;
  let step='load seeded scene';
  const started=Date.now();
  const timeout=(limit=10_000)=>{
    const left=budgetMs-(Date.now()-started);
    assert.ok(left>0,'plateau scenario exceeded its 285s work budget');
    return Math.min(left,limit);
  };
  // evaluate() has no Playwright timeout. Bound it as well as locator waits.
  const bounded=async(fn,limit=15_000)=>{
    const ms=timeout(limit);let timer;
    try{return await Promise.race([fn(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error(step+' exceeded '+ms+'ms operation budget')),ms);
    })]);}finally{clearTimeout(timer);}
  };
  try{
    context=await bounded(()=>browser.newContext({viewport:summary.viewport,deviceScaleFactor:1}));
    await bounded(()=>context.addInitScript(()=>{
      localStorage.setItem('stillwater.settings.v1',JSON.stringify({
        hour:12,autoTime:false,season:'winter',sound:false,quality:'low',reducedMotion:true
      }));
      localStorage.setItem('stillwater.save.v1',JSON.stringify({
        version:1,totalCatches:12,spot:'willow',coins:0,collection:{},
        gear:{rod:3,line:3,lure:0},rig:'float'
      }));
    }));
    page=await bounded(()=>context.newPage());
    page.on('pageerror',error=>sceneErrors.push(String(error)));
    page.on('console',message=>{
      if(message.type()==='error'&&/shader|webgl|stillwater could not initialize|GL_INVALID|Could not load panel/i.test(message.text()))
        sceneErrors.push(message.text());
    });
    const state=async()=>{
      const s=await bounded(()=>page.evaluate(()=>window.stillwaterReviewState()));
      summary.lastState={spot:s.spot,sceneSpot:s.sceneSpot,phase:s.phase,phaseTime:s.fishing.phaseTime,
        fishId:s.fishing.fish?.id,escapeReason:s.fishing.escapeReason,renderedFrames:s.renderedFrames,plate:s.plate};
      return s;
    };
    const wait=async(fn,arg,limit=10_000)=>{
      const handle=await page.waitForFunction(fn,arg,{polling:100,timeout:timeout(limit)});
      await handle.dispose();
    };
    const advance=options=>bounded(()=>page.evaluate(options=>window.stillwaterReviewStep(options),options),20_000);
    // Four actual idle draws include the throttled low-quality reflection.
    const settle=async()=>{for(let i=0;i<4;i++)await advance({seconds:.25});};
    const click=locator=>locator.click({timeout:timeout()});
    const visible=locator=>locator.waitFor({state:'visible',timeout:timeout(5_000)});
    const closed=()=>page.locator('#game-dialog[open]').waitFor({state:'hidden',timeout:timeout(5_000)});
    const panelReady=title=>wait(title=>{
      const dialog=document.querySelector('#game-dialog[open]');
      const body=dialog?.querySelector('.dialog-body');
      return dialog?.querySelector('#dialog-title')?.textContent===title&&
        body?.children.length>0&&!body.querySelector(':scope > p[role="status"]');
    },title);
    const openPanel=async(selector,title,{draw=true}={})=>{
      await click(page.locator(selector));
      await panelReady(title);
      // Exercise the open-panel GPU resize on the rotating panel visit.
      // Navigation uses the same UI but draws after the destination applies.
      if(draw)await advance({seconds:0});
    };
    const closePanel=async()=>{
      await click(page.locator('#game-dialog [data-action="close"]'));
      await closed();
      // The following four idle draws exercise the closed layout; no extra draw.
    };
    const trace=async(stage)=>{
      const audit=await bounded(()=>page.evaluate(()=>window.stillwaterGeometryAudit()));
      const priorLive=new Set(previousAudit?.live.map(row=>row.id)??[]);
      const priorScene=new Set(previousAudit?.scene.map(row=>row.id)??[]);
      const live=new Set(audit.live.map(row=>row.id)),scene=new Set(audit.scene.map(row=>row.id));
      const entry={stage,rendererCount:audit.rendererCount,sceneCount:audit.sceneCount,
        observedCount:audit.observedCount,unattributed:audit.unattributed,
        newlyRendered:audit.live.filter(row=>!priorLive.has(row.id)),
        noLongerObserved:previousAudit?.live.filter(row=>!live.has(row.id))??[],
        addedToScene:audit.scene.filter(row=>!priorScene.has(row.id)),
        removedFromScene:previousAudit?.scene.filter(row=>!scene.has(row.id))??[],
        disposed:audit.disposed,
        detached:audit.live.filter(row=>!row.inScene&&!row.plateId)};
      summary.geometryTrace.push(entry);
      previousAudit=audit;
      return audit;
    };
    const cyclePanel=async trip=>{
      const [selector,title]=panels[(trip-1)%panels.length];
      step='trip '+trip+': panel '+title;
      await openPanel(selector,title);
      const visited=[title];
      if(title==='Fish journal'){
        await click(page.locator('#game-dialog .fieldwork-entry'));
        await panelReady('Fieldwork');
        await advance({seconds:0});
        visited.push('Fieldwork');
      }
      await closePanel();
      summary.panelVisits.push({trip,panels:visited});
    };
    const travel=async(spot,trip)=>{
      await openPanel('.location-button[data-panel="places"]','Fishing spots',{draw:false});
      await click(page.locator('#game-dialog [data-spot="'+spot+'"]'));
      await closed();
      // The dialog closing is not evidence of successful travel. Check both
      // gameplay location and actual world-player location before drawing.
      await wait(spot=>{
        const s=window.stillwaterReviewState?.();
        return s?.spot===spot&&s.sceneSpot===spot&&s.phase==='idle';
      },spot,5_000);
      await advance({seconds:.25});
      const applied=await state();
      assert.equal(applied.spot,spot);
      assert.equal(applied.sceneSpot,spot);
      assert.ok(applied.cameraRemaining<.001,'destination camera not settled');
      summary.travel.push({trip,requested:spot,applied:applied.spot,sceneSpot:applied.sceneSpot,
        castTarget:applied.castTarget,renderedFrames:applied.renderedFrames});
      await trace('trip '+trip+': travel to '+spot);
    };

    await page.goto(url+'?diagnostics&seed='+seed+'&reviewStep',{waitUntil:'domcontentloaded',timeout:timeout(60_000)});
    await wait(()=>typeof window.stillwaterReviewStep==='function'&&
      typeof window.stillwaterGeometryAudit==='function',null,75_000);
    await visible(page.locator('#action-button'));
    const initial=await state();
    assert.equal(initial.seed,seed);
    assert.equal(initial.quality,'low');
    assert.equal(initial.spot,'willow');
    assert.equal(initial.sceneSpot,'willow');
    assert.equal(initial.reducedMotion,true);
    assert.ok(!initial.contextLost);
    await settle();
    await trace('initial idle');

    for(let trip=1;trip<=tripCount;trip++){
      const tripStarted=Date.now(),spot=itinerary[trip-1];
      step='trip '+trip+': travel to '+spot;
      if(spot!=='willow')await travel(spot,trip);
      const destination=await state();
      assert.equal(destination.spot,spot);
      assert.equal(destination.sceneSpot,spot);
      assert.equal(destination.phase,'idle');

      step='trip '+trip+': cast and bite';
      const action=page.locator('#action-button');
      await click(page.locator('#action-zone.idle #action-button'));
      assert.equal((await state()).phase,'casting','cast did not start');
      // Render the real cast, then advance the existing simulation until its
      // actual bite transition (or an unexpected terminal phase). Wall time
      // and software WebGL throughput cannot consume the bite window here.
      await advance({seconds:.25});
      await advance({seconds:9,until:['bite','escaped','idle']});
      const bite=await state();
      assert.equal(bite.phase,'bite','cast did not reach bite: '+bite.phase);
      assert.equal(bite.spot,spot);
      assert.equal(bite.sceneSpot,spot);
      await visible(page.locator('#bite-window'));
      const fishId=bite.fishing.fish?.id;
      assert.ok(speciesIds.has(fishId),'bite did not identify a catalog species: '+fishId);
      // Let the real asynchronous plate load finish before rendering the
      // hooked fish, without advancing gameplay while the browser loads art.
      await wait(id=>{
        const plate=window.stillwaterReviewState?.().plate;
        return plate?.id===id&&plate.ready;
      },fishId,10_000);

      step='trip '+trip+': hook and finish';
      await action.focus({timeout:timeout()});
      await bounded(()=>page.keyboard.down('Space'));
      try{
        const hooked=await state();
        assert.equal(hooked.phase,'reeling','hook input did not start fight');
        assert.equal(hooked.fishing.holding,true);
        await advance({seconds:.25});
        await advance({seconds:.25});
        await visible(page.locator('#action-zone.reeling #reel-panel'));
        const hookedAudit=await trace('trip '+trip+': hooked '+fishId);
        assert.ok(hookedAudit.live.some(row=>row.plateId===fishId&&row.plateTextureId!==null),
          'hooked species plate was not drawn');
        seenFish.add(fishId);
        if(trip%2===1){
          // Retain the original alternating full-fight/cancel coverage.
          // Bound a full fight by simulation time, not the renderer's FPS.
          for(let attempt=0;attempt<3;attempt++){
            if((await state()).phase!=='reeling')break;
            await advance({seconds:12,until:['caught','escaped']});
          }
        }
      }finally{
        // Release the physical input even if an operation exhausts the work budget.
        let timer;
        try{await Promise.race([page.keyboard.up('Space'),new Promise(resolve=>{timer=setTimeout(resolve,1000);})]);}
        finally{clearTimeout(timer);}
      }
      if(trip%2===0){
        assert.equal((await state()).phase,'reeling');
        await click(page.locator('#cancel-cast'));
      }
      const finished=await state();
      assert.ok(['caught','escaped'].includes(finished.phase),'trip did not finish: '+finished.phase);
      let outcome;
      if(finished.phase==='caught'){
        outcome='landed';
        await click(page.locator('#catch-card [data-action="keep"]'));
      }else{
        assert.ok(finished.fishing.escapeReason,'trip did not land or escape');
        outcome=finished.fishing.escapeReason;
        if(trip%2===0)assert.equal(outcome,'cancelled');
      }
      await advance({seconds:4,until:['idle']});
      assert.equal((await state()).phase,'idle','trip did not settle');
      await trace('trip '+trip+': settled '+spot);

      step='trip '+trip+': return to Willow';
      if(spot!=='willow')await travel('willow',trip);
      await cyclePanel(trip);
      step='trip '+trip+': idle sample';
      await settle();
      const {snap,plate}=await bounded(()=>page.evaluate(()=>({
        snap:window.stillwaterDiagnostics(),plate:window.stillwaterReviewState().plate
      })));
      assert.equal(snap.seed,seed);
      assert.equal(snap.spot,'willow');
      assert.equal(snap.sceneSpot,'willow');
      assert.equal(snap.phase,'idle');
      assert.equal(snap.quality,'low');
      assert.equal(snap.closeView,false);
      assert.ok(snap.cameraRemaining<.001);
      assert.ok(!snap.contextLost);
      const audit=await trace('trip '+trip+': idle sample');
      const cache=plateCacheCounts(audit.live,seenFish);
      const sample={trip,spot,castSpot:bite.spot,castSceneSpot:bite.sceneSpot,
        sampleSpot:snap.spot,sampleSceneSpot:snap.sceneSpot,fishId,outcome,renderedFrames:snap.renderedFrames,
        geometries:snap.rendererInfo?.geometries,textures:snap.rendererInfo?.textures,
        programs:snap.programs,totalBytes:snap.gpuMemory?.totalBytes,
        plateCache:{...cache,size:plate?.cacheSize,speciesCaught:seenFish.size,speciesCount:FISH.length},
        sceneGeometries:audit.sceneCount,observedGeometries:audit.observedCount,
        unattributedGeometries:audit.unattributed};
      for(const metric of Object.keys(tolerances)){
        assert.ok(Number.isFinite(sample[metric])&&sample[metric]>0,'missing/invalid '+metric+' at trip '+trip);
      }
      assert.equal(sample.geometries,audit.rendererCount,'geometry census changed between idle samples');
      sample.adjustedGeometries=sample.geometries-cache.geometries;
      sample.adjustedTextures=sample.textures-cache.textures;
      assert.ok(sample.adjustedGeometries>0&&sample.adjustedTextures>0,'invalid cache-adjusted sample');
      samples.push(sample);
      summary.tripTiming.push({trip,elapsedMs:Date.now()-tripStarted});
      console.log(name,'sample',JSON.stringify(sample));
      assert.equal(sample.unattributedGeometries,0,'unattributed GPU geometry at trip '+trip);
      assertPlateCacheBounds(cache,plate?.cacheSize,seenFish);
      assert.deepEqual(sceneErrors,[]);
    }

    step='assert plateau';
    assert.equal(samples.length,tripCount);
    assert.deepEqual([...new Set(samples.slice(0,warmup).map(s=>s.castSceneSpot))].sort(),spotIds);
    assert.deepEqual([...new Set(samples.slice(warmup).map(s=>s.castSceneSpot))].sort(),spotIds);
    assert.equal(summary.panelVisits.length,tripCount);
    assert.deepEqual([...new Set(summary.panelVisits.slice(warmup).flatMap(visit=>visit.panels))].sort(),
      [...panels.map(([,title])=>title),'Fieldwork'].sort(),'missing post-warm-up panel coverage');
    // Raw growth is informational. The adjusted counts are the actual gate:
    // no drift, transient spike or decrease outside a two-count range
    // (max minus min <= 2) from the completed warm-up through trip ten.
    // The estimated bytes retain the original noise-tolerant trend detector.
    const firstPlateauIndex=warmup-1;
    summary.rawPlateau=Object.fromEntries(Object.entries(tolerances).map(([metric,tolerance])=>
      [metric,detectPlateau(samples.map(sample=>sample[metric]),{warmup:firstPlateauIndex,tolerance})]));
    summary.plateau=Object.fromEntries(Object.entries(tolerances).map(([metric,tolerance])=>{
      const values=samples.map(sample=>metric==='geometries'?sample.adjustedGeometries:
        metric==='textures'?sample.adjustedTextures:sample[metric]);
      const detector=metric==='totalBytes'?detectPlateau:detectCountPlateau;
      return [metric,detector(values,{warmup:firstPlateauIndex,tolerance})];
    }));
    for(const [metric,result] of Object.entries(summary.plateau)){
      assert.ok(result.ok,'resource plateau failed for '+metric+': '+JSON.stringify(result));
    }
    assert.deepEqual(sceneErrors,[]);
    report.push({...summary,status:'pass',elapsedMs:Date.now()-started});
    console.log(name,'PASS',JSON.stringify(summary.plateau));
  }catch(error){
    errors.push({...summary,status:'fail',elapsedMs:Date.now()-started,step,error:String(error),sceneErrors});
    if(page)await page.screenshot({path:output+'/'+name+'-failed.png',timeout:5_000}).catch(()=>{});
    console.error(name,'FAIL',step,error);
  }finally{
    await context?.close();
  }
}
