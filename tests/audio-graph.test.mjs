import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio,floatPanFromScreenX} from '../src/audio.js';
import {createSeededRandom} from '../src/review-seed.js';
import bank from '../src/foley-cues.json' with {type:'json'};

test('float screen x maps to eased, clamped and mono-safe pan',()=>{
  assert.equal(floatPanFromScreenX(0),0);
  assert.equal(floatPanFromScreenX(-0),0);
  assert.equal(floatPanFromScreenX(-1),-.35);
  assert.equal(floatPanFromScreenX(1),.35);
  assert.equal(floatPanFromScreenX(-20),-.35);
  assert.equal(floatPanFromScreenX(20),.35);
  for(const invalid of [NaN,Infinity,-Infinity,undefined,null,'0.5']){
    assert.equal(floatPanFromScreenX(invalid),0);
  }
  assert.ok(floatPanFromScreenX(.5)>0 && floatPanFromScreenX(.5)<.35*.5);
  assert.equal(floatPanFromScreenX(-.5),-floatPanFromScreenX(.5));
  for(let i=-200;i<=200;i++){
    const pan=floatPanFromScreenX(i/100);
    assert.ok(Math.abs(pan)<=.35);
    // StereoPannerNode's mono-input equal-power coefficients, compared
    // with their sum at centre (any mono downmix factor cancels).
    const angle=(pan+1)*Math.PI/4;
    const monoDb=20*Math.log10((Math.cos(angle)+Math.sin(angle))/Math.SQRT2);
    assert.ok(Math.abs(monoDb)<=1,'mono level within 1 dB of centre');
  }
});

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
const bedNames = ['willow-lap','pine-wind','cove-water','cove-ice'];
const bedBytes = url => Uint8Array.of(2, bedNames.findIndex(id=>url.includes(id))+1).buffer;

async function fixture(t, options = {}, hold = true, controls = {}) {
  let ctx;
  const media = [], contexts = [];
  class FakeAudioContext {
    constructor() {
      ctx = this;
      contexts.push(this);
      this.resumeCalls = this.suspendCalls = 0;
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
        starts: [], stops: [],
        start(...args) { this.starts.push(args); }, stop(...args) { this.stops.push(args); }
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
      const data = new Uint8Array(bytes);
      return {kind:data[0] === 1 ? 'foley' : 'bed', id:bedNames[data[1]-1]};
    }
    changeState(state) {
      this.state = state;
      this.onstatechange?.();
    }
    async resume() {
      this.resumeCalls++;
      if (controls.resume) return controls.resume(this);
      this.changeState('running');
    }
    async suspend() {
      this.suspendCalls++;
      if (controls.suspend) return controls.suspend(this);
      this.changeState('suspended');
    }
    async close() { this.changeState('closed'); }
  }

  function eventTarget() {
    const listeners = new Map();
    return {
      addEventListener(name, fn) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(fn);
      },
      removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
      dispatch(name) { for (const fn of listeners.get(name) || []) fn(); },
      listenerCount(name) { return listeners.get(name)?.size || 0; }
    };
  }
  const document = {
    ...eventTarget(),
    hidden: false,
    setHidden(value) { this.hidden = value; this.dispatch('visibilitychange'); },
    body: {append() {}},
    createElement() {
      const element = {
        dataset:{}, currentTime:0, removed:false, playing:false, playCalls:0,
        async play() {
          this.playCalls++;
          if (controls.play) await controls.play(this);
          this.playing = true;
        },
        pause() { this.playing = false; }, addEventListener() {}, removeAttribute() {}, load() {},
        remove() { this.removed = true; }
      };
      media.push(element);
      return element;
    }
  };
  const window = {...eventTarget(), AudioContext:FakeAudioContext};
  for (const [key,value] of Object.entries({window,document})) {
    const previous = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    t.after(()=>previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
  t.mock.method(globalThis,'fetch',async url=>({
    ok:true,
    arrayBuffer:async()=>{
      if (controls.bytes) return controls.bytes(String(url));
      return String(url).includes('lake-foley') ? Uint8Array.of(1).buffer : bedBytes(String(url));
    }
  }));
  const audio = createAudio(options);
  t.after(()=>audio.dispose());
  if (controls.autoUnlock !== false) {
    assert.equal(await audio.unlock(),options.enabled !== false);
    await flush(); // settle the asynchronous bed, foley decode and music play
  }
  return {audio,ctx,media,contexts,document,window};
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
  assert.deepEqual(master.gain.events.slice(-2),[['cancel',10],['set',0,10]]);
  const duckPaused = duck.gain.events.slice();
  const ambiencePaused = ambience.gain.events.slice();
  assert.deepEqual(duckPaused,[...before,['cancel',10],['set',1,10]]);
  assert.deepEqual(ambiencePaused,[...ambienceBefore,['cancel',10],['set',1,10]]);
  audio.event('bite');
  audio.event('catch');
  audio.update(20);
  assert.deepEqual(duck.gain.events,duckPaused);
  assert.deepEqual(ambience.gain.events,ambiencePaused);
  assert.equal(foleySources(ctx).length,effects);
  audio.setVolume(.72);
  audio.setMusicLevel('full');
  assert.equal(audio.volume,.72);
  assert.deepEqual(master.gain.events.at(-1),['set',0,10]);
  assert.deepEqual(music.gain.events.at(-1),['target',.82,10,.1]);

  // Lifecycle pauses cut queued audio and release decks before suspension.
  await flush();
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
  assert.deepEqual(ambience.gain.events,ambiencePaused);
  audio.event('catch');
  assert.equal(foleySources(ctx).length,effects+1);
  assert.equal(pathFrom(foleySources(ctx).at(-1))[3],interaction);
});

