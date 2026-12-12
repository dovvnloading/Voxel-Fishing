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

// The lake is a single shared scene: its seven world masters are visible
// from Willow as well as the remote banks (including seasonal snow).
// Only the spot-specific plates and journal illustrations are deferred.
// Keep the HTML preload list in sync with startupArtPlan (covered by tests).
export const ART_LOAD_PLAN = Object.freeze({
  desk: Object.freeze([
    'stillwater-print', 'graphite-cloth', 'log-paper', 'gray-stock', 'paper-label',
    'float-label', 'cloth-tab', 'rule', 'line-scale', 'float-pointer', 'float-mark'
  ]),
  world: Object.freeze(['cedar', 'cedar-normal', 'schist', 'schist-normal', 'meadow', 'spruce', 'snow']),
  willow: 'willow',
  remoteSpots: Object.freeze(['pines', 'moonfall']),
  journalGroup: 'fish',
});

export function startupArtPlan() {
  return [
    ...ART_LOAD_PLAN.desk.map(name => ['desk', name]),
    ['places', ART_LOAD_PLAN.willow],
    ...ART_LOAD_PLAN.world.map(name => ['world', name]),
  ];
}

export function isDeferredArt(group, name) {
  return group === ART_LOAD_PLAN.journalGroup ||
    (group === 'places' && ART_LOAD_PLAN.remoteSpots.includes(name));
}
