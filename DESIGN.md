# Stillwater — development direction

## Experience

A complete, immediately playable browser fishing retreat. The lake is the hero: a gently elevated oblique camera, rich voxel forests and terraced shorelines, soft atmospheric mountains, dimensional water, warm dock details, and a living sky. Controls stay quiet and the first cast takes one action.

## Art direction

- Warm ivory typography, restrained dark teal panels, subtle brass and sage accents.
- Hand-built procedural voxel scenery, batched for browser performance; no downloaded art dependency.
- Animated reflective lake, glancing highlights, shoreline ripples, fish shadows, bobber rings, splashes, drifting motes, and fireflies.
- Continuous time with dawn, daylight, golden hour, and night presets. Clouds by day, stars and aurora after dark.
- Spring blossoms, summer greens, autumn amber, and winter snow; lighting and weather adapt with the season.
- A dedicated, uninterrupted scene beside a matte field desk on desktop and above a compact bottom deck on phones. No ordinary controls, catch receipts or menus overlap the world. Scenic view expands the canvas to full screen.

## Play loop

1. Cast with a click, tap, or Space.
2. Watch the float and listen for a bite.
3. Hook the fish, then hold to reel and release to ease tension.
4. Record the catch, keep or release it, and earn gentle progression.
5. Discover seasonal species, improve gear, and open new fishing spots.

The loop is forgiving. There is no death, consumable bait, or currency loss for a missed bite. An illustrated journal, three locations, gear upgrades, and local saved progress give short sessions continuity.

## Implementation

Vite and Three.js, static GitHub Pages deployment, no backend. Modules separate the scene, water and atmosphere, scenery, pure gameplay state, audio, and the DOM interface. Save data is versioned and sanitized. Audio starts only after a user gesture.

## Delivery gates

- Production build passes.
- Gameplay state, reward, and save tests pass.
- A real browser can cast, hook, reel, resolve a catch, and open journal/settings.
- Day, night, seasons, and mobile composition receive visual inspection.
- Publish on GitHub Pages, inspect the deployed game, fix visible defects, and publish the reviewed version.

## Scope and quality

Aim for a polished, cohesive playable release with a strong artistic identity. AAA is an ambition for care and presentation, not a claim of studio-scale content or hardware coverage.
