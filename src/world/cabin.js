import * as THREE from 'three';
import { tagShadowBoxes } from './shadow-casters.js';

// Snow bridges the risers of the stepped slate roof. A short skirt keeps
// a visible lip at the eaves and gable ends when viewed from the pier.
function createRoofSnow(material) {
  const positions = [], uv = [], indices = [];
  const columns = 24, rows = 18;
  function vertex(x, y, z) {
    positions.push(x, y, z);
    uv.push(x * .32, z * .32);
    return positions.length / 3 - 1;
  }
  function lip(a, b) {
    const below = i => vertex(positions[3*i], positions[3*i+1]-.21, positions[3*i+2]);
    const lowA = below(a), lowB = below(b);
    indices.push(a,lowA,b, b,lowA,lowB);
  }
  for (let iz = 0; iz <= rows; iz++) {
    const z = (iz / rows - .5) * 9.92;
    for (let ix = 0; ix <= columns; ix++) {
      const x = (ix / columns - .5) * 11.58;
      const pitch = Math.max(0, Math.abs(x) - 1.58) * .63;
      const drift = .046 * Math.sin(z * 1.04 + x * .3) + .032 * Math.cos(x * 1.36 - z * .66);
      vertex(x, 8.41 - pitch + drift, z);
    }
  }
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < columns; ix++) {
      const a = iz * (columns + 1) + ix, b = a + columns + 1;
      indices.push(a,b,b+1, a,b+1,a+1);
      if (ix === 0) lip(a,b);
      if (ix === columns - 1) lip(b+1,a+1);
      if (iz === 0) lip(a+1,a);
      if (iz === rows - 1) lip(b,b+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Wind-packed cabin roof';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function buildCabin(group,box,groundHeight,surfaces,lantern) {
  box=tagShadowBoxes(box,'cabin');
  // The cabin shares the same timber and palette as the docks.
  const cabinX = -20, cabinZ = 22, cabinY = groundHeight(cabinX, cabinZ) + .3;
  box('stoneDark', cabinX, cabinY + .15, cabinZ, 9.8, .7, 8.4);
  box('woodDark', cabinX, cabinY + 2.9, cabinZ, 8.6, 5.4, 7.5);
  for (let i = 0; i < 10; i++) {
    const mat = i % 3 === 0 ? 'woodLight' : 'wood';
    box(mat, cabinX, cabinY + .65 + i * .48, cabinZ - 3.77, 8.8 + (i % 2) * .3, .43, .35, .92);
    box(mat, cabinX, cabinY + .65 + i * .48, cabinZ + 3.77, 8.8 + (i % 2) * .3, .43, .35, .93);
    box(mat, cabinX - 4.35, cabinY + .65 + i * .48, cabinZ, .36, .43, 7.7 + (i % 2) * .25, .86);
    box(mat, cabinX + 4.35, cabinY + .65 + i * .48, cabinZ, .36, .43, 7.7 + (i % 2) * .25, .9);
  }
  for (let i = 0; i < 6; i++) {
    box('roof', cabinX, cabinY + 5.25 + i * .52, cabinZ, 11.3 - i * 1.65, .57, 9.7, .94 + i * .015);
  }
  const roofSnow = createRoofSnow(new THREE.MeshLambertMaterial({
    color: surfaces.snow ? '#ffffff' : '#e4eaf0', map: surfaces.snow || null
  }));
  roofSnow.position.set(cabinX,cabinY,cabinZ);
  group.add(roofSnow);
  const front = cabinZ - 4;
  box('woodDark', cabinX, cabinY + 1.8, front - .04, 1.55, 3.3, .14);
  box('woodLight', cabinX + .48, cabinY + 1.75, front - .14, .09, .12, .1);
  for (const side of [-1, 1]) {
    const wx = cabinX + side * 2.8;
    box('woodDark', wx, cabinY + 2.7, front - .05, 1.85, 2.15, .2);
    box('window', wx, cabinY + 2.7, front - .17, 1.48, 1.8, .08);
    box('woodDark', wx, cabinY + 2.7, front - .24, .1, 1.88, .1);
    box('woodDark', wx, cabinY + 2.7, front - .24, 1.55, .11, .1);
    box('woodLight', wx, cabinY + 1.68, front - .2, 2.05, .18, .45);
    box('leaf', wx, cabinY + 1.88, front - .27, 1.8, .24, .42);
    for (let j = 0; j < 4; j++) box('petal', wx - .6 + j * .4, cabinY + 2.05, front - .29, .18, .13, .22);
  }
  // Cross-framed windows on the camera-facing walls keep the cottage inviting.
  for (const side of [-1, 1]) {
    const wx = cabinX + side * 2.45, wz = cabinZ + 4;
    box('woodDark', wx, cabinY + 2.7, wz + .05, 1.98, 2.16, .2);
    box('window', wx, cabinY + 2.7, wz + .17, 1.57, 1.8, .08);
    box('woodDark', wx, cabinY + 2.7, wz + .24, .105, 1.88, .1);
    box('woodDark', wx, cabinY + 2.7, wz + .24, 1.65, .115, .1);
    box('woodLight', wx, cabinY + 1.65, wz + .18, 2.13, .18, .42);
    box('woodDark', wx - 1.14, cabinY + 2.7, wz + .03, .29, 1.97, .14);
    box('woodDark', wx + 1.14, cabinY + 2.7, wz + .03, .29, 1.97, .14);
  }
  for (const side of [-1, 1]) {
    const wx = cabinX + 4.55, wz = cabinZ + side * 1.95;
    box('woodDark', wx, cabinY + 2.7, wz, .2, 2.12, 1.8);
    box('window', wx + .12, cabinY + 2.7, wz, .08, 1.76, 1.43);
    box('woodDark', wx + .19, cabinY + 2.7, wz, .1, 1.86, .105);
    box('woodDark', wx + .19, cabinY + 2.7, wz, .1, .115, 1.52);
    box('woodLight', wx + .14, cabinY + 1.66, wz, .43, .18, 1.98);
  }
  const cabinGlow = new THREE.PointLight('#ffbd73', 5, 13, 2);
  cabinGlow.position.set(cabinX + 3.5, cabinY + 2.8, cabinZ + 4.6);
  group.add(cabinGlow);
  for (let i = 0; i < 7; i++) box('woodLight', cabinX - 4.4 + i * 1.46, cabinY + .55, front - 1.05, 1.39, .25, 2.3, .93 + i * .015);
  for (let i = 0; i < 3; i++) box('wood', cabinX, cabinY + .25 - i * .22, front - 2.35 - i * .4, 2.2, .25, .7);
  box('stoneDark', cabinX + 2.7, cabinY + 8.4, cabinZ + 1.9, 1.22, 3.1, 1.15);
  box('stone', cabinX + 2.7, cabinY + 10.02, cabinZ + 1.9, 1.5, .25, 1.4);
  lantern(cabinX - 1.2, cabinY + 2.9, front - .4, false);
  return { cabinX, cabinY, cabinZ, roofSnow, cabinGlow };
}
