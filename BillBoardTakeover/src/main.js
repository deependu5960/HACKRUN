import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_QUALITY, QUALITY_PRESETS, SPAWN_POS } from './config.js';
import { CityManager } from './core/cityManager.js';
import { CarController } from './core/carController.js';
import {
  createNightSkyDome,
  buildNightEnvMap,
  NightLightingManager,
} from './core/nightLighting.js';
import { CityCollision } from './core/collision.js';
import { buildCityPerimeterWall } from './world/cityWall.js';
import { GarageManager } from './world/garageManager.js';
import { RouteNavigator } from './ui/navigation.js';
import { MinimapController } from './ui/minimap.js';
import { ColorGradingPipeline } from './core/colorGrading.js';
import { getCarById } from './data/cars.js';
import { EngineAudio } from './audio/engineAudio.js';
import { BillboardScreen } from './hack/billboardScreen.js';
import { HackState } from './hack/hackState.js';
import { WifiRadar } from './hack/wifiRadar.js';
import { LaptopOverlay } from './hack/laptopOverlay.js';
import { ChaseAudio } from './police/chaseAudio.js';
import { ChaseEffects } from './police/chaseEffects.js';
import { ChaseHud } from './police/chaseHud.js';
import { PoliceManager } from './police/policeManager.js';

const canvas = document.getElementById('game-canvas');
const loadingEl = document.getElementById('loading');
const loadingStatus = document.getElementById('loading-status');
const loadingFill = document.getElementById('loading-fill');
const noLodBtn = document.getElementById('nolod-btn');
const soundBtn = document.getElementById('sound-btn');

// Speedometer DOM elements (new glowing neon reference dial!)
const speedoKmh = document.getElementById('speedo-kmh');
const speedoGear = document.getElementById('speedo-gear');
const speedoBrk = document.getElementById('speedo-brk');
const speedoNeedle = document.getElementById('speedo-needle');
const speedoTicks = document.getElementById('speedo-ticks');

// Build crisp radial speedometer ticks (0..160 km/h across -130° to +130°)
(function buildSpeedoTicks() {
  const ns = 'http://www.w3.org/2000/svg';
  const total = 24;
  for (let i = 0; i <= total; i++) {
    const frac = i / total;
    const deg = -130 + frac * 260;
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = i % 3 === 0;
    const rOut = 90;
    const rIn = isMajor ? 78 : 83;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (120 + Math.cos(rad) * rIn).toFixed(1));
    line.setAttribute('y1', (120 + Math.sin(rad) * rIn).toFixed(1));
    line.setAttribute('x2', (120 + Math.cos(rad) * rOut).toFixed(1));
    line.setAttribute('y2', (120 + Math.sin(rad) * rOut).toFixed(1));
    const col = frac < 0.35 ? '#66c2ff' : frac < 0.65 ? '#e0b3ff' : '#ff6a33';
    line.setAttribute('stroke', col);
    line.setAttribute('stroke-width', isMajor ? '3' : '1.6');
    line.setAttribute('stroke-linecap', 'round');
    speedoTicks.appendChild(line);
  }
})();

const params = new URLSearchParams(window.location.search);
let currentQualityKey = DEFAULT_QUALITY; // Default: High (per user request)
let currentQuality = QUALITY_PRESETS[currentQualityKey];
let noLodMode = params.get('nolod') !== '0';

// Renderer — AgX tone mapping + clean night HDR pipeline (fast swap-chain, no buffer copy lag!)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: currentQuality.antialias,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});
const initPr = currentQualityKey === 'high'
  ? Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatio)
  : currentQuality.pixelRatio;