test('saved sound-off and lake-only settings are respected at first unlock',async t=>{
  const {audio,contexts,media} = await fixture(t,{enabled:false,music:'off',musicLevel:'full',volume:.46});
  assert.equal(audio.enabled,false);
  assert.equal(audio.unlocked,false);
  assert.equal(contexts.length,0);
  assert.equal(media.length,0);
  audio.event('bite');
  audio.setEnabled(true);
  await flush();
  const ctx = contexts[0];
  const compressor = ctx.nodes.find(n=>n.kind==='compressor');
  const master = ctx.nodes.find(n=>n.kind==='gain' && n.outputs[0]===compressor);
  assert.deepEqual(master.gain.events,[['target',.46,10,.035]]);
  assert.equal(media.length,0);
  assert.equal(foleySources(ctx).length,0);
  audio.setMusic('docklight');
  await flush();
  assert.equal(graph(ctx).music.gain.value,.82);
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((done,fail)=>{resolve=done;reject=fail;});
  return {promise,resolve,reject};
}

const liveBeds = ctx => ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='bed' && n.outputs.length);
const liveEffects = ctx => foleySources(ctx).filter(n=>n.outputs.length);
const liveScores = media => media.filter(m=>!m.removed && m.playing);
const noiseLoops = ctx => ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='noise' && n.loop && n.outputs.length);

function assertPlaying(ctx, media, id='docklight') {
  assert.equal(ctx.state,'running');
  assert.equal(liveBeds(ctx).length,1,'exactly one shoreline');
  assert.equal(noiseLoops(ctx).length,2,'one pair of continuous noise sources');
  assert.deepEqual(liveScores(media).map(m=>m.dataset.score),[id]);
  assert.equal(media.filter(m=>!m.removed).length,1,'no orphaned pending or tail decks');
}

test('visibility pauses audio independently of the saved sound setting',async t=>{
  const {audio,ctx,media,document} = await fixture(t);
  const {master,duck,ambience,music} = graph(ctx);
  audio.event('bite');
  audio.event('tell',{attack:'shake'});
  document.setHidden(true);
  await flush();
  assert.equal(ctx.state,'suspended');
  assert.equal(audio.enabled,true);
  assert.equal(audio.unlocked,false);
  assert.equal(liveBeds(ctx).length,0);
  assert.equal(liveScores(media).length,0);
  assert.equal(liveEffects(ctx).length,0);
  assert.ok(ctx.nodes.filter(n=>n.kind==='oscillator').every(n=>n.outputs.length===0));
  assert.deepEqual(master.gain.events.slice(-2),[['cancel',10],['set',0,10]]);
  assert.deepEqual(duck.gain.events.slice(-2),[['cancel',10],['set',1,10]]);
  assert.deepEqual(ambience.gain.events.slice(-2),[['cancel',10],['set',1,10]]);
  const effects = foleySources(ctx).length, resumes=ctx.resumeCalls;
  audio.event('cast');
  audio.event('catch');
  audio.update(100);
  audio.setEnabled(false);
  audio.setEnabled(true);
  audio.setEnabled(false);
  audio.setMusic('porch-radio');
  audio.setMusicLevel('full');
  audio.setVolume(.7);
  audio.setEnvironment({spot:'pines',season:'winter'});
  await flush();
  assert.equal(ctx.resumeCalls,resumes);
  assert.equal(media.length,1);
  document.setHidden(false);
  await flush();
  assert.equal(ctx.state,'suspended','foreground does not unmute');
  assert.equal(audio.enabled,false);
  audio.setEnabled(true);
  await flush();
  assertPlaying(ctx,media,'porch-radio');
  assert.deepEqual(master.gain.events.at(-1),['target',.7,10,.045]);
  assert.deepEqual(music.gain.events.at(-1),['target',.82,10,.10]);
  audio.update(120);
  assert.equal(foleySources(ctx).length,effects,'no catch-up birds or effects');
  audio.event('catch');
  assert.equal(liveEffects(ctx).length,1);
  assert.deepEqual(duck.gain.events.slice(-4)[0],['set',1,10]);
  document.setHidden(true);
  await flush();
  document.setHidden(false);
  await flush();
  assertPlaying(ctx,media,'porch-radio');
  assert.equal(audio.enabled,true);
});

