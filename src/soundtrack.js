import { publicAssetUrl } from './asset-url.js';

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

  function reset() {
    envelope = null;
    const now = context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(1, now);
  }
  return {input, trigger, reset};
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

  async function playDeck(deck) {
    const attempt = (deck.playAttempt || 0) + 1;
    deck.playAttempt = attempt;
    try {
      await deck.media.play();
      // A second trusted play() on this same pending element is safe. A
      // late completion must neither revive a released deck nor pause one
      // already promoted by an earlier successful attempt.
      if (deck.released) { deck.media.pause(); return; }
      if (pending !== deck) return;
      pending = null;
      resumeId = null;
      fadeCurrent(.85);
      current = deck;
      ramp(deck.level.gain, 1, context.currentTime, .85);
    } catch {
      if (pending === deck && deck.playAttempt === attempt) {
        pending = null;
        release(deck);
      }
    }
  }

  async function select(id, enabled, retry = false) {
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
    if (pending?.id === id) {
      if (retry) return playDeck(pending);
      return;
    }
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
    media.src = publicAssetUrl('mp3','audio','music',id);
    if (typeof document !== 'undefined') document.body.append(media);
    return playDeck(deck);
  }
  // Lifecycle pauses are immediate, unlike a user selecting another track:
  // stop all decks (including a crossfade tail) before the clock can freeze.
  function pause() {
    if (current) {
      resumeId = current.id;
      resumeTime = current.media.currentTime;
    }
    finishTail();
    release(pending);
    release(current);
    pending = current = null;
  }
  return {select, pause, dispose() { pause(); resumeId = null; resumeTime = 0; }};
}

// WP-6.5: use the same audio-clock envelope for the recorded beds and the
// continuous synthesized layers. Interpolate squared gain with sin²/cos²
// weights. For two beds at their nominal level this is the usual equal-power
// crossfade; the same law also works when reversing a partially mixed fade.
export const AMBIENCE_FADE_SECONDS = 3;
const AMBIENCE_FADE_STEPS = 64;

export function createAmbienceGain(param, initial) {
  param.value = initial;
  let points = [initial], start = 0, end = 0;

  function at(now) {
    if (now >= end || points.length === 1) return points.at(-1);
    if (now <= start) return points[0];
    // Match the actual piecewise-linear AudioParam automation, not .value
    // (which need not reflect a running automation curve on every browser).
    const index = (now - start) / (end - start) * (points.length - 1);
    const left = Math.min(points.length - 2, Math.floor(index));
    return points[left] + (points[left + 1] - points[left]) * (index - left);
  }

  function reset(value, now) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
    points = [value];
    start = end = now;
  }

  function fade(target, now) {
    const from = at(now);
    if (points.length === 1 && from === target) return;
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else param.cancelScheduledValues(now);
    param.setValueAtTime(from, now);
    start = now;
    end = now + AMBIENCE_FADE_SECONDS;
    points = [from];
    if (from === target) { end = now; return; }
    for (let i = 1; i <= AMBIENCE_FADE_STEPS; i++) {
      const mix = Math.sin(i / AMBIENCE_FADE_STEPS * Math.PI / 2) ** 2;
      const value = i === AMBIENCE_FADE_STEPS ? target
        : Math.sqrt((1 - mix) * from ** 2 + mix * target ** 2);
      points.push(value);
      param.linearRampToValueAtTime(value, now + AMBIENCE_FADE_SECONDS * i / AMBIENCE_FADE_STEPS);
    }
  }

  return {fade, reset};
}

const BED_IDS = new Set(['willow-lap', 'pine-wind', 'cove-water', 'cove-ice']);
const BED_LEVEL = .81;
const SYNTH_FILL = .14;

// Short stereo recordings loop on the audio clock. Keep at most two live
// decks, one per recording. Reversals reuse either deck; a third choice waits
// for the outgoing deck to reach zero. Only the latest requested bed can start.
export function createBedPlayer(context, bus, {canPlay = () => true, fallbackGain} = {}) {
  // There are only four packaged beds. Cache their in-flight/decoded buffers
  // so a rapid return neither downloads twice nor restarts a live source.
  const buffers = new Map(), decks = new Map(), retryAt = new Map();
  const fallback = fallbackGain && createAmbienceGain(fallbackGain, 1);
  let wanted, target, ready, fadeEnd = 0, disposed = false, revision = 0;
  const active = () => !disposed && context.state === 'running' && canPlay();

  function load(name) {
    if (!buffers.has(name)) {
      const job = fetch(publicAssetUrl('mp3','audio','ambience',name))
        .then(response => {
          if (!response.ok) throw new Error('Shore recording unavailable');
          return response.arrayBuffer();
        }).then(bytes => context.decodeAudioData(bytes)).catch(() => {
          buffers.delete(name);
          return null;
        });
      buffers.set(name, job);
    }
    return buffers.get(name);
  }

  function release(deck) {
    // Only stop after reaching silence (or during an immediate lifecycle
    // pause). Do not schedule an irrevocable stop on a reversible fade.
    try { deck.source.stop(); } catch { /* Already ended. */ }
    deck.source.disconnect();
    deck.level.disconnect();
    decks.delete(deck.id);
  }

  function sweep(now) {
    if (now < fadeEnd) return;
    for (const deck of decks.values()) {
      if (deck.id !== target) release(deck);
    }
  }

  function begin(name, buffer, now) {
    if (!decks.has(name)) {
      const source = context.createBufferSource();
      const level = context.createGain();
      const envelope = createAmbienceGain(level.gain, 0);
      source.buffer = buffer;
      source.loop = true;
      source.connect(level).connect(bus);
      source.start(now);
      decks.set(name, {id:name, source, level, envelope});
    }
    target = name;
    for (const deck of decks.values()) {
      deck.envelope.fade(deck.id === name ? BED_LEVEL : 0, now);
    }
    // Crossfade the initial synthesized fallback down to its established
    // under-bed fill; the ongoing wind/water modulation is a separate gain.
    fallback?.fade(SYNTH_FILL, now);
    fadeEnd = now + AMBIENCE_FADE_SECONDS;
    ready = null;
  }

  // The game already updates audio every frame. Retire by audio time rather
  // than a wall-clock timer that could fire early during an interruption.
  function update() {
    if (!active()) return;
    const now = context.currentTime;
    sweep(now);
    if (!wanted || wanted === target) return;
    if (decks.has(wanted)) begin(wanted, null, now);
    else if (ready?.id === wanted && decks.size < 2) begin(wanted, ready.buffer, now);
  }

  async function select(name) {
    if (!active() || !BED_IDS.has(name)) return;
    if (wanted === name) { update(); return; }
    wanted = name;
    ready = null;
    const request = ++revision;
    sweep(context.currentTime);
    if (decks.has(name)) { update(); return; }
    if (Date.now() < (retryAt.get(name) || 0)) { wanted = null; return; }
    const buffer = await load(name);
    if (disposed || revision !== request || wanted !== name) return;
    // Visibility and actual context state can change before a decode settles.
    if (!active()) { wanted = null; return; }
    if (!buffer) {
      wanted = null;
      retryAt.set(name, Date.now() + 4000);
      return;
    }
    ready = {id:name, buffer};
    update();
  }

  function pause() {
    ++revision;
    wanted = target = ready = null;
    fadeEnd = 0;
    for (const deck of decks.values()) release(deck);
    if (context.state !== 'closed') fallback?.reset(1, context.currentTime);
  }
  return {select, update, pause, get playing() { return decks.size > 0; }, dispose() {
    disposed = true;
    pause();
    buffers.clear();
    retryAt.clear();
  }};
}
