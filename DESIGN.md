# Stillwater — development direction

## Experience

A complete, immediately playable browser fishing retreat. The lake is the hero: a gently elevated oblique camera, rich voxel forests and terraced shorelines, soft atmospheric mountains, dimensional water, warm dock details, and a living sky. Controls stay quiet and the first cast takes one action.

## Art direction

- Warm ivory typography, restrained dark teal panels, subtle brass and sage accents.
- Hand-built procedural voxel scenery, batched for browser performance; no downloaded art dependency.
- Animated reflective lake, glancing highlights, shoreline ripples, fish shadows, bobber rings, splashes, drifting motes, and fireflies.
- Continuous time with dawn, daylight, golden hour, and night presets. Clouds by day, stars and aurora after dark.
- Spring blossoms, summer greens, autumn amber, and winter snow; lighting and weather adapt with the season.
- A dedicated uninterrupted scene beside a matte field desk on desktop and above a compact bottom deck on phones. The rig selector, spinner timing, fight meters and catch receipts stay inside the desk. Scenic view expands the canvas to full screen.

## Play loop

1. Cast with a click, tap, or Space.
2. Watch the float and listen for a bite.
3. Hook the fish during the bite window. Hold to reel in the safe band, read the fish's tell, release during the run, then reel on recovery.
4. Record the catch, keep or release it, and earn gentle progression.
5. Discover seasonal species, improve gear, and open new fishing spots.

The first two catches teach the basic rhythm without sustained-slack penalties or runs. Later fights use five species archetypes, variable size, distance-based habitat preferences, and stamina. Sustained high tension can snap the line; prolonged slack can loosen a hook. A clean hook and controlled fight each grant two bonus tokens. Aborting before a bite is free; abandoning a bite or fight resets the catch streak but never costs tokens. Tackle is fixed for the active cast. Advanced fish choose between a lateral dash that pays out some line, a sustained dive that releases pressure more slowly, and a head shake that can loosen a slack hook. Telegraphs identify the coming attack in text and audio. Large rare and legendary fish perform one final, telegraphed surge after 82% retrieval; the player cannot land them until that run resolves. There is no death, consumable bait, or currency loss for a missed bite. An illustrated journal, three locations, gear upgrades, and local saved progress give short sessions continuity.

After two catches, three reusable rigs introduce a tactical choice: Float is balanced, Spinner favors fast runners and head shakers with a shorter hook window, and Bottom favors deep-pull and elusive fish with a slower approach and longer window. All eligible fish remain possible; no consumables or new economy are required. A well-timed optional spinner twitch accelerates the approach, an early twitch briefly delays it, and passive spinner fishing remains viable. Near, Middle and Far presets are terrain-validated at each spot and can be selected without a pointer. Journal entries expose preferences only after discovery.

## Fieldwork

Optional expeditions give anglers reasons to explore all the cast ranges, rigs, seasons, and fishing spots, without adding deadlines or punishments. Bonuses and a bounded recent-catch log are saved atomically with each landed catch; keep and release choices have identical rewards. Older version-1 saves remain compatible. Conditions are captured at cast time so changes during a cast never rewrite its history. The journal and map link to a field desk with exact next-cast odds, undiscovered fish grouped without spoilers, and an optional best-discovery recommendation constrained to reachable cast ranges and unlocked rigs at the current spot. All forecast math shares the selection weights and never consumes gameplay randomness.

Discovered fish can be tracked as optional repeat-catch targets. The same forecast weights power exact encounter odds and a cross-location plan restricted to unlocked spots and terrain-validated ranges. Applying the plan changes conditions and pauses automatic time without casting for the player. The target is saved with the journal and matching catches are acknowledged on the receipt, with no additional currency, guarantees or penalties.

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


### The approaching fish

A species-neutral underwater silhouette appears gradually, follows a bowed swim path, flexes its tail, and slows to the float. A pair of feathered surface crests follows its path rather than sliding as a rigid decal. Terrain sampling protects the body and wake footprint; narrow casts and reduced motion use a stationary cue where safe. Pausing freezes the encounter, and re-enabling motion applies on the next cast. Presentation follows the existing cast progress without selecting fish, consuming gameplay randomness or altering bite windows, rewards or controls.


### Water and tackle detail

A symmetric shoreline-distance texture (not physical depth) controls reflected shallows, restrained moving caustic patterns and wind-driven bank crests. Feathered ripples stretch along a moving line, stop growing near shore, and share a bounded pool. Ambient shadows use prevalidated swim loops, and glints stay in water. Float, spinner and bottom rigs have distinct settling, nibble and twitch motions; slack line sags and bows, a loaded line straightens, and the attachment follows the actual tilted float. Dash, dive and head-shake attacks have distinct body motion; a separate submerged silhouette makes dives legible without leaking a species before hooking. The hooked and landed fish model uses the same measured length as the journal. These visual refinements do not change RNG, forecast weights, hook windows, fight difficulty, rewards or save format. Reduced-motion settings dampen new effects; the paused encounter remains independent of ambient water time.


### Responsive water

