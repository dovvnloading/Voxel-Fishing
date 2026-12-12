const audioRoot = (import.meta.env?.BASE_URL || './') + 'audio/';

export const SCORES = [
  {id:'docklight', title:'Docklight', genre:'Fingerstyle chamber folk'},
  {id:'cutbank-waltz', title:'Cutbank Waltz', genre:'Chamber waltz'},
  {id:'porch-radio', title:'Porch Radio', genre:'Late-night jazz trio'},
  {id:'under-blue-ice', title:'Under Blue Ice', genre:'Tape ambient'},
  {id:'the-narrows', title:'The Narrows', genre:'Instrumental dub'}
];
export const scoreId = value => value === 'off' || SCORES.some(s => s.id === value) ? value : SCORES[0].id;
export const SCORE_LEVELS = {low:.31, standard:.54, full:.82};
export const bedFor = (spot, season) => season === 'winter' ? 'cove-ice'
  : spot === 'pines' ? 'pine-wind' : spot === 'moonfall' ? 'cove-water' : 'willow-lap';

// A short, roughly -4 dB dip. The separate gain scales the user's music
// level instead of replacing it; new decks also pass through this envelope.
const DUCK_GAIN = .63;
const DUCK_ATTACK = .04;
const DUCK_HOLD = .45;
const DUCK_RELEASE = .50;

export function createMusicDucker(context, bus) {
  const input = context.createGain();
  const gain = input.gain;
  gain.value = 1;
  input.connect(bus);
  let envelope;

  // AudioParam.value is not a reliable way to sample scheduled ramps on
  // every browser. Remember the envelope so even the fallback can retrigger
  // from the actual current level, not jump back to unity or stack dips.
  function levelAt(now) {
    if (!envelope) return 1;
    const {start, from, attackEnd, holdEnd, end} = envelope;
    if (now < attackEnd) return from + (DUCK_GAIN - from) * (now - start) / (attackEnd - start);
    if (now < holdEnd) return DUCK_GAIN;
    if (now < end) return DUCK_GAIN + (1 - DUCK_GAIN) * (now - holdEnd) / (end - holdEnd);
    return 1;
  }

  function trigger() {
    const start = context.currentTime;
    const from = levelAt(start);
    const attackEnd = start + DUCK_ATTACK;
    const holdEnd = attackEnd + DUCK_HOLD;
    const end = holdEnd + DUCK_RELEASE;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(start);
    else gain.cancelScheduledValues(start);
    gain.setValueAtTime(from, start);
    gain.linearRampToValueAtTime(DUCK_GAIN, attackEnd);
    gain.setValueAtTime(DUCK_GAIN, holdEnd);
    gain.linearRampToValueAtTime(1, end);
    envelope = {start, from, attackEnd, holdEnd, end};
  }

  return {input, trigger};
}

function ramp(gain, target, now, duration) {
  if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
  else {
    const level = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(level, now);
  }
  gain.linearRampToValueAtTime(target, now + duration);
}

// Stream the chosen two-minute performance. Keep the previous one audible
// until the replacement actually plays, even on a slow first visit.
export function createScorePlayer(context, bus, makeMedia = () => document.createElement('audio')) {
  let current, pending, tail, tailTimer;
  let resumeId, resumeTime = 0;

  function release(deck) {
    if (!deck || deck.released) return;
    deck.released = true;
    deck.media.pause();
    deck.source.disconnect();
    deck.level.disconnect();
    deck.media.removeAttribute('src');
    deck.media.load();
    deck.media.remove();
  }

  function finishTail() {
    clearTimeout(tailTimer);
    release(tail);
    tail = null;
  }

  function fadeCurrent(seconds) {
    finishTail();
    tail = current;
    current = null;
    if (tail) {
      ramp(tail.level.gain, 0, context.currentTime, seconds);
      tailTimer = setTimeout(finishTail, seconds * 1000 + 40);
    }
  }

  async function select(id, enabled) {
    if (!enabled || id === 'off') {
      release(pending);
      pending = null;
      if (current) {
        resumeId = enabled ? null : current.id;
        resumeTime = current.media.currentTime;
        fadeCurrent(.15);
      }
      return;
    }
    if (pending?.id === id) return;
    release(pending);
    pending = null;
    if (current?.id === id) return;

    const media = makeMedia();
    media.hidden = true;
    media.preload = 'none';
    media.loop = true;
    media.dataset.score = id;
    const source = context.createMediaElementSource(media);
    const level = context.createGain();
    level.gain.value = 0;
    source.connect(level).connect(bus);
    const deck = {id, media, source, level};
    pending = deck;
    if (resumeId === id && resumeTime > 0) {
      const start = resumeTime;
      media.addEventListener('loadedmetadata', () => {
        if (!deck.released && Number.isFinite(media.duration) && media.duration > 0) media.currentTime = start % media.duration;
      }, {once:true});
    }
    media.src = audioRoot + 'music/' + id + '.mp3';
    if (typeof document !== 'undefined') document.body.append(media);
    try {
      await media.play();
      if (pending !== deck) return;
      pending = null;
      resumeId = null;
      fadeCurrent(.85);
      current = deck;
      ramp(level.gain, 1, context.currentTime, .85);
    } catch {
      if (pending === deck) pending = null;
      release(deck);
    }
  }
  return {select, dispose() { finishTail(); release(pending); release(current); pending = current = null; }};
}

// Short stereo recordings loop on the audio clock. A late decode from a
// previous season cannot replace the selected shoreline.
export function createBedPlayer(context, bus) {
  const buffers = new Map();
  let wanted, current, retiring, retryAt = 0, disposed = false;

  function load(name) {
    if (!buffers.has(name)) {
      const job = fetch(audioRoot + 'ambience/' + name + '.mp3')
        .then(response => {
          if (!response.ok) throw new Error('Shore recording unavailable');
          return response.arrayBuffer();
        }).then(bytes => context.decodeAudioData(bytes)).catch(() => {
          buffers.delete(name);
          return null;
        });
      buffers.set(name, job);
      if (buffers.size > 2) buffers.delete(buffers.keys().next().value);
    }
    return buffers.get(name);
  }

  async function select(name) {
    if (disposed || wanted === name || (current?.id !== name && Date.now() < retryAt)) return;
    wanted = name;
    if (current?.id === name) return;
    const buffer = await load(name);
    if (disposed || wanted !== name || current?.id === name) return;
    if (!buffer) { wanted = null; retryAt = Date.now() + 4000; return; }
    const now = context.currentTime;
    const source = context.createBufferSource();
    const level = context.createGain();
    level.gain.value = 0;
    source.buffer = buffer;
    source.loop = true;
    source.connect(level).connect(bus);
    source.onended = () => { source.disconnect(); level.disconnect(); };
    source.start(now);
    ramp(level.gain, .81, now, 1.15);
    if (retiring) retiring.source.stop();
    retiring = current;
    if (retiring) {
      ramp(retiring.level.gain, 0, now, 1.15);
      retiring.source.stop(now + 1.2);
    }
    current = {id:name, source, level};
  }
  return {select, get playing() { return Boolean(current); }, dispose() {
    disposed = true;
    if (current) current.source.stop();
    if (retiring) retiring.source.stop();
    buffers.clear();
  }};
}
