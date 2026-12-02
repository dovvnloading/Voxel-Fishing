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
const cases=process.env.STILLWATER_QUICK_REVIEW==='1'?allCases.filter((c,i)=>[0,2,3,13].includes(i)):allCases;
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
    await context.addInitScript(({spot,season,hour,quality})=>{
      localStorage.setItem('stillwater.settings.v1',JSON.stringify({hour,autoTime:false,season,sound:false,quality,reducedMotion:true}));
      localStorage.setItem('stillwater.save.v1',JSON.stringify({version:1,totalCatches:12,spot,coins:0,collection:{},gear:{rod:0,line:0,lure:0}}));
    },{spot,season,hour,quality});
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
      await page.keyboard.press('p');
      snap=await nextFrame(page,s=>assert.equal(s.photoMode,true));
      const metrics=await screenshot(page,name);
      // Exercise public controls on one full-quality desktop scene.
      if(spot==='willow'&&season==='summer'&&hour===17.5&&width===1920&&height===855){
        await page.keyboard.press('Escape');
        await nextFrame(page,s=>assert.equal(s.photoMode,false));
        await page.getByRole('button',{name:'Open settings'}).click();
        await page.locator('[data-quality="low"]').click();
        await page.locator('[data-action="close"]').click();
        await nextFrame(page,s=>{assert.equal(s.quality,'low');assert.equal(s.shadowMap,false);assert.equal(s.reflectionInterval,4);});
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
        await page.keyboard.press('Space');
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.presentation?.used===true,null,{timeout:15000});
        // Exercise the real fishing HUD and physical input, not a debug mutation.
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().phase==='bite',null,{timeout:120000});
        await page.locator('#bite-window').waitFor({state:'visible',timeout:15000});
        await page.keyboard.down('Space');
        await page.waitForFunction(()=>{const f=window.stillwaterDiagnostics?.().fishing;return f?.phase==='reeling'&&f.holding&&f.progress>.1;},null,{timeout:30000});
        await page.keyboard.up('Space');
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
        assert.ok(await page.locator('#stamina-meter').isVisible());
        const before=(await state(page)).fishing.progress;
        await page.locator('#action-button').hover();
        await page.mouse.down();
        await page.waitForFunction(p=>{const f=window.stillwaterDiagnostics?.().fishing;return f?.holding&&f.progress>p;},before,{timeout:30000});
        await page.mouse.up();
        await page.waitForFunction(()=>window.stillwaterDiagnostics?.().fishing.holding===false,null,{timeout:15000});
        await page.locator('#cancel-cast').click();
        await nextFrame(page,s=>{assert.equal(s.phase,'escaped');assert.equal(s.fishing.escapeReason,'cancelled');assert.equal(s.fishing.totalCatches,12);assert.equal(s.fishing.coins,0);});
        // Complete a second cast through the actual DOM and keyboard input.
        await page.locator('[data-rig="float"]').click();
        await page.locator('#action-button').click();
        await page.locator('#bite-window').waitFor({state:'visible',timeout:120000});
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
        assert.ok(landed.coins>0);assert.equal(landed.coins,landed.catchResult.reward);
        assert.equal(landed.collection[landed.catchResult.id].count,1);
        await page.locator('[data-action="keep"]').click();
        await nextFrame(page,s=>{assert.equal(s.phase,'idle');assert.equal(s.fishing.coins,landed.coins);});
        const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('stillwater.save.v1')));
        assert.equal(persisted.totalCatches,13);assert.equal(persisted.coins,landed.coins);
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
