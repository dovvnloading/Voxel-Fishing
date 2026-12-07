import test from 'node:test';
import assert from 'node:assert/strict';
import { FISH, SPOTS, SAVE_KEY, createFishingGame, fishingForecast, discoveryPlan, availableFish } from '../src/fishing.js';
import { normalizeFieldwork, recordFieldCatch, expeditionSummary } from '../src/fieldwork.js';

const memory = initial => {
  let raw=initial===undefined?null:JSON.stringify(initial);
  return {getItem:key=>key===SAVE_KEY?raw:null,setItem:(_,value)=>{raw=value;}};
};
const oldSave = extra => ({
  version:1,totalCatches:12,coins:100,gear:{rod:1,line:0,lure:2},spot:'willow',collection:{},...extra,
});
const entry = extra => ({
  fishId:'reed-minnow',rarity:'common',spot:'willow',season:'summer',period:'day',rig:'float',zone:'near',
  weight:.2,length:12,lureWorked:false,hookRating:'clean',cleanFight:true,experienced:true,...extra,
});
const goal = (state,id) => expeditionSummary(state).find(item=>item.id===id);
function add(state,extra) { return recordFieldCatch(state,entry(extra),FISH); }

test('expeditions advance by the specified count or distinct value and reward exactly once',()=>{
  let state=normalizeFieldwork(null,FISH);
  const first=add(state);
  assert.equal(first.bonus,0);
  assert.equal(goal(state,'pier-regular').progress,0);
  assert.equal(goal(first.fieldwork,'pier-regular').progress,1);
  const second=add(first.fieldwork);
  assert.equal(goal(second.fieldwork,'living-journal').progress,1);
  assert.equal(goal(second.fieldwork,'casting-study').progress,1);
  const third=add(second.fieldwork);
  assert.equal(third.bonus,36); // pier (12) + experienced clean fights (24)
  assert.deepEqual(third.completed.map(item=>item.id),['pier-regular','steady-hands']);
  const reloaded=normalizeFieldwork(JSON.parse(JSON.stringify(third.fieldwork)),FISH);
  const fourth=add(reloaded);
  assert.equal(fourth.bonus,0);
  assert.equal(goal(fourth.fieldwork,'pier-regular').progress,3);
  assert.ok(Object.isFrozen(fourth.fieldwork));
  assert.ok(Object.isFrozen(fourth.fieldwork.progress['casting-study']));
});

test('all thirteen expeditions are reachable and never repeat their payout',()=>{
  let state=normalizeFieldwork(null,FISH);
  let bonus=0;
  const completed=[];
  // All legitimate fish/condition combinations, with the three rigs and cast ranges.
  // Test synthetic landed catches directly so no luck or real-time waits are needed.
  for(const fish of FISH) for(const spot of fish.spots) for(const season of fish.seasons) for(const period of fish.periods) {
    for(const [rig,zone] of [['float','near'],['spinner','mid'],['bottom','far']]){
      const result=recordFieldCatch(state,entry({fishId:fish.id,rarity:fish.rarity,spot,season,period,rig,zone,
        weight:fish.weight[0],length:fish.length[0],lureWorked:rig==='spinner'}),FISH);
      state=result.fieldwork;bonus+=result.bonus;completed.push(...result.completed.map(item=>item.id));
    }
  }
  assert.equal(expeditionSummary(state).length,13);
  assert.ok(expeditionSummary(state).every(item=>item.complete));
  assert.equal(new Set(completed).size,13);
  assert.equal(completed.length,13);
  assert.equal(bonus,323);
  assert.equal(add(state).bonus,0);
  assert.equal(state.recent.length,12);
});

