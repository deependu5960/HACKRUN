# BillBoard Takeover — Complete Technical Architecture & Mechanics Blueprint

This document explains **every folder, module, rendering stage, physics formula, collision layer, lighting optimization, and UI subsystem** powering **BillBoard Takeover**.

---

## 1. High-Level Folder Structure

```text
BillBoardTakeover/
├── index.html                    # Canvas host, loading screen, HUD, speedometer, minimap, grade panel
├── package.json                  # Runtime dependencies only: three (^0.174.0), vite (^6.2.0)
├── vite.config.js                # ES2020 build target, relative base ('./'), assetsInlineLimit: 0
├── README.md                     # Quick-start & controls reference
├── ARCHITECTURE.md               # This full technical blueprint
├── public/
│   ├── models/
│   │   ├── city.glb              # 47.9 MB optimized 7×7 metropolis (textures compressed, 0 mesh loss)
│   │   └── car.glb               # 11.6 MB Supra MK5 (exterior body untouched, wheels split at runtime)
│   └── textures/
│       └── indian_ogs_logo.jpg   # Official INDIAN OGs artwork (back-wall gallery poster)
└── src/
    ├── main.js                   # App bootstrap, WebGL renderer, follow camera, 30 FPS game loop, HUD wiring
    ├── config.js                 # Quality presets (Low/Medium/High) & spawn coordinates (SPAWN_POS)
    ├── style.css                 # Dark glass HUD, neon SVG speedometer, circular radar, map modal
    ├── core/
    │   ├── cityManager.js        # Tile-wise LOD culling, clutter hiding, PBR material fixes, OLED billboard
    │   ├── look.js               # Procedural asphalt/road helper textures & look-dev utilities used by cityManager
    │   ├── carController.js      # Vehicle physics, wheel splitting, suspension rig, lag-free headlights
    │   ├── collision.js          # Dual-layer grid + 0.5m exact prop grid + groundY + road realign
    │   ├── nightLighting.js      # Night sky dome, PMREM envMap, streetlamp pools, park/sidewalk/tree glow
    │   └── colorGrading.js       # HalfFloat HDR EffectComposer -> Bloom -> AgX Output -> ColorGradeShader
    ├── world/
    │   ├── garageManager.js      # Photorealistic flagship showroom, 6 turbine fans, gallery poster, auto gate
    │   ├── estateBuilder.js      # Procedural PBR textures (wall/floor/paver/window), Grand Mansion, curbs
    │   └── cityWall.js           # Outer concrete retaining wall, hazard stripe & DANGER signage
    └── ui/
        ├── minimap.js            # One-shot 768×768 orthographic satellite bake + circular radar + M map
        └── navigation.js         # Street-grid Manhattan GPS route generator to Billboard (0, 0)
```

---

## 2. System Boot & Frame Pipeline

### 2.1 Startup Sequence (`src/main.js` → `loadAssets()`)

```mermaid
flowchart TD
    A["index.html + main.js boot"] --> B["Init WebGLRenderer (AgX, pixelRatio cap)"]
    B --> C["Create SkyDome, PMREM EnvMap & Night Fill Lights"]
    C --> D["Load car.glb -> CarController.initFromGltf()"]
    D --> E["Load city.glb -> CityManager.initFromGltf()"]
    E --> F["GarageManager.clearOppositeBlocks(cityRoot)"]
    F --> G["GarageManager.initEstates() (G1 + G2)"]
    G --> H["CityCollision.buildFromCity() (2m + 0.5m exact grids + groundSurfaces)"]
    H --> I["GarageManager.registerColliders() (dense 0.75m estate sealing)"]
    I --> J["buildCityPerimeterWall() (outer concrete wall + DANGER signs)"]
    J --> K["NightLightingManager.init() (lamps, park, sidewalks, trees, TV dot)"]
    K --> L["RouteNavigator.update(spawn)"]
    L --> M["MinimapController.bakeSatelliteMap() (one-shot 768x768 ortho render)"]
    M --> N["applyQuality(DEFAULT_QUALITY = 'high')"]
    N --> O["Start 30 FPS Capped requestAnimationFrame Loop"]
```

### 2.2 Per-Frame Game Loop (`animate(now)`)

