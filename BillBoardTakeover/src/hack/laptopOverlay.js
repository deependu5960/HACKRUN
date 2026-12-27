import { VirtualFS } from './virtualFs.js';
import { VncWindow } from './vncWindow.js';
import { CLIENT_IP, GATEWAY_IP, TARGET_IP, TARGET_SSID, VNC_PASS, VNC_PORT } from './hackState.js';
import {
  ICONS,
  KALI_WALLPAPERS,
} from './kaliIcons.js';
import {
  autocompleteInput,
  splitChain,
  splitPipes,
  parseRedirect,
  applyPipeFilter,
} from './shellEngine.js';
import { executeCommand } from './missionCommands.js';

const APP_WINDOWS = [
  { id: 'term-win', title: 'Terminal', icon: 'terminal' },
  { id: 'files-win', title: 'Files', icon: 'folder' },
  { id: 'editor-win', title: 'Mousepad', icon: 'editor' },
  { id: 'browser-win', title: 'Firefox', icon: 'browser' },
  { id: 'vnc-win', title: 'TigerVNC', icon: 'vnc' },
  { id: 'settings-win', title: 'Settings', icon: 'settings' },
];

/**
 * Full-Screen Kali Linux Xfce 4.18 Desktop Overlay (toggled via `Alt+C` or top-right icon).
 *
 * Includes:
 * - Clean boot (all windows closed initially; opened from desktop or Applications menu)
 * - Authentic Kali Applications Menu, 4 Virtual Workspaces, Live CPU/RAM Sparkline,
 *   clickable NetworkManager Wi-Fi Applet (2-way synced with Ctrl+A radar!), Clock & Tray
 * - Draggable / resizable / maximizable / minimizable Kali-Dark Xfce windows:
 *   1. QTerminal (multi-tab, authentic 2-line Kali Zsh prompt, menu bar, zoom, neofetch)
 *   2. Thunar File Manager (live VirtualFS navigation, sidebar Places, image upload & preview)
 *   3. Mousepad Text Editor (line numbers, Ctrl+S saves directly into VirtualFS)
 *   4. Firefox ESR (local web browser for subnet hosts & hosted site preview)
 *   5. TigerVNC Viewer (disconnected until authenticated; F11 pushes live display to 3D billboard)
 *   6. Appearance & System Settings (wallpaper switcher, terminal font size, interface info)
 */
export class LaptopOverlay {
  constructor(hackState, billboardScreen, onOpenChange = () => {}) {
    this.state = hackState;
    this.billboard = billboardScreen;
    this.onOpenChange = onOpenChange;
    this.fs = new VirtualFS();
    this.open = false;
    this.zTop = 20;

    // Desktop state
    this.activeWorkspace = 1;
    this.wallpaperKey = 'hackrun';
    this.termFontSize = 12.5;
    this.winWorkspace = {
      'term-win': 1,
      'files-win': 1,
      'editor-win': 1,
      'browser-win': 1,
      'vnc-win': 1,
      'settings-win': 1,
    };
    this.winMaxState = new Map();
    this.focusedWinId = null;

    // Terminal state
    this.tabs = [];
    this.activeTabId = null;
    this.tabCounter = 0;

    // Thunar File Manager state
    this.filesPath = '/home/kali/hacked_site';
    this.filesHistory = ['/home/kali/hacked_site'];
    this.filesHistIdx = 0;

    // Mousepad Editor state
    this.editorPath = '/home/kali/README.txt';
    this.editorDirty = false;

    // Firefox ESR state
    this.browserUrl = `http://${CLIENT_IP}:8080`;
    this.browserMode = 'home'; // 'home' | 'loaded' | 'error'
    this.browserErr = '';

    // Tray Wi-Fi applet state
    this.nmExpandedSsid = null;
    this.nmError = '';

    // Live sparkline samples
    this.cpuSamples = Array.from({ length: 22 }, () => 12 + Math.random() * 24);
    this.ramSamples = Array.from({ length: 22 }, () => 22 + Math.random() * 10);

    this.vnc = new VncWindow(this.state, this.billboard, (st) => {
      this._showTakeoverToast(st);
      setTimeout(() => this.setOpen(false), 650);
    });

    this._buildDom();
    this._createTab(true);
    this._renderFiles();
    this._renderEditor();
    this._renderBrowser();
    this._renderSettings();
    this._applyWallpaper(this.wallpaperKey);
    this._syncTopBar();
    this._syncWindowVisibility();

    this.state.subscribe(() => {
      this._syncTopBar();
      if (this.nmPopover && !this.nmPopover.classList.contains('hidden')) {
        this._renderNmMenu();
      }
      if (!this.settingsWin.classList.contains('hidden')) {
        this._renderSettings();
      }
    });

    this._clockTimer = setInterval(() => this._tickSystem(), 1000);
    this._tickSystem();
  }

  _buildDom() {
    this.el = document.createElement('div');
    this.el.id = 'laptop-overlay';
    this.el.className = 'hidden';

    const quickLaunchHtml = `
      <button class="kali-ql-btn" data-launch="terminal" title="Terminal Emulator">${ICONS.terminal}</button>
      <button class="kali-ql-btn" data-launch="files" title="File Manager (Thunar)">${ICONS.folder}</button>
      <button class="kali-ql-btn" data-launch="browser" title="Web Browser (Firefox ESR)">${ICONS.browser}</button>
      <button class="kali-ql-btn" data-launch="editor" title="Text Editor (Mousepad)">${ICONS.editor}</button>
    `;

    const wsBtns = [1, 2, 3, 4]
      .map(
        (n) =>
          `<button class="kali-ws-btn ${n === 1 ? 'active' : ''}" data-ws="${n}" title="Workspace ${n}">${n}</button>`
      )
      .join('');

    this.el.innerHTML = `
      <div class="kali-desktop" id="kali-desktop">
        <!-- Authentic Kali Xfce Top Panel -->
        <div class="kali-topbar" id="kali-topbar">
                <div class="kali-top-left">
                  <button class="kali-apps-btn" id="kali-apps-btn" title="Applications Menu">
                    <span class="kali-dragon-ico">${ICONS.kali}</span>
                    <span>Applications</span>
                  </button>
                  <div class="kali-panel-sep"></div>
                  <div class="kali-ws-group">${wsBtns}</div>
                  <div class="kali-panel-sep"></div>
                  <div class="kali-ql-group">${quickLaunchHtml}</div>
                  <div class="kali-panel-sep"></div>
                  <div class="kali-tasklist" id="kali-tasklist">
                    ${APP_WINDOWS.map(
                      (w) => `
                      <button class="kali-task-btn hidden" data-focus="${w.id}" id="task-${w.id}">
                        <span class="kt-ico">${ICONS[w.icon]}</span>
                        <span>${w.title}</span>
                      </button>`
                    ).join('')}
                  </div>
                </div>

                <div class="kali-top-right">
                  <canvas id="kali-sysmon" width="44" height="18" title="CPU / RAM Load"></canvas>
                  <button class="kali-tray-ip hidden" id="kali-ip-badge" title="Active IP — Click for Network Info"></button>
                  <button class="kali-tray-btn" id="kali-nm-btn" title="NetworkManager Wi-Fi">
                    <span id="kali-wifi-ico">${ICONS.wifiOff}</span>
                  </button>
                  <button class="kali-tray-btn" id="kali-vol-btn" title="Audio Output (82%)">${ICONS.volume}</button>
                  <div class="kali-batt-pill" title="Battery 84% — AC Connected">
                    <span class="kali-batt-ico">${ICONS.battery}</span>
                    <span>84%</span>
                  </div>
                  <span class="kali-clock" id="kali-clock">00:00</span>
                  <button class="kali-power-btn" id="laptop-min-btn" title="Close Laptop — Back to Car (Alt+C)">
                    ${ICONS.power}
                  </button>
                </div>
              </div>

              <!-- Applications Dropdown Menu -->
              <div class="kali-menu hidden" id="kali-apps-menu">
                <div class="km-search-wrap">
                  <input type="text" id="km-search" placeholder="Search applications..." autocomplete="off" spellcheck="false" />
                </div>
                <div class="km-list" id="km-list">
                  <div class="km-cat">Favorites</div>
                  <button class="km-item" data-launch="terminal"><span class="km-ico">${ICONS.terminal}</span><span><b>Terminal Emulator</b><small>QTerminal • zsh</small></span></button>
                  <button class="km-item" data-launch="files"><span class="km-ico">${ICONS.folder}</span><span><b>File Manager</b><small>Thunar</small></span></button>
                  <button class="km-item" data-launch="browser"><span class="km-ico">${ICONS.browser}</span><span><b>Web Browser</b><small>Firefox ESR</small></span></button>
                  <button class="km-item" data-launch="editor"><span class="km-ico">${ICONS.editor}</span><span><b>Text Editor</b><small>Mousepad</small></span></button>
                  <div class="km-cat">Utilities</div>
                  <button class="km-item" data-launch="vnc"><span class="km-ico">${ICONS.vnc}</span><span><b>TigerVNC Viewer</b><small>Remote Desktop Client</small></span></button>
                  <button class="km-item" data-launch="settings"><span class="km-ico">${ICONS.settings}</span><span><b>Settings Manager</b><small>Appearance &amp; Display</small></span></button>
                  <div class="km-sep"></div>
                  <button class="km-item km-danger" id="km-exit-btn"><span class="km-ico">${ICONS.power}</span><span><b>Log Out</b><small>Close Terminal Desktop (Alt+C)</small></span></button>
                </div>
              </div>

              <!-- NetworkManager Tray Wi-Fi Dropdown (synced 2-way with Ctrl+A radar!) -->
              <div class="kali-nm-menu hidden" id="kali-nm-menu"></div>

              <!-- Desktop Workspace Area -->
              <div class="kali-workspace" id="kali-workspace">
                <!-- Authentic Xfce Desktop Icons -->
                <div class="kali-icons" id="kali-icons">
                  <button class="kali-icon-btn" data-desk="home" title="Double-click to open /home/kali">
                    <span class="kali-icon-svg">${ICONS.folderHome}</span>
                    <span>Home</span>
                  </button>
                  <button class="kali-icon-btn" data-desk="fs" title="Double-click to open File System">
                    <span class="kali-icon-svg">${ICONS.drive}</span>
                    <span>File System</span>
                  </button>
                  <button class="kali-icon-btn" data-desk="hacked_site" title="Double-click to open ~/hacked_site">
                    <span class="kali-icon-svg">${ICONS.folder}</span>
                    <span>hacked_site</span>
                  </button>
                  <button class="kali-icon-btn" data-desk="wordlists" title="Double-click to open ~/wordlists">
                    <span class="kali-icon-svg">${ICONS.folder}</span>
                    <span>wordlists</span>
                  </button>
                  <button class="kali-icon-btn" data-desk="terminal" title="Double-click to open Terminal">
                    <span class="kali-icon-svg">${ICONS.terminal}</span>
                    <span>Terminal</span>
                  </button>
                  <button class="kali-icon-btn" data-desk="readme" title="Double-click to open README.txt">
                    <span class="kali-icon-svg">${ICONS.fileText}</span>
                    <span>README.txt</span>
                  </button>
                </div>

                <!-- Right-Click Desktop Context Menu -->
                <div class="kali-ctx-menu hidden" id="kali-ctx-menu">
                  <button data-ctx="terminal">Open Terminal Here</button>
                  <button data-ctx="files">Open File Manager</button>
                  <button data-ctx="editor">Create Document (Mousepad)</button>
                  <button data-ctx="browser">Open Web Browser</button>
                  <div class="km-sep"></div>
                  <button data-ctx="settings">Desktop Settings...</button>
                  <button data-ctx="wallpaper">Next Wallpaper</button>
                  <div class="km-sep"></div>
                  <button data-ctx="close-laptop">Close Laptop (Alt+C)</button>
                </div>

                <!-- 1. QTerminal Window (starts CLOSED — clean desktop on boot!) -->
                <div class="kali-win hidden" id="term-win" data-closed="1" style="left:118px;top:36px;width:min(860px,78%);height:min(500px,80%);z-index:20;">
                  <div class="kali-win-bar" data-drag="term-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.terminal}</span><span id="term-win-title">kali@hackrun: ~</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="term-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="term-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="term-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="qt-menubar">
                    <button class="qt-menu-btn" data-qt="new-tab">New Tab</button>
                    <button class="qt-menu-btn" data-qt="clear">Clear</button>
                    <button class="qt-menu-btn" data-qt="zoom-in">Zoom +</button>
                    <button class="qt-menu-btn" data-qt="zoom-out">Zoom −</button>
                    <button class="qt-menu-btn" data-qt="help">Commands</button>
                    <button class="qt-menu-btn" data-qt="neofetch">System Info</button>
                  </div>
                  <div class="term-tabs-bar" id="term-tabs-bar"></div>
                  <div class="term-body" id="term-body"></div>
                  <div class="kali-win-resize" data-resize="term-win"></div>
                </div>

                <!-- 2. Thunar File Manager Window -->
                <div class="kali-win hidden" id="files-win" data-closed="1" style="left:168px;top:56px;width:min(760px,76%);height:min(460px,78%);z-index:18;">
                  <div class="kali-win-bar" data-drag="files-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.folder}</span><span id="files-win-title">hacked_site — Thunar</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="files-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="files-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="files-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="thunar-shell" id="files-body"></div>
                  <div class="kali-win-resize" data-resize="files-win"></div>
                </div>

                <!-- 3. Mousepad Text Editor Window -->
                <div class="kali-win hidden" id="editor-win" data-closed="1" style="left:210px;top:66px;width:min(680px,72%);height:min(430px,76%);z-index:19;">
                  <div class="kali-win-bar" data-drag="editor-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.editor}</span><span id="editor-win-title">README.txt — Mousepad</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="editor-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="editor-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="editor-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="mp-shell" id="editor-body"></div>
                  <div class="kali-win-resize" data-resize="editor-win"></div>
                </div>

                <!-- 4. Firefox ESR Local Browser Window -->
                <div class="kali-win hidden" id="browser-win" data-closed="1" style="left:144px;top:44px;width:min(780px,78%);height:min(470px,80%);z-index:19;">
                  <div class="kali-win-bar" data-drag="browser-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.browser}</span><span>Mozilla Firefox ESR</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="browser-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="browser-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="browser-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="ff-shell" id="browser-body"></div>
                  <div class="kali-win-resize" data-resize="browser-win"></div>
                </div>

                <!-- 5. TigerVNC Remote Display Viewer Window -->
                <div class="kali-win hidden" id="vnc-win" data-closed="1" style="left:156px;top:38px;width:min(790px,79%);height:min(480px,82%);z-index:22;">
                  <div class="kali-win-bar" data-drag="vnc-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.vnc}</span><span id="vnc-win-title">TigerVNC Viewer</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="vnc-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="vnc-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="vnc-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="vnc-screen"></div>
                  <div class="kali-win-resize" data-resize="vnc-win"></div>
                </div>

                <!-- 6. Appearance & Settings Window -->
                <div class="kali-win hidden" id="settings-win" data-closed="1" style="left:240px;top:72px;width:min(580px,68%);height:min(390px,72%);z-index:21;">
                  <div class="kali-win-bar" data-drag="settings-win">
                    <div class="kw-title"><span class="kw-ico">${ICONS.settings}</span><span>Appearance &amp; System Settings</span></div>
                    <div class="kali-win-ctrls">
                      <button class="kali-win-btn" data-min="settings-win" title="Minimize">─</button>
                      <button class="kali-win-btn" data-max="settings-win" title="Maximize">□</button>
                      <button class="kali-win-btn close" data-close="settings-win" title="Close">×</button>
                    </div>
                  </div>
                  <div class="set-shell" id="settings-body"></div>
                  <div class="kali-win-resize" data-resize="settings-win"></div>
                </div>

                <!-- 7. Authentic Linux TigerVNC Pop-up Dialog (Connection Details / VNC Authentication / Error) -->
                <div class="tigervnc-dialog hidden" id="vnc-dialog" style="z-index:60;">
                  <div class="tvnc-bar" id="vnc-dialog-drag">
                    <div class="tvnc-title"><span class="kw-ico">${ICONS.vnc}</span><span id="vnc-dialog-title">VNC Viewer: Connection Details</span></div>
                    <button class="tvnc-close" id="vnc-dialog-close" title="Close">×</button>
                  </div>
                  <div class="tvnc-body" id="vnc-dialog-body"></div>
                </div>

                <!-- 8. Xfce Alt+Tab / Alt+Backquote Window Switcher HUD -->
                <div id="kali-win-switcher" class="hidden" style="z-index:90;"></div>
              </div>
            </div>
    `;

    document.body.appendChild(this.el);

    this.toastEl = document.createElement('div');
    this.toastEl.id = 'takeover-toast';
    this.toastEl.className = 'hidden';
    document.body.appendChild(this.toastEl);

    // Cache element references
    this.desktopEl = this.el.querySelector('#kali-desktop');
    this.workspaceEl = this.el.querySelector('#kali-workspace');
    this.appsMenu = this.el.querySelector('#kali-apps-menu');
    this.nmPopover = this.el.querySelector('#kali-nm-menu');
    this.ctxMenu = this.el.querySelector('#kali-ctx-menu');
    this.sysmonCanvas = this.el.querySelector('#kali-sysmon');

    this.termWin = this.el.querySelector('#term-win');
    this.filesWin = this.el.querySelector('#files-win');
    this.editorWin = this.el.querySelector('#editor-win');
    this.browserWin = this.el.querySelector('#browser-win');
    this.vncWin = this.el.querySelector('#vnc-win');
    this.settingsWin = this.el.querySelector('#settings-win');
    this.vncDialog = this.el.querySelector('#vnc-dialog');
    this.vncDialogTitle = this.el.querySelector('#vnc-dialog-title');
    this.vncDialogBody = this.el.querySelector('#vnc-dialog-body');
    this.switcherEl = this.el.querySelector('#kali-win-switcher');
    this.switcherIdx = 0;
    this.switcherOpen = false;
    this.switcherWins = [];
    this.switcherTimer = null;
    this.vncOpts = { fullScreen: false, viewOnly: false, compression: 'Auto' };
    this.vncLastTarget = '';
    this.vnc.el = this.vncWin;

    this._bindVncDialogChrome();
    this._bindChrome();
    this._bindGlobalShortcuts();
  }