test('malformed old saves cannot add arbitrary goals, invalid species, or oversized logs',()=>{
  const state=normalizeFieldwork({
    progress:{'pier-regular':999,'steady-hands':-8,'living-journal':['reed-minnow','reed-minnow','fake','yellow-perch'],
      'casting-study':['near','near','invalid','mid','far'],'rare-finds':['reed-minnow','aurora-trout'],bogus:12},
    recent:[entry({fishId:'fake'}),entry({weight:999,length:-8}),...Array.from({length:40},()=>entry())],
  },FISH);
  assert.equal(goal(state,'pier-regular').progress,3);
  assert.equal(goal(state,'steady-hands').progress,0);
  assert.equal(goal(state,'living-journal').progress,2);
  assert.equal(goal(state,'casting-study').progress,3);
  assert.equal(goal(state,'rare-finds').progress,1);
  assert.equal(state.progress.bogus,undefined);
  assert.equal(state.recent.length,11);
  assert.equal(state.recent[0].weight,.32);
  assert.equal(state.recent[0].length,8);
  assert.equal(add(state,{spot:'invalid'}).fieldwork,state);
});

test('a legacy version-one save preserves journal, tokens, rig and location without a windfall',()=>{
  const game=createFishingGame({storage:memory(oldSave({spot:'pines',rig:'bottom',collection:{'reed-minnow':{count:4,bestWeight:.3,bestLength:15}}}))});
  const state=game.getState();
  assert.equal(state.coins,100);
  assert.equal(state.totalCatches,12);
  assert.equal(state.spot,'pines');
  assert.equal(state.rig,'bottom');
  assert.equal(state.collection['reed-minnow'].count,4);
  assert.equal(state.fieldwork.recent.length,0);
  assert.ok(expeditionSummary(state.fieldwork).every(item=>item.progress===0));
});

function until(game,phase) {
  for(let i=0;i<2400&&game.getState().phase!==phase;i++){
    const state=game.getState();
    if(state.phase==='reeling') game.setReeling(state.tension<.65);
    game.update(.05);
  }
  assert.equal(game.getState().phase,phase);
}

test('landed fish atomically record cast-time conditions and bonus; cancel, reload and release do not duplicate it',()=>{
  const storage=memory();
  const events=[];
  const game=createFishingGame({storage,random:()=>.05,onEvent:event=>events.push(event)});
  game.setEnvironment({season:'spring',period:'dawn'});
  assert.ok(game.cast({distance:8}));
  assert.ok(game.cancelCast());
  assert.equal(game.getState().fieldwork.recent.length,0);
  for(let i=0;i<3;i++){
    game.setEnvironment({season:'spring',period:'dawn'});
    const before=game.getState().coins;
    assert.ok(game.cast({distance:8}));
    game.setEnvironment({season:'winter',period:'night'});
    until(game,'bite');game.setReeling(true);until(game,'caught');
    const state=game.getState(),result=state.catchResult;
    assert.equal(result.season,'spring');assert.equal(result.period,'dawn');
    assert.equal(state.fieldwork.recent[0].season,'spring');
    assert.equal(state.fieldwork.recent[0].period,'dawn');
    assert.equal(state.coins-before,result.reward);
    assert.equal(result.expeditionBonus,i===2?27:0);
    const refreshed=createFishingGame({storage});
    assert.equal(refreshed.getState().coins,state.coins);
    assert.deepEqual(refreshed.getState().fieldwork,state.fieldwork);
    assert.ok(game.releaseCatch());assert.equal(game.releaseCatch(),false);
    assert.equal(game.getState().coins,state.coins);
  }
  assert.equal(events.filter(item=>item.type==='fieldwork').length,1);
  const reloaded=createFishingGame({storage});
  assert.equal(goal(reloaded.getState().fieldwork,'first-light').progress,3);
  assert.equal(goal(reloaded.getState().fieldwork,'night-watch').progress,0);
  assert.equal(reloaded.getState().released,3);
  assert.equal(reloaded.getState().fieldwork.recent.length,3);
});

test('forecast matches actual weighted draws across seasons, times and locations',()=>{
  const collection={'reed-minnow':{count:1,bestWeight:.2,bestLength:12}};
  for(const season of ['spring','summer','autumn','winter']) for(const period of ['dawn','day','dusk','night']) for(const spot of SPOTS) {
    const save=oldSave({spot:spot.id,collection,rig:'bottom'});
    const options={...save,season,period,zone:'far'};
    const forecast=fishingForecast(options);
    assert.ok(Math.abs(forecast.entries.reduce((sum,item)=>sum+item.probability,0)-1)<1e-10);
    assert.equal(forecast.entries.length,availableFish(options).length);
    let cumulative=0;
    for(const item of forecast.entries){
      const pick=cumulative+item.probability/2;
      const game=createFishingGame({storage:memory(save),random:()=>pick});
      game.setEnvironment({season,period});
      assert.ok(game.cast({distance:22}));
      assert.equal(game.getState().fish.id,item.fish.id);
      cumulative+=item.probability;
    }
  }
});