1. **FPS Throttle**: Skips frames until `elapsed >= (1000 / currentQuality.fpsCap) - 1` (default **`30 FPS`** cap to keep weak laptops cool & steady).
2. **`dt` Clamp**: `Math.min((now - lastTickTime) / 1000, 0.05)` prevents physics teleporting after tab switches.
3. **`carController.update(dt)`**: Steering, progressive torque, lateral grip/drift, collision resolve, ground-height tracking, suspension pitch/roll, wheel spin/steer.
4. **`cityManager.update(pos, quality)`**: Tile-wise visibility & small-prop distance culling.
5. **`garageManager.update(dt, pos)`**: Spins all 12 industrial wall turbine fans (6 per garage), breathes cove glow, slides the outer dual-leaf estate front gate open/closed on proximity.
6. **`nightLighting.update(dt, pos, heading)`**: Moves the fixed pool of dynamic road/tree `PointLight`s ahead of the car (zero shader recompilation!) and pulses the red TV indicator dot beneath the Billboard.
7. **`updateFollowCamera(dt)`**: Clamped speed spring, lateral turn swing, mouse free-look with auto-recenter, dynamic FOV kick, high-speed micro-vibration, and smooth **180° reverse focus orbit**.
8. **`updateSpeedometer()`**: Updates digital `KM/h`, gear badge (`N / 1–6 / R`), `BRK`, and rotates the SVG needle across `-130° → +130°` (`0–160 km/h`).
9. **`routeNav.update(pos)` & `minimap.update(...)`**: Updates live GPS waypoints & distance badge and redraws the circular radar (throttled for low CPU overhead).
10. **`colorGrade.render()`**: Renders the HDR post-processing composer (`autoReset = false` wrapper preserves accurate `renderer.info.render` stats).
11. **HUD Stats Update**: Refreshes `FPS`, `TRIS`, `DRAWS`, `TILES (Full / NoProps / Hidden)`, and `SPD` every `0.45s`.

---

## 3. Core Subsystems & Mechanics Blueprint

### 3.1 Configuration (`src/config.js`)

- **`DEFAULT_QUALITY = 'high'`**
- **`QUALITY_PRESETS`**:
  | Preset | FPS Cap | Pixel Ratio | Prop Hide Radius | Tile Hide Radius | Fog Near / Far | Bloom | Dynamic Lights |
  |---|---|---|---|---|---|---|---|
  | `low` | 30 | 1 | 180 m | 480 m | 130 / 440 | OFF | 4 |
  | `medium` | 30 | 1 | 240 m | 620 m | 165 / 580 | ON | 6 |
  | `high` | 30 | 1 | 290 m | 720 m | 200 / 690 | ON | 9 |
- **`SPAWN_POS`**: `{ x: -265, y: 0.16, z: 522, yaw: 0 }` — places the Supra near the back of Start Garage **`G1`** in front of the gallery-lit `INDIAN OGs` hero poster, facing straight North (`-Z`) toward the Billboard.
- **URL Debug Params**: `?nolod=1` disables LOD/hiding, `?cam=ref` snaps to an aerial overview camera.

---

### 3.2 Vehicle Physics, Controls & Rigging (`src/core/carController.js`)

1. **Orientation Normalization**:
   - The raw `scarletgt.glb` model faces `-X`. Wrapping it in an `orientGroup` rotated `-Math.PI / 2` around `Y` maps `-X → -Z` (standard Three.js forward).
   - `model.position.set(-center.x, -bounds.min.y, -center.z)` places the exact bottom of all 4 tires at `y = 0` inside `carController.root`.
2. **Runtime Wheel Splitting (`splitGeometryByQuadrant`)**:
   - Merged tire/rim/brake/caliper meshes are split geometrically across axle midpoint `(xMid, zMid)` into 4 independent quadrants: `FL`, `FR`, `RL`, `RR`.
   - Hierarchy per wheel: `WheelSteer_{FL..RR}` (turns around `Y` for steering) → `WheelSpin_{FL..RR}` (spins around `Z` for rolling).
   - Calipers & brake pads attach to `WheelSteer` only (steer without spinning!).
   - Visual steering angle is slightly amplified (`1.48×`, clamped `±0.44 rad`) so wheel turns read clearly from the chase camera.
