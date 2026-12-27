import * as THREE from 'three';

/**
 * Moody teal-slate atmospheric night sky dome inspired by Ref #2.
 */
export function createNightSkyDome(radius = 1650) {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x09131a) },
      midColor: { value: new THREE.Color(0x13242e) },
      horizonColor: { value: new THREE.Color(0x1c323c) },
      glowColor: { value: new THREE.Color(0x28434e) },
      bottomColor: { value: new THREE.Color(0x0a1116) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 glowColor;
      uniform vec3 bottomColor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          col = mix(horizonColor, midColor, smoothstep(0.0, 0.30, h));
          col = mix(col, topColor, smoothstep(0.24, 0.85, h));

          float band = exp(-h * 9.0);
          col += glowColor * band * 0.55;

          vec2 cuv = d.xz / (h + 0.16) * 1.8;
          float c = noise(cuv) * 0.65 + noise(cuv * 2.3 + 3.7) * 0.35;
          col += vec3(0.03, 0.055, 0.07) * (c - 0.44) * smoothstep(0.02, 0.30, h);
        } else {
          col = mix(horizonColor, bottomColor, smoothstep(0.0, -0.35, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'NightSkyDome';
  dome.frustumCulled = false;
  return dome;
}

/**
 * Teal-slate atmospheric night PMREM environment map (matching Ref #2).
 */
export function buildNightEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.add(createNightSkyDome(50));

  const darkBldg = new THREE.MeshBasicMaterial({ color: 0x0b151c });
  const warmWin = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.85, 0.52) });
  const coolCyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.95, 1.2) });

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const w = 6 + (i % 3) * 2.5;
    const h = 8 + ((i * 7) % 14);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3.5), darkBldg);
    b.position.set(Math.cos(a) * 28, h * 0.5 - 3, Math.sin(a) * 28);
    b.lookAt(0, h * 0.5 - 3, 0);
    envScene.add(b);

    const s = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.52, 0.75, 0.35),
      i % 3 === 0 ? coolCyan : warmWin
    );
    s.position.set(Math.cos(a) * 26, 0.4 + (i % 4) * 1.4, Math.sin(a) * 26);
    s.lookAt(0, s.position.y, 0);
    envScene.add(s);
  }

  const rt = pmrem.fromScene(envScene, 0.045);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Architectural skyscraper window emissive texture matching Ref #2.
 */
