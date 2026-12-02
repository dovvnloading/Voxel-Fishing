# Stillwater

### A little escape.

A peaceful voxel fishing game on an alpine lake. The fishing view stays clear of controls, with a separate field desk on desktop and compact bottom deck on phones. Scenic view expands the lake to full screen.

**[Play Stillwater](https://dovvnloading.github.io/Voxel-Fishing/)**

![Stillwater at golden hour, showing the reflective lake, voxel forest, cabin, and fishing pier.](docs/screenshots/stillwater-golden-hour.jpg)

![Stillwater after dark, with northern lights, stars, moonlit water, and warm cabin windows.](docs/screenshots/stillwater-night.jpg)

## At the lake

- Reflective, animated water, terraced shores, dense voxel forests, a cabin, mountain silhouettes, and warm dock lanterns.
- A drifting day/night cycle with dawn, daylight, golden-hour, and night presets; stars, northern lights, and fireflies after dark.
- Four seasons with changing foliage, blossoms, falling leaves, and snow.
- Twenty fish, including seasonal and nocturnal rarities.
- Three fishing spots: Willow Pier, Pinehaven (5 catches), and Moonfall Cove (12 catches).
- Rod, line, and lure upgrades, a fish journal, personal records, and browser-local saves.
- Locally synthesized water, wind, birds, and gentle fishing effects. Audio begins after a user gesture.
- Mouse, keyboard, and touch controls; quality, reduced-motion, and scenic-view options. The fishing camera keeps the angler and float visible; scenic mode uses a wide landscape view.

## How to play

1. Click **Cast line** or press **Space** to use the current aim, or tap nearby fishable water to aim and cast. Land and sky clicks do not cast.
2. Wait for the float to dip and the **Fish biting!** cue.
3. Click or press **Space** to hook the fish.
4. **Hold** to reel. **Release** when tension rises. Resting never loses progress.
5. Keep your catch or let it swim. Both choices earn the same tokens and journal discovery.

| Control | Action |
| --- | --- |
| Space | Cast, hook, hold to reel |
| Mouse / touch | Cast or hold the fishing button |
| J | Field journal |
| G | Tackle box |
| T | Time and season |
| M | Ambient sound |
| P / Escape | Scenic view / return |
| Mouse wheel / + / − | Camera distance |

No lives, bait costs, or currency penalty for a fish that swims away. Your first catch is especially forgiving.

## Development

Requires Node.js 24+ and a browser with WebGL 2.

```sh
npm ci
npm run dev
npm test
npm run build
```

Vite builds a static `dist/` with relative asset paths. GitHub Actions tests, builds, and deploys to GitHub Pages on each push to `main`. No API keys or backend are needed. All visuals and sounds are procedural; the game makes no third-party asset requests.

### Modules

- `src/world.js` — batched voxel landscape, docks, cabin, angler, wildlife, and seasons.
- `src/atmosphere.js` — sky, stars, aurora, sun/moon lighting, and particles.
- `src/lake.js` — reflections, water normals, fishing line, bobber, ripples, splashes, and fish silhouettes.
- `src/fishing.js` — fishing state, species rules, progression, and validated saves.
- `src/timing.js` — frame-independent simulation and protection against long pauses.
- `src/audio.js` — user-gesture-gated Web Audio synthesis.
- `src/ui.js` / `src/interface.css` / `src/style.css` — responsive interface and journal.
- `src/main.js` / `src/viewport.js` — rendering, viewport-relative input, timing, settings, and integration.

Progress is saved only in the current browser. Clearing site data removes it; private browsing or blocked storage may limit persistence. Lower scenery detail is available for slower hardware.

The original repository's **AGPL-3.0** license is preserved. Three.js is MIT licensed; see its package license. Design direction: [DESIGN.md](DESIGN.md). Visual critique, fixes, and verification: [QA.md](QA.md).
