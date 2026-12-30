import { CARS, PAINT_SWATCHES } from './data/cars.js';
import { CHALLENGES, formatTime, getBestTime } from './data/challenges.js';
import { LobbyScene } from './lobby/lobbyScene.js';

// ── DOM References ─────────────────────────────────────────────────────────────
const lobbyCanvas = document.getElementById('lobby-canvas');
const lobbyLoadingEl = document.getElementById('lobby-loading');
const llStatusEl = document.getElementById('ll-status');
const llFillEl = document.getElementById('ll-fill');
const llPctEl = document.getElementById('ll-pct');
const carLoaderPill = document.getElementById('lobby-car-loader');

const carPrevBtn = document.getElementById('car-prev-btn');
const carNextBtn = document.getElementById('car-next-btn');
const lbSpecPanel = document.getElementById('lb-spec-panel');
const specsToggleBtn = document.getElementById('specs-toggle-btn');
const lbCarBadge = document.getElementById('lb-car-badge');
const lbCarBrand = document.getElementById('lb-car-brand');
const lbCarName = document.getElementById('lb-car-name');
const lbCarClass = document.getElementById('lb-car-class');
const lbStatSpeed = document.getElementById('lb-stat-speed');
const lbStatAccel = document.getElementById('lb-stat-accel');
const lbStatHp = document.getElementById('lb-stat-hp');
const lbCarDots = document.getElementById('lb-car-dots');
const swatchesWrap = document.getElementById('paint-swatches');
const customPaintInput = document.getElementById('custom-paint-input');

const lbChWrap = document.getElementById('lb-ch-wrap');
const lbChPopover = document.getElementById('lb-ch-popover');
const challengesTagBtn = document.getElementById('challenges-tag-btn');
const chActiveName = document.getElementById('ch-active-name');
const challengeListEl = document.getElementById('challenge-list');
const chTargetLabel = document.getElementById('ch-target-label');
const chBestLabel = document.getElementById('ch-best-label');
const playBtn = document.getElementById('play-btn');
const playSubLabel = document.getElementById('play-sub-label');

// ── State ──────────────────────────────────────────────────────────────────────
let selectedCarIdx = 0; // Default: Toyota Supra MK5
let selectedChallengeId = CHALLENGES[0].id;
let fleetReady = false;
const selectedColors = new Map();
CARS.forEach((c) => selectedColors.set(c.id, c.defaultColor));

try {
  const saved = JSON.parse(localStorage.getItem('iogs_car_colors_v1') || '{}');
  for (const [k, v] of Object.entries(saved)) {
    if (selectedColors.has(k) && typeof v === 'string') selectedColors.set(k, v);
  }
} catch {}

function saveColors() {
  try {
    const obj = {};
    for (const [k, v] of selectedColors.entries()) obj[k] = v;
    localStorage.setItem('iogs_car_colors_v1', JSON.stringify(obj));
  } catch {}
}

const lobbyScene = new LobbyScene(lobbyCanvas);

// ── Vehicle Specs Drawer Toggle (closed by default for ultra-clean showroom!) ──
function setSpecsOpen(open) {
  if (!lbSpecPanel || !specsToggleBtn) return;
  lbSpecPanel.classList.toggle('open', open);
  lbSpecPanel.setAttribute('aria-hidden', String(!open));
  specsToggleBtn.setAttribute('aria-expanded', String(open));
}

if (specsToggleBtn) {
  specsToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setSpecsOpen(!lbSpecPanel.classList.contains('open'));
  });
}

window.addEventListener('pointerdown', (e) => {
  if (
    lbSpecPanel &&
    lbSpecPanel.classList.contains('open') &&
    !lbSpecPanel.contains(e.target) &&
    !specsToggleBtn.contains(e.target)
  ) {
    setSpecsOpen(false);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && lbSpecPanel && lbSpecPanel.classList.contains('open')) {
    setSpecsOpen(false);
  }
});

// ── Challenge Tag Popover (ONLY BILLBOARD TAKEOVER!) ───────────────────────────
function setChallengeMenuOpen(open) {
  lbChPopover.classList.toggle('open', open);
  challengesTagBtn.setAttribute('aria-expanded', String(open));
}

challengesTagBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setChallengeMenuOpen(!lbChPopover.classList.contains('open'));
});
window.addEventListener('pointerdown', (e) => {
  if (lbChPopover.classList.contains('open') && !lbChWrap.contains(e.target)) {
    setChallengeMenuOpen(false);
  }
});

function renderChallengeSelector() {
  challengeListEl.innerHTML = '';
  for (const ch of CHALLENGES) {
    const btn = document.createElement('button');
    btn.className = `lb-ch-item${ch.id === selectedChallengeId ? ' active' : ''}`;
    btn.innerHTML = `<div class="lb-ch-title">${ch.title}</div><div class="lb-ch-sub">${ch.subtitle}</div>`;
    btn.addEventListener('click', () => {
      selectedChallengeId = ch.id;
      renderChallengeSelector();
      syncChallengeMeta();
      setChallengeMenuOpen(false);
    });
    challengeListEl.appendChild(btn);
  }
  syncChallengeMeta();
}

function syncChallengeMeta() {
  const ch = CHALLENGES.find((c) => c.id === selectedChallengeId) || CHALLENGES[0];
  chTargetLabel.textContent = ch.targetLabel;
  const best = getBestTime(ch.id);
  chBestLabel.textContent = best !== null ? `BEST: ${formatTime(best)}` : 'BEST: --:--.--';
  if (chActiveName) chActiveName.textContent = ch.title;
  playSubLabel.textContent = `Start ${ch.title}`;
}