renderer.setPixelRatio(initPr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.96;

// Scene — Moody teal-slate night mist matching Ref #2 (gives rich atmospheric skyscraper depth!)
const scene = new THREE.Scene();
const nightFogColor = new THREE.Color(0x16262e);
scene.background = nightFogColor;
scene.fog = new THREE.Fog(
  nightFogColor,
  noLodMode ? 900 : currentQuality.fogNear,
  noLodMode ? 2600 : currentQuality.fogFar
);

const skyDome = createNightSkyDome(1650);
scene.add(skyDome);

const envMap = buildNightEnvMap(renderer);
scene.environment = envMap;

// Cool teal-blue night ambience + soft moonlight (matching Ref #2 atmosphere!)
const hemiLight = new THREE.HemisphereLight(0x52758a, 0x182128, 0.92);
scene.add(hemiLight);

const moonLight = new THREE.DirectionalLight(0xaad0e8, 0.88);
moonLight.position.set(80, 140, 65);
scene.add(moonLight);

const rimMoon = new THREE.DirectionalLight(0x4f7488, 0.36);
rimMoon.position.set(-90, 55, -80);
scene.add(rimMoon);

// Camera
const camera = new THREE.PerspectiveCamera(
  54,
  window.innerWidth / window.innerHeight,
  0.5,
  noLodMode ? 2800 : currentQuality.fogFar + 220
);
camera.position.set(SPAWN_POS.x, SPAWN_POS.y + 2.1, SPAWN_POS.z + 5.8);

// Managers
const cityManager = new CityManager(scene);
cityManager.setNoLod(noLodMode);
const carController = new CarController(scene, SPAWN_POS);
carController.active = true;
const engineAudio = new EngineAudio();
let activeCarSpec = getCarById(params.get('car') || 'supra_mk5');
let activeCarColor = params.get('color') || null;
if (!params.get('car')) {
  try {
    const saved = JSON.parse(localStorage.getItem('iogs_launch_config_v1') || 'null');
    if (saved?.carId) activeCarSpec = getCarById(saved.carId);
    if (!activeCarColor && saved?.color) activeCarColor = saved.color;
  } catch {}
}

// Start realistic combustion-pulse engine audio on first user gesture (browser autoplay safe!)
const unlockEngineAudio = () => {
  if (!engineAudio.started) engineAudio.startForCar(activeCarSpec.id);
  chaseAudio.ensureContext(engineAudio.ctx || null);
};
window.addEventListener('keydown', unlockEngineAudio, { once: true });
window.addEventListener('pointerdown', unlockEngineAudio, { once: true });

if (soundBtn) {
  soundBtn.addEventListener('click', () => {
    const nextMuted = !engineAudio.muted;
    engineAudio.setMuted(nextMuted);
    chaseAudio.setMuted(nextMuted);
    soundBtn.textContent = nextMuted ? 'Sound: OFF' : 'Sound: ON';
    soundBtn.classList.toggle('active', !nextMuted);
    if (!nextMuted && !engineAudio.started) engineAudio.startForCar(activeCarSpec.id);
  });
}
const nightLighting = new NightLightingManager(scene);
const cityCollision = new CityCollision();
carController.collision = cityCollision;
const garageManager = new GarageManager(scene);
const routeNav = new RouteNavigator();
const minimap = new MinimapController(cityCollision);
const colorGrade = new ColorGradingPipeline(renderer, scene, camera);

// In-car Wi-Fi Adapter (Ctrl+A), Gaming Kali Laptop (Alt+C), Billboard & Police Pursuit!
const billboardScreen = new BillboardScreen(scene);
const hackState = new HackState();
const chaseAudio = new ChaseAudio();
const chaseEffects = new ChaseEffects(scene, chaseAudio);
const chaseHud = new ChaseHud({
  onRetryChase: () => {
    policeManager.reset();
    const safe = policeManager._findOpenSpawnNear(0, 68, 0, 16);
    carController.root.position.set(safe.x, SPAWN_POS.y, safe.z);
    carController.root.rotation.set(0, Math.PI, 0);
    carController.heading = Math.PI;
    carController.speed = 0;
    carController.lateralVel = 0;
    carController.active = true;
    const g = policeManager.getNearestGarage(carController.root.position);
    routeNav.setTarget(g.x, g.z, `ESCAPE • ${g.id}`, true);
    policeManager.startChase(carController.root.position, carController.heading);
  },
  onRestartAll: () => {
    window.location.reload();
  },
});
const policeManager = new PoliceManager(
  scene,
  cityCollision,
  garageManager,
  chaseAudio,
  chaseEffects,
  {
    onStateChange: (st) => chaseHud.update(st, policeManager.flashRed),
    onOutcome: (st) => chaseHud.showOutcome(st, hackState.hackFinishSec || 0),
  }
);

// Trigger Escape GPS & Police Force on SEPARATE staggered frames -> ZERO post-hack hitch!
let chaseQueued = false;
hackState.onEvent(({ step }) => {
  if (step === 'billboard_hacked' && !chaseQueued && policeManager.mode === 'idle') {
    chaseQueued = true;
    chaseAudio.ensureContext(engineAudio.ctx || null);
    // Step 1: Close laptop cleanly & flip escape GPS route first
    setTimeout(() => {
      if (laptopOverlay.open) laptopOverlay.setOpen(false);
      carController.active = true;
      const ae = document.activeElement;
      if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
      const g = policeManager.getNearestGarage(carController.root.position);
      routeNav.setTarget(g.x, g.z, `ESCAPE • ${g.id}`, true);
    }, 950);
    // Step 2: Activate pooled police units cleanly on a separate tick
    setTimeout(() => {
      if (policeManager.mode !== 'idle') return;
      policeManager.startChase(carController.root.position, carController.heading);
    }, 1500);
  }
});
const wifiRadar = new WifiRadar(hackState, () => syncHudActionStates());
const wifiIconBtn = document.getElementById('wifi-icon-btn');
const wifiConnDot = document.getElementById('wifi-conn-dot');
const laptopIconBtn = document.getElementById('laptop-icon-btn');

const syncHudActionStates = () => {
  if (wifiIconBtn) {
    wifiIconBtn.classList.toggle('open', wifiRadar.open);
    wifiIconBtn.classList.toggle('wifi-disconnected', !hackState.wifiConnected);
    wifiIconBtn.title = hackState.wifiConnected
      ? `Wi-Fi: ${hackState.connectedSsid} (Ctrl+A)`
      : 'Wi-Fi Adapter — Disconnected (Ctrl+A)';
    wifiIconBtn.setAttribute('aria-expanded', String(wifiRadar.open));
  }
  if (wifiConnDot) {
    wifiConnDot.classList.toggle('on', hackState.wifiConnected);
  }
  if (laptopIconBtn) {
    laptopIconBtn.classList.toggle('open', laptopOverlay.open);
    laptopIconBtn.setAttribute('aria-expanded', String(laptopOverlay.open));
  }
};

const laptopOverlay = new LaptopOverlay(hackState, billboardScreen, (isOpen) => {
  // Pause driving inputs cleanly while typing inside the laptop!
  carController.active = !isOpen;
  if (isOpen) {
    carController.keys.forward = false;
    carController.keys.backward = false;
    carController.keys.left = false;
    carController.keys.right = false;
    carController.keys.handbrake = false;
    wifiRadar.setOpen(false);
    setGradeMenuOpen(false);
  }
  syncHudActionStates();
});

hackState.subscribe(() => syncHudActionStates());

if (wifiIconBtn) {
  wifiIconBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setGradeMenuOpen(false);
    wifiRadar.toggle();
    syncHudActionStates();
  });
}

