import * as THREE from 'three';

/**
 * Generates a subtle procedural overcast sky dome matching reference.png:
 * cool-neutral cloudy white-grey sky fading into misty horizon fog.
 */
export function createOvercastSkyDome(radius = 1600) {
  const skyGeo = new THREE.SphereGeometry(radius, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0xc2cbd6) },     // overcast cool-grey top
      midColor: { value: new THREE.Color(0xdce2e8) },     // bright hazy cloud band
      horizonColor: { value: new THREE.Color(0xc1c8d0) }, // soft misty horizon (matches fog)
      bottomColor: { value: new THREE.Color(0x555c66) },  // ground bounce
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldDir;

      // Cheap soft overcast cloud variation (no textures needed)
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.25, h);
          float t2 = smoothstep(0.22, 0.85, h);
          col = mix(horizonColor, midColor, t1);
          col = mix(col, topColor, t2);
          // Subtle cloud breakup
          vec2 uv = d.xz / (h + 0.22) * 1.8;
          float n = noise(uv) * 0.65 + noise(uv * 2.3 + 4.1) * 0.35;
          col += (n - 0.5) * 0.08 * smoothstep(0.02, 0.3, h);
        } else {
          col = mix(horizonColor, bottomColor, smoothstep(0.0, -0.35, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(skyGeo, skyMat);
  dome.name = 'OvercastSkyDome';
  dome.frustumCulled = false;
  return dome;
}

/**
 * Generates a lightweight PMREM environment map from a simple procedural
 * overcast scene so glass skyscrapers, wet roads, and car paint reflect cleanly.
 */
export function buildOvercastEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.add(createOvercastSkyDome(50));

  // Add a few dark vertical building silhouettes around horizon so wet roads & car paint
  // get authentic city-block reflection contrast like reference.png!
  const bldgMat = new THREE.MeshBasicMaterial({ color: 0x1d232b });
  const bldgMatLight = new THREE.MeshBasicMaterial({ color: 0x3b434e });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const w = 6 + (i % 3) * 3;
    const h = 8 + ((i * 7) % 14);
    const geo = new THREE.BoxGeometry(w, h, 4);
    const m = new THREE.Mesh(geo, i % 3 === 0 ? bldgMatLight : bldgMat);
    m.position.set(Math.cos(a) * 28, h * 0.5 - 4, Math.sin(a) * 28);
    m.lookAt(0, h * 0.5 - 4, 0);
    envScene.add(m);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Procedural fine-aggregate matte asphalt texture for the parking parcels.
 * Fixes Blender's unexported procedural shader that exported as pure white [1,1,1].
 */
export function createParkingAsphaltTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Neutral-warm medium grey asphalt matching reference.png
  ctx.fillStyle = '#68696c';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 18;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/**
 * Subtle damp-asphalt roughness map for realistic night roads (NOT mirror/glassy!).
 * Base ~0.76 matte damp asphalt (194 grey), gentle damp spots ~0.40-0.50 (102-128 grey).
 */
export function createWetRoadRoughnessMap() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Balanced damp asphalt base (~0.68 roughness -> 173 grey), subtle sheen spots (~0.32-0.44 -> 82-112)
  ctx.fillStyle = 'rgb(173,173,173)';
  ctx.fillRect(0, 0, size, size);

  let seed = 4209;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 16 + rand() * 40;
    const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    const g = Math.floor(82 + rand() * 30);
    grad.addColorStop(0, `rgba(${g},${g},${g},0.72)`);
    grad.addColorStop(0.6, `rgba(${g + 34},${g + 34},${g + 34},0.38)`);
    grad.addColorStop(1, 'rgba(173,173,173,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 2;
  return tex;
}
