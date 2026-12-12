import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../src/audio.js';

// Record graph connections and AudioParam automation, without a browser,
// a sound device, timers on the audio clock, or network/recording reads.
class Param {
  constructor(value = 0, hold = true) {
    this.value = value;
    this.events = [];
    if (!hold) this.cancelAndHoldAtTime = undefined;
  }
  cancelAndHoldAtTime(time) { this.events.push(['hold',time]); }
  cancelScheduledValues(time) { this.events.push(['cancel',time]); }
  setValueAtTime(value,time) { this.events.push(['set',value,time]); }
  linearRampToValueAtTime(value,time) { this.events.push(['linear',value,time]); }
  exponentialRampToValueAtTime(value,time) { this.events.push(['exponential',value,time]); }
  setTargetAtTime(value,time,constant) { this.events.push(['target',value,time,constant]); }
}

const flush = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, options = {}, hold = true) {
  let ctx;
  const media = [];
  class FakeAudioContext {
    constructor() {
      ctx = this;
      this.nodes = [];
      this.currentTime = 10;
      this.sampleRate = 8;
      this.state = 'suspended';
      this.destination = this.node('destination');
    }
    node(kind, properties = {}) {
      const node = {
        kind, outputs: [], ...properties,
        connect(target) { this.outputs.push(target); return target; },
        disconnect() { this.outputs.length = 0; },
        start() {}, stop() {}
      };
      this.nodes.push(node);
      return node;
    }
    param(value) { return new Param(value,hold); }
    createGain() { return this.node('gain',{gain:this.param(1)}); }
    createDynamicsCompressor() {
      return this.node('compressor',Object.fromEntries(
        ['threshold','knee','ratio','attack','release'].map(key=>[key,this.param()])));
    }
    createBuffer(_channels, length) {
      const data = new Float32Array(length);
      return {kind:'noise', getChannelData:()=>data};
    }
    createBufferSource() { return this.node('buffer',{playbackRate:this.param(1)}); }
    createBiquadFilter() { return this.node('filter',{frequency:this.param(),Q:this.param()}); }
    createStereoPanner() { return this.node('panner',{pan:this.param()}); }
    createOscillator() { return this.node('oscillator',{frequency:this.param()}); }
    createMediaElementSource(element) { return this.node('media',{element}); }
    async decodeAudioData(bytes) {
      return {kind:new Uint8Array(bytes)[0] === 1 ? 'foley' : 'bed'};
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
  }

  const document = {
    body: {append() {}},
    createElement() {
      const element = {
        dataset:{}, currentTime:0, removed:false,
        async play() {}, pause() {}, addEventListener() {}, removeAttribute() {}, load() {},
        remove() { this.removed = true; }
      };
      media.push(element);
      return element;
    }
  };
  for (const [key,value] of Object.entries({window:{AudioContext:FakeAudioContext},document})) {
    const previous = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    t.after(()=>previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
  t.mock.method(globalThis,'fetch',async url=>({
    ok:true,
    arrayBuffer:async()=>Uint8Array.of(String(url).includes('lake-foley') ? 1 : 2).buffer
  }));
  const audio = createAudio(options);
  t.after(()=>audio.dispose());
  assert.equal(await audio.unlock(),true);
  await flush(); // settle the asynchronous bed, foley decode and music play
  return {audio,ctx,media};
}

function pathFrom(node) {
  const path = [node];
  while (node.outputs.length) {
    assert.equal(node.outputs.length,1,'no duplicate or bypass output');
    node = node.outputs[0];
    path.push(node);
  }
  return path;
}

function graph(ctx) {
  const compressor = ctx.nodes.find(n=>n.kind==='compressor');
  const master = ctx.nodes.find(n=>n.kind==='gain' && n.outputs[0]===compressor);
  assert.deepEqual(master.outputs,[compressor]);
  assert.deepEqual(compressor.outputs,[ctx.destination]);
  const buses = ctx.nodes.filter(n=>n.kind==='gain' && n.outputs[0]===master);
  assert.equal(buses.length,3,'three independent mix buses feed the master');
  const source = ctx.nodes.find(n=>n.kind==='media');
  const [deck] = source.outputs;
  const [duck] = deck.outputs;
  const [music] = duck.outputs;
  const bed = ctx.nodes.find(n=>n.kind==='buffer' && n.buffer?.kind==='bed');
  const ambience = bed.outputs[0].outputs[0];
  assert.ok(buses.includes(music));
  assert.ok(buses.includes(ambience));
  assert.notEqual(music,ambience);
  const interaction = buses.find(n=>n!==music && n!==ambience);
  assert.deepEqual(pathFrom(source),[source,deck,duck,music,master,compressor,ctx.destination]);
  assert.deepEqual(pathFrom(bed).slice(-4),[ambience,master,compressor,ctx.destination]);
  return {master,ambience,music,interaction,duck,compressor};
}

function foleySources(ctx) {
  return ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='foley');
}

test('recorded score, shoreline, birds and interactions route through independent gains',async t=>{
  const {audio,ctx} = await fixture(t,{volume:.46,musicLevel:'low'});
  const {master,ambience,music,interaction,duck,compressor} = graph(ctx);
  assert.equal(master.gain.value,0);
  assert.deepEqual(master.gain.events,[['target',.46,10,.035]]);
  assert.equal(ambience.gain.value,1);
  assert.equal(interaction.gain.value,1);
  assert.equal(music.gain.value,.31);
  assert.equal(duck.gain.value,1);
  assert.deepEqual(duck.gain.events,[]);

  const noise = ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='noise');
  assert.equal(noise.length,2);
  for (const source of noise) {
    assert.deepEqual(pathFrom(source).slice(-4),[ambience,master,compressor,ctx.destination]);
  }
  audio.update(8);
  assert.equal(foleySources(ctx).length,1);
  assert.deepEqual(pathFrom(foleySources(ctx)[0]).slice(-4),[ambience,master,compressor,ctx.destination]);
  audio.event('bite');
  audio.event('catch');
  audio.event('reel');
  assert.equal(foleySources(ctx).length,4);
  for (const source of foleySources(ctx).slice(1)) {
    assert.deepEqual(pathFrom(source).slice(-4),[interaction,master,compressor,ctx.destination]);
  }
  // Existing bite ambience dip remains intact; interaction gain is unaffected.
  assert.deepEqual(ambience.gain.events,[['cancel',10],['target',.54,10,.025],['target',1,10+.48,.24]]);
  assert.deepEqual(interaction.gain.events,[]);

  const duckEvents = duck.gain.events.slice();
  audio.setMusicLevel('full');
  assert.deepEqual(music.gain.events,[['target',.82,10,.10]]);
  assert.deepEqual(duck.gain.events,duckEvents);
  audio.setMusicLevel('invalid');
  assert.equal(music.gain.events.length,1);
  audio.setVolume(.7);
  assert.deepEqual(master.gain.events.at(-1),['target',.7,10,.1]);
  assert.deepEqual(interaction.gain.events,[]);
});

for (const hold of [true,false]) {
  test('bite and landing schedule a continuous, non-stacking music dip ('+
    (hold?'cancel-and-hold':'fallback')+')',async t=>{
    const {audio,ctx} = await fixture(t,{},hold);
    const {duck,music,ambience,interaction,master} = graph(ctx);
    function expectDuck(name,now,from) {
      ctx.currentTime = now;
      const before = duck.gain.events.length;
      audio.event(name);
      const events = duck.gain.events.slice(before);
      const attack = now+.04, release = attack+.45;
      assert.equal(events.length,5);
      assert.deepEqual(events[0],[hold?'hold':'cancel',now]);
      assert.equal(events[1][0],'set');
      assert.ok(Math.abs(events[1][1]-from)<1e-9,'retrigger starts at the running envelope value');
      assert.equal(events[1][2],now);
      assert.deepEqual(events.slice(2),[
        ['linear',.63,attack],['set',.63,release],['linear',1,release+.50]
      ]);
    }
    expectDuck('bite',10,1);
    expectDuck('catch',10.02,.815); // mid-attack
    expectDuck('bite',10.30,.63); // mid-hold
    expectDuck('catch',10.30+.04+.45+.25,.815); // mid-release
    expectDuck('catch',13,1); // fully restored
    const before = duck.gain.events.slice();
    const ambienceBefore = ambience.gain.events.slice();
    audio.event('nibble');
    audio.event('hook');
    assert.deepEqual(duck.gain.events,before);
    assert.deepEqual(ambience.gain.events,ambienceBefore);
    assert.deepEqual(music.gain.events,[]);
    assert.deepEqual(interaction.gain.events,[]);
    assert.deepEqual(master.gain.events,[['target',.55,10,.035]]);
  });
}

test('master mute (including M), music level and lake-only mode retain existing semantics',async t=>{
  const {audio,ctx,media} = await fixture(t,{volume:.46,music:'porch-radio',musicLevel:'standard'});
  const {master,ambience,music,interaction,duck} = graph(ctx);
  assert.equal(music.gain.value,.54);
  assert.equal(media[0].dataset.score,'porch-radio');
  audio.event('catch');
  const before = duck.gain.events.slice();
  const ambienceBefore = ambience.gain.events.slice();
  const effects = foleySources(ctx).length;
  // Both the settings switch and KeyM call setEnabled in main.js.
  assert.equal(audio.setEnabled(false),false);
  assert.deepEqual(master.gain.events.at(-1),['target',0,10,.045]);
  audio.event('bite');
  audio.event('catch');
  audio.update(20);
  assert.deepEqual(duck.gain.events,before);
  assert.deepEqual(ambience.gain.events,ambienceBefore);
  assert.equal(foleySources(ctx).length,effects);
  audio.setVolume(.72);
  audio.setMusicLevel('full');
  assert.equal(audio.volume,.72);
  assert.deepEqual(master.gain.events.at(-1),['target',0,10,.1]);
  assert.deepEqual(music.gain.events.at(-1),['target',.82,10,.1]);

  // Allow the existing delayed suspension and score fade to finish.
  await new Promise(resolve=>setTimeout(resolve,280));
  assert.equal(ctx.state,'suspended');
  assert.equal(media[0].removed,true);
  assert.equal(audio.setEnabled(true),true);
  await flush();
  assert.equal(ctx.state,'running');
  assert.deepEqual(master.gain.events.at(-1),['target',.72,10,.045]);
  assert.equal(media[1].dataset.score,'porch-radio');
  const replacement = ctx.nodes.find(n=>n.kind==='media' && n.element===media[1]);
  const [deck] = replacement.outputs;
  assert.deepEqual(deck.outputs,[duck]);

  audio.setMusic('off');
  assert.deepEqual(deck.gain.events.at(-1),['linear',0,10+.15]);
  assert.deepEqual(master.gain.events.at(-1),['target',.72,10,.045]);
  assert.deepEqual(interaction.gain.events,[]);
  assert.deepEqual(ambience.gain.events,ambienceBefore);
  audio.event('catch');
  assert.equal(foleySources(ctx).length,effects+1);
  assert.equal(pathFrom(foleySources(ctx).at(-1))[3],interaction);
});

test('saved sound-off and lake-only settings are respected at first unlock',async t=>{
  const {audio,ctx,media} = await fixture(t,{enabled:false,music:'off',musicLevel:'full',volume:.46});
  const compressor = ctx.nodes.find(n=>n.kind==='compressor');
  const master = ctx.nodes.find(n=>n.kind==='gain' && n.outputs[0]===compressor);
  assert.equal(audio.enabled,false);
  assert.deepEqual(master.gain.events,[['target',0,10,.035]]);
  assert.equal(media.length,0);
  audio.event('bite');
  assert.equal(foleySources(ctx).length,0);
  audio.setEnabled(true);
  await flush();
  assert.deepEqual(master.gain.events.at(-1),['target',.46,10,.045]);
  assert.equal(media.length,0);
  audio.setMusic('docklight');
  await flush();
  assert.equal(graph(ctx).music.gain.value,.82);
});
