/**
 * Police Chase HUD, circular ARRESTING ring, red/blue edge strobe flash,
 * and end-state overlays (`WRECKED`, `YOU ARE ARRESTED`, `ESCAPED`).
 */
export class ChaseHud {
  constructor(callbacks = {}) {
    this.onRetryChase = callbacks.onRetryChase || (() => {});
    this.onRestartAll = callbacks.onRestartAll || (() => {});
    this.lastMode = 'idle';

    this._buildDom();
  }

  _buildDom() {
    this.edgeFlash = document.createElement('div');
    this.edgeFlash.id = 'chase-edge-flash';
    document.body.appendChild(this.edgeFlash);

    this.heatBar = document.createElement('div');
    this.heatBar.id = 'chase-heat-bar';
    this.heatBar.className = 'hidden';
    this.heatBar.innerHTML = `
      <span class="ch-strobe red"></span>
      <div class="ch-center">
        <div class="ch-title">POLICE PURSUIT • ESCAPE TO ANY GARAGE</div>
        <div class="ch-meta">
          <span id="ch-units">UNITS: 3</span>
          <span class="ch-dot">&bull;</span>
          <span id="ch-wave">HEAT ★</span>
          <span class="ch-dot">&bull;</span>
          <span id="ch-timer">00:00.0</span>
        </div>
      </div>
      <span class="ch-strobe blue"></span>
    `;
    document.body.appendChild(this.heatBar);

    this.arrestWrap = document.createElement('div');
    this.arrestWrap.id = 'chase-arrest-ring';
    this.arrestWrap.className = 'hidden';
    this.arrestWrap.innerHTML = `
      <svg viewBox="0 0 120 120" class="ar-svg">
        <circle cx="60" cy="60" r="50" class="ar-track" />
        <circle cx="60" cy="60" r="50" id="ar-fill" class="ar-fill" stroke-dasharray="314.16" stroke-dashoffset="314.16" />
      </svg>
      <div class="ar-label">
        <b>ARRESTING</b>
        <span>GAS IT TO ESCAPE!</span>
      </div>
    `;
    document.body.appendChild(this.arrestWrap);

    this.outcomeEl = document.createElement('div');
    this.outcomeEl.id = 'chase-outcome-overlay';
    this.outcomeEl.className = 'hidden';
    document.body.appendChild(this.outcomeEl);

    this.unitsEl = this.heatBar.querySelector('#ch-units');
    this.waveEl = this.heatBar.querySelector('#ch-wave');
    this.timerEl = this.heatBar.querySelector('#ch-timer');
    this.arFillEl = this.arrestWrap.querySelector('#ar-fill');
  }

  _fmtTime(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
  }

  update(st, flashRed = 0) {
    const chasing = st.mode === 'chasing';
    if (this._lastChasing !== chasing) {
      this._lastChasing = chasing;
      this.heatBar.classList.toggle('hidden', !chasing);
      this.edgeFlash.classList.toggle('active', chasing);
    }

    if (chasing) {
      const unitsTxt = `UNITS: ${st.unitCount}`;
      if (this._lastUnitsTxt !== unitsTxt) {
        this._lastUnitsTxt = unitsTxt;
        this.unitsEl.textContent = unitsTxt;
      }
      const waveTxt = `HEAT ${'★'.repeat(Math.min(5, st.waveLevel + 1))}`;
      if (this._lastWaveTxt !== waveTxt) {
        this._lastWaveTxt = waveTxt;
        this.waveEl.textContent = waveTxt;
      }
      const timeTxt = this._fmtTime(st.chaseTime);
      if (this._lastTimeTxt !== timeTxt) {
        this._lastTimeTxt = timeTxt;
        this.timerEl.textContent = timeTxt;
      }

      const closeGlow = st.closestDist < 42 ? Math.max(0.1, (1 - st.closestDist / 42) * 0.52) : 0;
      const op = Math.min(0.85, Math.max(closeGlow, flashRed)).toFixed(2);
      if (this._lastEdgeOp !== op) {
        this._lastEdgeOp = op;
        this.edgeFlash.style.opacity = op;
      }
    } else {
      const op = Math.min(0.85, flashRed).toFixed(2);
      if (this._lastEdgeOp !== op) {
        this._lastEdgeOp = op;
        this.edgeFlash.style.opacity = op;
      }
    }

    // Arrest progress ring
    const showArrest = chasing && st.arrestProgress > 0.03;
    if (this._lastShowArrest !== showArrest) {
      this._lastShowArrest = showArrest;
      this.arrestWrap.classList.toggle('hidden', !showArrest);
    }
    if (showArrest) {
      const offset = (314.16 * (1 - st.arrestProgress)).toFixed(1);
      if (this._lastArOffset !== offset) {
        this._lastArOffset = offset;
        this.arFillEl.style.strokeDashoffset = offset;
      }
    }

    if (st.mode === 'idle' && this.lastMode !== 'idle') {
      this.outcomeEl.classList.add('hidden');
    }
    this.lastMode = st.mode;
  }

  showOutcome(st, hackFinishSec = 0) {
    const mode = st.mode;
    let title = 'ESCAPED!';
    let sub = 'Safe inside the garage — pursuit lost.';
    let cls = 'win';

    if (mode === 'wrecked') {
      title = 'WRECKED';
      sub = 'Vehicle destroyed in pursuit.';
      cls = 'wrecked';
    } else if (mode === 'arrested') {
      title = 'YOU ARE ARRESTED';
      sub = 'Surrounded with nowhere left to run.';
      cls = 'arrested';
    } else if (st.wonGarage) {
      sub = `Safe inside ${st.wonGarage.label} — pursuit lost.`;
    }

    const hackTxt = hackFinishSec > 0 ? this._fmtTime(hackFinishSec) : '--:--.-';
    const escTxt = this._fmtTime(st.chaseTime);

    this.outcomeEl.className = `outcome-show ${cls}`;
    this.outcomeEl.innerHTML = `
      <div class="oc-card">
        <div class="oc-badge">${mode === 'escaped' ? 'MISSION COMPLETE' : 'BUSTED'}</div>
        <h2 class="oc-title">${title}</h2>
        <p class="oc-sub">${sub}</p>
        <div class="oc-stats">
          <div><small>HACK TIME</small><b>${hackTxt}</b></div>
          <div><small>ESCAPE TIME</small><b>${escTxt}</b></div>
          <div><small>TOP SPEED</small><b>${Math.round(st.topSpeedKmh)} km/h</b></div>
          <div><small>POLICE FORCE</small><b>${st.unitCount} UNITS</b></div>
        </div>
        <div class="oc-actions">
          ${
            mode !== 'escaped'
              ? `<button class="oc-btn primary" id="oc-retry-chase">RETRY ESCAPE</button>`
              : `<button class="oc-btn primary" id="oc-restart-all">PLAY AGAIN</button>`
          }
          <a class="oc-btn secondary" href="../">GARAGE LOBBY</a>
        </div>
      </div>
    `;

    this.outcomeEl.querySelector('#oc-retry-chase')?.addEventListener('click', () => {
      this.outcomeEl.classList.add('hidden');
      this.onRetryChase();
    });
    this.outcomeEl.querySelector('#oc-restart-all')?.addEventListener('click', () => {
      this.outcomeEl.classList.add('hidden');
      this.onRestartAll();
    });
  }
}
