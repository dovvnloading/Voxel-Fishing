# Stillwater — release review

## Shore motion

The visible production preview at Willow Pier used Gentle detail with Reduce motion off. I checked the canopy and flight against successive frames and saw no shader or JavaScript errors. Turning on Gentle for the first time caused a pause on this machine. That preset uses the lake bed texture and skips both per-pixel rock searches. Switching back to Beautiful restores the extra relief.

The earlier lighting review on a separate save included a 0.76 kg Silver Bream caught and released at sunset, Pinehaven at noon and Moonfall Cove on a winter night. The final motion review covered Willow Pier. For a repeat check, watch the seeds at the ends of the reeds, the skiff at its mooring, and the loons taking turns to dive. Enter Scenic view to watch the shore while the fishing clock is paused. Reduce motion holds the plants and birds in place.

## Alpine lake and waterline

[View the source still, art study and current gameplay captures](docs/production/alpine-lake.md). The local production preview used the original interface at normal gameplay settings. The review covered Willow Pier at sunset, Pinehaven in autumn daylight and Moonfall Cove on a winter night. A second pass checked the winter rock shelves at noon, the angler’s silhouette at Moonfall and the full sun on a 390 × 844 phone viewport.

On a separate development save, the Near, Middle and Far casts landed a Silver Bream, Reed Minnow and Bluegill respectively. The production playthrough included a 0.52 kg Yellow Perch and a 0.51 kg Bluegill. Both went back into the lake. Automated coverage includes shots at different zoom levels, crown placement on slopes, swimming paths and wake clearance, the angler’s stance, and the turn of the fish on its leader.

## Shore surveys and reel drag

This pass used a local Vite production preview in the visible Codex browser. The initial playthrough used normal encounter rolls, earned tackle upgrades, and the in-game map. The browser was set to Beautiful scenery. Both full and reduced motion were checked.

| Playthrough | Observed result |
| --- | --- |
| Willow Pier, summer dusk, Near, Spinner | Canceled the signature fight, retried, landed a 1.99 kg Willow Rudd and released it. The fifth catch unlocked Pinehaven. |
| Pinehaven, autumn dawn, Middle, Spinner | The 1.82 kg Sailfin Grayling opened with a dash and finished with a head shake. |
| Moonfall Cove, winter night, Far, Bottom | Catch 12 opened the cove. The 13.34 kg Moonveil Catfish opened and finished with dives. Releasing it completed all three shores. |
| Journal and forecast | Keyboard Back restored focus to the selected tile. Applying the Willow Rudd plan from Pinehaven moved to Willow Pier and matched the displayed 4% forecast. |

After refining the whisker mesh, a repeat catch used the existing diagnostic seed 43 in winter at night, on the Far preset with the Bottom rig. The second catfish used the ordinary encounter pool. The larger record and all three survey completions survived. The small-screen check on the repeat receipt showed no overflow at 320 × 568.

Measured the action button across casting, bite, reeling and cancellation in 320 × 568 and 390 × 844 portrait layouts and at 844 × 390 landscape. Verified the first-hook layout separately on a new journal at 390 × 844. These checks used browser viewport sizes. Physical touch devices and a public deployment were outside this pass.

## Earlier public build review

The game was deployed to GitHub Pages before visual review. The actual public build was inspected in Chrome at its normal 1920 × 855 viewport and at a 390 × 844 portrait viewport. Changes were then published and inspected again.

Final captures from the public build: [golden hour](docs/screenshots/stillwater-golden-hour.jpg), [night](docs/screenshots/stillwater-night.jpg), and [portrait](docs/screenshots/stillwater-portrait.jpg).

## Observed and corrected

| Observation | Correction |
| --- | --- |
| Daylight haze washed out the forest. | Reduced fog density, improved sky gradient, and separated sunlight from ambient fill. |
| Water highlights were broad and restless. | Reduced wave normal amplitude and reflection distortion; narrowed and softened highlights. |
| The first camera left too little sky. | Reframed the desktop view for the clouds, sun/moon, and aurora above the mountains. |
| The angler was clipped in portrait. | Added a responsive camera composition centered on the current fishing spot. |
| The cabin showed a blank wall and thick smoke. | Added glowing framed windows, softer smoke, shoreline detail, and a moored rowboat. |
| Click-to-hook could leave reeling held. | Separated click hooking from pointer/keyboard holds; added a regression test. |
| Dawn/dusk lighting snapped at boundaries. | Added continuous palette anchors and a smooth sun/moon blend; added continuity tests. |
| Manual time was not restored on refresh. | Saved the validated selected hour with the automatic-time preference. |
| Space intercepted non-game buttons. | Preserved native keyboard activation for journal, settings, and catch decisions. |
| Low frame rates stretched the fishing loop. | Decoupled simulation advancement from rendering while protecting against long pauses. |
| Small interface labels were difficult to read. | Increased text sizes and mobile tap targets; used two-column mobile journal and season grids. |

## Live browser checks