export function createBuildingWindowEmissiveMap() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  let seed = 77319;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const cols = 18;
  const rows = 28;
  const cw = size / cols;
  const rh = size / rows;

  const palette = [
    [255, 224, 168],
    [255, 204, 128],
    [186, 232, 255],
    [228, 244, 255],
  ];

  for (let r = 0; r < rows; r++) {
    const f = rand();
    const floorProb = f > 0.78 ? 0.55 : f > 0.36 ? 0.22 : 0.04;
    const floorCool = rand() > 0.45;

    for (let col = 0; col < cols; col++) {
      if (rand() > floorProb) continue;
      const p = floorCool
        ? (rand() > 0.25 ? palette[2] : palette[3])
        : (rand() > 0.3 ? palette[0] : palette[1]);
      const br = 0.48 + rand() * 0.52;
      const px = col * cw + 4;
      const py = r * rh + 4;
      const pw = cw - 7;
      const ph = rh - 8;

      const grad = ctx.createLinearGradient(px, py, px, py + ph);
      grad.addColorStop(0, `rgb(${Math.round(p[0] * br)},${Math.round(p[1] * br)},${Math.round(p[2] * br)})`);
      grad.addColorStop(1, `rgb(${Math.round(p[0] * br * 0.52)},${Math.round(p[1] * br * 0.52)},${Math.round(p[2] * br * 0.52)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

export function createBillboardScreenTexture() {
  return null;
}

function createSoftRadialTexture(innerRgba, midRgba) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, midRgba);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Scans ALL existing Street_Assets lamp meshes (y in [9.25, 10.45]) across ALL 49 city tiles.
 * Places light DIRECTLY at existing streetlamp luminaire tips — NO new fake balls or poles!
 */
function extractStreetlampPositions(cityRoot, maxCount = 8000) {
  const grid = new Map();
  const cellSize = 7.5;
  const wp = new THREE.Vector3();
  cityRoot.updateMatrixWorld(true);

  cityRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const matName = Array.isArray(obj.material)
      ? obj.material.map((m) => m.name || '').join(' ')
      : obj.material?.name || '';
    if (!/Street_Assets$/i.test(matName.trim())) return;

    const pos = obj.geometry.attributes.position;
    if (!pos) return;
    obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    if (!bb || bb.max.y < 8.5) return;

    const step = Math.max(1, Math.floor(pos.count / 7000));
    for (let i = 0; i < pos.count; i += step) {
      wp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      if (wp.y < 9.25 || wp.y > 10.45) continue;

      const gx = Math.round(wp.x / cellSize);
      const gz = Math.round(wp.z / cellSize);
      const key = `${gx}_${gz}`;
      const bucket = grid.get(key);
      if (!bucket) {
        grid.set(key, { sx: wp.x, sy: wp.y, sz: wp.z, count: 1 });
      } else {
        bucket.sx += wp.x;
        bucket.sy += wp.y;
        bucket.sz += wp.z;
        bucket.count++;
      }
    }
  });

  const positions = [];
  for (const b of grid.values()) {
    positions.push(new THREE.Vector3(b.sx / b.count, b.sy / b.count - 0.10, b.sz / b.count));
    if (positions.length >= maxCount) break;
  }
  return positions;
}

/**
 * Scans CityGenside_walks across ALL 49 city tiles + central parking parcels
 * so colourful nightlife ambient wash covers sidewalks & parking lots across the ENTIRE city!
 */
function extractSidewalkAndParkingPositions(cityRoot, maxCount = 2200) {
  const grid = new Map();
  const cellSize = 22.0;
  const wp = new THREE.Vector3();
  cityRoot.updateMatrixWorld(true);

  // 1. Sample sidewalks across ALL 49 city tiles
  cityRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const matName = Array.isArray(obj.material)
      ? obj.material.map((m) => m.name || '').join(' ')
      : obj.material?.name || '';
    if (!/CityGenside_walks/i.test(matName)) return;

    const pos = obj.geometry.attributes.position;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 900));
    for (let i = 0; i < pos.count; i += step) {
      wp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      const gx = Math.round(wp.x / cellSize);
      const gz = Math.round(wp.z / cellSize);
      const key = `sw_${gx}_${gz}`;
      if (!grid.has(key)) {
        grid.set(key, { pos: new THREE.Vector3(wp.x, 0.16, wp.z), size: 19 });
        if (grid.size >= maxCount) return;
      }
    }
  });

  // 2. Sample central Twelve parking parcels (skipping central park lawn x/z in [-56, 56])
  for (let x = -108; x <= 102; x += 24) {
    for (let z = -100; z <= 100; z += 24) {
      if (Math.abs(x) < 58 && Math.abs(z) < 56) continue;
      if (Math.abs(x) < 9 || Math.abs(z) < 9) continue; // keep ROADS strictly clean white-lit!
      const key = `pk_${x}_${z}`;
      grid.set(key, { pos: new THREE.Vector3(x, 0.175, z), size: 22 });
    }
  }

  return [...grid.values()];
}

/**
 * Scans CityGenBark across ALL 49 city tiles for subtle natural ground light under trees.
 */
function extractAllCityTreePositions(cityRoot, maxCount = 1200) {
  const grid = new Map();
  const cellSize = 14.0;
  const wp = new THREE.Vector3();
  cityRoot.updateMatrixWorld(true);

  cityRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const matName = Array.isArray(obj.material)
      ? obj.material.map((m) => m.name || '').join(' ')
      : obj.material?.name || '';
    if (!/Bark/i.test(matName)) return;

    const pos = obj.geometry.attributes.position;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += step) {
      wp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      if (wp.y < 0.0 || wp.y > 2.6) continue;
      const gx = Math.round(wp.x / cellSize);
      const gz = Math.round(wp.z / cellSize);
      const key = `${gx}_${gz}`;
      if (!grid.has(key)) {
        grid.set(key, new THREE.Vector3(wp.x, 0.20, wp.z));
        if (grid.size >= maxCount) return;
      }
    }
  });

  return [...grid.values()];
}

export class NightLightingManager {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'NightLightingRig';
    this.scene.add(this.group);

    this.lampPositions = [];
    this.lampLights = [];
    this.treePositions = [];
    this.treeLights = [];
    this.tvLedMats = [];
    this.tvLedLights = [];
    this.time = 0;
    this.lastSnapPos = new THREE.Vector3(Infinity, 0, Infinity);
    this.lastSnapYaw = 999;
    this.maxDynamicLights = 12;

    // Vibrant colourful nightlife palette for ALL city sidewalks, parking lots & trees
    this.accentColors = [
      new THREE.Color(0x00e5ff), // vivid cyan
      new THREE.Color(0xff2a9d), // vibrant magenta
      new THREE.Color(0x22e58b), // rich emerald
      new THREE.Color(0xffaa33), // warm amber gold
      new THREE.Color(0xa855f7), // rich electric violet
      new THREE.Color(0x3b82f6), // sapphire blue
    ];
  }

  init(cityRoot) {
    // 1. EXISTING ROAD STREETLAMPS ONLY — strictly on ROADS (never inside parking lots or park!)
    // Calm natural illumination so matte roads are easy to drive on without glare.
    const rawLamps = extractStreetlampPositions(cityRoot, 8000);
    // Skip white streetlamp pools inside central parking/park OR the 2 cleared Mega Garage blocks!
    const garageBlocks = [
      { x: -265, z: 510 },
      { x: 265, z: -510 },
    ];
    this.lampPositions = rawLamps.filter((p) => {
      const inCentralZone = p.x > -118 && p.x < 110 && p.z > -108 && p.z < 108;
      const onMainCrossRoad = Math.abs(p.x) < 9.5 || Math.abs(p.z) < 9.5;
      if (inCentralZone && !onMainCrossRoad) return false;
      for (const g of garageBlocks) {
        if (Math.abs(p.x - g.x) < 108 && Math.abs(p.z - g.z) < 102) return false;
      }
      return true;
    });
    this._buildNaturalRoadLampPools();

    // Dynamic pool of 6 smooth wide road PointLights (big GPU fragment-shader speed boost!)
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xfff1dc, 48, 72, 1.45);
      pl.position.set(0, -100, 0);
      this.group.add(pl);
      this.lampLights.push(pl);
    }

    // 2. RICH COLOURFUL WASH across ALL city SIDEWALKS & PARKING LOTS (skip cleared garage blocks!)
    const swPk = extractSidewalkAndParkingPositions(cityRoot, 2200).filter((it) => {
      for (const g of garageBlocks) {
        if (Math.abs(it.pos.x - g.x) < 108 && Math.abs(it.pos.z - g.z) < 102) return false;
      }
      return true;
    });
    this._buildSidewalkAndParkingColourWash(swPk);

    // 2b. EXTRA VIBRANT, FULL-COVERAGE COLOURFUL PARK LIGHTING (entire central park packed with colour!)
    this._buildVibrantParkColourShow();

    // 3. Vibrant soft ground light across ALL city trees (skip cleared garage blocks!)
    this.treePositions = extractAllCityTreePositions(cityRoot, 1200).filter((p) => {
      for (const g of garageBlocks) {
        if (Math.abs(p.x - g.x) < 108 && Math.abs(p.z - g.z) < 102) return false;
      }
      return true;
    });
    this._buildTreeColourWash();

    // Lean pool of 3 dynamic tree PointLights (ground wash already colours ALL city trees!)
    for (let i = 0; i < 3; i++) {
      const col = this.accentColors[i % this.accentColors.length];
      const tl = new THREE.PointLight(col, 44, 32, 1.5);
      tl.position.set(0, -100, 0);
      this.group.add(tl);
      this.treeLights.push(tl);
    }

    // 4. Subtle vertical architectural accent strips on a few plaza skyscrapers
    this._buildSkylineAccentStrips();

    // 5. Billboard: tiny circular red TV power indicator dot beneath pure-black OLED screen
    this._buildBillboardTvIndicator();
  }

  _buildNaturalRoadLampPools() {
    if (this.lampPositions.length === 0) return;
    const count = this.lampPositions.length;
    const dummy = new THREE.Object3D();

    // Soft, calm matte-road neutral warm-white pool (NO blinding road glare!)
    const poolTex = createSoftRadialTexture('rgba(255,244,224,0.58)', 'rgba(255,234,200,0.18)');
    const poolGeo = new THREE.PlaneGeometry(24, 24);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const pools = new THREE.InstancedMesh(poolGeo, poolMat, count);
    pools.name = 'StreetlampWideRoadPools';

    for (let i = 0; i < count; i++) {
      const p = this.lampPositions[i];
      dummy.position.set(p.x, 0.045, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pools.setMatrixAt(i, dummy.matrix);
    }
    pools.instanceMatrix.needsUpdate = true;
    this.group.add(pools);
  }

  _buildSidewalkAndParkingColourWash(items) {
    if (items.length === 0) return;
    const count = items.length;
    const dummy = new THREE.Object3D();

    const washTex = createSoftRadialTexture('rgba(255,255,255,0.72)', 'rgba(255,255,255,0.22)');
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: washTex,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = 'SidewalkParkingColourWash';

    for (let i = 0; i < count; i++) {
      const it = items[i];
      dummy.position.set(it.pos.x, it.pos.y, it.pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(it.size * 1.18, 1, it.size * 1.18);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, this.accentColors[i % this.accentColors.length]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  _buildVibrantParkColourShow() {
    // Pack the ENTIRE Central Park (lawn, walkways, trees & fountain) with rich, joyful multi-colour light!
    const spots = [];
    for (let x = -50; x <= 50; x += 12.5) {
      for (let z = -48; z <= 48; z += 12.0) {
        spots.push({ x, z, size: 17 });
      }
    }

    const dummy = new THREE.Object3D();
    const tex = createSoftRadialTexture('rgba(255,255,255,0.88)', 'rgba(255,255,255,0.34)');
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const parkWash = new THREE.InstancedMesh(geo, mat, spots.length);
    parkWash.name = 'CentralParkColourShow';

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, 0.34, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.size, 1, s.size);
      dummy.updateMatrix();
      parkWash.setMatrixAt(i, dummy.matrix);
      parkWash.setColorAt(i, this.accentColors[i % this.accentColors.length]);
    }
    parkWash.instanceMatrix.needsUpdate = true;
    if (parkWash.instanceColor) parkWash.instanceColor.needsUpdate = true;
    this.group.add(parkWash);
  }

  _buildTreeColourWash() {
    if (this.treePositions.length === 0) return;
    const count = this.treePositions.length;
    const dummy = new THREE.Object3D();

    const tex = createSoftRadialTexture('rgba(255,255,255,0.78)', 'rgba(255,255,255,0.24)');
    const geo = new THREE.PlaneGeometry(9.5, 9.5);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.40,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = 'AllCityTreeGroundWash';

    for (let i = 0; i < count; i++) {
      const p = this.treePositions[i];
      dummy.position.set(p.x, 0.21, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, this.accentColors[i % this.accentColors.length]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  _buildSkylineAccentStrips() {
    const strips = [
      { x: -150, y: 42, z: -150, h: 68, col: 0x22d3ee },
      { x: 148, y: 38, z: -155, h: 60, col: 0x22d3ee },
      { x: -152, y: 32, z: 145, h: 48, col: 0xff5a5f },
      { x: 152, y: 46, z: 140, h: 72, col: 0x38bdf8 },
    ];
    const geo = new THREE.BoxGeometry(0.65, 1, 0.65);
    for (const s of strips) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(s.col).multiplyScalar(1.4),
        toneMapped: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(1, s.h, 1);
      mesh.position.set(s.x, s.y, s.z);
      this.group.add(mesh);
    }
  }

  _buildBillboardTvIndicator() {
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x0a0b0e,
      roughness: 0.5,
      metalness: 0.7,
    });
    const glowTex = createSoftRadialTexture('rgba(255,60,70,0.85)', 'rgba(255,20,35,0.28)');

    const dots = [
      { x: 0, y: 37.35, z: 1.05, r: 0.22 },
      { x: 0, y: 37.35, z: -1.05, r: 0.22 },
      { x: 39.5, y: 37.35, z: 1.05, r: 0.18 },
      { x: -39.5, y: 37.35, z: -1.05, r: 0.18 },
    ];

    for (const d of dots) {
      const bezel = new THREE.Mesh(
        new THREE.CylinderGeometry(d.r + 0.08, d.r + 0.08, 0.20, 16),
        ringMat
      );
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(d.x, d.y, d.z);
      this.group.add(bezel);

      const ledMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.0, 0.15, 0.22),
        toneMapped: false,
      });
      this.tvLedMats.push(ledMat);

      const led = new THREE.Mesh(new THREE.SphereGeometry(d.r, 14, 14), ledMat);
      led.position.set(d.x, d.y, d.z + (d.z > 0 ? 0.11 : -0.11));
      this.group.add(led);

      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 0.45,
        })
      );
      sprite.position.copy(led.position);
      sprite.scale.setScalar(d.r * 6.0);
      this.group.add(sprite);

      if (d.x === 0) {
        const pl = new THREE.PointLight(0xff2035, 2.4, 10, 2.0);
        pl.position.set(d.x, d.y - 0.15, d.z + (d.z > 0 ? 0.9 : -0.9));
        this.group.add(pl);
        this.tvLedLights.push(pl);
      }
    }
  }

  setMaxDynamicLights(count) {
    this.maxDynamicLights = count;
    this.lastSnapPos.set(Infinity, 0, Infinity);
  }

  update(dt, carPos, heading = 0) {
    this.time += dt;

    const pulse = 0.72 + 0.28 * Math.sin(this.time * 2.1);
    for (let i = 0; i < this.tvLedMats.length; i++) {
      this.tvLedMats[i].color.setRGB(2.0 * pulse, 0.15 * pulse, 0.22 * pulse);
    }
    for (let i = 0; i < this.tvLedLights.length; i++) {
      this.tvLedLights[i].intensity = 2.4 * pulse;
    }

    const yawDiff = Math.abs(heading - this.lastSnapYaw);
    if (carPos.distanceToSquared(this.lastSnapPos) > 64 || yawDiff > 0.45) {
      this.lastSnapPos.copy(carPos);
      this.lastSnapYaw = heading;

      const fwdX = -Math.sin(heading);
      const fwdZ = -Math.cos(heading);
      // Focus further down the road ahead so lamps light far ahead along the user's driving road!
      const focusX = carPos.x + fwdX * 36;
      const focusZ = carPos.z + fwdZ * 36;

      const lampBudget = Math.min(this.lampLights.length, Math.max(3, this.maxDynamicLights - 3));
      if (this.lampPositions.length > 0) {
        // Zero-allocation top-K scan (eliminates ~8000-element .map().sort() GC spikes every 8m!)
        const topIdx = new Int32Array(lampBudget).fill(-1);
        const topD2 = new Float64Array(lampBudget).fill(Infinity);
        for (let j = 0; j < this.lampPositions.length; j++) {
          const p = this.lampPositions[j];
          const dx = p.x - focusX;
          const dz = p.z - focusZ;
          const d2 = dx * dx + dz * dz;
          if (d2 >= topD2[lampBudget - 1]) continue;
          let k = lampBudget - 1;
          while (k > 0 && d2 < topD2[k - 1]) {
            topD2[k] = topD2[k - 1];
            topIdx[k] = topIdx[k - 1];
            k--;
          }
          topD2[k] = d2;
          topIdx[k] = j;
        }

        for (let i = 0; i < this.lampLights.length; i++) {
          if (i < lampBudget && topIdx[i] >= 0) {
            const p = this.lampPositions[topIdx[i]];
            this.lampLights[i].position.set(p.x, p.y - 0.15, p.z);
            this.lampLights[i].visible = true;
          } else {
            this.lampLights[i].visible = false;
          }
        }
      }

      const treeBudget = Math.min(this.treeLights.length, 6);
      if (this.treePositions.length > 0) {
        const topIdx = new Int32Array(treeBudget).fill(-1);
        const topD2 = new Float64Array(treeBudget).fill(Infinity);
        for (let j = 0; j < this.treePositions.length; j++) {
          const p = this.treePositions[j];
          const dx = p.x - carPos.x;
          const dz = p.z - carPos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= topD2[treeBudget - 1]) continue;
          let k = treeBudget - 1;
          while (k > 0 && d2 < topD2[k - 1]) {
            topD2[k] = topD2[k - 1];
            topIdx[k] = topIdx[k - 1];
            k--;
          }
          topD2[k] = d2;
          topIdx[k] = j;
        }

        for (let i = 0; i < this.treeLights.length; i++) {
          if (i < treeBudget && topIdx[i] >= 0) {
            const idx = topIdx[i];
            const p = this.treePositions[idx];
            this.treeLights[i].position.set(p.x, 2.0, p.z);
            this.treeLights[i].color.copy(this.accentColors[idx % this.accentColors.length]);
            this.treeLights[i].visible = true;
          } else {
            this.treeLights[i].visible = false;
          }
        }
      }
    }
  }
}
