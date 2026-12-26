import * as THREE from 'three';

/**
 * Applies chosen metallic paint colour onto a car GLTF scene's body material(s).
 * Supports `clearPaintMap` for carbon-textured shells like Lamborghini Centenario's `Carbon_R`.
 */
export function applyCarPaintColor(model, carSpec, hexColor) {
  if (!model || !carSpec || !hexColor) return;
  const col = new THREE.Color(hexColor);
  let matched = 0;

  model.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      const name = m.name || '';
      if (carSpec.paintRegex && carSpec.paintRegex.test(name)) {
        if (carSpec.clearPaintMap && m.map) {
          m.map = null;
        }
        m.color.copy(col);
        if (typeof m.metalness === 'number') m.metalness = 0.62;
        if (typeof m.roughness === 'number') m.roughness = 0.28;
        if ('clearcoat' in m) {
          m.clearcoat = 0.9;
          m.clearcoatRoughness = 0.12;
        }
        m.needsUpdate = true;
        matched++;
      }
    });
  });

  if (matched === 0) {
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      const m = obj.material;
      if (!m || Array.isArray(m)) return;
      const nm = m.name || '';
      if (/glass|window|tire|tyre|wheel|rubber|brake|light|led|chrome|interior|seat|black|dark/i.test(nm)) return;
      if ((obj.geometry?.attributes?.position?.count || 0) > 8000) {
        m.color.copy(col);
        m.needsUpdate = true;
      }
    });
  }
}

/**
 * Computes the EXACT world-space bounding box from actual mesh vertices (NOT inflated rotated
 * child AABBs — which caused cars like Lamborghini Centenario to hover ~30cm in the air!).
 * Also prefers tire/wheel meshes for `groundY` so hidden under-body helper planes never float a car.
 */
function computeExactVertexBounds(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let tireMinY = Infinity;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const pos = obj.geometry?.attributes?.position;
    if (!pos) return;
    const matName = Array.isArray(obj.material)
      ? obj.material.map((m) => m?.name || '').join(' ')
      : obj.material?.name || '';
    const isTire = /tire|tyre|pneu|rubber|wheel|svmi_changea_tyre/i.test(
      `${obj.name || ''} ${obj.parent?.name || ''} ${matName}`
    );
    const m = obj.matrixWorld;
    // Stride lightly only on ultra-dense meshes while staying sub-millimeter accurate on tire bottoms
    const step = pos.count > 40000 ? 4 : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;
      if (isTire && v.y < tireMinY) tireMinY = v.y;
    }
  });

  const groundY = isFinite(tireMinY) ? tireMinY : minY;
  return {
    minX, minY, minZ, maxX, maxY, maxZ,
    groundY,
    centerX: (minX + maxX) * 0.5,
    centerZ: (minZ + maxZ) * 0.5,
    sizeX: maxX - minX,
    sizeZ: maxZ - minZ,
  };
}

/**
 * Normalizes ANY car GLTF so its longest axis runs along Z,
 * scales to `carSpec.targetLength`, and seats the EXACT lowest tire vertex flush at y = 0.
 */
export function normalizeCarModel(gltfScene, carSpec) {
  const wrapper = new THREE.Group();
  const orient = new THREE.Group();

  const b = computeExactVertexBounds(gltfScene);

  // Center horizontally and seat the TRUE tire contact patch at y = 0!
  gltfScene.position.set(-b.centerX, -b.groundY, -b.centerZ);
  orient.add(gltfScene);

  const horizMax = Math.max(b.sizeX, b.sizeZ);
  const targetLen = carSpec.targetLength || 4.6;
  const s = horizMax > 1e-4 ? targetLen / horizMax : 1;
  orient.scale.setScalar(s);

  let yaw = carSpec.yawOffset || 0;
  if (!yaw && b.sizeX > b.sizeZ * 1.15) {
    yaw = -Math.PI / 2;
  }
  orient.rotation.y = yaw;
  orient.position.y = 0;

  wrapper.add(orient);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}