for (const state of ['suspended','interrupted']) {
  test('browser '+state+' recovery honors mute and clears scheduled sounds',async t=>{
    const controls={};
    const {audio,ctx,media,document,window} = await fixture(t,{},true,controls);
    const {duck,master} = graph(ctx);
    audio.event('catch');
    audio.event('bite');
    audio.event('tell',{attack:'shake'});
    controls.resume=()=>Promise.resolve(); // OS still owns the audio session
    ctx.changeState(state);
    await flush();
    assert.equal(ctx.state,state);
    assert.equal(audio.unlocked,false);
    assert.equal(audio.enabled,true);
    assert.equal(liveBeds(ctx).length,0);
    assert.equal(liveScores(media).length,0);
    assert.equal(liveEffects(ctx).length,0);
    assert.ok(ctx.nodes.filter(n=>n.kind==='oscillator').every(n=>n.outputs.length===0));
    assert.deepEqual(duck.gain.events.slice(-2),[['cancel',10],['set',1,10]]);
    const effects = foleySources(ctx).length;
    audio.event('bite');
    audio.event('cast');
    audio.event('reel');
    audio.update(99);
    audio.setEnabled(false);
    const resumes = ctx.resumeCalls;
    window.dispatch('focus');
    await flush();
    assert.equal(ctx.resumeCalls,resumes);
    audio.setEnabled(true);
    await flush();
    assert.equal(audio.unlocked,false);
    assert.ok(ctx.resumeCalls>resumes);
    assert.equal(liveBeds(ctx).length,0);
    // The OS may lift interruption while the user is still muted.
    audio.setEnabled(false);
    ctx.changeState('running');
    await flush();
    assert.equal(audio.enabled,false);
    assert.equal(audio.unlocked,false);
    assert.equal(ctx.state,'suspended');
    assert.equal(liveScores(media).length,0);
    delete controls.resume;
    audio.setEnabled(true);
    await flush();
    assertPlaying(ctx,media);
    assert.equal(foleySources(ctx).length,effects);
    assert.deepEqual(master.gain.events.at(-1),['target',.55,10,.045]);
    audio.event('bite');
    assert.deepEqual(duck.gain.events.slice(-4)[0],['set',1,10]);
    const beds = liveBeds(ctx), decks = liveScores(media);
    ctx.changeState('running');
    document.setHidden(false);
    await audio.unlock();
    await flush();
    assert.deepEqual(liveBeds(ctx),beds);
    assert.deepEqual(liveScores(media),decks);
    // Also recover without a user mute cycle when the OS clears the state.
    controls.resume=()=>Promise.resolve();
    ctx.changeState(state);
    await flush();
    ctx.changeState('running');
    await flush();
    assertPlaying(ctx,media);
  });
}

test('closed context is replaced on the next eligible wake, not resumed',async t=>{
  const {audio,ctx,contexts,media,document,window} = await fixture(t);
  audio.event('bite');
  const resumes = ctx.resumeCalls;
  ctx.changeState('closed');
  assert.equal(audio.unlocked,false);
  assert.equal(liveBeds(ctx).length,0);
  assert.equal(noiseLoops(ctx).length,0);
  assert.equal(liveEffects(ctx).length,0);
  assert.equal(liveScores(media).length,0);
  audio.setEnabled(false);
  audio.setMusic('under-blue-ice');
  audio.setMusicLevel('low');
  audio.setVolume(.3);
  document.setHidden(true);
  audio.setEnabled(true);
  await audio.unlock();
  assert.equal(contexts.length,1);
  audio.setEnabled(false);
  document.setHidden(false);
  assert.equal(contexts.length,1);
  audio.setEnabled(true);
  await flush();
  assert.equal(contexts.length,2);
  assert.equal(ctx.resumeCalls,resumes);
  const replacement=contexts[1];
  assertPlaying(replacement,media,'under-blue-ice');
  const {master,music,duck}=graph(replacement);
  assert.deepEqual(master.gain.events.at(-1),['target',.3,10,.045]);
  assert.equal(music.gain.value,.31);
  assert.equal(duck.gain.value,1);
  audio.event('catch');
  assert.equal(liveEffects(replacement).length,1);
  assert.equal(liveEffects(ctx).length,0);
  await audio.dispose();
  assert.equal(document.listenerCount('visibilitychange'),0);
  assert.equal(window.listenerCount('focus'),0);
  assert.equal(window.listenerCount('pageshow'),0);
  document.setHidden(true);
  document.setHidden(false);
  window.dispatch('focus');
  assert.equal(await audio.unlock(),false);
  assert.equal(contexts.length,2);
});

test('a rejected autoplay and a pending resume can be retried by a trusted gesture',async t=>{
  const gate = deferred();
  const controls={autoUnlock:false,resume:()=>Promise.reject(new Error('autoplay')),
    play:()=>Promise.reject(new Error('NotAllowedError'))};
  const {audio,contexts,media} = await fixture(t,{},true,controls);
  assert.equal(await audio.unlock(),false);
  await flush();
  const ctx=contexts[0];
  assert.equal(ctx.state,'suspended');
  assert.equal(liveBeds(ctx).length,0);
  assert.ok(media.every(m=>m.removed));
  controls.resume=()=>gate.promise;
  const pending=audio.unlock();
  audio.event('cast');
  audio.event('cast');
  audio.event('bite');
  audio.event('journal');
  await flush();
  assert.equal(foleySources(ctx).length,0);
  delete controls.resume;
  delete controls.play;
  assert.equal(await audio.unlock(),true,'old pending resume must not block a new gesture');
  await flush();
  gate.resolve();
  await pending;
  await flush();
  assertPlaying(ctx,media);
  assert.equal(foleySources(ctx).length,0,'no stale first cast from the blocked gesture');
  audio.event('cast');
  assert.equal(liveEffects(ctx).length,1);
  await audio.unlock();
  await flush();
  assertPlaying(ctx,media);
});