3. **Driving Model (Smooth Bicycle Approximation)**:
   - Progressive 6-speed torque curve (`maxSpeed: 48 m/s ≈ 173 km/h`, `maxReverse: -12 m/s`, `baseAccel: 8.8`, `brakeDecel: 22`, `handbrakeDecel: 18`, `drag: 0.19`, `rollingRes: 2.4`).
   - Speed-sensitive steering (`maxSteer: 0.275 rad`, `steerResponse: 3.55`, reduces authority up to `70%` at top speed).
   - Handbrake (`Space`) boosts turn angular velocity `1.45×` and reduces lateral grip (`9.5 → 2.8`) for controlled slides.
4. **Dynamic Chassis Suspension Rig (`ChassisSuspensionRig`)**:
   - Accelerating squats the rear (`+pitch`), braking/handbraking dives the nose (`-pitch`), and cornering leans the body outward (`-steerAngle * 0.19 * speedFactor`), eliminating any static "pasted image" feel.
5. **Lag-Free Headlights (`L` key)**:
   - Dual front `SpotLight` beams (`intensity: 145`, placed strictly ahead of the bumper at `z = -2.45` so zero light leaks backward onto glass).
   - **Critical optimization**: Toggling `spot.visible` in Three.js changes `NUM_SPOT_LIGHTS` and triggers synchronous PBR shader recompilation across the entire city (causing multi-second freezes). Keeping `spot.visible = true` and toggling **`spot.intensity = this.headlightsOn ? 145 : 0`** achieves **0 ms instant toggling**.
6. **Subtle Realistic Taillights & Glare-Free Glass**:
   - `LED_Red` uses calibrated `toneMapped: true` emissive (`1.35` idle / `2.8` brake). `Glass_Tinted`, `Glass_Lens`, and `Mirror_Glass` set `envMapIntensity: 0.0` to eliminate false HDR reflections.
   - `Marker_Amber` turn signals are hidden.
7. **Grounded Contact Shadow**:
   - A soft radial AO decal (`2.65m × 5.25m`, `depthWrite: false`) sits right beneath the tires at `y = 0.025`, grounding the Supra on roads, epoxy floors, and park lawns.
8. **Smooth Ground-Height Tracking**:
   - Every frame lerps `root.position.y` toward `collision.getGroundY(x, z) + 0.015` so tires never sink into raised Central Park lawns (`0.275m`), pedestrian walkways (`0.30m`), or parking lots (`0.145m`).
9. **Input Safety**:
   - `window.blur` clears all held movement keys so accelerating/steering can never stick on tab switch.
   - **`R`** calls `realignOnRoad()` (unstucks car straight onto nearest clear lane). **`H`** or **`Shift + R`** calls `reset()` (returns to `G1`).

---

### 3.3 Dual-Layer Collision, Ground Heights & Anti-Deadlock (`src/core/collision.js`)

```mermaid
flowchart LR
    M["Car Move (prev -> next)"] --> CL["Clamp to City Bounds [-934..924] x [-894..894]"]
    CL --> SS["Sub-Step Check (0.42m steps, prevents tunneling!)"]
    SS --> G1["Layer 1: 2.0m City Grid (sidewalks, buildings, estate walls)"]
    SS --> G2["Layer 2: 0.50m Exact Prop Grid (poles, railings, bollards, benches, trash)"]
    G1 --> SL["Slide Axis (X or Z) / Anti-Deadlock Nudge if already clipping"]
    G2 --> SL
    SL --> LM["Layer 3: Landmark Circles (Fountain r=11.8m, Billboard pole r=2.2m)"]
    LM --> OUT["Safe (x, z) + GroundY Lookup"]
```

- **Layer 1 — `2.0m` Macro Occupancy Grid**:
  - Value `0` = City road asphalt (all 7×7 streets including outer corner roads).
  - Value `1` = Solid sidewalk / building block / estate lawn / perimeter boundary.
  - Value `2` = Drivable open plazas (Central Park, 12 parking parcels, garage interiors).
  - Uses **strict barycentric triangle rasterization** (zero edge bleed onto adjacent roads).
  - Cleared `City_tile_03-03` parking interior converts any hidden `CityGenside_walks` (`1 → 2`) while preserving road cells (`0`).
