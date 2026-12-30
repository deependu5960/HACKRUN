import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyCarPaintColor, normalizeCarModel } from '../utils/carUtils.js';
export { applyCarPaintColor, normalizeCarModel };

function makeContactShadowTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  // Soft elliptical underbody shadow scaled strictly INSIDE canvas bounds (ZERO black stripes!)
  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(1, 2);
  const g = ctx.createRadialGradient(0, 0, 14, 0, 0, 112);
  g.addColorStop(0.0, 'rgba(0,0,0,0.92)');
  g.addColorStop(0.42, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.74, 'rgba(0,0,0,0.26)');
  g.addColorStop(0.92, 'rgba(0,0,0,0.06)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4 soft dark tire contact AO ovals strictly inside canvas margins (alpha = 0 at all borders!)
  for (const [tx, ty] of [[68, 128], [188, 128], [68, 384], [188, 384]]) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(0.85, 1.35);
    const tg = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    tg.addColorStop(0.0, 'rgba(0,0,0,0.95)');
    tg.addColorStop(0.5, 'rgba(0,0,0,0.52)');
    tg.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mirror-gloss automotive showroom finish matching the exact overhead crimson halo
 * and cool blue night skyline window reflections of `lobby_bg_clean.jpg`.
 */
function enhanceShowroomCarMaterials(model, carSpec) {
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      const nm = m.name || '';
      if (m.transmission && m.transmission > 0) {
        m.transmission = 0;
        if ('thickness' in m) m.thickness = 0;
        m.transparent = true;
        m.opacity = /red|tail|light|head|lens|blinker|daylight|reflector/i.test(nm) ? 0.58 : 0.36;
        m.depthWrite = false;
        m.roughness = 0.06;
        m.metalness = 0.2;
        m.needsUpdate = true;
      }
      if (carSpec?.paintRegex?.test(nm)) {
        m.metalness = 0.78;
        m.roughness = 0.16;
        if ('clearcoat' in m) {
          m.clearcoat = 1.0;
          m.clearcoatRoughness = 0.05;
        }
        m.envMapIntensity = 1.7;
        m.needsUpdate = true;
      }
      if (/glass|window/i.test(nm) && !/red|tail|light|head|lens|led/i.test(nm)) {
        m.roughness = 0.06;
        m.metalness = 0.48;
        m.envMapIntensity = 1.25;
      }
      if (/headlight.*led|drl_front|bulb|daylight|headlight_textures/i.test(nm)) {
        m.emissive = new THREE.Color(0xf2f8ff);
        m.emissiveIntensity = 3.6;
        m.toneMapped = false;
      }
      if (/tail.*led|rear.*light|brakel/i.test(nm)) {
        m.emissive = new THREE.Color(0xff1e2d);
        m.emissiveIntensity = 2.1;
      }
      if (/rim|wheel|chrome|steel|caliper/i.test(nm) && !/tire|tyre|rubber/i.test(nm)) {
        m.envMapIntensity = 1.45;
      }
    }
  });
}

/**
 * HACKRUN Transparent 3D Car Turntable Stage:
 * - Renders ONLY the high-gloss 3D car + clipped-free soft elliptical contact shadow
 *   directly over the 100% original, razor-sharp `lobby_bg_clean.jpg` showroom ring!
 * - Zero fake CG floor discs, zero erased/faded blur — exact measured pixel bullseye:
 *   ring center (cx=698, cy=543.5 in 1344x756) -> world X=+0.15m, Y=0, screen Y=71.9%!
 */
