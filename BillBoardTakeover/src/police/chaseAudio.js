/**
 * Ultra-lightweight spatial Police Chase Siren (Hardware LFO FM Wail <-> Yelp):
 * - NO ambulance discrete Hi-Lo! Uses continuous FM frequency-modulated sweeps
 *   matching real police electronic sirens:
 *     - Far (> 65m):  Classic slow WAIL  (~0.30 Hz sweep, 680 - 1620 Hz)
 *     - Close (< 30m): Urgent fast YELP  (~2.8 - 3.3 Hz sweep, 760 - 1660 Hz)
 * - Real distance rolloff, air-absorption lowpass muffling, Left/Right stereo pan
 *   & Doppler shift anchored to the CLOSEST active police car!
 * - Strictly 1 shared voice (hardware audio-thread LFO), created lazily only during
 *   pursuit, parameter updates throttled to ~15 Hz -> 0.00ms frame lag!
 */
export class ChaseAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.started = false;
    this.muted = false;

    // Lazy single shared siren voice (zero cost during normal driving!)
    this.sirenReady = false;
    this.sirenActive = false;
    this.oscMain = null;
    this.oscSub = null;
    this.oscMainGain = null;
    this.oscSubGain = null;
    this.lfo = null;
    this.lfoGain = null;
    this.lfoSubGain = null;
    this.hornFilter = null;
    this.distFilter = null;
    this.panner = null;
    this.sirenGain = null;

    this.lastEmitMs = 0;
  }

  ensureContext(existingCtx = null) {
    if (this.started && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = existingCtx || (AC ? new AC() : null);
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.36;
      this.master.connect(this.ctx.destination);
      this.started = true;
      return true;
    } catch {
      return false;
    }
  }

  _initSirenVoice() {
    if (this.sirenReady || !this.ctx || !this.master) return this.sirenReady;
    try {
      const now = this.ctx.currentTime;

      // Primary electronic siren driver (smooth sine -> realistic PA wail/yelp, never harsh buzz!)
      this.oscMain = this.ctx.createOscillator();
      this.oscMain.type = 'sine';
      this.oscMain.frequency.setValueAtTime(1150, now);

      // Subtle triangle octave-lower body for realistic outdoor speaker weight when close
      this.oscSub = this.ctx.createOscillator();
      this.oscSub.type = 'triangle';
      this.oscSub.frequency.setValueAtTime(575, now);

      // Hardware audio-thread LFO sweeping pitch continuously (Wail <-> Yelp)
      this.lfo = this.ctx.createOscillator();
      this.lfo.type = 'sine';
      this.lfo.frequency.setValueAtTime(0.32, now); // starts as classic distant Wail

      this.lfoGain = this.ctx.createGain();
      this.lfoGain.gain.setValueAtTime(470, now); // sweeps ~680..1620 Hz

      this.lfoSubGain = this.ctx.createGain();
      this.lfoSubGain.gain.setValueAtTime(235, now);

      this.lfo.connect(this.lfoGain);
      this.lfoGain.connect(this.oscMain.frequency);
      this.lfo.connect(this.lfoSubGain);
      this.lfoSubGain.connect(this.oscSub.frequency);

      this.oscMainGain = this.ctx.createGain();
      this.oscMainGain.gain.value = 0.85;
      this.oscSubGain = this.ctx.createGain();
      this.oscSubGain.gain.value = 0.14;

      // Roof-mounted PA horn bandpass (gives genuine road-speaker tone instead of pure synth beep)
      this.hornFilter = this.ctx.createBiquadFilter();
      this.hornFilter.type = 'bandpass';
      this.hornFilter.frequency.value = 1150;
      this.hornFilter.Q.value = 0.72;

      // Air-absorption lowpass (bright & piercing close, muffled & distant far away!)
      this.distFilter = this.ctx.createBiquadFilter();
      this.distFilter.type = 'lowpass';
      this.distFilter.frequency.value = 1400;
      this.distFilter.Q.value = 0.55;

      // Real Left/Right stereo position from the closest police car
      this.panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;

      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0.0001;

      this.oscMain.connect(this.oscMainGain);
      this.oscSub.connect(this.oscSubGain);
      this.oscMainGain.connect(this.hornFilter);
      this.oscSubGain.connect(this.hornFilter);
      this.hornFilter.connect(this.distFilter);
      if (this.panner) {
        this.distFilter.connect(this.panner);
        this.panner.connect(this.sirenGain);
      } else {
        this.distFilter.connect(this.sirenGain);
      }
      this.sirenGain.connect(this.master);

      this.oscMain.start(now);
      this.oscSub.start(now);
      this.lfo.start(now);
      this.sirenReady = true;
      return true;
    } catch {
      return false;
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Updates the single shared spatial police Wail/Yelp siren from the closest unit.
   */
  updateSiren(_dt, active, minDist = 999, unitCount = 0, arrestProg = 0, stereoPan = 0, closingSpeed = 0) {
    if (!active || unitCount <= 0 || this.muted || !this.ctx || !this.master || minDist > 235) {
      if (this.sirenReady && this.sirenActive && this.ctx && this.sirenGain) {
        this.sirenActive = false;
        this.sirenGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.16);
      }
      return;
    }

    if (!this._initSirenVoice()) return;
    if (this.ctx.state === 'suspended') return;
    this.sirenActive = true;

    // Throttle AudioParam updates to ~15 Hz (hardware LFO runs smoothly at full 48kHz!)
    const nowMs = performance.now();
    if (nowMs - this.lastEmitMs < 66) return;
    this.lastEmitMs = nowMs;

    const t = this.ctx.currentTime;
    const dist = Math.max(2, minDist);

    // Distance-driven Wail -> Yelp transition (far highway Wail, close high-speed chase Yelp!)
    let lfoRate = 0.30; // far Wail (~3.3s cycle)
    let centerFreq = 1150;
    let sweepDev = 470; // 680 - 1620 Hz

    if (dist < 30) {
      // Close high-urgency chase YELP ("WOO-EE-WOO-EE"!)
      lfoRate = 2.75 + (1 - dist / 30) * 0.55 + arrestProg * 0.35;
      centerFreq = 1210;
      sweepDev = 450; // 760 - 1660 Hz
    } else if (dist < 68) {
      // Smooth urgent escalation as cops close in
      const f = 1 - (dist - 30) / 38;
      lfoRate = 0.32 + f * f * 2.4;
      centerFreq = 1150 + f * 60;
      sweepDev = 470 - f * 20;
    }

    // Subtle real Doppler pitch shift (higher closing in, lower pulling away)
    const doppler = Math.max(0.91, Math.min(1.09, 1 + closingSpeed * 0.0022));

    this.lfo.frequency.setTargetAtTime(lfoRate, t, 0.22);
    this.oscMain.frequency.setTargetAtTime(centerFreq * doppler, t, 0.09);
    this.oscSub.frequency.setTargetAtTime(centerFreq * 0.5 * doppler, t, 0.09);
    this.lfoGain.gain.setTargetAtTime(sweepDev * doppler, t, 0.14);
    this.lfoSubGain.gain.setTargetAtTime(sweepDev * 0.5 * doppler, t, 0.14);

    // Real inverse-distance attenuation curve
    const atten = 1 / (1 + Math.pow(dist / 24, 1.45));
    const edgeFade = dist > 175 ? Math.max(0, 1 - (dist - 175) / 60) : 1;
    const targetVol = Math.min(0.46, Math.max(0.0001, atten * edgeFade * 0.54));

    // Distance air-absorption muffling
    const cutoff = 620 + atten * 2650;
    const pan = Math.max(-0.9, Math.min(0.9, stereoPan));

    this.sirenGain.gain.setTargetAtTime(targetVol, t, 0.07);
    this.distFilter.frequency.setTargetAtTime(cutoff, t, 0.09);
    if (this.panner) {
      this.panner.pan.setTargetAtTime(pan, t, 0.07);
    }
  }

  playAlertSting() {
    if (!this.ctx || !this.master || this.muted) return;
    // Quick rising police chirp sweep when pursuit activates
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t0);
    osc.frequency.exponentialRampToValueAtTime(1580, t0 + 0.22);
    osc.frequency.exponentialRampToValueAtTime(740, t0 + 0.44);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.46);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.48);
  }

  _playTone(freq, dur, gainVal, type = 'triangle', delay = 0) {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playExplosion() {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.75);
    subG.gain.setValueAtTime(0.7, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(subG);
    subG.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.95);
  }

  playArrestBuzzer() {
    this._playTone(220, 0.28, 0.24, 'triangle', 0);
    this._playTone(165, 0.42, 0.26, 'triangle', 0.2);
  }

  playFireworkPop() {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.16);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(g);
    g.connect(this.master);
    src.start(now);
  }

  playVictoryFanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._playTone(f, 0.45, 0.16, 'triangle', i * 0.1);
    });
  }

  stopAll() {
    this.sirenActive = false;
    if (this.sirenReady && this.ctx && this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }
}
