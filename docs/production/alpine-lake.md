# Stillwater from concept to gameplay

Willow Pier is the opening view. The player should be able to follow the planks to the angler and pick out the float in the reflected sunlight. The cabin, skiff and distant landing give the shoreline scale. The camera keeps the water clear of controls, with a separate field desk on desktop and a lower deck on phones.

## Matched views

| Before | Art direction | Playable build |
| --- | --- | --- |
| [![Original Willow Pier](willow-before.jpg)](willow-before.jpg) | [![Generated reference](willow-concept.png)](willow-concept.png) | [![Live Willow Pier](../screenshots/alpine-willow.jpg)](../screenshots/alpine-willow.jpg) |

The source was an unedited 1249 × 901 browser capture of commit `3136d93`, summer at 5:36 PM with the clock running. OpenAI ImageGen used that single frame as its reference. The generated PNG stays in the production notes. The playable view uses the same viewport and the fixed 5:30 PM golden hour preset, with the default zoom, middle range and field desk visible.

The in-game cabin faces the water from a new spit. The shape of the shore and the spacing of the two dock lights accommodate the playable camera and casting lanes. The desk retains direct access to camera, sound and scenic controls. The game draws the landscape in Three.js, shades the lake in real time and renders the controls in HTML and CSS. The crest and tree line are local SVGs.

## Reproduce the review

Run `npm run build` followed by `npm run preview`. Open the local address printed by Vite. Select the shore, season and light using the location and clock controls. Use **Middle** and the default wide fishing view for the matched camera. Press **Space** to cast, then again on the bite and hold to reel. Ease off on surges. The catch view follows the fish, and **Release** returns to the pier.

| Gameplay frame | What to inspect |
| --- | --- |
| [Willow Pier at 5:30 PM](../screenshots/alpine-willow.jpg) | The sun clears the saddle. The angler, lantern and rod tip have separate silhouettes. The bank has warm lit windows and the skiff sits below them. |
| [Bite at Willow Pier](../screenshots/alpine-cast.jpg) | The light path softens under the single red and cream float. Its moving eye anchors the line. |
| [Rainbow Trout at the surface](../screenshots/alpine-catch.jpg) | The landed fish appears with the record and release controls. This 1.53 kg trout earned 28 tokens on the QA save. |
| [Pinehaven at noon in autumn](../screenshots/alpine-pinehaven.jpg) | The outcrop and roots frame the landing. The dark channel opens toward the islet. |
| [Moonfall Cove at 11 PM in winter](../screenshots/alpine-moonfall.jpg) | A local lamp illuminates the angler. Snow settles on the terraces, with a clear lane into the moonlit water. |
| [Willow Pier on a narrow screen](../screenshots/alpine-phone.jpg) | The controls sit below the scene. Check the far range and return to middle. |

All JPEGs are unedited captures from the visible in-app browser. The mobile review used viewport emulation. A Bluegill and a Rainbow Trout were hooked, landed and released on the separate late-game QA save. The rendering diagnostics reported 60 fps in three consecutive high-detail samples during the final Willow Pier run at 1249 × 901. Performance depends on the device and viewport. Startup and resizing can take longer than steady play.

## Rendering and tests

- `src/composition.js` fits the angler and cast in camera space. The tests project the landmarks, intersect the sun ray with the ridge geometry and check range presets and manual aim through zoom.
- `src/world/lakeside.js` adds the near tree limbs, broken spruce whorls, planted rock ledges, flowers and lamp halos. The same terrain height field feeds shore meshes and cast validation.
- `src/sky.js`, `src/atmosphere.js`, `src/forest.js` and `src/landscape.js` share the time of day and season. The water shader follows the light direction, local wind, cast disturbances and the current float.
- `src/finish.js` uses the current frame's depth for contact shading. Gentle detail skips its depth and light taps. `src/field-desk.css` styles the existing fishing controls.
- `npm test` includes geometry, terrain, cedar and snow shader composition, cast clearance and glare tracking. `npm run build` also checks the entry budget, lazy panels, vendor split and offline cache.

## ImageGen prompt

The built-in image tool used the original gameplay still with an opaque output.

Use the supplied screenshot of the running game Stillwater as the BEFORE image. Produce ONE full-bleed AFTER gameplay screenshot concept, same landscape aspect ratio, side panel on the right as in the original. Give this exact place an ambitious visual rebuild. Striking, luminous, tactile, beautiful high-end handcrafted 3D voxel adventure game, evocative of a miniature National Park at sunset. It must feel like a shippable real-time game with individual blocky modeled objects, convincing depth, faceted forms and careful lighting. No photorealism, no painterly brush strokes. A huge transformation in atmosphere, color and craftsmanship.

Preserve the recognizable perspective looking diagonally along the plank pier from bottom left to the angler near the lower left third, the tiny far landing on the left, little pine-covered rock islet and the mountain lake and alpine peaks. Reframe to let the player see more sky and the beautiful lit cedar log cabin with stepped shingled roof, amber paned windows and chimney smoke on the near left shore. A little moored wood skiff. Warm orange light on aged cedar planks, thick posts, loops of rope, glowing brass lanterns. Make the little voxel fisher larger and immediately readable with a straw hat, red scarf, green pack, angled fishing rod. Leave the middle right open for fishing. Flowering lily pads, cattails, tufts of sunlit wild grass, wet boulders and a few floating golden pollen motes frame the foreground. Gorgeous rich translucent turquoise-to-deep-jade lake, visible scattered stones underwater in shallows, dark vertical pine reflections and dancing little horizontal water glints. Densely layered forests of distinctive dark emerald stepped spruces and irregular clumps of amber deciduous foliage, side-lit golden tips and mossy terraced rock ledges, atmospheric bands of luminous peach mist, airy violet-blue layered angular mountains with snow catching light on the high facets, rich blue sky fading to apricot with streaks of lit clouds, tiny flock of birds. A shining warm low sun in the notch of the mountains at upper right, a brilliant broken path of golden light reflected down the rippling lake toward us. Cinematic soft glow, cool shadows, strong value grouping, exquisite sense of depth.

Keep the rightmost field desk separate from the world, re-design it to match the beauty of the scene. Elegant deep petrol green with fine antique gold linework, ivory typography, small brass engraved mountain and spruce crest above "STILLWATER", "Willow Pier", "5:30 PM", "Summer", "Ready to cast", illustrated feather lure, Near Middle Far range, a beautiful vermilion "Cast line" button and tidy journal, tackle and settings controls at the bottom. No other overlays, no title screen, no margins.
