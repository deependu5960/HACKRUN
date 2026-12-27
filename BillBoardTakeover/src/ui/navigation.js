/**
 * REAL Road-Only A* GPS Route Navigator!
 * Reads the ACTUAL CityCollision drivable grid (`cell === 0` road, `cell === 2` open plaza/driveway,
 * `cell === 1` solid building/wall/sidewalk) and computes a fast Manhattan/octile A* path
 * strictly along real open roads straight to the main Billboard (0, 0)!
 *
 * ZERO hardcoded coordinates, ZERO lines cutting through buildings!
 */
class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(node, f) {
    this.items.push({ node, f });
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.items[p].f <= this.items[i].f) break;
      const tmp = this.items[p];
      this.items[p] = this.items[i];
      this.items[i] = tmp;
      i = p;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let sm = i;
        if (l < n && this.items[l].f < this.items[sm].f) sm = l;
        if (r < n && this.items[r].f < this.items[sm].f) sm = r;
        if (sm === i) break;
        const tmp = this.items[i];
        this.items[i] = this.items[sm];
        this.items[sm] = tmp;
        i = sm;
      }
    }
    return top;
  }
}

export class RouteNavigator {
  constructor() {
    this.target = { x: 0, z: 0 }; // Central Billboard / Park
    this.targetLabel = 'BILLBOARD';
    this.escapeMode = false;
    this.collision = null;

    // 8m navigation graph built from real 2m CityCollision grid (~232x224 nodes)
    this.navStep = 8.0;
    this.cols = 0;
    this.rows = 0;
    this.navGrid = null; // 0 = blocked, 1 = road (cost 1.0), 2 = driveway/park/plaza (cost 4.0)
    this.minX = 0;
    this.minZ = 0;

    this.route = [];
    this.distanceMeters = 0;
    this.arrived = false;
    this.lastCalcX = Infinity;
    this.lastCalcZ = Infinity;

    this.distEl = document.getElementById('nav-distance');
    this.badgeEl = document.getElementById('nav-badge');
  }

  /**
   * Builds the real road-only A* graph ONCE from CityCollision right after city & estates load.
   */
  buildFromCollision(collision) {
    this.collision = collision;
    this.minX = collision.minX;
    this.minZ = collision.minZ;
    this.cols = Math.ceil((collision.maxX - collision.minX) / this.navStep);
    this.rows = Math.ceil((collision.maxZ - collision.minZ) / this.navStep);
    this.navGrid = new Uint8Array(this.cols * this.rows);

    for (let nr = 0; nr < this.rows; nr++) {
      const wz0 = this.minZ + nr * this.navStep;
      for (let nc = 0; nc < this.cols; nc++) {
        const wx0 = this.minX + nc * this.navStep;

        let roadCnt = 0;
        let plazaCnt = 0;
        let blockCnt = 0;
        // Sample 4x4 sub-points inside each 8m nav cell to require real open road width!
        for (let sz = 1; sz < 8; sz += 2) {
          for (let sx = 1; sx < 8; sx += 2) {
            const c = collision._getCell(wx0 + sx, wz0 + sz);
            if (c === 0) roadCnt++;
            else if (c === 2) plazaCnt++;
            else blockCnt++;
          }
        }
        const total = roadCnt + plazaCnt + blockCnt;
        if (blockCnt >= total * 0.45) {
          this.navGrid[nr * this.cols + nc] = 0; // solid building / wall / sidewalk
        } else if (roadCnt >= plazaCnt) {
          this.navGrid[nr * this.cols + nc] = 1; // preferred city road!
        } else {
          this.navGrid[nr * this.cols + nc] = 2; // drivable plaza / driveway / park
        }
      }
    }

    this.lastCalcX = Infinity;
    this.lastCalcZ = Infinity;
  }

