import * as THREE from 'three';

/**
 * Lightweight 3D VFX for the HACKRUN Police Chase & Garage Escape Finale:
 * 1. Fiery car-burst explosion (fireball + shockwave ring + flying sparks + smoke)
 * 2. Continuous race-win road/garage neon fireworks & pyro celebration!
 */
export class ChaseEffects {
  constructor(scene, chaseAudio) {
    this.scene = scene;
    this.audio = chaseAudio;
    this.group = new THREE.Group();
    this.group.name = 'ChaseVFXGroup';
    this.scene.add(this.group);

    this.bursts = [];
    this.fireball = null;
    this.shockwave = null;
    this.celebrating = false;
    this.celebrateOrigin = new THREE.Vector3();
    this.celebrateYaw = 0;
    this.pyroTimer = 0;
    this.smokeActive = false;
    this.smokeOrigin = new THREE.Vector3();
    this.smokeTimer = 0;

    // Shared glow sprite texture (tiny 32x32 canvas, zero external PNG)
    const cv = document.createElement('canvas');
    cv.width = 32;
    cv.height = 32;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    this.dotTex = new THREE.CanvasTexture(cv);
  }

  _spawnParticles(origin, count, colorList, opts = {}) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = [];
    const tmpCol = new THREE.Color();

    const speedMin = opts.speedMin ?? 8;
    const speedMax = opts.speedMax ?? 22;
    const upBias = opts.upBias ?? 6;
    const size = opts.size ?? 0.9;
    const life = opts.life ?? 1.4;
    const gravity = opts.gravity ?? 15;
    const blending = opts.blending ?? THREE.AdditiveBlending;

