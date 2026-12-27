import * as THREE from 'three';
import { applyCarPaintColor, normalizeCarModel } from './carUtils.js';

const WHEEL_SPIN_MATS =
  /^(Rubber|Rubber_Band|Rubber_Lettering|Rim_SatinBlack|Rotor_Hat|Rotor_Steel|Steel_Bolts|Nut_BlackChrome|Cap_GlossBlack|Emblem_Silver)$/i;
const WHEEL_STEER_ONLY_MATS = /^(Caliper_Red|Caliper_White|Brake_Pad)$/i;

/**
 * Splits a merged 4-wheel mesh into 4 spatial quadrants (FL, FR, RL, RR)
 * in the car's original local space (front = -X, rear = +X, left/right = +/-Z).
 */
function splitGeometryByQuadrant(mesh, xMid, zMid) {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr) return null;

  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const index = geo.index;

  const triCount = index
    ? Math.floor(index.count / 3)
    : Math.floor(posAttr.count / 3);

  const buckets = {
    FL: { pos: [], norm: [], uv: [], sumX: 0, sumY: 0, sumZ: 0, minY: Infinity, maxY: -Infinity, count: 0 },
    FR: { pos: [], norm: [], uv: [], sumX: 0, sumY: 0, sumZ: 0, minY: Infinity, maxY: -Infinity, count: 0 },
    RL: { pos: [], norm: [], uv: [], sumX: 0, sumY: 0, sumZ: 0, minY: Infinity, maxY: -Infinity, count: 0 },
    RR: { pos: [], norm: [], uv: [], sumX: 0, sumY: 0, sumZ: 0, minY: Infinity, maxY: -Infinity, count: 0 },
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;

    // Front = -X, Rear = +X. Left when facing -X is +Z.
    const isFront = cx < xMid;
    const isLeft = cz > zMid;
    const key = isFront ? (isLeft ? 'FL' : 'FR') : (isLeft ? 'RL' : 'RR');
    const b = buckets[key];

    const ids = [i0, i1, i2];
    for (let k = 0; k < 3; k++) {
      const idx = ids[k];
      const vx = posAttr.getX(idx);
      const vy = posAttr.getY(idx);
      const vz = posAttr.getZ(idx);
      b.pos.push(vx, vy, vz);
      b.sumX += vx;
      b.sumY += vy;
      b.sumZ += vz;
      if (vy < b.minY) b.minY = vy;
      if (vy > b.maxY) b.maxY = vy;
      b.count++;

      if (normAttr) b.norm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      if (uvAttr) b.uv.push(uvAttr.getX(idx), uvAttr.getY(idx));
    }
  }

  return buckets;
}

export class CarController {
  constructor(scene, spawn) {
    this.scene = scene;
    this.spawn = { ...spawn };

    // Top-level vehicle rig: position on ground, yaw rotates around Y. Forward = -Z.
    this.root = new THREE.Group();
    this.root.name = 'PlayerCar';
    this.scene.add(this.root);

    // Wheel pivots for visual spin & steer
    this.wheelSteerPivots = { FL: null, FR: null, RL: null, RR: null };
    this.wheelSpinPivots = { FL: null, FR: null, RL: null, RR: null };
    this.wheelSpinAxis = 'z'; // 'z' for native Supra MK5, 'x' for universal normalized cars (-Z forward!)
    this.wheelSpinEnabled = true;
    this.wheelRadius = 0.34;
    this.wheelSpinAngle = 0;

    // Physics state (realistic progressive acceleration & calm planted steering)
    this.speed = 0;        // signed forward speed (m/s), positive = forward (-Z)
    this.heading = spawn.yaw;
    this.steerAngle = 0;   // current visual/steering angle (rad)
    this.driftSlip = 0;    // lateral velocity factor for handbrake slides
    this.lateralVel = 0;
    this.gear = 1;
    this.rpm = 900;        // idle RPM for speedometer
    this.isBraking = false;

    // Realistic street-car tuning (overridden per car via applyCarSpec!)
    this.maxSpeed = 48;
    this.maxReverse = -12;
    this.baseAccel = 8.8;
    this.brakeDecel = 22;
    this.handbrakeDecel = 18;
    this.drag = 0.19;
    this.rollingRes = 2.4;
    this.maxSteer = 0.275;
    this.steerResponse = 3.55;
    this.normalGrip = 9.5;
    this.handbrakeGrip = 2.8;
    this.active = false;
    this.currentCarSpec = null;

    // Simulated 6-speed automatic gear thresholds (m/s)
    this.gearTops = [0, 8.5, 15.5, 23.0, 31.0, 39.5, 48.5];

    // Real headlights (toggle with L key!) & rear taillight references
    this.headlightsOn = true;
    this.brakeLight = null;
    this.frontBounce = null;
    this.headLedMat = null;
    this.tailLedMat = null;
    this.tailLensMat = null;
    this.headlightBeams = [];

    // Real dynamic chassis suspension feel (body roll on turns, squat on accel, dive on brake!)
    this.bodyRig = null;
    this.prevSpeed = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.accelNorm = 0; // -1 (hard brake) .. +1 (hard accel)

    // Optional city barrier collision handler (roads/park/parking only!)
    this.collision = null;

    // Input state
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      handbrake: false,
    };

