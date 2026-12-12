import bank from './foley-cues.json' with {type:'json'};
import { publicAssetUrl } from './asset-url.js';

// The near-field effects share one local mono bank. Offsets are at source sample
// rate even when the device resamples its AudioBuffer to 44.1 or 48 kHz.
export function createFoley() {
  let bytes, decoded, buffer, context;
  let retryAfter = 0;
  const lastTake = new Map();
  const active = new Set();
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
  function play(name, bus, level, pan, rate=1) {
    const takes=Object.hasOwn(bank.cues,name)?bank.cues[name]:null;
    if (!buffer || !bus || !Array.isArray(takes) || !takes.length) return false;
    const previous=lastTake.get(name);
    const pick=previous===undefined ? Math.floor(Math.random()*takes.length)
      : (previous+1+Math.floor(Math.random()*Math.max(1,takes.length-1)))%takes.length;
    const [start,count]=takes[pick]??[];
    // A missing or truncated take must not start an unrelated bank slice.
    if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<=0||
      (Number.isFinite(buffer.duration)&&(start+count)/bank.rate>buffer.duration))return false;
    lastTake.set(name,pick);
    const source=context.createBufferSource();
    const volume=context.createGain(),position=context.createStereoPanner();
    source.buffer=buffer;source.playbackRate.value=rate;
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
    return true;
  }
  function stopAll() { for (const stop of active) stop(); }
  return {preload,prepare,play,stopAll};
}
