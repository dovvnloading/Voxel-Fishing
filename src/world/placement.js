import * as THREE from 'three';
import { anchored, PAD } from './motion.js';
import { emitBroadleaf, RIDGES, ridgeHeight } from '../landscape.js';
import { createConiferForest } from '../forest.js';
import { rand, noise, CELL } from './terrain.js';
import { tagShadowBoxes } from './shadow-casters.js';
import { buildPinehavenRootSites, buildPinehavenRootParts, emitPinehavenParts } from './pinehaven.js';

export function placeForest(group,surfaces,box,farKeys,groundHeight,land,bankStep) {
  const forest=createConiferForest(group,surfaces),pineRoots=[];

  // Forest composition: irregular glades, mature stands, smaller recruits,
  // and broadleaf accents along the shoreline. Keep the playable docks and
  // near-camera sightlines clear, and retain the existing land/collision map.
  const groundBox=tagShadowBoxes(box,'ground');
  for (const { x, z, h, nearWater } of land) {
    const r = rand(x, z, 122);
    const cabinClearing = Math.abs(x+34)<9 && Math.abs(z+1)<10 ||
      (x>-34&&x<5&&z>-10&&z<26);
    const dockClearing = Math.abs(x + 8) < 7 && z < 38 && z > 16;
    const viewClearing = z > 27 && x > -12 && x < 50;
    const cameraClearing = Math.hypot(x - 71, z - 12) < 11 || Math.hypot(x + 7, z - 26) < 8;
    const coveClearing=x<45&&x>35&&z>-40&&z<-28;
    if (coveClearing || cabinClearing || dockClearing || viewClearing || cameraClearing || h > 27 || z > 57) continue;
    const distant = z < -82 || Math.abs(x) > 96;
    const grove = noise(x * .039 + 8, z * .039 - 11);
    const stand = THREE.MathUtils.smoothstep(grove,.27,.73);
    const age = noise(x * .054 - 7, z * .054 + 16);
    const chance = nearWater ? .08 + stand * .46 : .14 + stand * .62;
    if (r > 1 - chance) {
      const ox = x + (rand(x, z, 34) - .5) * 3.38;
      const oz = z + (rand(x, z, 35) - .5) * 3.38;
      // Check the jittered trunk too. A low fir bough can otherwise grow
      // straight over the angler's head at the Moonfall landing.
      if(Math.hypot(ox-36,oz+40)<3.5)continue;
      // Ground each displaced trunk on the actual rendered bank cell.
      const cellX = -124 + Math.round((ox+124)/bankStep)*bankStep;
      const cellZ = -112 + Math.round((oz+112)/bankStep)*bankStep;
      const floor = groundHeight(cellX,cellZ);
      if(floor<0)continue;
      const rootY = floor+.28;
      let scale = .51 + rand(x,z,75)*.42 + age*.43 + stand*.22;
      if (rand(x,z,195)>.90 && age>.48) scale*=1.22;
      const broadleaf = nearWater && r > .86 && z > -55 ||
        h < 14 && z > -74 && rand(x, z, 194) > .90;
      const treeBox=tagShadowBoxes(box,'tree',{x:ox,z:oz});
      const emit=distant?(key,...args)=>treeBox(farKeys[key]||key,...args):treeBox;
      if (broadleaf) {
        emitBroadleaf(emit,rand,ox,rootY,oz,scale);
      }
      else {
        const habitat=noise(ox*.039-34,oz*.039+19);
        const height=forest.plant(ox,rootY,oz,scale,salt=>rand(ox,oz,salt),distant,habitat);
        emit('bark',ox,rootY+height*.14,oz,.36*scale,height*.28,.36*scale,.88);
        if(!distant)pineRoots.push({x:ox,y:rootY,z:oz});
      }
    }
    if (nearWater && r < .62) {
      for (let j = 0; j < 4; j++) {
        const ox = x + (rand(x, z, j + 101) - .5) * 3;
        const oz = z + (rand(x, z, j + 120) - .5) * 3;
        const ht = .45 + rand(x, z, j + 141) * .9;
        const stem=anchored(groundBox,ox,h,oz,-ht);
        stem('reed', ox, h + ht * .5, oz, .09, ht, .12, .88 + r * .2);
        if (j === 0) stem('bark', ox, h + ht, oz, .14, .28, .17, 1.1);
      }
    }
  }

  const rootSites=buildPinehavenRootSites(pineRoots);
  emitPinehavenParts(groundBox,buildPinehavenRootParts(rootSites,groundHeight,bankStep));

  // Carry the forest up the lower shoulders. These smaller distant trees
  // follow the mountain surface beyond the boundary of the lake bank.
  const foothill=RIDGES[2];
  for(let x=-242;x<242;x+=5.6){
    for(let z=-189;z<-68;z+=5.6){
      const px=x+(rand(x,z,471)-.5)*4.9, pz=z+(rand(x,z,472)-.5)*4.9;
      if(Math.abs(px)<125 && pz>-113)continue;
      const elevation=ridgeHeight(foothill,px,pz);
      if(elevation<5)continue;
      const stand=noise(px*.042+8,pz*.042-11);
      const sheltered=THREE.MathUtils.smoothstep(stand,.31,.71);
      const treeline=1-THREE.MathUtils.smoothstep(elevation,17,28);
      if(rand(x,z,473)>sheltered*treeline*.83)continue;
      const size=.33+stand*.18+rand(x,z,474)*.19;
      forest.plant(px,elevation-1.0,pz,size,salt=>rand(px,pz,salt),true,
        noise(px*.039-34,pz*.039+19));
    }
  }
  forest.finalize();
  return forest;
}