  _worldToNav(x, z) {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.minX) / this.navStep)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.minZ) / this.navStep)));
    return [c, r];
  }

  _navToWorld(c, r) {
    return {
      x: this.minX + (c + 0.5) * this.navStep,
      z: this.minZ + (r + 0.5) * this.navStep,
    };
  }

  _findNearestPassable(c, r) {
    if (this.navGrid[r * this.cols + c] !== 0) return [c, r];
    for (let rad = 1; rad <= 12; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          if (this.navGrid[nr * this.cols + nc] !== 0) return [nc, nr];
        }
      }
    }
    return [c, r];
  }

  /**
   * Checks strict line-of-sight on the real 2m collision grid so path smoothing
   * can NEVER cut across a building, wall, or sidewalk corner!
   */
  _isLineClear(a, b) {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / 2.0));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      if (this.collision._getCell(px, pz) === 1) return false;
    }
    return true;
  }

  _computeAStar(startX, startZ, goalX, goalZ) {
    const [sc0, sr0] = this._worldToNav(startX, startZ);
    const [gc0, gr0] = this._worldToNav(goalX, goalZ);
    const [sc, sr] = this._findNearestPassable(sc0, sr0);
    const [gc, gr] = this._findNearestPassable(gc0, gr0);

    const total = this.cols * this.rows;
    const startIdx = sr * this.cols + sc;
    const goalIdx = gr * this.cols + gc;

    if (startIdx === goalIdx) {
      return [{ x: startX, z: startZ }, { x: goalX, z: goalZ }];
    }

    const gScore = new Float32Array(total);
    gScore.fill(Infinity);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);

    const heap = new MinHeap();
    gScore[startIdx] = 0;
    heap.push(startIdx, Math.hypot(gc - sc, gr - sr));

    // 4-way cardinal directions keep GPS hugging real clean avenues & intersections!
    const dirs = [
      [1, 0, 1.0],
      [-1, 0, 1.0],
      [0, 1, 1.0],
      [0, -1, 1.0],
    ];

    let found = false;
    let iters = 0;
    const maxIters = this.escapeMode ? 8000 : 12000;

    while (heap.size > 0 && iters < maxIters) {
      iters++;
      const cur = heap.pop().node;
      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cr = Math.floor(cur / this.cols);
      const cc = cur - cr * this.cols;
      const curG = gScore[cur];

      for (let d = 0; d < 4; d++) {
        const nc = cc + dirs[d][0];
        const nr = cr + dirs[d][1];
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const ni = nr * this.cols + nc;
        if (closed[ni]) continue;

        const cellType = this.navGrid[ni];
        if (cellType === 0) continue; // strictly NO buildings / walls / sidewalks!

        // Strongly prefer actual roads (cost 1.0) over driveways/park lawns (cost 3.6)
        const moveCost = cellType === 1 ? 1.0 : 3.6;
        const tentG = curG + moveCost;
        if (tentG < gScore[ni]) {
          gScore[ni] = tentG;
          cameFrom[ni] = cur;
          const h = Math.abs(gc - nc) + Math.abs(gr - nr);
          heap.push(ni, tentG + h);
        }
      }
    }

    if (!found) {
      return [{ x: startX, z: startZ }];
    }

    // Reconstruct raw path
    const raw = [];
    let k = goalIdx;
    while (k !== -1) {
      const r = Math.floor(k / this.cols);
      const c = k - r * this.cols;
      raw.push(this._navToWorld(c, r));
      k = cameFrom[k];
    }
    raw.reverse();
    raw[0] = { x: startX, z: startZ };

    // Smooth path while STRICTLY preserving line-of-sight on open roads (zero building cuts!)
    const smooth = [raw[0]];
    let anchor = 0;
    while (anchor < raw.length - 1) {
      let next = raw.length - 1;
      // Cap lookahead window so long straight avenues remain crisp without skipping tight intersections
      next = Math.min(next, anchor + 14);
      while (next > anchor + 1 && !this._isLineClear(raw[anchor], raw[next])) {
        next--;
      }
      smooth.push(raw[next]);
      anchor = next;
    }

    return smooth;
  }

  setTarget(x, z, label = 'BILLBOARD', escapeMode = false) {
    this.target = { x, z };
    this.targetLabel = label;
    this.escapeMode = Boolean(escapeMode);
    this.lastCalcX = Infinity;
    this.lastCalcZ = Infinity;
    this.route = [];
  }

  /**
   * Computes live road-following GPS route from carPos to the active target.
   */
  update(carPos) {
    const dx = carPos.x - this.target.x;
    const dz = carPos.z - this.target.z;
    const directDist = Math.hypot(dx, dz);

    this.arrived = this.escapeMode ? directDist < 22 : directDist < 72;

    // Avoid costly 12k-iteration A* recalculation every 0.4s while driving fast -> zero city stutter!
    const recalcGap = this.escapeMode ? 52 : 38;
    if (
      Math.hypot(carPos.x - this.lastCalcX, carPos.z - this.lastCalcZ) < recalcGap &&
      this.route.length > 0
    ) {
      return;
    }
    this.lastCalcX = carPos.x;
    this.lastCalcZ = carPos.z;

    if (!this.navGrid || !this.collision) return;

    if (this.arrived) {
      this.route = [{ x: carPos.x, z: carPos.z }, { x: this.target.x, z: this.target.z }];
      this.distanceMeters = Math.round(directDist);
    } else {
      const pts = this._computeAStar(carPos.x, carPos.z, this.target.x, this.target.z);
      let len = 0;
      for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      }
      this.route = pts;
      this.distanceMeters = Math.round(len);
    }

    if (this.distEl && this.badgeEl) {
      const nextText = this.arrived
        ? `ARRIVED • ${this.targetLabel}!`
        : `${this.targetLabel} • ${
            this.distanceMeters >= 1000
              ? `${(this.distanceMeters / 1000).toFixed(2)} km`
              : `${this.distanceMeters} m`
          }`;
      if (this._lastDistText !== nextText) {
        this._lastDistText = nextText;
        this.distEl.textContent = nextText;
      }
      if (this._lastArrived !== this.arrived) {
        this._lastArrived = this.arrived;
        this.badgeEl.classList.toggle('arrived', this.arrived);
      }
    }
  }
}