test('a late autoplay resume cannot override hidden or muted intent',async t=>{
  const gate=deferred();
  const controls={autoUnlock:false,resume:()=>gate.promise};
  const {audio,contexts,media,document} = await fixture(t,{},true,controls);
  const first=audio.unlock();
  const ctx=contexts[0];
  audio.event('cast');
  document.setHidden(true);
  audio.setEnabled(false);
  audio.setEnabled(true);
  audio.setEnabled(false);
  ctx.changeState('running');
  gate.resolve();
  await first;
  await flush();
  assert.equal(ctx.state,'suspended');
  assert.equal(audio.enabled,false);
  assert.equal(liveScores(media).length,0);
  document.setHidden(false);
  await flush();
  assert.equal(ctx.state,'suspended');
  delete controls.resume;
  audio.setEnabled(true);
  await flush();
  assertPlaying(ctx,media);
  assert.equal(foleySources(ctx).length,0);
});

test('late bed decode, score play and cue preparation cannot leak across a pause',async t=>{
  const bank=deferred(), bed=deferred(), score=deferred();
  let plays=0;
  const controls={
    bytes:url=>url.includes('lake-foley')?bank.promise:bed.promise,
    play:()=>++plays===1?score.promise:Promise.resolve()
  };
  const {audio,ctx,media,document} = await fixture(t,{},true,controls);
  audio.event('cast');
  audio.event('journal');
  audio.event('tackle');
  audio.event('tell',{attack:'shake'});
  document.setHidden(true);
  await flush();
  document.setHidden(false);
  await flush();
  bank.resolve(Uint8Array.of(1).buffer);
  bed.resolve(Uint8Array.of(2).buffer);
  score.resolve();
  await flush();
  assertPlaying(ctx,media);
  assert.equal(media[0].removed,true);
  assert.equal(media[0].playing,false);
  assert.equal(foleySources(ctx).length,0);
  assert.ok(ctx.nodes.filter(n=>n.kind==='oscillator').every(n=>n.outputs.length===0));
  assert.equal(ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='bed').length,1,
    'same bed requested before and after pause must start only once');
  audio.event('cast');
  assert.equal(liveEffects(ctx).length,1);
});

test('a delayed suspend completion cannot strand an unmuted context',async t=>{
  const gate=deferred(), controls={};
  const {audio,ctx,media} = await fixture(t,{},true,controls);
  controls.suspend=()=>gate.promise;
  audio.setEnabled(false);
  audio.setEnabled(true);
  await flush();
  assertPlaying(ctx,media);
  ctx.changeState('suspended');
  gate.resolve();
  await flush();
  assertPlaying(ctx,media);
  assert.equal(audio.enabled,true);
  assert.equal(audio.unlocked,true);
});

test('the successful first gesture can still play its one bounded cast cue',async t=>{
  const gate=deferred();
  const controls={autoUnlock:false,resume:()=>gate.promise};
  const {audio,contexts,media} = await fixture(t,{},true,controls);
  const first=audio.unlock();
  const ctx=contexts[0];
  assert.equal(media[0].playCalls,1,'media.play called before resume resolves');
  audio.event('cast');
  audio.event('cast');
  audio.event('bite');
  // Complete the first gesture without advancing the real audio clock.
  ctx.changeState('running');
  gate.resolve();
  assert.equal(await first,true);
  await flush();
  assertPlaying(ctx,media);
  assert.equal(liveEffects(ctx).length,1,'only the first cast may survive the short unlock window');
});

test('a later gesture retries a pending media play without creating a second deck',async t=>{
  const old=deferred();
  let calls=0;
  const controls={play:()=>++calls===1?old.promise:Promise.resolve()};
  const {audio,ctx,media} = await fixture(t,{},true,controls);
  assert.equal(media.length,1);
  assert.equal(liveScores(media).length,0);
  await audio.unlock();
  await flush();
  assertPlaying(ctx,media);
  assert.equal(media.length,1);
  assert.equal(media[0].playCalls,2);
  old.resolve();
  await flush();
  assertPlaying(ctx,media);
});

test('pausing during score and shoreline crossfades removes both tails',async t=>{
  const {audio,ctx,media,document} = await fixture(t);
  audio.setMusic('porch-radio');
  audio.setEnvironment({spot:'pines'});
  await flush();
  assert.equal(liveBeds(ctx).length,2,'normal shoreline crossfade');
  assert.equal(liveScores(media).length,2,'normal score crossfade');
  document.setHidden(true);
  await flush();
  assert.equal(liveBeds(ctx).length,0);
  assert.ok(media.every(m=>m.removed && !m.playing));
  document.setHidden(false);
  await flush();
  assertPlaying(ctx,media,'porch-radio');
});

test('nibble is a soft recorded tick distinct from the bite on the interaction bus',async t=>{
  const {audio,ctx}=await fixture(t);
  const {interaction}=graph(ctx);
  audio.event('nibble',{strength:.4});
  audio.event('bite');
  const [nibble,bite]=foleySources(ctx);
  assert.equal(foleySources(ctx).length,2);
  const cueTimes=name=>bank.cues[name][0].map(samples=>samples/bank.rate);
  assert.deepEqual(nibble.starts[0].slice(1),cueTimes('nibble'));
  assert.deepEqual(bite.starts[0].slice(1),cueTimes('bite'));
  assert.notDeepEqual(nibble.starts[0].slice(1),bite.starts[0].slice(1));
  assert.ok(nibble.outputs[0].gain.value<bite.outputs[0].gain.value*.5);
  for(const source of [nibble,bite])assert.equal(pathFrom(source)[3],interaction);
  assert.equal(ctx.nodes.filter(n=>n.kind==='oscillator').length,0);
});

