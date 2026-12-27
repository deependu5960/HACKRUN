import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyCarPaintColor, normalizeCarModel } from '../utils/carUtils.js';
export { applyCarPaintColor, normalizeCarModel };

/**
 * Generates realistic damp dark concrete underground-garage floor textures
 * (subtle wet sheen patches + concrete grain + tire realism matching user's reference photo!).
 */
function makeGarageFloorTextures() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d');

  ctx.fillStyle = '#262a32';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, size, size);

  let s = 7331;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  // Subtle concrete blotches & tonal variation
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 30 + rand() * 85;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const v = 26 + Math.round(rand() * 24);
    g.addColorStop(0, `rgba(${v},${v + 2},${v + 6},0.45)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    // Damp glossy reflection patches in roughness map (darker = glossier wet concrete!)
    if (rand() < 0.42) {
      const rg = rctx.createRadialGradient(x, y, 2, x, y, r * 0.85);
      rg.addColorStop(0, 'rgba(28,28,28,0.85)');
      rg.addColorStop(0.55, 'rgba(72,72,72,0.55)');
      rg.addColorStop(1, 'rgba(168,168,168,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // Fine mineral grain
  for (let i = 0; i < 5500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.06})`;
    ctx.fillRect(x, y, 2, 2);
    rctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.14})`;
    rctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);

  const rough = new THREE.CanvasTexture(rc);
  rough.wrapS = THREE.RepeatWrapping;
  rough.wrapT = THREE.RepeatWrapping;
  rough.repeat.set(6, 6);

  return { map, rough };
}

function makeConcreteWallTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#252931';
  ctx.fillRect(0, 0, size, size);

  let s = 1451;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < 2400; i++) {
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.07})`;
    ctx.fillRect(rand() * size, rand() * size, 3, 2);
  }
  // Subtle concrete ceiling/wall seam lines
  ctx.strokeStyle = 'rgba(10,12,16,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  return tex;
}

function makeContactShadowTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 256, 28, 128, 256, 224);
  g.addColorStop(0.0, 'rgba(0,0,0,0.92)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.58)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  return new THREE.CanvasTexture(c);
}

/**
 * PHOTOREALISTIC Cinematic Underground Parking-Garage Showroom Lobby!
 * Matched directly to the user's cinematic reference image:
 * - Damp dark poured-concrete floor reflecting overhead fluorescent LED tubes!
 * - Subtle painted white parking bay lines (ZERO disco rings, ZERO fake flat skyline!)
 * - Bold crimson-red structural concrete columns in moody atmospheric depth!
 * - Raw poured concrete ceiling + horizontal cool-white fluorescent LED tube bars + recessed skylight!
 * - Low aggressive automotive hero camera angle showing the FRONT-3/4 nose!
 */
