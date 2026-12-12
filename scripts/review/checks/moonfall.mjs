import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMoonfallLayout } from '../../../src/world/moonfall.js';
import { nextFrame, state } from '../state.mjs';

// Use the actual settled camera and actual CSS canvas/desk rectangles,
// rather than projecting against the full browser width in play mode.
function cameraFrom(s){
  const camera=new THREE.PerspectiveCamera(s.cameraFov,s.viewport[0]/s.viewport[1],1,1000);
  camera.position.fromArray(s.camera);camera.lookAt(...s.target);camera.updateMatrixWorld(true);
  return camera;
}
function projected(parts,camera){
  const box=new THREE.Box2(),dummy=new THREE.Object3D(),v=new THREE.Vector3();
  for(const p of parts){
    dummy.position.set(p.x,p.y,p.z);dummy.scale.set(p.sx,p.sy,p.sz);
    dummy.rotation.set(0,p.yaw,p.tilt,'YXZ');dummy.updateMatrix();
    // Enclose even the chipped cylinders, including vertex displacement.
    const extent=p.key.startsWith('stone')?.75:.5;
    for(const x of [-extent,extent])for(const y of [-extent,extent])for(const z of [-extent,extent]){
      v.set(x,y,z).applyMatrix4(dummy.matrix).project(camera);
      assert.ok(v.z>-1&&v.z<1,'Moonfall landmark behind camera');
      box.expandByPoint(new THREE.Vector2(v.x,v.y));
    }
  }
  return {left:(box.min.x+1)/2,right:(box.max.x+1)/2,
    top:(1-box.max.y)/2,bottom:(1-box.min.y)/2};
}

export async function assertMoonfallProjection(page,{scenic=false}={}){
  const s=await state(page);
  assert.equal(s.spot,'moonfall');assert.equal(s.photoMode,scenic);
  assert.equal(s.closeView,false);assert.ok(s.cameraRemaining<.1);
  const rects=await page.evaluate(()=>{
    const rect=selector=>{
      const r=document.querySelector(selector).getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
    };
    return {canvas:rect('#world'),desk:rect('#ui')};
  });
  const {canvas,desk}=rects;
  assert.ok(Math.abs(canvas.width-s.viewport[0])<=1&&Math.abs(canvas.height-s.viewport[1])<=1);
  const {rocks,housing,amber}=buildMoonfallLayout(),camera=cameraFrom(s);
  for(const [name,parts,minWidth,minHeight] of [
    ['ledge silhouette',rocks,scenic?75:105,scenic?40:60],
    ['lantern housing',[...housing,amber],0,0],
    ['amber core',[amber],scenic?6:10,scenic?6:9]
  ]){
    const b=projected(parts,camera);
    const left=canvas.left+b.left*canvas.width,right=canvas.left+b.right*canvas.width;
    const top=canvas.top+b.top*canvas.height,bottom=canvas.top+b.bottom*canvas.height;
    assert.ok(left>=canvas.left+20&&right<=canvas.right-20&&top>=canvas.top+20&&bottom<=canvas.bottom-20,
      name+' clipped by canvas: '+JSON.stringify(b));
    assert.ok(right-left>=minWidth&&bottom-top>=minHeight,name+' too small');
    if(!scenic)assert.ok(right<=desk.left-20,name+' under right-hand desk');
  }
}

// Exercise the existing matched float A/B framebuffer capture at Moonfall,
// without changing view mode to close-up. The amber crop must contain a
// visible warm core, and must stay below the real vermilion band peak.
export async function checkMoonfallNight(page){
  await page.keyboard.press('Escape');
  await nextFrame(page,s=>assert.equal(s.photoMode,false));
  await assertMoonfallProjection(page);
  await page.locator('#action-button').click();
  const handle=await page.waitForFunction(()=>{
    const d=window.stillwaterDiagnostics?.();
    if(d?.phase!=='waiting'||d.fishing.phaseTime<.55||d.cameraRemaining>.1||d.closeView||d.photoMode)return false;
    const capture=window.stillwaterNightFloatCapture?.();
    return capture?{capture,camera:d.camera,target:d.target,cameraFov:d.cameraFov,viewport:d.viewport}:false;
  },null,{timeout:90000});
  let metrics;
  try{
    // Reduced-motion review keeps this camera fixed throughout the cast.
    const s=await handle.evaluate(({camera,target,cameraFov,viewport})=>({camera,target,cameraFov,viewport}));
    const {amber,housing}=buildMoonfallLayout(),camera=cameraFrom(s);
    const core=projected([amber],camera),fixture=projected([amber,...housing],camera);
    metrics=await handle.evaluate(async({capture},{core,fixture})=>{
      const {enabled,disabled,width,height,bandBounds}=capture;
      const read=async src=>{
        const im=new Image();im.src=src;await im.decode();
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
        return ctx.getImageData(0,0,width,height).data;
      };
      const [on,off]=await Promise.all([read(enabled),read(disabled)]);
      const rect=b=>({left:Math.floor(b.left*width),right:Math.ceil(b.right*width),
        top:Math.floor(b.top*height),bottom:Math.ceil(b.bottom*height)});
      const luma=(data,i)=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
      const warm=(data,i)=>data[i]-data[i+1]>=22&&data[i+1]-data[i+2]>=12;
      function samples(b,predicate){
        const values=[];
        for(let y=Math.max(0,b.top);y<Math.min(height,b.bottom);y++)
          for(let x=Math.max(0,b.left);x<Math.min(width,b.right);x++){
            const i=(y*width+x)*4;
            if(predicate(i))values.push(luma(on,i));
          }
        return values.sort((a,b)=>a-b);
      }
      const amber=samples(rect(core),i=>warm(on,i));
      const housing=samples(rect(fixture),i=>warm(on,i));
      const band=samples(bandBounds,i=>luma(on,i)-luma(off,i)>=5&&on[i]-Math.max(on[i+1],on[i+2])>=20);
      const percentile=(xs,p)=>xs.length?xs[Math.floor((xs.length-1)*p)]:0;
      return {warmPixels:amber.length,coreLuminance:percentile(amber,.9),
        fixtureLuminance:percentile(housing,.95),bandPixels:band.length,bandPeak:band.at(-1)??0};
    },{core,fixture});
  }finally{await handle.dispose();}
  assert.ok(metrics.warmPixels>=12&&metrics.coreLuminance>=65,'islet light not visibly warm: '+JSON.stringify(metrics));
  assert.ok(metrics.bandPixels>=1&&metrics.coreLuminance<metrics.bandPeak&&metrics.fixtureLuminance<metrics.bandPeak,
    'Moonfall beacon competes with the night float: '+JSON.stringify(metrics));
  return metrics;
}
