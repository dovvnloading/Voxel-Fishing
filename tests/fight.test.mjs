import test from 'node:test';
import assert from 'node:assert/strict';
import { createFishingGame, FISH, SAVE_KEY } from '../src/fishing.js';
import { FIGHT_PROFILES, getFightProfile, createFight, stepFight, castZone, habitatWeight, hookRating } from '../src/fight.js';

const save = (totalCatches=12, gear={rod:0,line:0,lure:0}) => {
  let raw = JSON.stringify({version:1,coins:100,totalCatches,streak:3,bestStreak:3,gear,spot:'willow'});
  return {getItem:key=>key===SAVE_KEY?raw:null,setItem:(key,value)=>{raw=value;}};
};
const until = (game, phase) => {
  for(let i=0;i<1200 && game.getState().phase!==phase;i++)game.update(.05);
  assert.equal(game.getState().phase,phase);
};
const make = (id, size=.5, rarity='common', gear={rod:0,line:0,lure:0}) =>
  createFight({fish:{id,rarity},size,gear,catches:12,rating:'clean',random:()=>.5});

test('every species has a behavior profile; cast distance changes weights without excluding species',()=>{
  assert.equal(new Set(FISH.map(f=>getFightProfile(f.id))).size,Object.keys(FIGHT_PROFILES).length);
  for(const fish of FISH)for(const zone of ['near','mid','far'])assert.ok(habitatWeight(fish.id,zone)>0);
  assert.ok(habitatWeight('reed-minnow','near')>habitatWeight('reed-minnow','far'));
  assert.ok(habitatWeight('mirror-carp','far')>habitatWeight('mirror-carp','near'));
  assert.deepEqual([castZone(6),castZone(10),castZone(19),castZone(NaN)],['near','mid','far',null]);
});
test('runs are telegraphed, have distinct durations, and can be exhausted safely',()=>{
  const minnow=make('reed-minnow'), carp=make('mirror-carp');
  const timeline=f=>{const events=[];for(let i=0;i<160;i++){
    const holding=f.move!=='run'&&f.tension<.68;
    for(const type of stepFight(f,.05,holding))events.push([type,i]);
  }return events;};
  const a=timeline(minnow),b=timeline(carp);
  assert.equal(a[0][0],'tell'); assert.equal(a[1][0],'rush'); assert.equal(a[2][0],'recover');
  assert.ok(a[0][1]<b[0][1]); assert.ok(a[2][1]-a[1][1]<b[2][1]-b[1][1]);
  assert.ok(minnow.stamina<1 && carp.stamina<1);
});
test('larger fish create more tension and retrieve more slowly with identical input',()=>{
  const small=make('mirror-carp',0),large=make('mirror-carp',1);
  for(let i=0;i<20;i++){stepFight(small,.05,true);stepFight(large,.05,true);}
  assert.ok(large.tension>small.tension);
  assert.ok(large.progress<small.progress);
});
test('timing changes hook quality, but even a late hook works',()=>{
  assert.deepEqual([hookRating(.2,4),hookRating(2,4),hookRating(3.9,4)],['clean','steady','late']);
  const game=createFishingGame({storage:save(),random:()=>.5});
  game.cast({distance:23});until(game,'bite');
  for(let i=0;i<75;i++)game.update(.05);
  assert.equal(game.action(),true);
  assert.equal(game.getState().fight.hookRating,'late');
  assert.equal(game.getState().holding,false);
  assert.equal(game.getState().castZone,'far');
});
test('overstrain is recoverable before the break threshold; prolonged slack loses a hooked fish',()=>{
  const fight=make('mirror-carp');
  fight.tension=.96;
  stepFight(fight,.15,true);
  assert.equal(fight.outcome,null);
  assert.ok(fight.strain>0);
  for(let i=0;i<12;i++)stepFight(fight,.05,false);
  assert.equal(fight.outcome,null); assert.equal(fight.strain,0);
  const game=createFishingGame({storage:save(),random:()=>.5});
  game.action();until(game,'bite');game.action();
  until(game,'escaped');
  assert.equal(game.getState().escapeReason,'slack');
  assert.equal(game.getState().coins,100);
  assert.equal(game.getState().streak,0);
});
test('cancel before the bite preserves streak, after hook forfeits the fight, and never pays rewards',()=>{
  const game=createFishingGame({storage:save(),random:()=>.5});
  game.action();assert.equal(game.cancelCast(),true);
  assert.equal(game.getState().phase,'idle');
  assert.equal(game.getState().streak,3);
  game.action();until(game,'bite');game.setReeling(true);
  assert.equal(game.cancelCast(),true);
  assert.equal(game.getState().escapeReason,'cancelled');
  assert.equal(game.getState().streak,0);
  assert.equal(game.getState().coins,100);
  assert.equal(game.cancelCast(),false);
});
test('all catalog species are beatable with base gear by reading the tell, run, and recovery cues',()=>{
  for(const fish of FISH){
    const f=make(fish.id,.9,fish.rarity);
    let resting=false;
    for(let i=0;i<1800&&!f.outcome;i++){
      if(f.tension>.72 || f.move==='run' || (f.move==='tell'&&f.tension>.42))resting=true;
      if(f.tension<.22 && f.move!=='run')resting=false;
      stepFight(f,.05,!resting);
      for(const value of [f.tension,f.progress,f.security,f.stamina])assert.ok(value>=0&&value<=1,fish.id);
    }
    assert.equal(f.outcome,'land',fish.id);
  }
});
test('a held first catch stays forgiving and an advanced fight awards skill only once',()=>{
  const game=createFishingGame({storage:save(),random:()=>.5});
  game.action();until(game,'bite');game.setReeling(true);
  let resting=false;
  for(let i=0;i<1200&&game.getState().phase==='reeling';i++){
    const s=game.getState();
    if(s.tension>.72||s.rush)resting=true;
    if(s.tension<.22&&!s.rush)resting=false;
    game.setReeling(!resting);game.update(.05);
  }
  const caught=game.getState();
  assert.equal(caught.phase,'caught');
  assert.equal(caught.catchResult.hookRating,'clean');
  assert.ok(caught.catchResult.skillBonus>=2);
  assert.equal(caught.coins,100+caught.catchResult.reward);
  assert.equal(game.releaseCatch(),true); assert.equal(game.keepCatch(),false);
  assert.equal(game.getState().coins,caught.coins);
});
