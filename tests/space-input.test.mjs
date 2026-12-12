import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpaceInput } from '../src/ui/space-input.js';

function fixture(phase = 'bite') {
  const context = {phase,modal:false,photo:false};
  const calls = [];
  const input = createSpaceInput({
    getPhase:()=>context.phase,
    isModalOpen:()=>context.modal,
    isPhotoMode:()=>context.photo,
    act:()=>calls.push('act'),
    reelStart:()=>calls.push('start'),
    reelEnd:()=>calls.push('end'),
  });
  function event(repeat = false, code = 'Space') {
    return {code,repeat,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
  }
  function down(nativeControl = false, repeat = false) {
    const e=event(repeat);
    input.keydown(e,nativeControl);
    return e.defaultPrevented;
  }
  function up(code = 'Space') {
    const e=event(false,code);
    input.keyup(e);
    return e.defaultPrevented;
  }
  return {context,calls,input,down,up};
}

test('Space hooks and reels even with a non-action HUD button focused',()=>{
  for(const nativeControl of [true,false]){
    const {context,calls,down,up}=fixture();
    assert.equal(down(nativeControl),true);
    context.phase='reeling';
    assert.equal(down(nativeControl,true),true);
    assert.equal(up(),true);
    assert.equal(down(nativeControl),true);
    assert.equal(up(),true);
    assert.deepEqual(calls,['start','end','start','end']);
  }
});

test('a gameplay press owns its release after landing, escaping or opening a panel',()=>{
  for(const phase of ['caught','escaped','reeling']){
    const {context,calls,down,up}=fixture('reeling');
    assert.equal(down(true),true);
    context.phase=phase;
    context.modal=phase==='reeling';
    assert.equal(down(true,true),true);
    assert.equal(up(),true);
    assert.deepEqual(calls,['start','end']);
    // A fresh Space on the newly focused button is native again.
    assert.equal(down(true),false);
    assert.equal(up(),false);
  }
});

test('Space remains native in dialogs, scenic mode and on non-fight HUD buttons',()=>{
  for(const options of [{modal:true},{photo:true},{phase:'idle'},{phase:'waiting'},{phase:'caught'}]){
    const {context,calls,down,up}=fixture();
    Object.assign(context,options);
    assert.equal(down(true),false);
    assert.equal(up(),false);
    assert.deepEqual(calls,['end']);
  }
});

test('the main action and lake still accept Space to cast or twitch',()=>{
  for(const phase of ['idle','escaped','waiting']){
    const {calls,down,up}=fixture(phase);
    assert.equal(down(),true);
    assert.equal(down(false,true),true);
    assert.equal(up('Enter'),false);
    assert.equal(up(),true);
    assert.deepEqual(calls,['act','end']);
  }
});

test('Space release cannot activate a button if a bite begins during a native press',()=>{
  const {context,calls,down,up}=fixture('waiting');
  assert.equal(down(true),false);
  context.phase='bite';
  assert.equal(up(),true);
  assert.deepEqual(calls,['end']);
});

test('losing focus releases the reel and clears Space ownership',()=>{
  const {context,calls,input,down,up}=fixture('reeling');
  assert.equal(down(true),true);
  input.reset();
  context.phase='caught';
  assert.equal(down(true),false);
  assert.equal(up(),false);
  assert.deepEqual(calls,['start','end','end']);
});
