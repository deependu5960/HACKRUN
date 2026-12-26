# HACKRUN

A browser-based 3D street-driving game and underground garage car showroom built with **Three.js**, **Vite**, and a real-time **AudioWorklet** combustion-pulse engine synthesizer.

## Features

- **Showroom Lobby (`/`)**:
  - Live 3D underground concrete garage with crimson columns and fluorescent lighting (30 FPS capped for smooth laptop thermals).
  - **6 playable cars** (Toyota Supra MK5 default, Lamborghini Centenario LP 770-4, BMW M4 G82, BMW M4 F82, Chevrolet Corvette C7, Mazda RX-7 FD3S) with live metallic paint swatches & custom colour picker.
  - Instagram-style carousel dots and compact `CHALLENGES` selector (`BILLBOARD TAKEOVER`).
- **Billboard Takeover (`/BillBoardTakeover/`)**:
  - Night-lit metropolis with OLED billboard, flagship showroom garage, perimeter concrete wall, and `0.5m` exact barrier/pole collision grid.
  - Real `A*` road-only GPS navigation + baked `768×768` circular satellite minimap (tap or press `M` for full map).
  - Real-time **AudioWorklet combustion-pulse engine sound** synthesized from each car's firing order (B58, L539 V12, S58, S55, LT1 V8, 13B Rotary) with turbo spool and lift-off burble pops.
  - Glassy `Ctrl+O` Settings menu (Colour Grade presets & sliders, `No LOD` toggle, `Sound ON/OFF`).

## Controls

| Key | Action |
| --- | --- |
| `W / A / S / D` or Arrow Keys | Drive & steer |
| `Space` | Handbrake / brake |
| `L` | Toggle headlights |
| `M` | Expand / close city map |
| `R` | Realign car onto nearest road |
| `H` or `Shift + R` | Reset car to garage |
| `Ctrl + O` | Settings & colour grading |
| Mouse move / drag | Free-look camera |

## Project Structure

```text
├── index.html                  # Root showroom lobby
├── vite.config.js              # Multi-page Vite build config
├── vercel.json                 # Vercel deployment & GLB cache headers
├── public/                     # Shared optimized runtime assets
│   ├── models/city.glb
│   ├── models/cars/*.glb       # 6 optimized car models
│   └── textures/indian_ogs_logo.jpg
├── src/                        # Lobby source
│   ├── main.js
│   ├── style.css
│   ├── data/                   # Shared car specs & challenges
│   ├── lobby/lobbyScene.js
│   └── utils/carUtils.js       # Exact vertex-based car grounding & paint
└── BillBoardTakeover/          # Driving challenge module
    ├── index.html
    ├── ARCHITECTURE.md
    └── src/
        ├── audio/engineAudio.js
        ├── core/
        ├── data/cars.js
        ├── ui/
        └── world/
```

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173/`.

## Build & Deploy (Vercel)

```bash
npm run build
```

Deploy directly on Vercel with:
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
