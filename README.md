# Stillwater

### A little escape.

A peaceful voxel fishing game on an alpine lake. A dedicated scene and separate field desk (bottom deck on phones) keep the water and angler clear of controls. Scenic view expands the lake to full screen.

**[Play Stillwater](https://dovvnloading.github.io/Voxel-Fishing/)**

![Stillwater at golden hour, showing the reflective lake, voxel forest, cabin, and fishing pier.](docs/screenshots/stillwater-golden-hour.jpg)

![Stillwater after dark, with northern lights, stars, moonlit water, and warm cabin windows.](docs/screenshots/stillwater-night.jpg)

## At the lake

- Reflective, animated water, terraced shores, dense voxel forests, a cabin, mountain silhouettes, and warm dock lanterns.
- A drifting day/night cycle with dawn, daylight, golden-hour, and night presets; stars, northern lights, and fireflies after dark.
- Four seasons with changing foliage, blossoms, falling leaves, and snow.
- Twenty fish, including seasonal and nocturnal rarities, with five fight archetypes, size-dependent resistance, telegraphed runs, stamina, hook timing, and cast-distance preferences.
- Three fishing spots: Willow Pier, Pinehaven (5 catches), and Moonfall Cove (12 catches).
- Rod, line, and lure upgrades, a fish journal, personal records, and browser-local saves.
- Fieldwork: thirteen optional expeditions with one-time token bonuses, a next-cast discovery forecast, one-click condition planning, and your last twelve catches with their location, season, time, rig, and range.
- Locally synthesized water, wind, birds, and gentle fishing effects. Audio begins after a user gesture.
- Mouse, keyboard, and touch controls; quality, reduced-motion, and scenic-view options. The fishing camera keeps the angler and float visible; scenic mode uses a wide landscape view.

## How to play

1. Choose Near, Middle, or Far (keys 1–3), then click **Cast line** or press **Space**. You can also tap reachable water to aim manually. After two catches, try the free Float, Spinner, and Bottom rigs.
2. Wait for the float to dip and the **Fish biting!** cue. When using the Spinner, optionally twitch the lure in the marked green window to speed up the bite.
3. Click or press **Space** to hook the fish.
4. Hook early in the bite window for a small skill bonus. **Hold** to reel in the safe band; **release** for a dash or deep dive, keep gentle tension during a head shake, and reel during recovery. Large rare and legendary fish make one telegraphed final surge near landing. The first two catches are forgiving. Later, sustained red-line tension can break the line and prolonged slack can loosen the hook.
5. Keep your catch or let it swim. Both choices earn the same tokens and journal discovery.

The camera smoothly moves behind and above your angler when you hook a fish, following it to the bank. Press **C** or tap **Close / Wide** at any time to change the view without ending the cast. A manual switch is respected through the current catch; once it is kept, released, or lost, the camera returns to the view selected before casting. Scenic mode remains separate.

| Control | Action |
| --- | --- |
| Space | Cast, optional spinner twitch, hook, hold to reel |
| 1 / 2 / 3 | Near / Middle / Far cast |
| R | Cycle unlocked rigs |
| Mouse / touch | Aim a cast in reachable water, or hold the fishing button |
| Escape (while fishing) | Retrieve the line / let the hooked fish go |
| J | Field journal |
| F | Fieldwork: expeditions, forecast, and recent catches |
| G | Tackle box |
| T | Time and season |
| M | Ambient sound |
| C / Close–Wide button | Toggle over-the-shoulder fishing view |
| P / Escape | Scenic view / return |
| Mouse wheel / + / − | Camera distance |

**Tackle strategy:** Float is balanced; Spinner favors trout and bass, with fast takes and a shorter bite window; Bottom favors deep-dwelling fish such as carp and koi, with longer waits and more forgiving bites. All eligible species remain possible with every rig. Discovered fish list their preferred cast distance and rig in the journal.

No lives, bait costs, or currency penalty for a fish that swims away. Your first catch is especially forgiving.

**Fieldwork:** Open the Journal or Lake map, then Fieldwork (or press F). Expeditions have no deadlines and award bonuses only once; keeping and releasing count equally. Your forecast uses the same weighted species pool as the actual simulation, including your lure, rig, range, season, time, location, and existing discoveries. It suggests the best next-cast discovery conditions at the current spot, without naming undiscovered fish. Applying a suggestion is optional and only possible between casts. Changing the light via a suggestion pauses automatic time, just like a manual light preset. The log and expedition counters start with catches landed after this update; existing catches, tokens, gear, and journal records remain unchanged.

## Development

Requires Node.js 24+ and a browser with WebGL 2.

```sh
npm ci
npm run dev
npm test
npm run build
```

Vite builds a static `dist/` with relative asset paths. GitHub Actions tests, builds, and deploys to GitHub Pages on each push to `main`. No API keys or backend are needed. All visuals and sounds are procedural; the game makes no third-party asset requests.

**Bundle audit (WP-7.1):** `npm run build` automatically runs the production bundle-budget test (also available as `npm run test:bundle` after a build). Run `npm run bundle:report` to see raw and gzip bytes for each JS chunk and the initial, deferred and total JS sums. The entry budget is strictly below 300 KiB (307,200 raw bytes); the initial total also includes the eager Three.js vendor chunks. Panel modules are warmed after the first scene render, without blocking the cast controls. Once warming completes, opening those panels requires no further JavaScript requests. Existing art/audio loading and offline-reload behavior are unchanged.

### Formal verification

The [Lean 4 fieldwork model](formal/README.md) proves bounded expedition progress, one-time bonuses over arbitrary catch traces, and bounded catch history. A separate CI job checks the proofs and compares the executable specification with the JavaScript implementation. It requires no changes to the browser build.

### Modules

- `src/world.js` — batched voxel landscape, docks, cabin, angler, wildlife, and seasons.
- `src/atmosphere.js` — sky, stars, aurora, sun/moon lighting, and particles.
- `src/lake.js` — reflections, water normals, fishing line, bobber, ripples, splashes, and fish silhouettes.
- `src/fishing.js` — fishing state, species rules, progression, and validated saves.
- `src/fieldwork.js` — optional expeditions, validated progress, one-time rewards, and bounded catch history.
- `src/fight.js` — deterministic fish behavior profiles, hook timing, stamina, tension, slack, and fight outcomes.
- `src/angling.js` — water-safe cast presets, rig affinities and optional timed lure presentation.
- `src/timing.js` — frame-independent simulation and protection against long pauses.
- `src/audio.js` — user-gesture-gated Web Audio synthesis.
- `src/ui.js` / `src/interface.css` / `src/style.css` — responsive interface and journal.
- `src/main.js` / `src/viewport.js` — rendering, viewport-relative aiming, timing, settings, and integration.

**Species tracking:** Select a discovered fish in the journal and choose **Track this species**. The cast desk shows its live encounter odds, and Fieldwork compares reachable ranges, unlocked spots, rigs, seasons and light using the same selection math as a real cast. Apply the best conditions if you wish (automatic time pauses), then cast normally. A matching catch is marked on the receipt; the target remains selected for repeat attempts until you clear or replace it. Tracking persists with your journal, does not reveal unknown species and never changes rewards or fish-selection probabilities by itself.

Progress is saved only in the current browser. Clearing site data removes it; private browsing or blocked storage may limit persistence. Lower scenery detail is available for slower hardware.

The original repository's **AGPL-3.0** license is preserved. Three.js is MIT licensed; see its package license. Design direction: [DESIGN.md](DESIGN.md). Visual critique, fixes, and verification: [QA.md](QA.md).
