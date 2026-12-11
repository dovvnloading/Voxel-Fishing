import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFatalConsoleMessage } from '../scripts/review/live-smoke-helpers.mjs';

test('live smoke rejects every console error, even unrelated to rendering',()=>{
  for(const message of ['Failed to load resource: 404','Uncaught TypeError','', 'Stillwater could not initialize']){
    assert.equal(isFatalConsoleMessage('error',message),true,message);
  }
});

test('shader compilation/link failures are fatal even at warning or log level',()=>{
  for(const message of [
    'THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false',
    'WebGL: shader compilation failed',
    'ERROR: program link failed',
    'WebGL: INVALID_OPERATION: useProgram: program not valid',
    'WebGL: INVALID_OPERATION: getUniformLocation: program not linked',
    'GL_INVALID_OPERATION: glLinkProgram: invalid program',
    'LINK_STATUS: false',
    'COMPILE_STATUS = false',
    'WebGL: CONTEXT_LOST_WEBGL',
    'WebGL: INVALID_OPERATION: glCompileShader: invalid operation',
    'Failed to compile vertex shader',
  ]){
    for(const type of ['warning','log'])assert.equal(isFatalConsoleMessage(type,message),true,message);
  }
});

test('ordinary review diagnostics and software-rendering warnings are not errors',()=>{
  for(const message of [
    'Stillwater performance {"frames":3}',
    'Shader compilation complete',
    'LINK_STATUS: true',
    'Automatic fallback to software WebGL has been deprecated',
    'Autoplay is only allowed when approved by the user',
  ]){
    for(const type of ['warning','info','log'])assert.equal(isFatalConsoleMessage(type,message),false,message);
  }
});