test('recorded water cues follow event-local float pan; rod and UI cues stay centred',async t=>{
  const {audio,ctx}=await fixture(t);
  const {interaction}=graph(ctx);
  const check=(name,screenX,pan)=>{
    const before=foleySources(ctx).length;
    audio.event(name,{screenX});
    const sources=foleySources(ctx);
    assert.equal(sources.length,before+1,name);
    const path=pathFrom(sources.at(-1));
    assert.equal(path[2].pan.value,pan,name);
    assert.equal(path[3],interaction,name);
  };
  for(const name of ['splash','nibble','bite','lure','rush','catch','release','escape']){
    check(name,-.75,floatPanFromScreenX(-.75));
    check(name,2,.35);
  }
  for(const name of ['cast','hook','reel','journal','tackle','keep','rig','upgrade','unlock']){
    check(name,1,0);
  }
  check('nibble',undefined,0);
  check('bite',NaN,0);
});

test('reel cadence and playback rate follow the crank speed and stay bounded',async t=>{
  const {audio,ctx}=await fixture(t);
  const {interaction}=graph(ctx);
  const measure=(tension,start)=>{
    const before=foleySources(ctx).length;
    const speed=5+3*(Number.isFinite(tension)?Math.max(0,Math.min(1,tension)):0);
    const nominal=.88+speed*.025;
    // Drive the actual event path with a fake clock, not real timers.
    for(let ms=0;ms<=1000;ms++){
      ctx.currentTime=start+ms/1000;
      audio.event('reel',{tension});
      audio.event('reel',{tension}); // never emit twice at the same time
    }
    const clicks=foleySources(ctx).slice(before);
    assert.ok(clicks.length>0);
    const minInterval=Math.PI/32, maxInterval=Math.PI/20+.00101;
    for(let i=0;i<clicks.length;i++){
      const click=clicks[i];
      assert.equal(pathFrom(click)[3],interaction);
      assert.ok(bank.cues.reel.some(([start,count])=>
        click.starts[0][1]===start/bank.rate && click.starts[0][2]===count/bank.rate),'recorded reel take');
      assert.ok(click.playbackRate.value>=Math.max(1.005,nominal*.975) &&
        click.playbackRate.value<=Math.min(1.08,nominal*1.025),'bounded variation around the crank rate');
      if(i){
        assert.notEqual(click.starts[0][1],clicks[i-1].starts[0][1],'no adjacent reel take repeats');
        const interval=click.starts[0][0]-clicks[i-1].starts[0][0];
        assert.ok(interval>=minInterval && interval<=maxInterval,'bounded tooth interval');
      }
    }
    const expectedInterval=Math.PI*.25/speed;
    for(let i=1;i<clicks.length;i++){
      const interval=clicks[i].starts[0][0]-clicks[i-1].starts[0][0];
      assert.ok(interval>=expectedInterval-1e-9 && interval<=expectedInterval+.00101,'eight teeth per revolution');
    }
    const rates=clicks.map(click=>click.playbackRate.value);
    assert.ok(new Set(rates).size>1,'pitch varies at constant tension');
    return {count:clicks.length,minRate:Math.min(...rates),maxRate:Math.max(...rates)};
  };
  const slow=measure(0,10),medium=measure(.5,13),fast=measure(1,16);
  assert.ok(slow.count<medium.count && medium.count<fast.count);
  assert.ok(slow.maxRate<fast.minRate,'fast crank still has a higher pitch band');
  assert.equal(measure(-1000,19).count,slow.count);
  assert.equal(measure(1000,22).count,fast.count);
  assert.equal(measure(NaN,25).count,slow.count);
  assert.equal(measure(Infinity,28).count,slow.count);
  assert.equal(measure(undefined,31).count,slow.count);

  const before=foleySources(ctx).length;
  ctx.currentTime=100;
  audio.event('reel',{tension:1});
  assert.equal(foleySources(ctx).length,before+1,'no catch-up burst after a gap');
  assert.equal(ctx.nodes.filter(n=>n.kind==='oscillator').length,0);
});

const oscillators=ctx=>ctx.nodes.filter(n=>n.kind==='oscillator');

// Keep the established oscillator shapes, envelopes and timing; only
// placement changes (float cues pan, the reel stays centred).
function assertFallback(source,interaction,{frequency,endFrequency=frequency,duration,gain,start,type='sine',pan=0}){
  assert.equal(source.type,type);
  assert.deepEqual(source.starts,[[start]]);
  assert.deepEqual(source.stops,[[start+duration+.04]]);
  assert.deepEqual(source.frequency.events,[
    ['set',frequency,start],['exponential',endFrequency,start+duration],
  ]);
  assert.deepEqual(source.outputs[0].gain.events,[
    ['set',0,start],['linear',gain,start+Math.min(.015,duration*.1)],
    ['exponential',.0001,start+duration],
  ]);
  assert.equal(source.outputs[0].outputs[0].pan.value,pan);
  assert.equal(pathFrom(source)[3],interaction);
}

