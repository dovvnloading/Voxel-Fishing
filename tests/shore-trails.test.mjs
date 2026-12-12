import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FISH, SPOTS, SAVE_KEY, createFishingGame, fishingForecast } from '../src/fishing.js';
import { TRAILS, shoreSurvey } from '../src/shore-trails.js';
import { CAST_RANGES, preferredRig } from '../src/angling.js';
import { getFightProfile } from '../src/fight.js';

const distances={near:8,mid:14,far:22};
function store(save={}){
  let raw=JSON.stringify({version:1,...save});
  return {getItem:key=>key===SAVE_KEY?raw:null,setItem(key,value){assert.equal(key,SAVE_KEY);raw=value;}};
}
function until(game,phase){
  for(let i=0;i<400&&game.getState().phase!==phase;i++)game.update(.05);
  assert.equal(game.getState().phase,phase);
}
function land(game,zone){
  assert.ok(game.cast({distance:distances[zone]}));
  until(game,'bite');
  assert.ok(game.setReeling(true));
  for(let i=0;i<1800;i++){
    const {phase,tension,holding,catchResult}=game.getState();
    if(phase==='caught')return catchResult;
    assert.equal(phase,'reeling');
    if(tension>.61&&holding)game.setReeling(false);
    if(tension<.23&&!holding)game.setReeling(true);
    game.update(.05);
  }
  assert.fail('fish never landed');
}

test('each signature plate has alpha and the trail leads to its native habitat and tackle',()=>{
  assert.deepEqual(Object.keys(TRAILS),SPOTS.map(spot=>spot.id));
  for(const [spot,trail] of Object.entries(TRAILS)){
    const fish=FISH.find(item=>item.id===trail.id);
    assert.deepEqual(fish.spots,[spot]);
    assert.equal(getFightProfile(fish.id).preferredZone,trail.zone);
    assert.equal(preferredRig(fish.id).id,trail.rig);
    const chance=fishingForecast({...trail,spot,totalCatches:12}).entries.find(item=>item.fish===fish)?.probability;
    assert.ok(chance>0&&chance<1,'a normal cast can meet '+fish.name);
    const file=readFileSync(new URL('../public/art/fish/'+fish.id+'.webp',import.meta.url));
    assert.equal(file.toString('ascii',8,16),'WEBPVP8X');
    assert.ok(file[20]&16,'missing alpha channel');
    assert.equal(file.readUIntLE(24,3)+1,640);
  }
});

for(const {id:spot,unlock} of SPOTS){
  test(spot+' survey, retry, final surge, mastery and single settlement survive a reload',()=>{
    const storage=store({spot,totalCatches:unlock});
    const events=[];
    const make=()=>createFishingGame({storage,random:()=>.01,onEvent:e=>events.push(e)});
    const trail=TRAILS[spot];
    let game=make();
    assert.equal(game.followRise(trail.zone),false);
    for(const zone of CAST_RANGES){
      const result=land(game,zone);
      assert.equal(result.surveyReady,zone==='far');
      if(spot==='willow')assert.equal(result.mastered,zone==='far');
      assert.ok(game.releaseCatch());
    }
    game=make();
    const survey=()=>shoreSurvey(game.getState(),spot);
    assert.equal(survey().ready,true);
    assert.deepEqual(survey().ranges,CAST_RANGES);
    game.setEnvironment(trail);
    assert.ok(game.setRig(trail.rig));
    assert.ok(!game.followRise(CAST_RANGES.find(z=>z!==trail.zone)));
    assert.ok(game.followRise(trail.zone));
    const {entries}=fishingForecast({...game.getState(),zone:trail.zone});
    assert.deepEqual(entries.map(x=>[x.fish.id,x.probability]),[[trail.id,1]]);
    const before=game.getState();
    for(const phase of ['casting','bite','reeling']){
      assert.ok(game.cast({distance:distances[trail.zone]}));
      assert.ok(!game.leaveRise());
      assert.equal(game.getState().fish.id,trail.id);
      if(phase!=='casting')until(game,'bite');
      if(phase==='reeling')game.setReeling(true);
      if(phase==='bite')until(game,'escaped');
      else assert.ok(game.cancelCast());
      assert.equal(game.getState().rise,spot);
      assert.equal(game.getState().coins,before.coins);
      assert.equal(survey().complete,false);
    }
    events.length=0;
    const result=land(game,trail.zone);
    assert.equal(result.id,trail.id);
    assert.equal(result.rise,spot);
    assert.ok(result.mastered);
    assert.equal(events.find(e=>e.type==='tell')?.attack,trail.opening);
    assert.deepEqual(events.filter(e=>e.type==='final').map(e=>e.attack),[trail.finish]);
    assert.equal(game.getState().coins,before.coins+result.reward);
    assert.ok(game.keepCatch());
    assert.equal(game.releaseCatch(),false);
    game=make();
    game.setEnvironment(trail);
    assert.equal(survey().complete,true);
    assert.equal(survey().ready,false);
    assert.equal(game.getState().collection[trail.id].mastered,true);
    assert.equal(game.followRise(trail.zone),false);
    assert.ok(fishingForecast({...game.getState(),zone:trail.zone}).entries.length>1);
  });
}

test('a change of plan returns to ordinary odds and leaves the trail available',()=>{
  const storage=store({totalCatches:5,collection:{'reed-minnow':{count:3,waters:CAST_RANGES.map(z=>'willow/'+z)}}});
  const game=createFishingGame({storage,random:()=>0});
  for(const change of [
    ()=>game.leaveRise(),()=>game.setRig('bottom'),()=>game.setEnvironment({season:'winter'}),
    ()=>game.setEnvironment({period:'day'}),()=>game.setSpot('pines'),()=>game.cast({distance:22}),
  ]){
    game.setSpot('willow');
    game.setEnvironment(TRAILS.willow);
    game.setRig('spinner');
    assert.ok(game.followRise('near'));
    change();
    assert.equal(game.getState().rise,null);
    assert.ok(shoreSurvey(game.getState(),'willow').ready);
  }
  assert.equal(game.getState().fish.id,'reed-minnow');
});

test('old local records use only verified ranges, which outlive the bounded field log',()=>{
  const entry={fishId:'reed-minnow',spot:'willow',season:'summer',period:'day',rig:'float',length:12,weight:.14};
  const storage=store({totalCatches:8,collection:{'reed-minnow':{count:6},bluegill:{count:2,waters:['pines/mid','willow/else',null],rise:true,mastered:'yes'}},
    fieldwork:{recent:[{...entry,zone:'near'},{...entry,zone:'mid'},{...entry,zone:'bad'}]}});
  const game=createFishingGame({storage,random:()=>0});
  const state=game.getState();
  assert.deepEqual(shoreSurvey(state,'willow').ranges,['near','mid']);
  assert.deepEqual(shoreSurvey(state,'pines').ranges,[]);
  assert.equal(state.collection.bluegill.mastered,undefined);
  assert.equal(state.collection.bluegill.rise,undefined);
  for(let i=0;i<=12;i++){
    const result=land(game,'far');
    assert.equal(result.mastered,i===0);
    assert.equal(result.surveyReady,i===0);
    game.keepCatch();
  }
  const restored=createFishingGame({storage}).getState();
  assert.ok(restored.fieldwork.recent.every(e=>e.zone==='far'));
  assert.ok(shoreSurvey(restored,'willow').ready);
  assert.throws(()=>restored.collection['reed-minnow'].waters.push('pines/near'),TypeError);
});
