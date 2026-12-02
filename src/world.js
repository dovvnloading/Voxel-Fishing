import * as THREE from 'three';

// The lake is deliberately built as a place, rather than a floating diorama.
// All of the little blocks below share a small set of instanced draw calls.
export function buildWorld(scene) {
  const group = new THREE.Group();
  group.name = 'Stillwater landscape';
  scene.add(group);

  const rand = (x, z = 0, salt = 0) => {
    const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const smooth = (x) => x * x * (3 - 2 * x);
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = smooth(x - ix), fz = smooth(z - iz);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(rand(ix, iz), rand(ix + 1, iz), fx),
      THREE.MathUtils.lerp(rand(ix, iz + 1), rand(ix + 1, iz + 1), fx), fz);
  };
  const materials = {};
  const batches = new Map();
  const makeMat = (key, color, extra = {}) => {
    // Diffuse voxel surfaces use vertex-lit Lambert shading; polished metal keeps PBR.
    const { roughness, metalness, ...diffuseOptions } = extra;
    materials[key] = key === 'metal'
      ? new THREE.MeshStandardMaterial({ color, roughness: roughness ?? 1, metalness: metalness ?? 0, ...diffuseOptions })
      : new THREE.MeshLambertMaterial({ color, ...diffuseOptions });
    batches.set(key, []);
  };
  makeMat('earth', '#786850');
  makeMat('shore', '#a59a78');
  makeMat('grass', '#6c925b');
  makeMat('grassLight', '#8baf70');
  makeMat('moss', '#68877c');
  makeMat('stone', '#8b9896');
  makeMat('stoneDark', '#627879');
  makeMat('mountain', '#6d8791');
  makeMat('mountainLight', '#94a4a7');
  makeMat('distantMountain', '#8eabb6');
  makeMat('snowPeak', '#dce7df');
  makeMat('snow', '#e8ede6');
  makeMat('bark', '#665142');
  makeMat('pine', '#37716a');
  makeMat('pineLight', '#50836a');
  makeMat('pineDark', '#2d605e');
  makeMat('leaf', '#829f54');
  makeMat('leafLight', '#a1b66a');
  makeMat('wood', '#a67a52');
  makeMat('woodLight', '#bf9464');
  makeMat('woodDark', '#6e5544');
  makeMat('roof', '#576d66');
  makeMat('metal', '#344b4c', { roughness: 0.55, metalness: 0.4 });
  makeMat('flower', '#ead8b1');
  makeMat('petal', '#d8aba7');
  makeMat('reed', '#8f9863');
  makeMat('lily', '#5d906f');
  makeMat('window', '#ffbd65', { emissive: '#ffa741', emissiveIntensity: 1.2, roughness: 0.5 });
  makeMat('lantern', '#ffdda0', { emissive: '#ffc36d', emissiveIntensity: 2.2, roughness: 0.4 });

  function box(key, x, y, z, sx, sy, sz, variation = 1, ry = 0) {
    batches.get(key).push({ x, y, z, sx, sy, sz, variation, ry });
  }

  // A gently scalloped basin, a wooded headland, and a tiny outlying island.
  function groundHeight(x, z) {
    const basin = Math.sqrt((x / 76) ** 2 + ((z + 29) / 58) ** 2);
    const ripple = (noise(x * 0.036, z * 0.036) - 0.5) * 0.15 + Math.sin(x * 0.09) * 0.018;
    let h = basin + ripple > 1 ? 1.1 + (basin + ripple - 1) * 18 + noise(x * 0.06, z * 0.06) * 1.6 : -4;
    // Reliable footings for the home pier and cabin.
    if (z > 28 + Math.sin(x * 0.075) * 2 && Math.abs(x) < 34) {
      h = Math.max(h, 1.2 + (z - 28) * 0.12 + noise(x * .06, z * .06) * 1.3);
    }
    // A low natural promontory keeps the cottage in the foreground composition.
    const cottageBank = Math.sqrt(((x + 22) / 13) ** 2 + ((z - 27) / 12) ** 2);
    if (cottageBank < 1) h = Math.max(h, 1.1 + (1 - cottageBank) * 1.8);
    if (Math.abs(x + 20) < 6 && Math.abs(z - 22) < 5) h = Math.max(h, 2.1);
    const headland = Math.sqrt(((x + 67) / 18) ** 2 + ((z + 23) / 13) ** 2);
    if (headland < 1) h = Math.max(h, 1.1 + (1 - headland) * 4.5);
    const island = Math.sqrt(((x - 46) / 10.4) ** 2 + ((z + 44) / 9.4) ** 2);
    if (island < 1) h = Math.max(h, 1 + (1 - island) * 4.2);
    const rockyIsle = Math.sqrt(((x + 29) / 8.2) ** 2 + ((z + 57) / 6.5) ** 2);
    if (rockyIsle < 1) h = Math.max(h, 0.7 + (1 - rockyIsle) * 3.7);
    return h < 0 ? h : Math.max(0.85, Math.floor(h / 0.7) * 0.7);
  }

  const CELL = 3.6;
  const land = [];
  for (let x = -124; x <= 124; x += CELL) {
    for (let z = -112; z <= 74; z += CELL) {
      const h = groundHeight(x, z);
      if (h < 0) continue;
      const n = rand(x, z, 3);
      const nearWater = [groundHeight(x + CELL, z), groundHeight(x - CELL, z), groundHeight(x, z + CELL), groundHeight(x, z - CELL)].some(a => a < 0);
      box(nearWater ? 'shore' : 'earth', x, (h - 2) / 2, z, CELL + 0.01, h + 2, CELL + 0.01, 0.88 + n * 0.22);
      box(n > 0.74 ? 'grassLight' : 'grass', x, h + 0.16, z, CELL + 0.015, 0.32, CELL + 0.015, 0.87 + n * 0.2);
      box('snow', x, h + 0.37, z, CELL + 0.03, 0.14, CELL + 0.03, 0.94 + n * 0.06);
      land.push({ x, z, h, nearWater });
      if (nearWater && n > 0.17) {
        for (let k = 0; k < 2; k++) {
          const ox = x + (rand(x, z, k + 10) - .5) * 4;
          const oz = z + (rand(x, z, k + 18) - .5) * 4;
          const size = 0.6 + rand(x, z, k + 22) * 1.6;
          box(k ? 'stoneDark' : 'stone', ox, size * .34 - .1, oz, size, size * .8, size * .85, .85 + n * .25, n * .3);
        }
      }
    }
  }

  function pine(x, y, z, size = 1, shade = 0) {
    const h = (6.5 + rand(x, z, 70) * 3.2) * size;
    const w = h * .5;
    box('bark', x, y + h * .44, z, .42 * size, h * .88, .42 * size, .83 + rand(x, z) * .25);
    for (let tier = 0; tier < 5; tier++) {
      const f = 1 - tier / 5.3;
      const width = w * f;
      const cy = y + h * (.31 + tier * .145);
      const mat = shade > .7 ? 'pineDark' : (tier % 3 === 0 ? 'pineLight' : 'pine');
      const offset = Math.sin(tier * 1.9 + x) * .16 * size;
      box(mat, x + offset, cy, z, width, .92 * size, width * .7, .88 + rand(x, z, tier) * .22);
      box(mat, x + offset, cy + .19 * size, z, width * .69, .78 * size, width, .9 + rand(z, x, tier) * .2);
      box('snow', x + offset, cy + .53 * size, z, width * .96, .17 * size, width * .69, .96);
      box('snow', x + offset, cy + .67 * size, z, width * .64, .14 * size, width * .97, .98);
    }
    box('pineLight', x, y + h * 1.02, z, .42 * size, .66 * size, .42 * size, .91);
  }

  function deciduous(x, y, z, scale = 1) {
    const trunkH = (3.4 + rand(x, z, 94) * 1.6) * scale;
    box('bark', x, y + trunkH / 2, z, .45 * scale, trunkH, .48 * scale, .98);
    box('bark', x + .7 * scale, y + trunkH * .83, z, 1.55 * scale, .28 * scale, .3 * scale);
    const cells = [[0,0,0,2.8],[-1.25,-.35,.2,2.1],[1.3,.1,-.2,2.4],[.2,.85,-.7,2.1],[.1,.1,1.1,2.1],[-.8,.5,-1.1,1.9]];
    for (let i = 0; i < cells.length; i++) {
      const [ox, oy, oz, width] = cells[i];
      box(i % 2 ? 'leaf' : 'leafLight', x + ox * scale, y + trunkH + oy * scale, z + oz * scale, width * scale, width * .69 * scale, width * .84 * scale, .87 + rand(x, z, i + 33) * .2);
      box('snow', x + ox * scale, y + trunkH + (oy + width * .36) * scale, z + oz * scale, width * .96 * scale, .17 * scale, width * .8 * scale);
    }
  }

  // Sparse at the water's edge; layered and dense in the hills.
  for (const { x, z, h, nearWater } of land) {
    const r = rand(x, z, 122);
    const cabinClearing = Math.abs(x + 20) < 9 && Math.abs(z - 22) < 9;
    const dockClearing = Math.abs(x + 8) < 7 && z < 38 && z > 16;
    const viewClearing = z > 27 && x > -12 && x < 50;
    if (cabinClearing || dockClearing || viewClearing || h > 27 || z > 57) continue;
    const distant = z < -85 || Math.abs(x) > 95;
    if (r > (nearWater ? .67 : distant ? .68 : .51)) {
      const ox = x + (rand(x, z, 34) - .5) * 1.5;
      const oz = z + (rand(x, z, 35) - .5) * 1.5;
      const scale = .7 + rand(x, z, 75) * .55;
      if (nearWater && r > .86 && z > -55) deciduous(ox, h + .2, oz, scale);
      else pine(ox, h + .2, oz, scale, rand(x, z, 47));
    }
    if (nearWater && r < .62) {
      for (let j = 0; j < 4; j++) {
        const ox = x + (rand(x, z, j + 101) - .5) * 3;
        const oz = z + (rand(x, z, j + 120) - .5) * 3;
        const ht = .45 + rand(x, z, j + 141) * .9;
        box('reed', ox, h + ht * .5, oz, .09, ht, .12, .88 + r * .2);
        if (j === 0) box('bark', ox, h + ht, oz, .14, .28, .17, 1.1);
      }
    }
  }

  // Large, stair-stepped peaks: one continuous range with a readable silhouette.
  const peaks = [
    [-130, -140, 38, 62, 55], [-71, -139, 45, 58, 51],
    [-14, -165, 48, 67, 56], [53, -152, 43, 59, 52], [115, -136, 40, 60, 57],
  ];
  for (let x = -192; x <= 192; x += 7.5) {
    for (let z = -200; z <= -94; z += 7.5) {
      let mountainH = 0;
      for (const [px, pz, ph, rx, rz] of peaks) {
        const dist = Math.sqrt(((x - px) / rx) ** 2 + ((z - pz) / rz) ** 2);
        const height = Math.max(0, 1 - dist) ** .92 * ph;
        mountainH = Math.max(mountainH, height);
      }
      mountainH += (noise(x * .07, z * .07) - .5) * 6;
      if (mountainH < 6) continue;
      const h = Math.floor(mountainH / 3.4) * 3.4;
      const lightFace = rand(x, z, 55) > .67;
      box(z < -172 ? 'distantMountain' : (lightFace ? 'mountainLight' : 'mountain'), x, h / 2 - 2, z, 7.52, h + 4, 7.52, .83 + rand(x, z, 30) * .23);
      if (h > 24 + noise(x * .09, z * .09) * 8) {
        box('snowPeak', x, h - 1.8, z, 7.55, 1.3, 7.55, .86 + rand(x, z, 56) * .15);
      }
    }
  }

  // A quiet broken-rock point and spruce island beyond the first fishing spot.
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996;
    const d = 2 + rand(i, 3) * 6;
    const x = -28 + Math.cos(a) * d, z = -57 + Math.sin(a) * d * .7;
    const size = 1.1 + rand(i, 5) * 2.2;
    box(i % 3 ? 'stone' : 'stoneDark', x, size * .35, z, size, size, size * .9, .91 + rand(i, 9) * .2);
  }

  const ropeMat = new THREE.MeshStandardMaterial({ color: '#b8a586', roughness: 1 });
  function rope(points, radius = .035) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, radius, 4, false), ropeMat);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }

  const lanterns = [];
  const lanternPositions = [];
  function lantern(x, y, z, light = true) {
    box('metal', x, y + .18, z, .46, .09, .46);
    box('metal', x, y + .83, z, .5, .12, .5);
    box('metal', x, y + .95, z, .29, .14, .29);
    box('lantern', x, y + .5, z, .31, .53, .31);
    for (const ox of [-.19, .19]) for (const oz of [-.19, .19]) box('metal', x + ox, y + .52, z + oz, .045, .61, .045);
    if (light) {
      const lamp = new THREE.PointLight('#ffc27b', 18, 19, 2);
      lamp.position.set(x, y + .55, z);
      group.add(lamp);
      lanterns.push(lamp);
    }
    lanternPositions.push(new THREE.Vector3(x, y + .5, z));
  }

  function dock(cx, cz, length, width, angle = 0, hero = false) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const point = (x, z) => [cx + x * cos + z * sin, cz - x * sin + z * cos];
    const plankCount = Math.round(length / .65);
    for (let i = 0; i < plankCount; i++) {
      const localZ = -length / 2 + (i + .5) * length / plankCount;
      const [x, z] = point(0, localZ);
      box(i % 4 ? 'wood' : 'woodLight', x, .82, z, width, .28, length / plankCount - .035, .9 + rand(i, cx) * .15, angle);
      for (const nailX of [-width / 2 + .22, width / 2 - .22]) {
        const [nx, nz] = point(nailX, localZ);
        box('metal', nx, .967, nz, .055, .012, .055, .8);
      }
    }
    for (const side of [-1, 1]) {
      const [bx, bz] = point(side * width * .34, 0);
      box('woodDark', bx, .36, bz, .23, .4, length + .2, .92, angle);
      const nPosts = Math.ceil(length / 5);
      for (let i = 0; i <= nPosts; i++) {
        const localZ = -length / 2 + i * length / nPosts;
        const [x, z] = point(side * (width / 2 + .08), localZ);
        box('woodDark', x, .52, z, .3, 3.1, .3, .92, angle);
        box('woodLight', x, 2.09, z, .38, .13, .38, 1, angle);
        if (i > 0 && !(hero && side === 1 && i <= 1)) {
          const [px, pz] = point(side * (width / 2 + .08), localZ - length / nPosts);
          const [mx, mz] = point(side * (width / 2 + .08), localZ - length / nPosts / 2);
          rope([[px, 1.83, pz], [mx, 1.48, mz], [x, 1.83, z]]);
        }
      }
    }
    if (hero) {
      const [x, z] = point(-width / 2 - .1, -length / 2);
      lantern(x, 2.1, z);
      const [x2, z2] = point(width / 2 + .1, length / 2 - 5);
      lantern(x2, 2.1, z2);
    } else {
      const [x, z] = point(-width / 2 - .1, -length / 2);
      lantern(x, 2.1, z, false);
    }
  }

  dock(-8, 18.1, 24.1, 3.65, 0, true);
  dock(-49.5, -22, 18, 2.8, -Math.PI / 2, false);
  dock(40, -40, 11.4, 2.8, Math.PI / 2, false);

  // A stool, tackle box, thermos, and hand-built little landing net.
  box('woodDark', -8.7, 1.2, 10.7, .8, .5, .8);
  box('woodLight', -8.7, 1.52, 10.7, 1.05, .16, 1.05);
  box('roof', -6.85, 1.23, 10, .6, .51, .88);
  box('metal', -6.85, 1.5, 10, .64, .08, .92);
  box('metal', -6.85, 1.6, 10, .29, .14, .07);
  box('metal', -9.1, 1.23, 8.6, .22, .52, .22);
  box('woodLight', -9.1, 1.52, 8.6, .23, .08, .23);
  box('woodDark', -6.8, 1.03, 13, .06, .07, 2.6);
  rope([[-6.8, 1.02, 11.7], [-7.25, 1.02, 11.18], [-6.8, 1.02, 10.72], [-6.35, 1.02, 11.18], [-6.8, 1.02, 11.7]], .045);

  // A little clinker-built rowboat sits just clear of the cottage bank.
  const boatX = -11.5, boatZ = 16;
  const hullWidths = [.43, .92, 1.43, 1.74, 1.81, 1.78, 1.58, 1.26];
  for (let i = 0; i < hullWidths.length; i++) {
    const z = boatZ - 2.15 + i * .57;
    const width = hullWidths[i];
    box(i % 2 ? 'wood' : 'woodLight', boatX, .13, z, width, .14, .55, .91);
    for (const side of [-1, 1]) {
      box('woodDark', boatX + side * (width / 2 - .06), .32, z, .15, .39, .59, .95);
      box('wood', boatX + side * (width / 2 + .005), .51, z, .14, .27, .59, .98);
      box('woodLight', boatX + side * (width / 2 + .025), .69, z, .2, .1, .61, 1.03);
      if (i % 2 === 0) box('metal', boatX + side * (width / 2 + .03), .749, z, .055, .018, .055);
    }
  }
  box('woodDark', boatX, .39, boatZ - 2.44, .43, .53, .16);
  box('woodLight', boatX, .7, boatZ - 2.44, .5, .1, .23);
  box('wood', boatX, .42, boatZ + 2.14, 1.3, .55, .16, .94);
  box('woodLight', boatX, .7, boatZ + 2.14, 1.37, .11, .22);
  for (const seatZ of [-.95, .9]) {
    box('woodDark', boatX, .37, boatZ + seatZ, 1.32, .17, .35);
    box('woodLight', boatX, .55, boatZ + seatZ, 1.55, .14, .47, .98);
  }
  box('roof', boatX + .1, .69, boatZ + .94, .52, .16, .42, 1.06);
  box('woodDark', boatX - .1, .8, boatZ + .2, .085, .08, 3.5, 1, .55);
  box('woodLight', boatX - .92, .8, boatZ - 1.15, .36, .065, .92, 1.06, .55);
  box('woodLight', boatX + .76, .8, boatZ + 1.62, .24, .1, .11, 1, .55);
  rope([[boatX + .68, .64, boatZ - .9], [-10.2, .35, 15.45], [-9.9, 1.48, 15.7]], .028);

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
    box('snow', cabinX, cabinY + 5.56 + i * .52, cabinZ, 11.3 - i * 1.65, .14, 9.7);
  }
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

  // Low shrubs, meadow flowers, and reeds add detail at human scale.
  for (let i = 0; i < 110; i++) {
    const x = -45 + rand(i, 11) * 90;
    const z = 25 + rand(i, 12) * 17;
    const h = groundHeight(x, z);
    if (h < 0 || (Math.abs(x + 8) < 4 && z < 35) || (Math.abs(x + 20) < 7 && Math.abs(z - 22) < 6)) continue;
    const tall = .2 + rand(i, 13) * .5;
    box('grassLight', x, h + .25 + tall / 2, z, .08, tall, .09, .95);
    box(i % 4 ? 'flower' : 'petal', x, h + .25 + tall, z, .22, .12, .22, .95 + rand(i, 14) * .1);
    if (i % 6 === 0) {
      box('leaf', x, h + .6, z, 1.5, .9, 1.35, .83 + rand(i, 15) * .2);
      box('leafLight', x + .2, h + .98, z - .1, .9, .4, .9, .95);
    }
  }
  for (let i = 0; i < 22; i++) {
    const x = -19 + rand(i, 71) * 9, z = 10 + rand(i, 72) * 12;
    if (groundHeight(x, z) > 0) continue;
    box('lily', x, .045 + i * .001, z, .45 + rand(i, 76) * .35, .035, .43 + rand(i, 77) * .3, .88 + rand(i, 78) * .2, rand(i, 80) * .5);
    if (i % 5 === 0) box('petal', x + .05, .12, z, .17, .12, .17, 1.1);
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

  // Static scenery is uploaded once. Seasonal recoloring never rebuilds it.
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  const color = new THREE.Color();
  const staticMeshes = {};
  for (const [key, entries] of batches) {
    if (!entries.length) continue;
    const mesh = new THREE.InstancedMesh(boxGeo, materials[key], entries.length);
    mesh.name = `Landscape / ${key}`;
    for (let i = 0; i < entries.length; i++) {
      const b = entries[i];
      position.set(b.x, b.y, b.z);
      quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.ry);
      scale.set(b.sx, b.sy, b.sz);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      color.setRGB(b.variation, b.variation, b.variation);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !['snow', 'snowPeak', 'mountain', 'mountainLight', 'distantMountain', 'earth', 'shore'].includes(key);
    mesh.receiveShadow = !['lantern', 'window'].includes(key);
    mesh.frustumCulled = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    staticMeshes[key] = mesh;
  }

  function littleBox(parent, material, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const player = new THREE.Group();
  player.name = 'The angler';
  player.position.set(-8, 1.02, 8);
  group.add(player);
  const cloth = new THREE.MeshStandardMaterial({ color: '#b87548', roughness: 1 });
  const trouser = new THREE.MeshStandardMaterial({ color: '#4c6466', roughness: 1 });
  const cream = new THREE.MeshStandardMaterial({ color: '#d8ceb0', roughness: 1 });
  const skin = new THREE.MeshStandardMaterial({ color: '#d2a27b', roughness: 1 });
  const hat = new THREE.MeshStandardMaterial({ color: '#e1c98c', roughness: 1 });
  const boots = materials.woodDark;
  littleBox(player, boots, -.21, .16, .03, .32, .32, .5);
  littleBox(player, boots, .21, .16, .03, .32, .32, .5);
  littleBox(player, trouser, -.21, .55, .07, .32, .61, .36);
  littleBox(player, trouser, .21, .55, .07, .32, .61, .36);
  littleBox(player, cloth, 0, 1.08, 0, .83, .75, .5);
  littleBox(player, cream, -.51, 1.08, -.08, .23, .64, .31);
  littleBox(player, cream, .51, 1.19, -.26, .25, .47, .31).rotation.x = -.65;
  littleBox(player, skin, .49, 1.02, -.47, .23, .24, .25);
  littleBox(player, skin, -.49, .77, -.09, .23, .23, .27);
  littleBox(player, skin, 0, 1.71, -.03, .58, .59, .54);
  littleBox(player, boots, 0, 1.91, .05, .64, .21, .57);
  littleBox(player, hat, 0, 2.08, -.02, 1.02, .13, .93);
  littleBox(player, hat, 0, 2.28, .01, .63, .33, .61);
  littleBox(player, materials.roof, 0, 2.14, .01, .65, .08, .63);
  littleBox(player, materials.woodDark, -.21, 1.14, .27, .06, .69, .05);
  littleBox(player, materials.woodDark, .21, 1.14, .27, .06, .69, .05);
  littleBox(player, materials.roof, 0, 1.09, .34, .47, .47, .2);
  const localRodTip = new THREE.Vector3(.59, 2.8, -2.85);
  const rodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.48, 1.08, -.35), new THREE.Vector3(.56, 1.8, -1.18),
    new THREE.Vector3(.62, 2.5, -2.05), localRodTip,
  ]);
  const rod = new THREE.Mesh(new THREE.TubeGeometry(rodCurve, 18, .026, 5, false), materials.woodDark);
  player.add(rod);
  littleBox(player, materials.metal, .48, 1.13, -.44, .16, .18, .13);
  const rodTip = new THREE.Vector3().copy(localRodTip).add(player.position);

  const smokeCount = 7;
  const smokeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: '#dae0d5', transparent: true, opacity: .055, depthWrite: false });
  const smoke = new THREE.InstancedMesh(smokeGeometry, smokeMaterial, smokeCount);
  smoke.frustumCulled = false;
  group.add(smoke);

  const fireflyCount = 42;
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflySeeds = [];
  for (let i = 0; i < fireflyCount; i++) {
    const x = -40 + rand(i, 245) * 65, z = 17 + rand(i, 247) * 21;
    fireflySeeds.push({ x, z, y: Math.max(.5, groundHeight(x, z)) + 1 + rand(i, 249) * 2, phase: rand(i, 251) * 6.28 });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({ color: '#ffdc87', size: .15, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflies.frustumCulled = false;
  group.add(fireflies);

  // Slow gulls above the far tree line.
  const birds = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: '#c6d4c6' });
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    littleBox(bird, birdMat, 0, 0, 0, .16, .13, .45);
    const left = littleBox(bird, birdMat, -.35, .03, 0, .7, .07, .19);
    const right = littleBox(bird, birdMat, .35, .03, 0, .7, .07, .19);
    group.add(bird);
    birds.push({ bird, left, right, phase: i * 1.6 });
  }

  const spots = [
    { id: 'willow', name: 'Willow Pier', description: 'A familiar place to begin.', position: { x: -8, y: 1.02, z: 8 }, cast: { x: -4, z: -5 }, facing: 0,
      camera: { position: [36, 32, 62], target: [0, 5, -18] } },
    { id: 'pines', name: 'Pinehaven', description: 'Deep water beneath the pines.', position: { x: -43, y: 1.02, z: -22 }, cast: { x: -28, z: -25 }, facing: -Math.PI / 2,
      camera: { position: [-7, 29, 26], target: [-34, 5, -40] } },
    { id: 'moonfall', name: 'Moonfall Cove', description: 'A little closer to the stars.', position: { x: 36, y: 1.02, z: -40 }, cast: { x: 22, z: -46 }, facing: Math.PI / 2,
      camera: { position: [71, 31, 12], target: [25, 5, -49] } },
  ];
  let currentSeason = 'summer', currentSpot = spots[0];
  const palettes = {
    spring: { grass: '#79a570', grassLight: '#9cba7f', pine: '#397d70', pineLight: '#59957a', pineDark: '#326e65', leaf: '#d5a8ac', leafLight: '#e5c4b5', reed: '#8ba36d', flower: '#efdcaf', petal: '#e8b1b2', earth: '#7f725a' },
    summer: { grass: '#6c925b', grassLight: '#8baf70', pine: '#37716a', pineLight: '#50836a', pineDark: '#2d605e', leaf: '#829f54', leafLight: '#a1b66a', reed: '#8f9863', flower: '#ead8b1', petal: '#d8aba7', earth: '#786850' },
    autumn: { grass: '#a09158', grassLight: '#c0aa68', pine: '#4c7564', pineLight: '#71866a', pineDark: '#375e59', leaf: '#bd7949', leafLight: '#d8a35e', reed: '#b5a578', flower: '#dcca94', petal: '#c7896c', earth: '#877056' },
    winter: { grass: '#849d94', grassLight: '#a2b2a0', pine: '#4e7c77', pineLight: '#6c9690', pineDark: '#3c6769', leaf: '#8d9e8f', leafLight: '#b1b7a6', reed: '#a4a79b', flower: '#e5e7dc', petal: '#d7dcd6', earth: '#83918c' },
  };
  function setSeason(season) {
    if (!palettes[season]) season = 'summer';
    currentSeason = season;
    for (const [key, value] of Object.entries(palettes[season])) materials[key].color.set(value);
    if (staticMeshes.snow) staticMeshes.snow.visible = season === 'winter';
    if (staticMeshes.flower) staticMeshes.flower.visible = season !== 'winter';
    if (staticMeshes.petal) staticMeshes.petal.visible = season !== 'winter';
    if (staticMeshes.lily) staticMeshes.lily.visible = season !== 'winter';
  }
  function movePlayer(id) {
    const spot = typeof id === 'string' ? spots.find(s => s.id === id) : id;
    if (!spot) return;
    currentSpot = spot;
    player.position.set(spot.position.x, spot.position.y, spot.position.z);
    player.rotation.y = spot.facing || 0;
    player.updateMatrixWorld(true);
    rodTip.copy(localRodTip).applyMatrix4(player.matrixWorld);
    return spot;
  }

  const smokeDummy = new THREE.Object3D();
  function update(t, dt, env = {}) {
    if (env.season && env.season !== currentSeason) setSeason(env.season);
    const night = env.night ?? (1 - (env.daylight ?? 1));
    const glow = THREE.MathUtils.smoothstep(night, .12, .9);
    for (const light of lanterns) light.intensity = 5 + glow * 30 + Math.sin(t * 3.7 + light.position.x) * .6;
    materials.lantern.emissiveIntensity = 1.8 + glow * 2;
    materials.window.emissiveIntensity = .6 + glow * 2.5;
    cabinGlow.intensity = 1.2 + glow * 18;
    player.position.y = currentSpot.position.y + Math.sin(t * 1.6) * .012;
    player.updateMatrixWorld(true);
    rodTip.copy(localRodTip).applyMatrix4(player.matrixWorld);
    for (let i = 0; i < smokeCount; i++) {
      const p = ((t * .042 + i / smokeCount) % 1);
      const fade = Math.sin(Math.PI * p) ** .7;
      const s = (.4 + p * 1.8) * fade;
      smokeDummy.position.set(cabinX + 2.7 + p * 8 + Math.sin(t * .32 + i) * p * .65, cabinY + 10.2 + p * 6.5, cabinZ + 1.9 + p * 2 + Math.cos(t * .23 + i) * p * .35);
      smokeDummy.scale.set(s * 1.25, s * .34, s);
      smokeDummy.rotation.y = p * .8;
      smokeDummy.updateMatrix();
      smoke.setMatrixAt(i, smokeDummy.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
    smokeMaterial.opacity = .055 * (1 - night * .6);
    fireflyMaterial.opacity = glow * (currentSeason === 'winter' ? .1 : .8);
    for (let i = 0; i < fireflyCount; i++) {
      const f = fireflySeeds[i];
      fireflyPositions[i * 3] = f.x + Math.sin(t * .32 + f.phase) * 1.5;
      fireflyPositions[i * 3 + 1] = f.y + Math.sin(t * .77 + f.phase) * .45;
      fireflyPositions[i * 3 + 2] = f.z + Math.cos(t * .25 + f.phase) * 1.1;
    }
    fireflyGeometry.attributes.position.needsUpdate = true;
    birds.forEach(({ bird, left, right, phase }) => {
      const a = t * .012 + phase;
      bird.position.set(Math.cos(a) * 35 - 5, 19 + Math.sin(a * 1.7) * 3 + phase, -65 + Math.sin(a) * 20);
      bird.rotation.y = -a + Math.PI / 2;
      left.rotation.z = Math.sin(t * 3.6 + phase) * .2;
      right.rotation.z = -left.rotation.z;
      bird.visible = night < .8;
    });
  }
  setSeason('summer');
  movePlayer('willow');
  return { group, update, setSeason, movePlayer, player, rodTip, spots, lanterns, lanternPositions, groundHeight, materials };
}
