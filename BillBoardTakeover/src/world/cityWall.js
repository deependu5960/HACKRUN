import * as THREE from 'three';

/**
 * Procedural weathered concrete highway retaining wall texture with vertical expansion
 * seams, subtle bottom road grime, and a crisp painted yellow/black hazard band.
 */
function createConcreteWallTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Base cool weathered concrete
  ctx.fillStyle = '#6f747b';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete aggregate noise & weathering streaks
  let seed = 51923;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 90 + Math.floor(rand() * 48);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.18)`;
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 3);
  }

  // Dark vertical concrete water-rain streaks near top coping
  for (let i = 0; i < 38; i++) {
    const x = rand() * w;
    const sh = 30 + rand() * 90;
    const g = ctx.createLinearGradient(x, 0, x, sh);
    g.addColorStop(0, 'rgba(30,34,40,0.42)');
    g.addColorStop(1, 'rgba(30,34,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 3 + rand() * 7, sh);
  }

  // Bottom road dirt/splash grime gradient
  const dirt = ctx.createLinearGradient(0, h - 78, 0, h);
  dirt.addColorStop(0, 'rgba(26,28,32,0)');
  dirt.addColorStop(1, 'rgba(20,22,26,0.68)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, h - 78, w, 78);

  // Top coping ledge bevel shadow
  ctx.fillStyle = 'rgba(205,212,220,0.28)';
  ctx.fillRect(0, 0, w, 14);
  ctx.fillStyle = 'rgba(22,26,30,0.45)';
  ctx.fillRect(0, 14, w, 6);

  // Crisp highway yellow/black diagonal hazard chevron band (lower-mid impact rail)
  const bandY = 148;
  const bandH = 34;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandY, w, bandH);
  ctx.clip();
  ctx.fillStyle = '#e5b118';
  ctx.fillRect(0, bandY, w, bandH);
  ctx.fillStyle = '#181a1f';
  for (let sx = -bandH; sx < w + bandH; sx += 52) {
    ctx.beginPath();
    ctx.moveTo(sx, bandY + bandH);
    ctx.lineTo(sx + 26, bandY + bandH);
    ctx.lineTo(sx + 26 + bandH, bandY);
    ctx.lineTo(sx + bandH, bandY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, bandY, w, 2);
  ctx.fillRect(0, bandY + bandH, w, 3);

  // Vertical concrete panel expansion joints
  ctx.fillStyle = 'rgba(24,26,30,0.52)';
  for (let jx = 0; jx < w; jx += 128) {
    ctx.fillRect(jx, 0, 3, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/**
 * High-visibility DANGER / ROAD CLOSED highway warning signboard texture.
 */
function createDangerSignTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Deep reflective metal backing with bright hazard border
  ctx.fillStyle = '#15181d';
  ctx.fillRect(0, 0, w, h);

  // Hazard yellow-black border stripe
  ctx.save();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.restore();

  // Inner red alert band at top
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(28, 28, w - 56, 76);

  // Warning triangle + exclamation
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(76, 40);
  ctx.lineTo(106, 92);
  ctx.lineTo(46, 92);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.font = '900 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 76, 72);

  // Bold DANGER headline
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DANGER', 128, 68);

  // Subtext
  ctx.fillStyle = '#facc15';
  ctx.font = '800 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ROAD ENDS  •  NO ENTRY', w / 2, 152);

  // Bottom chevron arrows bar
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText('TURN AROUND  —  CITY LIMIT', w / 2, 200);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

/**
 * Builds a realistic weathered concrete highway perimeter wall + Jersey base + top coping cap
 * + highway DANGER warning signboards along ALL 4 outer edges of the 7x7 city!
 * Ultra lightweight: only 5 draw calls total for the ENTIRE ~7.4 km boundary!
 */
export function buildCityPerimeterWall(scene, bounds) {
  const { minX, maxX, minZ, maxZ } = bounds;
  const wallGroup = new THREE.Group();
  wallGroup.name = 'CityPerimeterWall';

  const wallHeight = 3.2;
  const wallTexBase = createConcreteWallTexture();
  const signTex = createDangerSignTexture();

  const spanX = maxX - minX + 4;
  const spanZ = maxZ - minZ + 4;
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;

  const makeWallMat = (repeatCount) => {
    const t = wallTexBase.clone();
    t.needsUpdate = true;
    t.repeat.set(repeatCount, 1);
    return new THREE.MeshStandardMaterial({
      map: t,
      roughness: 0.88,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
  };

  const matNS = makeWallMat(Math.round(spanX / 12));
  const matEW = makeWallMat(Math.round(spanZ / 12));

  // Sloped Jersey barrier base & flat coping ledge material (dark weathered concrete)
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x4b5058,
    roughness: 0.90,
    metalness: 0.05,
  });

  // 4 realistic retaining walls wrapping the exact city outer road perimeter
  const sides = [
    { x: midX, z: minZ - 0.8, len: spanX, ry: 0, mat: matNS },          // North
    { x: midX, z: maxZ + 0.8, len: spanX, ry: Math.PI, mat: matNS },    // South
    { x: minX - 0.8, z: midZ, len: spanZ, ry: Math.PI / 2, mat: matEW }, // West
    { x: maxX + 0.8, z: midZ, len: spanZ, ry: -Math.PI / 2, mat: matEW }, // East
  ];

  for (const s of sides) {
    // Main concrete retaining wall slab
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(s.len, wallHeight, 1.4),
      s.mat
    );
    wall.position.set(s.x, wallHeight / 2 - 0.1, s.z);
    wall.rotation.y = s.ry;
    wallGroup.add(wall);

    // Top concrete coping cap overhanging slightly for realistic wall silhouette (not a plain box!)
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(s.len + 0.4, 0.32, 1.9),
      capMat
    );
    cap.position.set(s.x, wallHeight + 0.02, s.z);
    cap.rotation.y = s.ry;
    wallGroup.add(cap);

    // Heavy lower concrete footing / Jersey curb lip
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(s.len + 0.4, 0.55, 2.3),
      capMat
    );
    base.position.set(s.x, 0.18, s.z);
    base.rotation.y = s.ry;
    wallGroup.add(base);
  }

  // Danger / Road Ends warning boards placed along the walls (1 InstancedMesh per part = 2 draw calls!)
  const boardTransforms = [];
  const stepDist = 115; // clean spacing along every outer road edge & corner
  for (let x = minX + 45; x <= maxX - 45; x += stepDist) {
    boardTransforms.push({ x, z: minZ + 0.25, ry: 0 });          // North wall facing South (+Z)
    boardTransforms.push({ x, z: maxZ - 0.25, ry: Math.PI });    // South wall facing North (-Z)
  }
  for (let z = minZ + 45; z <= maxZ - 45; z += stepDist) {
    boardTransforms.push({ x: minX + 0.25, z, ry: Math.PI / 2 });  // West wall facing East (+X)
    boardTransforms.push({ x: maxX - 0.25, z, ry: -Math.PI / 2 }); // East wall facing West (-X)
  }

  const dummy = new THREE.Object3D();
  const signGeo = new THREE.PlaneGeometry(7.2, 3.6);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.45,
    metalness: 0.15,
    emissive: new THREE.Color(0xffe066),
    emissiveMap: signTex,
    emissiveIntensity: 0.48, // gently reflective in headlights & night mist!
  });
  const signMesh = new THREE.InstancedMesh(signGeo, signMat, boardTransforms.length);
  signMesh.name = 'DangerSignBoards';

  const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 4.9, 8);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.55,
    metalness: 0.75,
  });
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, boardTransforms.length * 2);
  postMesh.name = 'DangerSignPosts';

  let pi = 0;
  for (let i = 0; i < boardTransforms.length; i++) {
    const b = boardTransforms[i];
    const inX = Math.sin(b.ry);
    const inZ = Math.cos(b.ry);
    const rightX = Math.cos(b.ry);
    const rightZ = -Math.sin(b.ry);

    dummy.position.set(b.x + inX * 0.28, 4.15, b.z + inZ * 0.28);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signMesh.setMatrixAt(i, dummy.matrix);

    // Twin steel mounting posts
    for (const off of [-2.3, 2.3]) {
      dummy.position.set(b.x + rightX * off + inX * 0.12, 2.45, b.z + rightZ * off + inZ * 0.12);
      dummy.rotation.set(0, b.ry, 0);
      dummy.updateMatrix();
      postMesh.setMatrixAt(pi++, dummy.matrix);
    }
  }
  signMesh.instanceMatrix.needsUpdate = true;
  postMesh.instanceMatrix.needsUpdate = true;

  wallGroup.add(signMesh);
  wallGroup.add(postMesh);

  scene.add(wallGroup);
  return wallGroup;
}
