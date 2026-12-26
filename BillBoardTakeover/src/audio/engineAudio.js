/**
 * Realistic Real-Time Combustion-Pulse Engine Synthesizer (AudioWorklet + Web Audio API)
 * Zero external audio files — synthesized directly from REAL firing orders & crank angles!
 *
 * Acoustic signatures (researched per engine):
 * - Toyota Supra MK5 (B58 3.0L I6 Turbo):   1-5-3-6-2-4, even 120°, smooth 3rd-order + twin-scroll spool
 * - Lamborghini Centenario (L539 6.5L V12): 1-12-4-9-2-11-6-7-3-10-5-8, dense 60°, F1-style 6th-order scream
 * - BMW M4 G82 (S58 3.0L Twin-Turbo I6):    1-5-3-6-2-4, subtle split-turbo phase + punchy M burbles
 * - BMW M4 F82 (S55 3.0L Twin-Turbo I6):    1-5-3-6-2-4, split mono-scroll asymmetry + metallic odd-order rasp
 * - Chevrolet Corvette C7 (LT1 6.2L V8):    1-8-4-3-6-5-7-2, cross-plane bank lope + deep 4th-order muscle roar
 * - Mazda RX-7 FD3S (13B Twin-Rotor):       3rd-order continuous port buzz + brap idle + twin-turbo shriek
 */

