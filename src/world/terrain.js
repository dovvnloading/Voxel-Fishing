import * as THREE from 'three';
import { createBankMesh } from '../bank.js';
import { registerShadowBoxes, tagShadowBoxes } from './shadow-casters.js';
import { createWillowReeds } from './willow-reeds.js';
import { buildPinehavenRockSites, buildPinehavenRockParts, emitPinehavenParts } from './pinehaven.js';

export const rand = (x, z = 0, salt = 0) => {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
};
const smooth = (x) => x * x * (3 - 2 * x);
export const noise = (x, z) => {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(rand(ix, iz), rand(ix + 1, iz), fx),
    THREE.MathUtils.lerp(rand(ix, iz + 1), rand(ix + 1, iz + 1), fx), fz);
};

export const CELL = 3.6;

export function buildTerrain(group,box,surfaces,initialSeason,waterline,breeze) {
  registerShadowBoxes(group,box);
  box=tagShadowBoxes(box,'rock');
  // A gently scalloped basin, a wooded headland, and a tiny outlying island.
  function groundHeight(x, z) {
    const basin = Math.sqrt((x / 76) ** 2 + ((z + 29) / 58) ** 2);
    const ripple = (noise(x * 0.036, z * 0.036) - 0.5) * 0.15 + Math.sin(x * 0.09) * 0.018;
    const outcrop=noise(x*.077+11,z*.089-8);
    const edge=basin+ripple-1+(outcrop-.5)*.028;
    let h = edge>0 ? .16+edge*18 + outcrop*(.45+1.8*noise(x*.061,z*.061)) : -4;
    // Reliable footings for the home pier and cabin.
    if (z > 28 + Math.sin(x * 0.075) * 2 && Math.abs(x) < 34) {
      h = Math.max(h, 1.2 + (z - 28) * 0.12 + noise(x * .06, z * .06) * 1.3);
    }
    // A low natural promontory keeps the cottage in the foreground composition.
    const cottageBank = Math.sqrt(((x + 22) / 13) ** 2 + ((z - 27) / 12) ** 2);
    if (cottageBank < 1) h = Math.max(h, 1.1 + (1 - cottageBank) * 1.8);
    if (Math.abs(x + 20) < 6 && Math.abs(z - 22) < 5) h = Math.max(h, 2.1);
    // A wooded spit running from the home shore to the log cabin. Include
    // the two near rock ledges in the same height field used to validate aim.
    const spit=Math.hypot((x+35-(z+1)*.66)/10.4,(z+1)/13);
    const wooded=Math.hypot((x+24-(z-13)*.73)/9,(z-13)/11);
    const margin=Math.min(spit,wooded)+(outcrop-.48)*.19;
    if(margin<1)h=Math.max(h,.28+(1-margin)*2.73+outcrop*.6);
    if(Math.abs(x+34)<5.45&&Math.abs(z+1)<4.94)h=2.12;
    const ledge=Math.min(Math.hypot((x-.7-(z-7)*.28)/1.62,(z-7)/2.93),
      Math.hypot((x+5.04)/1.28,(z-14)/1.94));
    if(ledge<1)h=Math.max(h,.18+(1-ledge)*.74);
    const inlet=(outcrop-.5)*.31+(noise(x*.24+3,z*.27)-.5)*.105;
    const headland = Math.hypot((x+67)/18,(z+23)/13) + inlet;
    if (headland < 1) h = Math.max(h, .48+(1-headland)*3.7+outcrop*1.36);
    const island = Math.hypot((x-46+(z+44)*.40)/10.4,(z+44)/9.4) + inlet;
    if (island < 1) {
      // A weathered spine and two low shelves run across the island.
      // The lee beach recedes to the water while the upwind ledge stays high.
      const spine=Math.max(0,1-Math.abs(z+44-(x-46)*.28)/4.6);
      h=Math.max(h,.22+outcrop*1.2+(1-island)*(2.25+spine*2.25));
    }
    const rockyIsle = Math.hypot((x+29-(z+57)*.3)/8.2,(z+57)/6.5) + inlet;
    if (rockyIsle < 1) h = Math.max(h,.38+(1-rockyIsle)*2.75+outcrop*1.25);
    if(h<0)return h;
    // Fine shelves expose the rock with irregular breaks around each headland.
    const eroded=(noise(x*.23,z*.23)-.5)*.74+(noise(x*.65,z*.65)-.5)*.245;
    return Math.max(.10,Math.round((h+eroded)/.25)*.25);
  }

  // Keep both passes of scattered rock out of the authored beds. Even a
  // low stone here can cut a moving reed in half when seen from the pier.
  const reserved=(x,z)=>Math.abs(x+5.04)<2.1&&Math.abs(z-13.7)<3||
    x>-2.7&&x<2.85&&Math.abs(z-7.51)<3.2;
  const land = [];
  for (let x = -124; x <= 124; x += CELL) {
    for (let z = -112; z <= 74; z += CELL) {
      const h = groundHeight(x, z);
      if (h < 0) continue;
      const n = rand(x, z, 3);
      const nearWater = [groundHeight(x + CELL, z), groundHeight(x - CELL, z), groundHeight(x, z + CELL), groundHeight(x, z - CELL)].some(a => a < 0);
      const grove=noise(x*.032+8,z*.032-11);
      land.push({ x, z, h, nearWater,tint:.82+grove*.22+n*.055 });
      if (nearWater && n > 0.17) {
        for (let k = 0; k < 2; k++) {
          const ox = x + (rand(x, z, k + 10) - .5) * 4;
          const oz = z + (rand(x, z, k + 18) - .5) * 4;
          if(reserved(ox,oz))continue;
          const size = 0.6 + rand(x, z, k + 22) * 1.6;
          box(k ? 'stoneDark' : 'stone', ox, size * .34 - .1, oz, size, size * .8, size * .85, .85 + n * .25, n * .3);
        }
      }
    }
  }

  const bankStep=CELL/3,bankCells=[];
  for(let x=-124;x<=124;x+=bankStep)for(let z=-112;z<=74;z+=bankStep){
    const h=groundHeight(x,z);
    if(h>=0)bankCells.push({x,z,h,tint:.83+noise(x*.11,z*.11)*.26});
  }
  // Fractured stones bridge the waterline and root zone. Place several
  // sizes on each exposed outcrop and leave low reed beds open.
  for(const {x,z,h} of bankCells){
    if(h>7.5)continue;
    const outcrop=noise(x*.10-5,z*.10+7);
    if(rand(x,z,421)>(outcrop*.71+.04))continue;
    const dx=groundHeight(x-bankStep,z)-groundHeight(x+bankStep,z);
    const dz=groundHeight(x,z-bankStep)-groundHeight(x,z+bankStep);
    const drop=Math.hypot(dx,dz);
    if(drop<.68)continue;
    const ledge=drop>3;
    const pieces=ledge?4:1;
    for(let i=0;i<pieces;i++){
      const width=(.28+rand(x+i,z,422)*.79)*(ledge?1.5:.9);
      const offset=ledge?.55+i*.22:.38;
      const px=x+dx/drop*offset+(rand(x+i,z,423)-.5)*.78;
      const pz=z+dz/drop*offset+(rand(x+i,z,424)-.5)*.78;
      if(reserved(px,pz))continue;
      const base=h+.30-(ledge?i*.24+.23:.14);
      box(i%3?'stone':'stoneDark',px,base,pz,width*(1.1+outcrop*.8),width*(.32+outcrop*.27),width,
        .90+rand(x+i,z,426)*.32,rand(x,z+i,425)*2.2);
    }
  }
  const pinehaven=buildPinehavenRockSites(bankCells,bankStep);
  emitPinehavenParts(box,buildPinehavenRockParts(pinehaven,groundHeight));
  const bank=createBankMesh(group,bankCells,bankStep,-124,-112,surfaces,initialSeason,waterline);
  const willow=createWillowReeds(group,bankCells,bankStep,-124,-112,groundHeight,initialSeason,breeze);
  // The bank is already part of the world's seasonal lifecycle. Compose the
  // local shoreline controller here, without changing world.js or bank.js.
  return { groundHeight, land, bankCells, bankStep, bank:{
    ...bank,setSeason(season){bank.setSeason(season);willow.setSeason(season);}
  } };
}

export function buildRockPoint(box) {
  box=tagShadowBoxes(box,'rock');
  // A quiet broken-rock point and spruce island beyond the first fishing spot.
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996;
    const d = 2 + rand(i, 3) * 6;
    const x = -28 + Math.cos(a) * d, z = -57 + Math.sin(a) * d * .7;
    const size = 1.1 + rand(i, 5) * 2.2;
    box(i % 3 ? 'stone' : 'stoneDark', x, size * .35, z, size, size, size * .9, .91 + rand(i, 9) * .2);
  }
}
