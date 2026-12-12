import { createHash } from 'node:crypto';
import { existsSync, cpSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';

export const PUBLIC_DIRECTORY_PATTERN = /^public-[a-f0-9]{16}$/;

// Relative POSIX paths, in stable order independent of the filesystem.
export function walkFiles(root, prefix = '') {
  return readdirSync(join(root, prefix), { withFileTypes: true })
    .flatMap(entry => {
      const path = prefix + entry.name;
      if (entry.isDirectory()) return walkFiles(root, path + '/');
      if (!entry.isFile()) throw new Error('Unexpected asset entry: ' + path);
      return [path];
    }).sort();
}

export function publicAssetDirectory(root) {
  const hash = createHash('sha256');
  for (const file of walkFiles(root)) {
    // Include both the name and bytes, framed by a NUL and fixed-size digest.
    hash.update(file).update('\0').update(createHash('sha256').update(readFileSync(join(root, file))).digest());
  }
  return 'public-' + hash.digest('hex').slice(0, 16);
}

export function versionPublicAssets(publicDir, command) {
  const directory = command === 'build' ? publicAssetDirectory(publicDir) : '';
  const define = {
    __PUBLIC_ASSET_DIRECTORY__: JSON.stringify(directory),
    __LAKE_BAKE__: existsSync(join(publicDir,'lighting','lake.bin')),
  };
  if (!directory) return { define };

  let config;
  const publicFiles = new Set(walkFiles(publicDir));
  return {
    define,
    plugins: [{
      name: 'version-public-assets',
      configResolved(resolved) { config = resolved; },
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          // Let Vite resolve the existing BASE_URL placeholders as public
          // assets before it applies renderBuiltUrl to the HTML.
          return html.replace(/%BASE_URL%([^"'<>?#\s]+)/g, (match, file) =>
            publicFiles.has(file) ? '/' + file : match);
        },
      },
      writeBundle({ dir }) {
        // Vite still resolves public URLs against public/, but its standard
        // fixed-path copy is disabled. Copy the same bytes to the hashed path.
        cpSync(publicDir, resolve(dir ?? resolve(config.root, config.build.outDir), directory), { recursive: true });
      },
    }],
    experimental: {
      // This runs before Vite hashes the JS/CSS, so their content hashes also
      // change when the public asset directory changes.
      renderBuiltUrl(filename, { type, hostType, hostId }) {
        if (type !== 'public') return;
        const target = directory + '/' + filename;
        const base = config.base;
        if (base !== './' && base !== '') return base + target;
        if (hostType === 'html') return './' + target;
        if (hostType === 'css') {
          // Vite emits CSS below assetsDir; hostId is the CSS asset name.
          const from = posix.join(config.build.assetsDir, posix.dirname(hostId));
          return posix.relative(from, target);
        }
        // Direct public URL imports in JS resolve relative to their chunk.
        const relative = posix.relative(posix.dirname(hostId), target);
        return { runtime: 'new URL(' + JSON.stringify(relative) + ', import.meta.url).href' };
      },
    },
  };
}
