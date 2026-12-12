import { createFoley } from './foley.js';
import { createSeededRandom } from './review-seed.js';
import { bedFor, createAmbienceGain, createBedPlayer, createMusicDucker, createScorePlayer, scoreId, SCORE_LEVELS } from './soundtrack.js';

/**
 * Map projected screen x (NDC: -1 left, +1 right) to subtle float placement.
 * The quadratic ease keeps small offsets near centre. With mono sources and
 * the equal-power stereo panner, the summed level relative to centre is
 * cos(pan * PI / 4), at worst about -0.33 dB at either edge.
 */
export function floatPanFromScreenX(screenX) {
  if (!Number.isFinite(screenX) || screenX === 0) return 0;
  const x = Math.max(-1, Math.min(1, screenX));
  return .35 * x * Math.abs(x);
}

/** Quiet, self-contained lake ambience. Audio starts only after unlock(). */
export function createAudio({ enabled: initialEnabled = true, volume: initialVolume = .55, music = 'docklight', musicLevel = 'standard', audioSeed = 0x41554449 } = {}) {
  let enabled = Boolean(initialEnabled);
  let volume = Math.max(0, Math.min(1, initialVolume));
  let context = null;
  let master = null, ambientBus = null, interactionBus = null, musicBus, musicDuck;
  let scorePlayer, bedPlayer;
  let selection = scoreId(music);
  let balance = Object.hasOwn(SCORE_LEVELS, musicLevel) ? musicLevel : 'standard';
  // Audio has its own reproducible streams. Do not seed from Math.random:
  // normal (non-review) gameplay also uses that global stream.
  const random = createSeededRandom(audioSeed);
  const foley = createFoley({seed:(audioSeed ^ 0x464f4c59) >>> 0});
  let preparing;
  // User intent, document visibility and the browser's audio clock are
  // independent. Only the running phase is allowed to emit gameplay audio.
  let activated = false, disposed = false, phase = 'locked';
  let resumeAttempt, suspendAttempt;
  let generation = 0, wakeSerial = 0, everRunning = false, resetBird = false;
  const transients = new Set();
  const page = typeof document !== 'undefined' ? document : null;
  const browser = typeof window !== 'undefined' ? window : null;
  const wantsAudio = () => activated && enabled && !page?.hidden && !disposed;
  const canPlay = () => phase === 'running' && wantsAudio() && context?.state === 'running';
  let noiseBuffer = null;
  let windGain = null;
  let waterGain = null;
  let noiseFill = null, windMix = null, waterMix = null;
  let environment = { night:0, wind:.35, spot:'willow', season:'summer' };
  // No dedicated night loops are packaged. Retain both existing synthesized
  // layers, gently favouring water at night without changing their total
  // squared mix gain or inventing a new recording/layer.
  let nightMix = false;
  const windMixLevel = () => nightMix ? Math.sqrt(.75) : 1;
  const waterMixLevel = () => nightMix ? Math.sqrt(1.25) : 1;

  function resetNightMix() {
    const now = context.currentTime;
    windMix.reset(windMixLevel(), now);
    waterMix.reset(waterMixLevel(), now);
  }
  let nextBird = 7;
  let lastReel = -1;
  let lastUpdate = 0;
  const continuous = [];

  function makeNoise() {
    const buffer = context.createBuffer(1, context.sampleRate * 7, context.sampleRate);
    const data = buffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < data.length; i++) {
      smooth = (smooth + (random() * 2 - 1) * .025) / 1.025;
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
    const blend = context.createGain();
    const mix = createAmbienceGain(blend.gain, 1);
    source.connect(filter).connect(level).connect(panner).connect(blend).connect(noiseFill);
    source.start(0, random() * 4);
    continuous.push(source);
    return {level, mix};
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
      // Keep the master mute/volume and the three mix gains independent.
      ambientBus = context.createGain();
      musicBus = context.createGain();
      interactionBus = context.createGain();
      ambientBus.gain.value = 1;
      musicBus.gain.value = SCORE_LEVELS[balance];
      interactionBus.gain.value = 1;
      ambientBus.connect(master);
      musicBus.connect(master);
      interactionBus.connect(master);
      // Duck upstream of the music-level setting, so neither automation
      // overwrites the other (including a settings change during a duck).
      musicDuck = createMusicDucker(context, musicBus);
      scorePlayer = createScorePlayer(context, musicDuck.input);
      noiseFill = context.createGain();
      noiseFill.connect(ambientBus);
      bedPlayer = createBedPlayer(context, ambientBus, {canPlay, fallbackGain:noiseFill.gain});
      noiseBuffer = makeNoise();
      ({level:windGain, mix:windMix} = continuousNoise(330, 'lowpass', .08, -.24));
      ({level:waterGain, mix:waterMix} = continuousNoise(680, 'bandpass', .09, .28));
      const owner = context;
      owner.onstatechange = () => {
        if (context !== owner || disposed) return;
        // A closed context is terminal; the next wake/foreground creates a
        // fresh graph. An interrupted context is resumable, not terminal.
        reconcile({ recover: owner.state !== 'closed' });
      };
      preparing = foley.prepare(context);
      return true;
    } catch {
      const failed = context;
      discardGraph();
      if (failed && failed.state !== 'closed') failed.close().catch(()=>{});
      return false;
    }
  }

  function resetGain(param, value, now) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  }

  function track(source, ...nodes) {
    const release = () => {
      transients.delete(stop);
      source.onended = null;
      source.disconnect();
      for (const node of nodes) node.disconnect();
    };
    const stop = () => {
      // Disconnect immediately, even if the audio clock is frozen.
      try { source.stop(); } catch { /* Already ended. */ }
      release();
    };
    transients.add(stop);
    source.onended = release;
  }

  function quiesce() {
    // Invalidate deferred cue callbacks even on a rapid pause/resume.
    generation++;
    resumeAttempt = null;
    for (const stop of transients) stop();
    foley.stopAll();
    if (context && context.state !== 'closed') {
      const now = context.currentTime;
      resetGain(master.gain, 0, now);
      resetGain(ambientBus.gain, 1, now);
      musicDuck.reset();
      resetNightMix();
    }
    scorePlayer?.pause();
    bedPlayer?.pause();
    lastReel = -1;
    resetBird = everRunning;
  }

  function discardGraph() {
    if (context) context.onstatechange = null;
    // Also works when setup failed partway through or the device closed.
    generation++;
    resumeAttempt = suspendAttempt = null;
    for (const stop of transients) stop();
    foley.stopAll();
    scorePlayer?.dispose();
    bedPlayer?.dispose();
    for (const source of continuous) {
      try { source.stop(); } catch { /* Already ended. */ }
      source.disconnect();
    }
    continuous.length = 0;
    context = master = ambientBus = interactionBus = musicBus = musicDuck = null;
    scorePlayer = bedPlayer = preparing = noiseBuffer = windGain = waterGain = null;
    noiseFill = windMix = waterMix = null;
    lastReel = -1;
    resetBird = everRunning;
  }

  function nextPhase() {
    if (disposed) return 'disposed';
    if (!activated) return 'locked';
    if (!enabled) return 'muted';
    if (page?.hidden) return 'hidden';
    if (!context || context.state === 'closed') return 'closed';
    if (context.state === 'running') return 'running';
    return context.state === 'interrupted' ? 'interrupted' : 'suspended';
  }

  function transition(next) {
    if (phase === next) return;
    const previous = phase;
    phase = next;
    if (next === 'running') {
      resumeAttempt = null;
      // Reconcile the latest environment while the master is still muted;
      // never resume a stale fade from before the interruption.
      resetNightMix();
      master.gain.setTargetAtTime(volume, context.currentTime, everRunning ? .045 : .035);
      everRunning = true;
      scorePlayer.select(selection, true);
      bedPlayer.select(bedFor(environment.spot,environment.season));
    } else if (context && (previous === 'running' || next === 'hidden' ||
      next === 'muted' || next === 'interrupted')) {
      quiesce();
    }
  }

  function suspend() {
    const owner = context;
    if (owner?.state !== 'running' || suspendAttempt) return;
    const attempt = {};
    suspendAttempt = attempt;
    const finish = () => {
      if (disposed || context !== owner || suspendAttempt !== attempt) return;
      suspendAttempt = null;
      // A user may have unmuted or returned while suspend was in flight.
      reconcile({ recover: wantsAudio(), allowSuspend: false });
    };
    try { Promise.resolve(owner.suspend()).then(finish, finish); }
    catch { finish(); }
  }

  function resume(gesture, retry) {
    const owner = context;
    // An autoplay-blocked resume promise can stay pending indefinitely.
    // A later trusted gesture or foreground event must be able to retry.
    if (resumeAttempt && !gesture && !retry) return resumeAttempt.promise;
    const attempt = {gesture, serial: ++wakeSerial, started: performance.now(), castQueued: false};
    resumeAttempt = attempt;
    let job;
    try { job = owner.resume(); }
    catch { job = false; }
    // Safari may require media.play() itself within the trusted gesture.
    // Do not select a recorded bed or allow gameplay cues until running.
    if (gesture && wantsAudio() && context === owner && !canPlay()) scorePlayer.select(selection, true, true);
    const finish = () => {
      if (disposed || context !== owner) return false;
      if (resumeAttempt === attempt) {
        resumeAttempt = null;
        if (owner.state !== 'running') scorePlayer.pause();
      }
      // Never restore gain from a stale promise: re-read current intent.
      reconcile();
      return canPlay();
    };
    attempt.promise = Promise.resolve(job).then(finish, finish);
    return attempt.promise;
  }

  function reconcile({recover = false, gesture = false, retry = false, allowSuspend = true} = {}) {
    if (disposed) return Promise.resolve(false);
    if (context?.state === 'closed') {
      discardGraph();
      phase = 'closed';
    }
    if (recover && wantsAudio() && !context) setup();
    const wasRunning = phase === 'running';
    transition(nextPhase());
    if (!wantsAudio()) {
      if (allowSuspend) suspend();
      return Promise.resolve(false);
    }
    if (!context) return Promise.resolve(false);
    if (gesture) preparing = foley.prepare(context);
    if (canPlay()) {
      // A fresh gesture can retry a rejected media.play or bank download
      // without replacing an already-playing score/bed.
      if (wasRunning && (gesture || retry)) {
        scorePlayer.select(selection, true, gesture);
        bedPlayer.select(bedFor(environment.spot,environment.season));
      }
      return Promise.resolve(true);
    }
    if (recover) return resume(gesture, retry);
    return Promise.resolve(false);
  }

  const onVisibility = () => { reconcile({recover: !page?.hidden, retry: true}); };
  const onFocus = () => { reconcile({recover: true, retry: true}); };
  page?.addEventListener?.('visibilitychange', onVisibility);
  browser?.addEventListener?.('focus', onFocus);
  browser?.addEventListener?.('pageshow', onFocus);

  function tone(frequency, duration = .5, gain = .05, delay = 0, endFrequency = frequency, type = 'sine', pan = 0, bus = interactionBus) {
    if (!canPlay()) return;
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
    track(oscillator, envelope, panner);
  }

  function splash(duration = .25, gain = .16, frequency = 550, delay = 0, pan = 0) {
    if (!canPlay()) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const envelope = context.createGain();
    const start = context.currentTime + delay;
    envelope.gain.setValueAtTime(0, start);
    // The old mono splash was upmixed at unity per channel. Compensate for
    // the panner's -3 dB centre gain to keep its established centred level.
    envelope.gain.linearRampToValueAtTime(gain * Math.SQRT2, start + .025);
    envelope.gain.exponentialRampToValueAtTime(.0001 * Math.SQRT2, start + duration);
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(filter).connect(envelope).connect(panner).connect(interactionBus);
    source.start(start, random() * 4);
    source.stop(start + duration + .03);
    track(source, filter, envelope, panner);
  }

  function playCast() {
    if (!canPlay()) return;
    if (!foley.play('cast',interactionBus,.97,0)) {
      splash(.32,.16,2100);
      tone(410,.16,.016,.02,160);
    }
  }
  const api = {
    preload(){ if (enabled && typeof window!=='undefined')foley.preload(); },
    unlock() {
      if (disposed) return Promise.resolve(false);
      activated = true;
      return reconcile({recover: true, gesture: true});
    },
    setEnabled(value) {
      const changed = enabled !== Boolean(value);
      enabled = Boolean(value);
      if (changed) reconcile({recover: enabled, retry: enabled});
      return enabled;
    },
    setMusic(value) {
      selection=scoreId(value);
      if (canPlay()) scorePlayer.select(selection,true);
    },
    setMusicLevel(value) {
      if (!Object.hasOwn(SCORE_LEVELS,value)) return;
      balance=value;
      if (musicBus && context.state !== 'closed') musicBus.gain.setTargetAtTime(SCORE_LEVELS[value],context.currentTime,.10);
    },
    setVolume(value) {
      if (!Number.isFinite(value)) return;
      volume = Math.max(0, Math.min(1, value));
      if (canPlay()) master.gain.setTargetAtTime(volume, context.currentTime, .1);
    },
    setEnvironment(value = {}) {
      const oldNightMix = nightMix;
      if (Number.isFinite(value.night)) environment.night = Math.max(0, Math.min(1, value.night));
      if (typeof value.night === 'boolean') environment.night = value.night ? 1 : 0;
      // The visual night factor arrives every frame. A small hysteresis
      // around dusk/dawn avoids restarting a three-second fade each frame.
      if (environment.night >= .55) nightMix = true;
      else if (environment.night <= .45) nightMix = false;
      const shoreChanged=(value.spot && value.spot!==environment.spot) || (value.season && value.season!==environment.season);
      if (['willow','pines','moonfall'].includes(value.spot)) environment.spot=value.spot;
      if (value.season)environment.season=value.season;
      if (typeof value.wind === 'number') environment.wind = Math.max(0, Math.min(1, value.wind));
      if (canPlay()) {
        if (shoreChanged) bedPlayer.select(bedFor(environment.spot,environment.season));
        if (nightMix !== oldNightMix) {
          const now = context.currentTime;
          windMix.fade(windMixLevel(), now);
          waterMix.fade(waterMixLevel(), now);
        }
      }
    },
    event(name,detail={}) {
      if (!canPlay()) {
        // Preserve at most the first cast from a successful first gesture,
        // never accumulate cues during a blocked autoplay or interruption.
        const attempt = resumeAttempt;
        if (name === 'cast' && !everRunning && phase === 'suspended' && wantsAudio() &&
          attempt?.gesture && !attempt.castQueued && performance.now()-attempt.started < 90) {
          attempt.castQueued = true;
          const epoch = generation;
          Promise.race([Promise.all([attempt.promise, preparing]),new Promise(done=>setTimeout(done,90))])
            .then(()=>{
              if (generation === epoch && wakeSerial === attempt.serial && canPlay() && performance.now()-attempt.started < 150) playCast();
            });
        }
        return;
      }
      if(name==='cast'){
        if(foley.play('cast',interactionBus,.97,0))return;
        const epoch = generation, opened = performance.now();
        // Give the local bank one short attack window; discard it on pause.
        Promise.race([preparing,new Promise(done=>setTimeout(done,90))]).then(()=>{
          if (generation === epoch && canPlay() && performance.now()-opened < 150) playCast();
        });
        return;
      }
      const pan=floatPanFromScreenX(detail.screenX);
      const strength=Number.isFinite(detail.strength)?Math.max(0,Math.min(1,detail.strength)):.55;
      if(name==='bite'){
        const now=context.currentTime;
        ambientBus.gain.cancelScheduledValues(now);
        ambientBus.gain.setTargetAtTime(.54,now,.025);
        ambientBus.gain.setTargetAtTime(1,now+.48,.24);
      }
      if(name==='bite' || name==='catch') musicDuck.trigger();
      if(name==='reel'){
        // Match the visible crank (world.js): 5–8 radians/sec, eight
        // pawl ticks per revolution. Clamp incoming tension to its game range.
        const tension=Number.isFinite(detail.tension)?Math.max(0,Math.min(1,detail.tension)):0;
        const angularSpeed=5+3*tension;
        const now=context.currentTime;
        if(now-lastReel<Math.PI*.25/angularSpeed)return;
        // Both recorded and fallback ticks consume the same cadence slot.
        lastReel=now;
        // Allow subtle take pitch variation without exceeding WP-2.8's
        // established playback-rate range at either tension extreme.
        if(!foley.play('reel',interactionBus,.23+strength*.07,0,.88+angularSpeed*.025,1.005,1.08)){
          tone(145,.036,.028,0,92,'triangle');
        }
      }else if(name==='splash' || name==='release'){
        if(!foley.play(name,interactionBus,name==='release'?1.13:.76,pan))splash(.46,.21,690,0,pan);
      }else if(name==='nibble'){
        if(!foley.play(name,interactionBus,.29+.18*strength,pan,.95+strength*.12))tone(380,.12,.034,0,165,'sine',pan);
      }else if(name==='bite'){
        if(!foley.play(name,interactionBus,1.02,pan)){tone(620,.24,.055,0,620,'sine',pan);tone(850,.28,.042,.12,850,'sine',pan);}
      }else if(name==='hook'){
        if(!foley.play(name,interactionBus,.73,0))splash(.19,.14,1200);
      }else if(name==='rush'){
        if(!foley.play(name,interactionBus,.62,pan))splash(.32,.14,520,0,pan);
      }else if(name==='catch'){
        if(!foley.play(name,interactionBus,1.02,pan))splash(.5,.18,680,0,pan);
      } else if (name==='journal' || name==='tackle' || name==='keep' || name==='escape') {
        const level=name==='escape'?.82:.60;
        if (!foley.play(name,interactionBus,level,name==='escape'?pan:0)) {
          if (name==='escape') splash(.25,.075,460,0,pan);
          else if (name==='journal' || name==='tackle') {
            const opened=performance.now(), epoch=generation;
            preparing?.then(ready=>{
              if (ready && generation === epoch && canPlay() && performance.now()-opened<300) foley.play(name,interactionBus,level,0);
            });
          }
        }
      } else if (name==='upgrade') foley.play('tackle',interactionBus,.78,0,.94);
      else if (name==='unlock') foley.play('journal',interactionBus,.68,0,.90);
      else if (name === 'rig') foley.play('tackle',interactionBus,.50,0);
      else if (name === 'lure') foley.play('splash',interactionBus,detail.result==='clean'?.53:.37,pan);
      else if (name === 'tell' || name === 'final') {
        if(name==='final')tone(185,.32,.032,0,240);
        const start=name==='final'?.12:0;
        if(detail.attack==='dive'){tone(330,.18,.026,start,245);tone(215,.20,.025,start+.17,140);}
        else if(detail.attack==='shake'){for(let i=0;i<3;i++)tone(i%2?260:350,.08,.024,start+i*.11,190);}
        else{tone(245,.12,.025,start,180);tone(310,.12,.025,start+.15,220);}
      }
      else if (name === 'recover') tone(523.25,.25,.022,0,440);
      else if (name === 'cancel') tone(330,.18,.022,0,220);
    },
    update(time) {
      if (!Number.isFinite(time) || !canPlay()) return;
      if (resetBird || time < lastUpdate) nextBird = time + 8;
      resetBird = false;
      lastUpdate = time;
      const now = context.currentTime;
      const night = environment.night;
      const pine=environment.spot==='pines';
      const winter=environment.season==='winter';
      const wind=(.065+environment.wind*(pine?.17:.085)+Math.sin(time*.17)*.012)*(winter?1.22:1);
      bedPlayer.update();
      // Preserve the existing weather/spot/season modulation, upstream of
      // both equal-power mix envelopes so frame updates cannot overwrite them.
      windGain.gain.setTargetAtTime(wind,now,.7);
      waterGain.gain.setTargetAtTime(.075 + Math.sin(time * .65) * .025 + Math.sin(time * .23) * .012,now,.4);
      if (time > nextBird) {
        nextBird = time + 10 + random() * 17;
        if (night < .5 && !winter) {
          const pan = random() * 1.4 - .7;
          foley.play('songbird',ambientBus,.23,pan,.96+random()*.07);
        } else if (night >= .5 && !winter) {
          foley.play('night-owl',ambientBus,.21,-.65);
        }
      }
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      phase = 'disposed';
      page?.removeEventListener?.('visibilitychange', onVisibility);
      browser?.removeEventListener?.('focus', onFocus);
      browser?.removeEventListener?.('pageshow', onFocus);
      const owner = context;
      if (owner && owner.state !== 'closed') quiesce();
      discardGraph();
      if (owner && owner.state !== 'closed') await owner.close();
    },
    get enabled() { return enabled; },
    get volume() { return volume; },
    get unlocked() { return canPlay(); },
  };
  return api;
}