if (laptopIconBtn) {
  laptopIconBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    laptopOverlay.toggle();
    syncHudActionStates();
  });
}

// Capture Ctrl+A (Wi-Fi Panel) & Alt+C (Kali Laptop) cleanly
window.addEventListener('keydown', (e) => {
  if (e.altKey && e.code === 'KeyC' && !e.repeat) {
    e.preventDefault();
    laptopOverlay.toggle();
    syncHudActionStates();
    return;
  }
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea';
  if (e.ctrlKey && e.code === 'KeyA' && !e.repeat && !laptopOverlay.open && !typing) {
    e.preventDefault();
    setGradeMenuOpen(false);
    wifiRadar.toggle();
    syncHudActionStates();
  }
});

// Glassy Colour Grade icon toggle (Click button, press Ctrl+O, click outside or Escape to close!)
const gradeMenuWrap = document.getElementById('grade-menu-wrap');
const gradeIconBtn = document.getElementById('grade-icon-btn');
const gradePanel = document.getElementById('grade-panel');
const gradePresetBtns = document.querySelectorAll('.gp-btn');
const gradeSliders = {
  exposure: { input: document.getElementById('g-exposure'), val: document.getElementById('v-exposure') },
  contrast: { input: document.getElementById('g-contrast'), val: document.getElementById('v-contrast') },
  saturation: { input: document.getElementById('g-saturation'), val: document.getElementById('v-saturation') },
  warmth: { input: document.getElementById('g-warmth'), val: document.getElementById('v-warmth') },
  vignette: { input: document.getElementById('g-vignette'), val: document.getElementById('v-vignette') },
};

