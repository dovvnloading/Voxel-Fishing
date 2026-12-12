import { readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PUBLIC_DIRECTORY_PATTERN, publicAssetDirectory, walkFiles } from './public-assets.mjs';

const defaultDist = fileURLToPath(new URL('../dist/', import.meta.url));
const pagesBase = '/Voxel-Fishing/';
const hashedAsset = /^assets\/.+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/;
// Bare media names are also worth checking; extension-only strings are not URLs.
const media = /(?:^|\/)[\w@%+.-]+?\.(?:webp|png|jpe?g|gif|avif|svg|ico|mp3|wav|ogg|m4a|flac|mp4|webm|woff2?|ttf|otf|glb|gltf|wasm|bin)$/i;
const code = /(?:^|\/)[\w@%+.-]+?\.(?:m?js|css|json)$/i;

function cssUrls(text) {
  return Array.from(text.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^'")\s]+))\s*\)/gi),
    match => match[1] ?? match[2] ?? match[3]);
}

function htmlUrls(text) {
  const urls = [];
  // Asset-bearing tags only; navigation links are not runtime resources.
  for (const [tag] of text.matchAll(/<(?:link|script|img|source|audio|video|track|embed|object|input|image|use)\b[^>]*>/gi)) {
    for (const match of tag.matchAll(/\b(?:src|href|poster|data|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      const value = match[1] ?? match[2] ?? match[3];
      if (/^srcset\s*=/i.test(match[0])) {
        if (!value.startsWith('data:')) urls.push(...value.split(',').map(item => item.trim().split(/\s+/)[0]));
      } else urls.push(value);
    }
  }
  return urls;
}

function jsUrls(text, isCandidate) {
  // Scan static string/template URL tokens and literal dynamic path prefixes.
  // The runtime helper uses a literal hashed directory plus separate segments,
  // so a regression to e.g. 'art/world/' + name is detected too. This is a
  // static guard, not an evaluator for arbitrary computed JavaScript URLs.
  const pattern = /(["'\x60])([A-Za-z0-9_@.%~+/-]+(?:[?#][A-Za-z0-9_@.%~+/?=&:#-]*)?)(?=\1|\$\{)/g;
  return Array.from(text.matchAll(pattern), match => match[2]).filter(isCandidate);
}

export function checkDistCache(distDir = defaultDist) {
  const files = new Set(walkFiles(distDir));
  const errors = [];
  const directories = [...new Set([...files].map(file => file.split('/')[0]))].filter(name => PUBLIC_DIRECTORY_PATTERN.test(name));
  if (!files.has('index.html')) errors.push('Missing dist/index.html');
  if (directories.length !== 1) errors.push('Expected exactly one content-versioned public asset directory');
  const directory = directories[0];
  const publicFiles = new Set(directory ? [...files].filter(file => file.startsWith(directory + '/'))
    .map(file => file.slice(directory.length + 1)) : []);
  const publicRoots = new Set([...publicFiles].filter(file => file.includes('/')).map(file => file.split('/')[0]));
  if (directory && publicAssetDirectory(join(distDir, directory)) !== directory) {
    errors.push('Public asset directory does not match its content hash: ' + directory);
  }

  // Both document-relative runtime URLs and module-relative imports appear in JS.
  function pathsFor(url, from, kind) {
    const path = decodeURIComponent(url.split(/[?#]/, 1)[0]);
    if (path.startsWith(pagesBase)) return [posix.normalize(path.slice(pagesBase.length))];
    if (path.startsWith('/')) return []; // origin-root URLs break Pages' project base
    const local = posix.normalize(posix.join(posix.dirname(from), path));
    return kind === 'js' ? [local, posix.normalize(path)] : [local];
  }

  function isCandidate(url) {
    const path = url.split(/[?#]/, 1)[0].replace(/^(?:\.\.\/|\.\/|\/)+/, '').replace(/^Voxel-Fishing\//, '');
    const root = path.split('/')[0];
    return publicFiles.has(path) || files.has(path) || /^public-[\w-]+(?:\/|$)/.test(path)
      || (path.includes('/') && (publicRoots.has(root) || root === 'assets'))
      || media.test(path) || (path.includes('/') && code.test(path));
  }

  function inspect(url, from, kind) {
    if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return; // inline or external
    let paths;
    try { paths = pathsFor(url, from, kind); }
    catch { errors.push(from + ': invalid asset URL ' + url); return; }
    const versioned = paths.some(path => {
      if (files.has(path) && (hashedAsset.test(path) || (directory && path.startsWith(directory + '/')))) return true;
      // JS can contain a hashed directory/prefix that is joined with a dynamic
      // filename at runtime. Only allow prefixes of the actual versioned tree.
      if (kind === 'js' && directory && (path === directory || path === directory + '/'
          || (path.startsWith(directory + '/') && path.endsWith('/') && [...files].some(file => file.startsWith(path))))) return true;
      return false;
    });
    if (!versioned) errors.push(from + ': unversioned, missing or non-Pages asset URL ' + url);
  }

  for (const file of files) {
    if (directory && file.startsWith(directory + '/')) continue;
    const kind = file.endsWith('.html') ? 'html' : file.endsWith('.css') ? 'css' : /\.(?:m?js)$/.test(file) ? 'js' : null;
    if (!kind) continue;
    const text = readFileSync(join(distDir, file), 'utf8');
    const urls = kind === 'html' ? [...htmlUrls(text), ...cssUrls(text), ...jsUrls(text, isCandidate)]
      : kind === 'css' ? cssUrls(text) : jsUrls(text, isCandidate);
    for (const url of new Set(urls)) inspect(url, file, kind);
  }
  if (errors.length) throw new Error('dist cache check failed:\n' + errors.join('\n'));
  return { directory, publicAssets: publicFiles.size };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { directory, publicAssets } = checkDistCache(process.argv[2] ? resolve(process.argv[2]) : defaultDist);
    console.log('dist cache check passed: ' + publicAssets + ' public assets in ' + directory);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
