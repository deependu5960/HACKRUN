import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GARAGE_SPOTS } from '../world/garageManager.js';

const POLICE_MODELS = [
  '../models/cars/police_viper.glb',
  '../models/cars/police_shelby.glb',
];

const ROLES = [
  'chaser',
  'interceptor',
  'flankerL',
  'flankerR',
  'chaser',
];

const MAX_POLICE_UNITS = 5;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Normalizes the downloaded NFS patrol GLBs (both measured raw Z-forward = +Z,
 * taillights `red_glass` at -Z) so forward is exact `-Z`, length is `4.75m`,
 * and tires rest flush on `y = 0`.
 */
function normalizePatrolPrototype(sceneRoot, targetLength = 4.75) {
  const wrapper = new THREE.Group();
  const inner = sceneRoot;
  // Both Viper & Shelby patrol GLBs have nose at +Z -> rotate 180° to face -Z!
  inner.rotation.y = Math.PI;
  wrapper.add(inner);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrapper);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxHoriz = Math.max(size.x, size.z, 0.001);
  const scale = targetLength / maxHoriz;
  inner.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(wrapper);
  const c2 = new THREE.Vector3();
  const s2 = new THREE.Vector3();
  box2.getCenter(c2);
  box2.getSize(s2);

  inner.position.x -= c2.x;
  inner.position.z -= c2.z;
  inner.position.y -= box2.min.y;
  wrapper.updateMatrixWorld(true);

  // Enhance chassis visibility slightly at night, disable shadow casting & kill costly
  // KHR_materials_transmission (which forced Three.js to re-render the entire 49-tile city TWICE/frame!)
  wrapper.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.transmission && m.transmission > 0) {
        m.transmission = 0;
        if ('thickness' in m) m.thickness = 0;
        m.transparent = true;
        m.opacity = /red|orange|oragne|light/i.test(m.name || '') ? 0.65 : 0.45;
        m.depthWrite = false;
        m.needsUpdate = true;
      }
      if ('clearcoat' in m && m.clearcoat > 0) {
        m.clearcoat = 0;
        m.needsUpdate = true;
      }
      if (/coplight/i.test(m.name || '')) {
        m.emissive = new THREE.Color(0x2244aa);
        m.emissiveIntensity = 0.8;
      }
    });
  });

  return { proto: wrapper, roofY: Math.max(1.18, s2.y - 0.06), width: s2.x };
}

