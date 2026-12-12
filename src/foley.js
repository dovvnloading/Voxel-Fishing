import bank from './foley-cues.json' with {type:'json'};
import { publicAssetUrl } from './asset-url.js';
import { createSeededRandom } from './review-seed.js';

const PITCH_VARIATION = .025;

// The near-field effects share one local mono bank. Offsets are at source sample
// rate even when the device resamples its AudioBuffer to 44.1 or 48 kHz.
export function createFoley({seed = 0x464f4c59} = {}) {
  let bytes, decoded, buffer, context;
  let retryAfter = 0;
  // Own audio-only state: neither take selection nor pitch draws from gameplay.
  const random = createSeededRandom(seed);
  const rotations = new Map();
  const active = new Set();
  function selectTake(name, length) {
    let rotation=rotations.get(name);
    if(!rotation) {
      rotation={remaining:[],previous:-1};
      rotations.set(name,rotation);
    }
    // Draw without replacement. At a bag boundary exclude the last played
    // take; also recover if a failed slice left only that take in the bag.
    let {remaining,previous}=rotation;
    if(!remaining.length || (length>1 && remaining.length===1 && remaining[0]===previous)) {
      remaining=rotation.remaining=Array.from({length},(_,i)=>i);
    }
    const excluded=length>1?remaining.indexOf(previous):-1;
    let slot=Math.floor(random()*(remaining.length-(excluded>=0?1:0)));
    if(excluded>=0 && slot>=excluded)slot++;
    return remaining.splice(slot,1)[0];
  }
  function preload() {
    if(Date.now()<retryAfter)return Promise.resolve(null);
    if(!bytes) {
      bytes=fetch(publicAssetUrl('wav','audio','lake-foley'))
        .then(response=>{
          if(!response.ok)throw new Error('Foley bank unavailable');
          return response.arrayBuffer();
        }).catch(()=>{
          bytes=null;retryAfter=Date.now()+4000;
          return null;
        });
    }
    return bytes;
  }
  function prepare(audio) {
    if(context!==audio) { stopAll();context=audio;decoded=null;buffer=null; }
    if(Date.now()<retryAfter)return Promise.resolve(false);
    if(!decoded) {
      decoded=preload().then(raw=>raw && audio.decodeAudioData(raw.slice(0)))
        .catch(()=>{
          if(context===audio){bytes=null;retryAfter=Date.now()+4000;}
          return null;
        }).then(value=>{
          if(context===audio){
            buffer=value;
            if(!value)decoded=null;
          }
          return Boolean(value);
        });
    }
    return decoded;
  }
  function play(name, bus, level, pan, rate=1, minRate=0, maxRate=Infinity) {
    const takes=Object.hasOwn(bank.cues,name)?bank.cues[name]:null;
    if (!buffer || !bus || !Array.isArray(takes) || !takes.length) return false;
    const pick=selectTake(name,takes.length);
    const [start,count]=takes[pick]??[];
    // A missing or truncated take must not start an unrelated bank slice.
    if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<=0||
      (Number.isFinite(buffer.duration)&&(start+count)/bank.rate>buffer.duration))return false;
    const source=context.createBufferSource();
    const volume=context.createGain(),position=context.createStereoPanner();
    // Vary around the caller's nominal rate, respecting any cue-specific
    // limits (notably the reel's crank-speed range).
    const low=Math.max(minRate,rate*(1-PITCH_VARIATION));
    const high=Math.min(maxRate,rate*(1+PITCH_VARIATION));
    source.buffer=buffer;source.playbackRate.value=low+(high-low)*random();
    volume.gain.value=level;position.pan.value=Math.max(-1,Math.min(1,pan));
    source.connect(volume).connect(position).connect(bus);
    const release=()=>{
      active.delete(stop);
      source.onended=null;
      source.disconnect();volume.disconnect();position.disconnect();
    };
    const stop=()=>{
      try {source.stop();} catch { /* Already ended. */ }
      release();
    };
    active.add(stop);
    source.onended=release;
    source.start(context.currentTime,start/bank.rate,count/bank.rate);
    rotations.get(name).previous=pick;
    return true;
  }
  function stopAll() { for (const stop of active) stop(); }
  return {preload,prepare,play,stopAll};
}
