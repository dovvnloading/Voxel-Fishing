import { isDeferredArt } from '../../src/asset-url.js';

// Chromium reports failed image requests as console errors even when the
// application handles the image's error event. Only its native resource
// diagnostic for a deferred plate in this build is recoverable. Never exempt
// application console.error calls, missing core art, JS chunks or shaders.
function isDeferredArtNetworkError(text,sourceUrl,documentUrl){
  if(!/^Failed to load resource: (?:net::ERR_[A-Z0-9_]+|the server responded with a status of [45]\d\d(?: \([^)]*\))?)$/.test(text))return false;
  try{
    const base=new URL('.',documentUrl),resource=new URL(sourceUrl);
    if(resource.origin!==base.origin||!resource.pathname.startsWith(base.pathname))return false;
    const match=/^public-[a-f0-9]{16}\/art\/([a-z-]+)\/([a-z0-9-]+)\.webp$/.exec(resource.pathname.slice(base.pathname.length));
    return !!match&&isDeferredArt(match[1],match[2]);
  }catch{return false;}
}

// Some drivers report shader/program failures as warnings instead of errors.
export function isFatalConsoleMessage(type,text,{sourceUrl,documentUrl}={}){
  if(type==='error'&&isDeferredArtNetworkError(text,sourceUrl,documentUrl))return false;
  return type==='error'||/\bCONTEXT_LOST_WEBGL\b/i.test(text)
    ||/\b(?:COMPILE_STATUS|LINK_STATUS|VALIDATE_STATUS)\s*[:=]?\s*false\b/i.test(text)
    ||/\b(?:shader|program|(?:gl)?compileShader|(?:gl)?linkProgram)\b[^\n]*\b(?:error|failed|failure|invalid|not (?:compiled|linked|valid))\b/i.test(text)
    ||/\b(?:error|failed|failure|invalid|(?:GL_)?INVALID_(?:OPERATION|VALUE|ENUM))\b[^\n]*\b(?:shader|program|(?:gl)?compileShader|(?:gl)?linkProgram)\b/i.test(text);
}
