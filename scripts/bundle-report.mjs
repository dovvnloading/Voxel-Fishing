import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const ENTRY_BUDGET_BYTES = 300 * 1024;
const defaultDist = fileURLToPath(new URL('../dist/', import.meta.url));

export function readBundleReport(distDir = defaultDist) {
  // Use Vite's manifest rather than guessing the entry from a hashed filename.
  const manifest = JSON.parse(readFileSync(join(distDir, '.vite', 'manifest.json'), 'utf8'));
  const entry = manifest['index.html'];
  if (!entry?.isEntry || !entry.file.endsWith('.js')) {
    throw new Error('Missing index.html JavaScript entry in the Vite manifest');
  }

  const visited = new Set();
  const initialFiles = new Set();
  function visit(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error('Missing manifest import: ' + key);
    initialFiles.add(chunk.file);
    for (const dependency of chunk.imports ?? []) visit(dependency);
  }
  visit('index.html');

  const files = [...new Set(Object.values(manifest)
    .map(chunk => chunk.file)
    .filter(file => file.endsWith('.js')))].sort();
  const chunks = files.map(file => {
    const buffer = readFileSync(join(distDir, file));
    return {
      file,
      entry: file === entry.file,
      initial: initialFiles.has(file),
      raw: buffer.length,
      gzip: gzipSync(buffer).length,
    };
  });
  return { manifest, chunks };
}

function totals(chunks) {
  return chunks.reduce((sum, chunk) => ({
    raw: sum.raw + chunk.raw,
    gzip: sum.gzip + chunk.gzip,
  }), { raw: 0, gzip: 0 });
}

function printReport() {
  const { chunks } = readBundleReport();
  console.log('JavaScript chunks (bytes; gzip calculated per file)');
  console.table(chunks.map(({ file, entry, initial, raw, gzip }) => ({
    chunk: file,
    load: entry ? 'entry' : initial ? 'initial dependency' : 'deferred',
    raw,
    gzip,
  })));
  console.table({
    'Initial JS (entry + static imports)': totals(chunks.filter(chunk => chunk.initial)),
    'Deferred JS': totals(chunks.filter(chunk => !chunk.initial)),
    'Total JS': totals(chunks),
  });
  const entry = chunks.find(chunk => chunk.entry);
  console.log('Entry budget: ' + entry.raw + ' / ' + ENTRY_BUDGET_BYTES + ' raw bytes (must be below 300 KiB)');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  printReport();
}