function setGradeMenuOpen(open) {
  const isOpen = Boolean(open);
  gradePanel.classList.toggle('open', isOpen);
  gradeIconBtn.classList.toggle('open', isOpen);
  gradeIconBtn.setAttribute('aria-expanded', String(isOpen));
}

function toggleGradeMenu() {
  setGradeMenuOpen(!gradePanel.classList.contains('open'));
}

function syncGradeUI() {
  for (const [k, el] of Object.entries(gradeSliders)) {
    const v = colorGrade.settings[k];
    el.input.value = String(v);
    el.val.textContent = v.toFixed(2);
  }
  gradePresetBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.gp === colorGrade.activePreset);
  });
}

gradeIconBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  wifiRadar.setOpen(false);
  toggleGradeMenu();
});

gradePanel.addEventListener('pointerdown', (e) => e.stopPropagation());

// Close dropdown when clicking anywhere outside on the game screen
window.addEventListener('pointerdown', (e) => {
  if (gradePanel.classList.contains('open') && !gradeMenuWrap.contains(e.target)) {
    setGradeMenuOpen(false);
  }
});

// Toggle with Ctrl + O (prevents browser File Open dialog!) or close with Escape
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.code === 'KeyO') {
    e.preventDefault();
    toggleGradeMenu();
  } else if (e.code === 'Escape' && gradePanel.classList.contains('open')) {
    setGradeMenuOpen(false);
  }
});

gradePresetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    colorGrade.setPreset(btn.dataset.gp);
    syncGradeUI();
  });
});

for (const [k, el] of Object.entries(gradeSliders)) {
  el.input.addEventListener('input', () => {
    const num = parseFloat(el.input.value);
    colorGrade.setParam(k, num);
    el.val.textContent = num.toFixed(2);
    gradePresetBtns.forEach((btn) => btn.classList.remove('active'));
  });
}
syncGradeUI();

// Asphalt-style zoomed close camera + full 360° mouse free-look + tiny speed pullback
const camMode = params.get('cam') || 'follow';
const camTarget = new THREE.Vector3();
const camLookAt = new THREE.Vector3();

// Smooth mouse look state (drag anywhere OR move mouse gently over canvas!)
let mouseYaw = 0;       // horizontal orbit offset around car (rad)
let mousePitch = 0;     // vertical look offset (rad)
let targetYaw = 0;
let targetPitch = 0;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let lastMouseMoveAt = 0;

// Dynamic clamped racing camera spring (feel acceleration, braking & steering WITHOUT losing the car!)
let camLongLag = 0;     // clamped [-0.38m (brake lean-in), +0.72m (accel pull-back)]
let camLatLag = 0;      // clamped [-0.55m, +0.55m] opposite turn so you see rear-3/4 angle!
let reverseCamYaw = 0;  // smooth 0 -> PI orbit when reversing so camera looks straight backward!
let camFov = 54;

canvas.style.cursor = 'grab';
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 2) return;
  isDragging = true;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  lastMouseMoveAt = performance.now();
  canvas.style.cursor = 'grabbing';
});

window.addEventListener('pointerup', () => {
  isDragging = false;
  canvas.style.cursor = 'grab';
});

window.addEventListener('pointermove', (e) => {
  if (isDragging) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    targetYaw -= dx * 0.0065;
    targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0045, -0.32, 0.72);
    lastMouseMoveAt = performance.now();
  } else if (e.target === canvas) {
    // Gentle free mouse look even without clicking — move mouse to glance left/right/up/down!
    const nx = (e.clientX / window.innerWidth) * 2 - 1;   // -1..+1
    const ny = (e.clientY / window.innerHeight) * 2 - 1;  // -1..+1
    targetYaw = -nx * 0.95;
    targetPitch = THREE.MathUtils.clamp(ny * 0.28, -0.18, 0.45);
    lastMouseMoveAt = performance.now();
  }
});

// Sync L headlight status label in HUD
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyL' && statLights) {
    setTimeout(() => {
      statLights.textContent = carController.headlightsOn ? 'ON' : 'OFF';
    }, 0);
  }
});

