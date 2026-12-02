import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { buildFishGeometry } from '../src/catch-fish.js';

test('forked fins have a closed, outward-facing surface at diagonal contacts', () => {
  const rows = ['000001', '011010', '111100', '011010', '000001'];
  const geometry = buildFishGeometry(rows.join('').split('').map(Number), rows[0].length, rows.length);
  const {position,normal} = geometry.attributes;
  const indices = geometry.index.array;
  const edges = new Map();
  let signedVolume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i,i+3);
    const [a,b,c] = Array.from(face, index => new Vector3().fromBufferAttribute(position,index));
    const area = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    assert.ok(area.lengthSq() > 0);
    signedVolume += a.dot(new Vector3().crossVectors(b,c)) / 6;
    for (let j = 0; j < 3; j++) {
      const first = face[j], next = face[(j+1)%3];
      const edge = [Math.min(first,next),Math.max(first,next)].join('/');
      const winding = edges.get(edge) || [];
      winding.push(first < next ? 1 : -1);
      edges.set(edge,winding);
    }
  }
  assert.ok(signedVolume > 0);
  for (const winding of edges.values()) assert.deepEqual(winding.sort(),[-1,1]);
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i).length() - 1) < 1e-5);
  }
  geometry.dispose();
});