    for (let i = 0; i < count; i++) {
      pos[i * 3] = origin.x + (Math.random() - 0.5) * (opts.spread || 0.6);
      pos[i * 3 + 1] = origin.y + Math.random() * 0.6;
      pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * (opts.spread || 0.6);

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI * 0.65;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      vel.push({
        x: Math.cos(theta) * Math.cos(phi) * spd,
        y: Math.abs(Math.sin(phi)) * spd + upBias * (0.5 + Math.random() * 0.7),
        z: Math.sin(theta) * Math.cos(phi) * spd,
      });

      tmpCol.set(colorList[i % colorList.length]);
      col[i * 3] = tmpCol.r;
      col[i * 3 + 1] = tmpCol.g;
      col[i * 3 + 2] = tmpCol.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = new THREE.PointsMaterial({
      size,
      map: this.dotTex,
      vertexColors: true,
      transparent: true,
      opacity: opts.opacity ?? 1,
      blending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const pts = new THREE.Points(geo, mat);
    this.group.add(pts);
    this.bursts.push({
      pts,
      geo,
      mat,
      vel,
      age: 0,
      life,
      gravity,
      baseOpacity: opts.opacity ?? 1,
      drag: opts.drag ?? 0.965,
    });
  }

  triggerExplosion(pos) {
    const origin = pos.clone();
    origin.y += 1.0;

    // Expanding fiery blast core sphere
    if (this.fireball) {
      this.group.remove(this.fireball);
      this.fireball.geometry.dispose();
      this.fireball.material.dispose();
    }
    this.fireball = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffaa33,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.fireball.position.copy(origin);
    this.fireball.userData = { age: 0, life: 0.72 };
    this.group.add(this.fireball);

    // Ground shockwave ring
    if (this.shockwave) {
      this.group.remove(this.shockwave);
      this.shockwave.geometry.dispose();
      this.shockwave.material.dispose();
    }
    this.shockwave = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff6b22,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.shockwave.rotation.x = -Math.PI / 2;
    this.shockwave.position.set(origin.x, 0.35, origin.z);
    this.shockwave.userData = { age: 0, life: 0.65 };
    this.group.add(this.shockwave);

    // Fiery debris & bright sparks (tuned for smooth 30 FPS)
    this._spawnParticles(origin, 72, [0xffdd55, 0xff8811, 0xff3300, 0xffffff], {
      speedMin: 10,
      speedMax: 26,
      upBias: 7,
      size: 1.5,
      life: 1.4,
      gravity: 16,
      spread: 1.4,
    });

    // Dark billowing smoke puff
    this._spawnParticles(origin, 22, [0x222222, 0x333333, 0x161616], {
      speedMin: 2,
      speedMax: 7,
      upBias: 5,
      size: 3.6,
      life: 2.2,
      gravity: -2.0,
      blending: THREE.NormalBlending,
      opacity: 0.72,
      spread: 2.0,
      drag: 0.95,
    });

    // Continuous post-crash smoke plume
    this.smokeActive = true;
    this.smokeOrigin.copy(origin);
    this.smokeTimer = 0.05;
  }

  startGarageCelebration(spot) {
    this.celebrating = true;
    this.celebrateOrigin.set(spot.x, 0.25, spot.z);
    this.celebrateYaw = spot.yaw || 0;
    this.pyroTimer = 0.05;
    this._firePyroVolley();
  }

  _firePyroVolley() {
    const palette = [
      [0xff2a5f, 0xffd166, 0xffffff],
      [0x00e5ff, 0x38bdf8, 0xe0f2fe],
      [0x4ade80, 0xfacc15, 0xffffff],
      [0xc084fc, 0xf43f5e, 0xfde047],
    ];
    const cos = Math.cos(this.celebrateYaw);
    const sin = Math.sin(this.celebrateYaw);

    // 4 symmetrical race-win road/showroom fireworks fountains flanking the car!
    const localPts = [
      { x: -9, y: 2.0, z: -2 },
      { x: 9, y: 2.0, z: -2 },
      { x: -13, y: 5.5, z: -12 },
      { x: 13, y: 5.5, z: -12 },
    ];
    const pick = localPts[Math.floor(Math.random() * localPts.length)];
    const world = new THREE.Vector3(
      this.celebrateOrigin.x + pick.x * cos + pick.z * sin,
      pick.y + Math.random() * 4.5,
      this.celebrateOrigin.z - pick.x * sin + pick.z * cos
    );

    const cols = palette[Math.floor(Math.random() * palette.length)];
    this._spawnParticles(world, 95, cols, {
      speedMin: 6,
      speedMax: 16,
      upBias: 5.5,
      size: 1.35,
      life: 1.35,
      gravity: 9.5,
      spread: 0.4,
      drag: 0.96,
    });
    this.audio?.playFireworkPop();
  }

  reset() {
    this.celebrating = false;
    this.smokeActive = false;
    if (this.fireball) {
      this.group.remove(this.fireball);
      this.fireball.geometry.dispose();
      this.fireball.material.dispose();
      this.fireball = null;
    }
    if (this.shockwave) {
      this.group.remove(this.shockwave);
      this.shockwave.geometry.dispose();
      this.shockwave.material.dispose();
      this.shockwave = null;
    }
    for (const b of this.bursts) {
      this.group.remove(b.pts);
      b.geo.dispose();
      b.mat.dispose();
    }
    this.bursts = [];
  }

  update(dt) {
    // Animate fireball core
    if (this.fireball) {
      const u = this.fireball.userData;
      u.age += dt;
      const t = Math.min(1, u.age / u.life);
      const s = 1 + Math.pow(t, 0.45) * 7.8;
      this.fireball.scale.setScalar(s);
      this.fireball.material.opacity = Math.max(0, (1 - t) * 0.95);
      if (t >= 1) {
        this.group.remove(this.fireball);
        this.fireball.geometry.dispose();
        this.fireball.material.dispose();
        this.fireball = null;
      }
    }

    // Animate ground shockwave
    if (this.shockwave) {
      const u = this.shockwave.userData;
      u.age += dt;
      const t = Math.min(1, u.age / u.life);
      const s = 1 + t * 14;
      this.shockwave.scale.setScalar(s);
      this.shockwave.material.opacity = Math.max(0, (1 - t) * 0.85);
      if (t >= 1) {
        this.group.remove(this.shockwave);
        this.shockwave.geometry.dispose();
        this.shockwave.material.dispose();
        this.shockwave = null;
      }
    }

    // Post-crash smoke column
    if (this.smokeActive) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.28;
        this._spawnParticles(this.smokeOrigin, 8, [0x1c1c1c, 0x2d2d2d, 0xff5500], {
          speedMin: 0.6,
          speedMax: 2.2,
          upBias: 3.4,
          size: 3.6,
          life: 2.4,
          gravity: -1.6,
          blending: THREE.NormalBlending,
          opacity: 0.65,
          spread: 1.5,
          drag: 0.97,
        });
      }
    }

    // Continuous garage victory fireworks!
    if (this.celebrating) {
      this.pyroTimer -= dt;
      if (this.pyroTimer <= 0) {
        this.pyroTimer = 0.42 + Math.random() * 0.28;
        this._firePyroVolley();
      }
    }

    // Integrate active particle bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) {
        this.group.remove(b.pts);
        b.geo.dispose();
        b.mat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }

      const arr = b.geo.attributes.position.array;
      for (let p = 0; p < b.vel.length; p++) {
        const v = b.vel[p];
        v.y -= b.gravity * dt;
        v.x *= b.drag;
        v.z *= b.drag;
        arr[p * 3] += v.x * dt;
        arr[p * 3 + 1] = Math.max(0.15, arr[p * 3 + 1] + v.y * dt);
        arr[p * 3 + 2] += v.z * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.mat.opacity = Math.max(0, (1 - Math.pow(t, 1.5)) * b.baseOpacity);
    }
  }
}