function updateFollowCamera(dt) {
  if (camMode === 'ref') {
    camera.position.set(-108, 22, 114);
    camera.lookAt(0, 18, -8);
    return;
  }
  if (camMode === 'wall') {
    camera.position.set(18, 4.2, 882);
    camera.lookAt(31, 3.0, 894);
    return;
  }

  const step = Math.min(dt, 0.05);
  const pos = carController.root.position;
  const heading = carController.heading;

  // Gently recenter camera behind car after 2.8s of no mouse input while driving forward
  if (!isDragging && performance.now() - lastMouseMoveAt > 2800 && Math.abs(carController.speed) > 1.2) {
    targetYaw = THREE.MathUtils.lerp(targetYaw, 0, Math.min(1, step * 1.4));
    targetPitch = THREE.MathUtils.lerp(targetPitch, 0, Math.min(1, step * 1.4));
  }

  mouseYaw = THREE.MathUtils.lerp(mouseYaw, targetYaw, Math.min(1, step * 8.0));
  mousePitch = THREE.MathUtils.lerp(mousePitch, targetPitch, Math.min(1, step * 8.0));

  // Smoothly swing camera focus behind the car ONLY when genuinely reversing (never while braking!)
  const isReversing =
    carController.speed < -0.6 ||
    (carController.gear === -1 && carController.keys.backward);
  const desiredReverseYaw = isReversing ? Math.PI : 0;
  reverseCamYaw = THREE.MathUtils.lerp(reverseCamYaw, desiredReverseYaw, Math.min(1, step * 4.5));
  if (Math.abs(reverseCamYaw - desiredReverseYaw) < 0.002) reverseCamYaw = desiredReverseYaw;
  const revBlend = THREE.MathUtils.clamp(reverseCamYaw / Math.PI, 0, 1);

  const viewYaw = heading + mouseYaw + reverseCamYaw;
  const backX = Math.sin(viewYaw);
  const backZ = Math.cos(viewYaw);
  const rightX = Math.cos(viewYaw);
  const rightZ = -Math.sin(viewYaw);

  // Smooth planted longitudinal pullback (no noisy accelNorm jitter at high speed!)
  const speedRatio = THREE.MathUtils.clamp(Math.abs(carController.speed) / carController.maxSpeed, 0, 1);
  const desiredLong = THREE.MathUtils.clamp(speedRatio * 0.42, 0, 0.55);
  camLongLag = THREE.MathUtils.lerp(camLongLag, desiredLong, Math.min(1, step * 4.5));

  // Subtle lateral swing on steering so turning left/right reveals dynamic rear-3/4 profile!
  const speedTurnVis = THREE.MathUtils.clamp(Math.abs(carController.speed) / 10, 0, 1);
  const desiredLat = THREE.MathUtils.clamp(
    -carController.steerAngle * 1.45 * speedTurnVis,
    -0.42,
    0.42
  );
  camLatLag = THREE.MathUtils.lerp(camLatLag, desiredLat, Math.min(1, step * 5.0));

  // Smooth gentle FOV expansion with speed (zero jitter!)
  const targetFov = 54 + speedRatio * 3.8;
  if (Math.abs(targetFov - camFov) > 0.02) {
    camFov = THREE.MathUtils.lerp(camFov, targetFov, Math.min(1, step * 4.0));
    camera.fov = camFov;
    camera.updateProjectionMatrix();
  }

  const dist = 4.65 + camLongLag + revBlend * 0.45;
  const height = THREE.MathUtils.clamp(1.68 + revBlend * 0.25 + Math.sin(mousePitch) * 2.8, 0.85, 5.2);

  const shake = policeManager.shakeAmount || 0;
  const sx = shake > 0 ? (Math.random() - 0.5) * shake * 0.65 : 0;
  const sy = shake > 0 ? (Math.random() - 0.5) * shake * 0.45 : 0;

  camera.position.set(
    pos.x + backX * dist * Math.cos(mousePitch * 0.5) + rightX * camLatLag + sx,
    pos.y + height + sy,
    pos.z + backZ * dist * Math.cos(mousePitch * 0.5) + rightZ * camLatLag
  );
  camLookAt.set(
    pos.x - backX * 7.0 + rightX * (camLatLag * 0.20),
    pos.y + 1.08 - mousePitch * 1.2,
    pos.z - backZ * 7.0 + rightZ * (camLatLag * 0.20)
  );
  camTarget.copy(camLookAt);
  camera.lookAt(camTarget);
}