export class LobbyScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.loader = new GLTFLoader();
    this.carCache = new Map();
    this.readyCars = new Map();   // pre-normalized THREE.Group kept in stage (visible=false when inactive)
    this.readyColors = new Map(); // last applied paint hex per carId
    this.active = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x11151b);
    this.scene.fog = new THREE.Fog(0x11151b, 14, 34);

    this.camera = new THREE.PerspectiveCamera(
      36,
      window.innerWidth / window.innerHeight,
      0.1,
      65
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // keeps GPU ultra-cool & snappy on weak laptops!
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.stage = new THREE.Group();
    this.scene.add(this.stage);

    this.currentCarObj = null;
    this.currentCarSpec = null;
    this.currentColor = '#2a2e36';

    // Aggressive LOW cinematic front-3/4 camera angle (matching reference photo!)
    this.orbitYaw = -0.62;
    this.targetOrbitYaw = -0.62;
    this.orbitPitch = 0.04;
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.lastDragAt = 0;

    this._buildEnvMap();
    this._buildCinematicGarage();
    this._bindEvents();
  }

  _buildEnvMap() {
    // High-contrast real parking-garage reflection map (crisp white fluorescent tubes over dark concrete!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x141820);

    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff, side: THREE.DoubleSide });
    for (const tz of [-6, -2, 2, 6]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.55), tubeMat);
      strip.position.set(0, 6.2, tz);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }

    // Overhead skylight softbox
    const skyBox = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 4.5),
      new THREE.MeshBasicMaterial({ color: 0xdceeff, side: THREE.DoubleSide })
    );
    skyBox.position.set(0, 7.2, 0);
    skyBox.rotation.x = Math.PI / 2;
    envScene.add(skyBox);

    // Subtle crimson reflection hint from garage red columns
    const redPillar = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 6),
      new THREE.MeshBasicMaterial({ color: 0x99141c, side: THREE.DoubleSide })
    );
    redPillar.position.set(-9, 2.5, 6);
    redPillar.lookAt(0, 1, 0);
    envScene.add(redPillar);

    this.scene.environment = pmrem.fromScene(envScene, 0.03).texture;
    pmrem.dispose();
  }

  _buildCinematicGarage() {
    const floorTex = makeGarageFloorTextures();
    const wallTex = makeConcreteWallTexture();

    // 1. Damp dark poured-concrete garage floor with realistic glossy puddle-sheen!
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorTex.map,
        roughnessMap: floorTex.rough,
        bumpMap: floorTex.rough,
        bumpScale: 0.025,
        roughness: 0.62,
        metalness: 0.18,
        envMapIntensity: 0.95,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Subtle painted white parking-bay lines right on concrete floor (just like reference photo!)
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xd6dce4,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (const lx of [-2.35, 2.35]) {
      const bayLine = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 7.8), lineMat);
      bayLine.rotation.x = -Math.PI / 2;
      bayLine.position.set(lx, 0.008, 0.4);
      this.scene.add(bayLine);
    }

    // Deep grounded soft contact shadow right underneath tires (ZERO floating!)
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.75, 5.65),
      new THREE.MeshBasicMaterial({
        map: makeContactShadowTex(),
        transparent: true,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.012;
    this.stage.add(contactShadow);

    // 2. Raw poured-concrete ceiling + structural beams + recessed skylight!
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      map: wallTex,
      roughness: 0.92,
      metalness: 0.05,
    });
    const darkConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x262a31,
      map: wallTex,
      roughness: 0.94,
      metalness: 0.04,
    });

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), concreteMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 4.35;
    this.scene.add(ceiling);

    // Structural concrete ceiling beams
    for (let bz = -14; bz <= 14; bz += 7) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(52, 0.48, 0.72), darkConcreteMat);
      beam.position.set(0, 4.12, bz);
      this.scene.add(beam);
    }

    // Recessed glowing overhead skylight panel (center ceiling signature from reference image!)
    const skyFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.28, 3.8),
      darkConcreteMat
    );
    skyFrame.position.set(0, 4.28, -0.6);
    this.scene.add(skyFrame);

    const skyLightPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 3.1),
      new THREE.MeshBasicMaterial({ color: 0xeef5ff })
    );
    skyLightPanel.rotation.x = Math.PI / 2;
    skyLightPanel.position.set(0, 4.13, -0.6);
    this.scene.add(skyLightPanel);

    // 3. Horizontal cool-white fluorescent LED tube fixtures across the garage ceiling!
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf2f8ff });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x181b22, roughness: 0.5, metalness: 0.7 });
    const tubeCoords = [
      [-4.2, -3.5], [4.2, -3.5],
      [-4.2, 3.5], [4.2, 3.5],
      [-9.5, -10.5], [0, -10.5], [9.5, -10.5],
      [-9.5, 10.5], [0, 10.5], [9.5, 10.5],
    ];
    for (const [tx, tz] of tubeCoords) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 0.22), housingMat);
      housing.position.set(tx, 4.02, tz);
      this.scene.add(housing);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 0.14), tubeMat);
      tube.position.set(tx, 3.96, tz);
      this.scene.add(tube);
    }

    // 4. Bold CRIMSON-RED painted structural concrete columns (iconic reference image signature!)
    const redPillarMat = new THREE.MeshStandardMaterial({
      color: 0xa61620,
      roughness: 0.62,
      metalness: 0.12,
    });
    const redColumns = [
      [-6.8, 7.6], [-11.5, 7.6], [-6.8, 12.6],
      [7.4, 7.6], [12.0, 7.6], [7.4, 12.6],
      [-6.8, -8.5], [7.4, -8.5],
    ];
    for (const [px, pz] of redColumns) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.76, 4.4, 0.76), redPillarMat);
      col.position.set(px, 2.2, pz);
      this.scene.add(col);
    }

    // Raw concrete background columns for realistic depth
    for (const [px, pz] of [[-1.5, 10.2], [2.8, 12.2], [-10.5, -12.0], [10.5, -12.0]]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.92, 4.4, 0.92), darkConcreteMat);
      col.position.set(px, 2.2, pz);
      this.scene.add(col);
    }

    // Soft enclosing matte concrete garage back/side walls
    for (const [x, z, w, d] of [
      [0, 17, 50, 0.6], [0, -17, 50, 0.6],
      [-17, 0, 0.6, 40], [17, 0, 0.6, 40],
    ]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4.6, d), darkConcreteMat);
      wall.position.set(x, 2.3, z);
      this.scene.add(wall);
    }

    // 5. Photorealistic Automotive Studio Lighting
    const hemi = new THREE.HemisphereLight(0xb8cbe0, 0x1a1e24, 0.95);
    this.scene.add(hemi);

    const keyTop = new THREE.DirectionalLight(0xf6f9ff, 2.45);
    keyTop.position.set(-4, 9, -6);
    this.scene.add(keyTop);

    const rimSilver = new THREE.DirectionalLight(0xdce8f8, 1.35);
    rimSilver.position.set(6, 4, 7);
    this.scene.add(rimSilver);

    const redBounce = new THREE.PointLight(0xd9222c, 6.5, 18, 1.6);
    redBounce.position.set(-6.5, 2.2, 6.5);
    this.scene.add(redBounce);

    const heroSpot = new THREE.SpotLight(0xf4f8ff, 34, 18, Math.PI / 4.2, 0.55, 1.35);
    heroSpot.position.set(-1.5, 4.0, -1.8);
    heroSpot.target.position.set(0, 0.5, 0);
    this.scene.add(heroSpot);
    this.scene.add(heroSpot.target);
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.isDragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.lastDragAt = performance.now();
    });
    window.addEventListener('pointerup', () => {
      this.isDragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this.isDragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.targetOrbitYaw -= dx * 0.0065;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.003, 0.01, 0.34);
      this.lastDragAt = performance.now();
    });
    window.addEventListener('resize', () => {
      if (!this.active) return;
      this.resize();
    });
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _prepareCarRig(rawScene, carSpec, hexColor) {
    const model = rawScene.clone(true);
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const clonedMats = srcMats.map((m) => {
        if (!m) return m;
        const c = m.clone();
        // Disable expensive physical transmission double-render in the lobby showroom too!
        if (c.transmission && c.transmission > 0) {
          c.transmission = 0;
          if ('thickness' in c) c.thickness = 0;
          c.transparent = true;
          c.opacity = /red|tail|light|head|lens|blinker|daylight|reflector/i.test(c.name || '') ? 0.62 : 0.42;
          c.depthWrite = false;
          c.roughness = 0.08;
          c.metalness = 0.15;
          c.needsUpdate = true;
        }
        return c;
      });
      obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
    });

    const normalized = normalizeCarModel(model, carSpec);
    applyCarPaintColor(normalized, carSpec, hexColor || carSpec.defaultColor);
    normalized.visible = false;
    this.stage.add(normalized);
    this.readyCars.set(carSpec.id, normalized);
    this.readyColors.set(carSpec.id, (hexColor || carSpec.defaultColor).toLowerCase());
    return normalized;
  }

  _loadGltfWithRetry(url, onByteProgress, attempt = 0) {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        resolve,
        onByteProgress,
        (err) => {
          if (attempt < 2) {
            setTimeout(() => {
              this._loadGltfWithRetry(url, onByteProgress, attempt + 1).then(resolve, reject);
            }, 400 * (attempt + 1));
          } else {
            reject(err);
          }
        }
      );
    });
  }

  /**
   * Preloads, normalizes & GPU-compiles ALL lobby cars ONCE on initial load
   * so switching between cars in the carousel is TRUE 0.0ms instant!
   */
  async preloadAllCars(cars, colorMap, onProgress) {
    const total = cars.length;
    const perCarFrac = new Float32Array(total);
    let doneCount = 0;

    const emit = (label) => {
      if (!onProgress) return;
      let sum = 0;
      for (let i = 0; i < total; i++) sum += perCarFrac[i];
      onProgress(sum / Math.max(1, total), doneCount, total, label);
    };

    emit('Preparing garage...');

    await Promise.all(
      cars.map(async (carSpec, idx) => {
        if (this.readyCars.has(carSpec.id)) {
          perCarFrac[idx] = 1;
          doneCount += 1;
          return;
        }
        try {
          const gltf = await this._loadGltfWithRetry(carSpec.modelUrl, (evt) => {
            if (evt.total > 0) {
              perCarFrac[idx] = Math.min(0.96, evt.loaded / evt.total);
              emit(`Loading ${carSpec.name} (${doneCount}/${total})...`);
            }
          });
          this.carCache.set(carSpec.id, gltf.scene);
          const hex = (colorMap && colorMap.get(carSpec.id)) || carSpec.defaultColor;
          this._prepareCarRig(gltf.scene, carSpec, hex);
        } catch (err) {
          console.error(`[LobbyScene] Failed to preload ${carSpec.name}:`, err);
        } finally {
          perCarFrac[idx] = 1;
          doneCount += 1;
          emit(`Loading vehicles (${doneCount}/${total})...`);
        }
      })
    );

    emit('Entering garage...');
    const visStates = [];
    for (const rig of this.readyCars.values()) {
      visStates.push([rig, rig.visible]);
      rig.visible = true;
    }
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {}
    for (const [rig, wasVis] of visStates) {
      rig.visible = wasVis;
    }
    emit('Ready');
  }

  async showCar(carSpec, hexColor, onProgress) {
    const color = hexColor || carSpec.defaultColor;
    const colorLow = color.toLowerCase();
    this.currentCarSpec = carSpec;
    this.currentColor = color;

    let rig = this.readyCars.get(carSpec.id);
    if (!rig) {
      // Fallback only if a car failed during initial preload
      let template = this.carCache.get(carSpec.id);
      if (!template) {
        if (onProgress) onProgress(true, `Loading ${carSpec.name}...`);
        const gltf = await this._loadGltfWithRetry(carSpec.modelUrl);
        template = gltf.scene;
        this.carCache.set(carSpec.id, template);
        if (onProgress) onProgress(false, '');
      }
      rig = this._prepareCarRig(template, carSpec, color);
    } else if (this.readyColors.get(carSpec.id) !== colorLow) {
      applyCarPaintColor(rig, carSpec, color);
      this.readyColors.set(carSpec.id, colorLow);
    }

    if (this.currentCarObj && this.currentCarObj !== rig) {
      this.currentCarObj.visible = false;
    }
    rig.visible = true;
    this.currentCarObj = rig;

    // Dramatic static front-3/4 angle right on load (only gentle slow sway if untouched!)
    this.targetOrbitYaw = Math.PI - 0.58;
    this.orbitYaw = Math.PI - 0.58;
    this.lastDragAt = performance.now();
  }

  setCarColor(hexColor) {
    this.currentColor = hexColor;
    if (this.currentCarObj && this.currentCarSpec) {
      applyCarPaintColor(this.currentCarObj, this.currentCarSpec, hexColor);
      this.readyColors.set(this.currentCarSpec.id, String(hexColor).toLowerCase());
    }
  }

  getCachedTemplate(carId) {
    return this.carCache.get(carId) || null;
  }

  setActive(active) {
    this.active = Boolean(active);
    if (this.active) this.resize();
  }

  update(dt) {
    if (!this.active) return;

    // Gentle subtle breathing camera glide (never spins past to the rear unless user drags!)
    if (!this.isDragging && performance.now() - this.lastDragAt > 3000) {
      const t = performance.now() * 0.00028;
      this.targetOrbitYaw = (Math.PI - 0.58) + Math.sin(t) * 0.22;
    }

    this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, this.targetOrbitYaw, Math.min(1, dt * 5.0));
    const dist = 6.25;
    const h = 0.88 + Math.sin(this.orbitPitch) * 2.4;
    this.camera.position.set(
      Math.sin(this.orbitYaw) * dist,
      h,
      Math.cos(this.orbitYaw) * dist
    );
    this.camera.lookAt(0, 0.72, 0);

    this.renderer.render(this.scene, this.camera);
  }
}
