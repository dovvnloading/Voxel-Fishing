import assert from 'node:assert/strict';
import { state } from '../state.mjs';
import { assertDeskControls } from './dock.mjs';

const minimum=44;
const margin=8;
const inputTimeout=15000;

// Mouse methods have no built-in timeout. Bound each dispatch locally, without
// increasing the Environment review's default actionability/screenshot limits.
async function mouseStep(label,action){
  let timer;
  try{
    await Promise.race([
      action(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Cast mouse '+label+' timed out after '+inputTimeout+'ms')),inputTimeout);}),
    ]);
  }finally{clearTimeout(timer);}
}

// Use the real desk button and native mouse/keyboard pseudo-states. The
// disabled fixture holds its native disabled property only for the capture,
// keeping the same label and avoiding a race with the live bite timer.
// The existing fishing checks separately exercise the live phase transitions.
export async function checkCastStates(page,name,output,result){
  const button=page.locator('#action-button');
  const viewport=page.viewportSize();
  Object.assign(result,{viewport,minimumTargetCssPx:minimum,disabledFixture:'native disabled attribute, idle label',states:{}});
  await button.waitFor({state:'visible',timeout:inputTimeout});
  assert.equal((await state(page)).phase,'idle');
  assert.equal(await button.isEnabled(),true);
  // Avoid Playwright's multi-frame stability wait on software WebGL.
  await button.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}),undefined,{timeout:inputTimeout});
  const pngs=new Map();

  async function capture(label,expected){
    const measured=await button.evaluate(el=>{
      const rect=el.getBoundingClientRect();
      const style=getComputedStyle(el),focus=getComputedStyle(el,'::after');
      return {
        x:rect.x,y:rect.y,width:rect.width,height:rect.height,
        hover:el.matches(':hover'),active:el.matches(':active'),
        focusVisible:el.matches(':focus-visible'),disabled:el.matches(':disabled'),
        reducedMotion:document.documentElement.classList.contains('reduced-motion'),
        borderImage:style.borderImageSource,filter:style.filter,
        iconFilter:getComputedStyle(el.querySelector('.desk-icon')).filter,
        labelDecoration:getComputedStyle(el.querySelector('#action-label')).textDecorationLine,
        focusFrame:focus.content,transition:style.transitionProperty,animation:style.animationName,
      };
    });
    const {x,y,width,height,...observed}=measured;
    const left=Math.max(0,Math.floor(x)-margin),top=Math.max(0,Math.floor(y)-margin);
    const right=Math.min(viewport.width,Math.ceil(x+width)+margin);
    const bottom=Math.min(viewport.height,Math.ceil(y+height)+margin);
    const screenshot=name+'-cast-'+label+'.png';
    const target={width,height,meetsMinimum:width>=minimum&&height>=minimum};
    result.states[label]={target,observed,screenshot};
    assert.equal(observed.filter,'none','cast control must not use a CSS filter: '+label);
    assert.equal(observed.iconFilter,'none','cast icon must not use a CSS filter: '+label);
    assert.equal(observed.labelDecoration,label==='hover'?'underline':'none','cast hover cue: '+label);
    assert.ok(right>left&&bottom>top,'cast control crop is outside the viewport: '+label);
    const png=await page.screenshot({path:output+'/'+screenshot,clip:{x:left,y:top,width:right-left,height:bottom-top},animations:'disabled',timeout:90000});
    assert.ok(target.meetsMinimum,'cast target below 44 CSS px: '+label+' '+JSON.stringify(target));
    await assertDeskControls(page,['#action-button'],{fullyVisible:true});
    for(const [key,value] of Object.entries(expected)){
      assert.equal(observed[key],value,'incorrect cast '+label+' state: '+key);
    }
    assert.ok(observed.reducedMotion,'expected reduced-motion review fixture');
    assert.equal(observed.transition,'none','cast state transitions under reduced motion');
    assert.equal(observed.animation,'none','cast state animation under reduced motion');
    for(const [previous,image] of pngs){
      assert.ok(!png.equals(image),'identical cast crops: '+previous+' and '+label);
    }
    pngs.set(label,png);
  }

  // The phone-width fixture intentionally retains mouse and keyboard input
  // so all five states are reviewable at both viewport sizes.
  await mouseStep('move outside',()=>page.mouse.move(1,1));
  await capture('idle',{hover:false,active:false,focusVisible:false,disabled:false});
  const box=await button.boundingBox({timeout:inputTimeout});
  assert.ok(box&&box.width>=minimum&&box.height>=minimum,'missing or undersized cast target');
  const x=box.x+box.width/2,y=box.y+box.height/2;
  assert.ok(x>=0&&x<viewport.width&&y>=0&&y<viewport.height,'cast target centre is outside the viewport');
  // Dispatch at the measured centre instead of waiting for locator stability.
  // capture() still verifies the real :hover/:active states and hit target.
  await mouseStep('hover',()=>page.mouse.move(x,y));
  await capture('hover',{hover:true,active:false,focusVisible:false,disabled:false});
  try{
    await mouseStep('press',()=>page.mouse.down());
    await capture('pressed',{hover:true,active:true,disabled:false});
  }finally{
    // Release outside the button: the visual check must not cast the line.
    try{
      await mouseStep('move outside',()=>page.mouse.move(1,1));
    }finally{
      await mouseStep('release',()=>page.mouse.up());
    }
  }
  assert.equal((await state(page)).phase,'idle','pressed capture unexpectedly cast the line');

  await page.locator('#world').focus();
  for(let i=0;i<32;i++){
    if(await button.evaluate(el=>document.activeElement===el))break;
    await page.keyboard.press('Tab');
  }
  assert.ok(await button.evaluate(el=>document.activeElement===el),'Tab could not reach the cast control');
  await capture('focus-visible',{hover:false,active:false,focusVisible:true,disabled:false});

  await button.evaluate(el=>{el.blur();el.disabled=true;});
  try{
    await capture('disabled',{hover:false,active:false,focusVisible:false,disabled:true});
  }finally{
    await button.evaluate(el=>{el.disabled=false;});
  }
  assert.equal((await state(page)).phase,'idle');
  assert.equal(await button.isEnabled(),true);
}
