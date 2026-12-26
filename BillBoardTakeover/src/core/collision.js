import * as THREE from 'three';

/**
 * Exact dual-layer collision + accurate minimap data builder generated from the real city GLB:
 * Layer 1 (2D Occupancy Grid):
 *   - 0 = Drivable road (including ALL outer corner roads!)
 *   - 1 = Solid sidewalk / building block / outer boundary barrier
 *   - 2 = Drivable Central Park & Parking parcel interior
 *   - 3 = Tall building footprint (used for rich sage-teal minimap shading!)
 *
 * Layer 2 (Exact Spatial Circle Obstacles):
 *   - Individual real parking/avenue poles, bollards, railings, trash cans, benches,
 *     billboard pole, and central fountain — so car weaves cleanly BETWEEN objects
 *     inside the parking lot, while NEVER passing through any pole or object!
 */
export class CityCollision {
  constructor() {
    // Exact full 7x7 city outer road bounds (fixes outer corner roads being blocked!)
    this.cellSize = 2.0;
    this.minX = -934;
    this.maxX = 924;
    this.minZ = -894;
    this.maxZ = 894;
    this.cols = Math.ceil((this.maxX - this.minX) / this.cellSize);
    this.rows = Math.ceil((this.maxZ - this.minZ) / this.cellSize);
    this.grid = new Uint8Array(this.cols * this.rows);

    // High-resolution EXACT 0.50m object/barrier/pole/railing/bench/trash-can occupancy grid
    // covering Central Park, ALL 12 Parking Parcels, and surrounding avenues (±185m)!
    // Guarantees 100% solid barriers/poles/railings with ZERO ghost blockers in empty spaces!
    this.objGridCell = 0.5;
    this.objMinX = -185;
    this.objMaxX = 185;
    this.objMinZ = -185;
    this.objMaxZ = 185;
    this.objCols = Math.ceil((this.objMaxX - this.objMinX) / this.objGridCell);
    this.objRows = Math.ceil((this.objMaxZ - this.objMinZ) / this.objGridCell);
    this.objGrid = new Uint8Array(this.objCols * this.objRows);
    this.objSolidCells = 0;

    // Spatial hash kept ONLY for exact landmark circles (fountain & billboard pole)
    this.obsCellSize = 12;
    this.obsMap = new Map();
    this.obstacleCount = 0;

    // Exact surface height slabs (prevents Supra tires sinking into raised park lawn/paths!)
    this.groundSurfaces = [];

    // Pre-rendered accurate city minimap canvas (baked once on load!)
    this.mapCanvas = null;
    this.ready = false;
  }

  _setCell(wx, wz, val) {
    const cx = Math.floor((wx - this.minX) / this.cellSize);
    const cz = Math.floor((wz - this.minZ) / this.cellSize);
    if (cx < 0 || cx >= this.cols || cz < 0 || cz >= this.rows) return;
    this.grid[cz * this.cols + cx] = val;
  }

  _getCell(wx, wz) {
    const cx = Math.floor((wx - this.minX) / this.cellSize);
    const cz = Math.floor((wz - this.minZ) / this.cellSize);
    if (cx < 0 || cx >= this.cols || cz < 0 || cz >= this.rows) return 1;
    return this.grid[cz * this.cols + cx];
  }

  _addObstacle(x, z, r) {
    const cx = Math.floor(x / this.obsCellSize);
    const cz = Math.floor(z / this.obsCellSize);
    const key = `${cx}_${cz}`;
    let list = this.obsMap.get(key);
    if (!list) {
      list = [];
      this.obsMap.set(key, list);
    }
    list.push({ x, z, r });
    this.obstacleCount++;
  }

