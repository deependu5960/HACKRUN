import * as THREE from 'three';

/**
 * Manages the double-sided giant City Center OLED Billboard screen `(0, 58, 0)`.
 * - Initial state: crisp HACKRUN banner (`../textures/hackrun_banner.jpg`).
 * - After hack + F11 inside VNC: swaps live to `../textures/city_is_hacked.jpg`
 *   OR any custom photo uploaded by the player into `~/hacked_site/`!
 */
export class BillboardScreen {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'LiveBillboardOLED';
    this.meshes = [];
    this.material = null;
    this.currentTex = null;
    this.loader = new THREE.TextureLoader();
    this.built = false;
  }

  init(cityRoot) {
    if (this.built) return;
    this.built = true;

    // Locate `Single double-sided LED display` (Cube.662) so planes match exact world transform
    let displayMesh = null;
    if (cityRoot) {
      cityRoot.traverse((o) => {
        if (!o.isMesh) return;
        const mn = Array.isArray(o.material)
          ? o.material.map((m) => m?.name || '').join(' ')
          : o.material?.name || '';
        if (/LED display black/i.test(mn) || /Cube\.662/i.test(o.name || '')) {
          displayMesh = o;
        }
        // Hide ALL legacy extruded 3D letters on both sides of the billboard
        if (/Ad type (INDIAN|OGs|PLAY)/i.test(o.name || '') || /LED brand (red|white)/i.test(mn)) {
          o.visible = false;
        }
      });
    }

    // Default initial texture: HACKRUN banner
    const tex = this.loader.load('../textures/hackrun_banner.jpg', (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    this.currentTex = tex;

    // Self-lit OLED material — rich pure contrast at night, zero harsh sky reflection
    this.material = new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(0.96, 0.96, 0.98),
      toneMapped: false,
      side: THREE.FrontSide,
    });

    const geo = new THREE.PlaneGeometry(86.2, 38.2);
    const front = new THREE.Mesh(geo, this.material);
    front.position.set(0, 0, 0.99);
    const back = new THREE.Mesh(geo, this.material);
    back.position.set(0, 0, -0.99);
    back.rotation.y = Math.PI;

    this.group.add(front, back);
    this.meshes.push(front, back);

    if (displayMesh) {
      displayMesh.updateWorldMatrix(true, false);
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      displayMesh.matrixWorld.decompose(wp, wq, ws);
      this.group.position.copy(wp);
      this.group.quaternion.copy(wq);
      this.group.scale.copy(ws);
    } else {
      // Exact fallback verified from city.glb node transform
      this.group.position.set(0, 58, 0);
    }

    this.scene.add(this.group);
  }

  /**
   * Instantly swaps both sides of the giant 3D OLED billboard to an image URL/DataURL.
   */
  setImageUrl(url) {
    if (!this.material || !url) return;
    this.loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      const old = this.currentTex;
      this.currentTex = tex;
      this.material.map = tex;
      this.material.needsUpdate = true;
      if (old && old !== tex) old.dispose();
    });
  }

  resetToDefault() {
    this.setImageUrl('../textures/hackrun_banner.jpg');
  }
}
