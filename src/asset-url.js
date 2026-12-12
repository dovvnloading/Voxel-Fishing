// The build injects a directory named for the public files' contents.
// Dev and plain Node tests keep the existing unversioned local paths.
const base = import.meta.env?.BASE_URL || './';
const directory = typeof __PUBLIC_ASSET_DIRECTORY__ === 'string' ? __PUBLIC_ASSET_DIRECTORY__ : '';

export function versionedAssetUrl(base, directory, extension, ...segments) {
  return base + (directory ? directory + '/' : '') + segments.join('/') + '.' + extension;
}

export function publicAssetUrl(extension, ...segments) {
  return versionedAssetUrl(base, directory, extension, ...segments);
}