The eight most recent visible wave crests (six on mobile, four at low quality) perturb the actual water normal before reflected imagery, sun highlights and Fresnel are evaluated. The same crest radius and rotation drive the feathered mesh, so the shading and geometry agree. Retrieval draws a short, bank-aware pair of feathered crests from the actual float path, with finite history and no wake during reduced-motion play. Splash droplets make a few smaller contact rings; their deterministic visual random stream is independent of catch selection. The encounter clock freezes retrieval and tail motion during pauses, while ambient water remains alive. Fish pitch during dives and keep a continuous tail phase across attack changes. No simulation, forecast, save or economy changes.


### Shallow habitat and physically connected tackle

A deterministic mipmapped substrate atlas adds mottled sediment, faceted gravel relief and sparse underwater fronds to shallow water scattering. Distance to shore, daylight, viewing angle and distance attenuate the detail; the existing reflective surface remains dominant at grazing angles. Four seasonal profiles smoothly adjust sheltered wind ripple strength, clarity, plant cover and vegetation color without changing the authored basin or encounter weights. Seven anatomical swim styles cover the twenty species, layered over the existing combat archetypes rather than changing combat. The main line attaches to a modeled eyelet and a separate short leader runs from the float to reusable hook, spinner blade or sinker hardware. After hooking, the leader terminates at the illustrated fish's measured, transformed snout; the opaque surface naturally hides submerged geometry. These additions are purely presentational and preserve the save format and game balance.


### Adaptive fights and skillful recoveries

After the first two catches, the first attack still follows the fish's natural archetype weights. Subsequent choices respond to a smoothed history of reel pressure: sustained pressure favors dash/dive, while low pressure favors a head shake. Repeating the previous attack is less likely but never impossible. The same telegraph precedes every attack and no extra random draw is introduced.

Each attack measures the proportion of simulation time spent responding appropriately: yield line to a dash or dive; keep gentle tension through a head shake. Reading at least 70% of the attack creates an opening, spending up to 8% additional stamina (scaled by archetype) and increasing the existing recovery retrieval multiplier by up to 25%. The existing fight message acknowledges the opening. An imperfect read adds no new failure condition or penalty. Tutorial fights, rig affinities, encounter forecasts, reward formulas and the version-1 save schema remain unchanged. Tune feel through browser playtests rather than treating scripted landability as proof of balance.


### Compliant tackle and cohesive fight feedback

The existing radial retrieval controller now shares an effective line geometry with an inertial, critically damped transverse swim response. Lateral motion and depth changes introduce a deliberately bounded elastic load correction (disabled during tutorial fights); extension, deployed length, reel-in and drag payout rates are derived in simulation time. This is a reduced-order gameplay model, not a full 3D hydrodynamics or rope solver. Cast distance sets the scale without changing encounter weights. Rod load and quiver, line vibration, float position, reel cadence, drag audio and moving sound pan use the shared tackle state. The float moves in a fixed cast frame, with swept wet-path checks and a connected-water fallback. Reduced motion removes quiver and line vibration; pause stops simulated movement and cranking. Successful reads are acknowledged in the desk and audio without new controls. The version-1 save format and reward formulas are unchanged.


### Landing integrity and tackle audit

Advanced fights now distinguish reaching the bank from landing: the fish must finish its current attack, the line must be below dangerous load, and the angler must reel to finish. The first two catches retain their original landing rules. This resolves a native regression where boosted recovery allowed a reckless finish. Low-load tackle now models actual excess deployed length, mutually exclusive with elastic extension. The rod crank uses accumulated simulation rotation rather than render time, and no reel/drag cue plays at a standstill. Physical horizontal motion stays the same in reduced-motion mode; secondary tremors remain suppressed. The cast frame uses the same angler origin as the simulation, event metadata is captured at transitions, and the final float position is swept through connected water. The original regression test remains unchanged. Native CI and real browser review are required before release.


### Stabilization: render and landing quality gate

Visual review of the preceding PR artifacts found a blank mobile fight canvas despite green workflow status, an invisible stamina fill caused by undefined theme tokens, adjacent retrieval labels, and a compact catch illustration squeezed to almost no height. Buffer resize and pixel-ratio changes are now committed in the animation callback that renders the new buffer; layout observers update camera framing without clearing the canvas. Browser screenshots measure only the rendered lake, including combat and catch frames, and assert meter fill and compact catch illustration size. The catch receipt is the only fieldwork-completion acknowledgement during landing, avoiding a duplicate toast over the controls. Compact fight cues retain the response instruction without adding a new HUD row.

Safe landing now requires some actual line load (16–76%) as well as a completed attack. A tiny press cannot erase accumulated slack or restore hook security while the line is still loose. Retrieval while slack remains possible but inefficient. The simulation and visual projection share one radial retrieval function with a 3.2-unit minimum landing radius; this leaves more space off the pier without changing encounter probabilities. The dock meshes and fishing obstacle checks now use the same authored footprints; water beneath a deck is no longer a legal tackle position. A sub-millimetric movement deadband avoids shoreline fallback creep. These are repairs to existing systems, not new features. The line remains a deliberately approximate gameplay proxy, and the screenshot tests are not a substitute for human feel/audio review.
