# Bundled real assets (taken from the internet)

These files were downloaded from public GitHub repositories and are committed
to this repo so the game — including the `.exe` build — works fully offline.
Everything not listed here (the three drivable procedural rally cars,
canvas-generated gravel/mud, synthesised audio) is generated in code.

## three.js examples, r160 — MIT License (github.com/mrdoob/three.js)

| File | Source path | Used for |
|---|---|---|
| `hdri/blouberg_sunrise_2_1k.hdr` | `examples/textures/equirectangular/` | Finland HDRI reflections |
| `hdri/venice_sunset_1k.hdr` | `examples/textures/equirectangular/` | Monte Carlo HDRI reflections |
| `models/ferrari.glb` | `examples/models/gltf/ferrari.glb` | Real Ferrari parked at the start |
| `textures/grasslight-big.jpg` | `examples/textures/terrain/` | Photographic grass diffuse on the terrain |
| `textures/grasslight-big-nm.jpg` | `examples/textures/terrain/` | Matching grass normal map |

## BabylonJS/Assets — CC BY 4.0 (github.com/BabylonJS/Assets)

Attribution: Babylon.js Assets contributors, <https://github.com/BabylonJS/Assets>

| File | Source path | Used for |
|---|---|---|
| `hdri/forest.hdr` | `ibl/forest.hdr` | Wales HDRI reflections |
| `hdri/evening_road_01_puresky_1k.hdr` | `ibl/evening_road_01_puresky_1k.hdr` | Extra sky (fallback) |
| `models/babylon-car.glb` | `meshes/car.glb` | Demo car parked at the start |
| `textures/tree.png` | `textures/tree.png` | Photographic tree billboards (near/mid range) |
| `textures/rock.png`, `textures/rockn.png` | `textures/` | Rock diffuse + normal map |
| `textures/rockyGround_basecolor.png`, `rockyGround_normal.png`, `rockyGround_metalRough.png` | `textures/` | Rocky ground PBR set (Monte Carlo shoulder) |
| `textures/sand.jpg` | `textures/sand.jpg` | Sandy shoulder (Finland) |
| `textures/dirt.jpg` | `textures/dirt.jpg` | Muddy shoulder (Wales) |
| `textures/asphalt_02_diff_1k.jpg`, `asphalt_02_rough_1k.jpg` | `meshes/TrafficCone/` | Photographic asphalt PBR for the tarmac road |

## Khronos glTF Sample Models — CC BY 4.0 (github.com/KhronosGroupArchives/glTF-Sample-Models)

Attribution: Cesium, <https://cesium.com>

| File | Source path | Used for |
|---|---|---|
| `models/cesium-milk-truck.glb` | `2.0/CesiumMilkTruck/glTF-Binary/` | Milk truck parked at the start (service vehicle) |

CDN copies of the HDRIs remain in `src/core/AssetLoader.js` only as
fallbacks if the bundled files are ever missing.
