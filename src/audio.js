import { createFoley } from './foley.js';
import { bedFor, createBedPlayer, createScorePlayer, scoreId, SCORE_LEVELS } from './soundtrack.js';

/** Quiet, self-contained lake ambience. Audio starts only after unlock(). */
export function createAudio({ enabled: initialEnabled = true, volume: initialVolume = .55, music = 'docklight', musicLevel = 'standard' } = {}) {
  let enabled = Boolean(initialEnabled);
  let volume = Math.max(0, Math.min(1, initialVolume));
  let context = null;
  let master = null, ambientBus = null, actionBus = null, musicBus, musicDuck;
  let scorePlayer, bedPlayer, suspendTimer;
  let selection = scoreId(music);
  let balance = Object.hasOwn(SCORE_LEVELS, musicLevel) ? musicLevel : 'standard';
  const foley = createFoley();
  let preparing, unlocking=false;
  let noiseBuffer = null;
  let windGain = null;
  let waterGain = null;
  let environment = { night:0, wind:.35, spot:'willow', season:'summer', pan:0 };
  let nextBird = 7;
  let lastReel = -1;
  let lastUpdate = 0;
  const continuous = [];

  function makeNoise() {
    const buffer = context.createBuffer(1, context.sampleRate * 7, context.sampleRate);
    const data = buffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < data.length; i++) {
      smooth = (smooth + (Math.random() * 2 - 1) * .025) / 1.025;
      data[i] = smooth * 5.2;
    }
    return buffer;
  }

  function continuousNoise(frequency, type, gain, pan) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = .4;
    const level = context.createGain();
    level.gain.value = gain;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(filter).connect(level).connect(panner).connect(ambientBus);
    source.start(0, Math.random() * 4);
    continuous.push(source);
    return level;
  }

  function setup() {
    if (context) return true;
    const Audio = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!Audio) return false;
    try {
      context = new Audio();
      master = context.createGain();
      master.gain.value = 0;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 24;
      compressor.ratio.value = 3;
      compressor.attack.value = .015;
      compressor.release.value = .25;
      master.connect(compressor).connect(context.destination);
      ambientBus=context.createGain();actionBus=context.createGain();
      ambientBus.connect(master);actionBus.connect(master);
      musicBus=context.createGain();musicDuck=context.createGain();
      musicBus.gain.value=SCORE_LEVELS[balance];
      musicBus.connect(musicDuck).connect(master);
      scorePlayer=createScorePlayer(context,musicBus);
      bedPlayer=createBedPlayer(context,ambientBus);
      noiseBuffer = makeNoise();
      windGain = continuousNoise(330, 'lowpass', .08, -.24);
      waterGain = continuousNoise(680, 'bandpass', .09, .28);
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  function tone(frequency, duration = .5, gain = .05, delay = 0, endFrequency = frequency, type = 'sine', pan = 0, bus = actionBus) {
    if (!context || !enabled || context.state !== 'running') return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const panner = context.createStereoPanner();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + Math.min(.015, duration * .1));
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    panner.pan.value = pan;
    oscillator.connect(envelope).connect(panner).connect(bus);
    oscillator.start(start);
    oscillator.stop(start + duration + .04);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); panner.disconnect(); };
  }

  function splash(duration = .25, gain = .16, frequency = 550, delay = 0) {
    if (!context || !enabled || context.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const envelope = context.createGain();
    const start = context.currentTime + delay;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + .025);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(filter).connect(envelope).connect(actionBus);
    source.start(start, Math.random() * 4);
    source.stop(start + duration + .03);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  function playCast() {
    if (!enabled || !context) return;
    if (!foley.play('cast',actionBus,.97,environment.pan*.44)) {
      splash(.32,.16,2100);
      tone(410,.16,.016,.02,160);
    }
  }
  const api = {
    preload(){ if (enabled && typeof window!=='undefined')foley.preload(); },
    async unlock() {
      if (!setup()) return false;
      try {
        unlocking=true;
        preparing=foley.prepare(context);
        const resuming = context.state === 'suspended' ? context.resume() : null;
        // Invoke media.play within the same trusted action as AudioContext.resume.
        scorePlayer.select(selection,enabled);
        if(enabled)bedPlayer.select(bedFor(environment.spot,environment.season));
        if(resuming)await resuming;
        master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .035);
        return context.state === 'running';
      } catch { return false; } finally { unlocking=false; }
    },
    setEnabled(value) {
      enabled = Boolean(value);
      clearTimeout(suspendTimer);
      if (context) {
        if (enabled && context.state === 'suspended') context.resume().catch(()=>{});
        master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .045);
        scorePlayer.select(selection,enabled);
        if (enabled) bedPlayer.select(bedFor(environment.spot,environment.season));
        else suspendTimer=setTimeout(()=>{if(!enabled && context?.state==='running')context.suspend().catch(()=>{});},240);
      }
      return enabled;
    },
    setMusic(value) {
      selection=scoreId(value);
      scorePlayer?.select(selection,enabled);
    },
    setMusicLevel(value) {
      if (!Object.hasOwn(SCORE_LEVELS,value)) return;
      balance=value;
      if (musicBus) musicBus.gain.setTargetAtTime(SCORE_LEVELS[value],context.currentTime,.10);
    },
    setVolume(value) {
      if (!Number.isFinite(value)) return;
      volume = Math.max(0, Math.min(1, value));
      if (context) master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .1);
    },
    setEnvironment(value = {}) {
      if (typeof value.night === 'number') environment.night = Math.max(0, Math.min(1, value.night));
      if (typeof value.night === 'boolean') environment.night = value.night ? 1 : 0;
      const shoreChanged=(value.spot && value.spot!==environment.spot) || (value.season && value.season!==environment.season);
      if (['willow','pines','moonfall'].includes(value.spot)) environment.spot=value.spot;
      if (value.season)environment.season=value.season;
      if (shoreChanged && enabled) bedPlayer?.select(bedFor(environment.spot,environment.season));
      if (Number.isFinite(value.pan))environment.pan=Math.max(-.80,Math.min(.80,value.pan));
      if (typeof value.wind === 'number') environment.wind = Math.max(0, Math.min(1, value.wind));
    },
    event(name,detail={}) {
      if (!context || !enabled || (context.state!=='running' && !unlocking)) return;
      if(name==='cast'){
        if(foley.play('cast',actionBus,.97,environment.pan*.44))return;
        // First gesture may be the first cast. Give the local bank one short
        // attack window, then play the synthesized swish if loading is slow.
        Promise.race([preparing,new Promise(done=>setTimeout(done,90))]).then(playCast);
        return;
      }
      const pan=environment.pan;
      const strength=detail.strength??.55;
      if(name==='bite'){
        const now=context.currentTime;
        ambientBus.gain.cancelScheduledValues(now);
        ambientBus.gain.setTargetAtTime(.54,now,.025);
        ambientBus.gain.setTargetAtTime(1,now+.48,.24);
        musicDuck.gain.cancelScheduledValues(now);
        musicDuck.gain.setTargetAtTime(.48,now,.02);
        musicDuck.gain.setTargetAtTime(1,now+.58,.32);
      }
      if(name==='reel'||name==='drag'){
        const drag=name==='drag', tackle=detail.fight?.tackle;
        const angularSpeed=tackle?(drag?tackle.dragRate*14:tackle.reelRate*6):5+3*(detail.tension||0);
        if(angularSpeed<.25)return;
        if(context.currentTime-lastReel<Math.PI*.25/angularSpeed)return;
        lastReel=context.currentTime;
        const level=drag?.12+.09*(detail.tension||0):.23+strength*.07;
        const rate=drag?.70+angularSpeed*.025:.88+angularSpeed*.025;
        if(!foley.play('reel',actionBus,level,pan*.46,rate)){
          tone(drag?110:145,.036,drag?.016:.028,0,drag?73:92,'triangle',pan*.46);
        }
      }else if(name==='splash' || name==='release'){
        if(!foley.play(name,actionBus,name==='release'?1.13:.76,pan))splash(.46,.21,690);
      }else if(name==='nibble'){
        if(!foley.play(name,actionBus,.29+.18*strength,pan,.95+strength*.12))tone(380,.12,.034,0,165);
      }else if(name==='bite'){
        if(!foley.play(name,actionBus,1.02,pan)){tone(620,.24,.055);tone(850,.28,.042,.12);}
      }else if(name==='hook'){
        if(!foley.play(name,actionBus,.73,pan*.45))splash(.19,.14,1200);
      }else if(name==='rush'){
        if(!foley.play(name,actionBus,.62,pan))splash(.32,.14,520);
      }else if(name==='catch'){
        if(!foley.play(name,actionBus,1.02,pan))splash(.5,.18,680);
      } else if (name==='journal' || name==='tackle' || name==='keep' || name==='escape') {
        const level=name==='escape'?.82:.60;
        if (!foley.play(name,actionBus,level,name==='escape'?pan:0)) {
          if (name==='escape') splash(.25,.075,460);
          else if (name==='journal' || name==='tackle') {
            const opened=performance.now();
            preparing?.then(ready=>{
              if (ready && enabled && context?.state==='running' && performance.now()-opened<300) foley.play(name,actionBus,level,0);
            });
          }
        }
      } else if (name==='upgrade') foley.play('tackle',actionBus,.78,0,.94);
      else if (name==='unlock') foley.play('journal',actionBus,.68,0,.90);
      else if (name === 'rig') foley.play('tackle',actionBus,.50,0);
      else if (name === 'lure') foley.play('splash',actionBus,detail.result==='clean'?.53:.37,pan);
      else if (name === 'tell' || name === 'final') {
        if(name==='final')tone(185,.32,.032,0,240);
        const start=name==='final'?.12:0;
        if(detail.attack==='dive'){tone(330,.18,.026,start,245);tone(215,.20,.025,start+.17,140);}
        else if(detail.attack==='shake'){for(let i=0;i<3;i++)tone(i%2?260:350,.08,.024,start+i*.11,190);}
        else{tone(245,.12,.025,start,180);tone(310,.12,.025,start+.15,220);}
      }
      else if (name === 'recover') {tone(523.25,.25,.022,0,440);if(detail.recoveryBoost>0)tone(659.25,.22,.018,.12,523.25);}
      else if (name === 'cancel') tone(330,.18,.022,0,220);
    },
    update(time) {
      if (!Number.isFinite(time) || !context || context.state !== 'running' || !enabled) return;
      if (time < lastUpdate) nextBird = time + 8;
      lastUpdate = time;
      const now = context.currentTime;
      const night = environment.night;
      const pine=environment.spot==='pines';
      const winter=environment.season==='winter';
      const wind=(.065+environment.wind*(pine?.17:.085)+Math.sin(time*.17)*.012)*(winter?1.22:1);
      const bedFill=bedPlayer.playing ? .14 : 1;
      windGain.gain.setTargetAtTime(wind*bedFill,now,.7);
      waterGain.gain.setTargetAtTime((.075 + Math.sin(time * .65) * .025 + Math.sin(time * .23) * .012)*bedFill,now,.4);
      if (time > nextBird) {
        nextBird = time + 10 + Math.random() * 17;
        if (night < .5 && !winter) {
          const pan = Math.random() * 1.4 - .7;
          foley.play('songbird',ambientBus,.23,pan,.96+Math.random()*.07);
        } else if (night >= .5 && !winter) {
          foley.play('night-owl',ambientBus,.21,-.65);
        }
      }
    },
    async dispose() {
      clearTimeout(suspendTimer);
      scorePlayer?.dispose();
      bedPlayer?.dispose();
      for (const source of continuous) { try { source.stop(); source.disconnect(); } catch { /* Already stopped. */ } }
      continuous.length = 0;
      if (context) await context.close();
      context = null;
    },
    get enabled() { return enabled; },
    get volume() { return volume; },
    get unlocked() { return Boolean(context && context.state === 'running'); },
  };
  return api;
}
