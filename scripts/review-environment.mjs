// Production browser gate. Uses test-only localStorage in isolated contexts;
// never touches the user's existing game data or the public deployment.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir,writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const output='artifacts/environment-review';
await mkdir(output,{recursive:true});
const url='http://127.0.0.1:4173/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit'});
let browser;
const report=[];
const errors=[];
const allCases=[
  ['willow','summer',17.5,'high',1501,505],
  ['willow','spring',6.5,'high',1440,810],
  ['willow','summer',12,'balanced',1440,810],
  ['willow','summer',17.5,'high',1920,855],
  ['willow','winter',23,'high',1440,810],
  ['pines','autumn',6.5,'balanced',1440,810],
  ['pines','summer',17.5,'low',1440,810],
  ['pines','winter',12,'high',1440,810],
  ['pines','autumn',23,'balanced',1440,810],
  ['moonfall','summer',6.5,'low',1440,810],
  ['moonfall','autumn',12,'balanced',1440,810],
  ['moonfall','winter',17.5,'high',1440,810],
  ['moonfall','spring',23,'high',1440,810],
  ['willow','summer',17.5,'balanced',390,844],
  ['pines','winter',12,'low',390,844],
  ['moonfall','autumn',23,'balanced',390,844],
  ['willow','autumn',17.5,'high',1920,720],
];
const firstLookCases = new Set([0, 2, 3, 13]);
const cases = allCases.filter((_, index) => {
  if (process.env.STILLWATER_QUICK_REVIEW === '1') return firstLookCases.has(index);
  if (process.env.STILLWATER_REMAINING_SCENES === '1') return !firstLookCases.has(index);
  return true;
});
const state=page=>page.evaluate(()=>window.stillwaterDiagnostics());
const ready=page=>page.waitForFunction(()=>window.stillwaterDiagnostics?.().renderedFrames>=3,{},{timeout:90000});
async function nextFrame(page,check){
  const prior=(await state(page)).renderedFrames;
  await page.waitForFunction(n=>window.stillwaterDiagnostics?.().renderedFrames>n,prior,{timeout:90000});
  const snapshot=await state(page);
  assert.ok(!snapshot.contextLost);
  if(check)check(snapshot);
  return snapshot;
}
async function assertDock(page,{photo=false,panel=false}={}){
  await page.waitForFunction(()=>{
    const d=window.stillwaterDiagnostics?.();
    const rect=document.querySelector('#world').getBoundingClientRect();
    return d&&d.viewport[0]>0&&d.viewport[1]>0&&Math.abs(d.cameraAspect-d.viewport[0]/d.viewport[1])<.001
      &&Math.abs(rect.width-d.viewport[0])<=1&&Math.abs(rect.height-d.viewport[1])<=1;
  });
  const b=await page.evaluate(()=>{
    const box=selector=>{
      const el=document.querySelector(selector),r=el.getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,visible:getComputedStyle(el).display!=='none'&&r.width>0&&r.height>0};
    };
    return {scene:box('#scene-viewport'),canvas:box('#world'),desk:box('#ui'),hud:box('.hud'),action:box('#action-zone'),catchCard:box('#catch-card'),dialog:box('#game-dialog'),width:innerWidth,height:innerHeight,diagnostics:window.stillwaterDiagnostics(),
      controls:[...document.querySelectorAll('.hud button')].filter(e=>e.getClientRects().length).map(e=>{
        const r=e.getBoundingClientRect();return {label:e.getAttribute('aria-label')||e.textContent,left:r.left,right:r.right,top:r.top,bottom:r.bottom};
      })};
  });
  const overlap=(a,c)=>Math.max(0,Math.min(a.right,c.right)-Math.max(a.left,c.left))*Math.max(0,Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top));
  assert.ok(b.scene.width>0&&b.scene.height>0,'scene collapsed');
  assert.ok(Math.abs(b.canvas.width-b.scene.width)<1&&Math.abs(b.canvas.height-b.scene.height)<1,'canvas does not fill scene');
  assert.ok(Math.abs(b.canvas.width-b.diagnostics.viewport[0])<=1&&Math.abs(b.canvas.height-b.diagnostics.viewport[1])<=1,'renderer viewport is stale');
  assert.ok(overlap(b.scene,b.desk)<1,'desk overlaps scene');
  if(photo){
    assert.ok(Math.abs(b.scene.width-b.width)<1&&Math.abs(b.scene.height-b.height)<1,'scenic view not full screen');
    assert.equal(b.hud.visible,false);
  }else if(panel){
    assert.ok(b.dialog.visible&&overlap(b.scene,b.dialog)<1,'open panel covers the scene');
  }else{
    const active=b.catchCard.visible?b.catchCard:b.action;
    assert.ok(active.visible&&overlap(b.scene,active)<1,'fishing controls cover the scene');
    assert.ok(b.desk.width>0&&b.desk.height>0,'control desk collapsed');
    for(const c of b.controls)assert.ok(c.left>=b.desk.left-1&&c.right<=b.desk.right+1&&c.top>=b.hud.top-1&&c.bottom<=b.hud.bottom+1,'control clipped: '+c.label+' '+JSON.stringify(c));
    for(let i=0;i<b.controls.length;i++)for(let j=i+1;j<b.controls.length;j++)assert.ok(overlap(b.controls[i],b.controls[j])<1,'overlapping controls: '+b.controls[i].label+' / '+b.controls[j].label);
    for(const p of [b.diagnostics.anglerFeet,b.diagnostics.anglerHead,b.diagnostics.floatScreen])assert.ok(Math.abs(p[0])<.95&&Math.abs(p[1])<.95,'play framing clips a fishing landmark '+p);
  }
}
async function assertDeskControls(page,selectors,{fullyVisible=false}={}){
  const result=await page.evaluate(selectors=>{
    const desk=document.querySelector('#ui').getBoundingClientRect(),scene=document.querySelector('#scene-viewport').getBoundingClientRect();
    const footer=document.querySelector('.hud-bottom'),footerRect=footer.getBoundingClientRect();
    return selectors.map(selector=>{
      const node=document.querySelector(selector),r=node?.getBoundingClientRect();
      if(!r||!r.width||!r.height)return {selector,visible:false};
      const overlap=Math.max(0,Math.min(scene.right,r.right)-Math.max(scene.left,r.left))*Math.max(0,Math.min(scene.bottom,r.bottom)-Math.max(scene.top,r.top));
      const footerOverlap=footer.contains(node)?0:Math.max(0,Math.min(footerRect.right,r.right)-Math.max(footerRect.left,r.left))*Math.max(0,Math.min(footerRect.bottom,r.bottom)-Math.max(footerRect.top,r.top));
      // A box can be within the desk yet still be covered by another element.
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      const reachable=!node.matches('button')||node.contains(hit);
      return {selector,visible:getComputedStyle(node).visibility!=='hidden',overlap,footerOverlap,reachable,contained:r.left>=desk.left-1&&r.right<=desk.right+1&&r.top>=desk.top-1&&r.bottom<=desk.bottom+1};
    });
  },selectors);
  for(const item of result){
    assert.ok(item.visible&&item.overlap<1,'control missing or overlaps scene: '+JSON.stringify(item));
    if(fullyVisible){
      assert.ok(item.contained,'critical control is clipped: '+JSON.stringify(item));
      assert.ok(item.footerOverlap<1,'navigation overlaps fishing controls: '+JSON.stringify(item));
      assert.ok(item.reachable,'critical button is covered: '+JSON.stringify(item));
    }
  }
}
// Fail at the phase transition that went wrong, with the real game snapshot.
async function waitForBite(page){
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
// Read actual scene mesh visibility through the read-only diagnostics.
// Pause with the normal settings dialog so a slow screenshot cannot use
// up the hook window on software WebGL.
function assertApproachHidden(snapshot){
  assert.equal(snapshot.approach.shadowVisible,false,'stray fish shadow');
  assert.equal(snapshot.approach.wakeVisible,false,'stray fish wake');
}
async function captureApproach(page,name){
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
async function enableApproachMotion(page){
  await page.getByRole('button',{name:'Open settings'}).click();
  const toggle=page.getByRole('switch',{name:'Reduce motion'});
  if(await toggle.getAttribute('aria-checked')==='true')await toggle.click();
  await page.locator('[data-action="close"]').click();
  await nextFrame(page,s=>assert.equal(s.reducedMotion,false));
}
async function screenshot(page,name,expectedPhase=null){
  // A CSS box or healthy context does not prove that a frame is on screen.
  // Require a committed buffer at the current layout before capturing.
  await page.waitForFunction(expected=>{
    const d=window.stillwaterDiagnostics?.(),r=document.querySelector('#scene-viewport').getBoundingClientRect();
    return d&&(!expected||d.phase===expected)&&d.renderedPhase===d.phase&&Math.abs(d.renderedViewport[0]-r.width)<=1&&Math.abs(d.renderedViewport[1]-r.height)<=1;
  },expectedPhase,{timeout:90000});
  const rect=await page.locator('#scene-viewport').boundingBox();
  assert.ok(rect&&rect.width>0&&rect.height>0);
  const png=await page.screenshot({path:output+'/'+name+'.png',animations:'disabled',timeout:90000,scale:'css'});
  const metrics=await page.evaluate(async ({base64,rect})=>{
    const im=new Image();im.src='data:image/png;base64,'+base64;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=64;
    // Measure only the actual lake. The desk's text used to make a blank
    // canvas look healthy in screenshot statistics.
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,rect.x,rect.y,rect.width,rect.height,0,0,96,64);
    const pixels=ctx.getImageData(0,0,96,64).data;
    let lo=255,hi=0,sum=0,squares=0,n=0;
    for(let i=0;i<pixels.length;i+=4){
      const value=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
      lo=Math.min(lo,value);hi=Math.max(hi,value);sum+=value;squares+=value*value;n++;
    }
    return {range:hi-lo,mean:sum/n,contrast:Math.sqrt(Math.max(0,squares/n-(sum/n)**2))};
  },{base64:png.toString('base64'),rect});
  assert.ok(metrics.range>22&&metrics.contrast>5,'blank or nearly uniform scene: '+name+' '+JSON.stringify(metrics));
  return metrics;
}
try{
  let available=false;
  for(let i=0;i<50;i++){
    try{const r=await fetch(url);if(r.ok){available=true;break;}}catch{}
    await delay(300);
  }
  assert.ok(available,'production preview did not start');
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  for(const [spot,season,hour,quality,width,height] of cases){
    const name=[spot,season,hour,quality,width+'x'+height].join('-');
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
    const page=await context.newPage();
    const sceneErrors=[],performanceSamples=[];
    page.on('pageerror',e=>sceneErrors.push(String(e)));
    page.on('console',m=>{if(m.text().startsWith('Stillwater performance')){performanceSamples.push(m.text());if(performanceSamples.length>4)performanceSamples.shift();}});
    page.on('console',m=>{if(m.type()==='error'&&/shader|webgl|stillwater could not initialize|GL_INVALID/i.test(m.text()))sceneErrors.push(m.text());});
    const fishingReview=spot==='willow'&&season==='summer'&&hour===17.5&&width===1920&&height===855;
    const fieldworkReview=(spot==='pines'&&season==='autumn'&&hour===6.5&&width===1440)||(spot==='pines'&&season==='winter'&&width===390);
    await context.addInitScript(({spot,season,hour,quality,fishingReview,fieldworkReview})=>{
      localStorage.setItem('stillwater.settings.v1',JSON.stringify({hour,autoTime:false,season,sound:false,quality,reducedMotion:true}));
      // Pinehaven journal has everything except the night-only Aurora Trout.
      // The real recommendation must improve 0% to a non-zero probability.
      // Bluegill is known from an earlier Willow Pier trip for the target-plan test.
      const collection=fieldworkReview?Object.fromEntries(['reed-minnow','yellow-perch','silver-bream','brook-trout','rainbow-trout',
        'smallmouth-bass','lake-whitefish','golden-tench','ember-salmon','arctic-char','starlight-dace','sunscale-pike','bluegill']
        .map(id=>[id,{count:1}])):{};
      const fieldwork=fishingReview?{progress:{'pier-regular':2}}:undefined;
      localStorage.setItem('stillwater.save.v1',JSON.stringify({version:1,totalCatches:12,spot,coins:0,collection,fieldwork,gear:{rod:0,line:0,lure:0}}));
    },{spot,season,hour,quality,fishingReview,fieldworkReview});
    try{
      await page.goto(url+'?diagnostics',{waitUntil:'domcontentloaded',timeout:60000});
      await ready(page);
      let snap=await state(page);
      assert.equal(snap.spot,spot);assert.equal(snap.season,season);assert.equal(snap.hour,hour);assert.equal(snap.quality,quality);
      assert.ok(snap.programs>0);assert.ok(snap.sceneryTriangles>50000&&snap.sceneryTriangles<650000);
      assert.equal(snap.skyDetail,quality==='high'?1:quality==='balanced'?.5:0);
      assert.equal(snap.shadowMap,quality!=='low');assert.equal(snap.reflectionInterval,quality==='low'?4:2);
      assert.ok(snap.camera.every(Number.isFinite)&&snap.cameraRemaining<.1);
      assert.equal(await page.locator('.render-error').count(),0);
      await assertDock(page);
      await page.screenshot({path:output+'/'+name+'-interface.png',animations:'disabled',timeout:90000});
      if(spot==='willow'&&season==='summer'&&hour===17.5){
        await page.getByRole('button',{name:'Open settings'}).click();
        await assertDock(page,{panel:true});
        await page.screenshot({path:output+'/'+name+'-settings.png',animations:'disabled',timeout:90000});
        await page.locator('[data-action="close"]').click();
        await assertDock(page);
      }
      await page.keyboard.press('p');
      snap=await nextFrame(page,s=>assert.equal(s.photoMode,true));
      await assertDock(page,{photo:true});
      const metrics=await screenshot(page,name);
      // Preserve the original scenic screenshot before changing the fixture's settings.
      if(fieldworkReview){
        await page.keyboard.press('Escape');
        await nextFrame(page,s=>assert.equal(s.photoMode,false));
        await page.getByRole('button',{name:'Open your field journal'}).click();
        await page.locator('.fieldwork-entry').click();
        await assertDock(page,{panel:true});
        assert.equal(await page.locator('.fieldwork-goal').count(),13);
        assert.equal(await page.locator('.fieldwork-chance strong').innerText(),'0%');
        assert.ok(await page.getByText('Your next landed fish starts this log.',{exact:false}).isVisible());
        assert.ok(await page.locator('.dialog-body').evaluate(el=>el.scrollWidth-el.clientWidth)<=1,'Fieldwork panel has horizontal overflow');
        const suggested=await page.locator('.fieldwork-plan > strong').innerText();
        await page.screenshot({path:output+'/'+name+'-fieldwork.png',animations:'disabled',timeout:90000});
        await page.locator('[data-action="close"]').click();
        // The forecast is readable while fishing, but applying a plan is blocked.
        await page.locator('#action-button').click();
        await page.keyboard.press('f');
        assert.equal(await page.locator('[data-action="apply-fieldwork-plan"]').isDisabled(),true);
        await page.locator('[data-action="close"]').click();
        await page.locator('#cancel-cast').click();
        await page.keyboard.press('f');
        await page.locator('[data-action="apply-fieldwork-plan"]').click();
        await nextFrame(page,s=>{
          assert.ok(['spring','winter'].includes(s.season));
          assert.equal(s.hour,23);
          assert.equal(s.fishing.period,'night');
        });
        await page.keyboard.press('f');
        await assertDock(page,{panel:true});
        assert.equal(await page.locator('.fieldwork-conditions').innerText(),suggested);
        assert.ok(parseFloat(await page.locator('.fieldwork-chance strong').innerText())>0);
        assert.equal(await page.locator('[data-action="apply-fieldwork-plan"]').count(),0);
        await page.screenshot({path:output+'/'+name+'-fieldwork-applied.png',animations:'disabled',timeout:90000});
        await page.locator('[data-action="close"]').click();
        // A discovered Willow-only fish links the journal to an actual travel,
        // tackle and conditions plan from Pinehaven, on desktop and mobile.
        await page.getByRole('button',{name:'Open your field journal'}).click();
        await page.locator('[data-fish="bluegill"]').click();
        await page.locator('[data-action="track-species"]').click();
        const target=page.locator('.species-target');
        assert.equal(await target.locator('.fieldwork-chance > strong').innerText(),'0%');
        const best=await target.locator('.fieldwork-plan > p > strong').innerText();
        assert.ok(parseFloat(best)>0);
        assert.ok(await target.getByText('Willow Pier',{exact:false}).isVisible());
        assert.ok(await page.locator('.dialog-body').evaluate(el=>el.scrollWidth-el.clientWidth)<=1,'Target plan has horizontal overflow');
        await page.screenshot({path:output+'/'+name+'-species-target.png',animations:'disabled',timeout:90000});
        await page.locator('[data-action="apply-species-plan"]').click();
        await nextFrame(page,s=>{
          assert.equal(s.spot,'willow');
          assert.equal(s.fishing.targetFishId,'bluegill');
          assert.equal(s.phase,'idle');
          assert.ok(['spring','summer','autumn'].includes(s.season));
        });
        await assertDeskControls(page,['#target-slip','#action-button'],{fullyVisible:true});
        await page.locator('#target-slip').click();
        assert.equal(await target.locator('.fieldwork-chance > strong').innerText(),best);
        assert.equal(await page.locator('[data-action="apply-species-plan"]').count(),0);
        await page.locator('[data-action="close"]').click();
        await page.locator('#action-button').click();
        await page.keyboard.press('f');
        assert.equal(await page.locator('[data-action="clear-species-target"]').isDisabled(),true);
        await page.locator('[data-action="close"]').click();
        await page.locator('#cancel-cast').click();
        await page.keyboard.press('f');
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')).targetFishId),'bluegill');
        await page.locator('[data-action="clear-species-target"]').click();
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')).targetFishId),null);
        await page.locator('[data-action="close"]').click();
        assert.equal(await page.locator('#target-slip').isVisible(),false);
      }
      // Exercise public controls on one full-quality desktop scene.
      if(fishingReview){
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
        const bars=await page.evaluate(()=>{
          const style=getComputedStyle(document.querySelector('#stamina-fill'));
          const label=document.querySelector('#progress-label'),first=label.previousElementSibling;
          return {fill:style.backgroundColor,fillWidth:parseFloat(style.width),gap:label.getBoundingClientRect().left-first.getBoundingClientRect().right};
        });
        assert.ok(bars.fill!=='rgba(0, 0, 0, 0)'&&bars.fillWidth>0,'stamina meter has no visible fill');
        assert.ok(bars.gap>=4,'retrieval label collides with its percentage');
        assert.equal((await state(page)).closeView,true,'hook should automatically focus the fishing camera');
        await page.keyboard.press('KeyC');
        assert.equal((await state(page)).closeView,false,'C should back out during a fight');
        await page.keyboard.press('KeyC');
        assert.equal((await state(page)).closeView,true,'C should re-enter the close view during a fight');
        await assertDeskControls(page,['#reel-panel','#stamina-meter','#action-button','#cancel-cast']);
        await screenshot(page,name+'-1100x640-fight','reeling');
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
        await captureApproach(page,name+'-night');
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
        // The bonus sits on a light, textured cloth tab, not the dark desk.
        assert.ok(await bonus.evaluate(node=>getComputedStyle(node).color===getComputedStyle(node.closest('.catch-kicker')).color),'fieldwork bonus must inherit the readable catch badge ink');
        assert.equal(await bonus.getAttribute('aria-label'),'Pier regular: 12 bonus tokens included');
        assert.equal(landed.collection[landed.catchResult.id].count,1);
        await assertDeskControls(page,['#catch-card','[data-action="keep"]','[data-action="release"]'],{fullyVisible:true});
        const art=await page.locator('.catch-art .fish-art').boundingBox();
        assert.ok(art&&art.height>=30&&art.width>=40,'compact receipt obscures the fish illustration');
        await screenshot(page,name+'-1100x640-catch','caught');
        await page.setViewportSize({width:390,height:844});
        await page.waitForFunction(()=>{const r=document.querySelector('#world').getBoundingClientRect();return Math.abs(r.width-390)<1&&Math.abs(r.height-window.stillwaterDiagnostics().viewport[1])<1;});
        await assertDeskControls(page,['#catch-card','[data-action="keep"]','[data-action="release"]','.hud-bottom','.photo-button','#close-view-button'],{fullyVisible:true});
        const receiptOverlap=await page.evaluate(()=>document.querySelector('.catch-card').getBoundingClientRect().bottom-document.querySelector('.hud-bottom').getBoundingClientRect().top);
        assert.ok(receiptOverlap<=1,'Bonus receipt overlaps navigation');
        assert.ok(await bonus.isVisible(),'fieldwork bonus is missing on the phone receipt');
        await screenshot(page,name+'-390x844-bonus-catch','caught');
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
      // Actual phone-sized deck, including the expanded rig and fight HUD.
      if(spot==='willow'&&season==='summer'&&hour===17.5&&width===390&&height===844){
        await page.keyboard.press('Escape');
        await nextFrame(page,s=>assert.equal(s.photoMode,false));
        await assertDock(page);
        await assertDeskControls(page,['#cast-planner','#action-button','[data-rig="spinner"]'],{fullyVisible:true});
        await enableApproachMotion(page);
        await page.locator('[data-rig="bottom"]').click();
        await page.locator('[data-range="near"]').click();
        await page.locator('#action-button').click();
        await nextFrame(page,s=>{assert.ok(['casting','waiting','bite'].includes(s.phase));assert.equal(s.fishing.activeRig,'bottom');assert.equal(s.fishing.castZone,'near');});
        await captureApproach(page,name+'-golden-hour');
        await waitForBite(page);
        assert.equal((await state(page)).approach.wakeVisible,false);
        await assertDeskControls(page,['#bite-window','#action-button'],{fullyVisible:true});
        await page.locator('#action-button').hover();
        await page.mouse.down();
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===true,null,{timeout:15000});
        await page.mouse.up();
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
        await assertDeskControls(page,['#reel-panel','#action-button','#cancel-cast','.hud-bottom','.photo-button','#sound-button'],{fullyVisible:true});
        await screenshot(page,name+'-fight','reeling');
        await page.locator('#cancel-cast').click();
        await nextFrame(page,s=>{assert.equal(s.fishing.escapeReason,'cancelled');assertApproachHidden(s);});
      }
      assert.deepEqual(sceneErrors,[]);
      report.push({name,status:'pass',snapshot:snap,metrics});
      console.log(name,'PASS',JSON.stringify(metrics));
    }catch(e){
      const failureState=await state(page).catch(()=>null);
      errors.push({name,error:String(e),cause:e.cause?String(e.cause):null,sceneErrors,fishing:failureState?.fishing??null,performanceSamples});
      await page.screenshot({path:output+'/'+name+'-failed.png',timeout:15000}).catch(()=>{});
      console.error(name,'FAIL',e);
    }finally{await context.close();}
  }
}finally{
  await browser?.close();
  server.kill('SIGTERM');
  await writeFile(output+'/report.json',JSON.stringify({passed:report,failed:errors},null,2));
}
assert.deepEqual(errors,[],'One or more environment scenarios failed');
console.log(report.length+' production scene checks passed');