// ── Paint Swatches ─────────────────────────────────────────────────────────────
function renderSwatches(carSpec) {
  swatchesWrap.innerHTML = '';
  const activeHex = (selectedColors.get(carSpec.id) || carSpec.defaultColor).toLowerCase();
  for (const sw of PAINT_SWATCHES) {
    const b = document.createElement('button');
    b.className = `paint-swatch${sw.hex.toLowerCase() === activeHex ? ' active' : ''}`;
    b.style.background = sw.hex;
    b.title = sw.name;
    b.addEventListener('click', () => {
      selectedColors.set(carSpec.id, sw.hex);
      saveColors();
      lobbyScene.setCarColor(sw.hex);
      customPaintInput.value = sw.hex;
      renderSwatches(carSpec);
    });
    swatchesWrap.appendChild(b);
  }
  customPaintInput.value = activeHex;
}

customPaintInput.addEventListener('input', () => {
  const carSpec = CARS[selectedCarIdx];
  const hex = customPaintInput.value;
  selectedColors.set(carSpec.id, hex);
  saveColors();
  lobbyScene.setCarColor(hex);
  renderSwatches(carSpec);
});

function renderCarDots() {
  if (!lbCarDots) return;
  lbCarDots.innerHTML = '';
  CARS.forEach((car, i) => {
    const dot = document.createElement('button');
    dot.className = `lb-dot${i === selectedCarIdx ? ' active' : ''}`;
    dot.title = car.name;
    dot.setAttribute('aria-label', car.name);
    dot.addEventListener('click', () => selectCar(i));
    lbCarDots.appendChild(dot);
  });
}

// ── Car Carousel ───────────────────────────────────────────────────────────────
async function selectCar(idx) {
  selectedCarIdx = ((idx % CARS.length) + CARS.length) % CARS.length;
  const carSpec = CARS[selectedCarIdx];
  const hex = selectedColors.get(carSpec.id) || carSpec.defaultColor;

  const brandStr = (carSpec.brand || carSpec.name.split(/\s+/)[0] || '').toUpperCase();
  const modelStr = carSpec.name.toUpperCase().startsWith(brandStr + ' ')
    ? carSpec.name.slice(brandStr.length).trim()
    : carSpec.name;
  if (lbCarBrand) lbCarBrand.textContent = brandStr;
  if (lbCarBadge) {
    if (carSpec.id === 'supra_mk5' || brandStr === 'TOYOTA') {
      lbCarBadge.classList.add('is-svg');
      lbCarBadge.innerHTML = `<svg viewBox="0 0 64 42" fill="none" stroke="currentColor" stroke-width="3.4">
        <ellipse cx="32" cy="21" rx="28" ry="18"/>
        <ellipse cx="32" cy="21" rx="10" ry="17"/>
        <ellipse cx="32" cy="14" rx="21" ry="7.5"/>
      </svg>`;
    } else {
      lbCarBadge.classList.remove('is-svg');
      lbCarBadge.textContent = brandStr.slice(0, 1);
    }
  }
  lbCarName.textContent = modelStr;
  lbCarClass.textContent = carSpec.carClass;
  lbStatSpeed.textContent = `${carSpec.topSpeedKmh} km/h`;
  lbStatAccel.textContent = carSpec.zeroToHundred;
  lbStatHp.textContent = carSpec.horsepower;
  renderCarDots();
  renderSwatches(carSpec);

  try {
    await lobbyScene.showCar(carSpec, hex, (show, msg) => {
      carLoaderPill.classList.toggle('hidden', !show);
      if (msg) carLoaderPill.textContent = msg;
    });
  } catch (err) {
    console.error('Failed to load car in lobby:', err);
    carLoaderPill.textContent = `Error loading ${carSpec.name}`;
    carLoaderPill.classList.remove('hidden');
  }
}

carPrevBtn.addEventListener('click', () => fleetReady && selectCar(selectedCarIdx - 1));
carNextBtn.addEventListener('click', () => fleetReady && selectCar(selectedCarIdx + 1));
window.addEventListener('keydown', (e) => {
  if (!fleetReady) return;
  if (e.code === 'ArrowLeft') selectCar(selectedCarIdx - 1);
  if (e.code === 'ArrowRight') selectCar(selectedCarIdx + 1);
});

// ── Launch REAL ./BillBoardTakeover/ Challenge Folder! ─────────────────────────
playBtn.addEventListener('click', () => {
  const carSpec = CARS[selectedCarIdx];
  const colorHex = selectedColors.get(carSpec.id) || carSpec.defaultColor;
  try {
    localStorage.setItem(
      'iogs_launch_config_v1',
      JSON.stringify({ carId: carSpec.id, color: colorHex, challengeId: selectedChallengeId })
    );
  } catch {}
  const qs = new URLSearchParams({ car: carSpec.id, color: colorHex });
  window.location.href = `./BillBoardTakeover/?${qs.toString()}`;
});

// ── Native-Rate Silky Smooth Lobby Loop (single car over flat JPG plate!) ──────
let lastTickTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(Math.max((now - lastTickTime) / 1000, 0.001), 0.05);
  lastTickTime = now;
  lobbyScene.update(dt);
}

// ── Preload ALL 6 Lobby Cars Once on Boot -> 0ms Instant Switching! ────────────
renderChallengeSelector();
(async () => {
  await lobbyScene.preloadAllCars(CARS, selectedColors, (frac, _done, _total, label) => {
    const pct = Math.min(100, Math.round(frac * 100));
    if (llFillEl) llFillEl.style.width = `${pct}%`;
    if (llPctEl) llPctEl.textContent = `${pct}%`;
    if (llStatusEl && label) llStatusEl.textContent = label;
  });
  await selectCar(0);
  fleetReady = true;
  requestAnimationFrame(animate);
  setTimeout(() => lobbyLoadingEl?.classList.add('hidden'), 120);
})();