    this._bindEvents();
    this.reset();
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.keys.forward = true;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.keys.backward = true;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = true;
      if (e.code === 'Space') this.keys.handbrake = true;
      if (e.code === 'KeyR' && !e.repeat) {
        if (e.shiftKey) this.reset();
        else this.realignOnRoad();
      }
      if (e.code === 'KeyH' && !e.repeat) this.reset();
      if (e.code === 'KeyL' && !e.repeat) this.toggleHeadlights();
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.keys.forward = false;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.keys.backward = false;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = false;
      if (e.code === 'Space') this.keys.handbrake = false;
    });

    // Clear held keys on tab switch / window blur so car never gets stuck accelerating!
    window.addEventListener('blur', () => {
      this.keys.forward = false;
      this.keys.backward = false;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.handbrake = false;
    });
  }

  /**
   * Swaps the active playable vehicle inside the game world to ANY of the 6 lobby cars,
   * applies the user's chosen paint color, unique physics stats, headlights & contact shadow!
   */
  setCar(templateScene, carSpec, hexColor) {
    this.currentCarSpec = carSpec;

    // Apply this car's unique handling/speed/acceleration/grip stats!
    const ph = carSpec.physics;
    this.maxSpeed = ph.maxSpeed;
    this.maxReverse = ph.maxReverse;
    this.baseAccel = ph.baseAccel;
    this.brakeDecel = ph.brakeDecel;
    this.handbrakeDecel = ph.handbrakeDecel;
    this.drag = ph.drag;
    this.rollingRes = ph.rollingRes;
    this.maxSteer = ph.maxSteer;
    this.steerResponse = ph.steerResponse;
    this.normalGrip = ph.grip ?? 9.5;
    this.handbrakeGrip = ph.handbrakeGrip ?? 2.8;
    this.gearTops = [...ph.gearTops];

    // Clear previous car rig & lights cleanly
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.wheelSteerPivots = { FL: null, FR: null, RL: null, RR: null };
    this.wheelSpinPivots = { FL: null, FR: null, RL: null, RR: null };
    this.headlightBeams = [];
    this.headLedMat = null;
    this.tailLedMat = null;
    this.tailLensMat = null;
    this.brakeLight = null;
    this.bodyRig = null;

    // Deep-clone materials so live color never leaks to cached lobby template
    const model = templateScene.clone(true);
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => (m ? m.clone() : m));
      } else if (obj.material) {
        obj.material = obj.material.clone();
      }
    });

    if (carSpec.id === 'supra_mk5') {
      // Preserve existing precision wheel split & taillight setup for Supra MK5
      this.wheelSpinAxis = 'z';
      this.wheelSpinEnabled = true;
      this.initFromGltf({ scene: model });
      applyCarPaintColor(this.root, carSpec, hexColor || carSpec.defaultColor);
      return;
    }

    // Universal normalization + paint color for all 5 new supercars!
    // Keep tyres non-revolving (per user request) so they never wobble or clip out of fenders.
    this.wheelSpinAxis = 'x';
    this.wheelSpinEnabled = false;
    const bodyRig = new THREE.Group();
    bodyRig.name = 'ChassisSuspensionRig';
    const normalized = normalizeCarModel(model, carSpec);
    applyCarPaintColor(normalized, carSpec, hexColor || carSpec.defaultColor);
    bodyRig.add(normalized);
    this.root.add(bodyRig);
    this.bodyRig = bodyRig;

    // Rig ALL 4 wheels (FL/FR/RL/RR) to TURN left/right AND SPIN smoothly on every car!
    this._setupUniversalWheels(bodyRig, model, carSpec);

    // Clean glare-free windows, kill costly physical transmission double-render, & subtle night taillight tint
    model.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m) return;
        const nm = m.name || '';
        // CRITICAL FPS FIX: `transmission > 0` forces Three.js to re-render the ENTIRE 49-tile
        // city a second time every frame into a full-screen HalfFloat transmission target!
        if (m.transmission && m.transmission > 0) {
          m.transmission = 0;
          if ('thickness' in m) m.thickness = 0;
          m.transparent = true;
          m.opacity = /red|tail|light|head|lens|blinker|daylight|reflector/i.test(nm) ? 0.62 : 0.42;
          m.depthWrite = false;
          m.roughness = 0.08;
          m.metalness = 0.15;
          m.needsUpdate = true;
        }
        if (/glass|window/i.test(nm) && !/red|tail|light|head|lens|led/i.test(nm)) {
          m.envMapIntensity = 0.08;
        }
        if (/tail.*red|red_glass|ligt_red/i.test(nm)) {
          m.emissive = new THREE.Color(0xb8101a);
          m.emissiveIntensity = 1.25;
          m.toneMapped = true;
          this.tailLedMat = m;
        }
        if (/headlight.*led|drl_front|bulb|headlight_textures/i.test(nm)) {
          m.emissive = new THREE.Color(0xf4f9ff);
          m.emissiveIntensity = 2.6;
          m.toneMapped = false;
          this.headLedMat = m;
        }
      });
    });

    // Lag-free dual front SpotLight beams (toggle intensity ONLY!)
    for (const ox of [-0.68, 0.68]) {
      const spot = new THREE.SpotLight(0xeef6ff, 145, 96, Math.PI / 5.0, 0.48, 1.12);
      spot.position.set(ox, 0.62, -2.55);
      const target = new THREE.Object3D();
      target.position.set(ox * 1.1, 0.04, -38);
      this.root.add(target);
      spot.target = target;
      this.root.add(spot);
      this.headlightBeams.push(spot);
    }

    const rearLight = new THREE.PointLight(0xff1822, 0.14, 3.2, 2.2);
    rearLight.position.set(0, 0.30, 2.75);
    this.root.add(rearLight);
    this.brakeLight = rearLight;

    // Grounded soft contact shadow AO beneath tires
    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 256;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(64, 128, 12, 64, 128, 118);
    sg.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
    sg.addColorStop(0.48, 'rgba(0, 0, 0, 0.42)');
    sg.addColorStop(0.80, 'rgba(0, 0, 0, 0.12)');
    sg.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 256);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 5.25),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(sc),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.025, 0);
    this.root.add(contactShadow);

    this._applyHeadlightState();
    this.reset();
  }

  /**
   * Exact vertex-space bounding box of a mesh in `invRig` space (no inflated rotated AABBs!).
   */
  _computeMeshBoxInSpace(mesh, invRig) {
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) return null;
    const mat = new THREE.Matrix4().multiplyMatrices(invRig, mesh.matrixWorld);
    const v = new THREE.Vector3();
    const box = new THREE.Box3();
    const step = pos.count > 20000 ? 4 : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mat);
      box.expandByPoint(v);
    }
    return box.isEmpty() ? null : box;
  }

  /**
   * Universal FL/FR/RL/RR wheel steer rigger for all 5 new supercars!
   * Uses exact vertex hub centers so front tyres turn cleanly inside wheel arches without clipping.
   */
  _setupUniversalWheels(bodyRig, model, carSpec) {
    bodyRig.updateMatrixWorld(true);
    const invRig = bodyRig.matrixWorld.clone().invert();
    const wheelMeshes = [];
    const steerOnlyMeshes = [];
    const wheelPat = carSpec.wheelRegex || /wheel|tire|tyre|pneu|rim|jante|brake|calip|disc/i;

    model.traverse((o) => {
      if (!o.isMesh) return;
      const nm = o.name || '';
      const pnm = o.parent?.name || '';
      const matName = Array.isArray(o.material)
        ? o.material.map((m) => m?.name || '').join(' ')
        : o.material?.name || '';
      const combined = `${nm} ${pnm} ${matName}`;

      // Never grab steering wheel, brake pedal, or interior trim!
      if (/steering|pedal|interior|console|trim|dash|seat|belt|body|paint|carbon_r/i.test(combined)) return;
      if (!wheelPat.test(combined) && !/wheel|tire|tyre|pneu|rim|jante|brake|calip|disc/i.test(nm + ' ' + pnm)) return;

      const b = this._computeMeshBoxInSpace(o, invRig);
      if (!b) return;
      const sz = new THREE.Vector3();
      const ct = new THREE.Vector3();
      b.getSize(sz);
      b.getCenter(ct);
      // Skip tiny logos or full-car merged meshes that span left-to-right or front-to-back
      if (sz.x > 0.9 || sz.z > 1.35 || sz.y < 0.08 || ct.y > 0.95) return;

      const isCaliper = /calip|pad/i.test(combined);
      if (isCaliper) steerOnlyMeshes.push({ mesh: o, box: b, center: ct, size: sz });
      else wheelMeshes.push({ mesh: o, box: b, center: ct, size: sz });
    });

    if (wheelMeshes.length < 4) return;

    const groups = { FL: [], FR: [], RL: [], RR: [] };
    const calGroups = { FL: [], FR: [], RL: [], RR: [] };
    for (const w of wheelMeshes) {
      const key = (w.center.z < 0 ? 'F' : 'R') + (w.center.x < 0 ? 'L' : 'R');
      groups[key].push(w);
    }
    for (const c of steerOnlyMeshes) {
      const key = (c.center.z < 0 ? 'F' : 'R') + (c.center.x < 0 ? 'L' : 'R');
      calGroups[key].push(c);
    }

    let rSum = 0;
    let rCnt = 0;
    for (const key of ['FL', 'FR', 'RL', 'RR']) {
      if (groups[key].length === 0) continue;
      // Exact vertex-based hub center from this quadrant's tire/rim meshes
      const union = new THREE.Box3();
      for (const w of groups[key]) union.union(w.box);
      const hub = new THREE.Vector3();
      const usz = new THREE.Vector3();
      union.getCenter(hub);
      union.getSize(usz);
      rSum += usz.y * 0.5;
      rCnt++;

      const steerPivot = new THREE.Group();
      steerPivot.name = `WheelSteer_${key}`;
      steerPivot.position.copy(hub);

      const spinPivot = new THREE.Group();
      spinPivot.name = `WheelSpin_${key}`;
      steerPivot.add(spinPivot);
      bodyRig.add(steerPivot);

      for (const w of groups[key]) spinPivot.attach(w.mesh);
      for (const c of calGroups[key]) steerPivot.attach(c.mesh);

      this.wheelSteerPivots[key] = steerPivot;
      this.wheelSpinPivots[key] = spinPivot;
    }
    if (rCnt > 0) this.wheelRadius = rSum / rCnt;
  }

  initFromGltf(gltf) {
    const model = gltf.scene;
    model.updateMatrixWorld(true);

    // Compute bounds in model root space to center car & place wheels on y=0
    const bounds = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    bounds.getCenter(center);

    // We want: original -X (front) -> new -Z (Three.js forward)
    // Rotation around Y by -PI/2 maps (-1, 0, 0) -> (0, 0, -1)!
    const orientGroup = new THREE.Group();
    orientGroup.rotation.y = -Math.PI / 2;

    // Wrap chassis rig inside a suspension pivot whose local X = pitch (dive/squat) & Z = roll (turn lean)
    const bodyRig = new THREE.Group();
    bodyRig.name = 'ChassisSuspensionRig';
    model.position.set(-center.x, -bounds.min.y, -center.z);
    orientGroup.add(model);
    bodyRig.add(orientGroup);
    this.root.add(bodyRig);
    this.bodyRig = bodyRig;

    // Find wheel meshes (in original local space) to split into FL/FR/RL/RR pivots
    const spinMeshes = [];
    const steerOnlyMeshes = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const matName = o.material?.name || '';
      if (WHEEL_SPIN_MATS.test(matName)) spinMeshes.push(o);
      else if (WHEEL_STEER_ONLY_MATS.test(matName)) steerOnlyMeshes.push(o);
    });

    if (spinMeshes.length > 0) {
      // Find axle midpoint from the primary rubber tire mesh bounds
      const refBox = new THREE.Box3();
      for (const m of spinMeshes) {
        m.geometry.computeBoundingBox();
        refBox.union(m.geometry.boundingBox);
      }
      const xMid = (refBox.min.x + refBox.max.x) / 2;
      const zMid = (refBox.min.z + refBox.max.z) / 2;

      // Compute exact wheel hub centers from the main Rubber mesh (or largest spin mesh)
      const tireRef =
        spinMeshes.reduce((best, m) => {
          const c = m.geometry.attributes.position?.count || 0;
          const bc = best?.geometry.attributes.position?.count || 0;
          return c > bc ? m : best;
        }, null);

      const tireBuckets = splitGeometryByQuadrant(tireRef, xMid, zMid);
      const hubs = {};
      const keys = ['FL', 'FR', 'RL', 'RR'];

      // Determine wheel radius from tire buckets
      let rSum = 0;
      let rCount = 0;
      for (const k of keys) {
        const b = tireBuckets[k];
        if (!b || b.count === 0) continue;
        const avgX = b.sumX / b.count;
        const avgY = b.sumY / b.count;
        const avgZ = b.sumZ / b.count;
        hubs[k] = new THREE.Vector3(avgX, avgY, avgZ);
        rSum += (b.maxY - b.minY) / 2;
        rCount++;
      }
      if (rCount > 0) this.wheelRadius = rSum / rCount;

      // Build steer -> spin pivot hierarchy inside the SAME parent as tireRef
      const wheelParent = tireRef.parent;
      for (const k of keys) {
        if (!hubs[k]) continue;
        const steerPivot = new THREE.Group();
        steerPivot.name = `WheelSteer_${k}`;
        steerPivot.position.copy(hubs[k]);

        const spinPivot = new THREE.Group();
        spinPivot.name = `WheelSpin_${k}`;
        steerPivot.add(spinPivot);

        wheelParent.add(steerPivot);
        this.wheelSteerPivots[k] = steerPivot;
        this.wheelSpinPivots[k] = spinPivot;
      }

      const attachSplitMeshes = (meshList, attachToSpin) => {
        for (const origMesh of meshList) {
          const buckets = splitGeometryByQuadrant(origMesh, xMid, zMid);
          if (!buckets) continue;

          for (const k of keys) {
            const b = buckets[k];
            const hub = hubs[k];
            if (!b || b.count === 0 || !hub) continue;

            // Translate vertices relative to hub center so spin/steer rotate cleanly
            for (let i = 0; i < b.pos.length; i += 3) {
              b.pos[i] -= hub.x;
              b.pos[i + 1] -= hub.y;
              b.pos[i + 2] -= hub.z;
            }

            const newGeo = new THREE.BufferGeometry();
            newGeo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
            if (b.norm.length === b.pos.length) {
              newGeo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
            } else {
              newGeo.computeVertexNormals();
            }
            if (b.uv.length > 0) {
              newGeo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
            }

            const partMesh = new THREE.Mesh(newGeo, origMesh.material);
            partMesh.castShadow = false;
            partMesh.receiveShadow = false;
            if (attachToSpin) this.wheelSpinPivots[k].add(partMesh);
            else this.wheelSteerPivots[k].add(partMesh);
          }

          // Hide original merged mesh
          origMesh.visible = false;
        }
      };

      attachSplitMeshes(spinMeshes, true);
      attachSplitMeshes(steerOnlyMeshes, false);
    }

    // Restrained natural car finish — ZERO unwanted reflections on windows/glass!
    // Lights glow strictly from the car's EXACT headlight & taillight mesh shapes.
    model.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!m) return;
      if (/^Paint_Red$/i.test(m.name)) {
        m.roughness = 0.38;
        m.metalness = 0.22;
        m.envMapIntensity = 0.12;
      } else if (/^Gloss_Black$/i.test(m.name)) {
        m.roughness = 0.32;
        m.metalness = 0.25;
        m.envMapIntensity = 0.12;
      } else if (/^Glass_Tinted$/i.test(m.name)) {
        // Kill unwanted bright white glare/reflection on the rear & side windshield glass!
        m.color.setHex(0x05070b);
        m.roughness = 0.90;
        m.metalness = 0.0;
        m.envMapIntensity = 0.0;
        m.transparent = true;
        m.opacity = 0.86;
        m.needsUpdate = true;
      } else if (/^Glass_Lens$/i.test(m.name)) {
        m.roughness = 0.45;
        m.metalness = 0.0;
        m.envMapIntensity = 0.0;
        m.needsUpdate = true;
      } else if (/^Glass_TailLens$/i.test(m.name)) {
        // Subtle natural red taillight lens (very soft, NOT blinding!)
        m.color.setHex(0x3a0408);
        m.emissive = new THREE.Color(0x880810);
        m.emissiveIntensity = 0.22;
        m.roughness = 0.55;
        m.metalness = 0.0;
        m.envMapIntensity = 0.0;
        m.transparent = true;
        m.opacity = 0.35;
        m.needsUpdate = true;
        this.tailLensMat = m;
      } else if (/^Mirror_Glass$/i.test(m.name)) {
        m.color.setHex(0x20252c);
        m.roughness = 0.80;
        m.metalness = 0.15;
        m.envMapIntensity = 0.0;
        m.needsUpdate = true;
      } else if (/^Marker_Amber$/i.test(m.name)) {
        o.visible = false;
      } else if (/LED_White/i.test(m.name)) {
        // Exact headlight LED geometry glows cleanly (toggled with L key)
        m.emissive = new THREE.Color(0xf4f9ff);
        m.emissiveIntensity = 3.2;
        m.toneMapped = false;
        this.headLedMat = m;
      } else if (/LED_Red/i.test(m.name)) {
        // Subtle, soft, natural night taillight glow (zero harsh red/orange glare!)
        m.emissive = new THREE.Color(0xcc101c);
        m.emissiveIntensity = 1.35;
        m.toneMapped = true;
        this.tailLedMat = m;
      } else if (/^Reflector_Red$/i.test(m.name)) {
        m.emissive = new THREE.Color(0x260205);
        m.emissiveIntensity = 0.2;
      }
    });

    // Strong, realistic dual FRONT headlight SpotLight beams (toggled with L key!)
    // Placed strictly forward of the front bumper so zero light ever leaks backward onto the windshield!
    const headOffsets = [-0.66, 0.66];
    for (const ox of headOffsets) {
      const spot = new THREE.SpotLight(0xeef6ff, 145, 92, Math.PI / 5.0, 0.48, 1.12);
      spot.position.set(ox, 0.62, -2.45);
      const target = new THREE.Object3D();
      target.position.set(ox * 1.1, 0.04, -38);
      this.root.add(target);
      spot.target = target;
      this.root.add(spot);
      this.headlightBeams.push(spot);
    }

    // No backward-leaking PointLight in front of the bumper (keeps rear windshield 100% glare-free!)
    this.frontBounce = null;

    // Very soft low brake spill (barely touches bumper road, zero trunk wash)
    const rearLight = new THREE.PointLight(0xff1822, 0.12, 3.0, 2.2);
    rearLight.position.set(0, 0.28, 2.65);
    this.root.add(rearLight);
    this.brakeLight = rearLight;

    // Soft grounded contact shadow AO decal directly underneath the Supra (kills floating/toy feel!)
    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 256;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(64, 128, 12, 64, 128, 118);
    sg.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
    sg.addColorStop(0.48, 'rgba(0, 0, 0, 0.42)');
    sg.addColorStop(0.80, 'rgba(0, 0, 0, 0.12)');
    sg.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 256);
    const shadowTex = new THREE.CanvasTexture(sc);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 5.25),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.025, 0);
    this.root.add(contactShadow);

    this._applyHeadlightState();
    this.reset();
  }

  toggleHeadlights() {
    this.headlightsOn = !this.headlightsOn;
    this._applyHeadlightState();
    return this.headlightsOn;
  }

  _applyHeadlightState() {
    // Keep SpotLights permanently visible & toggle intensity only!
    // Toggling spot.visible recompiles ALL PBR shaders in Three.js causing a huge lag spike.
    for (const spot of this.headlightBeams) {
      spot.visible = true;
      spot.intensity = this.headlightsOn ? 145 : 0;
    }
    if (this.headLedMat) {
      this.headLedMat.emissiveIntensity = this.headlightsOn ? 3.2 : 0.08;
    }
    const hudLights = document.getElementById('stat-lights');
    if (hudLights) {
      hudLights.textContent = this.headlightsOn ? 'ON' : 'OFF';
    }
  }

  /**
   * Realigns the car right where it is onto the nearest clean drivable road lane
   * facing straight along the road (never sends you all the way back to the garage!).
   */
  realignOnRoad() {
    if (!this.collision || !this.collision.ready) {
      this.reset();
      return;
    }
    const p = this.root.position;
    const safe = this.collision.findNearestRoadRealign(p.x, p.z, this.heading);
    this.root.position.set(safe.x, this.spawn.y, safe.z);
    this.heading = safe.heading;
    this.root.rotation.set(0, this.heading, 0);
    this.speed = 0;
    this.lateralVel = 0;
    this.steerAngle = 0;
    this.isBraking = false;
    this.prevSpeed = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.accelNorm = 0;
    if (this.bodyRig) this.bodyRig.rotation.set(0, 0, 0);
  }

  reset() {
    this.root.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.heading = this.spawn.yaw;
    this.root.rotation.set(0, this.heading, 0);
    this.speed = 0;
    this.lateralVel = 0;
    this.steerAngle = 0;
    this.wheelSpinAngle = 0;
    this.gear = 1;
    this.rpm = 900;
    this.isBraking = false;
    this.prevSpeed = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.accelNorm = 0;
    if (this.bodyRig) this.bodyRig.rotation.set(0, 0, 0);
  }

  update(dt) {
    if (!this.active) return;
    // Clamp dt safely so physics stays 100% real-time & snappy
    const step = Math.min(dt, 0.05);

    // Balanced speed-sensitive steering (nimble at city speeds, steady on highways)
    const targetSteer = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
    const speedNorm = THREE.MathUtils.clamp(Math.abs(this.speed) / 40, 0, 1);
    const speedFactor = 1 - speedNorm * 0.70;
    const desiredAngle = targetSteer * this.maxSteer * speedFactor;
    const steerLerp = Math.min(1, step * this.steerResponse);
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, desiredAngle, steerLerp);

    // Realistic progressive acceleration with gentle launch torque curve
    this.isBraking = false;
    if (this.keys.forward) {
      if (this.speed < -0.2) {
        this.speed += this.brakeDecel * step;
        this.isBraking = true;
      } else {
        // Gentle pull from standstill, peak mid-range pull, tapers gently near top speed
        const speedRatio = THREE.MathUtils.clamp(this.speed / this.maxSpeed, 0, 1);
        const launchEase = 0.58 + 0.42 * THREE.MathUtils.clamp(this.speed / 7.5, 0, 1);
        const gearFalloff = 1.0 - speedRatio * 0.56;
        const thrust = this.baseAccel * launchEase * gearFalloff;
        this.speed += thrust * step;
      }
    } else if (this.keys.backward) {
      if (this.speed > 0.4) {
        this.speed -= this.brakeDecel * step;
        this.isBraking = true;
      } else {
        this.speed -= (this.baseAccel * 0.62) * step;
      }
    } else {
      // Natural rolling resistance + air drag
      const sign = Math.sign(this.speed);
      const decel = this.rollingRes + this.drag * Math.abs(this.speed);
      if (Math.abs(this.speed) <= decel * step) this.speed = 0;
      else this.speed -= sign * decel * step;
    }

    // Handbrake
    if (this.keys.handbrake) {
      this.isBraking = true;
      const sign = Math.sign(this.speed);
      const hb = this.handbrakeDecel * step;
      if (Math.abs(this.speed) <= hb) this.speed = 0;
      else this.speed -= sign * hb;
    }

    this.speed = THREE.MathUtils.clamp(this.speed, this.maxReverse, this.maxSpeed);

    // Simulated 6-speed gearbox & RPM for realistic speedometer needle
    const absSpd = Math.abs(this.speed);
    if (this.speed < -0.2) {
      this.gear = -1; // Reverse
      const targetRpm = 1100 + THREE.MathUtils.clamp(absSpd / 12, 0, 1) * 4600;
      this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, step * 8));
    } else if (absSpd < 0.25 && !this.keys.forward) {
      this.gear = 0; // Neutral / idle
      this.rpm = THREE.MathUtils.lerp(this.rpm, 900, Math.min(1, step * 6));
    } else {
      let g = 1;
      while (g < 6 && absSpd > this.gearTops[g]) g++;
      this.gear = g;
      const low = this.gearTops[g - 1];
      const high = this.gearTops[g];
      const frac = THREE.MathUtils.clamp((absSpd - low) / Math.max(1, high - low), 0, 1);
      const targetRpm = (g === 1 ? 1050 : 2850) + frac * (g === 1 ? 5750 : 3950);
      this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, step * 7.5));
    }

    // Subtle dim night taillight glow (brightens gently only when braking)
    if (this.brakeLight) {
      this.brakeLight.intensity = this.isBraking ? 1.4 : 0.12;
    }
    if (this.tailLedMat) {
      this.tailLedMat.emissiveIntensity = this.isBraking ? 2.8 : 1.35;
    }
    if (this.tailLensMat) {
      this.tailLensMat.emissiveIntensity = this.isBraking ? 0.50 : 0.22;
    }

    // Turning (bicycle model approximation)
    const wheelbase = 2.85;
    if (absSpd > 0.15) {
      const handbrakeTurnBoost = this.keys.handbrake ? 1.45 : 1.0;
      const angularVel =
        (this.speed / wheelbase) * Math.tan(this.steerAngle) * handbrakeTurnBoost;
      this.heading += angularVel * step;

      if (this.keys.handbrake) {
        this.lateralVel += angularVel * this.speed * 0.10 * step;
      }
    }

    // Damp lateral velocity back to zero (per-car grip / drift feel!)
    const grip = this.keys.handbrake ? this.handbrakeGrip : this.normalGrip;
    this.lateralVel *= Math.exp(-grip * step);

    // Move car in world space (forward = -Z rotated by heading) with sidewalk/building barriers!
    const forwardX = -Math.sin(this.heading);
    const forwardZ = -Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    const prevX = this.root.position.x;
    const prevZ = this.root.position.z;
    let nextX = prevX + (forwardX * this.speed + rightX * this.lateralVel) * step;
    let nextZ = prevZ + (forwardZ * this.speed + rightZ * this.lateralVel) * step;

    // Exact full city outer bounds (keeps ALL corner roads drivable!)
    nextX = THREE.MathUtils.clamp(nextX, -932, 922);
    nextZ = THREE.MathUtils.clamp(nextZ, -892, 892);

    if (this.collision) {
      const res = this.collision.resolveMove(prevX, prevZ, nextX, nextZ, this.heading);
      if (res.hit) {
        // Check if completely blocked vs curb sliding
        if (res.x === prevX && res.z === prevZ) {
          this.speed *= -0.18; // soft bump off wall/curb
          this.lateralVel = 0;
        } else {
          this.speed *= 0.90; // gentle friction while sliding along curb barrier
          this.lateralVel *= 0.4;
        }
      }
      this.root.position.x = res.x;
      this.root.position.z = res.z;
    } else {
      this.root.position.x = nextX;
      this.root.position.z = nextZ;
    }

    // Smoothly track exact real ground elevation (roads 0.00, garage 0.135, parking 0.145, park lawn 0.275, paths 0.30!)
    const targetY = this.collision && this.collision.ready
      ? this.collision.getGroundY(this.root.position.x, this.root.position.z) + 0.015
      : this.spawn.y;
    this.root.position.y = THREE.MathUtils.lerp(this.root.position.y, targetY, Math.min(1, step * 18.0));

    this.root.rotation.y = this.heading;

    // Ultra-subtle planted chassis suspension (no high-speed wobble/jitter!)
    const rawAccel = (this.speed - this.prevSpeed) / Math.max(0.016, step);
    this.prevSpeed = this.speed;
    const clampedAccel = THREE.MathUtils.clamp(rawAccel / 22, -1, 1);
    this.accelNorm = THREE.MathUtils.lerp(this.accelNorm, clampedAccel, Math.min(1, step * 3.0));

    const targetPitch = this.accelNorm * 0.008;
    const steerLeanFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 16, 0, 1);
    const targetRoll = -this.steerAngle * 0.045 * steerLeanFactor;

    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, targetPitch, Math.min(1, step * 6.0));
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, targetRoll, Math.min(1, step * 6.5));
    if (this.bodyRig) {
      this.bodyRig.rotation.x = this.bodyPitch;
      this.bodyRig.rotation.z = this.bodyRoll;
    }

    // Animate front wheel steering cleanly inside wheel arch
    const visualSteer = THREE.MathUtils.clamp(this.steerAngle * 1.25, -0.34, 0.34);
    if (this.wheelSteerPivots.FL) this.wheelSteerPivots.FL.rotation.y = visualSteer;
    if (this.wheelSteerPivots.FR) this.wheelSteerPivots.FR.rotation.y = visualSteer;

    // Wheel spin (only updates transforms when enabled on this car model)
    if (this.wheelSpinEnabled) {
      this.wheelSpinAngle += (this.speed / Math.max(0.15, this.wheelRadius)) * step;
      for (const k of ['FL', 'FR', 'RL', 'RR']) {
        if (this.wheelSpinPivots[k]) {
          if (this.wheelSpinAxis === 'z') {
            this.wheelSpinPivots[k].rotation.z = this.wheelSpinAngle;
          } else {
            this.wheelSpinPivots[k].rotation.x = -this.wheelSpinAngle;
          }
        }
      }
    }
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getGearLabel() {
    if (this.gear === -1) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  getRpmFraction() {
    return THREE.MathUtils.clamp(this.rpm / 7500, 0, 1);
  }
}
