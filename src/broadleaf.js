import * as THREE from 'three';

// One cluster of alder shoots. The wood and blades share attachment points
// but have separate meshes, so the same branches remain after leaf fall.
export function buildAlderSpray(distant = false) {
  const leafPositions = [], leafColors = [], leafIndices = [];
  const woodPositions = [], woodIndices = [];
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  const up = point(0, 1, 0);
  let seed = 13571;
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
    const angle = stem * 2.39996 + random() * .31;
    const reach = .19 + .21 * random(), rise = .48 + .37 * random();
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
