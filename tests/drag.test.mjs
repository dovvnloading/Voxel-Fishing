import test from 'node:test';
import assert from 'node:assert/strict';
import { createFight, stepFight, fightSnapshot, setDrag, reelSpeed } from '../src/fight.js';
import { createFishingGame, SAVE_KEY } from '../src/fishing.js';

const fight=(catches=3)=>createFight({fish:{id:'mirror-carp',rarity:'uncommon'},
  gear:{rod:0,line:0,lure:0},size:.5,catches,rating:'clean',random:()=>.5});

test('the first two catches and finished fights cannot change drag',()=>{
  for(const catches of [0,1]){
    const f=fight(catches);
    assert.equal(setDrag(f,'firm'),false);
    assert.equal(fightSnapshot(f).drag,'normal');
  }
  const f=fight();
  assert.equal(setDrag(f,'broken'),false);
  assert.equal(setDrag(f,'normal'),false);
  for(let i=0;i<400&&!f.outcome;i++)stepFight(f,.05,true);
  assert.equal(f.outcome,'tension');
  assert.equal(setDrag(f,'light'),false);
});

test('each drag trades retrieval for strain and changes crank speed without changing attack timing',()=>{
  const results=['light','normal','firm'].map(id=>{
    const f=fight();
    setDrag(f,id);
    for(let i=0;i<20;i++)stepFight(f,.05,true);
    assert.ok(Math.abs(f.remaining-(f.duration-1))<1e-8, 'duration must not depend on drag');
    return [f.progress,f.tension,reelSpeed(f.tension,id)];
  });
  for(const i of [0,1,2])assert.ok(results[0][i]<results[1][i]&&results[1][i]<results[2][i]);
});

test('the light clutch integrates a partial slip, pays out under a run, and eases a loaded spool',()=>{
  const f=fight();
  f.tension=.629;
  assert.ok(setDrag(f,'light'));
  const start=f.progress;
  stepFight(f,.05,true);
  assert.ok(f.progress>start&&f.progress<start+.003);
  assert.equal(f.tension,f.drag.slip);
  assert.ok(fightSnapshot(f).slipping);
  const stopped=f.progress;
  stepFight(f,.05,true);
  assert.equal(f.progress,stopped);
  for(let i=0;i<200&&f.move!=='run';i++)stepFight(f,.05,true);
  stepFight(f,.05,true);
  assert.ok(f.progress<stopped&&f.tension<=f.drag.slip);
  stepFight(f,.05,false);
  assert.ok(!f.slipping&&f.tension<f.drag.slip);
  f.tension=.85;
  const before=[f.tension,f.progress,f.strain,f.security,f.stamina,f.remaining];
  assert.ok(setDrag(f,'firm'));
  assert.ok(setDrag(f,'light'));
  assert.deepEqual([f.tension,f.progress,f.strain,f.security,f.stamina,f.remaining],before);
  stepFight(f,.05,true);
  assert.ok(f.slipping&&f.tension<.85);
});

test('drag is local to the fight and slip stops on button release',()=>{
  const storage={getItem:key=>key===SAVE_KEY?'{"version":1,"totalCatches":5}':null,setItem(){}};
  const game=createFishingGame({storage,random:()=>0});
  assert.equal(game.setDrag('light'),false);
  for(let n=0;n<2;n++){
    game.cast({distance:8});
    for(let i=0;i<250&&game.getState().phase!=='bite';i++)game.update(.05);
    assert.ok(game.setReeling(true));
    assert.equal(game.getState().fight.drag,'normal');
    assert.ok(game.setDrag('light'));
    for(let i=0;i<250&&!game.getState().fight.slipping;i++)game.update(.05);
    assert.equal(game.getState().fight.slipping,true);
    game.setReeling(false);
    assert.equal(game.getState().fight.slipping,false);
    assert.ok(game.cancelCast());
  }
});
