import * as THREE from 'three';
import {
  createEstateMaterials,
  buildGrandEstate,
  ESTATE_LOCAL_COLLIDERS,
} from './estateBuilder.js';

// Two exact OPPOSITE city blocks cleared completely to hold the Grand Mansion + Gaming Lobby Garage estates!
// Center Billboard / Central Park is at (0, 0) = City tile 03-03.
export const GARAGE_SPOTS = [
  {
    id: 'G1',
    tileName: 'City_tile_02-01',
    x: -265,
    z: 510,
    yaw: 0, // facing North (-Z) straight out the rolling shutter & wide curbed driveway toward the Billboard!
    label: 'START ESTATE',
  },
  {
    id: 'G2',
    tileName: 'City_tile_04-05',
    x: 265,
    z: -510,
    yaw: Math.PI, // exact opposite estate facing South (+Z) toward the Billboard!
    label: 'NORTH ESTATE',
  },
];

const KEEP_ON_CLEARED_BLOCK = /CityGen_Streets|CityGen_lanes/i;

export class GarageManager {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'MegaGaragesGroup';
    this.scene.add(this.group);

    this.clearedTiles = [];
    this.garageBoxes = [];

    // Live animated components
    this.fans = [];          // { rotor, outerMat, innerMat, phase }
    this.rgbStrips = [];     // subtle gaming RGB wall/ceiling accent strips
    this.estates = [];       // { spot, ctrl }
    this.animTime = 0;
    this.lockoutGates = false; // slams outer gates shut when player escapes police!
    this._tmpColor = new THREE.Color();
  }

  /**
   * Clears all buildings, sidewalks, trees & props inside the 2 opposite target city blocks,
   * leaving ONLY the outer road asphalt & lane markings connected seamlessly to the city grid!
   */
  clearOppositeBlocks(cityRoot) {
    const targets = new Set(GARAGE_SPOTS.map((g) => g.tileName));

    cityRoot.children.forEach((child) => {
      const normalized = (child.name || '').replace(/ /g, '_');
      if (!targets.has(normalized)) return;

      child.traverse((obj) => {
        if (!obj.isMesh) return;
        const matName = Array.isArray(obj.material)
          ? obj.material.map((m) => m.name || '').join(' ')
          : obj.material?.name || '';
        obj.visible = KEEP_ON_CLEARED_BLOCK.test(matName);
      });

      this.clearedTiles.push(normalized);
    });
  }

  /**
   * Builds a photorealistic industrial-luxury wall turbine exhaust fan (real-life anodized steel
   * duct housing + concentric protective wire guard grille + 9 slim pitched blades + subtle
   * recessed backlit LED halo ring behind the bezel lip — zero toy-plastic look!).
   */
  _createCpuRgbFan(radius, matShroud, matBlade, phase) {
    const fanGroup = new THREE.Group();

    // Brushed gunmetal circular duct housing bezel (real-world cylindrical exhaust louver!)
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.12, radius * 1.16, 0.72, 36, 1, true),
      matShroud
    );
    housing.rotation.x = Math.PI / 2;
    housing.position.z = 0.06;
    housing.material = matShroud.clone();
    housing.material.side = THREE.DoubleSide;
    fanGroup.add(housing);

    // Outer chamfered machined-metal bezel lip
    const bezelLip = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.12, radius * 0.085, 12, 40),
      matShroud
    );
    bezelLip.position.z = 0.42;
    fanGroup.add(bezelLip);

    // Dark recessed steel air-duct cavity behind the blades
    const backDisc = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 1.10, 32),
      new THREE.MeshStandardMaterial({ color: 0x06070a, roughness: 0.94, metalness: 0.15 })
    );
    backDisc.position.z = -0.26;
    fanGroup.add(backDisc);

    // Subtle, refined backlit LED diffuser rings tucked INSIDE the metal bezel (calm luxury glow!)
    const outerMat = new THREE.MeshBasicMaterial({ color: 0x5aaeff, toneMapped: false });
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xd0e4ff, toneMapped: false });

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.03, radius * 0.032, 8, 40),
      outerMat
    );
    outerRing.position.z = 0.30;
    fanGroup.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.25, radius * 0.022, 8, 24),
      innerMat
    );
    innerRing.position.z = 0.36;
    fanGroup.add(innerRing);

    // Spinning rotor assembly (9 slim pitched anodized aluminum blades + machined center cap!)
    const rotor = new THREE.Group();
    rotor.position.z = 0.08;

    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, 0.26, 24),
      matShroud
    );
    hubCap.rotation.x = Math.PI / 2;
    rotor.add(hubCap);

    const numBlades = 9;
    const bladeGeo = new THREE.BoxGeometry(radius * 0.18, radius * 0.78, 0.045);
    for (let i = 0; i < numBlades; i++) {
      const holder = new THREE.Group();
      holder.rotation.z = (i / numBlades) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, matBlade);
      blade.position.set(0, radius * 0.56, 0);
      blade.rotation.y = 0.46; // authentic turbine pitch angle
      holder.add(blade);
      rotor.add(holder);
    }
    fanGroup.add(rotor);

    // Fine protective steel wire guard grille (concentric rings + 4 thin radial struts!)
    const grilleMat = new THREE.MeshStandardMaterial({
      color: 0x262c36,
      roughness: 0.42,
      metalness: 0.85,
    });
    for (const rFrac of [0.46, 0.76]) {
      const gRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * rFrac, 0.028, 6, 36),
        grilleMat
      );
      gRing.position.z = 0.46;
      fanGroup.add(gRing);
    }
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 2.22, 0.045, 0.045),
        grilleMat
      );
      spoke.position.z = 0.46;
      spoke.rotation.z = (s * Math.PI) / 4;
      fanGroup.add(spoke);
    }

    this.fans.push({ rotor, outerMat, innerMat, phase });
    return fanGroup;
  }

  /**
   * Builds a photorealistic, real-life flagship automotive showroom & tuner garage
   * (`46.8m × 41.4m × 16m`) with structural steel I-beams, poured concrete bays,
   * dark walnut architectural wood slats, recessed studio softbox lighting, gallery-lit
   * INDIAN OGs back-wall hero display, and 6 industrial-luxury spinning turbine fans!
   */
  _buildSpaciousGamingLobby(container, logoTex, mats) {
    const lobby = new THREE.Group();
    lobby.name = 'SpaciousGamingLobby';

    const addBox = (x0, x1, y0, y1, z0, z1, mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      lobby.add(mesh);
      return mesh;
    };

    const brushedSteel = new THREE.MeshStandardMaterial({
      color: 0x3b414c,
      roughness: 0.34,
      metalness: 0.86,
    });
    const darkWalnut = new THREE.MeshStandardMaterial({
      color: 0x3c281b,
      roughness: 0.72,
      metalness: 0.06,
    });
    const matteSteelTruss = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.56,
      metalness: 0.72,
    });
    const studioWhite = new THREE.MeshBasicMaterial({
      color: 0xeff4fa,
      toneMapped: false,
    });
    const bayLineMat = new THREE.MeshBasicMaterial({
      color: 0xc2cad6,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    // 1. Glossy dark-graphite epoxy concrete showroom floor (flush at y = 0.135)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(47.2, 42.0), mats.lobbyFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.135, -0.3);
    lobby.add(floor);

    // Subtle real-world dealership bay corner markings framing the Supra parking slot (z = 12)
    for (const [bx, bz, sx, sz] of [
      [-4.2, 7.6, 1, 1], [4.2, 7.6, -1, 1],
      [-4.2, 16.4, 1, -1], [4.2, 16.4, -1, -1],
    ]) {
      const m1 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.14), bayLineMat);
      m1.rotation.x = -Math.PI / 2;
      m1.position.set(bx + sx * 0.7, 0.142, bz);
      lobby.add(m1);
      const m2 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.4), bayLineMat);
      m2.rotation.x = -Math.PI / 2;
      m2.position.set(bx, 0.142, bz + sz * 0.7);
      lobby.add(m2);
    }

    // 2. Real poured-concrete thick showroom walls + dark architectural ceiling
    addBox(-26.4, -23.4, 0.04, 17.6, -21.6, 23.6, mats.lobbyWall);
    addBox(23.4, 26.4, 0.04, 17.6, -21.6, 23.6, mats.lobbyWall);
    addBox(-26.4, 26.4, 0.04, 17.8, 20.4, 24.4, mats.lobbyWall);
    addBox(-27.2, 27.2, 16.0, 18.2, -22.6, 25.0, mats.concreteDark);
    addBox(-26.6, -23.4, 0.04, 16.2, -22.2, -20.8, mats.travertine);
    addBox(23.4, 26.6, 0.04, 16.2, -22.2, -20.8, mats.travertine);
    addBox(-26.6, 26.6, 16.0, 17.6, -22.8, -22.2, mats.darkBronze);

    // Architectural brushed-steel baseboards + mid dado rails along side walls
    for (const side of [-1, 1]) {
      const wx = side * 23.36;
      const dx = side < 0 ? 0.18 : -0.18;
      const x0 = Math.min(wx, wx + dx);
      const x1 = Math.max(wx, wx + dx);
      addBox(x0, x1, 0.14, 0.56, -20.5, 20.0, brushedSteel);
      addBox(x0, x1, 2.8, 3.02, -20.5, 20.0, brushedSteel);
      // Dark walnut wainscoting wood-slat accent band at lower wall height (real luxury studio look!)
      addBox(x0, x1, 0.56, 2.8, -20.2, 19.8, darkWalnut);

      // Poured-concrete architectural structural pilasters dividing wall into 3 clean symmetric bays
      for (const pz of [-15.2, -4.8, 4.8, 15.2]) {
        addBox(
          side < 0 ? -23.4 : 22.65,
          side < 0 ? -22.65 : 23.4,
          0.14,
          16.0,
          pz - 0.55,
          pz + 0.55,
          mats.concreteMid
        );
      }
    }

    // Structural matte-black steel ceiling I-beam trusses spanning across the entire showroom!
    for (const tz of [-15.2, -4.8, 4.8, 15.2]) {
      addBox(-23.4, 23.4, 14.95, 16.0, tz - 0.35, tz + 0.35, matteSteelTruss);
      addBox(-23.4, 23.4, 14.82, 14.96, tz - 0.58, tz + 0.58, brushedSteel);
    }

    // 3. GALLERY-MOUNTED BACK-WALL `INDIAN OGs` HERO DISPLAY (zero garish neon border!)
    const posterW = 35.0;
    const posterH = 14.0;
    const heroFrame = new THREE.Mesh(
      new THREE.BoxGeometry(posterW + 1.4, posterH + 1.2, 0.44),
      matteSteelTruss
    );
    heroFrame.position.set(0, 7.9, 20.1);
    lobby.add(heroFrame);

    const heroTrim = new THREE.Mesh(
      new THREE.BoxGeometry(posterW + 0.45, posterH + 0.45, 0.46),
      brushedSteel
    );
    heroTrim.position.set(0, 7.9, 20.05);
    lobby.add(heroTrim);

    const heroScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(posterW, posterH),
      new THREE.MeshBasicMaterial({ map: logoTex, toneMapped: true, color: 0xf4f6f8 })
    );
    heroScreen.rotation.y = Math.PI;
    heroScreen.position.set(0, 7.9, 19.81);
    lobby.add(heroScreen);

    // Subtle soft warm architectural backlight halo behind the gallery poster frame
    const posterGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(posterW + 8, posterH + 5),
      new THREE.MeshBasicMaterial({
        map: mats.softGlowTex,
        color: 0xffd7a8,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    posterGlow.rotation.y = Math.PI;
    posterGlow.position.set(0, 7.9, 20.32);
    lobby.add(posterGlow);

    // 3 angled matte-black ceiling track spotlights aimed straight at the INDIAN OGs poster!
    for (const sx of [-11, 0, 11]) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.95, 14), matteSteelTruss);
      can.position.set(sx, 14.55, 14.2);
      can.rotation.x = Math.PI * 0.28;
      lobby.add(can);
    }

    // 4. REAL-WORLD FLAGSHIP DEALERSHIP RECESSED LED SOFTBOX CEILING LIGHTING
    //    Clean neutral daylight-white softboxes (Porsche/McLaren showroom style!)
    for (const cz of [-10, 0, 10]) {
      addBox(-11.8, 11.8, 15.62, 16.0, cz - 1.35, cz + 1.35, matteSteelTruss);
      addBox(-11.2, 11.2, 15.56, 15.66, cz - 1.05, cz + 1.05, studioWhite);
    }

    // Subtle, tasteful indirect recessed side-wall RGB cove glow (restrained, realistic opacity!)
    const ceilLeftMat = new THREE.MeshBasicMaterial({ color: 0x5d8cff, toneMapped: false });
    const ceilRightMat = new THREE.MeshBasicMaterial({ color: 0x56c8f5, toneMapped: false });
    const bleedLeftMat = new THREE.MeshBasicMaterial({
      map: mats.softGlowTex,
      color: 0x5d8cff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bleedRightMat = new THREE.MeshBasicMaterial({
      map: mats.softGlowTex,
      color: 0x56c8f5,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rgbStrips.push(
      { mat: ceilLeftMat, bleed: bleedLeftMat, offset: 0.0 },
      { mat: ceilRightMat, bleed: bleedRightMat, offset: 0.5 }
    );

    addBox(-19.2, -18.3, 15.68, 16.0, -18.5, 18.0, matteSteelTruss);
    addBox(18.3, 19.2, 15.68, 16.0, -18.5, 18.0, matteSteelTruss);
    addBox(-18.88, -18.62, 15.65, 15.72, -18.0, 17.5, ceilLeftMat);
    addBox(18.62, 18.88, 15.65, 15.72, -18.0, 17.5, ceilRightMat);

    // Soft indirect cove wash onto concrete walls
    const washGeo = new THREE.PlaneGeometry(42, 7.6);
    const washL = new THREE.Mesh(washGeo, bleedLeftMat);
    washL.rotation.y = Math.PI / 2;
    washL.position.set(-23.30, 8.2, 0);
    lobby.add(washL);

    const washR = new THREE.Mesh(washGeo, bleedRightMat);
    washR.rotation.y = -Math.PI / 2;
    washR.position.set(23.30, 8.2, 0);
    lobby.add(washR);

    // 5. SIX INDUSTRIAL-LUXURY SPINNING WALL TURBINE EXHAUST FANS (3 East + 3 West!)
    const matShroud = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.36, metalness: 0.86 });
    const matBlade = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.32, metalness: 0.72 });
    const fanPositions = [
      { x: 23.02, y: 8.2, z: -10.0, rotY: -Math.PI / 2, phase: 0.0 },
      { x: 23.02, y: 8.2, z: 0.0, rotY: -Math.PI / 2, phase: 0.33 },
      { x: 23.02, y: 8.2, z: 10.0, rotY: -Math.PI / 2, phase: 0.66 },
      { x: -23.02, y: 8.2, z: -10.0, rotY: Math.PI / 2, phase: 0.16 },
      { x: -23.02, y: 8.2, z: 0.0, rotY: Math.PI / 2, phase: 0.50 },
      { x: -23.02, y: 8.2, z: 10.0, rotY: Math.PI / 2, phase: 0.83 },
    ];
    const fanHaloGeo = new THREE.PlaneGeometry(10.0, 10.0);
    for (const fp of fanPositions) {
      const fan = this._createCpuRgbFan(3.15, matShroud, matBlade, fp.phase);
      fan.position.set(fp.x, fp.y, fp.z);
      fan.rotation.y = fp.rotY;
      lobby.add(fan);

      const fanRef = this.fans[this.fans.length - 1];
      const haloMat = new THREE.MeshBasicMaterial({
        map: mats.softGlowTex,
        color: 0x5aaeff,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const fh = new THREE.Mesh(fanHaloGeo, haloMat);
      fh.position.set(fp.x + (fp.x > 0 ? 0.25 : -0.25), fp.y, fp.z);
      fh.rotation.y = fp.rotY;
      lobby.add(fh);
      fanRef.haloMat = haloMat;
    }

    container.add(lobby);
    return lobby;
  }

  /**
   * Initializes BOTH Grand Estates + ultra-spacious Gaming Lobby Garages (zero Sketchfab clutter!).
   */
  initEstates() {
    const estateMats = createEstateMaterials();
    const logoTex = new THREE.TextureLoader().load('../textures/indian_ogs_logo.jpg');
    logoTex.colorSpace = THREE.SRGBColorSpace;
    logoTex.anisotropy = 4;

    for (const spot of GARAGE_SPOTS) {
      const container = new THREE.Group();
      container.name = `MegaGarage_${spot.id}`;
      container.position.set(spot.x, 0.0, spot.z);
      container.rotation.y = spot.yaw;

      // Full Grand House + Garden Courtyard + Wide Curbed Driveway + Solid Opaque Rolling Shutter + Auto Front Gate!
      const ctrl = buildGrandEstate(container, estateMats, spot.id);
      this.estates.push({ spot, ctrl });

      // Ultra-spacious 48m × 42m × 16m clutter-free Pro Gaming Lobby with back-wall Hero Poster & 6 RGB PC fans!
      const lobby = this._buildSpaciousGamingLobby(container, logoTex, estateMats);

      // Photorealistic dealership studio lighting inside G1 (crisp 5600K overhead key + subtle warm gallery fill!)
      if (spot.id === 'G1') {
        const keyLight = new THREE.PointLight(0xf8fbff, 185, 100, 1.25);
        keyLight.position.set(0, 13.0, -1.5);
        container.add(keyLight);

        const rearFill = new THREE.PointLight(0xfff1de, 120, 82, 1.3);
        rearFill.position.set(0, 11.8, 12.2);
        container.add(rearFill);

        // Subtle cool-daylight & soft-slate side fills highlighting walnut slats, columns & turbine fans!
        const leftStudio = new THREE.PointLight(0xdbe8f8, 42, 46, 1.45);
        leftStudio.position.set(-16.5, 8.2, -1.0);
        container.add(leftStudio);

        const rightStudio = new THREE.PointLight(0xffe8cc, 42, 46, 1.45);
        rightStudio.position.set(16.5, 8.2, -1.0);
        container.add(rightStudio);
      } else {
        const g2Fill = new THREE.PointLight(0xf0f5ff, 115, 82, 1.3);
        g2Fill.position.set(0, 12.2, 0);
        container.add(g2Fill);
      }

      this.group.add(container);
      this.garageBoxes.push(new THREE.Box3().setFromObject(lobby));

      // Freeze static estate/garage meshes (keep only spinning rotors & sliding gate leaves dynamic!)
      const dynamicSet = new Set([ctrl.gateLeafL, ctrl.gateLeafR, ...this.fans.map((f) => f.rotor)]);
      container.traverse((o) => {
        if (!o.isMesh || dynamicSet.has(o)) return;
        let p = o.parent;
        let insideDynamic = false;
        while (p && p !== container) {
          if (dynamicSet.has(p)) {
            insideDynamic = true;
            break;
          }
          p = p.parent;
        }
        if (!insideDynamic) {
          o.matrixAutoUpdate = false;
          o.updateMatrix();
        }
      });
    }
  }

  /**
   * Animates ALL 12 spinning PC CPU-style RGB exhaust fans + realistic wall-bleed RGB strips
   * + RESTORED outer automatic dual-sliding Estate Front Gate (inner garage doorway stays open!).
   */
  update(dt, carPos) {
    this.animTime += dt;

    // 1. Spin EVERY turbine blade rotor smoothly + gentle restrained luxury backlit LED shift
    for (const f of this.fans) {
      f.rotor.rotation.z += dt * 7.8;
      // Tasteful low-saturation cool-ice-blue <-> soft violet architectural glow (never toy rainbow!)
      const wave = 0.5 + 0.5 * Math.sin(this.animTime * 0.75 + f.phase * Math.PI * 2);
      const hOuter = 0.56 + wave * 0.14;
      f.outerMat.color.setHSL(hOuter, 0.58, 0.62);
      f.innerMat.color.setHSL(hOuter, 0.32, 0.80);
      if (f.haloMat) {
        f.haloMat.color.setHSL(hOuter, 0.55, 0.58);
      }
    }

    // 2. Subtle architectural indirect cove glow breathing (calm luxury showroom tone)
    for (const s of this.rgbStrips) {
      const wave = 0.5 + 0.5 * Math.sin(this.animTime * 0.6 + s.offset * Math.PI * 2);
      const h = 0.56 + wave * 0.14;
      s.mat.color.setHSL(h, 0.52, 0.66);
      if (s.bleed) {
        s.bleed.color.setHSL(h, 0.50, 0.60);
      }
    }

    if (!carPos) return;

    // 3. Smooth Automatic Dual-Sliding Outer Estate Front Gate (at z = -114.2)!
    for (const { spot, ctrl } of this.estates) {
      if (!ctrl.gateLeafL || !ctrl.gateLeafR) continue;
      const dx = carPos.x - spot.x;
      const dz = carPos.z - spot.z;
      const cos = Math.cos(-spot.yaw);
      const sin = Math.sin(-spot.yaw);
      const lx = dx * cos + dz * sin;
      const lz = -dx * sin + dz * cos;

      const nearGate = !this.lockoutGates && Math.abs(lx) < 28 && lz < -66 && lz > -162;
      const gateTarget = nearGate ? 1 : 0;
      const gateSpeed = this.lockoutGates ? 2.6 : nearGate ? 1.4 : 0.78;
      ctrl.gateProgress += THREE.MathUtils.clamp(
        gateTarget - ctrl.gateProgress,
        -dt * gateSpeed,
        dt * gateSpeed
      );
      const gEase = 1 - Math.pow(1 - ctrl.gateProgress, 2);
      ctrl.gateLeafL.position.x = -gEase * 23.0;
      ctrl.gateLeafR.position.x = gEase * 23.0;
    }
  }

  /**
   * Registers strict solid collision walls (0.75m dense step = ZERO missed grid cells!)
   * sealing BOTH Grand Houses, garage side/back walls, perimeter walls right up to the
   * exact city road curbs, AND the entire left/right driveway side curb edges!
   */
  registerColliders(cityCollision) {
    if (!cityCollision) return;
    const step = 0.75; // dense fill so zero 2m cell can ever slip open!
    for (const spot of GARAGE_SPOTS) {
      const cos = Math.cos(spot.yaw);
      const sin = Math.sin(spot.yaw);
      for (const box of ESTATE_LOCAL_COLLIDERS) {
        for (let lx = box.x0; lx <= box.x1; lx += step) {
          for (let lz = box.z0; lz <= box.z1; lz += step) {
            const wx = spot.x + lx * cos + lz * sin;
            const wz = spot.z - lx * sin + lz * cos;
            cityCollision._setCell(wx, wz, 1);
          }
        }
      }
      // Guarantee the wide 44m garage exit mouth connects seamlessly onto the main city road!
      for (let lx = -21.8; lx <= 21.8; lx += step) {
        for (let lz = -124.0; lz <= -20.5; lz += step) {
          const wx = spot.x + lx * cos + lz * sin;
          const wz = spot.z - lx * sin + lz * cos;
          cityCollision._setCell(wx, wz, 0);
        }
      }
    }
  }
}
