import { TARGET_SSID } from './hackState.js';

/**
 * Glassy Right-Side Wi-Fi Adapter Panel (toggled via `Ctrl+A`).
 * Styled after the user's frosted dark-glass mockup, positioned cleanly
 * between the top-right Settings icon and bottom-right Speedometer.
 *
 * Syncs two-way with `HackState`, so connecting here immediately updates
 * the in-car terminal (`nmcli` / `ip a`) and vice-versa!
 */
export class WifiRadar {
  constructor(hackState, onOpenChange = () => {}) {
    this.state = hackState;
    this.onOpenChange = onOpenChange;
    this.open = false;
    this.expandedSsid = null;
    this.errorMsg = '';
    this.showPass = false;

    this.el = document.createElement('div');
    this.el.id = 'wifi-radar-panel';
    this.el.className = 'wifi-glass hidden';
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(this.el);

    this.unsubscribe = this.state.subscribe(() => {
      if (this.open) this.render();
    });
  }

  toggle() {
    this.setOpen(!this.open);
  }

  setOpen(open) {
    this.open = Boolean(open);
    this.el.classList.toggle('hidden', !this.open);
    if (this.open) {
      this.errorMsg = '';
      this.render();
    }
    this.onOpenChange(this.open);
  }

  _barsSvg(signal, active = false) {
    const level = signal >= 80 ? 4 : signal >= 60 ? 3 : signal >= 40 ? 2 : 1;
    const col = active ? '#38bdf8' : '#e2e8f0';
    const dim = 'rgba(255,255,255,0.22)';
    return `
      <svg viewBox="0 0 20 16" width="18" height="14" aria-hidden="true">
        <rect x="1"  y="11" width="3" height="4"  rx="0.8" fill="${level >= 1 ? col : dim}" />
        <rect x="6"  y="8"  width="3" height="7"  rx="0.8" fill="${level >= 2 ? col : dim}" />
        <rect x="11" y="4"  width="3" height="11" rx="0.8" fill="${level >= 3 ? col : dim}" />
        <rect x="16" y="1"  width="3" height="14" rx="0.8" fill="${level >= 4 ? col : dim}" />
      </svg>`;
  }

  _wifiIconSvg(active = false) {
    const col = active ? '#38bdf8' : '#f1f5f9';
    return `
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round">
        <path d="M2 8.8a15 15 0 0 1 20 0" />
        <path d="M5.5 12.6a10 10 0 0 1 13 0" />
        <path d="M9 16.4a5 5 0 0 1 6 0" />
        <circle cx="12" cy="19.8" r="1.2" fill="${col}" stroke="none" />
      </svg>`;
  }