const WORKLET_CODE = `
class CombustionEngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.crankDeg = 0;
    this.rpm = 800;
    this.targetRpm = 800;
    this.throttle = 0;
    this.targetThrottle = 0;
    this.prevThrottle = 0;
    this.boost = 0;
    this.popTimer = 0;
    this.popCooldown = 0;
    this.orderPhase = 0;
    this.orderPhase2 = 0;
    this.subPhase = 0;
    this.turboPhase = 0;
    this.flutterPhase = 0;
    this.flutterAmp = 0;

    // Default safe profile (replaced immediately by setProfile message)
    this.profile = {
      type: 'i6_b58',
      idleRpm: 760,
      redlineRpm: 6900,
      firingAngles: [0, 120, 240, 360, 480, 600],
      firingGains: [1, 1, 1, 1, 1, 1],
      firingBanks: [0, 0, 0, 0, 0, 0],
      orderMult: 3.0,
      subMult: 1.5,
      orderMix: 0.34,
      subMix: 0.18,
      pulseDecay: 145,
      snapDecay: 480,
      snapAmt: 0.32,
      raspAmt: 0.16,
      bodyHz: 115,
      drive: 2.0,
      turboLevel: 0.36,
      turboBaseHz: 2400,
      turboTopHz: 6200,
      burbleLevel: 0.38,
      bankDelaySamples: 14,
      brapMode: 0,
      lopeMode: 0,
    };

    // Pre-allocated combustion pulse pool (ZERO GC inside process()!)
    this.maxPulses = 24;
    this.pulses = [];
    for (let i = 0; i < this.maxPulses; i++) {
      this.pulses.push({ active: 0, age: 0, amp: 0, bank: 0, phase: 0, freq: 110, isPop: 0 });
    }
    this.pulseIdx = 0;

    // Tiny bank-asymmetry delay buffer for realistic dual-bank exhaust depth
    this.delayLen = 64;
    this.delayBuf = new Float32Array(this.delayLen);
    this.delayIdx = 0;

    this.noiseState = 0x1234567;

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === 'profile') {
        this.profile = msg.profile;
        this.rpm = msg.profile.idleRpm;
        this.targetRpm = msg.profile.idleRpm;
        this.crankDeg = 0;
        for (let i = 0; i < this.maxPulses; i++) this.pulses[i].active = 0;
      } else if (msg.type === 'state') {
        this.targetRpm = msg.rpm;
        this.targetThrottle = msg.throttle;
        if (msg.liftPop && this.profile.burbleLevel > 0.05) {
          this.popTimer = Math.max(this.popTimer, 0.55 + this.profile.burbleLevel * 0.45);
          if (this.profile.turboLevel > 0.15) {
            this.flutterAmp = Math.min(1, this.boost * 1.15);
          }
        }
      }
    };
  }

  _rand() {
    // Fast deterministic xorshift noise (-1..+1)
    let x = this.noiseState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.noiseState = x;
    return ((x >>> 0) / 2147483647.5) - 1.0;
  }

  _spawnPulse(amp, bank, isPop) {
    const p = this.pulses[this.pulseIdx];
    this.pulseIdx = (this.pulseIdx + 1) % this.maxPulses;
    const pr = this.profile;
    const rpmFrac = Math.max(0, Math.min(1, (this.rpm - pr.idleRpm) / Math.max(1000, pr.redlineRpm - pr.idleRpm)));
    p.active = 1;
    p.age = 0;
    p.amp = amp;
    p.bank = bank;
    p.phase = 0;
    p.isPop = isPop ? 1 : 0;
    const jitter = 1.0 + this._rand() * (isPop ? 0.25 : 0.04);
    p.freq = (isPop ? 92 : pr.bodyHz * (0.72 + rpmFrac * 1.25)) * jitter;
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const out = output[0];
    const pr = this.profile;
    const sr = sampleRate;
    const dt = 1.0 / sr;
    const angles = pr.firingAngles;
    const gains = pr.firingGains;
    const banks = pr.firingBanks;
    const numCyl = angles.length;
    const rpmSpan = Math.max(1000, pr.redlineRpm - pr.idleRpm);
    const delayOff = Math.max(1, Math.min(this.delayLen - 1, pr.bankDelaySamples | 0));

    for (let i = 0; i < out.length; i++) {
      // Smooth continuous RPM & throttle tracking (zero zipper noise!)
      this.rpm += (this.targetRpm - this.rpm) * 0.0022;
      this.throttle += (this.targetThrottle - this.throttle) * (this.targetThrottle > this.throttle ? 0.0038 : 0.0018);

      const rpmFrac = Math.max(0, Math.min(1, (this.rpm - pr.idleRpm) / rpmSpan));
      const f0 = this.rpm / 60.0; // fundamental crank revolutions/sec

      // Boost / turbo spool inertia
      const targetBoost = (this.throttle > 0.22 && rpmFrac > 0.14)
        ? Math.min(1, rpmFrac * 1.15) * this.throttle
        : 0;
      this.boost += (targetBoost - this.boost) * (targetBoost > this.boost ? 0.00055 : 0.0016);

      // Advance 720-degree 4-stroke crankshaft angle
      const oldDeg = this.crankDeg;
      const newDeg = oldDeg + this.rpm * 6.0 * dt;
      const wrapped = newDeg >= 720.0;
      this.crankDeg = wrapped ? newDeg - 720.0 : newDeg;

      // Trigger real firing-order combustion events
      for (let c = 0; c < numCyl; c++) {
        const a = angles[c];
        const hit = wrapped
          ? (a >= oldDeg || a < this.crankDeg)
          : (a >= oldDeg && a < this.crankDeg);
        if (hit) {
          let g = gains[c];
          // Authentic rotary street-port low-RPM "brap-brap" cadence
          if (pr.brapMode && rpmFrac < 0.28) {
            const blend = 1.0 - rpmFrac / 0.28;
            g = g * (1.0 - blend) + ((c % 2 === 0 ? 1.45 : 0.30) * blend);
          }
          // Subtle cross-plane V8 lope accent at idle/low RPM
          if (pr.lopeMode && rpmFrac < 0.30) {
            g *= 1.0 + (1.0 - rpmFrac / 0.30) * (c === 0 || c === 3 || c === 5 ? 0.32 : -0.16);
          }
          const loadAmp = 0.38 + this.throttle * 0.72 + rpmFrac * 0.22;
          this._spawnPulse(g * loadAmp, banks[c], false);
        }
      }

      // Organic overrun exhaust pops & burbles strictly on lift-off!
      if (this.popTimer > 0) {
        this.popTimer -= dt;
        this.popCooldown -= dt;
        if (this.popCooldown <= 0 && this.throttle < 0.16 && rpmFrac > 0.20) {
          this._spawnPulse(0.65 + Math.random() * 0.55 * pr.burbleLevel, 1, true);
          this.popCooldown = 0.045 + Math.random() * 0.095;
        }
      }

      // Sum active combustion pulses (Split dual exhaust banks)
      let bankA = 0.0;
      let bankB = 0.0;
      const noise = this._rand();
      const bodyDecay = pr.pulseDecay * (0.85 + rpmFrac * 0.75);
      const snapDecay = pr.snapDecay * (0.9 + rpmFrac * 0.45);

      for (let k = 0; k < this.maxPulses; k++) {
        const p = this.pulses[k];
        if (!p.active) continue;
        p.age += dt;
        if (p.age > (p.isPop ? 0.09 : 0.075)) {
          p.active = 0;
          continue;
        }
        p.phase += p.freq * 6.2831853 * dt;
        const bodyEnv = Math.exp(-p.age * (p.isPop ? 68 : bodyDecay));
        const snapEnv = Math.exp(-p.age * (p.isPop ? 210 : snapDecay));
        const sample =
          (Math.sin(p.phase) * bodyEnv * (p.isPop ? 0.55 : 0.78)) +
          (noise * snapEnv * (p.isPop ? 1.25 : pr.snapAmt * (0.45 + this.throttle * 0.85)));
        const val = sample * p.amp;
        if (p.bank === 0) bankA += val;
        else bankB += val;
      }

      // Micro-delay Bank B for realistic uneven dual-manifold depth
      this.delayBuf[this.delayIdx] = bankB;
      const readIdx = (this.delayIdx - delayOff + this.delayLen) % this.delayLen;
      const bankBDel = this.delayBuf[readIdx];
      this.delayIdx = (this.delayIdx + 1) % this.delayLen;

      // Dominant continuous exhaust-order harmonic wave (makes high RPM scream cleanly!)
      const orderHz = f0 * pr.orderMult;
      this.orderPhase += orderHz * 6.2831853 * dt;
      if (this.orderPhase > 62.831853) this.orderPhase -= 62.831853;

      this.orderPhase2 += orderHz * 2.0 * 6.2831853 * dt;
      if (this.orderPhase2 > 62.831853) this.orderPhase2 -= 62.831853;

      this.subPhase += f0 * pr.subMult * 6.2831853 * dt;
      if (this.subPhase > 62.831853) this.subPhase -= 62.831853;

      const loadScale = 0.25 + this.throttle * 0.75;
      const raspWave = Math.sin(this.orderPhase * 1.5) * pr.raspAmt * (0.3 + rpmFrac * 0.9);
      const harmonicCore =
        (Math.sin(this.orderPhase) * pr.orderMix +
          Math.sin(this.orderPhase2) * (pr.orderMix * 0.42 + rpmFrac * 0.14) +
          Math.sin(this.subPhase) * pr.subMix +
          raspWave) * loadScale * (0.35 + rpmFrac * 0.85);

      // Turbo spool whistle & wastegate flutter chirp
      let turboSig = 0;
      if (pr.turboLevel > 0.01) {
        const turboHz = pr.turboBaseHz + (pr.turboTopHz - pr.turboBaseHz) * Math.max(this.boost, rpmFrac * 0.55);
        this.turboPhase += turboHz * 6.2831853 * dt;
        if (this.turboPhase > 62.831853) this.turboPhase -= 62.831853;
        turboSig += Math.sin(this.turboPhase) * this.boost * pr.turboLevel * 0.16;

        if (this.flutterAmp > 0.01) {
          this.flutterAmp *= 0.99972;
          this.flutterPhase += 28.0 * 6.2831853 * dt;
          const gate = Math.max(0, Math.sin(this.flutterPhase));
          turboSig += Math.sin(this.turboPhase * 0.82) * gate * this.flutterAmp * pr.turboLevel * 0.20;
        }
      }

      // Warm exhaust manifold saturation (thick realistic roar, never digital clipping!)
      const raw = (bankA + bankBDel) * 0.26 + harmonicCore * 0.55;
      const drive = pr.drive * (0.65 + this.throttle * 0.65 + rpmFrac * 0.35);
      out[i] = Math.tanh(raw * drive) * 0.52 + turboSig;
    }

    return true;
  }
}

registerProcessor('combustion-engine-processor', CombustionEngineProcessor);
`;