- The production game loads from the repository's GitHub Pages URL.
- Casting transitions through waiting and bite states.
- Space hooks a fish, holding reels it in, and release stops reeling.
- A complete catch produced a Yellow Perch, a journal discovery, and 17 tokens.
- Releasing the catch kept its reward and journal record.
- Reloading preserved both the discovery and token balance.
- The journal shows discovered species and undiscovered silhouettes.
- Time and season controls change the rendered environment.
- Night shows stars, moon, aurora, fireflies, warm windows, and dock lights.
- Winter changes trees, ground, roof, and particles.
- Desktop and portrait layouts remain usable; portrait keeps the angler visible.
- Quality options change rendering without resetting the fishing session.
- No runtime JavaScript or shader errors were observed in the supported Chrome session. A shadow-map deprecation warning from the first build was corrected.
- A separate browser with WebGL disabled displayed the graphics fallback correctly.

## Automated checks

All 18 Node tests pass. The suite covers the fishing cycle, hold/release controls, single reward settlement, saves, corrupt or blocked storage, first-catch difficulty, seasonal availability, travel unlocks, purchases, audio startup safety, palette continuity, midnight wrapping, consistent simulation at 10/60/240 fps, and resume protection. The production build and tests are deployment gates.

## Practical limits

This is a complete static browser game. Rendering speed depends on the browser and GPU. The live test session covers the default fishing spot and core interaction loop; unlock rules are exercised by automated tests. Progress is local to each browser. There is no account, server save, multiplayer service, or downloaded asset dependency.

An active-window frame-rate benchmark was not available in this environment: the connected test browser throttled animation callbacks to roughly one per second in the background across graphics settings, and the second browser had WebGL disabled. Those measurements do not establish foreground performance on a user's device. The simulation tests verify timing consistency at supplied frame intervals; they are not GPU benchmarks. No universal frame-rate guarantee is made. Quality controls are available in settings.


## Scene-first interface follow-up

PR #4 passed the production build, unit tests, targeted browser review, and 17-case environment review, then merged. A subsequent inspection of its actual CI screenshots (1501 × 505, 1920 × 855, and 390 × 844) found that the scene was unobstructed but the angler remained very small, the desktop desk was overly sparse, and idle-only layout checks did not exercise changing fishing controls.

The follow-up separates the close fishing composition from the original wide scenic camera, anchors the main action through phase changes, compacts the dock for short windows, and keeps the fishing state synchronized on input. Nearby water taps aim and cast; sky and land taps no longer unexpectedly start a cast. Menus restore keyboard focus and disable travel/upgrades when the current fishing phase prevents them.

Added checks project the player and float across 54 spot/viewport/zoom combinations and exercise a complete first catch in the production browser, including dock bounds and control collisions at desktop, landscape phone, and two portrait sizes, click-to-hook, hold/release, result resolution, focus return, and a viewport-relative cast. The new CI checks must pass before deployment; the previous screenshots are not evidence that this follow-up is visually verified.


## Fieldwork expansion — regression checklist

- Load a pre-expansion version-1 journal: existing tokens, tackle, location and discoveries remain; new expedition counters and recent catches start empty.
- Open Fieldwork from the journal or map, or use F. Check desktop and phone layouts, keyboard focus, scroll, forecast breakdown and mystery-species grouping.
- When the planner offers better conditions, apply the suggestion between casts; verify the chosen season, light, rig and reachable range. Changing light pauses automatic time. During a cast the apply button is disabled.
- Land three fish at Willow Pier; the third pays the expedition bonus once, including it in the receipt. Reload with a receipt still open, then check saved progress and tokens. Keep/release choices must not duplicate the payout.
- Change season or light while a cast is in progress; the catch log and expeditions must reflect the original cast conditions.
- Use the on-screen Spinner button during its ready window and verify the same timed-twitch result as Space.
- Automated coverage: tests/fieldwork.test.mjs and the production browser review script. The browser checks capture desktop/mobile Fieldwork panels and verify the spinner button and saved catch log.

Cross-check follow-up: added deterministic invalid-catch and manual-aim cases, exact 0/100% odds, a seeded real discovery-plan apply test on desktop and phone, an active-cast apply guard test, and a bonus-bearing receipt at 390×844. The receipt keeps the bonus compact and the mobile deck reserves space for both resolution controls and navigation.

CI repair: the portrait fight deck reserves room for the cancel control, and intrinsic grid tracks keep the footer separate from fishing controls even when the desk must scroll. The phone browser regression checks actual hit targets and navigation overlap, clicks the fight cancel button, and resolves a bonus receipt at phone size. The receipt assertion checks the rendered uppercase label and its accessible bonus description.


## Approaching fish — review gate

The encounter is a curved swim, with a soft procedural body and deforming tail, plus a feathered surface wake following the same curved path. The sampled body and wake envelopes avoid terrain; narrow casts use a smaller stationary cue where safe. A pause freezes the pose and tail; reduced motion is stationary for the rest of the cast. The existing bite cues remain authoritative.

- Unit coverage: curved path/tangent, body/wake terrain clearance, constrained fallback, spinner jumps, low frame rates, pause, reduced-motion transitions, arrival, phase cleanup, mask and mesh topology.
- Browser review captures the actual encounter in night desktop and golden-hour portrait play, pauses through the real settings control in the matching frame, and verifies that position, progress and tail phase do not drift during capture. Review the screenshots for readability, composition and believable motion before approval. Mesh diagnostics alone are not visual sign-off.
