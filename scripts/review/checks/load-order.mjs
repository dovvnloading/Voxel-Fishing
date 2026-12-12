import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { startupArtPlan, isDeferredArt } from '../../../src/asset-url.js';
import { FISH } from '../../../src/fishing.js';
import { url, createReviewContext } from '../server-context.mjs';
import { ready, state, nextFrame } from '../state.mjs';
import { isFatalConsoleMessage } from '../live-smoke-helpers.mjs';

function artOf(url){
  const match=/\/(?:(public-[a-f0-9]{16})\/)?art\/([^/]+)\/([^/]+)\.webp$/.exec(new URL(url).pathname);
  return match?{directory:match[1]??null,group:match[2],name:match[3]}:null;
}
const deferred=entry=>entry.art&&isDeferredArt(entry.art.group,entry.art.name);
const isPlate=(url,name)=>{const art=artOf(url);return art?.group==='places'&&art.name===name;};
const activePhases=['casting','waiting','bite'];
async function reachedWater(page){
  const handle=await page.waitForFunction(()=>{
    const phase=window.stillwaterDiagnostics?.().fishing.phase;
    return ['waiting','bite'].includes(phase)&&document.getElementById('action-zone')?.classList.contains(phase)?phase:false;
  },null,{timeout:90000});
  const phase=await handle.jsonValue();
  await handle.dispose();
  await nextFrame(page);
  return phase;
}

