import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publicAssetDirectory } from '../scripts/public-assets.mjs';
import { checkDistCache } from '../scripts/check-dist-cache.mjs';

function fixture(t) {
  const dist = mkdtempSync(join(tmpdir(), 'stillwater-cache-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  const write = (file, text) => writeFileSync(join(dist, file), text);
  mkdirSync(join(dist, 'public/art/world'), { recursive: true });
  mkdirSync(join(dist, 'assets'));
  write('public/art/world/cedar.webp', 'texture bytes');
  const directory = publicAssetDirectory(join(dist, 'public'));
  renameSync(join(dist, 'public'), join(dist, directory));
  write('index.html', '<link href="./assets/index-abcdefgh.css"><script src="./assets/index-abcdefgh.js"></script>'
    + '<img src="./' + directory + '/art/world/cedar.webp">');
  write('assets/index-abcdefgh.css', 'body{background:url(../' + directory + '/art/world/cedar.webp)}');
  write('assets/index-abcdefgh.js', 'const root="./' + directory + '/"; const texture = root + ["art","world",name+".webp"].join("/");');
  return { dist, directory, write };
}

test('cache check accepts versioned HTML, CSS, and dynamic JS paths', t => {
  const { dist, directory } = fixture(t);
  assert.deepEqual(checkDistCache(dist), { directory, publicAssets: 1 });
});

for (const [file, content, url] of [
  ['index.html', '<img src="./art/world/cedar.webp">', './art/world/cedar.webp'],
  ['assets/index-abcdefgh.css', 'body{background:url(../art/world/cedar.webp)}', '../art/world/cedar.webp'],
  ['assets/index-abcdefgh.js', 'fetch("art/world/" + name + ".webp")', 'art/world/'],
  ['assets/index-abcdefgh.js', 'fetch("/Voxel-Fishing/art/world/cedar.webp")', '/Voxel-Fishing/art/world/cedar.webp'],
  ['assets/index-abcdefgh.js', 'fetch("cedar.webp")', 'cedar.webp'],
  ['index.html', '<script src="./assets/fixed.js"></script>', './assets/fixed.js'],
]) {
  test('cache check rejects ' + url + ' in ' + file, t => {
    const { dist, write } = fixture(t);
    write(file, content);
    assert.throws(() => checkDistCache(dist), error => error.message.includes(file + ':') && error.message.includes(url));
  });
}

test('public hash changes with bytes or filenames, and the check rejects a stale hash', t => {
  const { dist, directory, write } = fixture(t);
  const root = join(dist, directory);
  assert.equal(publicAssetDirectory(root), directory);
  write(directory + '/art/world/cedar.webp', 'different texture bytes');
  const changed = publicAssetDirectory(root);
  assert.notEqual(changed, directory);
  assert.throws(() => checkDistCache(dist), /does not match its content hash/);
  renameSync(join(root, 'art/world/cedar.webp'), join(root, 'art/world/spruce.webp'));
  assert.notEqual(publicAssetDirectory(root), changed);
});
