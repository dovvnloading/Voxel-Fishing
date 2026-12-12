# Stillwater from concept to gameplay

Willow Pier is the opening view. The player should be able to follow the planks to the angler and pick out the float in the reflected sunlight. The cabin, skiff and distant landing give the shoreline scale. The camera keeps the water clear of controls, with a separate field desk on desktop and a lower deck on phones.

## Watching the shore

The captures below document the earlier alpine pass. In the current build, turn off **Reduce motion** in Settings and watch the spruces, cattails, floating leaves and moored skiff at Willow Pier. Gentle detail keeps those animations and uses simpler submerged stones. Beautiful adds the refracted rock relief and depth effects.

## Matched views

| Before | Art direction | Playable build |
| --- | --- | --- |
| [![Original Willow Pier](willow-before.jpg)](willow-before.jpg) | [![Generated reference](willow-concept.png)](willow-concept.png) | [![Live Willow Pier](../screenshots/living-willow.jpg)](../screenshots/living-willow.jpg) |

The source was an unedited 1249 × 901 browser capture of commit `3136d93`, summer at 5:36 PM with the clock running. OpenAI ImageGen used that single frame as its reference. The generated PNG stays in the production notes. The playable view uses the same viewport and the fixed 5:30 PM golden hour preset, with the default zoom, middle range and field desk visible.

Only the landscape and angler in the study guide the art direction. The original charcoal interface, wordmark and paper illustrations remain in place. The game renders the mountains, lake, trees and buildings in Three.js. The [wider gameplay frame](../screenshots/living-panorama.jpg) shows how the overhanging aspen and cabin continue around the left bank.

## Reproduce the review

Run `npm run build` followed by `npm run preview`. Open the local address printed by Vite. Select the shore, season and light using the location and clock controls. Use **Middle** and the default wide fishing view for the matched camera. Press **Space** to cast, then again on the bite and hold to reel. Ease off on surges. The catch view follows the fish, and **Release** returns to the pier.

| Gameplay frame | What to inspect |
| --- | --- |
| [Willow Pier at 5:30 PM](../screenshots/living-willow.jpg) | The sun clears the saddle. The angler, lantern and rod tip have separate silhouettes. The bank has warm lit windows and the skiff sits below them. |
| [Bite at Willow Pier](../screenshots/living-cast.jpg) | The light path softens under the single red and cream float. Its moving eye anchors the line. |
| [Bluegill before the 3D model update](../screenshots/living-catch.jpg) | A 0.51 kg Bluegill earned 21 tokens on the test save. Look for the lower fin passing through the water and the ripples around the fish. |
| [Pinehaven at noon in autumn](../screenshots/living-pinehaven.jpg) | The outcrop and roots frame the landing. The dark channel opens toward the islet. |
| [Moonfall Cove at 11 PM in winter](../screenshots/living-moonfall.jpg) | A local lamp illuminates the angler. Snow settles on the terraces, with a clear lane into the moonlit water. |
| [Willow Pier on a narrow screen](../screenshots/living-phone.jpg) | The full sun and the cabin stay in view at 390 × 844. Switch to the far range and return to middle. |

These JPEGs are unedited captures from the local production build in the visible Codex browser. The phone view used viewport emulation. The review used a separate save for catches and travel. At 1249 × 901 on high detail, five-second samples during the final cast and release ranged from 58.2 to 60 fps, with an individual frame lasting 167 ms. Switching shores and seasons sometimes took longer. These measurements describe this browser session only.

See the [current landing stills](landed-fish.md) for the sculpted fish at all three shores.

## Rendering and tests

- `src/composition.js` fits the angler and cast in camera space. The tests project the landmarks, intersect the sun ray with the ridge geometry and check range presets and manual aim through zoom.
- `src/world/lakeside.js` adds the near tree limbs, broken spruce whorls, planted rock ledges, flowers and lamp halos. The same terrain height field feeds shore meshes and cast validation.
- `src/sky.js`, `src/atmosphere.js`, `src/forest.js` and `src/landscape.js` share the time of day and season. The water shader follows the light direction, local wind, cast disturbances and the current float.
- `src/finish.js` samples the current depth image to shade contact points, scatter sunlight through gaps in the trees and place mist between ridges. Gentle detail skips these effects.
- `src/world/loons.js` moves the birds and their wakes along paths outside casting range. The angler leans into the pull in `src/world/angler.js`. The fish’s submerged and exposed surfaces share the same moving body in `src/catch-fish.js`.
- `npm test` includes geometry, terrain, cedar and snow shader composition, cast clearance and glare tracking. `npm run build` also checks the entry budget, lazy panels, vendor split and offline cache.

## ImageGen prompt

This is the original prompt for the opaque reference image. The interface direction in its last paragraph was discarded.

Use the supplied screenshot of the running game Stillwater as the BEFORE image. Produce ONE full-bleed AFTER gameplay screenshot concept, same landscape aspect ratio, side panel on the right as in the original. Give this exact place an ambitious visual rebuild. Striking, luminous, tactile, beautiful high-end handcrafted 3D voxel adventure game, evocative of a miniature National Park at sunset. It must feel like a shippable real-time game with individual blocky modeled objects, convincing depth, faceted forms and careful lighting. No photorealism, no painterly brush strokes. A huge transformation in atmosphere, color and craftsmanship.

Preserve the recognizable perspective looking diagonally along the plank pier from bottom left to the angler near the lower left third, the tiny far landing on the left, little pine-covered rock islet and the mountain lake and alpine peaks. Reframe to let the player see more sky and the beautiful lit cedar log cabin with stepped shingled roof, amber paned windows and chimney smoke on the near left shore. A little moored wood skiff. Warm orange light on aged cedar planks, thick posts, loops of rope, glowing brass lanterns. Make the little voxel fisher larger and immediately readable with a straw hat, red scarf, green pack, angled fishing rod. Leave the middle right open for fishing. Flowering lily pads, cattails, tufts of sunlit wild grass, wet boulders and a few floating golden pollen motes frame the foreground. Gorgeous rich translucent turquoise-to-deep-jade lake, visible scattered stones underwater in shallows, dark vertical pine reflections and dancing little horizontal water glints. Densely layered forests of distinctive dark emerald stepped spruces and irregular clumps of amber deciduous foliage, side-lit golden tips and mossy terraced rock ledges, atmospheric bands of luminous peach mist, airy violet-blue layered angular mountains with snow catching light on the high facets, rich blue sky fading to apricot with streaks of lit clouds, tiny flock of birds. A shining warm low sun in the notch of the mountains at upper right, a brilliant broken path of golden light reflected down the rippling lake toward us. Cinematic soft glow, cool shadows, strong value grouping, exquisite sense of depth.

Keep the rightmost field desk separate from the world, re-design it to match the beauty of the scene. Elegant deep petrol green with fine antique gold linework, ivory typography, small brass engraved mountain and spruce crest above "STILLWATER", "Willow Pier", "5:30 PM", "Summer", "Ready to cast", illustrated feather lure, Near Middle Far range, a beautiful vermilion "Cast line" button and tidy journal, tackle and settings controls at the bottom. No other overlays, no title screen, no margins.
