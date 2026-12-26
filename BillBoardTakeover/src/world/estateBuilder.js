import * as THREE from 'three';

/**
 * Procedural PBR textures (cached once, zero network/file weight, crisp night visuals!)
 */
function makeWindowTexture(seed = 1, warmBias = 0.72) {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0c1118';
  ctx.fillRect(0, 0, w, h);

  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  const cols = 4;
  const rows = 3;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const lit = rand() < warmBias;
      const x = col * cw + 6;
      const y = r * rh + 10;
      const ww = cw - 12;
      const hh = rh - 18;

      if (lit) {
        const isWarm = rand() < 0.80;
        const grad = ctx.createLinearGradient(x, y, x, y + hh);
        if (isWarm) {
          const b = 0.68 + rand() * 0.32;
          grad.addColorStop(0, `rgba(${Math.round(255 * b)}, ${Math.round(212 * b)}, ${Math.round(148 * b)}, 1)`);
          grad.addColorStop(0.55, `rgba(${Math.round(228 * b)}, ${Math.round(166 * b)}, ${Math.round(98 * b)}, 1)`);
          grad.addColorStop(1, `rgba(${Math.round(115 * b)}, ${Math.round(78 * b)}, ${Math.round(48 * b)}, 1)`);
        } else {
          grad.addColorStop(0, 'rgba(182, 224, 245, 0.95)');
          grad.addColorStop(1, 'rgba(72, 112, 138, 0.95)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, ww, hh);

        ctx.fillStyle = 'rgba(14, 16, 22, 0.32)';
        ctx.fillRect(x, y + hh * 0.68, ww, hh * 0.32);
        if (rand() < 0.55) {
          ctx.fillRect(x, y, ww * 0.22, hh);
        }
      } else {
        ctx.fillStyle = '#131d28';
        ctx.fillRect(x, y, ww, hh);
      }

      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, ww, hh);
      ctx.beginPath();
      ctx.moveTo(x + ww / 2, y);
      ctx.lineTo(x + ww / 2, y + hh);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makePaverTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw / 2);
    for (let col = -1; col <= cols; col++) {
      const shade = 38 + ((r * 13 + col * 7) & 15);
      ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 8})`;
      ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 14);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Architectural poured concrete / acoustic panel textures for realistic showroom walls!
 */
function makeWallTextures() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d');

  // Deep matte slate-charcoal panel base
  ctx.fillStyle = '#1e222b';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, size, size);

  let s = 4211;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  // Large architectural panel tiles with subtle tonal variation
  const cols = 4;
  const rows = 2;
  const pw = size / cols;
  const ph = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const shade = 28 + Math.round((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
      ctx.fillRect(col * pw + 2, r * ph + 2, pw - 4, ph - 4);

      const rs = 155 + Math.round((rand() - 0.5) * 45);
      rctx.fillStyle = `rgb(${rs}, ${rs}, ${rs})`;
      rctx.fillRect(col * pw + 2, r * ph + 2, pw - 4, ph - 4);

      // Subtle architectural concrete tie-rod holes
      ctx.fillStyle = 'rgba(8, 10, 14, 0.55)';
      for (const hx of [14, pw - 14]) {
        for (const hy of [18, ph - 18]) {
          ctx.beginPath();
          ctx.arc(col * pw + hx, r * ph + hy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Fine mineral grain across wall panels
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * 0.08;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${a})`;
    ctx.fillRect(x, y, 2, 2);
    rctx.fillStyle = `rgba(${v},${v},${v},${a * 1.4})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Crisp recessed panel seams
  ctx.strokeStyle = '#0d1016';
  ctx.lineWidth = 3;
  for (let c0 = 0; c0 <= cols; c0++) {
    ctx.beginPath();
    ctx.moveTo(c0 * pw, 0);
    ctx.lineTo(c0 * pw, size);
    ctx.stroke();
  }
  for (let r0 = 0; r0 <= rows; r0++) {
    ctx.beginPath();
    ctx.moveTo(0, r0 * ph);
    ctx.lineTo(size, r0 * ph);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1.5);

  const rough = new THREE.CanvasTexture(rc);
  rough.wrapS = THREE.RepeatWrapping;
  rough.wrapT = THREE.RepeatWrapping;
  rough.repeat.set(3, 1.5);

  return { map, rough };
}

/**
 * Realistic dark-graphite showroom epoxy floor textures (tiles + expansion joints + micro scuffs!)
 */
function makeEpoxyFloorTextures() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d');

  ctx.fillStyle = '#1b1f28';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#525252';
  rctx.fillRect(0, 0, size, size);

  let s = 9187;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  // Large polished garage epoxy concrete slabs
  const n = 4;
  const step = size / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      const sh = 24 + Math.round((rand() - 0.5) * 8);
      ctx.fillStyle = `rgb(${sh}, ${sh + 3}, ${sh + 9})`;
      ctx.fillRect(col * step + 1, r * step + 1, step - 2, step - 2);

      const rv = 68 + Math.round((rand() - 0.5) * 32);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(col * step + 1, r * step + 1, step - 2, step - 2);
    }
  }

  // Subtle realistic matte aggregate speckle & micro wear marks
  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.045})`;
    ctx.fillRect(x, y, 2, 2);
    rctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.14})`;
    rctx.fillRect(x, y, 3, 2);
  }

  // Crisp subtle expansion joints
  ctx.strokeStyle = 'rgba(9, 11, 16, 0.72)';
  ctx.lineWidth = 2;
  rctx.strokeStyle = 'rgb(190,190,190)';
  rctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();

    rctx.beginPath();
    rctx.moveTo(i * step, 0);
    rctx.lineTo(i * step, size);
    rctx.moveTo(0, i * step);
    rctx.lineTo(size, i * step);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 3.5);

  const rough = new THREE.CanvasTexture(rc);
  rough.wrapS = THREE.RepeatWrapping;
  rough.wrapT = THREE.RepeatWrapping;
  rough.repeat.set(4, 3.5);

  return { map, rough };
}

/**
 * Soft Gaussian radial light-pool texture (used for realistic RGB wall bleed & glowing bollard ground pools!)
 */
export function makeSoftGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.45)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.12)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShutterTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b1f27';
  ctx.fillRect(0, 0, 256, 512);

  // Horizontal opaque corrugated rolling-shutter slats (zero transparency!)
  const slats = 24;
  const sh = 512 / slats;
  for (let i = 0; i < slats; i++) {
    const y = i * sh;
    const g = ctx.createLinearGradient(0, y, 0, y + sh);
    g.addColorStop(0.0, '#11141a');
    g.addColorStop(0.18, '#2b313d');
    g.addColorStop(0.55, '#222732');
    g.addColorStop(0.88, '#171b22');
    g.addColorStop(1.0, '#0c0f14');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 256, sh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared material palette for the luxury estate + pro gaming lobby (Gaming RGB palette:
 * Electric Purple + Neon Magenta + Cyber Cyan — zero tricolor logo theme!).
 */
export function createEstateMaterials() {
  const winTex = makeWindowTexture(7, 0.72);
  const winTexSide = makeWindowTexture(19, 0.62);
  const paverTex = makePaverTexture();
  const shutterTex = makeShutterTexture();
  const wallTex = makeWallTextures();
  const floorTex = makeEpoxyFloorTextures();
  const softGlowTex = makeSoftGlowTexture();

  return {
    softGlowTex,
    concreteDark: new THREE.MeshStandardMaterial({
      color: 0x20242c,
      roughness: 0.88,
      metalness: 0.08,
    }),
    concreteMid: new THREE.MeshStandardMaterial({
      color: 0x353b45,
      roughness: 0.86,
      metalness: 0.06,
    }),
    travertine: new THREE.MeshStandardMaterial({
      color: 0xbdb5a5,
      roughness: 0.82,
      metalness: 0.03,
    }),
    cedarWood: new THREE.MeshStandardMaterial({
      color: 0x7c4e2d,
      roughness: 0.76,
      metalness: 0.05,
    }),
    teakDeck: new THREE.MeshStandardMaterial({
      color: 0x6b462c,
      roughness: 0.78,
      metalness: 0.04,
    }),
    darkBronze: new THREE.MeshStandardMaterial({
      color: 0x171b22,
      roughness: 0.42,
      metalness: 0.76,
    }),
    lawn: new THREE.MeshStandardMaterial({
      color: 0x214a32,
      roughness: 0.96,
      metalness: 0.0,
    }),
    trunk: new THREE.MeshStandardMaterial({
      color: 0x3e2d22,
      roughness: 0.95,
      metalness: 0.0,
    }),
    foliage: new THREE.MeshStandardMaterial({
      color: 0x205234,
      roughness: 0.90,
      metalness: 0.0,
    }),
    paver: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: paverTex,
      roughness: 0.88,
      metalness: 0.04,
    }),
    shutterMetal: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shutterTex,
      roughness: 0.44,
      metalness: 0.68,
      side: THREE.DoubleSide,
    }),
    lobbyWall: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex.map,
      roughnessMap: wallTex.rough,
      bumpMap: wallTex.rough,
      bumpScale: 0.08,
      roughness: 0.84,
      metalness: 0.14,
    }),
    lobbyRib: new THREE.MeshStandardMaterial({
      color: 0x232835,
      roughness: 0.42,
      metalness: 0.72,
    }),
    lobbyFloor: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex.map,
      roughnessMap: floorTex.rough,
      bumpMap: floorTex.rough,
      bumpScale: 0.03,
      roughness: 0.34,
      metalness: 0.24,
      envMapIntensity: 0.42,
    }),
    windowMain: new THREE.MeshStandardMaterial({
      color: 0x222933,
      map: winTex,
      emissive: 0xffd79e,
      emissiveMap: winTex,
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.45,
    }),
    windowSide: new THREE.MeshStandardMaterial({
      color: 0x222933,
      map: winTexSide,
      emissive: 0xffd296,
      emissiveMap: winTexSide,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.45,
    }),
    warmGlow: new THREE.MeshBasicMaterial({
      color: 0xffdca6,
      toneMapped: false,
    }),
    warmStrip: new THREE.MeshBasicMaterial({
      color: 0xffc67d,
      toneMapped: false,
    }),
    // Pure eSports Gaming Lobby RGB theme (Electric Purple + Neon Magenta + Cyber Cyan!)
    gamingPurple: new THREE.MeshBasicMaterial({
      color: 0x9333ff,
      toneMapped: false,
    }),
    gamingMagenta: new THREE.MeshBasicMaterial({
      color: 0xff2bd6,
      toneMapped: false,
    }),
    gamingCyan: new THREE.MeshBasicMaterial({
      color: 0x00d8ff,
      toneMapped: false,
    }),
    gateSteel: new THREE.MeshStandardMaterial({
      color: 0x151920,
      roughness: 0.40,
      metalness: 0.80,
    }),
    roofTop: new THREE.MeshStandardMaterial({
      color: 0x2a2f3a,
      roughness: 0.90,
      metalness: 0.05,
    }),
  };
}

/**
 * Container-local solid collision boxes matching EXACTLY the outer road curb edges
 * (`X: [-122.4, +112.5], Z: [-116.3, +116.3]` measured directly from City_tile_02-01)!
 *
 * STRICTLY seals ALL walls, lawns, courtyards, and outer borders so the car NEVER clips
 * through garage walls OR enters any un-drivable gap beside the road!
 *
 * Open drivable area ONLY:
 *   - Spacious Garage interior: X ∈ [-22.4, +22.4], Z ∈ [-20.5, +19.0]
 *   - Wide Grand Driveway corridor: X ∈ [-22.4, +22.4], Z ∈ [-116.3, -20.5]
 */
export const ESTATE_LOCAL_COLLIDERS = [
  // Entire West wing (garage West wall + mansion + front lawn + perimeter) right to West road curb (-122.4)!
  { x0: -122.4, x1: -22.6, z0: -116.3, z1: 116.3 },

  // Entire East wing (garage East wall + garden courtyard + front lawn + perimeter) right to East road curb (+112.5)!
  { x0: 22.6, x1: 112.5, z0: -116.3, z1: 116.3 },

  // Entire South rear zone behind garage back wall (+19.2 -> South road curb +116.3)!
  { x0: -23.0, x1: 23.0, z0: 19.2, z1: 116.3 },
];

function addBox(parent, x0, x1, y0, y1, z0, z1, mat) {
  const w = x1 - x0;
  const h = y1 - y0;
  const d = z1 - z0;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  parent.add(mesh);
  return mesh;
}

/**
 * Builds the ENTIRE Luxury Grand House Estate filling 100% of the city block right to the road curbs
 * (`X: [-122.2, +112.3], Z: [-116.1, +116.1]`) — ZERO empty dead-zone around the house,
 * ZERO gates (wide-open garage & driveway exit!), warm bollard lamps on solid curb walls!
 */
export function buildGrandEstate(container, mats, idSuffix) {
  const estate = new THREE.Group();
  estate.name = `GrandEstate_${idSuffix}`;

  // ── 1. GROUNDING SURFACES FLUSH TO EXACT CITY ROAD CURBS (zero gap!) ─────────
  // Base manicured lawn covering the ENTIRE inner city block edge-to-edge (top y = 0.04)
  addBox(estate, -122.2, 112.3, -0.04, 0.04, -116.1, 116.1, mats.lawn);

  // WIDE 48m-wide slate paver grand driveway connecting seamlessly to North city road (-117.5)! (top y = 0.09)
  addBox(estate, -24, 24, 0.04, 0.09, -117.5, 22, mats.paver);

  // Clean subtle center road dashes on driveway (ZERO blue glowing floor lights!)
  for (let z = -108; z <= -28; z += 14) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 7.0), mats.concreteMid);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.105, z);
    estate.add(dash);
  }

  // Travertine terrace aprons framing Mansion & East garden lounge courtyard (top y = 0.11)
  addBox(estate, -114, -25, 0.04, 0.11, -104, 108, mats.travertine);
  addBox(estate, 25, 106, 0.04, 0.11, -104, 108, mats.travertine);

  // Continuous SOLID architectural concrete + dark-steel curb walls lining BOTH sides of driveway
  // all the way to the North road edge (-115.6)!
  addBox(estate, -25.2, -23.4, 0.04, 1.35, -115.6, -21.0, mats.concreteMid);
  addBox(estate, 23.4, 25.2, 0.04, 1.35, -115.6, -21.0, mats.concreteMid);
  addBox(estate, -25.4, -23.2, 1.35, 1.58, -115.6, -21.0, mats.darkBronze);
  addBox(estate, 23.2, 25.4, 1.35, 1.58, -115.6, -21.0, mats.darkBronze);

  // ── 2. WEST GRAND MANSION (3-story modern luxury villa!) ────────────────────
  addBox(estate, -108, -32, 0.11, 13.5, -54, 96, mats.concreteDark);
  addBox(estate, -32.0, -31.5, 0.8, 12.6, -48, 90, mats.windowMain);
  addBox(estate, -102, -36, 0.8, 12.6, -54.5, -54.0, mats.windowMain);
  addBox(estate, -108.5, -108.0, 0.8, 12.6, -48, 88, mats.windowSide);

  addBox(estate, -111, -27, 4.8, 5.8, -58, 99, mats.travertine);
  addBox(estate, -111, -27, 9.2, 10.2, -58, 99, mats.travertine);
  addBox(estate, -112, -25, 13.4, 14.9, -60, 100, mats.concreteMid);
  addBox(estate, -110, -26.5, 13.15, 13.42, -58.8, -54.2, mats.cedarWood);

  addBox(estate, -27.6, -27.2, 9.1, 9.25, -50, 92, mats.warmStrip);
  addBox(estate, -27.6, -27.2, 13.3, 13.45, -52, 94, mats.warmStrip);
  addBox(estate, -102, -32, 13.3, 13.45, -59.4, -59.0, mats.warmStrip);

  // Penthouse
  addBox(estate, -94, -44, 14.9, 21.8, -32, 54, mats.concreteDark);
  addBox(estate, -44.0, -43.5, 15.6, 20.8, -28, 50, mats.windowSide);
  addBox(estate, -90, -48, 15.6, 20.8, -32.5, -32.0, mats.windowMain);
  addBox(estate, -97, -40, 21.6, 23.0, -36, 58, mats.travertine);
  addBox(estate, -95, -42, 23.0, 23.5, -34, 56, mats.roofTop);

  // Forward-projecting Mansion North-West wing
  addBox(estate, -100, -46, 0.11, 9.8, -90, -54, mats.travertine);
  addBox(estate, -96, -50, 0.9, 9.0, -90.5, -90.0, mats.windowMain);
  addBox(estate, -46.0, -45.5, 0.9, 9.0, -86, -58, mats.windowSide);
  addBox(estate, -102, -42, 9.6, 11.0, -93, -53, mats.concreteDark);

  // Connector bridge into garage West wall
  addBox(estate, -32, -25, 0.11, 7.6, -12, 22, mats.concreteDark);
  addBox(estate, -32, -25, 7.4, 8.8, -14, 24, mats.cedarWood);

  // ── 3. REAR CONNECTED MANSION WING ──────────────────────────────────────────
  addBox(estate, -32, 102, 0.11, 12.2, 30, 100, mats.concreteDark);
  addBox(estate, -24, 96, 0.9, 11.4, 29.5, 30.0, mats.windowMain);
  addBox(estate, -24, 96, 0.9, 11.4, 100.0, 100.5, mats.windowSide);
  addBox(estate, -34, 104, 5.8, 6.8, 26, 102, mats.travertine);
  addBox(estate, -35, 105, 12.0, 13.5, 25, 103, mats.concreteMid);
  addBox(estate, -33, 103, 11.82, 12.05, 25.4, 25.7, mats.warmStrip);
  // Rooftop sky-lounge glass cube
  addBox(estate, 24, 84, 13.5, 19.2, 42, 86, mats.concreteDark);
  addBox(estate, 28, 80, 14.2, 18.4, 41.5, 42.0, mats.windowMain);
  addBox(estate, 21, 87, 19.0, 20.4, 39, 89, mats.travertine);

  // ── 4. EAST GARDEN COURTYARD & GUEST LOUNGE PAVILION (no swimming pool!) ────
  addBox(estate, 28, 96, 0.11, 0.18, -46, 18, mats.lawn);
  addBox(estate, 42, 80, 0.18, 0.25, -32, 6, mats.teakDeck);
  addBox(estate, 50, 72, 0.25, 0.30, -25, -1, mats.travertine);

  addBox(estate, 46, 98, 0.11, 6.8, -88, -54, mats.concreteDark);
  addBox(estate, 50, 94, 0.7, 6.2, -54.0, -53.5, mats.windowMain);
  addBox(estate, 50, 94, 0.7, 6.2, -88.5, -88.0, mats.windowSide);
  addBox(estate, 43, 101, 6.6, 7.9, -91, -50, mats.cedarWood);
  addBox(estate, 44, 100, 6.45, 6.65, -50.5, -50.1, mats.warmStrip);

  const pergolaGeo = new THREE.BoxGeometry(0.6, 0.5, 18);
  const pergolas = new THREE.InstancedMesh(pergolaGeo, mats.darkBronze, 10);
  const dm = new THREE.Object3D();
  for (let i = 0; i < 10; i++) {
    dm.position.set(49 + i * 4.5, 6.8, -45);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(1, 1, 1);
    dm.updateMatrix();
    pergolas.setMatrixAt(i, dm.matrix);
  }
  estate.add(pergolas);

  // ── 5. PERIMETER ESTATE WALL FLUSH TO ALL 4 CITY ROAD CURBS (OPEN DRIVEWAY, ZERO GATE!) ──
  // North front wall flush to z = -115.6 (wide-open driveway entrance X ∈ [-23.4, +23.4], NO gate!)
  addBox(estate, -122.2, -24, 0.04, 2.3, -116.1, -113.5, mats.concreteMid);
  addBox(estate, 24, 112.3, 0.04, 2.3, -116.1, -113.5, mats.concreteMid);
  addBox(estate, -122.2, -24, 2.3, 3.0, -115.5, -114.1, mats.cedarWood);
  addBox(estate, 24, 112.3, 2.3, 3.0, -115.5, -114.1, mats.cedarWood);

  // South, West & East perimeter walls flush to exact road curbs!
  addBox(estate, -122.2, 112.3, 0.04, 2.8, 113.5, 116.1, mats.concreteMid);
  addBox(estate, -122.2, -119.6, 0.04, 2.8, -116.1, 116.1, mats.concreteMid);
  addBox(estate, 109.7, 112.3, 0.04, 2.8, -116.1, 116.1, mats.concreteMid);

  // Clean stone entrance pillars framing the wide-open driveway (ZERO gate leaves, ZERO logo!)
  for (const gx of [-25.5, 25.5]) {
    addBox(estate, gx - 2.3, gx + 2.3, 0.04, 5.8, -116.2, -111.6, mats.travertine);
    addBox(estate, gx - 2.6, gx + 2.6, 5.8, 6.4, -116.5, -111.3, mats.concreteDark);
    addBox(estate, gx - 1.5, gx + 1.5, 4.9, 5.25, -116.3, -116.1, mats.warmGlow);
    addBox(estate, gx - 1.5, gx + 1.5, 4.9, 5.25, -111.5, -111.3, mats.warmGlow);
  }

  // ── 6. RESTORED OUTER AUTOMATIC DUAL-SLIDING ESTATE FRONT GATE (NO logo!) ───
  const gateLeafL = new THREE.Group();
  const gateLeafR = new THREE.Group();
  for (const [leaf, sign] of [[gateLeafL, -1], [gateLeafR, 1]]) {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(23.2, 3.8, 0.44),
      mats.gateSteel
    );
    frame.position.set(sign * 11.7, 2.0, -114.2);
    leaf.add(frame);
    const woodInlay = new THREE.Mesh(
      new THREE.BoxGeometry(21.8, 2.35, 0.50),
      mats.cedarWood
    );
    woodInlay.position.set(sign * 11.7, 2.0, -114.2);
    leaf.add(woodInlay);
    // Thin vertical metal slats across gate for realistic luxury look
    for (let s = -9; s <= 9; s += 3) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.4, 0.54), mats.darkBronze);
      slat.position.set(sign * 11.7 + s, 2.0, -114.2);
      leaf.add(slat);
    }
    const edgeGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.20, 3.2, 0.56),
      mats.warmGlow
    );
    edgeGlow.position.set(sign * 0.25, 2.0, -114.2);
    leaf.add(edgeGlow);
  }
  estate.add(gateLeafL);
  estate.add(gateLeafR);

  // ── 7. REAL ILLUMINATED DRIVEWAY BOLLARD LAMPS (glowing bulbs + pools + real PointLights!) ──
  const bollardSpots = [];
  for (let z = -104; z <= -28; z += 12) {
    bollardSpots.push([-24.3, z], [24.3, z]);
  }
  const bolPost = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.45, 0.95, 0.45),
    mats.darkBronze,
    bollardSpots.length
  );
  const bolCap = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.52, 0.26, 0.52),
    new THREE.MeshBasicMaterial({ color: 0xffe4b3, toneMapped: false }),
    bollardSpots.length
  );
  const bolTopHat = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.62, 0.12, 0.62),
    mats.darkBronze,
    bollardSpots.length
  );

  // Soft warm ground light-pool decals right beside EVERY bollard lamp (zero GPU hit!)
  const poolMat = new THREE.MeshBasicMaterial({
    map: mats.softGlowTex,
    color: 0xffc97d,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolGeo = new THREE.PlaneGeometry(13.5, 13.5);
  const haloMat = new THREE.MeshBasicMaterial({
    map: mats.softGlowTex,
    color: 0xffd596,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloGeo = new THREE.PlaneGeometry(4.2, 4.2);

  bollardSpots.forEach(([bx, bz], idx) => {
    dm.position.set(bx, 2.05, bz);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(1, 1, 1);
    dm.updateMatrix();
    bolPost.setMatrixAt(idx, dm.matrix);

    dm.position.set(bx, 2.60, bz);
    dm.updateMatrix();
    bolCap.setMatrixAt(idx, dm.matrix);

    dm.position.set(bx, 2.78, bz);
    dm.updateMatrix();
    bolTopHat.setMatrixAt(idx, dm.matrix);

    // Warm spilled light pool across driveway pavers + lawn edge right next to lamp!
    const lp = new THREE.Mesh(poolGeo, poolMat);
    lp.rotation.x = -Math.PI / 2;
    lp.position.set(bx + (bx < 0 ? 4.2 : -4.2), 0.115, bz);
    estate.add(lp);

    // Soft glowing bulb aura visible from any camera angle
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(bx, 2.62, bz);
    halo.rotation.y = Math.PI / 2;
    estate.add(halo);
  });
  estate.add(bolPost);
  estate.add(bolCap);
  estate.add(bolTopHat);

  // Real warm PointLights on G1 driveway so curb walls, trees & pavers genuinely glow!
  if (idSuffix === 'G1') {
    const lampLightCoords = [
      [-21.5, 3.3, -38],
      [21.5, 3.3, -62],
      [-21.5, 3.3, -86],
      [21.5, 3.3, -106],
    ];
    for (const [lx, ly, lz] of lampLightCoords) {
      const pl = new THREE.PointLight(0xffcb88, 36, 36, 1.55);
      pl.position.set(lx, ly, lz);
      estate.add(pl);
    }
  }

  // ── 7. INSTANCED MANICURED ESTATE TREES ─────────────────────────────────────
  const treeCoords = [
    [-110, -104], [-92, -104], [-74, -104], [-56, -104], [-38, -104],
    [38, -104], [56, -104], [74, -104], [92, -104], [102, -92],
    [102, -40], [102, -18], [102, 4], [102, 24],
    [36, 20], [56, 20], [74, 20], [92, 20],
    [-114, -70], [-114, -34], [-114, 2], [-114, 38], [-114, 74],
    [-70, 108], [-25, 108], [25, 108], [70, 108],
  ];
  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.32, 0.48, 5.2, 6),
    mats.trunk,
    treeCoords.length
  );
  const crownInst = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(3.2, 0),
    mats.foliage,
    treeCoords.length
  );
  treeCoords.forEach(([tx, tz], idx) => {
    const sc = 0.85 + ((idx * 17) % 10) * 0.055;
    dm.position.set(tx, 2.6 * sc, tz);
    dm.rotation.set(0, idx * 0.9, 0);
    dm.scale.set(sc, sc, sc);
    dm.updateMatrix();
    trunkInst.setMatrixAt(idx, dm.matrix);

    dm.position.set(tx, 6.2 * sc, tz);
    dm.scale.set(sc * 1.15, sc * 0.95, sc * 1.15);
    dm.updateMatrix();
    crownInst.setMatrixAt(idx, dm.matrix);
  });
  estate.add(trunkInst);
  estate.add(crownInst);

  container.add(estate);
  return {
    estate,
    gateLeafL,
    gateLeafR,
    gateProgress: 0,
  };
}
