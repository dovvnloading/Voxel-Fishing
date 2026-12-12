import test from 'node:test';
import assert from 'node:assert/strict';
import { publicAssetUrl, versionedAssetUrl } from '../src/asset-url.js';

test('public asset URLs share the build version and preserve the Pages base', () => {
  const directory = 'public-0123456789abcdef';
  const relative = versionedAssetUrl('./', directory, 'webp', 'art', 'world', 'cedar');
  assert.equal(relative, './public-0123456789abcdef/art/world/cedar.webp');
  assert.equal(new URL(relative, 'https://example.github.io/Voxel-Fishing/').pathname,
    '/Voxel-Fishing/public-0123456789abcdef/art/world/cedar.webp');
  assert.equal(versionedAssetUrl('/Voxel-Fishing/', directory, 'mp3', 'audio', 'music', 'docklight'),
    '/Voxel-Fishing/public-0123456789abcdef/audio/music/docklight.mp3');
  assert.equal(versionedAssetUrl('./', 'public-fedcba9876543210', 'webp', 'art', 'world', 'cedar'),
    './public-fedcba9876543210/art/world/cedar.webp');
});

test('dev and Node keep the original paths and caller-encoded names', () => {
  assert.equal(publicAssetUrl('wav', 'audio', 'lake-foley'), './audio/lake-foley.wav');
  assert.equal(versionedAssetUrl('/', '', 'webp', 'art', 'fish', encodeURIComponent('a b')),
    '/art/fish/a%20b.webp');
});