export const ENGINE_PROFILES = {
  supra_mk5: {
    type: 'i6_b58',
    idleRpm: 760,
    redlineRpm: 6900,
    // B58 3.0L Inline-6 firing order 1-5-3-6-2-4 (even 120° unified twin-scroll manifold)
    firingAngles: [0, 120, 240, 360, 480, 600],
    firingGains: [1.0, 0.98, 1.02, 0.99, 1.01, 0.98],
    firingBanks: [0, 0, 0, 0, 0, 0],
    orderMult: 3.0,
    subMult: 1.5,
    orderMix: 0.36,
    subMix: 0.24,
    pulseDecay: 138,
    snapDecay: 520,
    snapAmt: 0.26,
    raspAmt: 0.12,
    bodyHz: 112,
    drive: 2.1,
    filterBase: 460,
    filterPeak: 3100,
    peakFreq: 210,
    peakGain: 4.5,
    turboLevel: 0.48,
    turboBaseHz: 2500,
    turboTopHz: 6600,
    burbleLevel: 0.42,
    bankDelaySamples: 8,
    brapMode: 0,
    lopeMode: 0,
    masterVol: 0.26,
  },
  centenario: {
    type: 'v12_l539',
    idleRpm: 920,
    redlineRpm: 8500,
    // L539 6.5L 60° V12 firing order 1-12-4-9-2-11-6-7-3-10-5-8 (dense even 60° dual banks)
    firingAngles: [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660],
    firingGains: [1.0, 0.96, 1.02, 0.97, 1.0, 0.95, 1.02, 0.97, 1.0, 0.96, 1.01, 0.98],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    orderMult: 6.0,
    subMult: 3.0,
    orderMix: 0.48,
    subMix: 0.14,
    pulseDecay: 210,
    snapDecay: 640,
    snapAmt: 0.30,
    raspAmt: 0.22,
    bodyHz: 165,
    drive: 2.3,
    filterBase: 720,
    filterPeak: 5800,
    peakFreq: 680,
    peakGain: 5.0,
    turboLevel: 0.0,
    turboBaseHz: 0,
    turboTopHz: 0,
    burbleLevel: 0.28,
    bankDelaySamples: 10,
    brapMode: 0,
    lopeMode: 0,
    masterVol: 0.22,
  },
  m4_g82: {
    type: 'i6_s58',
    idleRpm: 800,
    redlineRpm: 7200,
    // S58 3.0L Twin-Turbo Inline-6 (slight twin-turbo bank phase split)
    firingAngles: [0, 117, 242, 357, 483, 598],
    firingGains: [1.04, 0.94, 1.06, 0.96, 1.03, 0.95],
    firingBanks: [0, 1, 0, 1, 0, 1],
    orderMult: 3.0,
    subMult: 1.5,
    orderMix: 0.34,
    subMix: 0.26,
    pulseDecay: 152,
    snapDecay: 480,
    snapAmt: 0.38,
    raspAmt: 0.34,
    bodyHz: 122,
    drive: 2.4,
    filterBase: 520,
    filterPeak: 3800,
    peakFreq: 310,
    peakGain: 5.2,
    turboLevel: 0.36,
    turboBaseHz: 2700,
    turboTopHz: 6800,
    burbleLevel: 0.72,
    bankDelaySamples: 16,
    brapMode: 0,
    lopeMode: 0,
    masterVol: 0.26,
  },
  m4_f82: {
    type: 'i6_s55',
    idleRpm: 830,
    redlineRpm: 7500,
    // S55 3.0L Twin-Turbo Inline-6 (stronger mono-scroll split -> signature metallic rasp!)
    firingAngles: [0, 108, 246, 352, 488, 592],
    firingGains: [1.14, 0.84, 1.12, 0.86, 1.10, 0.88],
    firingBanks: [0, 1, 0, 1, 0, 1],
    orderMult: 3.0,
    subMult: 1.5,
    orderMix: 0.30,
    subMix: 0.16,
    pulseDecay: 175,
    snapDecay: 420,
    snapAmt: 0.50,
    raspAmt: 0.62,
    bodyHz: 138,
    drive: 2.75,
    filterBase: 640,
    filterPeak: 4600,
    peakFreq: 980,
    peakGain: 6.0,
    turboLevel: 0.32,
    turboBaseHz: 2900,
    turboTopHz: 7100,
    burbleLevel: 0.92,
    bankDelaySamples: 26,
    brapMode: 0,
    lopeMode: 0,
    masterVol: 0.23,
  },
  corvette_c7: {
    type: 'v8_lt1',
    idleRpm: 650,
    redlineRpm: 6600,
    // LT1 6.2L Cross-plane V8 firing order 1-8-4-3-6-5-7-2 (L-R-R-L-R-L-L-R bank cadence!)
    firingAngles: [0, 90, 180, 270, 360, 450, 540, 630],
    firingGains: [1.18, 0.86, 0.96, 1.24, 0.82, 1.18, 1.06, 0.78],
    firingBanks: [0, 1, 1, 0, 1, 0, 0, 1],
    orderMult: 4.0,
    subMult: 2.0,
    orderMix: 0.28,
    subMix: 0.44,
    pulseDecay: 105,
    snapDecay: 390,
    snapAmt: 0.44,
    raspAmt: 0.26,
    bodyHz: 84,
    drive: 2.65,
    filterBase: 360,
    filterPeak: 2850,
    peakFreq: 135,
    peakGain: 6.5,
    turboLevel: 0.0,
    turboBaseHz: 0,
    turboTopHz: 0,
    burbleLevel: 0.56,
    bankDelaySamples: 22,
    brapMode: 0,
    lopeMode: 1,
    masterVol: 0.29,
  },
  rx7: {
    type: 'rotary_13b',
    idleRpm: 950,
    redlineRpm: 8800,
    // 13B Twin-Rotor Wankel (3 power strokes per eccentric shaft rev + street-port brap!)
    firingAngles: [0, 120, 240, 360, 480, 600],
    firingGains: [1.28, 0.62, 1.25, 0.60, 1.26, 0.62],
    firingBanks: [0, 1, 0, 1, 0, 1],
    orderMult: 3.0,
    subMult: 6.0,
    orderMix: 0.42,
    subMix: 0.24,
    pulseDecay: 225,
    snapDecay: 580,
    snapAmt: 0.42,
    raspAmt: 0.58,
    bodyHz: 178,
    drive: 2.55,
    filterBase: 680,
    filterPeak: 5400,
    peakFreq: 1180,
    peakGain: 5.5,
    turboLevel: 0.52,
    turboBaseHz: 3100,
    turboTopHz: 7800,
    burbleLevel: 0.96,
    bankDelaySamples: 12,
    brapMode: 1,
    lopeMode: 0,
    masterVol: 0.22,
  },
};