export class PoliceManager {
  constructor(scene, collision, garageManager, chaseAudio, chaseEffects, callbacks = {}) {
    this.scene = scene;
    this.collision = collision;
    this.garageManager = garageManager;
    this.audio = chaseAudio;
    this.effects = chaseEffects;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onOutcome = callbacks.onOutcome || (() => {});

    this.group = new THREE.Group();
    this.group.name = 'PoliceForceGroup';
    this.scene.add(this.group);

    this.prototypes = []; // [{ proto, roofY, width }]
    this.pool = []; // Pre-instantiated & GPU-warmed hidden police cars -> ZERO lag on chase start!
    this.units = [];
    this.loaded = false;
    this.loading = false;

    // Chase state machine: 'idle' | 'chasing' | 'wrecked' | 'arrested' | 'escaped'
    this.mode = 'idle';
    this.chaseTime = 0;
    this.waveLevel = 0;
    this.arrestProgress = 0;
    this.closestDist = 999;
    this.topSpeedKmh = 0;
    this.strobePhase = 0;
    this.shakeAmount = 0;
    this.flashRed = 0;
    this.wonGarage = null;

    // Shared glow sprite for roof strobe bloom & asphalt strobe pool (zero dynamic PointLight lag!)
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(cv);

    // Pre-shared geometries & materials across ALL police cars (minimal GPU draw state!)
    this.redBarGeo = new THREE.BoxGeometry(0.46, 0.11, 0.22);
    this.strobePoolGeo = new THREE.PlaneGeometry(8.5, 8.5);
    this.hlGeo = new THREE.PlaneGeometry(3.8, 12.5);

    this.sharedRedMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d, toneMapped: false });
    this.sharedBlueMat = new THREE.MeshBasicMaterial({ color: 0x1e90ff, toneMapped: false });
    this.sharedRedHaloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xff2233,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedBlueHaloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0x2299ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedPoolMat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: 0xff1e2d,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedHlMat = new THREE.MeshBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.pendingSpawns = [];
    this.lastMinDist = 999;
    this.lastHudEmit = 0;
  }

  async preloadModels(renderer = null, camera = null) {
    if (this.loaded || this.loading) return;
    this.loading = true;
    const loader = new GLTFLoader();
    const results = await Promise.allSettled(
      POLICE_MODELS.map(
        (url) =>
          new Promise((resolve, reject) => {
            loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
          })
      )
    );
    results.forEach((res) => {
      if (res.status === 'fulfilled' && res.value) {
        this.prototypes.push(normalizePatrolPrototype(res.value, 4.75));
      }
    });
    // Pre-instantiate ALL 4 pooled patrol cars (hidden) & force-upload ALL textures/shaders
    // ONCE during loading so closing the laptop & starting the chase is literally 0.00ms!
    for (let i = 0; i < MAX_POLICE_UNITS; i++) {
      const unit = this._createUnit(i, { x: 0, z: -24 }, 0);
      unit.root.visible = false;
      unit.root.position.set(0, -200, 0);
      this.pool.push(unit);
    }

    if (renderer && camera && this.pool.length > 0) {
      try {
        // Precompile patrol shaders cleanly without extra EffectComposer renders or VRAM spikes
        this.pool.forEach((u, i) => {
          u.root.visible = true;
          u.root.position.set(camera.position.x + (i - 1.5) * 3, camera.position.y - 1.5, camera.position.z - 8);
        });
        renderer.compile(this.group, camera);
      } catch {}
      // Hide immediately so ZERO police ever show inside the garage or render during normal driving!
      this.pool.forEach((u) => {
        u.root.visible = false;
        u.root.position.set(0, -200, 0);
      });
    }
    this.loaded = this.prototypes.length > 0;
    this.loading = false;
  }

  _buildFallbackProto() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.72, 4.5),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.65 })
    );
    body.position.y = 0.65;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.52, 2.1),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.3 })
    );
    cabin.position.set(0, 1.2, 0.15);
    g.add(body, cabin);
    return { proto: g, roofY: 1.5, width: 1.9 };
  }

  _createUnit(index, spawnPos, heading) {
    const src = this.prototypes.length
      ? this.prototypes[index % this.prototypes.length]
      : this._buildFallbackProto();

    const root = new THREE.Group();
    const model = src.proto.clone(true);
    // Freeze static child matrices inside each patrol car to skip ~125 wasted Matrix4 ops/frame!
    model.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    root.add(model);

    // Crisp shared LED roof strobe bar + halo + asphalt strobe pool (zero per-car shader cost!)
    const barY = src.roofY + 0.08;
    const redBar = new THREE.Mesh(this.redBarGeo, this.sharedRedMat);
    redBar.position.set(-0.28, barY, -0.05);
    const blueBar = new THREE.Mesh(this.redBarGeo, this.sharedBlueMat);
    blueBar.position.set(0.28, barY, -0.05);

    const redHalo = new THREE.Sprite(this.sharedRedHaloMat);
    redHalo.position.set(-0.32, barY + 0.05, -0.05);
    redHalo.scale.set(2.4, 2.4, 1);

    const blueHalo = new THREE.Sprite(this.sharedBlueHaloMat);
    blueHalo.position.set(0.32, barY + 0.05, -0.05);
    blueHalo.scale.set(2.4, 2.4, 1);

    const strobePool = new THREE.Mesh(this.strobePoolGeo, this.sharedPoolMat);
    strobePool.rotation.x = -Math.PI / 2;
    strobePool.position.set(0, 0.2, 0);

    const hlBeam = new THREE.Mesh(this.hlGeo, this.sharedHlMat);
    hlBeam.rotation.x = -Math.PI / 2;
    hlBeam.position.set(0, 0.18, -8.4);

    root.add(redBar, blueBar, redHalo, blueHalo, strobePool, hlBeam);
    // Freeze static roof bar/halo/pool child matrices too
    for (const ch of [redBar, blueBar, redHalo, blueHalo, strobePool, hlBeam]) {
      ch.matrixAutoUpdate = false;
      ch.updateMatrix();
    }
    root.position.set(spawnPos.x, 0.14, spawnPos.z);
    root.rotation.y = heading;
    this.group.add(root);

    return {
      id: index,
      role: ROLES[index % ROLES.length],
      root,
      phase: (index % 2) * Math.PI,
      heading,
      speed: 14,
      maxSpeed: 36.5 + (index % 3) * 2.0, // 36.5 - 40.5 m/s (thrilling chase, clean driving still wins!)
      stuckTime: 0,
      reverseTimer: 0,
      reverseDir: index % 2 === 0 ? 1 : -1,
      lastPos: new THREE.Vector3(spawnPos.x, 0.14, spawnPos.z),
      halted: false,
      active: false,
    };
  }

  _isInsideGarageEstate(x, z, pad = 28) {
    for (const spot of GARAGE_SPOTS) {
      const dx = x - spot.x;
      const dz = z - spot.z;
      const cos = Math.cos(-spot.yaw);
      const sin = Math.sin(-spot.yaw);
      const lx = dx * cos + dz * sin;
      const lz = -dx * sin + dz * cos;
      // Block police from entering garage showroom & inner compound
      if (Math.abs(lx) < 28 + pad * 0.2 && lz > -34 && lz < 28) {
        return true;
      }
    }
    return false;
  }

  _isRoadOpen(x, z) {
    if (!this.collision) return true;
    if (this._isInsideGarageEstate(x, z, 0)) return false;
    if (Math.hypot(x, z) < 14.2) return false;
    if (Math.hypot(x, z + 1) < 4.5) return false;
    const c = this.collision._getCell(x, z);
    if (c !== 0 && c !== 2) return false;
    if (this.collision._getObjCell && this.collision._getObjCell(x, z) === 1) return false;
    return true;
  }

  _isHullBlocked(x, z, heading) {
    const c = this.collision;
    if (!c || !c.ready) return false;
    if (this._isInsideGarageEstate(x, z, 0)) return true;

    // Hard extra clearance for Central Park fountain & billboard pole (scaled for 4.75m patrol body)
    if (Math.hypot(x, z) < 13.8) return true;
    if (Math.hypot(x, z + 1) < 4.2) return true;

    // Base player solver (buildings, sidewalks, 0.5m barriers/railings/poles/benches/trash)
    if (c.isCarBlockedByCurb(x, z, heading) || c._isBlockedByObstacle(x, z, heading)) return true;

    // Extended full-size 4.75m × 2.05m police car bumper/door hull so NO nose/tail/door ever clips!
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    const extraPts = [
      [fx * 2.34, fz * 2.34],
      [fx * 2.26 + rx * 0.94, fz * 2.26 + rz * 0.94],
      [fx * 2.26 - rx * 0.94, fz * 2.26 - rz * 0.94],
      [-fx * 2.34, -fz * 2.34],
      [-fx * 2.26 + rx * 0.94, -fz * 2.26 + rz * 0.94],
      [-fx * 2.26 - rx * 0.94, -fz * 2.26 - rz * 0.94],
      [rx * 1.02, rz * 1.02],
      [-rx * 1.02, -rz * 1.02],
    ];
    for (let i = 0; i < extraPts.length; i++) {
      const px = x + extraPts[i][0];
      const pz = z + extraPts[i][1];
      if (c._getCell(px, pz) === 1 || c._getObjCell(px, pz) === 1) return true;
    }
    return false;
  }

  /**
   * Exact sub-stepped anti-tunnel collision solver (0.40m steps -> IMPOSSIBLE to pass
   * through ANY building, curb, 0.5m barrier, railing, pole, bollard, bench, fountain,
   * billboard pole, or estate wall — identical rules to the player's car!).
   * Never calls the heavy 56m `findNearestRoadRealign()` loop so it stays blazing fast.
   */
  _resolvePoliceMove(ux, uz, nx, nz, heading) {
    const c = this.collision;
    if (!c || !c.ready) return { x: nx, z: nz, hit: false };
    const tx = THREE.MathUtils.clamp(nx, c.minX + 3, c.maxX - 3);
    const tz = THREE.MathUtils.clamp(nz, c.minZ + 3, c.maxZ - 3);
    let rx = ux;
    let rz = uz;
    let hit = tx !== nx || tz !== nz;

    const moveDist = Math.hypot(tx - ux, tz - uz);
    const subSteps = Math.max(1, Math.min(8, Math.ceil(moveDist / 0.40)));
    let blocked = false;
    for (let s = 1; s <= subSteps; s++) {
      const f = s / subSteps;
      const sx = ux + (tx - ux) * f;
      const sz = uz + (tz - uz) * f;
      if (!this._isHullBlocked(sx, sz, heading)) {
        rx = sx;
        rz = sz;
      } else {
        blocked = true;
        break;
      }
    }

    if (blocked) {
      hit = true;
      // Slide cleanly along open X or Z wall edge (checking midpoint to prevent corner clipping!)
      if (
        !this._isHullBlocked(tx, uz, heading) &&
        !this._isHullBlocked((ux + tx) * 0.5, uz, heading)
      ) {
        rx = tx;
        rz = uz;
      } else if (
        !this._isHullBlocked(ux, tz, heading) &&
        !this._isHullBlocked(ux, (uz + tz) * 0.5, heading)
      ) {
        rx = ux;
        rz = tz;
      }
    }

    // Final hard obstacle push-out (fountain / billboard pole) without pushing inside walls!
    const obs = c._pushOutObstacles(rx, rz, heading);
    if (obs.hit) {
      hit = true;
      if (!this._isHullBlocked(obs.x, obs.z, heading)) {
        rx = obs.x;
        rz = obs.z;
      } else {
        rx = ux;
        rz = uz;
      }
    }

    return { x: rx, z: rz, hit };
  }

  _findOpenSpawnNear(anchorX, anchorZ, minDist, maxDist, biasAngle = null) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = biasAngle !== null
        ? biasAngle + (Math.random() - 0.5) * 1.4
        : Math.random() * Math.PI * 2;
      const dist = minDist + Math.random() * (maxDist - minDist);
      const sx = anchorX + Math.cos(ang) * dist;
      const sz = anchorZ + Math.sin(ang) * dist;
      if (!this.collision?.ready) return { x: sx, z: sz };
      if (this._isInsideGarageEstate(sx, sz, 10)) continue;
      if (this.collision._getCell(sx, sz) !== 0) continue;
      const testH = Math.atan2(-(anchorX - sx), -(anchorZ - sz));
      if (!this._isHullBlocked(sx, sz, testH)) {
        return { x: sx, z: sz };
      }
    }
    return { x: anchorX + (Math.random() > 0.5 ? 24 : -24), z: anchorZ + (Math.random() > 0.5 ? 92 : -92) };
  }

  _spawnWave(count, carPos, carHeading, minDist = 130, maxDist = 175, aheadBias = false) {
    const fwdX = -Math.sin(carHeading);
    const fwdZ = -Math.cos(carHeading);
    for (let i = 0; i < count; i++) {
      if (this.units.length + this.pendingSpawns.length >= MAX_POLICE_UNITS) break;
      const spreadAngle = (i === 0 ? 0.8 : -0.8) + (Math.random() - 0.5) * 0.6;
      const biasAngle = aheadBias
        ? Math.atan2(fwdZ, fwdX) + spreadAngle
        : Math.atan2(-fwdZ, -fwdX) + spreadAngle;
      const pt = this._findOpenSpawnNear(carPos.x, carPos.z, minDist, maxDist, biasAngle);
      const toCarHeading = Math.atan2(-(carPos.x - pt.x), -(carPos.z - pt.z));
      this.pendingSpawns.push({ pt, heading: toCarHeading, delay: i * 0.65 });
    }
  }

  _activatePooledUnit(pt, heading) {
    const next = this.pool.find((u) => !u.active);
    if (!next) return;
    next.active = true;
    next.halted = false;
    next.stuckTime = 0;
    next.speed = 12;
    next.heading = heading;
    next.root.position.set(pt.x, (this.collision?.getGroundY ? this.collision.getGroundY(pt.x, pt.z) : 0) + 0.14, pt.z);
    next.root.rotation.y = heading;
    next.root.visible = true;
    next.lastPos.copy(next.root.position);
    this.units.push(next);
  }

  startChase(carPos, carHeading) {
    if (this.mode !== 'idle') return;
    this.mode = 'chasing';
    this.chaseTime = 0;
    this.waveLevel = 1;
    this.arrestProgress = 0;
    this.closestDist = 999;
    this.lastMinDist = 999;
    this.topSpeedKmh = 0;
    this.wonGarage = null;
    this.pendingSpawns = [];

    if (this.garageManager) this.garageManager.lockoutGates = false;
    // Wave 1: 3 units (72-108m) — close enough to chase immediately without spawning on your bumper!
    this._spawnWave(2, carPos, carHeading, 72, 102, false);
    this._spawnWave(1, carPos, carHeading, 86, 118, true);
    this.audio?.playAlertSting();
    this.onStateChange(this.getHudState());
  }

  reset() {
    for (const u of this.pool) {
      u.active = false;
      u.halted = false;
      u.stuckTime = 0;
      u.speed = 0;
      u.root.visible = false;
      u.root.position.set(0, -50, 0);
    }
    this.units = [];
    this.pendingSpawns = [];
    this.mode = 'idle';
    this.chaseTime = 0;
    this.waveLevel = 0;
    this.arrestProgress = 0;
    this.closestDist = 999;
    this.lastMinDist = 999;
    this.topSpeedKmh = 0;
    this.shakeAmount = 0;
    this.flashRed = 0;
    this.wonGarage = null;
    if (this.garageManager) this.garageManager.lockoutGates = false;
    this.audio?.stopAll();
    this.effects?.reset();
    this.onStateChange(this.getHudState());
  }

  getNearestGarage(pos) {
    let best = GARAGE_SPOTS[0];
    let bestD = Infinity;
    for (const g of GARAGE_SPOTS) {
      const d = Math.hypot(pos.x - g.x, pos.z - g.z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  _isInsideGarage(pos) {
    for (const spot of GARAGE_SPOTS) {
      const dx = pos.x - spot.x;
      const dz = pos.z - spot.z;
      const cos = Math.cos(-spot.yaw);
      const sin = Math.sin(-spot.yaw);
      const lx = dx * cos + dz * sin;
      const lz = -dx * sin + dz * cos;
      // Deep inside the showroom floor past the sliding shutter!
      if (Math.abs(lx) < 21.5 && Math.abs(lz) < 17.5) {
        return spot;
      }
    }
    return null;
  }

  getHudState() {
    if (!this._hudCache) {
      this._hudCache = {
        mode: 'idle',
        chaseTime: 0,
        unitCount: 0,
        waveLevel: 0,
        arrestProgress: 0,
        closestDist: 999,
        topSpeedKmh: 0,
        wonGarage: null,
      };
    }
    const h = this._hudCache;
    h.mode = this.mode;
    h.chaseTime = this.chaseTime;
    h.unitCount = this.units.length;
    h.waveLevel = this.waveLevel;
    h.arrestProgress = this.arrestProgress;
    h.closestDist = this.closestDist;
    h.topSpeedKmh = this.topSpeedKmh;
    h.wonGarage = this.wonGarage;
    return h;
  }

  getMapMarkers() {
    if (!this._markerCache) this._markerCache = [];
    this._markerCache.length = this.units.length;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      let m = this._markerCache[i];
      if (!m) {
        m = { x: 0, z: 0, heading: 0, phase: 0 };
        this._markerCache[i] = m;
      }
      m.x = u.root.position.x;
      m.z = u.root.position.z;
      m.heading = u.heading;
      m.phase = u.phase;
    }
    return this._markerCache;
  }

  update(dt, carController) {
    const carPos = carController.root.position;
    const carHeading = carController.heading;
    const carSpeed = carController.speed;

    this.strobePhase += dt * 11.5;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.6);
    this.flashRed = Math.max(0, this.flashRed - dt * 2.2);

    // Activate staggered pooled units cleanly (0.65s apart -> silky flat frame pacing!)
    if (this.pendingSpawns.length > 0 && this.mode === 'chasing') {
      this.pendingSpawns[0].delay = (this.pendingSpawns[0].delay || 0) - dt;
      if (this.pendingSpawns[0].delay <= 0) {
        const next = this.pendingSpawns.shift();
        this._activatePooledUnit(next.pt, next.heading);
      }
    }

    // Update shared strobe materials ONCE per frame (zero per-unit material churn!)
    const s = Math.sin(this.strobePhase);
    const redOn = s > 0;
    this.sharedRedMat.color.setHex(redOn ? 0xff1e2d : 0x33080a);
    this.sharedBlueMat.color.setHex(redOn ? 0x071a33 : 0x1e90ff);
    this.sharedRedHaloMat.opacity = redOn ? 0.92 : 0.08;
    this.sharedBlueHaloMat.opacity = redOn ? 0.08 : 0.92;
    this.sharedPoolMat.color.setHex(redOn ? 0xff1e2d : 0x1e90ff);

    // Keep police visible up to 380m (never flicker/vanish when approaching!)
    for (const u of this.units) {
      const d = Math.hypot(carPos.x - u.root.position.x, carPos.z - u.root.position.z);
      u.root.visible = d < 380;
    }

    if (this.mode !== 'chasing') {
      this.audio?.updateSiren(dt, false, 999, 0, 0, 0, 0);
      if (this.flashRed > 0.01) this.onStateChange(this.getHudState());
      return;
    }

    this.chaseTime += dt;
    this.topSpeedKmh = Math.max(this.topSpeedKmh, carController.getSpeedKmh());

    // Wave 2 at 11s brings 2 ahead interceptors (5 total — tense pincer pressure!)
    if (this.waveLevel === 1 && this.chaseTime >= 11) {
      this.waveLevel = 2;
      this._spawnWave(2, carPos, carHeading, 88, 126, true);
    }

    // Check WIN condition: deep inside EITHER garage bay (G1 or G2)!
    const insideGarage = this._isInsideGarage(carPos);
    if (insideGarage && this.chaseTime > 3.0) {
      this.mode = 'escaped';
      this.wonGarage = insideGarage;
      this.arrestProgress = 0;
      if (this.garageManager) this.garageManager.lockoutGates = true;
      carController.active = false;
      carController.speed *= 0.25;
      this.units.forEach((u) => {
        u.halted = true;
        u.speed = 0;
      });
      this.audio?.stopAll();
      this.audio?.playVictoryFanfare();
      this.effects?.startGarageCelebration(insideGarage);
      this.onOutcome(this.getHudState());
      this.onStateChange(this.getHudState());
      return;
    }

    // Forward vector of player car for intercept role prediction
    const pFwdX = -Math.sin(carHeading);
    const pFwdZ = -Math.cos(carHeading);

    let minDist = Infinity;
    let closestUnit = null;
    let close7 = 0;
    let close12 = 0;
    let hitDetected = false;

    for (const u of this.units) {
      const ux = u.root.position.x;
      const uz = u.root.position.z;
      const toPx = carPos.x - ux;
      const toPz = carPos.z - uz;
      const dist = Math.hypot(toPx, toPz);
      if (dist < minDist) {
        minDist = dist;
        closestUnit = u;
      }
      if (dist < 9.0) close7 += 1;
      if (dist < 14.0) close12 += 1;

      // Direct collision check -> CAR BURSTS (3.6s clean launch grace, real 2.95m bumper contact!)
      if (this.chaseTime > 3.6 && dist < 2.95) {
        hitDetected = true;
      }

      // Detect snagging/stuck cops
      const moved = Math.hypot(ux - u.lastPos.x, uz - u.lastPos.z);
      if (moved < 0.18 && u.reverseTimer <= 0) u.stuckTime += dt;
      else if (moved >= 0.18) u.stuckTime = 0;
      u.lastPos.set(ux, u.root.position.y, uz);

      // ONLY silently reposition if genuinely far off-screen (> 300m)!
      // NEVER teleport/vanish a police car the player can see (< 160m)!
      if (dist > 300 || (u.stuckTime > 6.5 && dist > 160)) {
        const respawn = this._findOpenSpawnNear(carPos.x, carPos.z, 145, 195, null);
        u.root.position.set(respawn.x, 0.14, respawn.z);
        u.heading = Math.atan2(-(carPos.x - respawn.x), -(carPos.z - respawn.z));
        u.speed = 14;
        u.stuckTime = 0;
        u.reverseTimer = 0;
        continue;
      }

      // If stuck close to the player, back up & steer around the obstacle like a real driver!
      if (u.stuckTime > 1.1 && u.reverseTimer <= 0) {
        u.reverseTimer = 0.9;
        u.reverseDir = u.reverseDir * -1;
        u.stuckTime = 0;
      }
      if (u.reverseTimer > 0) {
        u.reverseTimer -= dt;
        u.speed = -9.5;
        u.heading = wrapAngle(u.heading + u.reverseDir * 1.35 * dt);
        const rnx = ux - Math.sin(u.heading) * u.speed * dt;
        const rnz = uz - Math.cos(u.heading) * u.speed * dt;
        const rres = this._resolvePoliceMove(ux, uz, rnx, rnz, u.heading);
        u.root.position.x = rres.x;
        u.root.position.z = rres.z;
        u.root.rotation.y = u.heading;
        continue;
      }

      // Role-based pursuit target point (creates real pincer/surround chaos!)
      let tx = carPos.x;
      let tz = carPos.z;
      const rightX = Math.cos(carHeading);
      const rightZ = -Math.sin(carHeading);
      if (u.role === 'interceptor' && dist > 20) {
        tx += pFwdX * Math.min(28, Math.abs(carSpeed) * 0.85);
        tz += pFwdZ * Math.min(28, Math.abs(carSpeed) * 0.85);
      } else if (u.role === 'flankerL' && dist > 12) {
        tx += rightX * -7.5 + pFwdX * 3.0;
        tz += rightZ * -7.5 + pFwdZ * 3.0;
      } else if (u.role === 'flankerR' && dist > 12) {
        tx += rightX * 7.5 + pFwdX * 3.0;
        tz += rightZ * 7.5 + pFwdZ * 3.0;
      }

      // Desired heading toward role target + smart pack separation (tight enough to box in!)
      let dirX = tx - ux;
      let dirZ = tz - uz;
      const dLen = Math.hypot(dirX, dirZ) || 1;
      dirX /= dLen;
      dirZ /= dLen;

      for (const other of this.units) {
        if (other === u) continue;
        const sx = ux - other.root.position.x;
        const sz = uz - other.root.position.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.1 && sd < 7.0) {
          const push = (7.0 - sd) / 7.0;
          dirX += (sx / sd) * push * 0.85;
          dirZ += (sz / sd) * push * 0.85;
        }
      }

      const desiredHeading = Math.atan2(-dirX, -dirZ);
      let angleDiff = wrapAngle(desiredHeading - u.heading);

      // Real building/barrier/pole avoidance via 5 forward whisker feelers (both 2m & 0.5m grids!)
      const probeNear = 6.5;
      const probeFar = Math.max(9.5, Math.min(20, u.speed * 0.58));
      const checkAngle = (offset) => {
        const a = u.heading + offset;
        const px1 = ux - Math.sin(a) * probeNear;
        const pz1 = uz - Math.cos(a) * probeNear;
        const px2 = ux - Math.sin(a) * probeFar;
        const pz2 = uz - Math.cos(a) * probeFar;
        return this._isRoadOpen(px1, pz1) && this._isRoadOpen(px2, pz2);
      };

      const aheadOpen = checkAngle(0);
      if (!aheadOpen) {
        const leftOpen = checkAngle(0.55);
        const rightOpen = checkAngle(-0.55);
        const farLeft = checkAngle(1.05);
        const farRight = checkAngle(-1.05);
        if (leftOpen) angleDiff = 0.92;
        else if (rightOpen) angleDiff = -0.92;
        else if (farLeft) angleDiff = 1.32;
        else if (farRight) angleDiff = -1.32;
        else angleDiff = Math.PI * 0.72;
      }

      // Sharp responsive interceptor turn rate (rejects rotation that clips bumper into a solid pole/wall!)
      const maxTurn = 3.2 * dt;
      const candHeading = wrapAngle(u.heading + THREE.MathUtils.clamp(angleDiff, -maxTurn, maxTurn));
      if (!this._isHullBlocked(ux, uz, candHeading) || this._isHullBlocked(ux, uz, u.heading)) {
        u.heading = candHeading;
      }

      // Highway vs Park/Plaza speed rules — identical fairness to the player!
      // Full chase speed strictly on REAL roads/highways (`cell === 0`).
      // Inside Central Park / parking parcels (`cell === 2`), cap speed to realistic slow weave!
      const curCell = this.collision ? this.collision._getCell(ux, uz) : 0;
      const onHighway = curCell === 0;
      const cornerSlow = Math.max(0.54, 1 - Math.abs(angleDiff) * 0.34);
      const rubber = onHighway ? (dist > 85 ? 1.28 : dist > 38 ? 1.10 : 1.02) : 1.0;
      const surfaceCap = onHighway ? u.maxSpeed * rubber : 11.5; // slow weave in park/plaza!
      const targetSpd = Math.min(surfaceCap, (aheadOpen ? surfaceCap : 10) * cornerSlow);
      const accel = targetSpd > u.speed ? (onHighway ? 18.5 : 8.5) : 24.0;
      u.speed += THREE.MathUtils.clamp(targetSpd - u.speed, -accel * dt, accel * dt);

      const nx = ux - Math.sin(u.heading) * u.speed * dt;
      const nz = uz - Math.cos(u.heading) * u.speed * dt;

      // Use fast exact full-hull barrier/building/pole collision solver (ZERO 56m search lag!)
      const res = this._resolvePoliceMove(ux, uz, nx, nz, u.heading);
      u.root.position.x = res.x;
      u.root.position.z = res.z;
      // Sample exact ground height every 3rd tick per cop (huge CPU saver, identical visuals)
      u._groundTick = ((u._groundTick || 0) + 1) % 3;
      if (u._groundTick === 0) {
        u.root.position.y = (this.collision?.getGroundY ? this.collision.getGroundY(res.x, res.z) : 0) + 0.14;
      }
      if (res.hit) {
        u.speed *= 0.48;
        u.stuckTime += dt * 1.4;
        const leftClear = checkAngle(0.75);
        u.heading = wrapAngle(u.heading + (leftClear ? 1.5 : -1.5) * dt);
      }

      // Cop-to-cop solid separation so police cars NEVER clip through each other either!
      for (const other of this.units) {
        if (other === u || other.id < u.id) continue;
        const sx = u.root.position.x - other.root.position.x;
        const sz = u.root.position.z - other.root.position.z;
        const sd = Math.hypot(sx, sz);
        const minSep = 3.2;
        if (sd > 0.01 && sd < minSep) {
          const push = (minSep - sd) * 0.5;
          const ox = (sx / sd) * push;
          const oz = (sz / sd) * push;
          const r1x = u.root.position.x + ox;
          const r1z = u.root.position.z + oz;
          const r2x = other.root.position.x - ox;
          const r2z = other.root.position.z - oz;
          if (!this._isHullBlocked(r1x, r1z, u.heading)) {
            u.root.position.x = r1x;
            u.root.position.z = r1z;
          }
          if (!this._isHullBlocked(r2x, r2z, other.heading)) {
            other.root.position.x = r2x;
            other.root.position.z = r2z;
          }
        }
      }

      u.root.rotation.y = u.heading;
    }

    this.closestDist = minDist;

    // Subtle proximity tension shake when cops are right on your bumper!
    if (minDist < 12) {
      this.shakeAmount = Math.max(this.shakeAmount, (1 - minDist / 12) * 0.22);
    }

    // LOSE 1: Direct Hit -> CAR BURSTS (`WRECKED`)!
    if (hitDetected) {
      this.mode = 'wrecked';
      this.shakeAmount = 1.0;
      this.flashRed = 1.0;
      carController.active = false;
      carController.speed = 0;
      carController.root.rotation.z = 0.08;
      carController.root.rotation.x = -0.05;
      this.effects?.triggerExplosion(carPos);
      this.audio?.stopAll();
      this.audio?.playExplosion();
      this.onOutcome(this.getHudState());
      this.onStateChange(this.getHudState());
      return;
    }

    // LOSE 2: Boxed In / Blocked -> `YOU ARE ARRESTED`!
    const pinned =
      this.chaseTime > 3.8 &&
      Math.abs(carSpeed) < 3.5 &&
      (close7 >= 1 || close12 >= 2);

    if (pinned) {
      this.arrestProgress = Math.min(1, this.arrestProgress + dt / 2.1);
      this.flashRed = Math.max(this.flashRed, 0.22 + this.arrestProgress * 0.3);
      if (this.arrestProgress >= 1) {
        this.mode = 'arrested';
        carController.active = false;
        carController.speed = 0;
        this.audio?.stopAll();
        this.audio?.playArrestBuzzer();
        this.onOutcome(this.getHudState());
        this.onStateChange(this.getHudState());
        return;
      }
    } else {
      this.arrestProgress = Math.max(0, this.arrestProgress - dt * 1.1);
    }

    // Compute real 3D stereo pan (-1 left .. +1 right) & closing speed for spatial police siren!
    let stereoPan = 0;
    if (closestUnit && minDist > 0.5) {
      const rightX = Math.cos(carHeading);
      const rightZ = -Math.sin(carHeading);
      const vx = (closestUnit.root.position.x - carPos.x) / minDist;
      const vz = (closestUnit.root.position.z - carPos.z) / minDist;
      stereoPan = vx * rightX + vz * rightZ;
    }
    const closingSpeed =
      dt > 0 && this.lastMinDist < 500 && Number.isFinite(minDist)
        ? Math.max(-40, Math.min(40, (this.lastMinDist - minDist) / dt))
        : 0;
    this.lastMinDist = Number.isFinite(minDist) ? minDist : 999;

    this.audio?.updateSiren(
      dt,
      this.units.length > 0,
      Number.isFinite(minDist) ? minDist : 999,
      this.units.length,
      this.arrestProgress,
      stereoPan,
      closingSpeed
    );

    // Throttle DOM HUD updates to ~12 Hz for buttery smooth frame pacing!
    const nowMs = performance.now();
    if (nowMs - this.lastHudEmit >= 80) {
      this.lastHudEmit = nowMs;
      this.onStateChange(this.getHudState());
    }
  }
}