export function placeLowVegetation(box,groundHeight) {
  box=tagShadowBoxes(box,'ground');
  // Low shrubs, meadow flowers, and reeds add detail at human scale.
  for (let i = 0; i < 110; i++) {
    const x = -45 + rand(i, 11) * 90;
    const z = 25 + rand(i, 12) * 17;
    const h = groundHeight(x, z);
    if (h < 0 || (Math.abs(x + 8) < 4 && z < 35) || (Math.abs(x + 20) < 7 && Math.abs(z - 22) < 6)) continue;
    const tall = .2 + rand(i, 13) * .5;
    const stem=anchored(box,x,h+.25,z,-tall);
    stem('grassLight', x, h + .25 + tall / 2, z, .08, tall, .09, .95);
    stem(i % 4 ? 'flower' : 'petal', x, h + .25 + tall, z, .22, .12, .22, .95 + rand(i, 14) * .1);
    if (i % 6 === 0) {
      box('leaf', x, h + .6, z, 1.5, .9, 1.35, .83 + rand(i, 15) * .2);
      box('leafLight', x + .2, h + .98, z - .1, .9, .4, .9, .95);
    }
  }
  for (let i = 0; i < 22; i++) {
    const x = -19 + rand(i, 71) * 9, z = 10 + rand(i, 72) * 12;
    if (groundHeight(x, z) > 0) continue;
    const pad=anchored(box,x,0,z,PAD);
    pad('lily', x, .045 + i * .001, z, .45 + rand(i, 76) * .35, .035, .43 + rand(i, 77) * .3, .88 + rand(i, 78) * .2, rand(i, 80) * .5);
    if (i % 5 === 0) pad('petal', x + .05, .12, z, .17, .12, .17, 1.1);
  }
  for (let i = 0; i < 92; i++) {
    const x = -33 + rand(i, 303) * 34, z = 14 + rand(i, 307) * 21;
    if ((Math.abs(x + 20) < 6 && Math.abs(z - 22) < 5.6) || (Math.abs(x + 8) < 2.8 && z < 32)) continue;
    const hx = -124 + Math.round((x + 124) / CELL) * CELL;
    const hz = -112 + Math.round((z + 112) / CELL) * CELL;
    const h = groundHeight(hx, hz);
    if (h < 0) continue;
    const height = .24 + rand(i, 311) * .38;
    box('grassLight', x, h + .32 + height / 2, z, .075, height, .11, .95);
    box('grass', x + .11, h + .31 + height * .37, z + .05, .09, height * .74, .065, 1.04);
    box('grassLight', x - .12, h + .31 + height * .3, z - .03, .075, height * .6, .085, 1.05);
    if (i % 3 === 0) {
      box(i % 2 ? 'petal' : 'flower', x, h + .34 + height, z, .23, .09, .23, 1.02);
      box('flower', x, h + .4 + height, z, .08, .05, .08, 1.1);
    }
  }
}