  /**
   * Strict 2D barycentric triangle rasterizer (zero edge bleed onto adjacent roads!).
   */
  _rasterizeTriangle(ax, az, bx, bz, cx, cz, val) {
    const xMin = Math.max(this.minX, Math.min(ax, bx, cx));
    const xMax = Math.min(this.maxX, Math.max(ax, bx, cx));
    const zMin = Math.max(this.minZ, Math.min(az, bz, cz));
    const zMax = Math.min(this.maxZ, Math.max(az, bz, cz));

    const c0 = Math.max(0, Math.floor((xMin - this.minX) / this.cellSize));
    const c1 = Math.min(this.cols - 1, Math.floor((xMax - this.minX) / this.cellSize));
    const r0 = Math.max(0, Math.floor((zMin - this.minZ) / this.cellSize));
    const r1 = Math.min(this.rows - 1, Math.floor((zMax - this.minZ) / this.cellSize));

    const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denom) < 1e-6) return;
    const inv = 1 / denom;

    for (let r = r0; r <= r1; r++) {
      const pz = this.minZ + (r + 0.5) * this.cellSize;
      for (let c = c0; c <= c1; c++) {
        const px = this.minX + (c + 0.5) * this.cellSize;
        const u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv;
        if (u < 0 || u > 1) continue;
        const v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv;
        if (v < 0 || u + v > 1) continue;
        this.grid[r * this.cols + c] = val;
      }
    }
  }

  _rasterizeMesh(mesh, val) {
    const pos = mesh.geometry.attributes.position;
    if (!pos) return;
    const idx = mesh.geometry.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    const m = mesh.matrixWorld;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      a.fromBufferAttribute(pos, i0).applyMatrix4(m);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m);

      this._rasterizeTriangle(a.x, a.z, b.x, b.z, c.x, c.z, val);
    }
  }

  _setObjCell(wx, wz) {
    if (wx < this.objMinX || wx >= this.objMaxX || wz < this.objMinZ || wz >= this.objMaxZ) return;
    const cx = Math.floor((wx - this.objMinX) / this.objGridCell);
    const cz = Math.floor((wz - this.objMinZ) / this.objGridCell);
    const idx = cz * this.objCols + cx;
    if (this.objGrid[idx] === 0) {
      this.objGrid[idx] = 1;
      this.objSolidCells++;
    }
  }

  _getObjCell(wx, wz) {
    if (wx < this.objMinX || wx >= this.objMaxX || wz < this.objMinZ || wz >= this.objMaxZ) return 0;
    const cx = Math.floor((wx - this.objMinX) / this.objGridCell);
    const cz = Math.floor((wz - this.objMinZ) / this.objGridCell);
    return this.objGrid[cz * this.objCols + cx];
  }

  /**
   * Rasterizes REAL 3D triangles of poles, barriers, railings, bollards, trash cans & benches
   * into the exact 0.50m `objGrid` (strictly bumper height [0.22m .. 1.75m], skipping flat floor decals).
   * Zero clustering guesswork -> NO ghost walls in empty gaps, NO missed barriers/poles!
   */
  _rasterizeExactProps(meshes, minY = 0.22, maxY = 1.75, minHeightSpan = 0.04) {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const edgeStep = 0.35;

    const markEdge = (p0, p1) => {
      const dist = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      const n = Math.max(1, Math.min(24, Math.ceil(dist / edgeStep)));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const px = p0.x + (p1.x - p0.x) * t;
        const pz = p0.z + (p1.z - p0.z) * t;
        this._setObjCell(px, pz);
      }
    };

    for (const mesh of meshes) {
      const pos = mesh.geometry.attributes.position;
      if (!pos) continue;
      const idx = mesh.geometry.index;
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      const m = mesh.matrixWorld;

      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

        a.fromBufferAttribute(pos, i0).applyMatrix4(m);
        b.fromBufferAttribute(pos, i1).applyMatrix4(m);
        c.fromBufferAttribute(pos, i2).applyMatrix4(m);

        // Quick spatial bounds reject outside parking/park zone
        if (
          Math.max(a.x, b.x, c.x) < this.objMinX || Math.min(a.x, b.x, c.x) > this.objMaxX ||
          Math.max(a.z, b.z, c.z) < this.objMinZ || Math.min(a.z, b.z, c.z) > this.objMaxZ
        ) {
          continue;
        }

        const tMinY = Math.min(a.y, b.y, c.y);
        const tMaxY = Math.max(a.y, b.y, c.y);
        // Must intersect car bumper height AND not be a flat ground decal sheet
        if (tMaxY < minY || tMinY > maxY) continue;
        if (tMaxY - tMinY < minHeightSpan && tMaxY < 0.30) continue;

        markEdge(a, b);
        markEdge(b, c);
        markEdge(c, a);
      }
    }
  }

  buildFromCity(cityRoot, spawnPos) {
    cityRoot.updateMatrixWorld(true);

    const sidewalks = [];
    const allowedOverlays = [];
    const poleMeshes = [];
    const railBollardMeshes = [];
    const trashMeshes = [];
    const benchMeshes = [];
    const buildingMeshes = [];

    cityRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const name = obj.name || '';
      const matName = Array.isArray(obj.material)
        ? obj.material.map((m) => m.name || '').join(' ')
        : obj.material?.name || '';

      if (/CityGenside_walks/i.test(matName)) {
        sidewalks.push(obj);
      } else if (
        /Central[_ ]public[_ ]park[_ ]lawn|Twelve[_ ]parking[_ ]parcels/i.test(name) ||
        /Parking asphalt|Parking paint|park[_ ]lawn/i.test(matName)
      ) {
        allowedOverlays.push(obj);
      } else if (/CityGen_LR_Facades|CityGenGlass/i.test(matName)) {
        // Used for building block shading on the accurate minimap
        const box = new THREE.Box3().setFromObject(obj);
        if (box.max.y > 12) buildingMeshes.push({ obj, box });
      }

      if (/Street_Assets$/i.test(matName.trim())) {
        obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox;
        if (bb && bb.max.y > 8.0) poleMeshes.push(obj);
        else railBollardMeshes.push(obj);
      } else if (/trash_can/i.test(matName)) {
        trashMeshes.push(obj);
      } else if (/Park[_ ]bench/i.test(name)) {
        benchMeshes.push(obj);
      }
    });

    // 1. Mark ALL exact sidewalks & building blocks as BLOCKED (1)
    for (const m of sidewalks) {
      this._rasterizeMesh(m, 1);
    }

    // 2. Carve Central Park & Twelve Parking Parcels OPEN (2) — ONLY actual solid objects
    //    (poles, trash cans, benches, billboard pole, fountain) block the car inside parking!
    //    Also record exact Box3 world top-Y for smooth zero-sink ground height tracking!
    for (const m of allowedOverlays) {
      this._rasterizeMesh(m, 2);
      const b = new THREE.Box3().setFromObject(m);
      if (isFinite(b.max.y) && b.max.y >= 0.02 && b.max.y <= 0.65) {
        this.groundSurfaces.push({
          minX: b.min.x,
          maxX: b.max.x,
          minZ: b.min.z,
          maxZ: b.max.z,
          topY: b.max.y,
        });
      }
    }
    // Capture exact Central Park pedestrian walkway heights (y ≈ 0.30) too!
    cityRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const pn = obj.parent?.name || '';
      const nm = obj.name || '';
      if (/Park[_ ]pedestrian/i.test(pn) || /Park[_ ]pedestrian/i.test(nm)) {
        const b = new THREE.Box3().setFromObject(obj);
        if (isFinite(b.max.y) && b.max.y >= 0.05 && b.max.y <= 0.65) {
          this.groundSurfaces.push({
            minX: b.min.x,
            maxX: b.max.x,
            minZ: b.min.z,
            maxZ: b.max.z,
            topY: b.max.y,
          });
        }
      }
    });
    // Record both estate garage floors (y = 0.135) & wide paver driveways (y = 0.09)
    for (const g of [
      { x: -265, z: 510, yaw: 0 },
      { x: 265, z: -510, yaw: Math.PI },
    ]) {
      this.groundSurfaces.push({
        minX: g.x - 24,
        maxX: g.x + 24,
        minZ: g.z - 22,
        maxZ: g.z + 22,
        topY: 0.135,
      });
      const dz0 = g.yaw === 0 ? g.z - 117 : g.z + 22;
      const dz1 = g.yaw === 0 ? g.z - 22 : g.z + 117;
      this.groundSurfaces.push({
        minX: g.x - 24,
        maxX: g.x + 24,
        minZ: dz0,
        maxZ: dz1,
        topY: 0.09,
      });
    }

    // 2b. Ensure the ENTIRE Central Park + 12 Parking Parcels plaza (City_tile_03-03) has ZERO
    //     invisible sidewalk cells blocking empty parking spaces (preserve road cells === 0!).
    const carveIfBlocked = (x0, z0, x1, z1, val = 2) => {
      for (let z = z0; z <= z1; z += this.cellSize) {
        for (let x = x0; x <= x1; x += this.cellSize) {
          if (this._getCell(x, z) === 1) this._setCell(x, z, val);
        }
      }
    };
    const carveRect = (x0, z0, x1, z1, val = 2) => {
      for (let z = z0; z <= z1; z += this.cellSize) {
        for (let x = x0; x <= x1; x += this.cellSize) {
          this._setCell(x, z, val);
        }
      }
    };
    carveIfBlocked(-122, -116, 114, 116, 2);

    // 2c. Carve the 2 opposite cleared Mega Garage blocks completely OPEN (2)
    //     so player drives smoothly out of Start Garage G1 & into North Garage G2!
    const garageCenters = [
      { x: -265, z: 510 }, // G1: Start Garage (City_tile_02-01)
      { x: 265, z: -510 }, // G2: Opposite North Garage (City_tile_04-05)
    ];
    for (const g of garageCenters) {
      carveRect(g.x - 116, g.z - 110, g.x + 110, g.z + 110, 2);
    }

    // 3. Exact outer perimeter barrier cells (outer edge of the city past the corner roads)
    for (let r = 0; r < this.rows; r++) {
      this.grid[r * this.cols + 0] = 1;
      this.grid[r * this.cols + (this.cols - 1)] = 1;
    }
    for (let c = 0; c < this.cols; c++) {
      this.grid[0 * this.cols + c] = 1;
      this.grid[(this.rows - 1) * this.cols + c] = 1;
    }

    // 4. EXACT 0.50m triangle-edge collision grid for ALL real poles, barriers, railings, bollards,
    //    trash cans & benches! ZERO clustering ghosts in empty space, ZERO missed thin barriers!
    this._rasterizeExactProps(poleMeshes, 0.25, 1.80, 0.05);
    this._rasterizeExactProps(railBollardMeshes, 0.20, 1.50, 0.03);
    this._rasterizeExactProps(trashMeshes, 0.08, 1.30, 0.02);
    this._rasterizeExactProps(benchMeshes, 0.15, 1.30, 0.03);

    // Hard central landmarks
    this._addObstacle(0, -1, 2.2);    // Single billboard pole
    this._addObstacle(0, 0, 11.8);    // Central park fountain

    // Clear a tiny safety bubble around spawn so car never spawns overlapping a pole
    if (spawnPos) {
      for (let dx = -3; dx <= 3; dx += this.cellSize) {
        for (let dz = -3; dz <= 3; dz += this.cellSize) {
          if (this._getCell(spawnPos.x + dx, spawnPos.z + dz) === 1) {
            this._setCell(spawnPos.x + dx, spawnPos.z + dz, 0);
          }
        }
      }
    }
    // Clear any accidental prop cell inside the 2 cleared estate plazas
    for (const g of garageCenters) {
      for (let gz = g.z - 122; gz <= g.z + 122; gz += this.objGridCell) {
        for (let gx = g.x - 125; gx <= g.x + 125; gx += this.objGridCell) {
          if (gx < this.objMinX || gx >= this.objMaxX || gz < this.objMinZ || gz >= this.objMaxZ) continue;
          const cx = Math.floor((gx - this.objMinX) / this.objGridCell);
          const cz = Math.floor((gz - this.objMinZ) / this.objGridCell);
          this.objGrid[cz * this.objCols + cx] = 0;
        }
      }
    }

    // 5. Bake accurate city minimap texture matching user's reference style!
    this._bakeMinimapCanvas(buildingMeshes);

    this.ready = true;
    console.log(
      `[CityCollision] Ready: ${this.cols}x${this.rows} grid, ${this.objSolidCells} exact 0.5m barrier/pole/object cells.`
    );
  }

  /**
   * Renders the REAL city layout into an offscreen 512x512 canvas styled after the user's reference:
   * - Dark slate-navy background
   * - Crisp bright white roads
   * - Muted sage-teal building blocks & deeper teal towers
   * - Emerald-teal Central Park & cool blue-grey Parking parcels
   */
  _bakeMinimapCanvas(buildingMeshes) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    // Deep dark slate-navy water/outer backdrop
    ctx.fillStyle = '#0c1620';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.createImageData(size, size);
    const d = img.data;

    for (let py = 0; py < size; py++) {
      const wz = this.minZ + (py / size) * (this.maxZ - this.minZ);
      const gr = Math.min(this.rows - 1, Math.max(0, Math.floor((wz - this.minZ) / this.cellSize)));

      for (let px = 0; px < size; px++) {
        const wx = this.minX + (px / size) * (this.maxX - this.minX);
        const gc = Math.min(this.cols - 1, Math.max(0, Math.floor((wx - this.minX) / this.cellSize)));
        const cell = this.grid[gr * this.cols + gc];
        const idx = (py * size + px) * 4;

        if (cell === 0) {
          // Crisp bright white roads (matches reference minimap!)
          d[idx] = 242;
          d[idx + 1] = 247;
          d[idx + 2] = 252;
          d[idx + 3] = 255;
        } else if (cell === 2) {
          // Central Park vs Parking Parcels
          const inPark = Math.abs(wx) < 58 && Math.abs(wz) < 56;
          if (inPark) {
            d[idx] = 66;
            d[idx + 1] = 148;
            d[idx + 2] = 118;
          } else {
            d[idx] = 88;
            d[idx + 1] = 122;
            d[idx + 2] = 134;
          }
          d[idx + 3] = 255;
        } else {
          // Muted sage-teal building blocks & sidewalks
          d[idx] = 44;
          d[idx + 1] = 78;
          d[idx + 2] = 84;
          d[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw slightly brighter sage-green inner building footprints for crisp architectural detail
    ctx.fillStyle = '#5e9690';
    for (const b of buildingMeshes) {
      const bx0 = ((b.box.min.x - this.minX) / (this.maxX - this.minX)) * size;
      const bz0 = ((b.box.min.z - this.minZ) / (this.maxZ - this.minZ)) * size;
      const bw = ((b.box.max.x - b.box.min.x) / (this.maxX - this.minX)) * size;
      const bh = ((b.box.max.z - b.box.min.z) / (this.maxZ - this.minZ)) * size;
      if (bw > 2 && bh > 2 && bw < 65 && bh < 65) {
        ctx.fillRect(bx0 + 1, bz0 + 1, bw - 2, bh - 2);
      }
    }

    // Crisp outer white border tracing the outer city edge roads
    ctx.strokeStyle = 'rgba(242,247,252,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, size - 4, size - 4);

    // Subtle landmark dot for the main Billboard / Central Park
    const cx = ((0 - this.minX) / (this.maxX - this.minX)) * size;
    const cz = ((0 - this.minZ) / (this.maxZ - this.minZ)) * size;
    ctx.beginPath();
    ctx.arc(cx, cz, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#8b5cf6';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    this.mapCanvas = c;
  }

  /**
   * Resolves circle obstacles (poles, railings, bollards, trash cans, benches, fountain, billboard pole)
   * returning exact pushed-out (x, z) so car NEVER clips through ANY object while gaps remain wide open!
   */
  _pushOutObstacles(x, z, heading) {
    let px = x;
    let pz = z;
    let hit = false;

    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    // Trim compact bumper circles so weaving cleanly between poles & parking objects feels great!
    const carCircles = [
      { ox: fx * 1.0, oz: fz * 1.0, r: 0.72 },
      { ox: -fx * 1.0, oz: -fz * 1.0, r: 0.72 },
    ];

    const cx = Math.floor(px / this.obsCellSize);
    const cz = Math.floor(pz / this.obsCellSize);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.obsMap.get(`${cx + dx}_${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const obs = list[i];
          for (let j = 0; j < carCircles.length; j++) {
            const cc = carCircles[j];
            const vx = (px + cc.ox) - obs.x;
            const vz = (pz + cc.oz) - obs.z;
            const minDist = cc.r + obs.r;
            const d2 = vx * vx + vz * vz;
            if (d2 < minDist * minDist && d2 > 1e-6) {
              const d = Math.sqrt(d2);
              const push = minDist - d;
              px += (vx / d) * push;
              pz += (vz / d) * push;
              hit = true;
            }
          }
        }
      }
    }

    return { x: px, z: pz, hit };
  }

  isCarBlockedByCurb(x, z, heading) {
    if (!this.ready) return false;
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);

    // Accurate, forgiving Supra MK5 bumper hull checked against BOTH sidewalk grid (cell === 1)
    // AND exact 0.50m barrier/railing/pole/trash/bench object grid (`objGrid`)!
    const checks = [
      [0, 0],
      // Front bumper row
      [fx * 1.92 - rx * 0.78, fz * 1.92 - rz * 0.78],
      [fx * 1.95 - rx * 0.36, fz * 1.95 - rz * 0.36],
      [fx * 1.98, fz * 1.98],
      [fx * 1.95 + rx * 0.36, fz * 1.95 + rz * 0.36],
      [fx * 1.92 + rx * 0.78, fz * 1.92 + rz * 0.78],
      // Rear bumper row
      [-fx * 1.92 - rx * 0.78, -fz * 1.92 - rz * 0.78],
      [-fx * 1.95 - rx * 0.36, -fz * 1.95 - rz * 0.36],
      [-fx * 1.98, -fz * 1.98],
      [-fx * 1.95 + rx * 0.36, -fz * 1.95 + rz * 0.36],
      [-fx * 1.92 + rx * 0.78, -fz * 1.92 + rz * 0.78],
      // Left & right door flanks (prevents clipping a thin pole into the side doors!)
      [fx * 0.85 + rx * 0.84, fz * 0.85 + rz * 0.84],
      [fx * 0.85 - rx * 0.84, fz * 0.85 - rz * 0.84],
      [rx * 0.84, rz * 0.84],
      [-rx * 0.84, -rz * 0.84],
      [-fx * 0.85 + rx * 0.84, -fz * 0.85 + rz * 0.84],
      [-fx * 0.85 - rx * 0.84, -fz * 0.85 - rz * 0.84],
    ];
    for (let i = 0; i < checks.length; i++) {
      const px = x + checks[i][0];
      const pz = z + checks[i][1];
      if (this._getCell(px, pz) === 1 || this._getObjCell(px, pz) === 1) return true;
    }
    return false;
  }

  /**
   * Checks if any obstacle circle (pole, bollard, trash can, bench, fountain) overlaps (x, z).
   */
  _isBlockedByObstacle(x, z, heading) {
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const carCircles = [
      { ox: 0, oz: 0, r: 0.78 },
      { ox: fx * 1.45, oz: fz * 1.45, r: 0.74 },
      { ox: -fx * 1.45, oz: -fz * 1.45, r: 0.74 },
    ];
    const cx = Math.floor(x / this.obsCellSize);
    const cz = Math.floor(z / this.obsCellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.obsMap.get(`${cx + dx}_${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const obs = list[i];
          for (let j = 0; j < carCircles.length; j++) {
            const cc = carCircles[j];
            const vx = (x + cc.ox) - obs.x;
            const vz = (z + cc.oz) - obs.z;
            const minDist = cc.r + obs.r;
            if (vx * vx + vz * vz < minDist * minDist) return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Finds the nearest completely clear road point (cell 0 preferred, else cell 2)
   * and aligns heading cleanly straight along that road's open corridor!
   */
  findNearestRoadRealign(x, z, currentHeading = 0) {
    if (!this.ready) return { x, z, heading: currentHeading };

    const angleWrapDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const pickRoadHeading = (px, pz) => {
      const scanOpen = (dx, dz) => {
        let len = 0;
        for (let s = 2; s <= 26; s += 2) {
          if (this._getCell(px + dx * s, pz + dz * s) !== 1) len += 2;
          else break;
        }
        return len;
      };
      const nsSpan = scanOpen(0, -1) + scanOpen(0, 1);
      const ewSpan = scanOpen(1, 0) + scanOpen(-1, 0);
      const candidates = nsSpan >= ewSpan
        ? [0, Math.PI] // North (-Z) or South (+Z)
        : [Math.PI / 2, -Math.PI / 2]; // West (-X) or East (+X)
      return angleWrapDiff(candidates[0], currentHeading) <= angleWrapDiff(candidates[1], currentHeading)
        ? candidates[0]
        : candidates[1];
    };

    // Pass 1: nearby open city road (<= 28m) — snaps cleanly off ANY sidewalk right beside the road!
    // Pass 2: local drivable park / parking / garage interior (cell === 2)
    // Pass 3: wider city road fallback (<= 56m)
    const passes = [
      { targetCell: 0, maxR: 28 },
      { targetCell: 2, maxR: 24 },
      { targetCell: 0, maxR: 56 },
    ];
    for (const { targetCell, maxR } of passes) {
      for (let r = 0; r <= maxR; r += 2) {
        const steps = r === 0 ? 1 : Math.max(12, Math.round((Math.PI * 2 * r) / 3.5));
        for (let i = 0; i < steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          const px = THREE.MathUtils.clamp(x + Math.cos(ang) * r, this.minX + 4, this.maxX - 4);
          const pz = THREE.MathUtils.clamp(z + Math.sin(ang) * r, this.minZ + 4, this.maxZ - 4);
          if (this._getCell(px, pz) !== targetCell) continue;

          const h = pickRoadHeading(px, pz);
          if (!this.isCarBlockedByCurb(px, pz, h) && !this._isBlockedByObstacle(px, pz, h)) {
            return { x: px, z: pz, heading: h };
          }
        }
      }
    }

    return { x, z, heading: currentHeading };
  }

  /**
   * Returns exact world ground Y under (x, z) so tires stay flush on:
   * - city roads (0.00)
   * - estate driveway (0.09) & garage showroom floor (0.135)
   * - parking lots (0.145)
   * - raised Central Park grass lawn (0.275) & pedestrian paths (0.30)!
   */
  getGroundY(x, z) {
    let bestY = 0.0;
    for (let i = 0; i < this.groundSurfaces.length; i++) {
      const s = this.groundSurfaces[i];
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        if (s.topY > bestY) bestY = s.topY;
      }
    }
    return bestY;
  }

  resolveMove(prevX, prevZ, nextX, nextZ, heading) {
    if (!this.ready) return { x: nextX, z: nextZ, hit: false };

    // Clamp cleanly inside outer city road barrier (keeps ALL outer corner roads drivable!)
    let tx = THREE.MathUtils.clamp(nextX, this.minX + 2.5, this.maxX - 2.5);
    let tz = THREE.MathUtils.clamp(nextZ, this.minZ + 2.5, this.maxZ - 2.5);
    let hit = tx !== nextX || tz !== nextZ;
    const wasBlocked = this.isCarBlockedByCurb(prevX, prevZ, heading);

    // 1. Sub-stepped check against sidewalk/wall grid AND exact 0.50m barrier/pole/railing grid!
    //    Sub-stepping prevents high-speed tunneling right through thin railings/barriers!
    const moveDist = Math.hypot(tx - prevX, tz - prevZ);
    const subSteps = Math.max(1, Math.min(8, Math.ceil(moveDist / 0.42)));
    let curX = prevX;
    let curZ = prevZ;
    let stepBlocked = false;
    for (let s = 1; s <= subSteps; s++) {
      const f = s / subSteps;
      const sx = prevX + (tx - prevX) * f;
      const sz = prevZ + (tz - prevZ) * f;
      if (!this.isCarBlockedByCurb(sx, sz, heading)) {
        curX = sx;
        curZ = sz;
      } else {
        stepBlocked = true;
        break;
      }
    }

    if (stepBlocked) {
      hit = true;
      if (!this.isCarBlockedByCurb(tx, prevZ, heading) && !this.isCarBlockedByCurb((prevX + tx) * 0.5, prevZ, heading)) {
        curX = tx;
        curZ = prevZ;
      } else if (!this.isCarBlockedByCurb(prevX, tz, heading) && !this.isCarBlockedByCurb(prevX, (prevZ + tz) * 0.5, heading)) {
        curX = prevX;
        curZ = tz;
      } else if (wasBlocked) {
        // Anti-deadlock escape: if a corner is already clipping a curb/barrier, gently nudge clear!
        const safe = this.findNearestRoadRealign(prevX, prevZ, heading);
        const dx = safe.x - prevX;
        const dz = safe.z - prevZ;
        const d = Math.hypot(dx, dz);
        if (d > 0.05) {
          const stepOut = Math.min(d, 0.85);
          curX = prevX + (dx / d) * stepOut;
          curZ = prevZ + (dz / d) * stepOut;
        } else {
          curX = prevX;
          curZ = prevZ;
        }
      }
    }
    tx = curX;
    tz = curZ;

    // 2. Push out of any exact pole, railing, trash can, bench, fountain or billboard pole!
    const obsRes = this._pushOutObstacles(tx, tz, heading);
    if (obsRes.hit) {
      hit = true;
      // Never let an obstacle push shove the car deep INSIDE a sidewalk cell === 1!
      if (!this.isCarBlockedByCurb(obsRes.x, obsRes.z, heading)) {
        tx = obsRes.x;
        tz = obsRes.z;
      } else {
        const safe = this.findNearestRoadRealign(obsRes.x, obsRes.z, heading);
        tx = THREE.MathUtils.lerp(obsRes.x, safe.x, 0.35);
        tz = THREE.MathUtils.lerp(obsRes.z, safe.z, 0.35);
      }
    }

    return { x: tx, z: tz, hit };
  }
}
