import { Scene } from 'three';
import { mkdirSync,writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildWorld,prepareWorldGeometry } from '../src/world.js';
import { lightingAt } from '../src/atmosphere.js';
import { fields,hours,fieldBytes } from '../src/light-field.js';
import { makeVolume,voxelize,illuminate } from './light-volume.mjs';

const world=buildWorld(new Scene(),{},prepareWorldGeometry());
const directions=hours.map(hour=>{
  const v=lightingAt(hour).sunDirection;
  v.y=Math.max(.34,v.y);
  return v.normalize();
});
const chunks=[];
let outer;
for(const field of fields){
  console.time(field.name);
  const grid=makeVolume(field);
  voxelize(grid,world.group);
  const lamps=world.lanternPositions.filter(p=>grid.box.containsPoint(p));
  const bytes=illuminate(grid,directions,lamps,outer);
  if(bytes.length!==fieldBytes(field))throw Error('Invalid light volume');
  chunks.push(bytes);
  outer??=grid;
  console.timeEnd(field.name);
}
const packed=gzipSync(Buffer.concat(chunks),{level:6});
mkdirSync('public/lighting',{recursive:true});
writeFileSync('public/lighting/lake.bin',packed);
console.log('Packed lake lighting:',packed.length,'bytes');