function checkFallbacks(audio,ctx){
  const {interaction}=graph(ctx),start=ctx.currentTime;
  const screenX=.6,pan=floatPanFromScreenX(screenX);
  for(const name of ['nibble','bite','reel'])audio.event(name,{tension:.5,screenX});
  assert.equal(foleySources(ctx).length,0);
  const [nibble,bite,biteTail,reel]=oscillators(ctx);
  assert.equal(oscillators(ctx).length,4);
  assertFallback(nibble,interaction,{frequency:380,endFrequency:165,duration:.12,gain:.034,start,pan});
  assertFallback(bite,interaction,{frequency:620,duration:.24,gain:.055,start,pan});
  assertFallback(biteTail,interaction,{frequency:850,duration:.28,gain:.042,start:start+.12,pan});
  assertFallback(reel,interaction,{frequency:145,endFrequency:92,duration:.036,gain:.028,
    start,type:'triangle'});
  // The fallback consumes the same reel cadence slot as a recorded tick.
  const interval=Math.PI*.25/6.5;
  ctx.currentTime=start+interval-.001;
  audio.event('reel',{tension:.5});
  assert.equal(oscillators(ctx).length,4);
  ctx.currentTime=start+interval+.001;
  audio.event('reel',{tension:.5});
  assert.equal(oscillators(ctx).length,5);
  assertFallback(oscillators(ctx).at(-1),interaction,{frequency:145,endFrequency:92,
    duration:.036,gain:.028,start:ctx.currentTime,type:'triangle'});

  for(const [name,x,gain] of [['splash',-2,.21],['release',.6,.21],
    ['rush',1,.14],['catch',-.6,.18],['escape',1,.075],['hook',1,.14]]){
    const before=ctx.nodes.length;
    audio.event(name,{screenX:x});
    const source=ctx.nodes.slice(before).find(n=>n.kind==='buffer' && n.buffer?.kind==='noise');
    assert.ok(source,name+' uses the existing noise fallback');
    const path=pathFrom(source);
    assert.equal(path[3].pan.value,name==='hook'?0:floatPanFromScreenX(x),name);
    assert.equal(path[4],interaction,name);
    assert.equal(path[2].gain.events[1][1],gain*Math.SQRT2,'centred splash level preserved');
  }
}

test('loading bank uses the main fallbacks, then recorded cues without replay or extra reel clicks',async t=>{
  const pending=deferred();
  const {audio,ctx}=await fixture(t,{},true,{
    bytes:url=>url.includes('lake-foley')?pending.promise:Uint8Array.of(2).buffer,
  });
  checkFallbacks(audio,ctx);
  pending.resolve(Uint8Array.of(1).buffer);
  await flush();
  assert.equal(foleySources(ctx).length,0,'no late replay of fallback cues');
  assert.equal(oscillators(ctx).length,5);
  audio.event('nibble');
  audio.event('bite');
  audio.event('reel',{tension:.5});
  assert.equal(foleySources(ctx).length,2,'bank readiness does not bypass reel cadence');
  ctx.currentTime+=.2;
  audio.event('reel',{tension:.5});
  assert.equal(foleySources(ctx).length,3,'fresh eligible events use the ready bank');
  assert.equal(oscillators(ctx).length,5,'no synthetic tone when recorded playback succeeds');
});

test('failed bank load still uses the main fallbacks on the interaction bus',async t=>{
  const {audio,ctx}=await fixture(t,{},true,{
    bytes:url=>{
      if(url.includes('lake-foley'))throw new Error('Bank download failed');
      return Uint8Array.of(2).buffer;
    },
  });
  checkFallbacks(audio,ctx);
  const splashes=ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='noise' && !n.loop);
  const nodes=splashes.flatMap(source=>pathFrom(source).slice(0,4));
  audio.setEnabled(false);
  assert.ok(nodes.every(n=>n.outputs.length===0),'fallback panners disconnect on pause');
});

test('audio setup, fallbacks, recorded cues and ambience do not advance gameplay RNG',async t=>{
  // Normal gameplay defaults to Math.random; model its state with a seeded
  // stream and compare against an untouched copy after real audio API calls.
  const gameplayRandom=createSeededRandom(42), expectedGameplay=createSeededRandom(42);
  t.mock.method(Math,'random',gameplayRandom);
  const pending=deferred();
  const {audio,ctx}=await fixture(t,{audioSeed:123},true,{
    bytes:url=>url.includes('lake-foley')?pending.promise:Uint8Array.of(2).buffer,
  });
  audio.event('splash');
  assert.equal(foleySources(ctx).length,0,'synthetic splash while bank loads');
  pending.resolve(Uint8Array.of(1).buffer);
  await flush();
  audio.event('splash');
  audio.event('bite');
  audio.update(8);
  for(let i=0;i<64;i++){
    ctx.currentTime+=.25;
    audio.event('reel',{tension:.5});
    audio.update(9+i);
  }
  assert.ok(foleySources(ctx).length>=67,'recorded cues and birds played');
  assert.deepEqual(Array.from({length:32},()=>gameplayRandom()),
    Array.from({length:32},()=>expectedGameplay()),'gameplay sequence is unchanged');
});


// WP-6.5: inspect the actual AudioParam ramps, not the nominal .value of
// this fake (which deliberately does not track scheduled automation).
function fadeCurve(param, start) {
  const anchor = param.events.findLastIndex(([kind,,time])=>kind==='set' && time===start);
  assert.ok(anchor>=0,'fade has an explicit current-level anchor');
  const events = param.events.slice(anchor);
  assert.ok(events.length>2 && events.slice(1).every(([kind])=>kind==='linear'));
  return events.map(([,value,time])=>({value,time}));
}

