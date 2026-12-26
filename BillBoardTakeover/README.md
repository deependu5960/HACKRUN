# BillBoard Takeover

A real-time browser driving game built with **Three.js + Vite**, featuring a night metropolis (`city.glb`), a custom Supra MK5 (`car.glb`), the **INDIAN OGs** flagship showroom garage & Grand Mansion estate, live street-grid GPS navigation to the iconic central Billboard, a baked satellite radar minimap, and a DaVinci-style HDR AgX color grading pipeline.

## Quick Start

```bash
cd BillBoardTakeover
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173/`).

### Production Build

```bash
npm run build
npm run preview
```

## Controls

| Key | Action |
|---|---|
| `W / A / S / D` or `Arrow Keys` | Drive / Steer / Reverse |
| `Mouse` (hover or drag) | 360° Free-look camera |
| `Space` | Handbrake / Drift boost |
| `L` | Headlights ON / OFF (instant, zero shader lag) |
| `M` (or click minimap) | Toggle full-screen 7×7 satellite city map |
| `R` | Realign onto nearest clear road lane |
| `H` (or `Shift + R`) | Return home to Start Garage (`G1`) |
| `Ctrl + O` (or top-right sliders icon) | Toggle glassy Colour Grade popover |

## Documentation

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for the full engineering blueprint covering every module, physics mechanic, collision layer, rendering pipeline, and optimization technique.