- **Layer 2 — `0.50m` Exact Real-Geometry Prop Grid (`objGrid`, `±185m`)**:
  - Instead of centroid clustering (which created ghost blockers in empty spaces or skipped thin railings), every actual 3D triangle edge of **poles, railings, barriers, bollards, trash cans, and benches** intersecting car bumper height is marked directly on a `0.50m` `Uint8Array`.
  - Result: **100% solid barriers/poles/railings** with **0 ghost walls** in open parking gaps.
- **17-Point Supra Bumper Hull + `0.42m` Sub-Stepping**:
  - Checks front bumper (5 pts), rear bumper (5 pts), left/right door flanks (6 pts), and center (1 pt).
  - Sub-stepping stops high-speed cars (`173 km/h`) from tunneling straight over thin `0.50m` railings.
- **Anti-Deadlock Escape & `R` Road Realign (`findNearestRoadRealign`)**:
  - If a bumper corner dips into a curb while steering/turning, `resolveMove()` gently nudges the car toward the nearest clear road instead of freezing both forward and reverse.
  - Pressing **`R`** searches 3 concentric passes (`cell=0 ≤28m`, `cell=2 ≤24m`, `cell=0 ≤56m`) for a fully clear spot and aligns `heading` straight along the dominant open road axis (`0 / π` for N–S, `±π/2` for E–W).
- **Exact Ground Elevation Table (`getGroundY(x, z)`)**:
  - Returns exact highest matching world `Box3.max.y` slab under `(x, z)`:
    - City Streets = `0.00m`
    - Estate Driveway = `0.09m`
    - Showroom Garage Floor = `0.135m`
    - Parking Parcels = `0.145m`
    - Central Park Grass Lawn = `0.275m`
    - Central Park Pedestrian Paths = `0.30m`

---

### 3.4 City LOD, Clutter Hiding & Material Repairs (`src/core/cityManager.js`)

- **Tile-Wise Spatial Culling**:
  - Splits the 7×7 grid (`City_tile_*`, matching both underscore and space names because `GLTFLoader` sanitizes spaces to `_`).
  - Skips the 2 estate-replaced tiles (`City_tile_02-01` and `City_tile_04-05`).
  - Three states per tile:
    - **Full (`F`)**: Within `propHideRadius` — all buildings, roads & small street props visible.
    - **NoProps (`NP`)**: Between `propHideRadius` and `tileHideRadius` — hides only tiny props (trash cans, AC units, vents, rooftop tanks, solar panels, benches). **Walls, roofs, roads & lane markings stay visible.**
    - **Hidden (`X`)**: Beyond `tileHideRadius` (safely inside fog).