function near(actual, expected, tolerance=1e-9) {
  assert.ok(Math.abs(actual-expected)<=tolerance, `${actual} differs from ${expected}`);
}

function assertFade(curve, from, to, start) {
  near(curve[0].value,from);
  near(curve[0].time,start);
  near(curve.at(-1).value,to);
  const duration = curve.at(-1).time-start;
  assert.ok(duration>=2 && duration<=5,'fade is bounded to a few seconds');
  for (let i=1;i<curve.length;i++) {
    assert.ok(curve[i].time>curve[i-1].time,'automation times increase');
    assert.ok(to>=from ? curve[i].value>=curve[i-1].value : curve[i].value<=curve[i-1].value,
      'gain changes monotonically');
  }
  return duration;
}

function curveAt(curve, time) {
  if (time<=curve[0].time) return curve[0].value;
  for (let i=1;i<curve.length;i++) {
    const a=curve[i-1], b=curve[i];
    if (time<=b.time) return a.value+(b.value-a.value)*(time-a.time)/(b.time-a.time);
  }
  return curve.at(-1).value;
}

function assertPower(a,b,start,duration,power) {
  for (let i=0;i<=256;i++) {
    const time=start+duration*i/256;
    near(power(curveAt(a,time),curveAt(b,time)),1,.001);
  }
}

const bedParam = source => source.outputs[0].gain;

function synthMixes(ctx) {
  return noiseLoops(ctx).map(source=>pathFrom(source).find(node=>node.kind==='panner').outputs[0]);
}

test('initial fallback and settled shoreline crossfade monotonically at equal power',async t=>{
  const {audio,ctx}=await fixture(t,{music:'off'});
  const [willow]=liveBeds(ctx);
  assert.equal(willow.buffer.id,'willow-lap');
  const fill=synthMixes(ctx)[0].outputs[0].gain;
  const initial=fadeCurve(bedParam(willow),10), fallback=fadeCurve(fill,10);
  const duration=assertFade(initial,0,.81,10);
  near(assertFade(fallback,1,.14,10),duration);
  // Normalize by the established bed level and the synthesized under-bed
  // floor; check between automation knots as well as at the knots.
  assertPower(initial,fallback,10,duration,(bed,synth)=>(bed/.81)**2+(synth**2-.14**2)/(1-.14**2));

  ctx.currentTime=10+duration+.1;
  audio.update(0);
  const start=ctx.currentTime;
  audio.setEnvironment({spot:'pines'});
  await flush();
  const [old,pine]=liveBeds(ctx);
  assert.equal(old,willow);
  assert.equal(pine.buffer.id,'pine-wind');
  const out=fadeCurve(bedParam(old),start), incoming=fadeCurve(bedParam(pine),start);
  const crossfade=assertFade(out,.81,0,start);
  near(assertFade(incoming,0,.81,start),crossfade);
  assertPower(out,incoming,start,crossfade,(a,b)=>(a*a+b*b)/(.81**2));
  assert.equal(old.stops.length,0,'outgoing source remains reversible during fade');
  ctx.currentTime=start+crossfade+.01;
  audio.update(1);
  assert.deepEqual(liveBeds(ctx),[pine]);
  assert.equal(old.stops.length,1);
  assert.equal(pine.starts.length,1);
  // No distinct spring/autumn bed exists: retain the packaged recording.
  const events=bedParam(pine).events.slice();
  audio.setEnvironment({season:'autumn'});
  await flush();
  assert.deepEqual(liveBeds(ctx),[pine]);
  assert.deepEqual(bedParam(pine).events,events);
});

for (const hold of [true,false]) {
  test('night mixes and mid-fade reversal preserve power ('+(hold?'hold':'fallback')+')',async t=>{
    const {audio,ctx}=await fixture(t,{music:'off'},hold);
    const loops=noiseLoops(ctx), [wind,water]=synthMixes(ctx).map(node=>node.gain);
    const [bed]=liveBeds(ctx);
    ctx.currentTime=14;
    audio.update(0);
    audio.setEnvironment({night:true});
    const a=fadeCurve(wind,14), b=fadeCurve(water,14);
    const duration=assertFade(a,1,Math.sqrt(.75),14);
    near(assertFade(b,1,Math.sqrt(1.25),14),duration);
    assertPower(a,b,14,duration,(x,y)=>(x*x+y*y)/2);
    const counts=[wind.events.length,water.events.length];
    // Frame-by-frame light values and weather modulation cannot reset or
    // overwrite the independent night mix gain.
    for (const night of [.8,.56,.51,.48,.9]) {
      ctx.currentTime+=.1;
      audio.setEnvironment({night,wind:.6});
      audio.update(1);
    }
    assert.deepEqual([wind.events.length,water.events.length],counts);

    const start=14+duration*.43;
    ctx.currentTime=start;
    audio.setEnvironment({night:false});
    const c=fadeCurve(wind,start), d=fadeCurve(water,start);
    const reverse=assertFade(c,curveAt(a,start),1,start);
    near(assertFade(d,curveAt(b,start),1,start),reverse);
    assertPower(c,d,start,reverse,(x,y)=>(x*x+y*y)/2);
    assert.deepEqual(wind.events[counts[0]],[hold?'hold':'cancel',start]);
    assert.deepEqual(water.events[counts[1]],[hold?'hold':'cancel',start]);
    assert.deepEqual(noiseLoops(ctx),loops);
    assert.deepEqual(liveBeds(ctx),[bed],'no separate night recording or restart');
    assert.ok(loops.every(source=>source.starts.length===1));
  });
}

