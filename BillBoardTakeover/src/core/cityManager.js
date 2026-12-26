import * as THREE from 'three';
import {
  createParkingAsphaltTexture,
  createWetRoadRoughnessMap,
} from './look.js';
import {
  createBuildingWindowEmissiveMap,
  createBillboardScreenTexture,
} from './nightLighting.js';

// ONLY genuinely small props may be hidden at distance.
const SMALL_PROP_REGEX =
  /trash_can|CityGenAC|CityGenVent|rooftop_tank|solar|Park bench/i;

// Unnecessary flat white/grey road stain decals, debris cards & clutter signs removed everywhere
const ALWAYS_HIDE_CLUTTER_REGEX =
  /DecalsStain|Street_Assets\.001|WetFloorSign/i;

function getMatName(mesh) {
  if (!mesh.material) return '';
  if (Array.isArray(mesh.material)) return mesh.material.map((m) => m.name || '').join(' ');
  return mesh.material.name || '';
}

function addPlanarXZUVs(geometry, tileSize = 18) {
  const pos = geometry.attributes.position;
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = pos.getX(i) / tileSize;
    uvs[i * 2 + 1] = pos.getZ(i) / tileSize;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export class CityManager {
  constructor(scene) {
    this.scene = scene;
    this.root = null;
    this.tiles = []; // { name, obj, center, box, propMeshes, state }
    this.noLod = false;

    this.lastUpdatePos = new THREE.Vector3(Infinity, 0, Infinity);
    this.lastQuality = null;
    this.lastNoLod = null;

    this.stats = {
      tilesTotal: 0,
      tilesFull: 0,
      tilesNoProps: 0,
      tilesHidden: 0,
    };

    // Tiny procedural textures generated once (zero network cost)
    this.parkingAsphaltTex = createParkingAsphaltTexture();
    this.wetRoadRoughTex = createWetRoadRoughnessMap();
    this.buildingWinEmissiveTex = createBuildingWindowEmissiveMap();
    this.billboardScreenTex = createBillboardScreenTexture();
  }

  initFromGltf(gltf) {
    this.root = gltf.scene;
    this.scene.add(this.root);

    const seenMats = new Set();
    let parkingAsphaltCount = 0;

    this.root.traverse((obj) => {
      if (!obj.isMesh) return;

      const matName = getMatName(obj);

      // Permanently hide unnecessary floating stain decals, square road patches & clutter signs
      if (ALWAYS_HIDE_CLUTTER_REGEX.test(matName)) {
        obj.visible = false;
        return;
      }

      // Add planar UVs to the parking asphalt mesh (it exported without TEXCOORD_0)
      if (/Parking asphalt/i.test(matName) && !obj.geometry.attributes.uv) {
        addPlanarXZUVs(obj.geometry, 14);
        parkingAsphaltCount++;
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || seenMats.has(m.uuid)) continue;
        seenMats.add(m.uuid);

        const nm = m.name || '';

        // 1. Fix Parking Asphalt (Blender procedural node exported as pure white [1,1,1]!)
        if (/Parking asphalt/i.test(nm)) {
          m.color.setHex(0xffffff);
          m.map = this.parkingAsphaltTex;
          m.roughness = 0.88;
          m.metalness = 0.04;
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        }

        // 2. Crisp Parking Bay Painted Lines (warm white, clearly pops against grey asphalt)
        else if (/Parking paint/i.test(nm)) {
          m.color.setHex(0xe8e5d8);
          m.roughness = 0.72;
          m.metalness = 0.0;
          m.polygonOffset = true;
          m.polygonOffsetFactor = -2;
          m.polygonOffsetUnits = -2;
          m.needsUpdate = true;
        }

        // 3. Clean matte asphalt road (easy on the eyes while driving — zero blinding glassy glare!)
        else if (/CityGen_Streets/i.test(nm)) {
          m.roughnessMap = null;
          m.roughness = 0.90;
          m.metalness = 0.0;
          m.envMapIntensity = 0.14;
          m.needsUpdate = true;
        }

        // 4. Crisp road lane markings & warm orange crosswalks (clearly lit by headlights & lamps)
        else if (/CityGen_lanes_white/i.test(nm)) {
          m.color.setHex(0xd8dfe8);
          m.roughness = 0.72;
          m.polygonOffset = true;
          m.polygonOffsetFactor = -2;
          m.polygonOffsetUnits = -2;
          m.needsUpdate = true;
        } else if (/CityGen_lanes_secondary_color/i.test(nm)) {
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
          m.roughness = 0.68;
          m.emissive = new THREE.Color(0x000000);
          m.emissiveIntensity = 0.0;
          m.polygonOffset = true;
          m.polygonOffsetFactor = -2;
          m.polygonOffsetUnits = -2;
          m.needsUpdate = true;
        }

        // 5. Skyscraper dark glass with crisp natural Cyberpunk Ref #2 office window lights!
        else if (/CityGenGlass/i.test(nm)) {
          m.transmission = 0;
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
          m.color.setHex(0x0d1820);
          m.roughness = 0.14;
          m.metalness = 0.72;
          m.envMapIntensity = 0.85;
          m.emissive = new THREE.Color(0xeef6ff);
          m.emissiveMap = this.buildingWinEmissiveTex;
          m.emissiveIntensity = 1.25;
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        }

        // 5b. Building facades lit with clean architectural window clusters
        else if (/CityGen_LR_Facades/i.test(nm)) {
          m.emissive = new THREE.Color(0xf6f0e2);
          m.emissiveMap = this.buildingWinEmissiveTex;
          m.emissiveIntensity = 1.05;
          m.roughness = 0.60;
          m.envMapIntensity = 0.50;
          m.needsUpdate = true;
        } else if (/^(material|material_34|CityGentextured_metal)$/i.test(nm)) {
          m.emissive = new THREE.Color(0xe8f0f6);
          m.emissiveMap = this.buildingWinEmissiveTex;
          m.emissiveIntensity = 0.68;
          m.envMapIntensity = 0.48;
          m.needsUpdate = true;
        }

        // 6. Fix Blender firescape alpha=0 export bug
        else if (/firescape/i.test(nm)) {
          m.opacity = 1.0;
          m.alphaTest = 0.45;
          m.transparent = false;
          m.depthWrite = true;
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        }

        // 7. Apply the calm warm park-tree lighting feel to ALL trees across the entire city!
        else if (/FoliageTrees/i.test(nm)) {
          m.alphaTest = 0.35;
          m.transparent = false;
          m.depthWrite = true;
          m.color.setHex(0x9fb28c);
          m.emissive = new THREE.Color(0x28361f);
          m.emissiveIntensity = 0.26; // natural moody night trees lit from below by coloured ground lights!
          m.roughness = 0.85;
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        } else if (/CityGenBark/i.test(nm)) {
          m.emissive = new THREE.Color(0x282018);
          m.emissiveIntensity = 0.32;
          m.needsUpdate = true;
        }

        // 8. Main Billboard — TRUE PURE-BLACK OLED DISPLAY (no grey haze, no border, no lines!)
        else if (/LED brand red/i.test(nm)) {
          m.toneMapped = false;
          m.emissive = new THREE.Color(0xff142e);
          m.emissiveIntensity = 1.75;
          m.needsUpdate = true;
        } else if (/LED brand white/i.test(nm)) {
          m.toneMapped = false;
          m.emissive = new THREE.Color(0xf5f8ff);
          m.emissiveIntensity = 1.45;
          m.needsUpdate = true;
        } else if (/LED display black/i.test(nm)) {
          m.map = null;
          m.color.setHex(0x000000);
          m.emissive = new THREE.Color(0x000000);
          m.emissiveMap = null;
          m.emissiveIntensity = 0.0;
          m.roughness = 0.9;
          m.metalness = 0.0;
          m.envMapIntensity = 0.0; // true OLED pure black — zero grey reflection!
          m.needsUpdate = true;
        }

        // 9. Prevent heavy transmission on any other material
        else if (m.transmission && m.transmission > 0) {
          m.transmission = 0;
          m.transparent = false;
          m.opacity = 1.0;
          m.roughness = 0.16;
          m.metalness = 0.72;
          m.needsUpdate = true;
        }

        // Slightly cap anisotropy for weak laptops
        if (m.map) m.map.anisotropy = 2;
      }

      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
      obj.frustumCulled = true;
    });

    // Separate the 49 City tile chunks (GLTFLoader converts spaces -> underscores, e.g. "City_tile_03-03")
    // Skip the 2 opposite blocks cleared for our Mega Garages!
    const garageTiles = new Set(['City_tile_02-01', 'City_tile_04-05']);
    for (const child of this.root.children) {
      if (/^City[_ ]tile/i.test(child.name || '')) {
        const norm = (child.name || '').replace(/ /g, '_');
        if (garageTiles.has(norm)) continue;
        const box = new THREE.Box3().setFromObject(child);
        const center = new THREE.Vector3();
        box.getCenter(center);

        const propMeshes = [];
        child.traverse((o) => {
          if (!o.isMesh) return;
          const matName = getMatName(o);
          if (ALWAYS_HIDE_CLUTTER_REGEX.test(matName)) {
            o.visible = false;
            return;
          }
          if (SMALL_PROP_REGEX.test(matName)) {
            propMeshes.push(o);
          }
        });

        this.tiles.push({
          name: child.name,
          obj: child,
          center,
          box,
          propMeshes,
          state: 'init',
        });
      }
    }

    this.stats.tilesTotal = this.tiles.length;
    console.log(`[CityManager] Matched ${this.tiles.length} city tiles (first: ${this.tiles[0]?.name || 'none'}).`);

    // Fallback ground plane far beneath roads so horizon/edges never show blank void
    const groundGeo = new THREE.PlaneGeometry(2800, 2800);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x3b414a,
      roughness: 0.92,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.25;
    ground.name = 'SafetyGroundPlane';
    this.scene.add(ground);

    return {
      tiles: this.tiles.length,
      parkingFixed: parkingAsphaltCount,
    };
  }

  setNoLod(enabled) {
    this.noLod = enabled;
    this.lastNoLod = null; // force refresh
  }

  /**
   * Safe tile-wise prop hiding ONLY.
   * When noLod = true, ALL 49 tiles & ALL props are 100% visible.
   * When noLod = false, walls/roofs/roads/lines/glass/trees stay visible on every shown tile;
   * ONLY small props (bins, AC, vent, wet floor sign, tanks, decals, solar, benches) hide at distance.
   */
  update(carPos, quality, force = false) {
    const movedDistSq = carPos.distanceToSquared(this.lastUpdatePos);
    if (
      !force &&
      this.lastQuality === quality &&
      this.lastNoLod === this.noLod &&
      movedDistSq < 100
    ) {
      return;
    }

    this.lastUpdatePos.copy(carPos);
    this.lastQuality = quality;
    this.lastNoLod = this.noLod;

    let full = 0;
    let noProps = 0;
    let hidden = 0;

    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];

      let nextState = 'full';
      if (!this.noLod) {
        const dist = Math.hypot(tile.center.x - carPos.x, tile.center.z - carPos.z);
        if (dist > quality.tileHideRadius) {
          nextState = 'hidden';
        } else if (dist > quality.propHideRadius) {
          nextState = 'noprops';
        } else {
          nextState = 'full';
        }
      }

      if (tile.state !== nextState) {
        tile.state = nextState;
        if (nextState === 'hidden') {
          tile.obj.visible = false;
        } else if (nextState === 'noprops') {
          tile.obj.visible = true;
          for (let j = 0; j < tile.propMeshes.length; j++) {
            tile.propMeshes[j].visible = false;
          }
        } else {
          tile.obj.visible = true;
          for (let j = 0; j < tile.propMeshes.length; j++) {
            tile.propMeshes[j].visible = true;
          }
        }
      }

      if (nextState === 'full') full++;
      else if (nextState === 'noprops') noProps++;
      else hidden++;
    }

    this.stats.tilesFull = full;
    this.stats.tilesNoProps = noProps;
    this.stats.tilesHidden = hidden;
  }
}
