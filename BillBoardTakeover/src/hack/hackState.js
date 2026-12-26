/**
 * Single Shared State Machine for the entire Billboard Hack ethical CTF mission.
 * BOTH the `Ctrl+A` Wi-Fi Panel AND the `Alt+C` Kali Terminal / NetworkManager
 * read/write here, with real geo-anchored Access Points & distance attenuation!
 */

export const BILLBOARD_POS = { x: 0, z: 0 };
export const BILLBOARD_RANGE_M = 82;
export const TARGET_SSID = 'NovaStar_AP_402';
export const TARGET_WIFI_PASS = 'novastar';
export const TARGET_IP = '192.168.1.50';
export const CLIENT_IP = '192.168.1.105';
export const GATEWAY_IP = '192.168.1.1';
export const VNC_PORT = 5900;
export const VNC_PASS = 'Led@9900';

/**
 * Real geo-anchored city Access Points placed at actual Metropolis world coordinates.
 * Every AP has a real physical `(x, z)` transmitter location and finite `range` (meters).
 * - Start Estate G1 (-265, 510): Garage APs disappear once you drive away!
 * - City Buildings & Roads: Office / Corporate / Cafe APs fade in & out as you pass them!
 * - Central Billboard Plaza (0, 0): ONLY `NovaStar_AP_402` is in range (zero overlap)!
 */