test('rapid spot and season changes reverse live decks and coalesce a third choice',async t=>{
  const {audio,ctx}=await fixture(t,{music:'off'});
  ctx.currentTime=14;
  audio.update(0);
  const [willow]=liveBeds(ctx);
  audio.setEnvironment({spot:'pines'});
  await flush();
  const [,pine]=liveBeds(ctx);
  const out=fadeCurve(bedParam(willow),14), incoming=fadeCurve(bedParam(pine),14);
  ctx.currentTime=14.73;
  audio.setEnvironment({spot:'willow'});
  const reverseOut=fadeCurve(bedParam(pine),14.73), reverseIn=fadeCurve(bedParam(willow),14.73);
  const duration=assertFade(reverseOut,curveAt(incoming,14.73),0,14.73);
  near(assertFade(reverseIn,curveAt(out,14.73),.81,14.73),duration);
  assertPower(reverseOut,reverseIn,14.73,duration,(a,b)=>(a*a+b*b)/(.81**2));
  for (let i=0;i<20;i++) {
    ctx.currentTime+=.07;
    audio.setEnvironment({spot:i%2?'willow':'pines'});
    await flush();
    assert.deepEqual(liveBeds(ctx),[willow,pine]);
    assert.ok([willow,pine].every(source=>source.starts.length===1 && source.stops.length===0));
  }
  // Latest target wins. Neither a third nor a fourth live deck may stack.
  ctx.currentTime+=.05;
  audio.setEnvironment({season:'winter'});
  await flush();
  assert.deepEqual(liveBeds(ctx),[willow,pine]);
  ctx.currentTime+=.05;
  audio.setEnvironment({season:'summer',spot:'moonfall'});
  await flush();
  assert.deepEqual(liveBeds(ctx),[willow,pine]);
  ctx.currentTime+=duration+.1;
  audio.update(1);
  const [stillWillow,cove]=liveBeds(ctx);
  assert.equal(stillWillow,willow);
  assert.equal(cove.buffer.id,'cove-water');
  assert.equal(pine.stops.length,1);
  assert.ok(!ctx.nodes.some(n=>n.kind==='buffer' && n.buffer?.id==='cove-ice'));
  ctx.currentTime+=duration+.1;
  audio.update(2);
  assert.deepEqual(liveBeds(ctx),[cove]);

  // The cached winter bed is now selected; another spot in winter maps to
  // the same recording and must not schedule another fade or source.
  audio.setEnvironment({season:'winter'});
  await flush();
  const [,ice]=liveBeds(ctx);
  assert.equal(ice.buffer.id,'cove-ice');
  const events=bedParam(ice).events.slice();
  audio.setEnvironment({spot:'pines'});
  await flush();
  assert.deepEqual(liveBeds(ctx),[cove,ice]);
  assert.deepEqual(bedParam(ice).events,events);
  ctx.currentTime+=duration+.1;
  audio.update(3);
  assert.deepEqual(liveBeds(ctx),[ice]);
  assert.ok(ctx.nodes.filter(n=>n.kind==='buffer' && n.buffer?.kind==='bed')
    .every(n=>n.starts.length===1 && n.stops.length===(n===ice?0:1)));
});

for (const blocked of ['hidden','suspended']) {
  test('no ambience fades or sources while '+blocked+', including a late decode',async t=>{
    const slow=deferred(), controls={
      bytes:url=>url.includes('lake-foley')?Uint8Array.of(1).buffer
        :url.includes('pine-wind')?slow.promise:bedBytes(url)
    };
    const {audio,ctx,document}=await fixture(t,{music:'off'},true,controls);
    ctx.currentTime=14;
    audio.update(0);
    const [bed]=liveBeds(ctx);
    audio.setEnvironment({spot:'pines'});
    await flush();
    // Simulate visibility/context state changing before the lifecycle event
    // arrives, while a previous selection is still decoding.
    if (blocked==='hidden') document.hidden=true;
    else ctx.state='suspended';
    const snapshot=()=>ctx.nodes.filter(n=>n.kind==='gain').map(n=>n.gain.events.length);
    const before=snapshot(), count=ctx.nodes.length;
    audio.setEnvironment({night:true,season:'winter',spot:'moonfall'});
    audio.update(100);
    slow.resolve(bedBytes('pine-wind'));
    await flush();
    assert.deepEqual(snapshot(),before);
    assert.equal(ctx.nodes.length,count);
    assert.deepEqual(liveBeds(ctx),[bed]);

    if (blocked==='hidden') document.dispatch('visibilitychange');
    else {
      controls.resume=()=>Promise.resolve();
      ctx.changeState('suspended');
    }
    await flush();
    assert.equal(liveBeds(ctx).length,0);
    const paused=snapshot();
    audio.setEnvironment({night:false,season:'summer',spot:'moonfall'});
    audio.update(101);
    await flush();
    assert.deepEqual(snapshot(),paused);
    if (blocked==='hidden') document.setHidden(false);
    else {
      delete controls.resume;
      ctx.changeState('running');
    }
    await flush();
    assert.equal(liveBeds(ctx).length,1);
    assert.equal(liveBeds(ctx)[0].buffer.id,'cove-water');
    assert.equal(noiseLoops(ctx).length,2);
  });
}
