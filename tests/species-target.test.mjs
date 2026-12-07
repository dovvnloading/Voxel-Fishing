import test from 'node:test';
import assert from 'node:assert/strict';
import { FISH, SPOTS, SAVE_KEY, createFishingGame, fishingForecast, speciesChance, speciesPlan } from '../src/fishing.js';

const records=Object.fromEntries(['reed-minnow','yellow-perch','aurora-trout'].map(id=>[id,{count:1}]));
const save=extra=>({version:1,totalCatches:12,coins:100,spot:'willow',rig:'float',collection:records,gear:{rod:0,line:0,lure:2},...extra});
const memory=initial=>{
  let raw=JSON.stringify(initial);
  return {getItem:key=>key===SAVE_KEY?raw:null,setItem:(_,value)=>{raw=value;}};
};
const ranges={willow:['near'],pines:['mid'],moonfall:['far']};
const options=extra=>({...save(),season:'summer',period:'day',zone:'near',targetFishId:'aurora-trout',...extra});
function until(game,phase){
  for(let i=0;i<2400&&game.getState().phase!==phase;i++){
    const s=game.getState();
    if(s.phase==='reeling')game.setReeling(s.tension<.65);
    game.update(.05);
  }
  assert.equal(game.getState().phase,phase);
}

test('targets are optional and restricted to discovered species; old and corrupted saves stay safe',()=>{
  const storage=memory(save());
  const game=createFishingGame({storage});
  assert.equal(game.getState().targetFishId,null);
  assert.equal(game.setTargetFish('heart-of-the-lake'),false);
  assert.equal(game.setTargetFish('constructor'),false);
  assert.equal(game.setTargetFish('reed-minnow'),true);
  assert.equal(createFishingGame({storage}).getState().targetFishId,'reed-minnow');
  assert.equal(game.setTargetFish(null),true);
  assert.equal(createFishingGame({storage}).getState().targetFishId,null);
  assert.equal(createFishingGame({storage:memory(save({targetFishId:'heart-of-the-lake'}))}).getState().targetFishId,null);
  assert.equal(speciesPlan(options({targetFishId:'heart-of-the-lake'}),ranges),null);
  assert.equal(speciesChance(options({targetFishId:'heart-of-the-lake'})),0);
});

test('target forecast equals the actual shared pool and respects conditions',()=>{
  const current=options();
  assert.equal(speciesChance(current),0);
  const plan=speciesPlan(current,ranges);
  assert.ok(plan.chance>0);
  assert.ok(['pines','moonfall'].includes(plan.spot));
  assert.ok(['winter','spring'].includes(plan.season));
  assert.equal(plan.period,'night');
  assert.ok(ranges[plan.spot].includes(plan.zone));
  const planned={...current,...plan};
  assert.equal(plan.chance,fishingForecast(planned).entries.find(e=>e.fish.id==='aurora-trout').probability);
  let best=0;
  for(const spot of SPOTS)for(const zone of ranges[spot.id])
    for(const season of ['spring','summer','autumn','winter'])for(const period of ['dawn','day','dusk','night'])
      for(const rig of ['float','spinner','bottom']){
        const c=fishingForecast({...current,spot:spot.id,season,period,rig,zone}).entries.find(e=>e.fish.id==='aurora-trout')?.probability??0;
        best=Math.max(best,c);
      }
  assert.equal(plan.chance,best);
  assert.equal(speciesPlan(planned,ranges).changes,0);
});

test('planning cannot travel to locked spots or invent unavailable presets; tutorial stays on float',()=>{
  assert.equal(speciesPlan(options({totalCatches:4}),ranges).chance,0);
  assert.equal(speciesPlan(options(),{willow:['near'],pines:[],moonfall:[]}).chance,0);
  const tutorial=speciesPlan(options({totalCatches:1,targetFishId:'reed-minnow',rig:'bottom',zone:'mid'}),ranges);
  assert.equal(tutorial.spot,'willow');
  assert.equal(tutorial.rig,'float');
  assert.ok(['near','mid'].includes(tutorial.zone));
  assert.ok(tutorial.chance>0);
  assert.equal(speciesPlan(options({targetFishId:'reed-minnow',zone:'mid'}),{}).zone,'mid');
});

test('tracking is locked during an active cast and cancellation preserves it',()=>{
  const storage=memory(save());
  const game=createFishingGame({storage,random:()=>.05});
  assert.equal(game.setTargetFish('reed-minnow'),true);
  assert.ok(game.cast({distance:8}));
  assert.equal(game.setTargetFish('yellow-perch'),false);
  assert.equal(game.setTargetFish(null),false);
  assert.ok(game.cancelCast());
  assert.equal(game.getState().targetFishId,'reed-minnow');
  assert.equal(game.setTargetFish('yellow-perch'),true);
  assert.equal(createFishingGame({storage}).getState().targetFishId,'yellow-perch');
});

test('matching and nonmatching catches use the same RNG, rewards and journal rules',()=>{
  function run(target){
    const storage=memory(save({totalCatches:1,gear:{rod:0,line:0,lure:0},targetFishId:target}));
    let draws=0;
    const game=createFishingGame({storage,random:()=>{draws++;return .05;}});
    const before=game.getState().coins;
    assert.ok(game.cast({distance:8}));
    game.setEnvironment({season:'winter',period:'night'});
    until(game,'bite');assert.ok(game.setReeling(true));until(game,'caught');
    const state=game.getState(),result=state.catchResult;
    assert.equal(result.targetFishId,target);
    assert.equal(result.targetMatched,target===result.id);
    assert.equal(result.season,'summer');
    assert.equal(state.coins-before,result.reward);
    assert.equal(game.setTargetFish(null),false);
    assert.ok(game.releaseCatch());
    assert.equal(game.releaseCatch(),false);
    assert.equal(game.getState().coins,state.coins);
    assert.equal(createFishingGame({storage}).getState().targetFishId,target);
    return {result,draws,coins:state.coins};
  }
  const neutral=run(null),match=run('reed-minnow'),miss=run('yellow-perch');
  assert.equal(match.result.id,'reed-minnow');
  assert.equal(match.result.targetMatched,true);
  assert.equal(miss.result.targetMatched,false);
  for(const tracked of [match,miss]){
    assert.equal(tracked.result.id,neutral.result.id);
    assert.equal(tracked.result.weight,neutral.result.weight);
    assert.equal(tracked.result.reward,neutral.result.reward);
    assert.equal(tracked.draws,neutral.draws);
    assert.equal(tracked.coins,neutral.coins);
  }
});