  render() {
    const s = this.state;
    const networks = s.getNearbyNetworks();
    const activeNet = networks.find((n) => n.ssid === s.connectedSsid);

    const statusHtml = s.wifiConnected
      ? `
        <div class="wifi-status-card connected">
          <div class="wifi-status-left">
            <span class="wifi-status-ico active">${this._wifiIconSvg(true)}</span>
            <div>
              <div class="wifi-status-title">Connected</div>
              <div class="wifi-status-sub">${s.connectedSsid} &bull; ${s.ipAddress || ''}</div>
            </div>
          </div>
          <div class="wifi-status-right">
            ${this._barsSvg(activeNet ? activeNet.signal : 75, true)}
            <button class="wifi-disc-btn" data-action="disconnect" title="Disconnect">×</button>
          </div>
        </div>`
      : `
        <div class="wifi-status-card">
          <div class="wifi-status-left">
            <span class="wifi-status-ico">${this._wifiIconSvg(false)}</span>
            <div>
              <div class="wifi-status-title">Not Connected</div>
              <div class="wifi-status-sub">${networks.length ? `${networks.length} network${networks.length > 1 ? 's' : ''} in range` : 'No access points in range'}</div>
            </div>
          </div>
        </div>`;

    const visibleRows = networks.filter((n) => n.ssid !== s.connectedSsid);
    const rowsHtml = visibleRows.length
      ? visibleRows
          .map((n) => {
            const isExpanded = this.expandedSsid === n.ssid;
            const lockIcon = n.security
              ? `<span class="wifi-lock" title="${n.security}">🔒</span>`
              : `<span class="wifi-lock open"></span>`;
            const pwdBox = isExpanded
              ? `
                <div class="wifi-pass-drawer">
                  <div class="wifi-pass-row">
                    <input
                      type="${this.showPass ? 'text' : 'password'}"
                      class="wifi-pass-input"
                      id="wifi-pass-field"
                      placeholder="Enter security key"
                      autocomplete="off"
                    />
                    <button class="wifi-eye-btn" data-action="toggle-eye" title="Show/Hide">👁</button>
                  </div>
                  ${this.errorMsg ? `<div class="wifi-error">${this.errorMsg}</div>` : ''}
                  <div class="wifi-pass-actions">
                    <button class="wifi-btn-cancel" data-action="cancel">Cancel</button>
                    <button class="wifi-btn-connect" data-action="submit" data-ssid="${n.ssid}">Connect</button>
                  </div>
                </div>`
              : '';
            return `
              <div class="wifi-net-wrap ${isExpanded ? 'expanded' : ''}">
                <button class="wifi-net-row" data-action="pick" data-ssid="${n.ssid}" data-sec="${n.security}">
                  <span class="wifi-net-ico">${this._wifiIconSvg(false)}</span>
                  <span class="wifi-net-name">${n.ssid}</span>
                  <span class="wifi-net-meta">${lockIcon}${this._barsSvg(n.signal, false)}</span>
                </button>
                ${pwdBox}
              </div>`;
          })
          .join('')
      : `<div style="padding:14px 8px;text-align:center;color:#94a3b8;font-size:11.5px;">No Wi-Fi networks detected here. Drive near buildings or landmarks to scan.</div>`;

    this.el.innerHTML = `
      <div class="wifi-header">
        <div class="wifi-header-left">
          <span class="wifi-badge-ico">${this._wifiIconSvg(s.wifiConnected)}</span>
          <span class="wifi-header-title">Wi-Fi</span>
        </div>
        <div class="wifi-header-actions">
          <button class="wifi-ico-btn" data-action="refresh" title="Rescan Nearby Wi-Fi">↻</button>
          <button class="wifi-ico-btn" data-action="close" title="Close (Ctrl+A)">×</button>
        </div>
      </div>

      ${statusHtml}

      <div class="wifi-section-bar">
        <span>Nearby Networks</span>
        <span class="wifi-range-pill ${networks.length ? 'ok' : ''}">${networks.length} AP${networks.length === 1 ? '' : 's'}</span>
      </div>

      <div class="wifi-list">${rowsHtml}</div>

      <div class="wifi-footer-hint">wlan1 &bull; Ctrl+A Toggle &bull; Alt+C Terminal</div>
    `;

    this._bindEvents();
    if (this.expandedSsid) {
      const inp = this.el.querySelector('#wifi-pass-field');
      if (inp) setTimeout(() => inp.focus(), 10);
    }
  }

  _bindEvents() {
    this.el.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.action;
        if (act === 'close') {
          this.setOpen(false);
        } else if (act === 'refresh') {
          this.errorMsg = '';
          this.render();
        } else if (act === 'disconnect') {
          this.state.disconnectWifi();
          this.expandedSsid = null;
          this.errorMsg = '';
          this.render();
        } else if (act === 'pick') {
          const ssid = btn.dataset.ssid;
          const sec = btn.dataset.sec;
          if (!sec) {
            // Open Wi-Fi connects immediately
            this.state.connectWifi(ssid, '');
            this.expandedSsid = null;
            this.errorMsg = '';
            this.render();
          } else {
            this.expandedSsid = this.expandedSsid === ssid ? null : ssid;
            this.errorMsg = '';
            this.render();
          }
        } else if (act === 'cancel') {
          this.expandedSsid = null;
          this.errorMsg = '';
          this.render();
        } else if (act === 'toggle-eye') {
          this.showPass = !this.showPass;
          const inp = this.el.querySelector('#wifi-pass-field');
          if (inp) inp.type = this.showPass ? 'text' : 'password';
        } else if (act === 'submit') {
          this._submitPassword(btn.dataset.ssid);
        }
      });
    });

    const inp = this.el.querySelector('#wifi-pass-field');
    if (inp) {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this._submitPassword(this.expandedSsid);
        } else if (e.key === 'Escape') {
          this.expandedSsid = null;
          this.errorMsg = '';
          this.render();
        }
      });
    }
  }

  _submitPassword(ssid) {
    const inp = this.el.querySelector('#wifi-pass-field');
    const pw = inp ? inp.value : '';
    const res = this.state.connectWifi(ssid, pw);
    if (res.ok) {
      this.expandedSsid = null;
      this.errorMsg = '';
      this.showPass = false;
      this.render();
    } else {
      this.errorMsg = ssid === TARGET_SSID
        ? 'Incorrect WPA2 security key.'
        : 'Unable to join this network.';
      this.render();
    }
  }
}