export const CITY_ACCESS_POINTS = [
  // ── Target Billboard Controller (Central Park / Plaza: 0, 0) ────────────
  {
    ssid: TARGET_SSID,
    bssid: 'A4:2B:8C:11:9E:04',
    x: 0,
    z: 0,
    range: BILLBOARD_RANGE_M,
    chan: 6,
    rate: '130 Mbit',
    security: 'WPA2',
    isTarget: true,
    subnet: '192.168.1.0/24',
    gateway: GATEWAY_IP,
    clientIp: CLIENT_IP,
  },

  // ── G1 Start Estate / Home Garage (-265, 510) ───────────────────────────
  { ssid: 'IOGs-Garage-5G', bssid: 'C8:3A:35:22:10:8F', x: -265, z: 518, range: 74, chan: 36, rate: '867 Mbit', security: 'WPA2' },
  { ssid: 'IOGs-Estate-Guest', bssid: 'C8:3A:35:22:10:90', x: -256, z: 506, range: 64, chan: 11, rate: '144 Mbit', security: '' },
  { ssid: 'Workshop-IoT-2.4G', bssid: '28:6C:07:B2:91:3A', x: -278, z: 514, range: 54, chan: 1, rate: '72 Mbit', security: 'WPA2' },

  // ── South-West Commercial Block ─────────────────────────────────────────
  { ssid: 'ApexFin-Corp-5G', bssid: '94:10:3E:8A:04:C1', x: -265, z: 332, range: 86, chan: 44, rate: '540 Mbit', security: 'WPA2-Ent' },
  { ssid: 'KavaBrew-Guest', bssid: '5C:A6:E6:71:40:12', x: -248, z: 312, range: 72, chan: 6, rate: '130 Mbit', security: '' },

  // ── West Midtown Corporate Towers ───────────────────────────────────────
  { ssid: 'NexusTech-Staff', bssid: 'D8:07:B6:49:1F:E2', x: -265, z: 168, range: 82, chan: 149, rate: '867 Mbit', security: 'WPA2' },
  { ssid: 'Meridian-Lobby', bssid: '00:1A:2B:6C:88:11', x: -222, z: 185, range: 78, chan: 11, rate: '270 Mbit', security: '' },

  // ── South Avenue Plaza ──────────────────────────────────────────────────
  { ssid: 'Vanguard-Legal-5G', bssid: '3C:84:6A:52:09:B4', x: -128, z: 268, range: 82, chan: 40, rate: '405 Mbit', security: 'WPA2' },
  { ssid: 'Hotel-Noir-Guests', bssid: '74:DA:38:C4:12:67', x: -96, z: 252, range: 78, chan: 1, rate: '195 Mbit', security: '' },

  // ── South Boulevard (stays clear of Central Billboard 0,0!) ─────────────
  { ssid: 'MetroBank-Secure', bssid: 'B0:48:7A:91:33:E8', x: 0, z: 235, range: 85, chan: 36, rate: '540 Mbit', security: 'WPA2-Ent' },
  { ssid: 'PulseGym-Free', bssid: 'E4:F0:42:19:AB:20', x: 26, z: 218, range: 68, chan: 11, rate: '130 Mbit', security: '' },

  // ── East Midtown District ───────────────────────────────────────────────
  { ssid: 'Helios-Studios-5G', bssid: '60:38:E0:74:5D:9C', x: 238, z: 162, range: 86, chan: 149, rate: '867 Mbit', security: 'WPA2' },
  { ssid: 'Redline-Media', bssid: '18:D6:C7:30:F1:04', x: 252, z: 120, range: 74, chan: 6, rate: '270 Mbit', security: 'WPA2' },

  // ── East Avenue Tech Row ────────────────────────────────────────────────
  { ssid: 'Vertex-DataCenter', bssid: '00:25:9C:88:4A:D1', x: 258, z: -78, range: 84, chan: 44, rate: '867 Mbit', security: 'WPA2-Ent' },
  { ssid: 'Solis-Cowork-Guest', bssid: 'A0:63:91:44:2E:7B', x: 224, z: -102, range: 76, chan: 1, rate: '195 Mbit', security: '' },

  // ── North-West District ─────────────────────────────────────────────────
  { ssid: 'Aegis-Sec-Lab', bssid: 'F4:F2:6D:9A:11:C3', x: -238, z: -206, range: 84, chan: 36, rate: '867 Mbit', security: 'WPA3' },
  { ssid: 'CloudNine-Cafe', bssid: '50:C7:BF:27:8E:55', x: -205, z: -230, range: 72, chan: 11, rate: '130 Mbit', security: '' },

  // ── North Avenue ────────────────────────────────────────────────────────
  { ssid: 'Skyline-Condos-5G', bssid: 'AC:84:C6:05:72:9D', x: -16, z: -238, range: 82, chan: 153, rate: '540 Mbit', security: 'WPA2' },
  { ssid: 'Civic-Metro-WiFi', bssid: '2C:B0:5D:E1:66:0A', x: 24, z: -222, range: 76, chan: 6, rate: '144 Mbit', security: '' },

  // ── North-East Corporate Row ────────────────────────────────────────────
  { ssid: 'Obsidian-Labs-5G', bssid: '8C:3B:AD:12:4C:71', x: 248, z: -304, range: 84, chan: 40, rate: '867 Mbit', security: 'WPA2' },
  { ssid: 'NorthGate-Lounge', bssid: '40:16:7E:B8:03:2F', x: 230, z: -332, range: 72, chan: 1, rate: '195 Mbit', security: '' },

  // ── G2 North Estate (265, -510) ─────────────────────────────────────────
  { ssid: 'NorthEstate-Mesh-5G', bssid: 'D0:17:C2:61:A9:08', x: 265, z: -510, range: 74, chan: 36, rate: '867 Mbit', security: 'WPA2' },
  { ssid: 'NorthGarage-IoT', bssid: '28:6C:07:D4:55:19', x: 256, z: -498, range: 54, chan: 11, rate: '72 Mbit', security: 'WPA2' },
];

