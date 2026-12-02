/** Quiet, self-contained lake ambience. Audio starts only after unlock(). */
export function createAudio({ enabled: initialEnabled = true, volume: initialVolume = .55 } = {}) {
  let enabled = Boolean(initialEnabled);
  let volume = Math.max(0, Math.min(1, initialVolume));
  let context = null;
  let master = null;
  let noiseBuffer = null;
  let windGain = null;
  let waterGain = null;
  let padGain = null;
  let environment = { night: 0, wind: .35 };
  let nextBird = 7;
  let nextChime = 30;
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
    source.connect(filter).connect(level).connect(panner).connect(master);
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
      noiseBuffer = makeNoise();
      windGain = continuousNoise(330, 'lowpass', .08, -.24);
      waterGain = continuousNoise(680, 'bandpass', .09, .28);
      padGain = context.createGain();
      padGain.gain.value = .012;
      padGain.connect(master);
      // A nearly subliminal, open fifth beneath the natural ambience.
      for (const [frequency, detune] of [[146.83, -3], [220, 2], [293.66, 4]]) {
        const tone = context.createOscillator();
        tone.type = 'sine';
        tone.frequency.value = frequency;
        tone.detune.value = detune;
        tone.connect(padGain);
        tone.start();
        continuous.push(tone);
      }
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  function tone(frequency, duration = .5, gain = .05, delay = 0, endFrequency = frequency, type = 'sine', pan = 0) {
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
    oscillator.connect(envelope).connect(panner).connect(master);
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
    source.connect(filter).connect(envelope).connect(master);
    source.start(start, Math.random() * 4);
    source.stop(start + duration + .03);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  const api = {
    async unlock() {
      if (!setup()) return false;
      try {
        if (context.state === 'suspended') await context.resume();
        master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .3);
        return context.state === 'running';
      } catch { return false; }
    },
    setEnabled(value) {
      enabled = Boolean(value);
      if (context) master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .16);
      return enabled;
    },
    setVolume(value) {
      if (!Number.isFinite(value)) return;
      volume = Math.max(0, Math.min(1, value));
      if (context) master.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .1);
    },
    setEnvironment(value = {}) {
      if (typeof value.night === 'number') environment.night = Math.max(0, Math.min(1, value.night));
      if (typeof value.night === 'boolean') environment.night = value.night ? 1 : 0;
      if (typeof value.wind === 'number') environment.wind = Math.max(0, Math.min(1, value.wind));
    },
    event(name, data = {}) {
      if (!context || !enabled || context.state !== 'running') return;
      if (name === 'cast') { splash(.34, .1, 1300); tone(410, .22, .016, 0, 200); }
      else if (name === 'splash' || name === 'release') { splash(.48, .24, 680); tone(220, .23, .05, 0, 65); tone(360, .16, .025, .11, 115); }
      else if (name === 'rig') tone(494,.15,.018,0,390);
      else if (name === 'lure') { splash(.14,.08,950); if(data.result==='clean')tone(740,.15,.022,.05,880); }
      else if (name === 'nibble') { tone(300, .12, .035, 0, 120); splash(.1, .065, 800); }
      else if (name === 'bite') { tone(659.25, .42, .07); tone(880, .55, .055, .16); splash(.2, .13, 900); }
      else if (name === 'hook') { tone(440, .18, .045, 0, 660); if(data.rating==='clean')tone(880,.24,.028,.10); splash(.26, .1, 700); }
      else if (name === 'reel') {
        const tension=Number.isFinite(data.tension)?Math.max(0,Math.min(1,data.tension)):0;
        if (context.currentTime - lastReel < .16-tension*.065) return;
        lastReel = context.currentTime;
        tone(135+tension*95+Math.random()*12,.045,.024+tension*.012,0,90+tension*40,'triangle');
      } else if (name === 'tell' || name === 'final') {
        if(name==='final')tone(185,.32,.032,0,240);
        const start=name==='final'?.12:0;
        if(data.attack==='dive'){tone(330,.18,.026,start,245);tone(215,.20,.025,start+.17,140);}
        else if(data.attack==='shake'){for(let i=0;i<3;i++)tone(i%2?260:350,.08,.024,start+i*.11,190);}
        else{tone(245,.12,.025,start,180);tone(310,.12,.025,start+.15,220);}
      }
      else if (name === 'rush') {
        const force={dash:.46,dive:.28,shake:.52}[data.attack]||.40;
        splash(force,.18,data.attack==='dive'?370:650);
        tone(data.attack==='dive'?115:180,.22,.025,0,100);
      }
      else if (name === 'recover') tone(523.25,.25,.022,0,440);
      else if (name === 'cancel') tone(330,.18,.022,0,220);
      else if (name === 'catch') {
        splash(.5, .18, 680);
        for (const [i, note] of [587.33, 739.99, 880, 1174.66].entries()) tone(note, .85, .045, i * .13);
      } else if (name === 'upgrade' || name === 'unlock') {
        for (const [i, note] of [440, 659.25, 880].entries()) tone(note, .7, .042, i * .13);
      } else if (name === 'keep' || name === 'click') tone(587.33, .16, .025);
      else if (name === 'escape') { splash(.32, .09, 460); tone(293.66, .5, .025, .08, 220); }
      else if (name === 'spot') { tone(440, .7, .022); tone(587.33, .85, .018, .16); }
    },
    update(time) {
      if (!Number.isFinite(time) || !context || context.state !== 'running' || !enabled) return;
      if (time < lastUpdate) { nextBird = time + 8; nextChime = time + 30; }
      lastUpdate = time;
      const now = context.currentTime;
      const night = environment.night;
      windGain.gain.setTargetAtTime(.06 + environment.wind * .065 + Math.sin(time * .17) * .012, now, .7);
      waterGain.gain.setTargetAtTime(.075 + Math.sin(time * .65) * .025 + Math.sin(time * .23) * .012, now, .4);
      padGain.gain.setTargetAtTime(.007 + night * .005 + Math.sin(time * .08) * .0015, now, 1.5);
      if (time > nextBird) {
        nextBird = time + 10 + Math.random() * 17;
        if (night < .5) {
          const pan = Math.random() * 1.4 - .7;
          const note = 1900 + Math.random() * 650;
          tone(note, .12, .018, 0, note * 1.22, 'sine', pan);
          tone(note * 1.15, .15, .014, .18, note * .92, 'sine', pan);
          if (Math.random() > .5) tone(note, .1, .01, .38, note * 1.1, 'sine', pan);
        } else {
          tone(261.63, .7, .014, 0, 220, 'sine', -.65);
          tone(261.63, .55, .01, .8, 233, 'sine', -.65);
        }
      }
      if (time > nextChime) {
        nextChime = time + 28 + Math.random() * 30;
        tone(night > .5 ? 880 : 739.99, 2.6, .012, 0, night > .5 ? 880 : 739.99, 'sine', .6);
      }
    },
    async dispose() {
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
