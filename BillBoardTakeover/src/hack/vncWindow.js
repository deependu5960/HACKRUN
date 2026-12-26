import { CLIENT_IP } from './hackState.js';

/**
 * Interactive NovaStar-TB40 Display VNC Viewer Window inside the Kali Desktop.
 * - Shows a realistic Android LED controller desktop with clickable Browser icon.
 * - Address bar checks whether Tab 1's `python3 -m http.server <port>` is live!
 * - Pressing `F11` (or clicking the [F11] button) pushes the loaded webpage/photo
 *   straight onto the giant 3D City Center OLED Billboard!
 */
export class VncWindow {
  constructor(hackState, billboardScreen, onTakeoverComplete) {
    this.state = hackState;
    this.billboard = billboardScreen;
    this.onTakeoverComplete = onTakeoverComplete;
    this.browserOpen = false;
    this.urlValue = `http://${CLIENT_IP}:8080`;
    this.loadedState = 'home'; // 'home' | 'browser-empty' | 'browser-loaded' | 'browser-err'
    this.errText = '';
    this.el = null;
  }

  renderContent() {
    if (!this.el) return;
    const body = this.el.querySelector('.vnc-screen');
    if (!body) return;

    if (!this.browserOpen) {
      body.innerHTML = `
        <div class="vnc-android-home">
          <div class="vnc-status-bar">
            <span>NovaStar-TB40 &bull; Display Controller</span>
            <span>1920×1080 &bull; Eth: 192.168.1.50</span>
          </div>
          <div class="vnc-home-grid">
            <button class="vnc-app-tile" data-vnc="open-browser">
              <div class="vnc-app-icon browser">🌐</div>
              <span>Browser</span>
            </button>
            <div class="vnc-app-tile muted">
              <div class="vnc-app-icon">📺</div>
              <span>HDMI In</span>
            </div>
            <div class="vnc-app-tile muted">
              <div class="vnc-app-icon">⚙</div>
              <span>NovaLCT</span>
            </div>
          </div>
          <div class="vnc-home-hint">Click <b>Browser</b> to open your hosted site URL</div>
        </div>
      `;
      body.querySelector('[data-vnc="open-browser"]').addEventListener('click', () => {
        this.browserOpen = true;
        this.urlValue = `http://${CLIENT_IP}:${this.state.httpServer.port || 8080}`;
        this.loadedState = 'browser-empty';
        this.renderContent();
      });
      return;
    }

    let viewportHtml = '';
    if (this.loadedState === 'browser-loaded') {
      viewportHtml = `
        <div class="vnc-web-preview">
          <img src="${this.state.siteImageUrl}" alt="Hacked Site Preview" />
          <div class="vnc-f11-banner">
            <span>Live preview loaded from <code>${this.urlValue}</code></span>
            <button class="vnc-f11-btn" data-vnc="f11">F11 • PUSH TO BILLBOARD</button>
          </div>
        </div>
      `;
    } else if (this.loadedState === 'browser-err') {
      viewportHtml = `
        <div class="vnc-web-err">
          <div class="err-code">ERR_CONNECTION_REFUSED</div>
          <p>${this.errText}</p>
        </div>
      `;
    } else {
      viewportHtml = `
        <div class="vnc-web-empty">
          <div class="vnc-web-logo">NovaBrowser</div>
          <p>Enter your local HTTP server URL above and press <b>Enter</b></p>
          <small>Example: <code>http://${CLIENT_IP}:${this.state.httpServer.port || 8080}</code></small>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="vnc-browser">
        <div class="vnc-toolbar">
          <button class="vnc-tb-btn" data-vnc="home" title="Home">⌂</button>
          <input id="vnc-url-input" type="text" value="${this.urlValue}" spellcheck="false" autocomplete="off" />
          <button class="vnc-tb-go" data-vnc="go">Go</button>
          <button class="vnc-tb-f11" data-vnc="f11" title="Fullscreen onto City Billboard (F11)">F11</button>
        </div>
        <div class="vnc-viewport">${viewportHtml}</div>
      </div>
    `;

    const urlInp = body.querySelector('#vnc-url-input');
    const goLoad = () => this.navigate(urlInp ? urlInp.value : this.urlValue);

    urlInp?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        goLoad();
      } else if (e.key === 'F11') {
        e.preventDefault();
        this.pushToBillboard();
      }
    });
    body.querySelector('[data-vnc="go"]')?.addEventListener('click', goLoad);
    body.querySelector('[data-vnc="home"]')?.addEventListener('click', () => {
      this.browserOpen = false;
      this.renderContent();
    });
    body.querySelectorAll('[data-vnc="f11"]').forEach((b) =>
      b.addEventListener('click', () => this.pushToBillboard())
    );
    if (this.loadedState === 'browser-empty') {
      setTimeout(() => urlInp?.focus(), 20);
    }
  }

  navigate(rawUrl) {
    this.urlValue = rawUrl.trim();
    const m = this.urlValue.match(/^https?:\/\/([0-9.]+)(?::(\d+))?/i);
    if (!m) {
      this.loadedState = 'browser-err';
      this.errText = `Invalid URL: ${this.urlValue}`;
      this.renderContent();
      return;
    }
    const host = m[1];
    const port = Number(m[2] || 80);

    if (host !== CLIENT_IP && host !== '127.0.0.1' && host !== 'localhost') {
      this.loadedState = 'browser-err';
      this.errText = `Host ${host} is unreachable on local subnet 192.168.1.0/24.`;
      this.renderContent();
      return;
    }

    if (!this.state.httpServer.running) {
      this.loadedState = 'browser-err';
      this.errText = `No web server listening on ${CLIENT_IP}:${port}. Start python3 -m http.server ${port} in a Terminal tab first!`;
      this.renderContent();
      return;
    }

    if (this.state.httpServer.port !== port) {
      this.loadedState = 'browser-err';
      this.errText = `Connection refused on port ${port} (server is running on port ${this.state.httpServer.port}).`;
      this.renderContent();
      return;
    }

    // Success! Emit realistic HTTP GET logs back into Terminal Tab 1!
    this.state.vncBrowserUrl = this.urlValue;
    this.state.logHttpRequest('/index.html');
    setTimeout(() => this.state.logHttpRequest(`/${this.state.siteImageName}`), 180);
    this.loadedState = 'browser-loaded';
    this.renderContent();
  }

  pushToBillboard() {
    if (this.loadedState !== 'browser-loaded') return;
    if (this.billboard) {
      this.billboard.setImageUrl(this.state.siteImageUrl);
    }
    this.state.completeBillboardTakeover();
    if (typeof this.onTakeoverComplete === 'function') {
      this.onTakeoverComplete(this.state);
    }
  }
}
