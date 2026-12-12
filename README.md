# Stillwater

### A little escape.

A quiet voxel fishing game on an alpine lake. Cast from the cedar pier, watch for a dip in the float, and follow the fish through the shallows. Press **P** for a full-screen view of the lake.

**[Play Stillwater](https://dovvnloading.github.io/Voxel-Fishing/)**

![Willow Pier at golden hour. A lantern lights the cedar dock and the sun glitters on open water.](docs/screenshots/living-panorama.jpg)

[Pinehaven in autumn](docs/screenshots/living-pinehaven.jpg) · [Moonfall Cove in winter](docs/screenshots/living-moonfall.jpg) · [Phone layout](docs/screenshots/living-phone.jpg) · [From concept to gameplay](docs/production/alpine-lake.md)

## At the lake

- Morning mist drifts among the firs. Loons leave wakes beyond the casting lanes, lilies move on the water, and chimney smoke rises over the cabin.
- Watch the [float dip](docs/screenshots/living-cast.jpg), see the hooked fish turn beneath the surface, and [bring it alongside the pier](docs/production/landed-fish.md).
- Let time pass or choose dawn, daylight, golden hour or night. Look for stars, northern lights and fireflies after dark.
- Four seasons with changing foliage, blossoms, falling leaves, and snow.
- Each of the 23 species has a 3D model in the lake and an illustration in the journal. Learn their seasonal habitats, five fight styles, size-dependent resistance, stamina, hook timing and cast-distance preferences.
- A shore survey at each fishing spot. Follow clues to catch Willow Rudd, Sailfin Grayling and Moonveil Catfish. Each can also take a regular cast in its native waters.
- Three fishing spots: Willow Pier, Pinehaven (5 catches), and Moonfall Cove (12 catches).
- Rod, line, and lure upgrades, a fish journal, personal records, and browser-local saves.
- Fieldwork: thirteen optional expeditions with one-time token bonuses, a next-cast discovery forecast, one-click condition planning, and your last twelve catches with their location, season, time, rig, and range.
- A selectable soundtrack, lakeside ambience and fishing sounds that follow the cast and reel. Audio begins after a user gesture.
- Mouse, keyboard and touch controls. Choose a scenery detail level, reduce motion or take in the full lake in scenic view.

## How to play

1. Choose Near, Middle, or Far (keys 1–3), then click **Cast line** or press **Space**. You can also tap reachable water to aim manually. After two catches, try the free Float, Spinner, and Bottom rigs.
2. Wait for the float to dip and the **Fish biting!** cue. When using the Spinner, optionally twitch the lure in the marked green window to speed up the bite.
3. Click or press **Space** to hook the fish.
4. Hook early in the bite window for a small skill bonus. **Hold** to reel in the safe band; **release** for a dash or deep dive, keep gentle tension during a head shake, and reel during recovery. Large rare and legendary fish make one telegraphed final surge near landing. The first two catches are forgiving. Later, sustained red-line tension can break the line and prolonged slack can loosen the hook.
5. Once you have landed two fish, try changing the drag mid-fight. **Light** slips under load. Ease off to let tension fall before reeling again. **Normal** is the default on each hook. **Firm** retrieves faster during a lull but can snap a tight line.
6. Keep your catch or let it swim. Both choices earn the same tokens, survey progress and journal discovery. A clean hook and controlled fight together earn a permanent mastery mark after the first two catches.

The camera follows the line to the bank, then frames the fish at the surface. Press **C** or tap **Close / Wide** to change the view. Your choice lasts through the current catch. With reduced motion the camera cuts to a still view. Scenic mode remains separate.

### Reading the shore

Open **Shore survey** and choose an unmarked range. Land a fish at Near, Middle and Far at the same spot, in any order. Open that shore on the map and choose **Follow the rise** to set the spot, season, time, range and rig. This pauses automatic time. You make the cast and play the fight, including a final surge. If the fish gets away, cast again. After a reload, choose the trail again from the map. A successful landing closes that trail once and returns the spot to its normal odds.

Select a discovered fish in **Journal** to see where you caught it, its preferred rig and range, and your records. Existing saves get survey credit where the catch log records a location and range. Future records keep that information even after a catch leaves the log.

| Control | Action |
| --- | --- |
| Space | Cast, optional spinner twitch, hook, hold to reel |
| 1 / 2 / 3 | Near / Middle / Far between casts, Light / Normal / Firm drag in a fight |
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

GitHub Actions runs `npm run bake` before the Pages build and caches the result by source hash. To preview the same lighting locally, run it before starting Vite or building. Re-run after changing geometry, placement or lighting. The generated `public/lighting/lake.bin` is ignored by Git. Without the file the game uses the real-time path.

The bake traces six sun and moon positions, short-range ambient occlusion and lantern falloff through a shared basin grid and finer grids at the docks and cabin. The renderer blends them with the clock. Surface normals, weather, moving actors, emissive lights and water reflections still respond at runtime. Vegetation casts from its resting pose.

Vite builds a static `dist/` with relative asset paths. GitHub Actions tests, builds, and deploys to GitHub Pages on each push to `main`. The game uses procedural scenery and bundled illustrations, music and effects. No API keys, backend or third-party asset requests are needed. The [shore fish art notes](docs/production/shore-fish.json) include the image generator, prompts and export settings for the new plates.

**Bundle audit (WP-7.1):** `npm run build` automatically runs the production bundle-budget test (also available as `npm run test:bundle` after a build). Run `npm run bundle:report` to see raw and gzip bytes for each JS chunk and the initial, deferred and total JS sums. The entry budget is strictly below 300 KiB (307,200 raw bytes); the initial total also includes the eager Three.js vendor chunks. Panel modules are warmed after the first scene render, without blocking the cast controls. Once warming completes, opening those panels requires no further JavaScript requests. Existing art/audio loading and offline-reload behavior are unchanged.

### Formal verification

The [Lean 4 fieldwork model](formal/README.md) proves bounded expedition progress, one-time bonuses over arbitrary catch traces, and bounded catch history. A separate CI job checks the proofs and compares the executable specification with the JavaScript implementation. It requires no changes to the browser build.

### Modules

- `src/world.js` — batched voxel landscape, docks, cabin, angler, wildlife, and seasons.
- `src/atmosphere.js` — sky, stars, aurora, sun/moon lighting, and particles.
- `src/lake.js` — reflections, water normals, fishing line, bobber, ripples, splashes, and fish silhouettes.
- `src/fishing.js` — fishing state, species rules, progression, and validated saves.
- `src/shore-trails.js` — survey records, shore clues, and signature fight patterns.
- `src/landing.js` — catch framing, surface movement, and water-safe release routes.
- `src/fieldwork.js` — optional expeditions, validated progress, one-time rewards, and bounded catch history.
- `src/fight.js` — deterministic fish behavior profiles, hook timing, stamina, tension, slack, and fight outcomes.
- `src/angling.js` — water-safe cast presets, rig affinities and optional timed lure presentation.
- `src/timing.js` — frame-independent simulation and protection against long pauses.
- `src/audio.js` — Web Audio mixing, sound effects and synthesized fallback cues.
- `src/ui.js` / `src/interface.css` / `src/style.css` — responsive interface and journal.
- `src/main.js` / `src/viewport.js` — rendering, viewport-relative aiming, timing, settings, and integration.

**Species tracking:** Select a discovered fish in the journal and choose **Track this species**. The cast desk shows its live encounter odds, and Fieldwork compares reachable ranges, unlocked spots, rigs, seasons and light using the same selection math as a real cast. Apply the best conditions if you wish (automatic time pauses), then cast normally. A matching catch is marked on the receipt; the target remains selected for repeat attempts until you clear or replace it. Tracking persists with your journal, does not reveal unknown species and never changes rewards or fish-selection probabilities by itself.

Progress is saved only in the current browser. Clearing site data removes it; private browsing or blocked storage may limit persistence. Lower scenery detail is available for slower hardware.

The original repository's **AGPL-3.0** license is preserved. Three.js is MIT licensed; see its package license. Design direction: [DESIGN.md](DESIGN.md). Visual critique, fixes, and verification: [QA.md](QA.md).