test('tutorial forecast stays common and neutral, even with a requested advanced rig',()=>{
  const a=fishingForecast({totalCatches:1,rig:'bottom',zone:'far'});
  const b=fishingForecast({totalCatches:1,rig:'float',zone:'near'});
  assert.deepEqual(a,b);
  assert.ok(a.entries.every(item=>item.fish.rarity==='common'));
  assert.equal(a.unknownCount,a.entries.length);
  assert.ok(Math.abs(a.unknownChance-1)<1e-10);
});

test('discovery plan respects reachable ranges, unlocks, and never worsens odds',()=>{
  const collection=Object.fromEntries(FISH.filter(fish=>fish.id!=='petal-koi').map(fish=>[fish.id,{count:1}]));
  const options={...oldSave({collection}),season:'summer',period:'day',zone:'near',rig:'float'};
  const current=fishingForecast(options);
  const plan=discoveryPlan(options,['near','mid']);
  assert.equal(current.unknownChance,0);
  assert.equal(plan.season,'spring');
  assert.ok(['near','mid'].includes(plan.zone));
  assert.ok(plan.chance>0);
  assert.equal(plan.chance,fishingForecast({...options,...plan}).unknownChance);
  for(const season of ['spring','summer','autumn','winter']) for(const period of ['dawn','day','dusk','night'])
    for(const rig of ['float','spinner','bottom']) for(const zone of ['near','mid'])
      assert.ok(plan.chance>=fishingForecast({...options,season,period,rig,zone}).unknownChance-1e-10);
  const tutorial=discoveryPlan({...options,totalCatches:0},['near']);
  assert.equal(tutorial.rig,'float');assert.equal(tutorial.zone,'near');assert.equal(tutorial.chance,0);
});


test('expeditions use normalized cast ranges and authoritative catalog rarity',()=>{
  let state=normalizeFieldwork(null,FISH);
  for(const zone of ['invalid','fake',{},'near']){
    const result=add(state,{zone,rarity:'legendary',experienced:'yes',cleanFight:1});
    state=result.fieldwork;
  }
  assert.equal(goal(state,'casting-study').progress,1);
  assert.equal(goal(state,'rare-finds').progress,0);
  assert.equal(goal(state,'steady-hands').progress,0);
  assert.equal(state.recent[1].zone,null);
  const rare=FISH.find(fish=>fish.id==='petal-koi');
  state=add(state,{fishId:rare.id,rarity:'common',season:'spring',weight:rare.weight[0],length:rare.length[0]}).fieldwork;
  assert.equal(goal(state,'rare-finds').progress,1);
});

test('planner can retain a valid manual aim without recommending an unavailable preset',()=>{
  const collection=Object.fromEntries(FISH.filter(fish=>fish.id!=='mirror-carp').map(fish=>[fish.id,{count:1}]));
  const options={...oldSave({collection}),season:'spring',period:'day',zone:'far',rig:'bottom'};
  const plan=discoveryPlan(options,['near']);
  assert.ok(plan.chance>=fishingForecast(options).unknownChance-1e-10);
  assert.equal(plan.zone,'far');
  const unknownAim=discoveryPlan({...options,zone:null},['near']);
  assert.ok([null,'near'].includes(unknownAim.zone));
});

test('a completely unknown or complete catalog has exact bounded forecast odds',()=>{
  for(const spot of SPOTS) for(const season of ['spring','summer','autumn','winter']) for(const period of ['dawn','day','dusk','night']){
    const options={totalCatches:12,spot:spot.id,season,period,rig:'spinner',zone:'far'};
    assert.equal(fishingForecast(options).unknownChance,1);
    assert.equal(fishingForecast({...options,collection:Object.fromEntries(FISH.map(fish=>[fish.id,{count:1}]))}).unknownChance,0);
  }
});
