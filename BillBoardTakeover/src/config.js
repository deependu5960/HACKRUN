export const DEFAULT_QUALITY = 'high';

export const QUALITY_PRESETS = {
  low: {
    label: 'Low',
    fpsCap: 30,
    pixelRatio: 1,
    propHideRadius: 180,
    tileHideRadius: 480,
    fogNear: 130,
    fogFar: 440,
    antialias: false,
    shadows: false,
    bloom: false,
    dynamicLights: 4,
  },
  medium: {
    label: 'Medium',
    fpsCap: 30,
    pixelRatio: 1,
    propHideRadius: 240,
    tileHideRadius: 620,
    fogNear: 165,
    fogFar: 580,
    antialias: false,
    shadows: false,
    bloom: true,
    dynamicLights: 6,
  },
  high: {
    label: 'High',
    fpsCap: 30, // rock-steady locked 30 FPS pacing (exact 07f0f9d smoothness, zero 60<->30 building judder!)
    pixelRatio: 1, // crisp native fill-rate (cuts GPU load ~2.25x on HiDPI laptops!)
    propHideRadius: 290,
    tileHideRadius: 720,
    fogNear: 200,
    fogFar: 690,
    antialias: false,
    shadows: false,
    bloom: true,
    dynamicLights: 9,
  },
};

// Spawn at the BACK of the spacious G1 Gaming Lobby Garage right in front of the INDIAN OGs hero poster,
// facing straight North (-Z) across the entire lobby & 6 spinning RGB fans out onto the city avenue!
export const SPAWN_POS = {
  x: -265,
  y: 0.16,
  z: 522,
  yaw: 0,
};