function syncNoLodButton() {
  if (!noLodBtn) return;
  noLodBtn.textContent = noLodMode ? 'No LOD: ON' : 'No LOD: OFF';
  noLodBtn.classList.toggle('active', noLodMode);
}
syncNoLodButton();

if (noLodBtn) {
  noLodBtn.addEventListener('click', () => {
    noLodMode = !noLodMode;
    syncNoLodButton();
    applyQuality(currentQualityKey);
  });
}

function applyQuality(key) {
  currentQualityKey = key;
  currentQuality = QUALITY_PRESETS[key];

  const pr = key === 'high'
    ? Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatio)
    : currentQuality.pixelRatio;
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  colorGrade.setSize(window.innerWidth, window.innerHeight, pr);
  colorGrade.setBloomEnabled(currentQuality.bloom);
  nightLighting.setMaxDynamicLights(currentQuality.dynamicLights);

  if (noLodMode) {
    scene.fog.near = 900;
    scene.fog.far = 2600;
    camera.far = 2800;
  } else {
    scene.fog.near = currentQuality.fogNear;
    scene.fog.far = currentQuality.fogFar;
    camera.far = currentQuality.fogFar + 220;
  }
  camera.updateProjectionMatrix();

  cityManager.setNoLod(noLodMode);
  cityManager.update(carController.root.position, currentQuality, true);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  const pr = currentQualityKey === 'high'
    ? Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatio)
    : currentQuality.pixelRatio;
  renderer.setSize(window.innerWidth, window.innerHeight);
  colorGrade.setSize(window.innerWidth, window.innerHeight, pr);
});

let lastSpdKmh = -1;
let lastSpdGear = '';
let lastSpdBrk = null;
let lastSpdAngle = '';

function updateSpeedometer() {
  const kmh = carController.getSpeedKmh();
  if (kmh !== lastSpdKmh) {
    lastSpdKmh = kmh;
    speedoKmh.textContent = String(kmh);
  }
  const gear = carController.getGearLabel();
  if (gear !== lastSpdGear) {
    lastSpdGear = gear;
    speedoGear.textContent = gear;
  }
  const brk = carController.isBraking;
  if (brk !== lastSpdBrk) {
    lastSpdBrk = brk;
    speedoBrk.classList.toggle('on', brk);
  }

  // Needle sweeps smoothly -130° (0 km/h) -> +130° (160 km/h) matching reference dial!
  const speedFrac = THREE.MathUtils.clamp(kmh / 160, 0, 1);
  const angleStr = (-130 + speedFrac * 260).toFixed(1);
  if (angleStr !== lastSpdAngle) {
    lastSpdAngle = angleStr;
    speedoNeedle.setAttribute('transform', `rotate(${angleStr} 120 120)`);
  }
}

