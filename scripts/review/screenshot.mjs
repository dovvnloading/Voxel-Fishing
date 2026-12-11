import assert from 'node:assert/strict';

export async function screenshot(page,name,output){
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