// Isolated cold production page; no diagnostic writes or fake game actions.
// The caller retains evidence even if an assertion fails, in report.json.
export async function checkLoadOrder(browser,evidence){
  const {context,page}=await createReviewContext(browser,{
    spot:'willow',season:'summer',hour:17.5,quality:'low',width:1100,height:640,
  });
  const waterfall=evidence.waterfall=[];
  const milestones=evidence.milestones={};
  const aborted=evidence.aborted=[];
  const consoleErrors=evidence.consoleErrors=[];
  const fatalErrors=evidence.fatalErrors=[];
  const requests=new Map(),started=performance.now();
  let stage='startup',allowAbort;
  const castStarted=new Promise(resolve=>{allowAbort=resolve;});
  const elapsed=()=>Math.round(performance.now()-started);
  const mark=name=>{milestones[name]={atMs:elapsed(),requestCount:waterfall.length};};

  page.on('request',request=>{
    const entry={order:waterfall.length+1,stage,url:request.url(),type:request.resourceType(),
      art:artOf(request.url()),startedMs:elapsed(),endedMs:null,status:null,failure:null};
    requests.set(request,entry);
    waterfall.push(entry);
  });
  page.on('response',response=>{
    const entry=requests.get(response.request());
    if(entry)entry.status=response.status();
  });
  page.on('requestfinished',request=>{
    const entry=requests.get(request);
    if(entry)entry.endedMs=elapsed();
  });
  page.on('requestfailed',request=>{
    const entry=requests.get(request);
    if(entry){entry.endedMs=elapsed();entry.failure=request.failure()?.errorText??'failed';}
  });
  page.on('pageerror',error=>fatalErrors.push({type:'pageerror',text:String(error)}));
  page.on('crash',()=>fatalErrors.push({type:'crash',text:'Chromium page crashed'}));
  page.on('console',message=>{
    const type=message.type(),text=message.text(),sourceUrl=message.location().url;
    if(type==='error')consoleErrors.push({type,text,sourceUrl});
    if(isFatalConsoleMessage(type,text,{sourceUrl,documentUrl:page.url()})){
      fatalErrors.push({type,text,sourceUrl});
    }
  });

  try{
    // Block just the Pinehaven plate. Hold its first request until the public
    // Cast control has started a cast, then abort the real network download.
    await page.route(requestUrl=>isPlate(requestUrl,'pines'),async route=>{
      await castStarted;
      const phase=(await state(page).catch(()=>null))?.phase??null;
      aborted.push({stage,phase,url:route.request().url(),atMs:elapsed()});
      await route.abort('failed');
    });
    await page.goto(url+'?diagnostics&seed=72',{waitUntil:'domcontentloaded',timeout:60000});
    await ready(page);
    await page.locator('#loading.loaded').waitFor({state:'attached',timeout:15000});
    mark('ready');
    assert.equal((await state(page)).phase,'idle');
    const startup=waterfall.filter(entry=>entry.art);
    for(const [group,name] of startupArtPlan()){
      assert.ok(startup.some(entry=>entry.art.group===group&&entry.art.name===name),
        'core art did not start before first interaction: '+group+'/'+name);
    }
    assert.ok(!startup.some(deferred),'optional art requested before first interaction');
    assert.deepEqual(fatalErrors,[]);

    stage='cast';
    mark('firstInput');
    await page.locator('#action-button').click();
    // The catch model starts loading its one species plate as soon as the
    // cast begins, before the hook/receipt. Read the actual encounter from
    // diagnostics, not the seed or the requested asset URL.
    const encounter=await page.waitForFunction(phases=>{
      const fishing=window.stillwaterDiagnostics?.().fishing;
      return phases.includes(fishing?.phase)&&fishing.fish?.id
        ?{phase:fishing.phase,species:fishing.fish.id}:false;
    },activePhases,{timeout:90000});
    const cast=await encounter.jsonValue();
    await encounter.dispose();
    evidence.allowedPreJournalSpecies=[cast.species];
    assert.ok(FISH.some(fish=>fish.id===cast.species),'unknown cast species: '+cast.species);
    const failed=page.waitForEvent('requestfailed',{
      predicate:request=>isPlate(request.url(),'pines'),timeout:30000,
    });
    allowAbort();
    await failed;
    mark('abortDuringCast');
    assert.equal(aborted[0]?.stage,'cast');
    assert.ok(activePhases.includes(aborted[0]?.phase),'Pinehaven download was not aborted during an active cast');
    evidence.castPhase=await reachedWater(page);
    assert.ok(waterfall.some(entry=>isPlate(entry.url,'pines')&&entry.failure),'missing failed request in waterfall');
    if(!waterfall.some(entry=>isPlate(entry.url,'moonfall')&&entry.endedMs!==null&&!entry.failure)){
      await page.waitForEvent('requestfinished',{
        predicate:request=>isPlate(request.url(),'moonfall'),timeout:30000,
      });
    }
    assert.ok(waterfall.some(entry=>isPlate(entry.url,'moonfall')&&entry.stage==='cast'&&entry.status>=200&&entry.status<400),
      'Moonfall was not independently prefetched after interaction');
    assert.equal(await page.locator('.render-error').count(),0);

    // Return through the real cancel control, then exercise the existing
    // lazy journal. Its art must first appear only now.
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>['idle','escaped'].includes(window.stillwaterDiagnostics?.().phase),
      null,{timeout:15000});
    // Snapshot all requests before opening the journal, including any
    // late-arriving cast request. Only the actual encounter is exempt.
    const earlyFish=waterfall.filter(entry=>entry.art?.group==='fish');
    evidence.preJournalFishSpecies=[...new Set(earlyFish.map(entry=>entry.art.name))];
    assert.deepEqual(evidence.preJournalFishSpecies.filter(id=>!evidence.allowedPreJournalSpecies.includes(id)),[],
      'unrelated fish art loaded before the journal');
    stage='journal';
    mark('journalOpened');
    await page.locator('.journal-button').click();
    await page.waitForFunction(count=>{
      const images=[...document.querySelectorAll('.journal-grid .fish-art')];
      return images.length===count&&images.every(img=>img.complete&&img.naturalWidth>0);
    },FISH.length,{timeout:60000});
    for(const fish of FISH){
      // The encounter's plate may already be cached; every other species
      // must make its first request only when the journal is opened.
      if(evidence.preJournalFishSpecies.includes(fish.id))continue;
      const first=waterfall.find(entry=>entry.art?.group==='fish'&&entry.art.name===fish.id);
      assert.equal(first?.stage,'journal','missing or premature on-demand journal request: '+fish.id);
    }
    await page.locator('.dialog-close').click();

    // The same blocked URL is needed by the map panel: its existing image
    // fallback must be usable, and travel and a second real cast must work.
    stage='places';
    await page.locator('.location-button').click();
    await page.waitForFunction(()=>{
      const image=document.querySelector('[data-spot="pines"] .place-art img');
      return image?.dataset.fallback==='1'&&image.complete&&image.naturalWidth>0;
    },null,{timeout:30000});
    evidence.fallback=await page.locator('[data-spot="pines"] .place-art img').evaluate(img=>img.src);
    assert.match(evidence.fallback,/\/art\/icons\/pine\.webp$/);
    await page.locator('[data-spot="pines"]').click();
    await page.waitForFunction(()=>window.stillwaterDiagnostics?.().spot==='pines',null,{timeout:15000});
    mark('pinehavenSelected');
    stage='remote-cast';
    await page.locator('#action-button').click();
    evidence.remoteCastPhase=await reachedWater(page);
    assert.equal(await page.locator('.render-error').count(),0);
    assert.ok(!(await state(page)).contextLost);
    const art=waterfall.filter(entry=>entry.art);
    const directory=art[0]?.art.directory;
    assert.ok(directory&&art.every(entry=>entry.art.directory===directory),'art must share the content-hashed public directory');
    assert.deepEqual(fatalErrors,[],'live-smoke fatal console or page errors');
  }finally{
    allowAbort();
    await page.unrouteAll({behavior:'wait'}).catch(()=>{});
    await context.close();
  }
  assert.deepEqual(fatalErrors,[],'live-smoke fatal errors before context shutdown');
}
