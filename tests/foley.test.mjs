import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bank from '../src/foley-cues.json' with {type:'json'};
import {createFoley} from '../src/foley.js';
import {createSeededRandom} from '../src/review-seed.js';

test('the take bank retries a failed download and a damaged decode on later gestures',async t=>{
  let now=1000, downloads=0, decodes=0;
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async()=>{
    downloads++;
    return new Response(new Uint8Array([1]),{status:downloads===1?503:200});
  });
  const context={async decodeAudioData(){
    if(++decodes===1)throw new Error('Incomplete audio');
    return {duration:20};
  }};
  const foley=createFoley();
  assert.equal(await foley.preload(),null);
  assert.equal(await foley.prepare(context),false);
  assert.equal(downloads,1);
  now+=4100;
  assert.equal(await foley.prepare(context),false);
  now+=4100;
  const ready=await Promise.all([foley.prepare(context),foley.prepare(context)]);
  assert.deepEqual(ready,[true,true]);
  assert.equal(downloads,3);
  assert.equal(decodes,2);
});

function waveFrames(bytes) {
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WAVE');
  let format,data;
  for(let offset=12;offset+8<=bytes.length;){
    const id=bytes.toString('ascii',offset,offset+4);
    const size=bytes.readUInt32LE(offset+4), start=offset+8;
    assert.ok(start+size<=bytes.length,'complete WAV chunk');
    if(id==='fmt '){
      assert.ok(size>=16);
      format={
        encoding:bytes.readUInt16LE(start),
        rate:bytes.readUInt32LE(start+4),
        blockAlign:bytes.readUInt16LE(start+12),
      };
    }
    if(id==='data')data=size;
    offset=start+size+(size%2);
  }
  assert.ok(format);
  assert.equal(format.encoding,1,'existing PCM foley bank');
  assert.equal(format.rate,bank.rate);
  assert.ok(format.blockAlign>0 && data>0 && data%format.blockAlign===0);
  return data/format.blockAlign;
}

class FakeAudioContext {
  currentTime=2;
  sources=[];
  async decodeAudioData(bytes){
    this.frames=waveFrames(Buffer.from(bytes));
    return {duration:this.frames/bank.rate};
  }
  node(properties={}){
    return {
      ...properties,
      connect(next){this.output=next;return next;},
      disconnect(){this.output=null;},
    };
  }
  createBufferSource(){
    const source=this.node({
      playbackRate:{value:1},
      start(...args){this.started=args;},
      stop(){this.stopped=true;},
    });
    this.sources.push(source);
    return source;
  }
  createGain(){return this.node({gain:{value:1}});}
  createStereoPanner(){return this.node({pan:{value:0}});}
}

test('every cue and take resolves to a real public audio file and an in-bounds recorded slice',async t=>{
  const publicRoot=new URL('../public/',import.meta.url);
  const requests=[];
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(String(url));
    const file=new URL(url,publicRoot);
    assert.ok(file.href.startsWith(new URL('audio/',publicRoot).href));
    const bytes=readFileSync(file);
    return new Response(bytes);
  });
  const foley=createFoley({seed:42}), context=new FakeAudioContext(), interaction={};
  t.after(()=>foley.stopAll());
  assert.equal(await foley.prepare(context),true);
  assert.deepEqual(requests,['./audio/lake-foley.wav']);
  for(const [name,takes] of Object.entries(bank.cues)){
    assert.ok(Array.isArray(takes) && takes.length>0,name);
    const remaining=new Map(takes.map(([start,count])=>[start/bank.rate,count/bank.rate]));
    for(const [start,count] of takes){
      assert.ok(Number.isInteger(start) && start>=0,name);
      assert.ok(Number.isInteger(count) && count>0,name);
      assert.ok(start+count<=context.frames,name+' is inside the actual WAV');
      assert.equal(foley.play(name,interaction,.5,0),true,name);
      const source=context.sources.at(-1);
      const [when,offset,duration]=source.started;
      assert.equal(when,context.currentTime,name);
      assert.ok(remaining.has(offset),name+' plays an unused recorded take');
      assert.equal(duration,remaining.get(offset),name);
      remaining.delete(offset);
      assert.equal(source.output.output.output,interaction);
    }
    assert.equal(remaining.size,0,name+' visits every take');
  }
  assert.equal(context.sources.length,Object.values(bank.cues).reduce((n,takes)=>n+takes.length,0));
  assert.equal(foley.play('missing-take',interaction,.5,0),false);
  assert.equal(foley.play('toString',interaction,.5,0),false);
  assert.equal(requests.length,1,'all entries use the single existing bank');

  assert.ok(bank.cues.nibble?.length && bank.cues.bite?.length && bank.cues.reel?.length);
  for(const [start,count] of bank.cues.nibble){
    for(const [biteStart,biteCount] of bank.cues.bite){
      assert.ok(start+count<=biteStart || biteStart+biteCount<=start,'nibble and bite are distinct recordings');
    }
  }
});

