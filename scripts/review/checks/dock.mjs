import assert from 'node:assert/strict';

export async function assertDock(page,{photo=false,panel=false}={}){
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
export async function assertDeskControls(page,selectors,{fullyVisible=false}={}){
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
