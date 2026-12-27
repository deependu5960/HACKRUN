import * as THREE from 'three';
import { GARAGE_SPOTS } from '../world/garageManager.js';

/**
 * REAL top-down 3D SATELLITE MINIMAP (bottom-left) + tap/M expandable full-city satellite map!
 * Renders an actual OrthographicCamera overhead photo of the loaded 3D city ONCE during startup
 * (real building rooftops, AC units, roads, orange crosswalks, trees, fountain, parking bay lines!)
 * — zero boxes, zero per-frame GPU cost!
 */
export class MinimapController {
  constructor(collision) {
    this.collision = collision;
    this.expanded = false;
    this.satCanvas = null;
    this.lastDrawTime = 0;

    this.widget = document.getElementById('minimap-widget');
    this.miniCanvas = document.getElementById('minimap-canvas');
    this.miniCtx = this.miniCanvas.getContext('2d');

    this.fullOverlay = document.getElementById('map-overlay');
    this.fullCanvas = document.getElementById('fullmap-canvas');
    this.fullCtx = this.fullCanvas.getContext('2d');
    this.closeBtn = document.getElementById('map-close-btn');

    this._bindEvents();
  }

  _bindEvents() {
    this.widget.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
    this.closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setExpanded(false);
    });
    this.fullOverlay.addEventListener('click', (e) => {
      if (e.target === this.fullOverlay) this.setExpanded(false);
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.toggle();
      if (e.code === 'Escape' && this.expanded) this.setExpanded(false);
    });
  }

  toggle() {
    this.setExpanded(!this.expanded);
  }

  setExpanded(open) {
    this.expanded = Boolean(open);
    this.fullOverlay.classList.toggle('open', this.expanded);
  }

  /**
   * Captures a crisp 1024x1024 TRUE overhead satellite photo directly from the 3D city scene!
   * Temporarily turns off night fog & overlays + uses clean daylight fill so rooftops,
   * streets, crosswalks, trees & parking bay lines read crystal clear like Google Maps!
   */
  bakeSatelliteMap(renderer, scene, cityRoot, hideDuringBake = []) {
    const c = this.collision;
    const size = 768;

    const ortho = new THREE.OrthographicCamera(
      c.minX,
      c.maxX,
      -c.minZ,
      -c.maxZ,
      1,
      900
    );
    ortho.position.set(0, 420, 0);
    ortho.up.set(0, 0, -1); // north (-Z) points UP on the map!
    ortho.lookAt(0, 0, 0);
    ortho.updateProjectionMatrix();

    // Save scene state
    const prevFog = scene.fog;
    const prevBg = scene.background;
    const prevExp = renderer.toneMappingExposure;
    const prevTone = renderer.toneMapping;
    const prevHidden = hideDuringBake.map((obj) => ({ obj, vis: obj ? obj.visible : false }));
    const tileVis = [];
    cityRoot.children.forEach((ch) => {
      if (/^City[_ ]tile/i.test(ch.name || '')) {
        tileVis.push({ ch, vis: ch.visible });
        ch.visible = true; // make sure outer corner tiles appear in satellite photo!
      }
    });

    // Clean bright daylight for sharp readable satellite view (temporarily kill building emissive)
    const satSun = new THREE.DirectionalLight(0xffffff, 2.0);
    satSun.position.set(160, 480, 120);
    const satAmb = new THREE.AmbientLight(0xdce6f2, 1.45);
    scene.add(satSun);
    scene.add(satAmb);

    scene.fog = null;
    scene.background = new THREE.Color(0x28323e);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
    for (const h of prevHidden) {
      if (h.obj) h.obj.visible = false;
    }

    // Render straight into offscreen WebGLRenderTarget
    const rt = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, ortho);
    renderer.setRenderTarget(prevRT);

    // Read pixels into cached 2D canvas (flip Y from WebGL origin)
    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    rt.dispose();

    // Fast linear -> sRGB gamma lookup table so the satellite photo is crisp & bright (not dark linear!)
    const srgbLut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const lin = i / 255;
      const g = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
      srgbLut[i] = Math.min(255, Math.max(0, Math.round(g * 255)));
    }

    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const octx = out.getContext('2d');
    const imgData = octx.createImageData(size, size);
    const dst = imgData.data;
    const rowBytes = size * 4;
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * rowBytes;
      const dstRow = y * rowBytes;
      for (let x = 0; x < rowBytes; x += 4) {
        dst[dstRow + x] = srgbLut[pixels[srcRow + x]];
        dst[dstRow + x + 1] = srgbLut[pixels[srcRow + x + 1]];
        dst[dstRow + x + 2] = srgbLut[pixels[srcRow + x + 2]];
        dst[dstRow + x + 3] = 255;
      }
    }
    octx.putImageData(imgData, 0, 0);

    // Restore night scene immediately
    scene.remove(satSun);
    scene.remove(satAmb);
    scene.fog = prevFog;
    scene.background = prevBg;
    renderer.toneMapping = prevTone;
    renderer.toneMappingExposure = prevExp;
    for (const h of prevHidden) {
      if (h.obj) h.obj.visible = h.vis;
    }
    for (const tv of tileVis) {
      tv.ch.visible = tv.vis;
    }

    // Subtle crisp purple dot marking the central Billboard / Park landmark
    const bx = ((0 - c.minX) / (c.maxX - c.minX)) * size;
    const bz = ((0 - c.minZ) / (c.maxZ - c.minZ)) * size;
    octx.beginPath();
    octx.arc(bx, bz, 8, 0, Math.PI * 2);
    octx.fillStyle = '#a855f7';
    octx.fill();
    octx.lineWidth = 2.5;
    octx.strokeStyle = '#ffffff';
    octx.stroke();

    this.satCanvas = out;
  }

  _worldToMapPx(x, z, mapSize) {
    const c = this.collision;
    return {
      mx: ((x - c.minX) / (c.maxX - c.minX)) * mapSize,
      mz: ((z - c.minZ) / (c.maxZ - c.minZ)) * mapSize,
    };
  }

  _drawPlayerArrow(ctx, x, y, rotRad, size = 8.5) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotRad);
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.2);
    ctx.lineTo(size * 0.8, size * 0.85);
    ctx.lineTo(0, size * 0.42);
    ctx.lineTo(-size * 0.8, size * 0.85);
    ctx.closePath();
    ctx.fillStyle = '#a3e635';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#071018';
    ctx.stroke();
    ctx.restore();
  }

  _drawRouteLine(ctx, route, mapSize, offsetX = 0, offsetY = 0, scale = 1, lineWidth = 4.5) {
    if (!route || route.length < 2) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const trace = () => {
      ctx.beginPath();
      for (let i = 0; i < route.length; i++) {
        const p = this._worldToMapPx(route[i].x, route[i].z, mapSize);
        const sx = (p.mx - offsetX) * scale;
        const sy = (p.mz - offsetY) * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
    };

    // Dark contrast outline
    trace();
    ctx.strokeStyle = 'rgba(6, 12, 20, 0.90)';
    ctx.lineWidth = lineWidth + 3;
    ctx.stroke();

    // Glowing cyan/aqua GPS navigation line (GTA-V / Cyberpunk style!)
    trace();
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    // Animated dashed bright center highlight
    trace();
    ctx.setLineDash([8 / Math.max(0.5, scale), 10 / Math.max(0.5, scale)]);
    ctx.lineDashOffset = -(performance.now() * 0.04);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1.5, lineWidth * 0.45);
    ctx.stroke();

    ctx.restore();
  }

  _drawGaragePins(ctx, mapSize, offsetX = 0, offsetY = 0, scale = 1, labelMode = false) {
    for (const g of GARAGE_SPOTS) {
      const p = this._worldToMapPx(g.x, g.z, mapSize);
      const sx = (p.mx - offsetX) * scale;
      const sy = (p.mz - offsetY) * scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, labelMode ? 9 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = g.id === 'G1' ? '#00e5ff' : '#f59e0b';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#071018';
      ctx.stroke();
      if (labelMode) {
        ctx.fillStyle = '#071018';
        ctx.font = '900 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.id, sx, sy + 0.5);
      }
      ctx.restore();
    }
  }

  _drawPolicePins(ctx, policeList, mapSize, offsetX = 0, offsetY = 0, scale = 1, radius = 5.5) {
    if (!policeList || policeList.length === 0) return;
    const t = performance.now() * 0.014;
    for (const u of policeList) {
      const p = this._worldToMapPx(u.x, u.z, mapSize);
      const sx = (p.mx - offsetX) * scale;
      const sy = (p.mz - offsetY) * scale;
      const red = Math.sin(t + u.phase) > 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 1.55, 0, Math.PI * 2);
      ctx.fillStyle = red ? 'rgba(255, 34, 51, 0.35)' : 'rgba(26, 140, 255, 0.35)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#ff2233' : '#1a8cff';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }
  }

  update(carPos, heading, route = null, policeMarkers = null) {
    const src = this.satCanvas || this.collision.mapCanvas;
    if (!src) return;

    // Throttle 2D canvas blits to ~9 Hz (smooth radar, cuts clipped canvas copy overhead!)
    const now = performance.now();
    if (!this.expanded && now - this.lastDrawTime < 110) return;
    this.lastDrawTime = now;

    const w = this.miniCanvas.width;
    const h = this.miniCanvas.height;
    const ctx = this.miniCtx;
    const mapSize = src.width;

    // 1. Circular rotating satellite minimap (bottom-left)
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f1720';
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.clip();

    const { mx, mz } = this._worldToMapPx(carPos.x, carPos.z, mapSize);
    const zoom = this.satCanvas ? 1.05 : 1.38;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(heading);
    ctx.scale(zoom, zoom);
    ctx.drawImage(src, -mx, -mz);
    // Draw live glowing GPS route straight to Billboard on the circular radar!
    this._drawRouteLine(ctx, route, mapSize, mx, mz, 1, 5.2 / zoom);
    this._drawGaragePins(ctx, mapSize, mx, mz, 1, false);
    this._drawPolicePins(ctx, policeMarkers, mapSize, mx, mz, 1, 5.2 / zoom);
    ctx.restore();

    this._drawPlayerArrow(ctx, w / 2, h / 2, 0, 9);
    ctx.restore();

    // 2. Full-screen expandable satellite city map (north-up)
    if (this.expanded) {
      const fw = this.fullCanvas.width;
      const fh = this.fullCanvas.height;
      const fctx = this.fullCtx;
      fctx.clearRect(0, 0, fw, fh);
      fctx.drawImage(src, 0, 0, fw, fh);

      // Draw full glowing GPS route from car to Billboard on the full 7x7 satellite map!
      const mapScale = fw / mapSize;
      this._drawRouteLine(fctx, route, mapSize, 0, 0, mapScale, 5.0);
      this._drawGaragePins(fctx, mapSize, 0, 0, mapScale, true);
      this._drawPolicePins(fctx, policeMarkers, mapSize, 0, 0, mapScale, 6.2);

      const pp = this._worldToMapPx(carPos.x, carPos.z, fw);
      const pulse = 1 + 0.25 * Math.sin(performance.now() * 0.008);
      fctx.beginPath();
      fctx.arc(pp.mx, pp.mz, 14 * pulse, 0, Math.PI * 2);
      fctx.strokeStyle = 'rgba(163, 230, 53, 0.72)';
      fctx.lineWidth = 2.8;
      fctx.stroke();

      this._drawPlayerArrow(fctx, pp.mx, pp.mz, -heading, 12);
    }
  }
}