test('a decoded bank without the requested take returns false for caller fallback',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(1)));
  const foley=createFoley(),context=new FakeAudioContext();
  context.decodeAudioData=async()=>({duration:.01});
  assert.equal(await foley.prepare(context),true);
  for(const name of ['nibble','bite','reel'])assert.equal(foley.play(name,{},1,0),false);
  assert.equal(context.sources.length,0);
});

test('seeded take rotation never repeats, covers every take and keeps pitch bounded',async t=>{
  const gameplayRandom=createSeededRandom(42), expectedGameplay=createSeededRandom(42);
  t.mock.method(Math,'random',gameplayRandom);
  t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(1)));
  const players=[];
  for(const seed of [123,123]){
    const foley=createFoley({seed}), context=new FakeAudioContext();
    context.decodeAudioData=async()=>({duration:20});
    t.after(()=>foley.stopAll());
    assert.equal(await foley.prepare(context),true);
    players.push({foley,context});
  }
  const cues=Object.entries(bank.cues);
  const history=new Map(cues.map(([name])=>[name,{previous:-1,cycle:new Set(),pitches:new Set()}]));
  const interaction={};
  // Interleave the real cue names for many complete rotations, including
  // every single-take cue and the three-take reel. Both players use one seed.
  for(let i=0;i<192;i++){
    for(const [name,takes] of cues){
      const baseRate=name==='reel'?1.04:name==='nibble'?1.02:1;
      const played=players.map(({foley,context})=>{
        assert.equal(foley.play(name,interaction,.5,0,baseRate),true,name);
        const source=context.sources.at(-1);
        const result=[...source.started,source.playbackRate.value];
        source.onended();
        return result;
      });
      assert.deepEqual(played[0],played[1],name+' has a reproducible sequence');
      const [,offset,duration,pitch]=played[0];
      const pick=takes.findIndex(([start,count])=>offset===start/bank.rate && duration===count/bank.rate);
      assert.ok(pick>=0,name+' uses an existing take');
      const state=history.get(name);
      if(takes.length>1)assert.notEqual(pick,state.previous,name+' never immediately repeats');
      else assert.equal(pick,0,name+' still plays its sole take');
      state.previous=pick;
      assert.ok(!state.cycle.has(pick),name+' covers all takes before repeating');
      state.cycle.add(pick);
      if(state.cycle.size===takes.length)state.cycle.clear();
      assert.ok(pitch>=baseRate*.975 && pitch<=baseRate*1.025,name+' pitch stays within 2.5%');
      state.pitches.add(pitch);
    }
  }
  for(const [name,state] of history){
    assert.ok(state.pitches.size>1,name+' pitch actually varies');
  }
  assert.deepEqual(Array.from({length:32},()=>gameplayRandom()),
    Array.from({length:32},()=>expectedGameplay()),'audio leaves the gameplay RNG state untouched');
});
