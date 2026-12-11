import * as THREE from 'three';

const TAU = Math.PI * 2;
const ALDER_PROFILES = [
  {spread:1, rise:1, phase:0, asymmetry:0},
  {spread:.86, rise:1.12, phase:.31, asymmetry:.04},
  {spread:1.10, rise:.90, phase:.73, asymmetry:.10},
  {spread:1.03, rise:1.04, phase:1.17, asymmetry:.30}
];
export const ALDER_VARIANTS = ALDER_PROFILES.length;

// Quantize world X/Z at sub-centimetre precision, then avalanche the integer
// seed separately for each channel. No generation-order or quality dependency.
export function treeCrownVariation(x, z, count) {
  const seed = Math.imul(Math.round(x * 1024), 0x9e3779b1) ^
    Math.imul(Math.round(z * 1024), 0x85ebca77);
  function random(channel) {
    let h = seed ^ Math.imul(channel, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  return {
    variant: Math.floor(random(1) * count),
    yaw: random(2) * TAU,
    scale: .94 + .12 * random(3),
    hue: (random(4) - .5) * .14,
    value: .91 + .18 * random(5)
  };
}

// One cluster of alder shoots. The wood and blades share attachment points
// but have separate meshes, so the same branches remain after leaf fall.
function buildSprayVariant(distant, variant) {
  const profile = ALDER_PROFILES[variant];
  const leafPositions = [], leafColors = [], leafIndices = [];
  const woodPositions = [], woodIndices = [];
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  const up = point(0, 1, 0);
  let seed = 13571 + variant * 1723;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function offset(root, angle, reach, rise) {
    return point(root.x + Math.cos(angle) * reach, root.y + rise, root.z + Math.sin(angle) * reach);
  }
  function twig(start, end, radius, tipRadius) {
    const axis = end.clone().sub(start).normalize();
    const side = axis.clone().cross(up).normalize();
    const across = axis.clone().cross(side);
    const first = woodPositions.length / 3;
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3;
      const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
      woodPositions.push(...start.clone().addScaledVector(normal, radius).toArray());
      woodPositions.push(...end.clone().addScaledVector(normal, tipRadius).toArray());
    }
    for (let i = 0; i < 3; i++) {
      const a = first + i * 2, b = first + ((i + 1) % 3) * 2;
      woodIndices.push(a,b,b+1, a,b+1,a+1);
    }
  }
  function leaf(base, angle, size, lift, tone) {
    const width = size * (.29 + .12 * random());
    const mid = offset(base, angle, size * .47, lift * .43 + size * .10);
    const left = offset(mid, angle - Math.PI / 2, width, -size * .09);
    const right = offset(mid, angle + Math.PI / 2, width * .91, -size * .14);
    const tip = offset(base, angle, size, lift);
    const first = leafPositions.length / 3;
    for (const [vertex, value] of [[base,.68],[left,.94],[right,.77],[tip,1.10]]) {
      leafPositions.push(vertex.x,vertex.y,vertex.z);
      const light = tone * value;
      leafColors.push(light,light,light * .88);
    }
    leafIndices.push(first,first+3,first+1, first,first+2,first+3);
  }
  const root = point(0,-.48,0);
  const stems = distant ? 4 : 6, forks = distant ? 3 : 4, blades = distant ? 3 : 4;
  for (let stem = 0; stem < stems; stem++) {
    const angle = stem * 2.39996 + random() * .31 + profile.phase;
    const reach = (.19 + .21 * random()) * profile.spread *
      (1 - profile.asymmetry * (.5 + .5 * Math.cos(angle)));
    const rise = (.48 + .37 * random()) * profile.rise;
    const elbow = offset(root, angle, reach * .41, rise * .57);
    const end = offset(elbow, angle + .21, reach * .59, rise * .43);
    twig(root,elbow,.022,.012);
    twig(elbow,end,.012,.005);
    for (let j = 0; j < forks; j++) {
      const t = .1 + j * .78 / (forks-1);
      const fork = elbow.clone().lerp(end,t);
      const turn = angle + (j % 2 ? -1 : 1) * (.52 + random() * .73);
      const shoot = offset(fork,turn,.11 + .15 * random(),.06 + .11 * random());
      twig(fork,shoot,.009,.0035);
      for (let k = 0; k < blades; k++) {
        const bud = fork.clone().lerp(shoot,(k + .4) / blades);
        const direction = turn + (k % 2 ? -1 : 1) * (.43 + random() * 1.05);
        const size = (.11 + random() * .12) * (distant ? 1.25 : 1);
        leaf(bud,direction,size,(random() - .68) * .13,.62 + random() * .43);
      }
    }
  }
  function geometry(positions,indices) {
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }
  const leaves = geometry(leafPositions,leafIndices);
  leaves.setAttribute('color',new THREE.Float32BufferAttribute(leafColors,3));
  return {leaves,twigs:geometry(woodPositions,woodIndices)};
}

// Each alternative has identical vertex/index counts and shares the local
// root at (0,-.48,0). Absolute position/normal morphs allow the existing
// instanced batches (including shadow passes) to pick a shape without
// adding triangles or changing the seasonal leaf mesh references.
export function buildAlderSpray(distant = false) {
  const variants = ALDER_PROFILES.map((_, i) => buildSprayVariant(distant, i));
  const [base, ...alternatives] = variants;
  for (const part of ['leaves', 'twigs']) {
    const geometry = base[part];
    geometry.morphAttributes.position = alternatives.map(v => v[part].attributes.position);
    geometry.morphAttributes.normal = alternatives.map(v => v[part].attributes.normal);
    geometry.userData.alderSpray = { distant, part };
  }
  return base;
}

// The existing broadleaf emitter appends five consecutive sprays per tree to
// the twig batch. Its matching leaf instances have exactly the same matrices.
// The mean of those five world positions gives a stable crown-position seed,
// shared by the wood and all five sprays, without changing the emitter.
const SPRAYS_PER_TREE = 5;
function sprayKey(matrix) {
  return matrix.elements.slice(12, 15).join(',');
}
function alderVariations(mesh) {
  const variations = new Map(), matrix = new THREE.Matrix4();
  for (let first = 0; first < mesh.count; first += SPRAYS_PER_TREE) {
    const end = Math.min(first + SPRAYS_PER_TREE, mesh.count), keys = [];
    let x = 0, z = 0;
    for (let i = first; i < end; i++) {
      mesh.getMatrixAt(i, matrix);
      x += matrix.elements[12]; z += matrix.elements[14];
      keys.push(sprayKey(matrix));
    }
    const variation = treeCrownVariation(x / keys.length, z / keys.length, ALDER_VARIANTS);
    for (const key of keys) variations.set(key, variation);
  }
  return variations;
}

function applyAlderVariation(mesh, variations, leaves) {
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), yaw = new THREE.Quaternion();
  const scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  const weights = { morphTargetInfluences: new Array(ALDER_VARIANTS - 1).fill(0) };
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    const variation = variations.get(sprayKey(matrix));
    weights.morphTargetInfluences.fill(0);
    if (variation) {
      if (variation.variant > 0) weights.morphTargetInfluences[variation.variant - 1] = 1;
      matrix.decompose(position, rotation, scale);
      // Yaw and horizontal scale leave the spray's attachment point fixed;
      // its vertical scale and instance translation are unchanged.
      yaw.setFromAxisAngle(up, (variation.yaw / TAU - .5) * .8);
      rotation.multiply(yaw);
      scale.x *= variation.scale; scale.z *= variation.scale;
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      color.setScalar(1);
      if (mesh.instanceColor) mesh.getColorAt(i, color);
      color.multiplyScalar(variation.value);
      if (leaves) {
        color.r *= 1 + variation.hue;
        color.b *= 1 - variation.hue;
      }
      mesh.setColorAt(i, color);
    }
    // Unmatched leaf instances are the existing standalone shoreline shrubs.
    // Keep their authored transforms, colors and base geometry.
    mesh.setMorphAt(i, weights);
  }
  mesh.morphTexture.needsUpdate = true;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  if (mesh.boundingBox) mesh.computeBoundingBox();
}

// Called by the forest setup before the world's static batches are added.
// Scope the hook to our tagged geometry; leaves may be added before or after
// their wood batch (the near and far batches use different insertion orders).
export function installAlderVariation(group) {
  const levels = new Map();
  group.addEventListener('childadded', ({child: mesh}) => {
    const tag = mesh.isInstancedMesh && mesh.geometry.userData.alderSpray;
    if (!tag || !mesh.count) return;
    if (!levels.has(tag.distant)) levels.set(tag.distant, {pending: [], variations: null});
    const level = levels.get(tag.distant);
    if (tag.part === 'twigs') {
      level.variations = alderVariations(mesh);
      applyAlderVariation(mesh, level.variations, false);
      for (const leaves of level.pending) applyAlderVariation(leaves, level.variations, true);
      level.pending.length = 0;
    } else {
      applyAlderVariation(mesh, level.variations || new Map(), true);
      if (!level.variations) level.pending.push(mesh);
    }
  });
}