export class HackState {
  constructor() {
    this.carPos = { x: -265, z: 522 };
    this.carDistance = Math.hypot(-265, 522);
    this.lastScanSig = '';

    this.wifiEnabled = true;
    this.wifiConnected = false;
    this.connectedSsid = null;
    this.connectedAp = null;
    this.ipAddress = null;
    this.wifiScanned = false;

    this.subnetScanned = false;
    this.hostsDiscovered = [];

    this.hydraLockoutUntil = 0;
    this.hydraCracked = false;

    this.httpServer = {
      running: false,
      port: 8080,
      dir: '/home/kali/hacked_site',
      logCallback: null,
    };

    this.vncPassFiles = new Map();
    this.vncConnected = false;
    this.vncBrowserUrl = '';
    this.vncFullscreen = false;

    this.siteImageUrl = '../textures/city_is_hacked.jpg';
    this.siteImageName = 'city_is_hacked.jpg';
    this.siteTitle = 'CITY IS HACKED';

    this.hackCompleted = false;
    this.hackStartTime = null;
    this.hackFinishSec = null;

    this.listeners = new Set();
    this.eventListeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  _notify() {
    for (const fn of this.listeners) fn(this);
  }

  _emit(step, payload = {}) {
    for (const fn of this.eventListeners) fn({ step, payload, timestamp: Date.now() });
  }

  _signalForAp(ap, dist) {
    if (dist > ap.range) return 0;
    // Realistic free-space path-loss curve: strong close up, drops sharply near edge
    const norm = Math.max(0, Math.min(1, 1 - dist / ap.range));
    const pct = Math.round(18 + Math.pow(norm, 0.72) * 80);
    return Math.min(98, pct);
  }

  _dbmForPct(pct) {
    // Realistic RSSI mapping: 98% ≈ -34 dBm, 20% ≈ -86 dBm
    return Math.round(-92 + (pct / 100) * 60);
  }

  updateCarPosition(carPos) {
    this.carPos = { x: carPos.x, z: carPos.z };
    const dist = Math.hypot(carPos.x - BILLBOARD_POS.x, carPos.z - BILLBOARD_POS.z);
    this.carDistance = dist;

    // Drop ANY active Wi-Fi connection realistically when driving out of its AP's range!
    if (this.wifiConnected && this.connectedAp) {
      const apDist = Math.hypot(carPos.x - this.connectedAp.x, carPos.z - this.connectedAp.z);
      if (apDist > this.connectedAp.range + 15) {
        this.disconnectWifi('Signal lost — out of range');
        return;
      }
    }

    // Notify UI whenever visible AP set changes or signal bar shifts
    const nearby = this.getNearbyNetworks();
    const sig = nearby.map((n) => `${n.ssid}:${Math.round(n.signal / 8)}`).join('|');
    if (sig !== this.lastScanSig) {
      this.lastScanSig = sig;
      this._notify();
    }
  }

  isBillboardInRange() {
    return this.carDistance <= BILLBOARD_RANGE_M;
  }

  getBillboardSignal() {
    if (!this.isBillboardInRange()) return 0;
    const ap = CITY_ACCESS_POINTS[0];
    return this._signalForAp(ap, this.carDistance);
  }

  getNearbyNetworks() {
    const list = [];
    for (const ap of CITY_ACCESS_POINTS) {
      const dist = Math.hypot(this.carPos.x - ap.x, this.carPos.z - ap.z);
      const signal = this._signalForAp(ap, dist);
      if (signal <= 0) continue;
      list.push({
        ...ap,
        dist: Math.round(dist),
        signal,
        dbm: this._dbmForPct(signal),
        isTarget: Boolean(ap.isTarget),
      });
    }
    list.sort((a, b) => b.signal - a.signal);
    return list;
  }

  connectWifi(ssid, password = '') {
    const net = this.getNearbyNetworks().find((n) => n.ssid === ssid);
    if (!net) {
      return { ok: false, error: `Error: No network with SSID '${ssid}' found in range.` };
    }

    if (net.isTarget) {
      if (password !== TARGET_WIFI_PASS) {
        return {
          ok: false,
          error: `Error: Connection activation failed: Secrets were required, or invalid WPA2 key.`,
        };
      }
      this.wifiConnected = true;
      this.connectedSsid = TARGET_SSID;
      this.connectedAp = net;
      this.ipAddress = CLIENT_IP;
      this.wifiScanned = true;
      if (!this.hackStartTime) this.hackStartTime = performance.now();
      this._emit('wifi_connected', { ssid: TARGET_SSID, ip: CLIENT_IP });
      this._notify();
      return {
        ok: true,
        ip: CLIENT_IP,
        gateway: GATEWAY_IP,
        subnet: '192.168.1.0/24',
      };
    }

    // Open guest / café / lobby networks let you join with realistic isolated subnets!
    if (!net.security) {
      const octet = 20 + (net.ssid.length * 7) % 180;
      const ip = `10.12.${octet}.14`;
      const gw = `10.12.${octet}.1`;
      this.wifiConnected = true;
      this.connectedSsid = net.ssid;
      this.connectedAp = net;
      this.ipAddress = ip;
      this._notify();
      return {
        ok: true,
        ip,
        gateway: gw,
        subnet: `10.12.${octet}.0/24`,
        isDecoy: true,
      };
    }

    return {
      ok: false,
      error: `Error: Connection activation failed: invalid ${net.security} credentials for '${ssid}'.`,
    };
  }

  disconnectWifi(reason = '') {
    this.wifiConnected = false;
    this.connectedSsid = null;
    this.connectedAp = null;
    this.ipAddress = null;
    this.vncConnected = false;
    this._emit('wifi_disconnected', { reason });
    this._notify();
  }

  isTargetNetwork() {
    return this.wifiConnected && this.connectedSsid === TARGET_SSID;
  }

  getLockoutRemainingSec() {
    const rem = Math.ceil((this.hydraLockoutUntil - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  }

  triggerHydraLockout(sec = 30) {
    this.hydraLockoutUntil = Date.now() + sec * 1000;
    this._emit('hydra_lockout', { sec });
    this._notify();
  }

  markSubnetScanned() {
    this.subnetScanned = true;
    this.hostsDiscovered = [GATEWAY_IP, TARGET_IP];
    this._emit('subnet_scanned', { hosts: this.hostsDiscovered });
    this._notify();
  }

  markHydraCracked() {
    this.hydraCracked = true;
    this._emit('hydra_cracked', { target: TARGET_IP });
    this._notify();
  }

  startHttpServer(port, dir, logCallback) {
    this.httpServer = {
      running: true,
      port: Number(port) || 8080,
      dir,
      logCallback,
    };
    this._emit('http_server_started', { port: this.httpServer.port, dir });
    this._notify();
  }

  stopHttpServer() {
    this.httpServer.running = false;
    this.httpServer.logCallback = null;
    this._emit('http_server_stopped', {});
    this._notify();
  }

  logHttpRequest(path) {
    if (this.httpServer.running && typeof this.httpServer.logCallback === 'function') {
      const d = new Date();
      const ts = d.toTimeString().slice(0, 8);
      this.httpServer.logCallback(
        `${TARGET_IP} - - [${ts}] "GET ${path} HTTP/1.1" 200 -`
      );
    }
  }

  saveVncPassFile(absPath, password) {
    this.vncPassFiles.set(absPath, password);
    this._emit('vnc_pass_saved', { path: absPath });
    this._notify();
  }

  setSiteImage(url, filename = 'custom_upload.jpg') {
    this.siteImageUrl = url;
    this.siteImageName = filename;
    this._emit('site_image_updated', { filename });
    this._notify();
  }

  completeBillboardTakeover() {
    this.vncFullscreen = true;
    if (!this.hackCompleted) {
      this.hackCompleted = true;
      const elapsed = this.hackStartTime
        ? (performance.now() - this.hackStartTime) / 1000
        : 0;
      this.hackFinishSec = elapsed;
      try {
        const key = 'iogs_best_billboard_hack';
        const prev = parseFloat(localStorage.getItem(key) || '0');
        if (!prev || elapsed < prev) {
          localStorage.setItem(key, elapsed.toFixed(2));
        }
      } catch {}
    }
    this._emit('billboard_hacked', {
      imageName: this.siteImageName,
      finishSec: this.hackFinishSec,
    });
    this._notify();
  }
}
