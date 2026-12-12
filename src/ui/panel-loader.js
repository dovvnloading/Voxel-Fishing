// Literal imports give Vite independent lazy entries without pulling panel
// builders into the HUD. Each builder accepts the common UI render arguments.
const imports = {
  journal: () => import('./journal.js').then(module => module.journalContent),
  fieldwork: () => import('./fieldwork.js').then(module => module.fieldworkContent),
  gear: () => import('./gear.js').then(module => module.gearContent),
  places: () => import('./places.js').then(module => module.placesContent),
  settings: () => import('./settings.js').then(module => module.settingsContent),
  environment: () => import('./environment.js').then(module => (_state, environment) => module.environmentContent(environment)),
  help: () => import('./help.js').then(module => module.helpContent),
};

export function createPanelLoader(loaders = imports) {
  const loaded = new Map();
  const pending = new Map();

  function load(name) {
    if (loaded.has(name)) return Promise.resolve(loaded.get(name));
    if (!Object.hasOwn(loaders, name)) return Promise.reject(new Error('Unknown panel: ' + name));
    if (!pending.has(name)) {
      const job = Promise.resolve().then(loaders[name]).then(render => {
        loaded.set(name, render);
        pending.delete(name);
        return render;
      }, error => {
        pending.delete(name);
        throw error;
      });
      pending.set(name, job);
    }
    return pending.get(name);
  }

  return {
    get: name => loaded.get(name),
    load,
    // Warm the actual modules, not just their network cache. Failures are
    // isolated so a failed background import cannot break the playable scene.
    prefetch: () => Promise.allSettled(Object.keys(loaders).map(load)),
  };
}