// Load models
async function loadAssets() {
  const loader = new GLTFLoader();

  const loadWithProgress = (url, label, basePct, spanPct, attempt = 0) =>
    new Promise((resolve, reject) => {
      loadingStatus.textContent = label;
      loader.load(
        url,
        (gltf) => {
          loadingFill.style.width = `${basePct + spanPct}%`;
          resolve(gltf);
        },
        (evt) => {
          if (evt.total > 0) {
            const p = basePct + (evt.loaded / evt.total) * spanPct;
            loadingFill.style.width = `${Math.min(99, p).toFixed(0)}%`;
          }
        },
        (err) => {
          if (attempt < 2) {
            setTimeout(() => {
              loadWithProgress(url, label, basePct, spanPct, attempt + 1).then(resolve, reject);
            }, 450 * (attempt + 1));
          } else {
            reject(err);
          }
        }
      );
    });

  const carGltf = await loadWithProgress(
    activeCarSpec.modelUrl,
    `Loading ${activeCarSpec.name}...`,
    6,
    18
  );
  carController.setCar(carGltf.scene, activeCarSpec, activeCarColor || activeCarSpec.defaultColor);

  const cityGltf = await loadWithProgress('../models/city.glb', 'Loading city...', 24, 52);
  cityManager.initFromGltf(cityGltf);

  // Clear 2 opposite blocks BEFORE collision/satellite map so garages replace them seamlessly!
  garageManager.clearOppositeBlocks(cityManager.root);

  // Build safehouse garages and estates
  loadingStatus.textContent = 'Preparing safehouses...';
  loadingFill.style.width = '88%';
  garageManager.initEstates();

  loadingStatus.textContent = 'Initializing navigation & map...';
  cityCollision.buildFromCity(cityManager.root, SPAWN_POS);
  garageManager.registerColliders(cityCollision);
  buildCityPerimeterWall(scene, {
    minX: cityCollision.minX,
    maxX: cityCollision.maxX,
    minZ: cityCollision.minZ,
    maxZ: cityCollision.maxZ,
  });
  nightLighting.init(cityManager.root);
  billboardScreen.init(cityManager.root);
  routeNav.buildFromCollision(cityCollision);
  routeNav.update(carController.root.position);

  // Capture real 768x768 top-down 3D SATELLITE map AFTER garages are placed!
  minimap.bakeSatelliteMap(renderer, scene, cityManager.root, [
    skyDome,
    nightLighting.group,
    carController.root,
    hemiLight,
    moonLight,
    rimMoon,
  ]);

  applyQuality(currentQualityKey);

  // Snap camera right behind car on first frame
  const p = carController.root.position;
  if (camMode === 'ref') {
    camera.position.set(-108, 22, 114);
    camera.lookAt(0, 18, -8);
  } else {
    camera.position.set(p.x, p.y + 1.68, p.z + 4.65);
    camTarget.set(p.x, p.y + 1.08, p.z - 7.2);
    camera.lookAt(camTarget);
  }

  loadingStatus.textContent = 'Entering city...';
  loadingFill.style.width = '95%';
  await policeManager.preloadModels(renderer, camera).catch(() => {});

  loadingFill.style.width = '100%';
  loadingStatus.textContent = 'Ready';
  setTimeout(() => loadingEl.classList.add('hidden'), 180);
}

let lastFrameTime = performance.now();
let lastTickTime = performance.now();
let smoothDt = 1 / 60;

function animate(now) {
  requestAnimationFrame(animate);

  if (currentQuality.fpsCap < 60) {
    const minFrameMs = 1000 / currentQuality.fpsCap;
    const elapsed = now - lastFrameTime;
    if (elapsed < minFrameMs - 1) return;
    lastFrameTime = now - (elapsed % minFrameMs);
  } else {
    lastFrameTime = now;
  }
  const rawDt = Math.min((now - lastTickTime) / 1000, 0.05);
  lastTickTime = now;
  // Light frame-time smoothing eliminates visible building/camera micro-judder during frame variance!
  smoothDt = smoothDt * 0.72 + rawDt * 0.28;
  const dt = Math.max(0.004, Math.min(0.04, smoothDt));

  carController.update(dt);
  if (engineAudio.started) {
    engineAudio.update(
      carController.speed,
      carController.maxSpeed,
      carController.keys.forward,
      carController.keys.backward,
      carController.isBraking,
      dt
    );
  }
  cityManager.update(carController.root.position, currentQuality);
  garageManager.update(dt, carController.root.position);
  nightLighting.update(dt, carController.root.position, carController.heading);
  if (policeManager.mode === 'chasing' && !laptopOverlay.open && !carController.active) {
    carController.active = true;
  }
  policeManager.update(dt, carController);
  chaseEffects.update(dt);
  // Keep GPS locked onto nearest garage during active escape chase!
  if (policeManager.mode === 'chasing' && routeNav.escapeMode) {
    const ng = policeManager.getNearestGarage(carController.root.position);
    if (ng && (routeNav.target.x !== ng.x || routeNav.target.z !== ng.z)) {
      routeNav.setTarget(ng.x, ng.z, `ESCAPE • ${ng.id}`, true);
    }
  }
  updateFollowCamera(dt);
  updateSpeedometer();
  routeNav.update(carController.root.position);
  hackState.updateCarPosition(carController.root.position);
  minimap.update(
    carController.root.position,
    carController.heading,
    routeNav.route,
    policeManager.getMapMarkers()
  );

  colorGrade.render();
}

loadAssets()
  .then(() => {
    lastFrameTime = performance.now();
    lastTickTime = performance.now();
    requestAnimationFrame(animate);
  })
  .catch((err) => {
    console.error('Asset load failed:', err);
    loadingStatus.textContent = 'Unable to load game assets. Please refresh the page.';
  });
