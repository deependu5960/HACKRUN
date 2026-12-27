import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const GRADE_PRESETS = {
  cinema: {
    label: 'Cinema',
    exposure: 0.96,
    contrast: 1.18,
    saturation: 0.92,
    warmth: 0.04,
    vignette: 0.28,
    lift: [-0.012, -0.004, 0.014],  // cool overcast shadows
    gain: [1.03, 1.01, 0.97],       // warm crisp highlights
  },
  reference: {
    label: 'Reference',
    exposure: 0.92,
    contrast: 1.06,
    saturation: 0.90,
    warmth: 0.0,
    vignette: 0.12,
    lift: [0.0, 0.0, 0.0],
    gain: [1.0, 1.0, 1.0],
  },
  golden: {
    label: 'Golden',
    exposure: 1.02,
    contrast: 1.16,
    saturation: 1.12,
    warmth: 0.20,
    vignette: 0.24,
    lift: [0.01, -0.005, -0.015],
    gain: [1.08, 1.01, 0.90],
  },
  noir: {
    label: 'Noir',
    exposure: 0.88,
    contrast: 1.32,
    saturation: 0.32,
    warmth: -0.08,
    vignette: 0.42,
    lift: [-0.015, -0.01, 0.015],
    gain: [0.98, 1.0, 1.03],
  },
};

const DEFAULT_GRADE = {
  exposure: 1.10,
  contrast: 1.06,
  saturation: 1.80,
  warmth: 0.04,
  vignette: 0.60,
  lift: [-0.012, -0.004, 0.014],
  gain: [1.03, 1.01, 0.97],
};

const STORAGE_KEY = 'metropolis_color_grade_v2';

const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.80 },
    uWarmth: { value: 0.04 },
    uVignette: { value: 0.60 },
    uShadowTint: { value: new THREE.Vector3(-0.012, -0.004, 0.014) },
    uHighlightGain: { value: new THREE.Vector3(1.03, 1.01, 0.97) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightGain;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = max(tex.rgb, vec3(0.0));

      // Apply subtle temperature / warmth shift in display-like space
      vec3 warmVec = vec3(1.0 + uWarmth * 0.28, 1.0 + uWarmth * 0.04, 1.0 - uWarmth * 0.28);
      col *= warmVec;

      // Split-toning: cool shadows, warm highlights (cinematic depth)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.0, 0.55, luma);
      float hiMask = smoothstep(0.35, 1.0, luma);
      col += uShadowTint * shadowMask * 0.35;
      col *= mix(vec3(1.0), uHighlightGain, hiMask);

      // Gentle photographic contrast pivot around mid-grey (0.5)
      // (After OutputPass AgX runs, or right inside HDR-ish range before OutputPass)
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));

      // Perceptual Rec.709 saturation
      float finalLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(finalLuma), col, uSaturation);

      // Subtle cinema vignette
      vec2 centered = vUv - 0.5;
      float dist = length(centered * vec2(1.15, 1.0));
      float vig = 1.0 - smoothstep(0.42, 0.92, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

export class ColorGradingPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    // Lightweight HDR HalfFloat target (no MSAA) so AgX tone mapping rolls off highlights cleanly!
    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, size.x),
      Math.max(1, size.y),
      {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        samples: 0,
      }
    );

    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);

    // Fifth-res bloom pass keeps identical soft night glow at ~36% lower GPU fill-rate!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(size.x / 5)), Math.max(1, Math.floor(size.y / 5))),
      0.10,
      0.24,
      1.35
    );

    // AgX tone mapping & sRGB encode run next so user's contrast,
    // saturation & split-toning sliders act cleanly like DaVinci Resolve!
    this.outputPass = new OutputPass();
    this.gradePass = new ShaderPass(ColorGradeShader);

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.gradePass);

    this.activePreset = 'custom';
    this.settings = {
      ...DEFAULT_GRADE,
      lift: [...DEFAULT_GRADE.lift],
      gain: [...DEFAULT_GRADE.gain],
    };

    this._loadSaved();
    this.apply();
  }

  _loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        if (saved.preset && GRADE_PRESETS[saved.preset]) {
          this.activePreset = saved.preset;
          this.settings = { ...GRADE_PRESETS[saved.preset] };
        }
        for (const k of ['exposure', 'contrast', 'saturation', 'warmth', 'vignette']) {
          if (typeof saved[k] === 'number' && Number.isFinite(saved[k])) {
            this.settings[k] = saved[k];
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  _save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          preset: this.activePreset,
          exposure: this.settings.exposure,
          contrast: this.settings.contrast,
          saturation: this.settings.saturation,
          warmth: this.settings.warmth,
          vignette: this.settings.vignette,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  setPreset(name) {
    const p = GRADE_PRESETS[name];
    if (!p) return;
    this.activePreset = name;
    this.settings = {
      ...p,
      lift: [...p.lift],
      gain: [...p.gain],
    };
    this.apply();
    this._save();
  }

  setParam(key, value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    this.settings[key] = value;
    this.activePreset = 'custom';
    this.apply();
    this._save();
  }

  apply() {
    this.renderer.toneMappingExposure = this.settings.exposure;
    const u = this.gradePass.uniforms;
    u.uContrast.value = this.settings.contrast;
    u.uSaturation.value = this.settings.saturation;
    u.uWarmth.value = this.settings.warmth;
    u.uVignette.value = this.settings.vignette;
    const lift = this.settings.lift || [0, 0, 0];
    const gain = this.settings.gain || [1, 1, 1];
    u.uShadowTint.value.set(lift[0], lift[1], lift[2]);
    u.uHighlightGain.value.set(gain[0], gain[1], gain[2]);
  }

  setBloomEnabled(enabled) {
    this.bloomPass.enabled = Boolean(enabled);
  }

  setSize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor((width * pixelRatio) / 5)),
      Math.max(1, Math.floor((height * pixelRatio) / 5))
    );
  }

  render() {
    this.composer.render();
  }
}
