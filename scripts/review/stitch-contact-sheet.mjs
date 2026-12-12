import { readFile,writeFile } from 'node:fs/promises';

// Keep each full-size PNG on disk; transfer one image at a time to a blank
// Chromium page so stitching needs no image library or game/WebGL context.
export async function stitchContactSheet(browser,cases,output,failedNames=new Set()){
  const columns=4,tileWidth=480,tileHeight=270,labelHeight=28,gap=12;
  const rows=Math.ceil(cases.length/columns);
  const layout={columns,rows,tileWidth,tileHeight,labelHeight,gap};
  const context=await browser.newContext();
  try{
    const page=await context.newPage();
    await page.evaluate(({columns,rows,tileWidth,tileHeight,labelHeight,gap})=>{
      const canvas=document.createElement('canvas');
      canvas.width=columns*tileWidth+(columns+1)*gap;
      canvas.height=rows*(tileHeight+labelHeight)+(rows+1)*gap;
      document.body.append(canvas);
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#111827';
      ctx.fillRect(0,0,canvas.width,canvas.height);
    },layout);

    for(const [index,entry] of cases.entries()){
      const png=await readFile(output+'/'+entry.name+'.png').catch(error=>{
        if(error.code==='ENOENT')return null;
        throw error;
      });
      await page.evaluate(async ({index,name,hour,width,height,base64,failed,layout})=>{
        const {columns,tileWidth,tileHeight,labelHeight,gap}=layout;
        const ctx=document.querySelector('canvas').getContext('2d');
        const x=gap+(index%columns)*(tileWidth+gap);
        const y=gap+Math.floor(index/columns)*(tileHeight+labelHeight+gap);
        ctx.fillStyle='#e5e7eb';
        ctx.font='600 16px sans-serif';
        ctx.textBaseline='middle';
        ctx.fillText(name+' ('+hour+'h)',x,y+labelHeight/2);
        if(base64){
          const image=new Image();
          image.src='data:image/png;base64,'+base64;
          await image.decode();
          if(image.naturalWidth!==width||image.naturalHeight!==height){
            throw new Error('Unexpected PNG dimensions: '+name);
          }
          ctx.drawImage(image,x,y+labelHeight,tileWidth,tileHeight);
          if(failed){
            ctx.strokeStyle='#f87171';
            ctx.lineWidth=4;
            ctx.strokeRect(x+2,y+labelHeight+2,tileWidth-4,tileHeight-4);
            ctx.fillStyle='#7f1d1d';
            ctx.fillRect(x,y+labelHeight,82,26);
            ctx.fillStyle='#ffffff';
            ctx.fillText('FAILED',x+8,y+labelHeight+13);
          }
        }else{
          ctx.fillStyle='#374151';
          ctx.fillRect(x,y+labelHeight,tileWidth,tileHeight);
          ctx.fillStyle='#fca5a5';
          ctx.fillText('NOT CAPTURED',x+12,y+labelHeight+tileHeight/2);
        }
      },{index,name:entry.name,hour:entry.hour,width:entry.width,height:entry.height,
        base64:png?.toString('base64')??null,failed:failedNames.has(entry.name),layout});
    }

    const base64=await page.evaluate(()=>document.querySelector('canvas').toDataURL('image/png').split(',')[1]);
    await writeFile(output+'/contact-sheet.png',Buffer.from(base64,'base64'));
  }finally{await context.close();}
}
