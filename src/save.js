/** Versioned journal persistence. The game owns live progress; this module
 * only reads and writes JSON snapshots. Catalogs are supplied by the game. */
import { isRig } from './angling.js';
import { normalizeFieldwork } from './fieldwork.js';
import { TRAILS, validWaters } from './shore-trails.js';

export const SAVE_KEY = 'stillwater.save.v1';
const SAVE_VERSION = 1;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const integer = (v, fallback = 0, max = 1000000) => typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, max) : fallback;

// Version 1 is already current. Future migrations belong here, before validation.
const MIGRATIONS = new Map([
  [1, save => save],
]);

/** Migrate a detached JSON-compatible copy, never the caller's live journal. */
export function migrateSave(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const migrate = MIGRATIONS.get(value.version);
  if (!migrate) return null;
  return migrate(JSON.parse(JSON.stringify(value)));
}

function browserStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

export const SETTINGS_KEY = 'stillwater.settings.v1';

// Only a genuinely new settings record takes its default from the OS.
// Legacy records without a choice keep the original (full-motion) default.
// The caller uses the existing settings-save callback when needsSave is true.
export function readReducedMotionSetting({
  storage = browserStorage(),
  prefersReducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true,
} = {}) {
  const systemDefault = needsSave => ({ reducedMotion: Boolean(prefersReducedMotion()), needsSave });
  if (!storage) return systemDefault(false);
  let raw;
  try { raw = storage.getItem(SETTINGS_KEY); }
  catch { return systemDefault(false); }
  if (raw === null) return systemDefault(true);

  let settings;
  try { settings = JSON.parse(raw); }
  catch { return systemDefault(false); }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return systemDefault(false);
  if (typeof settings.reducedMotion === 'boolean') {
    return { reducedMotion: settings.reducedMotion, needsSave: false };
  }
  return { reducedMotion: false, needsSave: true };
}

function blankSave(fishCatalog) {
  return { version: SAVE_VERSION, coins: 0, totalCatches: 0, released: 0, streak: 0, bestStreak: 0, collection: {}, gear: { rod: 0, line: 0, lure: 0 }, spot: 'willow', rig: 'float', targetFishId: null, fieldwork: normalizeFieldwork(null,fishCatalog) };
}

function validateSave(value, fishCatalog, spots) {
  const clean = blankSave(fishCatalog);
  if (!value || typeof value !== 'object' || value.version !== SAVE_VERSION) return clean;
  clean.coins = integer(value.coins, 0, 1000000000);
  clean.totalCatches = integer(value.totalCatches);
  if (clean.totalCatches >= 2 && isRig(value.rig)) clean.rig = value.rig;
  clean.released = integer(value.released, 0, clean.totalCatches);
  clean.streak = integer(value.streak, 0, clean.totalCatches);
  clean.bestStreak = Math.max(clean.streak, integer(value.bestStreak, 0, clean.totalCatches));
  for (const key of ['rod', 'line', 'lure']) clean.gear[key] = integer(value.gear?.[key], 0, 3);
  for (const fish of fishCatalog) {
    const item = value.collection?.[fish.id];
    if (!item || typeof item !== 'object') continue;
    const count = integer(item.count);
    if (!count) continue;
    clean.collection[fish.id] = {
      fishId: fish.id, count,
      bestWeight: typeof item.bestWeight === 'number' && Number.isFinite(item.bestWeight) ? clamp(item.bestWeight, fish.weight[0], fish.weight[1]) : fish.weight[0],
      bestLength: typeof item.bestLength === 'number' && Number.isFinite(item.bestLength) ? clamp(item.bestLength, fish.length[0], fish.length[1]) : fish.length[0],
      firstCaught: typeof item.firstCaught === 'string' ? item.firstCaught.slice(0, 32) : '',
      lastCaught: typeof item.lastCaught === 'string' ? item.lastCaught.slice(0, 32) : '',
    };
    const record=clean.collection[fish.id];
    const waters=validWaters(item.waters,fish,count);
    if(waters.length)record.waters=Object.freeze(waters);
    if(item.mastered===true)record.mastered=true;
    if(item.rise===true&&Object.values(TRAILS).some(trail=>trail.id===fish.id))record.rise=true;
  }
  if (fishCatalog.some(fish => fish.id === value.targetFishId && clean.collection[fish.id])) clean.targetFishId = value.targetFishId;
  clean.fieldwork = normalizeFieldwork(value.fieldwork,fishCatalog);
  if (spots.some(spot => spot.id === value.spot && spot.unlock <= clean.totalCatches)) clean.spot = value.spot;
  return clean;
}

function prepareSave(value, fishCatalog, spots) {
  const migrated = migrateSave(value);
  return migrated === null ? null : validateSave(migrated, fishCatalog, spots);
}

/** Load once, then commit validated snapshots at the game's existing save points. */
export function createSaveStore({ storage = browserStorage(), fishCatalog, spots }) {
  let saved = blankSave(fishCatalog);
  let saveUnavailable = !storage;
  let raw;
  try { raw = storage?.getItem(SAVE_KEY); }
  catch {
    // A blocked read may conceal an existing journal. Never overwrite it
    // with this visit's in-memory progress, even if writes would succeed.
    saveUnavailable = true;
    storage = null;
  }
  if (raw) {
    try { saved = prepareSave(JSON.parse(raw), fishCatalog, spots) ?? saved; }
    catch { /* A malformed journal starts fresh; do not write during load. */ }
  }

  return {
    saved,
    get saveUnavailable() { return saveUnavailable; },
    write(value) {
      if (!storage) return false;
      try {
        const snapshot = prepareSave(value, fishCatalog, spots);
        if (snapshot === null) throw new Error('Unsupported save version');
        storage.setItem(SAVE_KEY, JSON.stringify(snapshot));
        saveUnavailable = false;
        return true;
      } catch {
        // Quota, serialization and other write failures do not roll back
        // progress. The next normal save can retry the latest live journal.
        saveUnavailable = true;
        return false;
      }
    },
  };
}
