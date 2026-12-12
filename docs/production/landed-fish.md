# Landed fish

These stills use the landing camera, terrain, water, lighting and colour grading from the game. Each frame shows a catch 2.42 seconds after landing, at the midpoint of that species’ length range. The renders use high detail at 936 × 700 with the desk hidden.

| Willow Pier at golden hour | Pinehaven at noon | Moonfall Cove |
| --- | --- | --- |
| ![Bluegill with a blue cheek and dark ear spot](../screenshots/landed-bluegill.jpg) | ![Brook Trout with red spots and pale fin edges](../screenshots/landed-brook-trout.jpg) | ![Crystal Sturgeon at dawn showing raised scutes and an underslung mouth](../screenshots/landed-crystal-sturgeon.jpg) |
| Bluegill | Brook Trout | Crystal Sturgeon at dawn |
| ![Yellow Perch with a spiny first dorsal fin](../screenshots/landed-yellow-perch.jpg) | ![Sailfin Grayling showing the coloured sail](../screenshots/landed-sailfin-grayling.jpg) | ![Moonveil Catfish at night with long barbels at the waterline](../screenshots/landed-moonveil-catfish.jpg) |
| Yellow Perch | Sailfin Grayling | Moonveil Catfish at night |

## How a catch is drawn

- [The model builder](../../src/fish-model.js) joins body sections along the spine. The field guide informed the proportions of the skull, eyes and jaw. A recessed seam separates the lips and tapers into the cheek. The sturgeon has a projecting snout with its mouth underneath.
- [The species profiles](../../src/fish-skin.js) control proportions and pigments. Fine mottling breaks up the scales, bars and spots along the curved body. Light follows the ridges of the fins as they fold. The original illustrations remain in the field guide and catch receipt.
- [The catch renderer](../../src/catch-fish.js) builds each species on first use and reuses the same mesh for the fight, landing and release. The exposed and refracted parts share their pose. The tackle follows the rigid part of the skull as the lower jaw moves.

The review placed each of the six pictured species in the caught state and drew one frame in the visible in-app browser. The game loop stayed off. The stills show shape, framing and water contact. They do not measure frame rate or show movement over time.
