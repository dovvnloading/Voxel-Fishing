// No console.error allowlist: the live check is stricter than scenic review.
// Some drivers report shader/program failures as warnings instead of errors.
export function isFatalConsoleMessage(type,text){
  return type==='error'||/\bCONTEXT_LOST_WEBGL\b/i.test(text)
    ||/\b(?:COMPILE_STATUS|LINK_STATUS|VALIDATE_STATUS)\s*[:=]?\s*false\b/i.test(text)
    ||/\b(?:shader|program|(?:gl)?compileShader|(?:gl)?linkProgram)\b[^\n]*\b(?:error|failed|failure|invalid|not (?:compiled|linked|valid))\b/i.test(text)
    ||/\b(?:error|failed|failure|invalid|(?:GL_)?INVALID_(?:OPERATION|VALUE|ENUM))\b[^\n]*\b(?:shader|program|(?:gl)?compileShader|(?:gl)?linkProgram)\b/i.test(text);
}
