import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const url='http://127.0.0.1:4173/';

export function startPreview(){
  return spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit'});
}

export async function waitForPreview(){
  let available=false;
  for(let i=0;i<50;i++){
    try{const r=await fetch(url);if(r.ok){available=true;break;}}catch{}
    await delay(300);
  }
  assert.ok(available,'production preview did not start');
}

export function launchBrowser(){
  return chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
}

export async function createReviewContext(browser,{spot,season,hour,quality,width,height}){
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
    // Only the keyboard audit's post-screenshot reload uses this save.
    const keyboardReview=sessionStorage.getItem('stillwater.keyboard-review')==='1';
    const collection=keyboardReview?{'reed-minnow':{count:1},bluegill:{count:1}}:fieldworkReview?Object.fromEntries(['reed-minnow','yellow-perch','silver-bream','brook-trout','rainbow-trout',
      'smallmouth-bass','lake-whitefish','golden-tench','ember-salmon','arctic-char','starlight-dace','sunscale-pike','sailfin-grayling','bluegill']
      .map(id=>[id,{count:1}])):{};
    const fieldwork=fishingReview&&!keyboardReview?{progress:{'pier-regular':2}}:undefined;
    localStorage.setItem('stillwater.save.v1',JSON.stringify({version:1,totalCatches:12,spot,coins:keyboardReview?45:0,collection,fieldwork,gear:{rod:0,line:0,lure:0}}));
  },{spot,season,hour,quality,fishingReview,fieldworkReview});
  return {context,page,sceneErrors,performanceSamples,fishingReview,fieldworkReview};
}