export class LobbyScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.loader = new GLTFLoader();
    this.carCache = new Map();
    this.readyCars = new Map();
    this.readyColors = new Map();
    this.active = true;

    this.scene = new THREE.Scene();

    // Exact perspective calibrated to the REAL untouched floor ring in lobby_bg_clean.jpg (cy=543.5/756 = 71.9%)
    this.imgAspect = 1344 / 756; // exact dimensions of lobby_bg_clean.jpg
    this.baseVfovDeg = 32;
    this.camera = new THREE.PerspectiveCamera(
      this.baseVfovDeg,
      window.innerWidth / window.innerHeight,
      0.1,
      50
    );
    this.camera.position.set(0.0, 1.18, 7.75);
    this.camera.lookAt(0.0, 0.96, 0.0);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.resize();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    // Exact ring bullseye measured from lobby_bg_clean.jpg (cx=698 -> +26px right = +0.15m!)
    this.turntable = new THREE.Group();
    this.turntable.position.set(0.15, 0.0, 0.0);
    this.turntable.scale.setScalar(0.90);
    this.scene.add(this.turntable);

    this.shadowTex = makeContactShadowTex();
    this.currentCarObj = null;
    this.currentCarSpec = null;
    this.currentColor = '#cc141d';

    // Hero front-3/4 pose matching the exact user mockup!
    this.heroYaw = Math.PI + 0.54;
    this.carYaw = this.heroYaw;
    this.targetCarYaw = this.heroYaw;
    this.yawVelocity = 0;
    this.isDragging = false;
    this.lastX = 0;
    this.lastDragAt = 0;
    this.lastMoveAt = 0;

    this._buildEnvMap();
    this._buildStageLights();
    this._bindEvents();
  }

  _buildEnvMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0b1018);

    // Overhead studio softbox strips for crisp liquid reflections across hood & fenders
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (const [sx, sy, sz, w, h, ry] of [
      [-1.8, 5.2, 2.2, 6.4, 0.7, 0.2],
      [1.8, 5.0, -1.6, 5.4, 0.55, -0.25],
      [0.0, 4.8, 4.6, 5.0, 0.38, 0.0],
    ]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), whiteMat);
      strip.position.set(sx, sy, sz);
      strip.rotation.set(Math.PI / 2, ry, 0);
      envScene.add(strip);
    }

    // Overhead blazing crimson neon ring reflection
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.16, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xff2236 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 3.8, 0);
    envScene.add(ring);

    // Floor crimson glow bounce matching real ring beneath car
    const floorRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.5, 0.1, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xa81624 })
    );
    floorRing.rotation.x = Math.PI / 2;
    floorRing.position.set(0, 0.08, 0);
    envScene.add(floorRing);

    // Right panoramic cool-blue city skyline reflection
    const winPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 6),
      new THREE.MeshBasicMaterial({ color: 0x529ae0, side: THREE.DoubleSide })
    );
    winPanel.position.set(9.0, 2.2, -1.5);
    winPanel.lookAt(0, 1.0, 0);
    envScene.add(winPanel);

    // Subtle soft ambient crimson left bounce (ZERO harsh side outline strips!)
    const leftPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 4),
      new THREE.MeshBasicMaterial({ color: 0x5c202a, side: THREE.DoubleSide })
    );
    leftPanel.position.set(-10.0, 1.8, 0.5);
    leftPanel.lookAt(0, 0.8, 0);
    envScene.add(leftPanel);

    this.scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    pmrem.dispose();
  }

  _buildStageLights() {
    const hemi = new THREE.HemisphereLight(0xaac8e6, 0x1a1016, 0.72);
    this.scene.add(hemi);

    const keyTop = new THREE.DirectionalLight(0xfafcff, 2.75);
    keyTop.position.set(-2.0, 9.0, 4.5);
    this.scene.add(keyTop);

    // Cool night skyline rim light coming softly from the right window
    const rimBlue = new THREE.DirectionalLight(0x88caff, 1.85);
    rimBlue.position.set(10.0, 3.6, -2.5);
    this.scene.add(rimBlue);

    // Gentle distant ambient red bounce matching showroom left glow
    const redBounce = new THREE.PointLight(0xd82034, 6.5, 18, 1.8);
    redBounce.position.set(-5.8, 2.6, 2.2);
    this.scene.add(redBounce);

    const heroSpot = new THREE.SpotLight(0xffffff, 44, 18, Math.PI / 4.2, 0.62, 1.35);
    heroSpot.position.set(0.6, 4.8, 3.8);
    heroSpot.target.position.set(0, 0.3, 0);
    this.scene.add(heroSpot);
    this.scene.add(heroSpot.target);
  }

  _bindEvents() {
    const endDrag = () => {
      this.isDragging = false;
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.isDragging = true;
      this.lastX = e.clientX;
      this.yawVelocity = 0;
      const now = performance.now();
      this.lastDragAt = now;
      this.lastMoveAt = now;
    });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this.isDragging) return;
      const now = performance.now();
      const dx = e.clientX - this.lastX;
      const moveDt = Math.max(0.008, (now - this.lastMoveAt) / 1000);
      this.lastX = e.clientX;
      this.lastMoveAt = now;
      // Viewport-normalized sensitivity -> identical silky spin on half-screen AND full-screen!
      const vw = Math.max(window.innerWidth || 1, 320);
      const deltaYaw = (dx / vw) * Math.PI * 2.5;
      this.targetCarYaw += deltaYaw;
      this.yawVelocity = THREE.MathUtils.clamp(deltaYaw / moveDt, -6.5, 6.5);
      this.lastDragAt = now;
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!raw) return;
        e.preventDefault();
        this.targetCarYaw += raw * 0.0022;
        this.yawVelocity = 0;
        this.lastDragAt = performance.now();
      },
      { passive: false }
    );
    window.addEventListener('resize', () => {
      if (!this.active) return;
      this.resize();
    });
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => {
        if (this.active) this.resize();
      });
      this._ro.observe(document.documentElement);
    }
  }

  resize() {
    const w = Math.max(window.innerWidth || 1, 1);
    const h = Math.max(window.innerHeight || 1, 1);
    const viewAspect = w / h;
    // Match Three.js camera projection 1:1 to CSS `#lobby-bg-img { object-fit: cover }`
    // so the 3D car stays PIXEL-LOCKED inside the photo ring on ultrawide, 16:9, AND half-screen!
    if (viewAspect > this.imgAspect) {
      const baseHalfTan = Math.tan(THREE.MathUtils.degToRad(this.baseVfovDeg) * 0.5);
      const matchedHalfTan = baseHalfTan * (this.imgAspect / viewAspect);
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(matchedHalfTan));
    } else {
      this.camera.fov = this.baseVfovDeg;
    }
    this.camera.aspect = viewAspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _prepareCarRig(rawScene, carSpec, hexColor) {
    const model = rawScene.clone(true);
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const clonedMats = srcMats.map((m) => (m ? m.clone() : m));
      obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
    });

    const normalized = normalizeCarModel(model, carSpec);
    applyCarPaintColor(normalized, carSpec, hexColor || carSpec.defaultColor);
    enhanceShowroomCarMaterials(normalized, carSpec);

    // Center exact visual footprint on turntable axis so 360° rotation never wobbles
    const box = new THREE.Box3().setFromObject(normalized);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    normalized.position.x -= center.x;
    normalized.position.z -= center.z;

    const rig = new THREE.Group();
    rig.add(normalized);

    // Per-car exact-footprint smooth elliptical shadow (ZERO black stripes!)
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(1.8, size.x * 1.18), Math.max(3.8, size.z * 1.10)),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.90,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    rig.add(shadow);

    rig.visible = false;
    this.turntable.add(rig);
    this.readyCars.set(carSpec.id, rig);
    this.readyColors.set(carSpec.id, (hexColor || carSpec.defaultColor).toLowerCase());
    return rig;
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
              emit(`Loading vehicles (${doneCount}/${total})...`);
            }
          });
          this.carCache.set(carSpec.id, gltf.scene);
          const hex = (colorMap && colorMap.get(carSpec.id)) || carSpec.defaultColor;
          this._prepareCarRig(gltf.scene, carSpec, hex);
        } catch (err) {
          console.error(`[LobbyScene] Failed to load ${carSpec.name}:`, err);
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
      enhanceShowroomCarMaterials(rig, carSpec);
      this.readyColors.set(carSpec.id, colorLow);
    }

    if (this.currentCarObj && this.currentCarObj !== rig) {
      this.currentCarObj.visible = false;
    }
    rig.visible = true;
    this.currentCarObj = rig;

    this.targetCarYaw = this.heroYaw;
    this.carYaw = this.heroYaw;
    this.yawVelocity = 0;
    this.lastDragAt = performance.now();
  }

  setCarColor(hexColor) {
    this.currentColor = hexColor;
    if (this.currentCarObj && this.currentCarSpec) {
      applyCarPaintColor(this.currentCarObj, this.currentCarSpec, hexColor);
      enhanceShowroomCarMaterials(this.currentCarObj, this.currentCarSpec);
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
    const clampedDt = Math.min(dt, 0.05);
    const now = performance.now();

    if (this.isDragging) {
      this.carYaw = THREE.MathUtils.lerp(this.carYaw, this.targetCarYaw, 1 - Math.exp(-26 * clampedDt));
    } else {
      if (Math.abs(this.yawVelocity) > 0.006) {
        this.targetCarYaw += this.yawVelocity * clampedDt;
        this.yawVelocity *= Math.exp(-3.0 * clampedDt);
        this.lastDragAt = now;
      } else {
        this.yawVelocity = 0;
        if (now - this.lastDragAt > 1800) {
          this.targetCarYaw -= clampedDt * 0.36; // Clockwise viewed from above
        }
      }
      this.carYaw = THREE.MathUtils.lerp(this.carYaw, this.targetCarYaw, 1 - Math.exp(-12 * clampedDt));
    }
    this.turntable.rotation.y = this.carYaw;

    this.renderer.render(this.scene, this.camera);
  }
}
