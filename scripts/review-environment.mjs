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
// Exercise the actual production controls, not a mocked fishing state.
async function reviewFishing(page,name){
  const waitPhase=phase=>page.waitForFunction(p=>window.stillwaterDiagnostics?.().phase===p,phase,{timeout:90000});
  const button=page.locator('#action-button');
  const box=async()=>{const b=await button.boundingBox();assert.ok(b,'primary action absent');return b;};
  const stationary=(a,b)=>assert.ok(Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2&&Math.abs(a.width-b.width)<2&&Math.abs(a.height-b.height)<2,'primary control moved: '+JSON.stringify({a,b}));
  const initial=await box();
  // A click above the horizon must not cast into the default spot.
  const scene=await page.locator('#world').boundingBox();
  await page.mouse.click(scene.x+scene.width/2,scene.y+1);
  assert.equal((await state(page)).phase,'idle','sky tap started a cast');
  await button.click();
  await waitPhase('bite');
  stationary(initial,await box());
  await button.click();
  await waitPhase('reeling');
  assert.equal((await state(page)).holding,false,'click-to-hook left the reel held');
  stationary(initial,await box());
  await assertDock(page);
  const layouts=[{width:1501,height:505},{width:844,height:390},{width:320,height:568},{width:390,height:844}];
  const reelingBoxes=[];
  for(const viewport of layouts){
    await page.setViewportSize(viewport);
    await assertDock(page);
    reelingBoxes.push(await box());
    await page.screenshot({path:output+'/'+name+'-reeling-'+viewport.width+'x'+viewport.height+'.png',animations:'disabled',timeout:90000});
  }
  // Hold and release at safe tension, with the same on-screen button used by players.
  for(let i=0;i<5&&(await state(page)).phase==='reeling';i++){
    const b=await box();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    await page.waitForFunction(()=>{const d=window.stillwaterDiagnostics();return d.holding||d.phase==='caught';},{},{timeout:90000});
    await page.waitForFunction(()=>{const d=window.stillwaterDiagnostics();return d.phase!=='reeling'||d.tension>=.65;},{},{timeout:90000});
    await page.mouse.up();
    assert.equal((await state(page)).holding,false,'pointer release left the reel held');
    assert.notEqual((await state(page)).phase,'escaped','controlled first catch escaped');
    if((await state(page)).phase==='reeling')await page.waitForFunction(()=>window.stillwaterDiagnostics().tension<=.18,{},{timeout:90000});
  }
  await waitPhase('caught');
  assert.equal((await state(page)).totalCatches,1);
  for(const viewport of layouts){
    await page.setViewportSize(viewport);
    await assertDock(page);
    await page.screenshot({path:output+'/'+name+'-caught-'+viewport.width+'x'+viewport.height+'.png',animations:'disabled',timeout:90000});
  }
  await page.getByRole('button',{name:'Release',exact:true}).click();
  await waitPhase('idle');
  await assertDock(page);
  stationary(reelingBoxes[reelingBoxes.length-1],await box());
  const settings=page.getByRole('button',{name:'Open settings'});
  await settings.click();
  await assertDock(page,{panel:true});
  await page.keyboard.press('Escape');
  await assertDock(page);
  assert.equal(await settings.evaluate(e=>document.activeElement===e),true,'Escape did not restore focus to the opener');
  // Confirm a real viewport-relative water tap can start the next cast.
  const d=await state(page),r=await page.locator('#world').boundingBox();
  await page.mouse.click(r.x+(d.floatScreen[0]+1)*r.width/2,r.y+(1-d.floatScreen[1])*r.height/2);
  await page.waitForFunction(()=>['casting','waiting','bite'].includes(window.stillwaterDiagnostics().phase),{},{timeout:90000});
  assert.ok(Math.hypot((await state(page)).castTarget[0]-d.castTarget[0],(await state(page)).castTarget[2]-d.castTarget[2])<3,'cast did not aim at the clicked water');
}
async function screenshot(page,name){
  const png=await page.screenshot({path:output+'/'+name+'.png',animations:'disabled',timeout:90000});
  const metrics=await page.evaluate(async base64=>{
    const im=new Image();im.src='data:image/png;base64,'+base64;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=64;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,96,64);
    const pixels=ctx.getImageData(0,0,96,64).data;
    let lo=255,hi=0,sum=0,squares=0,n=0;
    for(let i=0;i<pixels.length;i+=4){
      const value=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
      lo=Math.min(lo,value);hi=Math.max(hi,value);sum+=value;squares+=value*value;n++;
    }
    return {range:hi-lo,mean:sum/n,contrast:Math.sqrt(Math.max(0,squares/n-(sum/n)**2))};
  },png.toString('base64'));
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
    const sceneErrors=[];
    page.on('pageerror',e=>sceneErrors.push(String(e)));
    page.on('console',m=>{if(m.type()==='error'&&/shader|webgl|stillwater could not initialize|GL_INVALID/i.test(m.text()))sceneErrors.push(m.text());});
    const fishingReview=spot==='willow'&&season==='summer'&&hour===17.5&&width===1920&&height===855;
    await context.addInitScript(({spot,season,hour,quality,fishingReview})=>{
      localStorage.setItem('stillwater.settings.v1',JSON.stringify({hour,autoTime:false,season,sound:false,quality,reducedMotion:true}));
      localStorage.setItem('stillwater.save.v1',JSON.stringify({version:1,totalCatches:fishingReview?0:12,spot,coins:0,collection:{},gear:{rod:0,line:0,lure:0}}));
    },{spot,season,hour,quality,fishingReview});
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
      // Exercise public controls on one full-quality desktop scene.
      if(fishingReview){
        await page.keyboard.press('Escape');
        await nextFrame(page,s=>assert.equal(s.photoMode,false));
        await assertDock(page);
        await page.getByRole('button',{name:'Open settings'}).click();
        await page.locator('[data-quality="low"]').click();
        await page.locator('[data-action="close"]').click();
        await nextFrame(page,s=>{assert.equal(s.quality,'low');assert.equal(s.shadowMap,false);assert.equal(s.reflectionInterval,4);});
        await page.setViewportSize({width:1100,height:640});
        await assertDock(page);
        await page.getByRole('button',{name:'Change the time and season'}).click();
        await page.locator('[data-season="winter"]').click();
        await page.locator('[data-time="night"]').click();
        await page.locator('[data-action="close"]').click();
        await nextFrame(page,s=>{assert.equal(s.season,'winter');assert.equal(s.hour,23);});
        await reviewFishing(page,name);
      }
      assert.deepEqual(sceneErrors,[]);
      report.push({name,status:'pass',snapshot:snap,metrics});
      console.log(name,'PASS',JSON.stringify(metrics));
    }catch(e){
      errors.push({name,error:String(e),sceneErrors});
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