export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.worklet = null;
    this.peakFilter = null;
    this.lowpass = null;
    this.master = null;
    this.profile = ENGINE_PROFILES.supra_mk5;
    this.muted = false;
    this.started = false;
    this.starting = false;
    this.prevThrottle = 0;
    this.smoothRpm = 760;
    this.lastSendTime = 0;
  }

  async startForCar(carId) {
    this.profile = ENGINE_PROFILES[carId] || ENGINE_PROFILES.supra_mk5;
    this.smoothRpm = this.profile.idleRpm;

    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch {}
      }
      if (this.worklet) {
        this.worklet.port.postMessage({ type: 'profile', profile: this.profile });
      }
      this._syncFilters(0, 0);
      this.started = true;
      return;
    }
    if (this.starting) return;
    this.starting = true;

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !window.AudioWorkletNode) {
        this.starting = false;
        return;
      }

      const ctx = new AC({ latencyHint: 'interactive' });
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);

      const node = new AudioWorkletNode(ctx, 'combustion-engine-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });

      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = this.profile.peakFreq;
      peak.Q.value = 1.65;
      peak.gain.value = this.profile.peakGain;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = this.profile.filterBase;
      lowpass.Q.value = 1.15;

      const master = ctx.createGain();
      master.gain.value = 0.0;

      node.connect(peak);
      peak.connect(lowpass);
      lowpass.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.worklet = node;
      this.peakFilter = peak;
      this.lowpass = lowpass;
      this.master = master;

      node.port.postMessage({ type: 'profile', profile: this.profile });
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch {}
      }
      this.started = true;
    } catch (err) {
      console.warn('EngineAudio init skipped:', err);
    } finally {
      this.starting = false;
    }
  }

  _syncFilters(rpmFrac, throttle) {
    if (!this.ctx || !this.lowpass || !this.peakFilter || !this.master) return;
    const p = this.profile;
    const now = this.ctx.currentTime;

    const cutoff =
      p.filterBase +
      (p.filterPeak - p.filterBase) * Math.pow(rpmFrac, 0.85) * (0.45 + throttle * 0.55) +
      throttle * 420;
    this.lowpass.frequency.setTargetAtTime(Math.min(11000, cutoff), now, 0.04);

    const pk = p.peakFreq * (0.85 + rpmFrac * 0.9);
    this.peakFilter.frequency.setTargetAtTime(pk, now, 0.05);
    this.peakFilter.gain.setTargetAtTime(p.peakGain * (0.65 + throttle * 0.45), now, 0.05);

    const targetGain = this.muted
      ? 0.0
      : p.masterVol * (0.28 + rpmFrac * 0.46 + throttle * 0.42);
    this.master.gain.setTargetAtTime(targetGain, now, 0.055);
  }

  /**
   * Call every frame with TRUE speed & pedal state so sound ALWAYS matches acceleration:
   * - Stopped & idle -> quiet steady idle purr (NEVER stuck revving!)
   * - Holding W -> pitch, exhaust roar & turbo whistle climb continuously!
   * - Lifting off W at higher RPM -> organic overrun exhaust crackle pops + smooth decay!
   */
  update(speedMs, maxSpeedMs, isForwardHeld, isReverseHeld, isBraking, dt = 0.016) {
    if (!this.started || !this.worklet || !this.ctx) return;

    const p = this.profile;
    const absSpd = Math.abs(speedMs);
    const speedFrac = Math.max(0, Math.min(1, absSpd / Math.max(10, maxSpeedMs)));

    // True throttle pedal directly from user input (never inverted!)
    let throttle = 0;
    if (isForwardHeld && !isBraking) {
      throttle = 1.0;
    } else if (isReverseHeld && speedMs <= 0.4) {
      throttle = 0.52;
    } else if (isBraking && absSpd > 1.0) {
      throttle = 0.0;
    }

    // Continuous realistic RPM tied tightly to real vehicle speed + load
    let targetRpm;
    if (absSpd < 0.35 && throttle < 0.1) {
      // Truly stopped -> always drop cleanly to quiet idle!
      targetRpm = p.idleRpm;
    } else if (speedMs < -0.3) {
      targetRpm = p.idleRpm + Math.min(1, absSpd / 13) * (p.redlineRpm - p.idleRpm) * 0.58;
    } else {
      // Smooth continuous acceleration climb across the full speed range (zero sudden fake drop!)
      // Subtle gear-step feel strictly upward while W is held and car is moving fast
      const baseCurve = Math.pow(speedFrac, 0.78);
      const gearLift = throttle * (p.redlineRpm - p.idleRpm) * 0.12;
      targetRpm = p.idleRpm + baseCurve * (p.redlineRpm - p.idleRpm) * 0.90 + gearLift;
      if (isBraking) targetRpm = Math.max(p.idleRpm, targetRpm * 0.78);
    }
    targetRpm = Math.max(p.idleRpm, Math.min(p.redlineRpm * 1.02, targetRpm));

    // Responsive climb when accelerating, smooth natural drop when lifting off / braking
    const rate = targetRpm > this.smoothRpm ? 6.2 : isBraking ? 7.5 : 3.2;
    this.smoothRpm += (targetRpm - this.smoothRpm) * Math.min(1, dt * rate);

    const rpmFrac = Math.max(0, Math.min(1, (this.smoothRpm - p.idleRpm) / Math.max(1000, p.redlineRpm - p.idleRpm)));

    // Trigger authentic exhaust pops strictly on sudden lift-off at higher RPM
    const liftPop = this.prevThrottle > 0.65 && throttle < 0.15 && rpmFrac > 0.25;
    this.prevThrottle = throttle;

    const nowMs = performance.now();
    if (nowMs - this.lastSendTime > 16) {
      this.lastSendTime = nowMs;
      this.worklet.port.postMessage({
        type: 'state',
        rpm: this.smoothRpm,
        throttle,
        liftPop,
      });
    }

    this._syncFilters(rpmFrac, throttle);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx && this.muted) {
      this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.04);
    }
  }

  stop() {
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.06);
    }
  }
}
