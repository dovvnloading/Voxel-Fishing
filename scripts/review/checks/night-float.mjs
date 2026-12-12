import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { nextFrame } from '../state.mjs';

// Compare the real production renderer with only the additional band
// emission disabled. A synchronous diagnostic pair avoids time, camera,
// splash, wave and reflection-cache differences between screenshots.
export async function checkNightFloat(page,name,output){
  await page.keyboard.press('Escape');
  await nextFrame(page,s=>{assert.equal(s.photoMode,false);assert.equal(s.hour,23);});
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyC');
  await nextFrame(page,s=>assert.equal(s.closeView,true));
  await page.locator('#action-button').click();
  const pair=await page.waitForFunction(()=>{
    const d=window.stillwaterDiagnostics?.();
    if(d?.phase!=='waiting'||d.fishing.phaseTime<.55||d.cameraRemaining>.1)return false;
    return window.stillwaterNightFloatCapture?.()||false;
  },null,{timeout:90000});
  let result;
  try{
    result=await pair.evaluate(async({enabled,disabled,width,height,bandBounds,floatBounds})=>{
      const read=async src=>{const im=new Image();im.src=src;await im.decode();return im;};
      const [on,off]=await Promise.all([read(enabled),read(disabled)]);
      if(on.width!==width||off.width!==width||on.height!==height||off.height!==height)throw new Error('night float capture dimensions changed');
      const pad=2;
      const float={left:floatBounds.left-pad,top:floatBounds.top-pad,
        right:floatBounds.right+pad,bottom:floatBounds.bottom+pad};
      // Sample immediately below the complete float, covering the expected
      // mirror footprint as well as the surrounding open water. Exclude the
      // actual float silhouette (including antialiasing) from the water crop.
      const cx=Math.round((floatBounds.left+floatBounds.right)/2);
      const radius=Math.max(18,(floatBounds.right-floatBounds.left)*2);
      const water={left:cx-radius,top:float.bottom,right:cx+radius,
        bottom:float.bottom+Math.max(24,Math.ceil((floatBounds.bottom-floatBounds.top)*1.5))};
      function crop(im,r){
        if(r.left<0||r.top<0||r.right>width||r.bottom>height||r.right<=r.left||r.bottom<=r.top)throw new Error('night float crop offscreen: '+JSON.stringify(r));
        const canvas=document.createElement('canvas');canvas.width=r.right-r.left;canvas.height=r.bottom-r.top;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(im,r.left,r.top,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        const luma=[];
        for(let i=0;i<pixels.length;i+=4)luma.push(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
        return {png:canvas.toDataURL('image/png').split(',')[1],luma,pixels};
      }
      const bandOn=crop(on,bandBounds),bandOff=crop(off,bandBounds);
      const floatOn=crop(on,float),floatOff=crop(off,float);
      const waterOn=crop(on,water),waterOff=crop(off,water);
      const mean=xs=>xs.reduce((sum,x)=>sum+x,0)/Math.max(1,xs.length);
      // The A/B difference isolates the band from any already-bright tip,
      // line or ripple inside its conservative projected bounding box.
      const lit=[],redDominance=[];
      for(let i=0;i<bandOn.luma.length;i++){
        const l=bandOn.luma[i];
        if(l-bandOff.luma[i]<8)continue;
        lit.push(l);
        const r=bandOn.pixels[i*4],g=bandOn.pixels[i*4+1],b=bandOn.pixels[i*4+2];
        // Normalize against red so a pale peach/tan pixel with only a
        // slight red lead cannot pass merely by being bright.
        redDominance.push((r-Math.max(g,b))/Math.max(1,r));
      }
      const waterGain=waterOn.luma.map((l,i)=>Math.max(0,l-waterOff.luma[i]));
      return {metrics:{litPixels:lit.length,bandLuminance:mean(lit),waterLuminance:mean(waterOn.luma),
        contrast:mean(lit)-mean(waterOn.luma),bandRedDominance:mean(redDominance),
        redPixelFraction:mean(redDominance.map(d=>d>=.20?1:0)),
        waterMeanGain:mean(waterGain),waterMaxGain:Math.max(...waterGain)},
        images:{'float-enabled':floatOn.png,'float-disabled':floatOff.png,
          'water-enabled':waterOn.png,'water-disabled':waterOff.png}};
    });
  }finally{await pair.dispose();}
  // Keep both crops even on assertion failure for visual review.
  await Promise.all(Object.entries(result.images).map(([suffix,png])=>
    writeFile(output+'/'+name+'-night-'+suffix+'.png',Buffer.from(png,'base64'))));
  const m=result.metrics;
  // Display-referred 8-bit luminance: at least two visibly boosted pixels
  // and a clear 40-level separation from water. Permit tiny GPU rounding
  // noise but not a bright reflected band or a halo on the water.
  assert.ok(m.litPixels>=2&&m.contrast>=40,'night float not readable: '+JSON.stringify(m));
  // A red float must stay visibly saturated after tone mapping, not simply
  // have R > G/B. Allow some edge pixels to blend with their surroundings.
  assert.ok(m.bandRedDominance>=.24&&m.redPixelFraction>=.75,'night float lost its vermilion hue: '+JSON.stringify(m));
  assert.ok(m.waterMeanGain<=.2&&m.waterMaxGain<=3,'night float brightened nearby water: '+JSON.stringify(m));
  return m;
}
