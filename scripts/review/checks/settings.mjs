import { assertDock } from './dock.mjs';

export async function checkSettings(page,name,output){
  await page.getByRole('button',{name:'Open settings'}).click();
  await assertDock(page,{panel:true});
  await page.screenshot({path:output+'/'+name+'-settings.png',animations:'disabled',timeout:90000});
  await page.locator('[data-action="close"]').click();
  await assertDock(page);
}