  _switchWorkspace(ws) {
    this.activeWorkspace = Math.max(1, Math.min(4, Number(ws) || 1));
    this.el.querySelectorAll('.kali-ws-btn').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.ws) === this.activeWorkspace)
    );
    this._syncWindowVisibility();
  }

  _closeWindow(win) {
    if (!win) return;
    win.classList.add('hidden');
    win.dataset.closed = '1';
    win.dataset.minimized = '0';
    const task = this.el.querySelector('#task-' + win.id);
    if (task) {
      task.classList.add('hidden');
      task.classList.remove('active');
    }
    if (this.focusedWinId === win.id) {
      const next = APP_WINDOWS.map((w) => this.el.querySelector('#' + w.id)).find(
        (el) => el && el.dataset.closed !== '1' && el.dataset.minimized !== '1' && this.winWorkspace[el.id] === this.activeWorkspace
      );
      if (next) this._focusWin(next);
      else this.focusedWinId = null;
    }
  }

  _minimizeWindow(win) {
    if (!win) return;
    win.classList.add('hidden');
    win.dataset.minimized = '1';
    this.el.querySelector('#task-' + win.id)?.classList.remove('active');
  }

  _interruptTerminalTab(tab, inp = null) {
    if (!tab) return;
    if (tab.onInterrupt) {
      tab.onInterrupt();
      tab.onInterrupt = null;
      tab.busy = false;
      tab.promptMode = null;
      tab.lines.push({ text: '^C', cls: 'dim' });
    } else if (tab.busy) {
      tab.busy = false;
      tab.promptMode = null;
      tab.lines.push({ text: '^C', cls: 'dim' });
    } else {
      const val = inp ? inp.value : '';
      tab.lines.push({ html: this._promptEchoHtml(this.fs.formatTilde(tab.cwd), `${val}^C`) });
    }
    this._renderTerminal();
  }

  _closeActiveTab() {
    if (this.tabs.length <= 1) {
      this._closeWindow(this.termWin);
      return;
    }
    const cur = this._getActiveTab();
    if (cur?.onInterrupt) cur.onInterrupt();
    this.tabs = this.tabs.filter((t) => t.id !== cur.id);
    this.activeTabId = this.tabs[0]?.id;
    this._renderTabs();
    this._renderTerminal();
  }

  _cycleTerminalTab(dir = 1) {
    if (this.tabs.length <= 1) return;
    const idx = this.tabs.findIndex((t) => t.id === this.activeTabId);
    const nextIdx = (idx + dir + this.tabs.length) % this.tabs.length;
    this.activeTabId = this.tabs[nextIdx].id;
    this._renderTabs();
    this._renderTerminal();
  }

  _getOpenWindowList() {
    return APP_WINDOWS.filter((w) => {
      const el = this.el.querySelector('#' + w.id);
      return el && el.dataset.closed !== '1';
    });
  }

  _cycleOpenWindows(dir = 1) {
    const openList = this._getOpenWindowList();
    if (openList.length === 0) return;

    if (!this.switcherOpen) {
      this.switcherWins = openList;
      const curIdx = openList.findIndex((w) => w.id === this.focusedWinId);
      this.switcherIdx = openList.length === 1 ? 0 : ((curIdx < 0 ? 0 : curIdx) + dir + openList.length) % openList.length;
      this.switcherOpen = true;
    } else {
      this.switcherIdx = (this.switcherIdx + dir + this.switcherWins.length) % this.switcherWins.length;
    }

    this._renderSwitcher();
    if (this.switcherTimer) clearTimeout(this.switcherTimer);
    // Auto-commit cleanly even if OS swallows keyup for Alt+Tab!
    this.switcherTimer = setTimeout(() => this._commitSwitcher(), 1100);
  }

  _renderSwitcher() {
    if (!this.switcherEl) return;
    this.switcherEl.innerHTML = this.switcherWins
      .map(
        (w, i) => `
        <div class="kws-item ${i === this.switcherIdx ? 'active' : ''}" data-sw-idx="${i}">
          <span class="kws-ico">${ICONS[w.icon] || ''}</span>
          <span class="kws-name">${this._escape(w.title)}</span>
        </div>`
      )
      .join('');
    this.switcherEl.querySelectorAll('[data-sw-idx]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        this.switcherIdx = Number(item.dataset.swIdx);
        this._commitSwitcher();
      });
    });
    this.switcherEl.classList.remove('hidden');
  }

  _commitSwitcher() {
    if (this.switcherTimer) {
      clearTimeout(this.switcherTimer);
      this.switcherTimer = null;
    }
    if (!this.switcherOpen) return;
    const pick = this.switcherWins[this.switcherIdx];
    this.switcherOpen = false;
    this.switcherEl?.classList.add('hidden');
    if (!pick) return;
    const win = this.el.querySelector('#' + pick.id);
    if (!win) return;
    const ws = this.winWorkspace[pick.id];
    if (ws && ws !== this.activeWorkspace) this._switchWorkspace(ws);
    win.dataset.minimized = '0';
    win.classList.remove('hidden');
    this._focusWin(win);
    if (pick.id === 'term-win') this._focusActiveInput();
  }

  _bindGlobalShortcuts() {
    window.addEventListener('keyup', (e) => {
      if (this.switcherOpen && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) {
        this._commitSwitcher();
      }
    });

    // Capture phase so Ctrl+C / Ctrl+L / Alt+` / Ctrl+Shift+T / Alt+F10 work even when busy!
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      // Keep Alt+C as the laptop close toggle handled in main.js
      if (e.altKey && !e.ctrlKey && e.code === 'KeyC') return;

      const termVisible =
        this.termWin &&
        this.termWin.dataset.closed !== '1' &&
        !this.termWin.classList.contains('hidden');
      const termFocused = termVisible && this.focusedWinId === 'term-win';
      const activeTab = termFocused ? this._getActiveTab() : null;
      const liveInp = termFocused ? this.el.querySelector('#term-live-input') : null;
      const dlgOpen = this.vncDialog && !this.vncDialog.classList.contains('hidden');

      // Window switcher active navigation
      if (this.switcherOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (this.switcherTimer) clearTimeout(this.switcherTimer);
          this.switcherOpen = false;
          this.switcherEl?.classList.add('hidden');
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          this._commitSwitcher();
          return;
        }
      }

      // Close TigerVNC dialog on Escape
      if (e.key === 'Escape' && dlgOpen) {
        e.preventDefault();
        e.stopPropagation();
        this._closeVncDialog();
        return;
      }

      // ── Desktop-wide Xfce shortcuts ─────────────────────────────────────
      // Alt+Tab or Alt+` (Backquote) cycles open Kali windows with Xfce switcher HUD
      if (e.altKey && !e.ctrlKey && (e.key === 'Tab' || e.code === 'Backquote')) {
        e.preventDefault();
        e.stopPropagation();
        this._cycleOpenWindows(e.shiftKey ? -1 : 1);
        return;
      }

      // Alt+F4 closes focused window; Alt+F10 maximizes; Alt+F9 minimizes
      if (e.altKey && !e.ctrlKey && (e.code === 'F4' || e.code === 'F9' || e.code === 'F10')) {
        const win = this.focusedWinId ? this.el.querySelector('#' + this.focusedWinId) : null;
        if (win) {
          e.preventDefault();
          e.stopPropagation();
          if (e.code === 'F4') this._closeWindow(win);
          else if (e.code === 'F10') this._toggleMaximize(win);
          else if (e.code === 'F9') this._minimizeWindow(win);
        }
        return;
      }

      // Ctrl+Alt+T (Terminal), Ctrl+Alt+F (Files), Ctrl+Alt+B (Browser), Ctrl+Alt+1..4 (Workspaces)
      if (e.ctrlKey && e.altKey) {
        if (e.code === 'KeyT') {
          e.preventDefault();
          e.stopPropagation();
          this._openApp('terminal');
          return;
        }
        if (e.code === 'KeyF') {
          e.preventDefault();
          e.stopPropagation();
          this.openFiles(this.filesPath);
          return;
        }
        if (e.code === 'KeyB') {
          e.preventDefault();
          e.stopPropagation();
          this.openBrowser(this.browserUrl);
          return;
        }
        const wsMatch = e.code.match(/^Digit([1-4])$/);
        if (wsMatch) {
          e.preventDefault();
          e.stopPropagation();
          this._switchWorkspace(Number(wsMatch[1]));
          return;
        }
      }

      // ── QTerminal global shortcuts (works even while command is busy!) ──
      if (termFocused && activeTab && !dlgOpen) {
        // Ctrl+C -> interrupt running command, copy if text selected, else print ^C + fresh prompt!
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyC') {
          const sel = window.getSelection()?.toString() || '';
          if (sel && !activeTab.busy && !activeTab.onInterrupt) {
            if (navigator.clipboard?.writeText) navigator.clipboard.writeText(sel).catch(() => {});
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          this._interruptTerminalTab(activeTab, liveInp);
          return;
        }

        // Ctrl+Shift+C (copy) / Ctrl+Shift+V (paste)
        if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyC') {
          const sel = window.getSelection()?.toString() || '';
          if (sel && navigator.clipboard?.writeText) {
            e.preventDefault();
            e.stopPropagation();
            navigator.clipboard.writeText(sel).catch(() => {});
          }
          return;
        }
        if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyV') {
          if (liveInp && navigator.clipboard?.readText) {
            e.preventDefault();
            e.stopPropagation();
            navigator.clipboard
              .readText()
              .then((txt) => {
                if (!txt) return;
                const clean = txt.replace(/\r?\n/g, ' ');
                const s = liveInp.selectionStart ?? liveInp.value.length;
                const end = liveInp.selectionEnd ?? liveInp.value.length;
                liveInp.value = liveInp.value.slice(0, s) + clean + liveInp.value.slice(end);
                liveInp.setSelectionRange(s + clean.length, s + clean.length);
              })
              .catch(() => {});
          }
          return;
        }

        // Ctrl+L -> clear screen even while busy
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyL') {
          e.preventDefault();
          e.stopPropagation();
          activeTab.lines = [];
          this._renderTerminal();
          return;
        }

        // Ctrl+Shift+T (new tab) / Ctrl+Shift+W (close tab)
        if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyT') {
          e.preventDefault();
          e.stopPropagation();
          this._createTab(false);
          return;
        }
        if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyW') {
          e.preventDefault();
          e.stopPropagation();
          this._closeActiveTab();
          return;
        }

        // Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+PageDown / Ctrl+PageUp -> switch terminal tabs
        if (e.ctrlKey && !e.altKey && (e.key === 'Tab' || e.code === 'PageDown' || e.code === 'PageUp')) {
          e.preventDefault();
          e.stopPropagation();
          const dir = e.code === 'PageUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
          this._cycleTerminalTab(dir);
          return;
        }

        // Ctrl+= / Ctrl+- / Ctrl+0 -> zoom font
        if (e.ctrlKey && !e.altKey && (e.code === 'Equal' || e.code === 'NumpadAdd')) {
          e.preventDefault();
          e.stopPropagation();
          this.termFontSize = Math.min(18, this.termFontSize + 1);
          this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
          return;
        }
        if (e.ctrlKey && !e.altKey && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
          e.preventDefault();
          e.stopPropagation();
          this.termFontSize = Math.max(10, this.termFontSize - 1);
          this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
          return;
        }
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'Digit0') {
          e.preventDefault();
          e.stopPropagation();
          this.termFontSize = 13;
          this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
          return;
        }
      }
    }, true);
  }

  _bindChrome() {
    // Power/Close laptop
    this.el.querySelector('#laptop-min-btn').addEventListener('click', () => this.setOpen(false));
    this.el.querySelector('#km-exit-btn').addEventListener('click', () => {
      this._closePopovers();
      this.setOpen(false);
    });

    // Stop key events from leaking to driving game
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (
        !e.target.closest('#kali-apps-menu') &&
        !e.target.closest('#kali-apps-btn')
      ) {
        this.appsMenu.classList.add('hidden');
      }
      if (
        !e.target.closest('#kali-nm-menu') &&
        !e.target.closest('#kali-nm-btn')
      ) {
        this.nmPopover.classList.add('hidden');
      }
      if (!e.target.closest('#kali-ctx-menu')) {
        this.ctxMenu.classList.add('hidden');
      }
    });

    // Stop key events from leaking to driving game
    this.el.addEventListener('keydown', (e) => {
      if (e.altKey && e.code === 'KeyC') return;
      if (e.code === 'Escape' && (!this.appsMenu.classList.contains('hidden') || !this.nmPopover.classList.contains('hidden') || !this.ctxMenu.classList.contains('hidden'))) {
        e.preventDefault();
        e.stopPropagation();
        this._closePopovers();
        return;
      }
      if (e.code === 'F11' && this.state.vncConnected && !this.vncWin.classList.contains('hidden')) {
        e.preventDefault();
        this.vnc.pushToBillboard();
        return;
      }
      e.stopPropagation();
    });

    // Applications menu button + search filter
    const appsBtn = this.el.querySelector('#kali-apps-btn');
    const kmSearch = this.el.querySelector('#km-search');
    appsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = this.appsMenu.classList.contains('hidden');
      this._closePopovers();
      if (willOpen) {
        this.appsMenu.classList.remove('hidden');
        kmSearch.value = '';
        this._filterAppsMenu('');
        setTimeout(() => kmSearch.focus(), 10);
      }
    });
    kmSearch.addEventListener('input', () => this._filterAppsMenu(kmSearch.value));

    // NetworkManager Wi-Fi applet
    this.el.querySelector('#kali-nm-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = this.nmPopover.classList.contains('hidden');
      this._closePopovers();
      if (willOpen) {
        this._renderNmMenu();
        this.nmPopover.classList.remove('hidden');
      }
    });

    // IP badge opens terminal with `ip a`
    this.el.querySelector('#kali-ip-badge').addEventListener('click', () => {
      this._openApp('terminal');
      this._runLineInTab(this._getActiveTab(), 'ip a');
    });

    // Workspace switcher (real virtual workspaces 1-4!)
    this.el.querySelectorAll('.kali-ws-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeWorkspace = Number(btn.dataset.ws);
        this.el.querySelectorAll('.kali-ws-btn').forEach((b) =>
          b.classList.toggle('active', Number(b.dataset.ws) === this.activeWorkspace)
        );
        this._syncWindowVisibility();
      });
    });

    // App launchers (Quick launch + Applications Menu)
    this.el.querySelectorAll('[data-launch]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._closePopovers();
        this._openApp(btn.dataset.launch);
      });
    });

    // Menu quick command shortcuts
    this.el.querySelectorAll('[data-cmd]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cmd = btn.dataset.cmd;
        this._closePopovers();
        this._openApp('terminal');
        this._runLineInTab(this._getActiveTab(), cmd);
      });
    });

    // Desktop icons (single-click selects, double-click opens — real desktop feel!)
    this.el.querySelectorAll('.kali-icon-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.el.querySelectorAll('.kali-icon-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
      btn.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const id = btn.dataset.desk;
        if (id === 'home') this.openFiles('/home/kali');
        else if (id === 'fs') this.openFiles('/');
        else if (id === 'hacked_site') this.openFiles('/home/kali/hacked_site');
        else if (id === 'wordlists') this.openFiles('/home/kali/wordlists');
        else if (id === 'terminal') this._openApp('terminal');
        else if (id === 'readme') this.openEditor('/home/kali/README.txt');
      });
    });

    // Click empty desktop clears icon selection; right-click opens Xfce context menu!
    this.workspaceEl.addEventListener('click', (e) => {
      if (e.target === this.workspaceEl) {
        this.el.querySelectorAll('.kali-icon-btn').forEach((b) => b.classList.remove('selected'));
      }
    });
    this.workspaceEl.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.kali-win')) return;
      e.preventDefault();
      this._closePopovers();
      const rect = this.workspaceEl.getBoundingClientRect();
      const x = Math.min(rect.width - 210, Math.max(8, e.clientX - rect.left));
      const y = Math.min(rect.height - 200, Math.max(8, e.clientY - rect.top));
      this.ctxMenu.style.left = `${x}px`;
      this.ctxMenu.style.top = `${y}px`;
      this.ctxMenu.classList.remove('hidden');
    });
    this.ctxMenu.querySelectorAll('[data-ctx]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.ctx;
        this._closePopovers();
        if (act === 'terminal') this._openApp('terminal');
        else if (act === 'files') this.openFiles(this.filesPath);
        else if (act === 'editor') this.openEditor(null);
        else if (act === 'browser') this.openBrowser('');
        else if (act === 'settings') this._openApp('settings');
        else if (act === 'wallpaper') {
          const keys = Object.keys(KALI_WALLPAPERS);
          const next = keys[(keys.indexOf(this.wallpaperKey) + 1) % keys.length];
          this._applyWallpaper(next);
          this._renderSettings();
        } else if (act === 'close-laptop') {
          this.setOpen(false);
        }
      });
    });

    // Taskbar focus / toggle minimize
    this.el.querySelectorAll('[data-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.focus;
        const win = this.el.querySelector('#' + id);
        if (!win) return;
        const onOtherWs = this.winWorkspace[id] !== this.activeWorkspace;
        if (onOtherWs) {
          this.activeWorkspace = this.winWorkspace[id];
          this.el.querySelectorAll('.kali-ws-btn').forEach((b) =>
            b.classList.toggle('active', Number(b.dataset.ws) === this.activeWorkspace)
          );
          this._syncWindowVisibility();
        }
        if (win.classList.contains('hidden')) {
          win.classList.remove('hidden');
          win.dataset.minimized = '0';
          this._focusWin(win);
        } else if (this.focusedWinId === id && !onOtherWs) {
          win.classList.add('hidden');
          win.dataset.minimized = '1';
          btn.classList.remove('active');
        } else {
          this._focusWin(win);
        }
      });
    });

    // Window control buttons (Minimize / Maximize / Close)
    this.el.querySelectorAll('[data-min]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const win = this.el.querySelector('#' + btn.dataset.min);
        if (!win) return;
        win.classList.add('hidden');
        win.dataset.minimized = '1';
        this.el.querySelector('#task-' + win.id)?.classList.remove('active');
      });
    });
    this.el.querySelectorAll('[data-max]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleMaximize(this.el.querySelector('#' + btn.dataset.max));
      });
    });
    this.el.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const win = this.el.querySelector('#' + btn.dataset.close);
        if (!win) return;
        win.classList.add('hidden');
        win.dataset.closed = '1';
        win.dataset.minimized = '0';
        const task = this.el.querySelector('#task-' + win.id);
        if (task) {
          task.classList.add('hidden');
          task.classList.remove('active');
        }
      });
    });

    // Double-click titlebar to maximize/restore
    this.el.querySelectorAll('[data-drag]').forEach((bar) => {
      bar.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        this._toggleMaximize(this.el.querySelector('#' + bar.dataset.drag));
      });
    });

    // Bring window to front on pointerdown
    APP_WINDOWS.forEach((w) => {
      const win = this.el.querySelector('#' + w.id);
      if (win) win.addEventListener('pointerdown', () => this._focusWin(win));
    });

    // Drag & Resize windows cleanly
    let dragState = null;
    let resizeState = null;

    this.el.querySelectorAll('[data-drag]').forEach((bar) => {
      bar.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const win = this.el.querySelector('#' + bar.dataset.drag);
        if (!win || win.classList.contains('maximized')) return;
        this._focusWin(win);
        dragState = {
          win,
          startX: e.clientX,
          startY: e.clientY,
          origL: win.offsetLeft,
          origT: win.offsetTop,
        };
      });
    });

    this.el.querySelectorAll('[data-resize]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const win = this.el.querySelector('#' + handle.dataset.resize);
        if (!win || win.classList.contains('maximized')) return;
        this._focusWin(win);
        resizeState = {
          win,
          startX: e.clientX,
          startY: e.clientY,
          origW: win.offsetWidth,
          origH: win.offsetHeight,
        };
      });
    });

    window.addEventListener('pointermove', (e) => {
      if (dragState) {
        const maxL = Math.max(0, this.workspaceEl.clientWidth - 110);
        const maxT = Math.max(0, this.workspaceEl.clientHeight - 34);
        const nl = Math.max(0, Math.min(maxL, dragState.origL + (e.clientX - dragState.startX)));
        const nt = Math.max(0, Math.min(maxT, dragState.origT + (e.clientY - dragState.startY)));
        dragState.win.style.left = `${nl}px`;
        dragState.win.style.top = `${nt}px`;
      } else if (resizeState) {
        const nw = Math.max(360, resizeState.origW + (e.clientX - resizeState.startX));
        const nh = Math.max(220, resizeState.origH + (e.clientY - resizeState.startY));
        resizeState.win.style.width = `${nw}px`;
        resizeState.win.style.height = `${nh}px`;
      }
    });
    window.addEventListener('pointerup', () => {
      dragState = null;
      resizeState = null;
    });

    // QTerminal menubar actions
    this.el.querySelectorAll('[data-qt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.qt;
        const tab = this._getActiveTab();
        if (act === 'new-tab') this._createTab(false);
        else if (act === 'clear' && tab) {
          tab.lines = [];
          this._renderTerminal();
        } else if (act === 'zoom-in') {
          this.termFontSize = Math.min(18, this.termFontSize + 1);
          this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
        } else if (act === 'zoom-out') {
          this.termFontSize = Math.max(10, this.termFontSize - 1);
          this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
        } else if (act === 'help' && tab) {
          this._runLineInTab(tab, 'help');
        } else if (act === 'neofetch' && tab) {
          this._runLineInTab(tab, 'neofetch');
        }
      });
    });

    // Clicking empty terminal body focuses live prompt
    this.el.querySelector('#term-body').addEventListener('click', () => {
      const sel = window.getSelection();
      if (sel && sel.toString().length > 0) return;
      this._focusActiveInput();
    });
  }

  _closePopovers() {
    this.appsMenu?.classList.add('hidden');
    this.nmPopover?.classList.add('hidden');
    this.ctxMenu?.classList.add('hidden');
  }

  _filterAppsMenu(query) {
    const q = query.trim().toLowerCase();
    this.el.querySelectorAll('#km-list .km-item').forEach((item) => {
      const txt = item.textContent.toLowerCase();
      item.classList.toggle('hidden', Boolean(q && !txt.includes(q)));
    });
  }

  _applyWallpaper(key) {
    if (!KALI_WALLPAPERS[key]) return;
    this.wallpaperKey = key;
    this.desktopEl.style.backgroundImage = KALI_WALLPAPERS[key].css;
    this.desktopEl.style.backgroundSize = 'cover';
    this.desktopEl.style.backgroundPosition = 'center';
  }

  _toggleMaximize(win) {
    if (!win) return;
    const isMax = win.classList.contains('maximized');
    if (isMax) {
      win.classList.remove('maximized');
      const prev = this.winMaxState.get(win.id);
      if (prev) {
        win.style.left = prev.left;
        win.style.top = prev.top;
        win.style.width = prev.width;
        win.style.height = prev.height;
      }
    } else {
      this.winMaxState.set(win.id, {
        left: win.style.left,
        top: win.style.top,
        width: win.style.width,
        height: win.style.height,
      });
      win.classList.add('maximized');
      win.style.left = '0px';
      win.style.top = '0px';
      win.style.width = '100%';
      win.style.height = '100%';
    }
    this._focusWin(win);
  }

  _focusWin(win) {
    if (!win) return;
    this.zTop += 1;
    win.style.zIndex = String(this.zTop);
    this.focusedWinId = win.id;
    APP_WINDOWS.forEach((w) => {
      const el = this.el.querySelector('#' + w.id);
      el?.classList.toggle('active', w.id === win.id);
      const task = this.el.querySelector('#task-' + w.id);
      if (task) task.classList.toggle('active', w.id === win.id);
    });
  }

  _showWin(win) {
    if (!win) return;
    this.winWorkspace[win.id] = this.activeWorkspace;
    win.dataset.closed = '0';
    win.dataset.minimized = '0';
    win.classList.remove('hidden');
    const task = this.el.querySelector('#task-' + win.id);
    if (task) task.classList.remove('hidden');
    this._focusWin(win);
  }

  _syncWindowVisibility() {
    APP_WINDOWS.forEach((w) => {
      const win = this.el.querySelector('#' + w.id);
      if (!win) return;
      const shouldShow =
        win.dataset.closed !== '1' &&
        win.dataset.minimized !== '1' &&
        this.winWorkspace[w.id] === this.activeWorkspace;
      win.classList.toggle('hidden', !shouldShow);
    });
  }

  _openApp(app) {
    if (app === 'terminal') {
      this._showWin(this.termWin);
      this._focusActiveInput();
    } else if (app === 'files') {
      this.openFiles(this.filesPath);
    } else if (app === 'editor') {
      this.openEditor(this.editorPath);
    } else if (app === 'browser') {
      this.openBrowser(this.browserUrl);
    } else if (app === 'vnc') {
      if (this.state.vncConnected) {
        const titleEl = this.el.querySelector('#vnc-win-title');
        if (titleEl) {
          titleEl.textContent = `TigerVNC — NovaStar-TB40-Display (1920x1080)${this.vncOpts.viewOnly ? ' [ViewOnly]' : ''}`;
        }
        this.vnc.renderContent();
        this._showWin(this.vncWin);
      } else {
        this.openVncConnectDialog();
      }
    } else if (app === 'settings') {
      this._renderSettings();
      this._showWin(this.settingsWin);
    }
  }

  openFiles(dirPath = '/home/kali/hacked_site') {
    const abs = this.fs.resolvePath(dirPath, '/home/kali');
    const node = this.fs.getNode(abs);
    if (node && node.type === 'dir') {
      this.filesPath = abs;
      this.filesHistory = this.filesHistory.slice(0, this.filesHistIdx + 1);
      if (this.filesHistory[this.filesHistory.length - 1] !== abs) {
        this.filesHistory.push(abs);
        this.filesHistIdx = this.filesHistory.length - 1;
      }
    }
    this._renderFiles();
    this._showWin(this.filesWin);
  }

  openEditor(filePath = null) {
    if (filePath) {
      const abs = this.fs.resolvePath(filePath, '/home/kali');
      const node = this.fs.getNode(abs);
      if (node && node.type === 'file') {
        this.editorPath = abs;
      } else {
        this.editorPath = abs;
        this.fs.writeFile(abs, '');
      }
    } else {
      const newPath = '/home/kali/Desktop/notes.txt';
      if (!this.fs.getNode(newPath)) this.fs.writeFile(newPath, '');
      this.editorPath = newPath;
    }
    this.editorDirty = false;
    this._renderEditor();
    this._showWin(this.editorWin);
  }

  openBrowser(url = '') {
    if (url) {
      this.browserUrl = url;
      this._navigateBrowser(url);
    } else {
      this._renderBrowser();
    }
    this._showWin(this.browserWin);
  }

  _renderVncEmpty() {
    const body = this.vncWin?.querySelector('.vnc-screen');
    if (!body) return;
    body.innerHTML = `
      <div class="vnc-android-home">
        <div class="vnc-status-bar">
          <span>TigerVNC Viewer 1.13.1</span>
          <span>Disconnected</span>
        </div>
        <div class="vnc-home-grid vnc-empty-state">
          <div class="vnc-empty-title">No active display session</div>
          <div class="vnc-empty-sub">
            Connect from QTerminal using <code>vncviewer &lt;host&gt;:&lt;port&gt;</code> after discovering a remote display service on the local network.
          </div>
        </div>
      </div>
    `;
  }

  _bindVncDialogChrome() {
    if (!this.vncDialog) return;
    const closeBtn = this.el.querySelector('#vnc-dialog-close');
    const dragBar = this.el.querySelector('#vnc-dialog-drag');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeVncDialog();
    });

    let drag = null;
    dragBar?.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const rect = this.vncDialog.getBoundingClientRect();
      const wsRect = this.workspaceEl.getBoundingClientRect();
      this.vncDialog.style.transform = 'none';
      this.vncDialog.style.left = `${rect.left - wsRect.left}px`;
      this.vncDialog.style.top = `${rect.top - wsRect.top}px`;
      drag = {
        startX: e.clientX,
        startY: e.clientY,
        origL: rect.left - wsRect.left,
        origT: rect.top - wsRect.top,
      };
      this.zTop += 1;
      this.vncDialog.style.zIndex = String(this.zTop + 20);
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const maxL = Math.max(0, this.workspaceEl.clientWidth - this.vncDialog.offsetWidth);
      const maxT = Math.max(0, this.workspaceEl.clientHeight - this.vncDialog.offsetHeight);
      const nl = Math.max(0, Math.min(maxL, drag.origL + (e.clientX - drag.startX)));
      const nt = Math.max(0, Math.min(maxT, drag.origT + (e.clientY - drag.startY)));
      this.vncDialog.style.left = `${nl}px`;
      this.vncDialog.style.top = `${nt}px`;
    });
    window.addEventListener('pointerup', () => {
      drag = null;
    });
  }

  _centerVncDialog() {
    if (!this.vncDialog) return;
    this.vncDialog.style.left = '50%';
    this.vncDialog.style.top = '44%';
    this.vncDialog.style.transform = 'translate(-50%, -50%)';
    this.zTop += 1;
    this.vncDialog.style.zIndex = String(this.zTop + 20);
    this.vncDialog.classList.remove('hidden');
  }

  _closeVncDialog() {
    this.vncDialog?.classList.add('hidden');
    if (this.termWin && this.termWin.dataset.closed !== '1' && !this.termWin.classList.contains('hidden')) {
      this._focusActiveInput();
    }
  }

  _parseVncTarget(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    // Double-colon syntax: host::port (TigerVNC explicit TCP port)
    const dbl = s.match(/^([a-zA-Z0-9.-]+)::(\d+)$/);
    if (dbl) {
      return { host: dbl[1], port: Number(dbl[2]), raw: s };
    }
    // Single-colon syntax: host:display (0..59 -> 5900+display) OR host:port (>=60)
    const sng = s.match(/^([a-zA-Z0-9.-]+):(\d+)$/);
    if (sng) {
      const n = Number(sng[2]);
      const port = n < 60 ? 5900 + n : n;
      return { host: sng[1], port, raw: s };
    }
    // Host only -> default display :0 (port 5900)
    if (/^[a-zA-Z0-9.-]+$/.test(s)) {
      return { host: s, port: 5900, raw: s };
    }
    return null;
  }

  _checkVncHandshake(target) {
    if (!target) {
      return { ok: false, error: 'Unable to parse VNC server address. Use host:display or host::port.' };
    }
    if (!this.state.wifiConnected) {
      return { ok: false, error: `Unable to connect to socket: Network is unreachable (101)\nTarget: ${target.host}:${target.port}` };
    }
    if (!this.state.isTargetNetwork()) {
      return { ok: false, error: `Unable to connect to socket: No route to host (113)\nTarget: ${target.host}:${target.port}` };
    }
    if (target.host === GATEWAY_IP || target.host !== TARGET_IP || target.port !== VNC_PORT) {
      return { ok: false, error: `Unable to connect to socket: Connection refused (111)\nTarget: ${target.host}:${target.port}` };
    }
    return { ok: true };
  }

  openVncConnectDialog(opts = null, statusNote = '') {
    if (opts) this.vncOpts = { ...this.vncOpts, ...opts };
    if (!this.vncDialog || !this.vncDialogBody) return;
    this.vncDialog.classList.remove('tvnc-auth-size', 'tvnc-err-size');
    this.vncDialogTitle.textContent = 'VNC Viewer: Connection Details';

    this.vncDialogBody.innerHTML = `
      <div class="tvnc-form">
        <div class="tvnc-row">
          <label for="tvnc-server-inp">VNC server:</label>
          <input id="tvnc-server-inp" type="text" value="${this._escape(this.vncLastTarget)}" spellcheck="false" autocomplete="off" />
        </div>
        ${statusNote ? `<div class="tvnc-note">${this._escape(statusNote)}</div>` : ''}
        <div class="tvnc-actions">
          <div class="tvnc-actions-left">
            <button type="button" class="tvnc-btn" data-tvnc="options">Options...</button>
            <button type="button" class="tvnc-btn" data-tvnc="load">Load...</button>
            <button type="button" class="tvnc-btn" data-tvnc="save">Save As...</button>
          </div>
          <div class="tvnc-actions-right">
            <button type="button" class="tvnc-btn" data-tvnc="cancel">Cancel</button>
            <button type="button" class="tvnc-btn primary" data-tvnc="connect">Connect</button>
          </div>
        </div>
      </div>
    `;

    this._centerVncDialog();
    const inp = this.vncDialogBody.querySelector('#tvnc-server-inp');
    setTimeout(() => {
      inp?.focus();
      inp?.select();
    }, 20);

    const doConnect = () => {
      const val = (inp?.value || '').trim();
      this.vncLastTarget = val;
      if (!val) {
        this.openVncConnectDialog(null, 'Please enter a VNC server address.');
        return;
      }
      const target = this._parseVncTarget(val);
      const res = this._checkVncHandshake(target);
      if (!res.ok) {
        this.openVncErrorDialog('TigerVNC Viewer — Connection Error', res.error, () => {
          this.openVncConnectDialog();
        });
        return;
      }
      this.openVncAuthDialog({ host: target.host, port: target.port });
    };

    inp?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        doConnect();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._closeVncDialog();
      }
    });
    this.vncDialogBody.querySelector('[data-tvnc="connect"]')?.addEventListener('click', doConnect);
    this.vncDialogBody.querySelector('[data-tvnc="cancel"]')?.addEventListener('click', () => this._closeVncDialog());
    this.vncDialogBody.querySelector('[data-tvnc="options"]')?.addEventListener('click', () => {
      this.vncLastTarget = (inp?.value || '').trim();
      this._renderVncOptionsDialog();
    });
    this.vncDialogBody.querySelector('[data-tvnc="load"]')?.addEventListener('click', () => {
      this.vncLastTarget = (inp?.value || '').trim();
      this.openVncConnectDialog(null, 'No saved .tigervnc connection profiles found in ~/.vnc/.');
    });
    this.vncDialogBody.querySelector('[data-tvnc="save"]')?.addEventListener('click', () => {
      this.vncLastTarget = (inp?.value || '').trim();
      this.openVncConnectDialog(null, this.vncLastTarget ? 'Saved profile to ~/.vnc/default.tigervnc.' : 'Enter a VNC server address before saving.');
    });
  }

  _renderVncOptionsDialog() {
    this.vncDialog.classList.remove('tvnc-auth-size', 'tvnc-err-size');
    this.vncDialogTitle.textContent = 'TigerVNC Options';
    this.vncDialogBody.innerHTML = `
      <div class="tvnc-form">
        <label class="tvnc-check">
          <input type="checkbox" id="tvnc-opt-viewonly" ${this.vncOpts.viewOnly ? 'checked' : ''} />
          <span>View only (ignore mouse and keyboard)</span>
        </label>
        <label class="tvnc-check">
          <input type="checkbox" id="tvnc-opt-full" ${this.vncOpts.fullScreen ? 'checked' : ''} />
          <span>Full screen mode</span>
        </label>
        <div class="tvnc-row">
          <label for="tvnc-opt-comp">Encoding:</label>
          <select id="tvnc-opt-comp" class="tvnc-select">
            <option value="Auto" ${this.vncOpts.compression === 'Auto' ? 'selected' : ''}>Auto select (Tight)</option>
            <option value="Tight" ${this.vncOpts.compression === 'Tight' ? 'selected' : ''}>Tight</option>
            <option value="ZRLE" ${this.vncOpts.compression === 'ZRLE' ? 'selected' : ''}>ZRLE</option>
            <option value="Raw" ${this.vncOpts.compression === 'Raw' ? 'selected' : ''}>Raw</option>
          </select>
        </div>
        <div class="tvnc-actions">
          <div></div>
          <div class="tvnc-actions-right">
            <button type="button" class="tvnc-btn" data-tvnc="opt-cancel">Cancel</button>
            <button type="button" class="tvnc-btn primary" data-tvnc="opt-ok">OK</button>
          </div>
        </div>
      </div>
    `;
    this.vncDialogBody.querySelector('[data-tvnc="opt-cancel"]')?.addEventListener('click', () => this.openVncConnectDialog());
    this.vncDialogBody.querySelector('[data-tvnc="opt-ok"]')?.addEventListener('click', () => {
      this.vncOpts.viewOnly = Boolean(this.vncDialogBody.querySelector('#tvnc-opt-viewonly')?.checked);
      this.vncOpts.fullScreen = Boolean(this.vncDialogBody.querySelector('#tvnc-opt-full')?.checked);
      this.vncOpts.compression = this.vncDialogBody.querySelector('#tvnc-opt-comp')?.value || 'Auto';
      this.openVncConnectDialog();
    });
  }

  openVncAuthDialog({ host = TARGET_IP, port = VNC_PORT, fullScreen = null, viewOnly = null } = {}) {
    if (fullScreen !== null) this.vncOpts.fullScreen = Boolean(fullScreen);
    if (viewOnly !== null) this.vncOpts.viewOnly = Boolean(viewOnly);
    if (!this.vncDialog || !this.vncDialogBody) return;
    this.vncDialog.classList.remove('tvnc-err-size');
    this.vncDialog.classList.add('tvnc-auth-size');
    this.vncDialogTitle.textContent = 'VNC Authentication';

    this.vncDialogBody.innerHTML = `
      <div class="tvnc-form">
        <div class="tvnc-auth-info">
          <div class="tvnc-auth-ico">🔐</div>
          <div>
            <div class="tvnc-auth-host">${this._escape(host)}:${port}</div>
            <div class="tvnc-auth-sub">RFB 003.008 &bull; Security type: VncAuth (2)</div>
          </div>
        </div>
        <div class="tvnc-row">
          <label for="tvnc-pw-inp">Password:</label>
          <input id="tvnc-pw-inp" type="password" autocomplete="off" />
        </div>
        <div class="tvnc-actions">
          <div></div>
          <div class="tvnc-actions-right">
            <button type="button" class="tvnc-btn" data-tvnc="auth-cancel">Cancel</button>
            <button type="button" class="tvnc-btn primary" data-tvnc="auth-ok">OK</button>
          </div>
        </div>
      </div>
    `;

    this._centerVncDialog();
    const pwInp = this.vncDialogBody.querySelector('#tvnc-pw-inp');
    setTimeout(() => pwInp?.focus(), 20);

    const submitPw = () => {
      const pw = pwInp?.value || '';
      if (pw === VNC_PASS) {
        this._closeVncDialog();
        this.openVncWindow(this.vncOpts);
      } else {
        this.openVncErrorDialog(
          'TigerVNC Viewer — Authentication',
          'Authentication failed: invalid display password.',
          () => this.openVncAuthDialog({ host, port })
        );
      }
    };

    pwInp?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        submitPw();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._closeVncDialog();
      }
    });
    this.vncDialogBody.querySelector('[data-tvnc="auth-ok"]')?.addEventListener('click', submitPw);
    this.vncDialogBody.querySelector('[data-tvnc="auth-cancel"]')?.addEventListener('click', () => this._closeVncDialog());
  }

  openVncErrorDialog(title, message, onDismiss = null) {
    if (!this.vncDialog || !this.vncDialogBody) return;
    this.vncDialog.classList.remove('tvnc-auth-size');
    this.vncDialog.classList.add('tvnc-err-size');
    this.vncDialogTitle.textContent = title || 'TigerVNC Viewer';

    this.vncDialogBody.innerHTML = `
      <div class="tvnc-form">
        <div class="tvnc-auth-info">
          <div class="tvnc-auth-ico err">⚠</div>
          <div class="tvnc-err-msg">${this._escape(message).replace(/\n/g, '<br/>')}</div>
        </div>
        <div class="tvnc-actions">
          <div></div>
          <div class="tvnc-actions-right">
            <button type="button" class="tvnc-btn primary" data-tvnc="err-ok">OK</button>
          </div>
        </div>
      </div>
    `;
    this._centerVncDialog();
    const okBtn = this.vncDialogBody.querySelector('[data-tvnc="err-ok"]');
    setTimeout(() => okBtn?.focus(), 20);
    const done = () => {
      if (typeof onDismiss === 'function') onDismiss();
      else this._closeVncDialog();
    };
    okBtn?.addEventListener('click', done);
    okBtn?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        done();
      }
    });
  }

  openVncWindow(opts = {}) {
    if (opts) this.vncOpts = { ...this.vncOpts, ...opts };
    this.state.vncConnected = true;
    const titleEl = this.el.querySelector('#vnc-win-title');
    if (titleEl) {
      titleEl.textContent = `TigerVNC — NovaStar-TB40-Display (1920x1080)${this.vncOpts.viewOnly ? ' [ViewOnly]' : ''}`;
    }
    this._syncTopBar();
    this.vnc.browserOpen = false;
    this.vnc.loadedState = 'home';
    this.vnc.renderContent();
    this._showWin(this.vncWin);
    if (this.vncOpts.fullScreen && !this.vncWin.classList.contains('maximized')) {
      this._toggleMaximize(this.vncWin);
    }
  }

  _syncTopBar() {
    const wifiIco = this.el.querySelector('#kali-wifi-ico');
    const ipBadge = this.el.querySelector('#kali-ip-badge');
    if (wifiIco) {
      wifiIco.innerHTML = this.state.wifiConnected ? ICONS.wifi : ICONS.wifiOff;
      wifiIco.classList.toggle('connected', this.state.wifiConnected);
    }
    if (ipBadge) {
      if (this.state.wifiConnected && this.state.ipAddress) {
        ipBadge.textContent = `wlan1: ${this.state.ipAddress}`;
        ipBadge.classList.remove('hidden');
      } else {
        ipBadge.classList.add('hidden');
      }
    }
    const vncTask = this.el.querySelector('#task-vnc-win');
    if (vncTask) {
      if (this.state.vncConnected) {
        vncTask.classList.remove('hidden');
      } else if (this.vncWin && this.vncWin.dataset.closed !== '1') {
        const titleEl = this.el.querySelector('#vnc-win-title');
        if (titleEl) titleEl.textContent = 'TigerVNC Viewer';
        this._renderVncEmpty();
      }
    }
  }

  _tickSystem() {
    const c = this.el.querySelector('#kali-clock');
    if (c) {
      const d = new Date();
      c.textContent = d.toTimeString().slice(0, 5);
    }
    if (!this.open || !this.sysmonCanvas) return;

    const busy = this.tabs.some((t) => t.busy) ? 28 : 0;
    this.cpuSamples.push(Math.max(4, Math.min(95, 14 + busy + (Math.random() - 0.35) * 26)));
    this.cpuSamples.shift();
    this.ramSamples.push(Math.max(15, Math.min(80, 26 + (this.tabs.length * 4) + (Math.random() - 0.5) * 5)));
    this.ramSamples.shift();

    const ctx = this.sysmonCanvas.getContext('2d');
    const w = this.sysmonCanvas.width;
    const h = this.sysmonCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

    // RAM bar line
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    this.ramSamples.forEach((v, i) => {
      const x = (i / (this.ramSamples.length - 1)) * w;
      const y = h - (v / 100) * (h - 2) - 1;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // CPU fill
    ctx.fillStyle = 'rgba(34, 197, 94, 0.32)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    this.cpuSamples.forEach((v, i) => {
      const x = (i / (this.cpuSamples.length - 1)) * w;
      const y = h - (v / 100) * (h - 2) - 1;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  _renderNmMenu() {
    const s = this.state;
    const nets = s.getNearbyNetworks();
    const connHtml = s.wifiConnected
      ? `<div class="nm-conn-card">
          <div>
            <div class="nm-conn-title">${s.connectedSsid}</div>
            <div class="nm-conn-sub">Connected • ${s.ipAddress || ''}</div>
          </div>
          <button class="nm-disc-btn" data-nm="disc">Disconnect</button>
        </div>`
      : `<div class="nm-empty-card">${nets.length ? `${nets.length} network(s) in range` : 'No networks in range'}</div>`;

    const visibleNets = nets.filter((n) => n.ssid !== s.connectedSsid);
    const listHtml = visibleNets.length
      ? visibleNets
          .map((n) => {
            const exp = this.nmExpandedSsid === n.ssid;
            return `
              <div class="nm-item-wrap ${exp ? 'expanded' : ''}">
                <button class="nm-item" data-nm="pick" data-ssid="${n.ssid}" data-sec="${n.security}">
                  <span class="nm-ssid">${n.ssid}</span>
                  <span class="nm-sig">${n.security ? '🔒 ' : ''}${n.dbm} dBm</span>
                </button>
                ${
                  exp
                    ? `<div class="nm-pw-row">
                        <input id="nm-pw-inp" type="password" placeholder="Security key" autocomplete="off" />
                        <button data-nm="join" data-ssid="${n.ssid}">Join</button>
                      </div>${this.nmError ? `<div class="nm-err">${this.nmError}</div>` : ''}`
                    : ''
                }
              </div>`;
          })
          .join('')
      : `<div class="nm-empty-card">Move closer to buildings to detect local access points.</div>`;

    this.nmPopover.innerHTML = `
      <div class="nm-header"><span>Wi-Fi Networks (wlan1)</span><span class="nm-badge">NetworkManager</span></div>
      ${connHtml}
      <div class="nm-list">${listHtml}</div>
    `;

    this.nmPopover.querySelectorAll('[data-nm]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.nm;
        if (act === 'disc') {
          this.state.disconnectWifi();
          this.nmExpandedSsid = null;
          this.nmError = '';
          this._renderNmMenu();
        } else if (act === 'pick') {
          const ssid = btn.dataset.ssid;
          const sec = btn.dataset.sec;
          if (!sec) {
            this.state.connectWifi(ssid, '');
            this.nmExpandedSsid = null;
            this._renderNmMenu();
          } else {
            this.nmExpandedSsid = this.nmExpandedSsid === ssid ? null : ssid;
            this.nmError = '';
            this._renderNmMenu();
          }
        } else if (act === 'join') {
          const pw = this.nmPopover.querySelector('#nm-pw-inp')?.value || '';
          const res = this.state.connectWifi(btn.dataset.ssid, pw);
          if (res.ok) {
            this.nmExpandedSsid = null;
            this.nmError = '';
          } else {
            this.nmError = btn.dataset.ssid === TARGET_SSID ? 'Invalid WPA2 key.' : 'Connection failed.';
          }
          this._renderNmMenu();
        }
      });
    });

    const pwInp = this.nmPopover.querySelector('#nm-pw-inp');
    if (pwInp) {
      setTimeout(() => pwInp.focus(), 10);
      pwInp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          const res = this.state.connectWifi(this.nmExpandedSsid, pwInp.value);
          if (res.ok) {
            this.nmExpandedSsid = null;
            this.nmError = '';
          } else {
            this.nmError = this.nmExpandedSsid === TARGET_SSID ? 'Invalid WPA2 key.' : 'Connection failed.';
          }
          this._renderNmMenu();
        }
      });
    }
  }

  toggle() {
    this.setOpen(!this.open);
  }

  setOpen(open) {
    this.open = Boolean(open);
    this.el.classList.toggle('hidden', !this.open);
    if (!this.open) {
      const ae = document.activeElement;
      if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
      try { window.focus(); } catch {}
    }
    this.onOpenChange(this.open);
    if (this.open) {
      this._closePopovers();
      this._syncTopBar();
      this._tickSystem();
      this._focusActiveInput();
    }
  }

  // ── 2. Thunar File Manager ───────────────────────────────────────────────
  _renderFiles() {
    const body = this.el.querySelector('#files-body');
    const titleEl = this.el.querySelector('#files-win-title');
    if (!body) return;
    const path = this.filesPath;
    const shortName = path === '/' ? '/' : path.split('/').pop();
    if (titleEl) titleEl.textContent = `${shortName} — Thunar`;

    const entries = this.fs.listDir(path) || [];
    const showPosterCard = path === '/home/kali/hacked_site';

    const places = [
      { label: 'kali', path: '/home/kali', icon: 'folderHome' },
      { label: 'Desktop', path: '/home/kali/Desktop', icon: 'folder' },
      { label: 'hacked_site', path: '/home/kali/hacked_site', icon: 'folder' },
      { label: 'wordlists', path: '/home/kali/wordlists', icon: 'folder' },
      { label: 'File System', path: '/', icon: 'drive' },
      { label: '/etc', path: '/etc', icon: 'folder' },
      { label: '/usr/bin', path: '/usr/bin', icon: 'folder' },
    ];

    const itemsHtml = entries.length
      ? entries
          .map((e) => {
            const ico =
              e.type === 'dir'
                ? ICONS.folder
                : e.isImage
                ? ICONS.fileImage
                : e.name.endsWith('.html')
                ? ICONS.fileCode
                : ICONS.fileText;
            const sizeTxt = e.type === 'dir' ? 'Folder' : `${Math.max(1, Math.round((e.size || 0) / 1024))} KB`;
            return `
              <button class="th-item" data-th-name="${this._escape(e.name)}" data-th-type="${e.type}" data-th-img="${e.isImage ? '1' : '0'}" title="Double-click to open">
                <span class="th-ico">${ico}</span>
                <span class="th-name">${this._escape(e.name)}</span>
                <span class="th-size">${sizeTxt}</span>
              </button>`;
          })
          .join('')
      : `<div class="th-empty">This folder is empty.</div>`;

    const posterHtml = showPosterCard
      ? `
        <div class="files-preview-card">
          <img src="${this.state.siteImageUrl}" alt="Active Billboard Poster" />
          <div class="files-meta">
            <div>
              <div><b>Active Poster:</b> ${this._escape(this.state.siteImageName)}</div>
              <div style="color:#94a3b8;margin-top:3px;">Hosted from <code>~/hacked_site/</code>. Replace with your own photo anytime!</div>
            </div>
            <label class="files-upload-label">
              Upload Custom Photo (JPG / PNG)
              <input type="file" id="site-photo-upload" accept="image/*" />
            </label>
          </div>
        </div>`
      : '';

    body.innerHTML = `
      <div class="th-toolbar">
        <button class="th-tb-btn" data-th-nav="back" ${this.filesHistIdx <= 0 ? 'disabled' : ''} title="Back">‹</button>
        <button class="th-tb-btn" data-th-nav="up" ${path === '/' ? 'disabled' : ''} title="Parent Folder">↑</button>
        <button class="th-tb-btn" data-th-nav="home" title="Home">⌂</button>
        <input class="th-path-inp" id="th-path-inp" value="${this._escape(path)}" spellcheck="false" />
        <button class="th-tb-btn" data-th-nav="new-file" title="New File">+ File</button>
        <button class="th-tb-btn" data-th-nav="term-here" title="Open Terminal Here">$_</button>
      </div>
      <div class="th-main">
        <aside class="th-sidebar">
          <div class="th-sb-hdr">PLACES</div>
          ${places
            .map(
              (p) =>
                `<button class="th-place ${p.path === path ? 'active' : ''}" data-th-place="${p.path}"><span class="th-p-ico">${ICONS[p.icon]}</span><span>${p.label}</span></button>`
            )
            .join('')}
        </aside>
        <section class="th-content">
          ${posterHtml}
          <div class="th-grid">${itemsHtml}</div>
        </section>
      </div>
      <div class="th-statusbar"><span>${entries.length} item(s)</span><span>${this._escape(path)}</span></div>
    `;

    body.querySelectorAll('[data-th-place]').forEach((b) =>
      b.addEventListener('click', () => this.openFiles(b.dataset.thPlace))
    );
    body.querySelector('[data-th-nav="back"]')?.addEventListener('click', () => {
      if (this.filesHistIdx > 0) {
        this.filesHistIdx -= 1;
        this.filesPath = this.filesHistory[this.filesHistIdx];
        this._renderFiles();
      }
    });
    body.querySelector('[data-th-nav="up"]')?.addEventListener('click', () => {
      const parts = path.split('/').filter(Boolean);
      parts.pop();
      this.openFiles('/' + parts.join('/'));
    });
    body.querySelector('[data-th-nav="home"]')?.addEventListener('click', () =>
      this.openFiles('/home/kali')
    );
    body.querySelector('[data-th-nav="new-file"]')?.addEventListener('click', () => {
      const dest = (path === '/' ? '' : path) + '/untitled.txt';
      this.fs.writeFile(dest, '');
      this._renderFiles();
      this.openEditor(dest);
    });
    body.querySelector('[data-th-nav="term-here"]')?.addEventListener('click', () => {
      this._openApp('terminal');
      const tab = this._getActiveTab();
      if (tab) {
        tab.cwd = path;
        this._renderTerminal();
      }
    });
    body.querySelector('#th-path-inp')?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        this.openFiles(e.target.value.trim() || '/home/kali');
      }
    });
    body.querySelectorAll('.th-item').forEach((item) => {
      item.addEventListener('click', () => {
        body.querySelectorAll('.th-item').forEach((x) => x.classList.remove('selected'));
        item.classList.add('selected');
      });
      item.addEventListener('dblclick', () => {
        const name = item.dataset.thName;
        const full = (path === '/' ? '' : path) + '/' + name;
        if (item.dataset.thType === 'dir') {
          this.openFiles(full);
        } else if (item.dataset.thImg === '1') {
          this.openBrowser(`http://${CLIENT_IP}:${this.state.httpServer.port || 8080}`);
        } else {
          this.openEditor(full);
        }
      });
    });

    const inp = body.querySelector('#site-photo-upload');
    inp?.addEventListener('change', () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const { clean } = this.fs.addSiteImage(file.name, dataUrl);
        this.state.setSiteImage(dataUrl, clean);
        this._renderFiles();
        if (this.vnc.loadedState === 'browser-loaded') this.vnc.renderContent();
        if (this.browserMode === 'loaded') this._renderBrowser();
      };
      reader.readAsDataURL(file);
    });
  }

  // ── 3. Mousepad Text Editor ──────────────────────────────────────────────
  _renderEditor() {
    const body = this.el.querySelector('#editor-body');
    const titleEl = this.el.querySelector('#editor-win-title');
    if (!body) return;
    const node = this.fs.getNode(this.editorPath);
    const content = node?.content ?? '';
    const fname = this.editorPath.split('/').pop() || 'untitled.txt';
    const readonly = this.editorPath.startsWith('/usr/') || this.editorPath.startsWith('/etc/');
    if (titleEl) titleEl.textContent = `${this.editorDirty ? '*' : ''}${fname} — Mousepad`;

    const lines = content.split('\n').length;
    const gutter = Array.from({ length: Math.max(1, lines) }, (_, i) => i + 1).join('\n');

    body.innerHTML = `
      <div class="mp-toolbar">
        <button class="mp-btn" id="mp-save" ${readonly ? 'disabled' : ''}>Save (Ctrl+S)</button>
        <button class="mp-btn" id="mp-open-html">index.html</button>
        <button class="mp-btn" id="mp-open-readme">README.txt</button>
        <span class="mp-path">${this._escape(this.editorPath)}${readonly ? ' [Read-Only]' : ''}</span>
      </div>
      <div class="mp-edit-wrap">
        <pre class="mp-gutter" id="mp-gutter">${gutter}</pre>
        <textarea class="mp-textarea" id="mp-textarea" spellcheck="false" ${readonly ? 'readonly' : ''}>${this._escape(content)}</textarea>
      </div>
      <div class="mp-status" id="mp-status">Lines: ${lines} • Chars: ${content.length}${this.editorDirty ? ' • Modified' : ' • Saved'}</div>
    `;

    const ta = body.querySelector('#mp-textarea');
    const gut = body.querySelector('#mp-gutter');
    const st = body.querySelector('#mp-status');
    const save = () => {
      if (readonly) return;
      this.fs.writeFile(this.editorPath, ta.value);
      this.editorDirty = false;
      if (titleEl) titleEl.textContent = `${fname} — Mousepad`;
      st.textContent = `Lines: ${ta.value.split('\n').length} • Chars: ${ta.value.length} • Saved ✓`;
      this._renderFiles();
    };

    ta.addEventListener('input', () => {
      this.editorDirty = true;
      const lc = ta.value.split('\n').length;
      gut.textContent = Array.from({ length: Math.max(1, lc) }, (_, i) => i + 1).join('\n');
      if (titleEl) titleEl.textContent = `*${fname} — Mousepad`;
      st.textContent = `Lines: ${lc} • Chars: ${ta.value.length} • Modified`;
    });
    ta.addEventListener('scroll', () => {
      gut.scrollTop = ta.scrollTop;
    });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.ctrlKey && e.code === 'KeyS') {
        e.preventDefault();
        save();
      }
    });
    body.querySelector('#mp-save')?.addEventListener('click', save);
    body.querySelector('#mp-open-html')?.addEventListener('click', () =>
      this.openEditor('/home/kali/hacked_site/index.html')
    );
    body.querySelector('#mp-open-readme')?.addEventListener('click', () =>
      this.openEditor('/home/kali/README.txt')
    );
  }

  // ── 4. Firefox ESR Local Browser ─────────────────────────────────────────
  _navigateBrowser(rawUrl) {
    let url = rawUrl.trim();
    if (!url || url === 'about:home') {
      this.browserUrl = 'about:home';
      this.browserMode = 'home';
      this._renderBrowser();
      return;
    }
    if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
    this.browserUrl = url;

    const m = url.match(/^https?:\/\/([0-9.a-z-]+)(?::(\d+))?/i);
    if (!m) {
      this.browserMode = 'error';
      this.browserErr = `Invalid URL: ${url}`;
      this._renderBrowser();
      return;
    }
    const host = m[1];
    const port = Number(m[2] || 80);

    // Localhost / attacker machine web server
    if (host === CLIENT_IP || host === '127.0.0.1' || host === 'localhost') {
      if (this.state.httpServer.running && this.state.httpServer.port === port) {
        this.browserMode = 'loaded';
        this.state.logHttpRequest('/index.html');
      } else {
        this.browserMode = 'error';
        this.browserErr = `ERR_CONNECTION_REFUSED — Nothing listening on ${host}:${port}.`;
      }
      this._renderBrowser();
      return;
    }

    // Gateway router web admin panel (192.168.1.1:80)
    if (host === GATEWAY_IP && this.state.isTargetNetwork()) {
      if (port === 80) {
        this.browserMode = 'router';
        this.browserErr = '';
      } else {
        this.browserMode = 'error';
        this.browserErr = `ERR_CONNECTION_REFUSED — ${host} refused to connect on port ${port}.`;
      }
      this._renderBrowser();
      return;
    }

    // Target display controller (192.168.1.50 — only port 5900 VNC is open, NOT HTTP 80!)
    if (host === TARGET_IP && this.state.isTargetNetwork()) {
      if (port === VNC_PORT) {
        this.browserMode = 'error';
        this.browserErr = `ERR_INVALID_HTTP_RESPONSE — ${host}:${port} sent "RFB 003.008" (this port is a VNC server, not a website).`;
      } else {
        this.browserMode = 'error';
        this.browserErr = `ERR_CONNECTION_REFUSED — ${host} has no HTTP service listening on port ${port}. Run "nmap ${TARGET_IP}" to verify open ports.`;
      }
      this._renderBrowser();
      return;
    }

    this.browserMode = 'error';
    this.browserErr = `Network unreachable — check your active Wi-Fi connection (wlan1).`;
    this._renderBrowser();
  }

  _renderBrowser() {
    const body = this.el.querySelector('#browser-body');
    if (!body) return;
    let viewHtml = '';
    if (this.browserMode === 'loaded') {
      viewHtml = `
        <div class="ff-live-page">
          <img src="${this.state.siteImageUrl}" alt="Local Payload Preview" />
          <div class="ff-live-badge">LIVE • ${this._escape(this.browserUrl)} (${this._escape(this.state.siteImageName)})</div>
        </div>`;
    } else if (this.browserMode === 'router') {
      viewHtml = `
        <div class="ff-router-wrap">
          <form id="ff-router-form" class="ff-router-form">
            <div class="ff-router-title">NovaStar-R400 Gateway</div>
            <div class="ff-router-sub">lighttpd/1.4.69 &bull; Firmware v2.4.18 &bull; ${GATEWAY_IP}</div>
            <input type="text" class="ff-router-input" placeholder="Username" value="admin" autocomplete="off" />
            <input type="password" class="ff-router-input" placeholder="Password" autocomplete="off" />
            <button type="submit" class="ff-router-btn">Sign In</button>
            <div id="ff-router-err" class="ff-router-err"></div>
            <div class="ff-router-foot">LAN DHCP: 192.168.1.100–200 &bull; Connected display host on subnet</div>
          </form>
        </div>`;
    } else if (this.browserMode === 'error') {
      viewHtml = `<div class="ff-err"><h3>Problem loading page</h3><p>${this._escape(this.browserErr)}</p></div>`;
    } else {
      viewHtml = `
        <div class="ff-home">
          <div class="ff-logo">Kali Firefox ESR</div>
          <p>Local Intranet &amp; Payload Preview Browser</p>
          <div class="ff-cards">
            <button data-ff-go="http://${CLIENT_IP}:${this.state.httpServer.port || 8080}">
              <b>Local Web Server</b>
              <small>http://${CLIENT_IP}:${this.state.httpServer.port || 8080}</small>
            </button>
            <button data-ff-act="files">
              <b>Browse Site Files</b>
              <small>~/hacked_site/</small>
            </button>
            <button data-ff-act="settings">
              <b>System Settings</b>
              <small>Appearance &amp; Display</small>
            </button>
          </div>
        </div>`;
    }

    body.innerHTML = `
      <div class="ff-tabbar">
        <div class="ff-tab active"><span>New Tab — ${this.browserMode === 'loaded' ? 'CITY IS HACKED' : 'Firefox ESR'}</span></div>
      </div>
      <div class="ff-navbar">
        <button class="ff-nb-btn" data-ff-go="about:home" title="Home">⌂</button>
        <input class="ff-url-inp" id="ff-url-inp" value="${this._escape(this.browserUrl)}" spellcheck="false" />
        <button class="ff-go-btn" id="ff-go-btn">Go</button>
      </div>
      <div class="ff-viewport">${viewHtml}</div>
    `;

    const inp = body.querySelector('#ff-url-inp');
    const go = () => this._navigateBrowser(inp.value);
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        go();
      }
    });
    body.querySelector('#ff-router-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = body.querySelector('#ff-router-err');
      if (err) err.textContent = '401 Unauthorized — Invalid administrator credentials.';
    });
    body.querySelector('#ff-go-btn')?.addEventListener('click', go);
    body.querySelectorAll('[data-ff-go]').forEach((b) =>
      b.addEventListener('click', () => this._navigateBrowser(b.dataset.ffGo))
    );
    body.querySelector('[data-ff-act="files"]')?.addEventListener('click', () =>
      this.openFiles('/home/kali/hacked_site')
    );
    body.querySelector('[data-ff-act="settings"]')?.addEventListener('click', () =>
      this._openApp('settings')
    );
  }

  // ── 6. Appearance & System Settings ──────────────────────────────────────
  _renderSettings() {
    const body = this.el.querySelector('#settings-body');
    if (!body) return;
    const wpCards = Object.entries(KALI_WALLPAPERS)
      .map(
        ([k, wp]) => `
        <button class="set-wp-card ${this.wallpaperKey === k ? 'active' : ''}" data-wp="${k}">
          <div class="set-wp-thumb" style='background-image:${wp.css}'></div>
          <span>${wp.name}</span>
        </button>`
      )
      .join('');

    body.innerHTML = `
      <div class="set-section">
        <h4>Desktop Wallpaper</h4>
        <div class="set-wp-grid">${wpCards}</div>
      </div>
      <div class="set-section">
        <h4>QTerminal Font Size (${this.termFontSize}px)</h4>
        <div class="set-row">
          <button class="mp-btn" id="set-font-dec">Smaller (−)</button>
          <button class="mp-btn" id="set-font-inc">Larger (+)</button>
        </div>
      </div>
      <div class="set-section">
        <h4>System &amp; Network Status</h4>
        <div class="set-info">
          <div><b>Interface:</b> wlan1 (${this.state.wifiConnected ? `${this.state.connectedSsid} • ${this.state.ipAddress}` : 'Disconnected'})</div>
          <div><b>HTTP Server:</b> ${this.state.httpServer.running ? `Running on port ${this.state.httpServer.port}` : 'Stopped'}</div>
          <div><b>Kernel:</b> Linux 6.8.11-kali-amd64 x86_64</div>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-wp]').forEach((b) =>
      b.addEventListener('click', () => {
        this._applyWallpaper(b.dataset.wp);
        this._renderSettings();
      })
    );
    body.querySelector('#set-font-dec')?.addEventListener('click', () => {
      this.termFontSize = Math.max(10, this.termFontSize - 1);
      this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
      this._renderSettings();
    });
    body.querySelector('#set-font-inc')?.addEventListener('click', () => {
      this.termFontSize = Math.min(18, this.termFontSize + 1);
      this.el.querySelector('#term-body').style.fontSize = `${this.termFontSize}px`;
      this._renderSettings();
    });
  }

  // ── 1. Multi-Tab QTerminal (Authentic Kali 2-line Zsh Prompt!) ───────────
  _createTab(showBoot = false) {
    this.tabCounter += 1;
    const initLines = showBoot
      ? [
          { text: 'Kali GNU/Linux Rolling — QTerminal (zsh 5.9)', cls: 'info' },
          { text: 'Type `help` for commands, `neofetch` for rig info, or click Applications → Kali Tools.', cls: 'dim' },
        ]
      : [{ text: 'New session — kali@hackrun (zsh)', cls: 'dim' }];

    const tab = {
      id: this.tabCounter,
      title: `kali@hackrun — zsh`,
      cwd: this.fs.home,
      lines: initLines,
      history: [],
      histIdx: -1,
      busy: false,
      promptMode: null,
      onInterrupt: null,
    };
    this.tabs.push(tab);
    this.activeTabId = tab.id;
    this._renderTabs();
    this._renderTerminal();
    return tab;
  }

  _getActiveTab() {
    return this.tabs.find((t) => t.id === this.activeTabId) || this.tabs[0];
  }

  _renderTabs() {
    const bar = this.el.querySelector('#term-tabs-bar');
    if (!bar) return;
    bar.innerHTML =
      this.tabs
        .map(
          (t) => `
          <div class="term-tab ${t.id === this.activeTabId ? 'active' : ''}" data-tid="${t.id}">
            <span>${t.id}: ${this.fs.formatTilde(t.cwd)}</span>
            ${this.tabs.length > 1 ? `<span class="term-tab-close" data-tclose="${t.id}">×</span>` : ''}
          </div>`
        )
        .join('') + `<button class="term-tab-add" id="term-tab-add" title="New Terminal Tab">+</button>`;

    bar.querySelectorAll('[data-tid]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.dataset.tclose) return;
        this.activeTabId = Number(el.dataset.tid);
        this._renderTabs();
        this._renderTerminal();
      });
    });
    bar.querySelectorAll('[data-tclose]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(el.dataset.tclose);
        const target = this.tabs.find((t) => t.id === id);
        if (target?.onInterrupt) target.onInterrupt();
        this.tabs = this.tabs.filter((t) => t.id !== id);
        if (this.activeTabId === id) this.activeTabId = this.tabs[0]?.id;
        this._renderTabs();
        this._renderTerminal();
      });
    });
    bar.querySelector('#term-tab-add')?.addEventListener('click', () => this._createTab(false));
  }

  _appendLine(tab, text, cls = '') {
    tab.lines.push({ text, cls });
    if (tab.lines.length > 400) tab.lines.shift();
    if (tab.id === this.activeTabId) this._renderTerminal();
  }

  _promptEchoHtml(pathTxt, cmd) {
    return `<div class="term-prompt-line"><span class="zp-b">┌──(</span><span class="zp-u">kali㉿hackrun</span><span class="zp-b">)-[</span><span class="zp-p">${this._escape(pathTxt)}</span><span class="zp-b">]</span></div><div class="term-line"><span class="zp-b">└─$</span> ${this._escape(cmd)}</div>`;
  }

  _renderTerminal() {
    const body = this.el.querySelector('#term-body');
    const titleEl = this.el.querySelector('#term-win-title');
    const tab = this._getActiveTab();
    if (!body || !tab) return;

    const pathTxt = this.fs.formatTilde(tab.cwd);
    if (titleEl) titleEl.textContent = `kali@hackrun: ${pathTxt}`;
    body.style.fontSize = `${this.termFontSize}px`;

    const linesHtml = tab.lines
      .map((l) =>
        l.html ? l.html : `<div class="term-line ${l.cls}">${this._escape(l.text)}</div>`
      )
      .join('');

    let inputRow = '';
    if (tab.busy && !tab.promptMode) {
      inputRow = `<div class="term-line dim">Running... (press Ctrl+C to stop)</div>`;
    } else if (tab.promptMode) {
      const inputType = tab.promptMode.secret ? 'password' : 'text';
      inputRow = `<div class="term-input-row"><span class="term-prompt">${this._escape(tab.promptMode.label)}</span><input id="term-live-input" class="term-input" type="${inputType}" spellcheck="false" autocomplete="off" /></div>`;
    } else {
      inputRow = `
        <div class="term-prompt-block">
          <div class="term-prompt-line"><span class="zp-b">┌──(</span><span class="zp-u">kali㉿hackrun</span><span class="zp-b">)-[</span><span class="zp-p">${this._escape(pathTxt)}</span><span class="zp-b">]</span></div>
          <div class="term-input-row"><span class="zp-b">└─$</span><input id="term-live-input" class="term-input" type="text" spellcheck="false" autocomplete="off" /></div>
        </div>`;
    }

    body.innerHTML = linesHtml + inputRow;
    body.scrollTop = body.scrollHeight;
    this._renderTabs();

    const inp = body.querySelector('#term-live-input');
    if (inp) {
      inp.addEventListener('keydown', (e) => this._handleTermKey(e, tab, inp));
      if (this.open && this.focusedWinId === 'term-win') {
        setTimeout(() => inp.focus(), 0);
      }
    }
  }

  _focusActiveInput() {
    const inp = this.el.querySelector('#term-live-input');
    if (inp) inp.focus();
  }

  _handleTermKey(e, tab, inp) {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      this._interruptTerminalTab(tab, inp);
      return;
    }

    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyL') {
      e.preventDefault();
      tab.lines = [];
      this._renderTerminal();
      return;
    }

    // Authentic Zsh/Bash readline shortcuts inside QTerminal
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyD' && !tab.promptMode && !inp.value) {
      e.preventDefault();
      this._closeActiveTab();
      return;
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyA') {
      e.preventDefault();
      inp.setSelectionRange(0, 0);
      return;
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyE') {
      e.preventDefault();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
      return;
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyU') {
      e.preventDefault();
      const pos = inp.selectionStart ?? inp.value.length;
      inp.value = inp.value.slice(pos);
      inp.setSelectionRange(0, 0);
      return;
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyK') {
      e.preventDefault();
      const pos = inp.selectionStart ?? inp.value.length;
      inp.value = inp.value.slice(0, pos);
      inp.setSelectionRange(pos, pos);
      return;
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyW') {
      e.preventDefault();
      const pos = inp.selectionStart ?? inp.value.length;
      const left = inp.value.slice(0, pos).replace(/\s+$/, '');
      const cut = left.lastIndexOf(' ') + 1;
      inp.value = left.slice(0, cut) + inp.value.slice(pos);
      inp.setSelectionRange(cut, cut);
      return;
    }

    if (e.key === 'Tab' && !tab.promptMode) {
      e.preventDefault();
      const res = autocompleteInput(inp.value, this.fs, tab.cwd);
      if (typeof res === 'string') {
        inp.value = res;
      } else if (res?.suggestions?.length) {
        this._appendLine(tab, res.suggestions.join('  '), 'dim');
      }
      return;
    }

    if (e.key === 'ArrowUp' && !tab.promptMode) {
      e.preventDefault();
      if (tab.history.length === 0) return;
      tab.histIdx = tab.histIdx < 0 ? tab.history.length - 1 : Math.max(0, tab.histIdx - 1);
      inp.value = tab.history[tab.histIdx];
      return;
    }

    if (e.key === 'ArrowDown' && !tab.promptMode) {
      e.preventDefault();
      if (tab.histIdx < 0) return;
      tab.histIdx += 1;
      if (tab.histIdx >= tab.history.length) {
        tab.histIdx = -1;
        inp.value = '';
      } else {
        inp.value = tab.history[tab.histIdx];
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const val = inp.value;
      if (tab.promptMode) {
        const handler = tab.promptMode.onAnswer;
        this._appendLine(tab, `${tab.promptMode.label}${tab.promptMode.secret ? '••••••••' : val}`, 'dim');
        tab.promptMode = null;
        handler(val);
        this._renderTerminal();
        return;
      }
      this._runLineInTab(tab, val);
    }
  }

  async _runLineInTab(tab, rawLine) {
    if (!tab) return;
    const trimmed = rawLine.trim();
    const pathTxt = this.fs.formatTilde(tab.cwd);
    tab.lines.push({ html: this._promptEchoHtml(pathTxt, rawLine) });

    if (!trimmed) {
      this._renderTerminal();
      return;
    }
    tab.history.push(trimmed);
    tab.histIdx = -1;

    const segments = splitChain(trimmed);
    for (const seg of segments) {
      const pipes = splitPipes(seg);
      const { cmdPart, target, append } = parseRedirect(pipes[0]);
      if (!cmdPart) continue;

      let outBuf = '';
      const ctx = {
        state: this.state,
        fs: this.fs,
        tab,
        print: (txt, cls = '') => {
          if (pipes.length > 1 || target) {
            outBuf += (outBuf ? '\n' : '') + txt;
          } else {
            this._appendLine(tab, txt, cls);
          }
        },
        clear: () => {
          tab.lines = [];
          this._renderTerminal();
        },
        setBusy: (b, onInterrupt = null) => {
          tab.busy = b;
          tab.onInterrupt = onInterrupt;
          this._renderTerminal();
        },
        prompt: (label, secret, onAnswer) => {
          tab.promptMode = { label, secret, onAnswer };
          this._renderTerminal();
        },
        openVnc: (opts) => this.openVncWindow(opts),
        openVncDialog: (opts) => this.openVncConnectDialog(opts),
        openVncAuth: (opts) => this.openVncAuthDialog(opts),
        openFiles: (dir) => this.openFiles(dir),
        openEditor: (fp) => this.openEditor(fp),
        openBrowser: (url) => this.openBrowser(url),
        openSettings: () => this._openApp('settings'),
        closeLaptop: () => this.setOpen(false),
        refreshFiles: () => this._renderFiles(),
      };

      await executeCommand(cmdPart, ctx);

      if (pipes.length > 1) {
        for (let i = 1; i < pipes.length; i++) {
          outBuf = applyPipeFilter(outBuf, pipes[i]);
        }
        if (target) {
          this._writeRedirect(tab, target, outBuf, append);
        } else if (outBuf) {
          this._appendLine(tab, outBuf);
        }
      } else if (target) {
        this._writeRedirect(tab, target, outBuf, append);
      }
    }
    this._renderTerminal();
  }

  _writeRedirect(tab, rawTarget, content, append) {
    const abs = this.fs.resolvePath(rawTarget, tab.cwd);
    const prev = append ? this.fs.getNode(abs)?.content || '' : '';
    const ok = this.fs.writeFile(abs, prev + content + '\n');
    if (!ok) this._appendLine(tab, `bash: ${rawTarget}: Permission denied`, 'err');
    else this._renderFiles();
  }

  _showTakeoverToast(st) {
    if (!this.toastEl) return;
    const sec = st.hackFinishSec ? ` • ${st.hackFinishSec.toFixed(1)}s` : '';
    this.toastEl.textContent = `BILLBOARD TAKEN OVER — ${st.siteImageName.toUpperCase()}${sec}`;
    this.toastEl.classList.remove('hidden');
    setTimeout(() => this.toastEl.classList.add('hidden'), 6000);
  }

  _escape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
