import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {bedFor, createBedPlayer, createScorePlayer, scoreId, SCORES} from '../src/soundtrack.js';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

function audioNode() {
  return {connect(node) { return node; }, disconnect() {}};
}

function context() {
  return {currentTime:5, state:'running', createMediaElementSource:audioNode,
    createGain:() => ({...audioNode(), gain:{value:0, cancelAndHoldAtTime(){},
      cancelScheduledValues(){}, setValueAtTime(){}, linearRampToValueAtTime(){}}})};
}

test('each score and seasonal shoreline resolves to a packaged recording', async () => {
  assert.equal(scoreId(undefined), 'docklight');
  assert.equal(scoreId('off'), 'off');
  assert.equal(scoreId('retired-score'), 'docklight');
  const beds = {willow:'willow-lap', pines:'pine-wind', moonfall:'cove-water'};
  for (const [spot, bed] of Object.entries(beds)) {
    for (const season of ['spring','summer','autumn']) assert.equal(bedFor(spot,season),bed);
    assert.equal(bedFor(spot,'winter'),'cove-ice');
  }
  const files = [...SCORES.map(s=>'music/'+s.id), ...[...Object.values(beds),'cove-ice'].map(id=>'ambience/'+id)];
  for (const file of files) assert.ok((await stat(new URL('../public/audio/'+file+'.mp3',import.meta.url))).size>4096,file);
});

test('a superseded music load cannot start after a different selection or mute', async () => {
  const decks = [];
  function media() {
    const gate=deferred();
    const deck={dataset:{},currentTime:0,gate,removed:false,addEventListener(){},removeAttribute(){},load(){},
      play:()=>gate.promise,pause(){},remove(){this.removed=true;}};
    decks.push(deck);
    return deck;
  }
  const player=createScorePlayer(context(),audioNode(),media);
  const folk=player.select('docklight',true);
  const jazz=player.select('porch-radio',true);
  decks[1].gate.resolve();
  await jazz;
  decks[0].gate.resolve();
  await folk;
  assert.equal(decks[0].removed,true);
  assert.equal(decks[1].removed,false);
  const winter=player.select('under-blue-ice',true);
  await player.select('under-blue-ice',false);
  decks[2].gate.resolve();
  await winter;
  assert.equal(decks[2].removed,true);
  player.dispose();
  assert.ok(decks.every(d=>d.removed));
});

test('a slow winter download cannot switch a summer lake back to ice', async t => {
  const ice=deferred(), starts=[];
  t.mock.method(globalThis,'fetch',async url=>({ok:true,arrayBuffer:()=>url.includes('ice')?ice.promise:Promise.resolve('water')}));
  const ctx={...context(),decodeAudioData:async value=>value,createBufferSource:()=>({
    ...audioNode(),start(){starts.push(this.buffer);},stop(){}
  })};
  const player=createBedPlayer(ctx,audioNode());
  const winter=player.select('cove-ice');
  await player.select('cove-water');
  ice.resolve('ice');
  await winter;
  assert.deepEqual(starts,['water']);
  player.dispose();
});