- **Permanent Clutter Removal**: Hides `DecalsStain`, `Street_Assets.001`, and `WetFloorSign` road patches.
- **Blender Export Material Fixes**:
  - **`Parking asphalt | fine aggregate`**: Repairs missing UVs with planar XZ projection & subtle grey aggregate texture.
  - **`CityGen_Streets`**: Matte wet-night finish (`roughness: 0.90`, `metalness: 0.0`, `envMapIntensity: 0.14`, removes harsh glossy `roughnessMap`).
  - **`CityGenGlass.001` & `CityGen_LR_Facades`**: Opaque dark architectural glass with crisp warm/cool lit office windows (Ref #2 inspired).
  - **`firescape`**: Fixes exported `alpha = 0` invisibility.
  - **`LED display black` (Billboard)**: Pure OLED pitch black (`#000000`, `envMapIntensity: 0.0`) so `INDIAN / OGs / PLAY • HACK • WIN` pops with zero grey haze.

---

### 3.5 Atmospheric Night Lighting (`src/core/nightLighting.js`)

- **Night Sky Dome & PMREM Environment Map**: Teal-slate misty horizon matching `#16262e` exponential fog.
- **Existing Streetlamps Lit Across All 7×7 Tiles**:
  - Instanced soft neutral-white road pools (`24m × 24m`, `opacity: 0.12`, excluded from central park/parking & cleared garage blocks).
  - **6 dynamic `PointLight`s** reposition smoothly ahead of the car (biased forward along `heading`) — **zero shader recompilation, zero hanging fake glowing spheres**.
- **Colourful Sidewalk, Parking & Central Park Lighting**:
  - Instanced soft ground-wash pools covering city sidewalks, parking lots, a vibrant full-coverage Central Park color show, and city-wide tree uplight washes + **3 dynamic tree `PointLight`s**.
- **Skyline Accents & Billboard TV Dot**:
  - Subtle vertical architectural accent strips on central towers + a tiny pulsing circular red TV power indicator dot beneath the OLED billboard bezel.

---

### 3.6 HDR AgX Post-Processing & Color Grading (`src/core/colorGrading.js`)

Pipeline order:
```text
HalfFloat HDR RenderTarget
  └─> RenderPass (scene + camera)
  └─> UnrealBloomPass (strength 0.10, radius 0.24, threshold 1.35 — disabled on Low)
  └─> OutputPass (AgX tone mapping)
  └─> ColorGradeShader (Exposure, Contrast, Saturation, Warmth, Vignette)
```

- Presets: **`Cinema`**, **`Ref`**, **`Golden`**, **`Noir`**.
- Sliders persist automatically in `localStorage` under key **`metropolis_color_grade_v1`**.
- Minimal HUD: FPS/stats and Quality selector are removed (locked to `High`). Colour Grade + **`No LOD`** visibility toggle live inside a sleek **frosted-glass 4-sliders icon button** in the top-right corner — toggle via click or **`Ctrl + O`**, and dismiss by clicking anywhere on screen or pressing **`Escape`**.

---

### 3.7 Flagship Showroom Garage, Grand Mansion & Perimeter Wall (`src/world/`)

- **`estateBuilder.js` (Procedural PBR Textures & Compound)**:
  - Generates **zero-download procedural CanvasTextures**:
    - Poured concrete / acoustic wall panels (`color + roughness + bump` with tie-rod holes & panel seams).
    - Dark-graphite epoxy showroom floor slabs (`color + roughness + bump` with expansion joints & wear).
    - Warm-lit mansion window facades, slate driveway pavers, and soft Gaussian radial light-pool textures.
  - Fills 100% of both cleared city blocks (`X: [-122.2, +112.3], Z: [-116.1, +116.1]`) right up to the exact surrounding road curbs (**zero empty dead-zone**):
    - 3-story U-shaped **Grand Mansion** (West wing + Rear sky-lounge wing) with cantilevered travertine balconies, cedar soffits & warm illuminated windows.
    - East **Garden Courtyard & Guest Pavilion** with manicured lawn, teak deck, pergola beams & instanced trees (no swimming pool / no reflecting ponds / no blue floor strips).
    - Wide `48m` slate paver driveway sealed on both edges by **solid concrete/steel curb walls** holding **real illuminated warm bollard lamps** (frosted bulb + dark hood + aura + ground light-pool decals + 4 real warm `PointLight`s).
    - Restored **automatic dual-sliding outer Estate Front Gate** (`z = -114.2`, steel + cedar slats, zero logo) opening smoothly within `48m` of approach.
- **`garageManager.js` (Photorealistic Automotive Showroom)**:
  - `46.8m × 41.4m × 16m` pillar-free open space with **structural matte-black steel ceiling I-beam trusses**, **3 symmetric bay pilasters per wall**, **dark walnut wainscoting**, and **brushed stainless-steel baseboard & dado rails**.
  - **Dealership LED Ceiling Softboxes**: Recessed neutral `5600K` daylight-white panels framing crisp highlights on the Supra, paired with restrained cool-blue/violet indirect cove washes.
  - **6 Industrial-Luxury Spinning Turbine Fans** (3 East + 3 West): Gunmetal cylindrical duct shrouds, concentric steel wire guard grilles, **9 slim pitched blades** spinning continuously, and subtle backlit LED diffuser rings tucked behind the metal lips.
  - **Gallery-Mounted Back-Wall `INDIAN OGs` Hero Display**: Matte-black + brushed-steel anodized gallery frame, soft warm backlight halo, and 3 angled ceiling track spotlights.
  - Subtle painted dealership bay corner brackets framing the spawn slot.
  - Registers dense **`0.75m`-stepped solid colliders** sealing all walls & lawns while guaranteeing a clean `44m`-wide exit mouth onto the North/South avenue.
- **`cityWall.js` (Outer City Retaining Wall)**:
  - Realistic `3.2m`-tall weathered concrete perimeter wall (coping cap, Jersey base footing, continuous yellow/black hazard chevron stripe) around all 4 outer city bounds, plus instanced reflective **`DANGER • ROAD ENDS`** warning signs (~5 draw calls total).

---

### 3.8 Follow Camera & Reverse Focus Orbit (`src/main.js`)

- **Base Follow Offset**: Zoomed Asphalt-style chase framing (`dist = 4.65m`, `height = 1.68m`).
- **360° Free-Look Mouse**: Hover glance + click-drag orbit; auto-recenters smoothly after `2.8s` of idle input while moving.
- **Clamped Racing Springs**:
  - Longitudinal lag clamped **`[-0.38m, +0.72m]`** (pulls slightly in on braking, eases back slightly on acceleration — never loses the car).
  - Lateral steering swing clamped **`[-0.58m, +0.58m]`** for dynamic rear-3/4 turn profiles.
  - Dynamic FOV kick (`54° → ~60°`) + subtle high-speed micro-vibration.
- **Smooth Reverse Camera Orbit**:
  - Triggers **only** when genuinely reversing (`speed < -0.6` or `gear === -1 && keys.backward`) — never flips during normal forward braking!
  - Smoothly glides `reverseCamYaw: 0 → Math.PI` with slight lift (`+0.25m` height, `+0.45m` distance) to give a clear rear view over the hood.

---

### 3.9 Live Street-Grid GPS & Baked Satellite Minimap (`src/ui/`)

- **`navigation.js` (`RouteNavigator`)**:
  - Builds a real **`8.0m` A* navigation graph** directly from `CityCollision.grid` (`buildFromCollision(cityCollision)`) — **zero hardcoded road guesses**.
  - Marks solid buildings/walls/sidewalks (`cell === 1`) as **impassable**, prefers actual roads (`cell === 0`, cost `1.0`) over open plazas/driveways (`cell === 2`, cost `3.6`).
  - Smooths the A* path using strict `2.0m` line-of-sight checks against `CityCollision` so the GPS line **never cuts across any building**.
  - Updates `#nav-badge` (`BILLBOARD • xxx m` → `ARRIVED • BILLBOARD!` within `72m`).
- **`minimap.js` (`MinimapController`)**:
  - **One-shot `768×768` Orthographic Satellite Bake**: Temporarily switches to clean daylight, disables fog & dynamic lighting, shows all 49 tiles, renders an actual top-down photo into a WebGLRenderTarget (linear → sRGB LUT), and caches it onto an offscreen 2D canvas (**0 per-frame GPU cost**).
  - **Circular Bottom-Left Radar**: Rotates with car heading, draws animated dashed cyan/yellow GPS route, lime-green player arrow, cyan `G1` / amber `G2` pins, and purple Billboard marker (throttled ~12 Hz).
  - **Expandable Full-Screen Map (`M` or click)**: Centered 7×7 north-up satellite view with legend.

---

## 4. Performance Engineering Summary

| Technique | Benefit |
|---|---|
| `fpsCap: 30`, `pixelRatio: 1`, `antialias: false`, `shadows: false` | Keeps weak laptops cool and frame pacing smooth |
| Zero mesh loss on `city.glb` with texture compression (`47.9 MB`) | Full visual fidelity without bloated VRAM |
| Tile-wise LOD (`F / NP / X`) | Cuts distant small props & fog-hidden tiles |
| Fixed `PointLight` pools (road `6`, tree `3`) | Zero dynamic shader recompiles while driving |
| Headlight `spot.intensity` toggle (`145 ↔ 0`) | Eliminates `L` key shader recompile freeze (**0 ms**) |
| `0.50m` `Uint8Array` prop grid + `Box3` ground list | Exact solid barriers/ground tracking in `< 0.01 ms/frame` |
| One-shot baked `768×768` satellite minimap | Real 3D rooftops, roads & estates at **0 GPU cost/frame** |
| Procedural CanvasTextures for garage & mansion | Photorealistic PBR detail with **0 extra MB** downloaded |
| Soft radial decals (contact shadow, lamp pools, wall washes) | Rich grounded lighting without expensive shadow maps |

---

## 5. Extension Roadmap (Next Possible Features)

- **Audio**: Web Audio API procedural engine synth (RPM-mapped oscillator + filtered exhaust noise) + tire screech on handbrake.
- **Mission Loop**: Timed checkpoint race from `G1` → Billboard `(0, 0)` with `localStorage` best-time leaderboard.
- **Menus & Camera Modes**: Start / Pause overlay (`Esc`) and `C` camera switch (Chase / Hood / Bumper / Cinematic Orbit).
