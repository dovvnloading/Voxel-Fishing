import test from 'node:test';
import assert from 'node:assert/strict';
import { castZone } from '../src/fight.js';
import { FISH, SAVE_KEY, createFishingGame, availableFish } from '../src/fishing.js';
import { CAST_RANGES, RIGS, planCastTargets, rigWeight, preferredRig, createPresentation, advancePresentation, presentationCue, twitchPresentation } from '../src/angling.js';
const memory = value => {let raw=JSON.stringify(value);return {getItem:key=>key===SAVE_KEY?raw:null,setItem:(key,val)=>{raw=val;}};};
const saved = extra => memory({version:1,totalCatches:12,spot:'willow',coins:100,gear:{rod:0,line:0,lure:0},...extra});
const until = (game,phase) => {for(let i=0;i<2000&&game.getState().phase!==phase;i++)game.update(.05);assert.equal(game.getState().phase,phase);};
test('cast presets are classified correctly and never return dry targets',()=>{
  const spot={position:{x:0,z:0},cast:{x:10,z:0}};
  const height=(x,z)=>x>4&&z>2?-4:1;
  const targets=planCastTargets(spot,height);
  for(const zone of CAST_RANGES){
    const t=targets[zone];assert.ok(t);assert.equal(castZone(t.distance),zone);assert.ok(height(t.x,t.z)<0);
  }
  assert.deepEqual(planCastTargets(spot,()=>1),{});
});
test('rigs bias behavior without excluding any species or violating availability',()=>{
  for(const fish of FISH)for(const rig of RIGS)assert.ok(rigWeight(fish.id,rig.id)>0);
  assert.equal(preferredRig('brook-trout').id,'spinner');
  assert.equal(preferredRig('mirror-carp').id,'bottom');
  const candidates=availableFish({season:'summer',period:'day',spot:'willow'});
  const expected=(rig,id)=>rigWeight(id,rig)/candidates.reduce((sum,f)=>sum+rigWeight(f.id,rig),0);
  assert.ok(expected('spinner','rainbow-trout')>expected('float','rainbow-trout'));
  assert.ok(expected('bottom','mirror-carp')>expected('float','mirror-carp'));
  const random=(()=>{let x=42;return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/2**32);})();
  for(const rig of RIGS){
    const game=createFishingGame({storage:saved({rig:rig.id}),random});
    for(let i=0;i<100;i++){game.cast({distance:22});assert.ok(candidates.includes(game.getState().fish));assert.equal(game.cancelCast(),true);}
  }
});
test('rigs unlock after two catches, preserve saves and cannot be changed mid-cast',()=>{
  const novice=createFishingGame({storage:saved({totalCatches:1,rig:'spinner'})});
  assert.equal(novice.getState().rig,'float');assert.equal(novice.setRig('spinner'),false);
  const storage=saved({rig:'invalid'});
  const game=createFishingGame({storage,random:()=>.5});
  assert.equal(game.getState().rig,'float');assert.equal(game.setRig('invalid'),false);
  assert.equal(game.setRig('spinner'),true);
  assert.equal(createFishingGame({storage}).getState().rig,'spinner');
  game.cast();assert.equal(game.setRig('bottom'),false);assert.equal(game.getState().activeRig,'spinner');
  assert.equal(game.cancelCast(),true);assert.equal(game.setRig('bottom'),true);
});
test('spinner has shorter hook window and bottom rig has slower bites and a longer window',()=>{
  const states=Object.fromEntries(RIGS.map(rig=>{const game=createFishingGame({storage:saved({rig:rig.id}),random:()=>.5});game.cast();return [rig.id,game.getState()];}));
  assert.ok(states.spinner.biteDuration<states.float.biteDuration);
  assert.ok(states.bottom.biteDuration>states.float.biteDuration);
  assert.ok(states.bottom.waitDuration>states.float.waitDuration);
});
test('twitch timing is optional, simulation based, cooldown limited, and one clean twitch per cast',()=>{
  const p=createPresentation('spinner',5);
  advancePresentation(p,.5);assert.equal(presentationCue(p),'settling');
  assert.equal(twitchPresentation(p),'early');assert.ok(p.elapsed<.5);
  assert.equal(twitchPresentation(p),null);
  advancePresentation(p,1.8);assert.equal(presentationCue(p),'ready');
  const before=p.elapsed;assert.equal(twitchPresentation(p),'clean');assert.ok(p.elapsed>before);
  assert.equal(twitchPresentation(p),null);
  const passive=createPresentation('float',5);
  advancePresentation(passive,2);assert.equal(twitchPresentation(passive),null);
  const late=createPresentation('spinner',5);advancePresentation(late,4);
  assert.equal(twitchPresentation(late),null);
});
test('a well-timed twitch shortens the wait without skipping the bite or creating rewards',()=>{
  const events=[];
  const active=createFishingGame({storage:saved({rig:'spinner'}),random:()=>.5,onEvent:e=>events.push(e)});
  const passive=createFishingGame({storage:saved({rig:'spinner'}),random:()=>.5});
  for(const game of [active,passive]){game.cast();until(game,'waiting');}
  for(let i=0;i<200&&active.getState().presentation.cue!=='ready';i++){active.update(.05);passive.update(.05);}
  assert.equal(active.action(),true);assert.equal(active.action(),false);
  let at=0,pt=0;
  while(active.getState().phase==='waiting'&&at<1000){active.update(.05);at++;}
  while(passive.getState().phase==='waiting'&&pt<1000){passive.update(.05);pt++;}
  assert.ok(at<pt);assert.equal(active.getState().phase,'bite');assert.equal(passive.getState().phase,'bite');
  assert.equal(events.filter(e=>e.type==='nibble').length,2);
  assert.equal(events.filter(e=>e.type==='lure').length,1);
  assert.equal(active.getState().coins,100);assert.equal(active.getState().totalCatches,12);
});
