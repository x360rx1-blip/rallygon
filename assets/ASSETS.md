# Bundled real assets (taken from the internet)

These files were downloaded from the official **three.js** repository
(<https://github.com/mrdoob/three.js>, tag `r160`, MIT License) and are
committed to this repo so the game — including the `.exe` build — works
fully offline:

| File | Source in three.js r160 | Used for |
|---|---|---|
| `hdri/blouberg_sunrise_2_1k.hdr` | `examples/textures/equirectangular/` | Real sunrise HDRI → environment reflections on car paint/glass/chrome |
| `hdri/venice_sunset_1k.hdr` | `examples/textures/equirectangular/` | Second real HDRI (fallback) |
| `models/ferrari.glb` | `examples/models/gltf/ferrari.glb` | Real 3D sports car parked by the start arch (visible in the menu background) |
| `textures/grasslight-big.jpg` | `examples/textures/terrain/` | Photographic grass diffuse for the terrain |
| `textures/grasslight-big-nm.jpg` | `examples/textures/terrain/` | Matching grass normal map |

Everything else (procedural rally cars, canvas-generated gravel/asphalt/mud,
synthesised engine audio) is generated in code and listed as such in the
README. CDN copies of the HDRIs remain in `src/core/AssetLoader.js` only as
fallbacks if the bundled files are ever missing.
