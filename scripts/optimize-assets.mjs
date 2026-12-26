import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

function countDocTris(doc) {
  let unique = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      const c = idx ? idx.getCount() : (pos ? pos.getCount() : 0);
      if (mode === 4) unique += Math.floor(c / 3);
      else if (mode === 5 || mode === 6) unique += Math.max(0, c - 2);
    }
  }
  let rendered = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      const c = idx ? idx.getCount() : (pos ? pos.getCount() : 0);
      if (mode === 4) rendered += Math.floor(c / 3);
      else if (mode === 5 || mode === 6) rendered += Math.max(0, c - 2);
    }
  }
  return { unique, rendered };
}

function getPrimTris(prim) {
  const mode = prim.getMode();
  const pos = prim.getAttribute('POSITION');
  const idx = prim.getIndices();
  const c = idx ? idx.getCount() : (pos ? pos.getCount() : 0);
  if (mode === 4) return Math.floor(c / 3);
  if (mode === 5 || mode === 6) return Math.max(0, c - 2);
  return 0;
}

function simplifyPrimitive(prim, ratio, errorLimit, lockBorder = true) {
  const idxAcc = prim.getIndices();
  const posAcc = prim.getAttribute('POSITION');
  if (!posAcc) return;
  const srcCount = posAcc.getCount();
  if (srcCount < 60) return;

  const posArr = posAcc.getArray();
  let indices;
  if (idxAcc) {
    const raw = idxAcc.getArray();
    indices = raw instanceof Uint32Array ? raw : new Uint32Array(raw);
  } else {
    indices = new Uint32Array(srcCount);
    for (let i = 0; i < srcCount; i++) indices[i] = i;
  }

  const targetIndexCount = Math.max(
    12,
    Math.floor((indices.length * ratio) / 3) * 3
  );
  if (targetIndexCount >= indices.length) return;

  const flags = lockBorder ? ['LockBorder'] : [];
  let [dstIndices] = MeshoptSimplifier.simplify(
    indices,
    posArr instanceof Float32Array ? posArr : new Float32Array(posArr),
    3,
    targetIndexCount,
    errorLimit,
    flags
  );

  // If LockBorder prevented meaningful simplification on a non-body part, retry sloppy/relaxed
  if (!dstIndices || dstIndices.length < 3 || dstIndices.length > indices.length * 0.92) {
    const [dstRelaxed] = MeshoptSimplifier.simplify(
      indices,
      posArr instanceof Float32Array ? posArr : new Float32Array(posArr),
      3,
      targetIndexCount,
      errorLimit * 4.0
    );
    if (dstRelaxed && dstRelaxed.length >= 3 && dstRelaxed.length < indices.length) {
      dstIndices = dstRelaxed;
    }
  }

  // Last resort for huge non-body parts (tires/rotors/lettering/interior) if still far over target
  if (
    !lockBorder &&
    (!dstIndices || dstIndices.length > targetIndexCount * 1.6) &&
    MeshoptSimplifier.simplifySloppy
  ) {
    const [dstSloppy] = MeshoptSimplifier.simplifySloppy(
      indices,
      posArr instanceof Float32Array ? posArr : new Float32Array(posArr),
      3,
      targetIndexCount,
      errorLimit * 8.0
    );
    if (dstSloppy && dstSloppy.length >= 3 && dstSloppy.length < (dstIndices?.length || indices.length)) {
      dstIndices = dstSloppy;
    }
  }

  if (!dstIndices || dstIndices.length < 3 || dstIndices.length >= indices.length) return;

  if (idxAcc) {
    idxAcc.setArray(srcCount > 65535 ? dstIndices : new Uint16Array(dstIndices));
  }
}

async function optimizeCar() {
  console.log('\n--- Optimizing Car: scarletgt.glb -> public/models/car.glb ---');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read('scarletgt.glb');
  const beforeSize = fs.statSync('scarletgt.glb').size / (1024 * 1024);
  const beforeTris = countDocTris(doc);

  // Weld duplicate vertices first so simplifier gets clean manifold edges
  await doc.transform(weld({ tolerance: 0.0001 }));

  // Per-material target simplification ratios to keep body crisp (~150k total!)
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const matName = prim.getMaterial()?.getName() || '';
      const tris = getPrimTris(prim);
      if (tris < 500) continue;

      let ratio = 0.4;
      let err = 0.01;
      let lockBorder = true;

      if (/^Paint_Red$/i.test(matName)) {
        // Keep main painted body shape very smooth & accurate!
        ratio = 0.56;
        err = 0.0018;
        lockBorder = true;
      } else if (/^Gloss_Black$/i.test(matName)) {
        ratio = 0.40;
        err = 0.003;
        lockBorder = true;
      } else if (/^(Glass_|LED_|Mirror_Glass|Marker_Amber|Reflector_Red|Exhaust_Steel)/i.test(matName)) {
        // Keep lights, glass and trim clean
        ratio = 0.72;
        err = 0.002;
        lockBorder = true;
      } else if (/^(Satin_Black|Matte_Black|Chrome|Dark_Chrome|Black_Plastic)/i.test(matName)) {
        ratio = 0.40;
        err = 0.004;
        lockBorder = false;
      } else if (/^(Rubber|Rubber_Band)$/i.test(matName)) {
        // Tires are 154k tris — huge savings without hurting round silhouette
        ratio = 0.11;
        err = 0.025;
        lockBorder = false;
      } else if (/^Rubber_Lettering$/i.test(matName)) {
        ratio = 0.06;
        err = 0.05;
        lockBorder = false;
      } else if (/^Rim_SatinBlack$/i.test(matName)) {
        ratio = 0.22;
        err = 0.012;
        lockBorder = false;
      } else if (/^(Rotor_Steel|Rotor_Hat|Steel_Bolts|Nut_BlackChrome|Cap_GlossBlack|Emblem_Silver|Caliper_|Brake_Pad)/i.test(matName)) {
        ratio = 0.10;
        err = 0.025;
        lockBorder = false;
      } else if (/^Int_/i.test(matName)) {
        // Interior mostly hidden behind tinted glass
        ratio = 0.12;
        err = 0.035;
        lockBorder = false;
      }

      const prev = getPrimTris(prim);
      simplifyPrimitive(prim, ratio, err, lockBorder);
      const next = getPrimTris(prim);
      if (prev > 4000) {
        console.log(`  [${matName}] ${prev} -> ${next} tris`);
      }
    }
  }

  // Clean up unreferenced vertices & dedup (keep float32 so wheel splitting stays exact)
  await doc.transform(
    prune(),
    dedup(),
    reorder({ encoder: MeshoptEncoder })
  );

  const outPath = path.join(OUT_DIR, 'car.glb');
  await io.write(outPath, doc);

  const afterSize = fs.statSync(outPath).size / (1024 * 1024);
  const afterTris = countDocTris(doc);
  console.log(`Car size: ${beforeSize.toFixed(2)} MB -> ${afterSize.toFixed(2)} MB`);
  console.log(`Car tris: ${beforeTris.unique.toLocaleString()} -> ${afterTris.unique.toLocaleString()}`);
}

async function optimizeCity() {
  console.log('\n--- Optimizing City: Metropolis_From_GLb.glb -> public/models/city.glb ---');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read('Metropolis_From_GLb.glb');
  const beforeSize = fs.statSync('Metropolis_From_GLb.glb').size / (1024 * 1024);
  const beforeTris = countDocTris(doc);

  // Find protected meshes (billboards, signs, roads, park, parking)
  const protectedMeshes = new Set();
  for (const node of doc.getRoot().listNodes()) {
    const nm = node.getName() || '';
    if (/LED ad|LED display|billboard|Park bench|Park pedestrian|Central park|Parking|Twelve parking/i.test(nm)) {
      const m = node.getMesh();
      if (m) protectedMeshes.add(m);
    }
  }

  // Lightly simplify only heavy repeated tile clutter (preserves buildings, roads, billboards!)
  let simpCount = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    if (protectedMeshes.has(mesh)) continue;
    for (const prim of mesh.listPrimitives()) {
      const matName = prim.getMaterial()?.getName() || '';
      const tris = getPrimTris(prim);
      if (tris < 1200) continue;

      // Never touch roads, lane markings, billboards, LED ads, sidewalks, park lawns
      if (/LED|brand|Parking|CityGen_Streets|CityGen_lanes|CityGen_Grass/i.test(matName)) {
        continue;
      }

      let ratio = null;
      let err = 0.02;

      if (/CityGenmetal_trash_can_rust/i.test(matName) && tris > 8000) {
        ratio = 0.14; err = 0.05;
      } else if (/CityGenWetFloorSign/i.test(matName) && tris > 5000) {
        ratio = 0.18; err = 0.04;
      } else if (/firescape/i.test(matName) && tris > 10000) {
        ratio = 0.30; err = 0.04;
      } else if (/Street_Assets/i.test(matName) && tris > 10000) {
        ratio = 0.32; err = 0.03;
      } else if (/CityGen_Curb/i.test(matName) && tris > 10000) {
        ratio = 0.55; err = 0.02;
      } else if (/CityGentextured_metal|CityGen_LR_Facades|CityGenAC|CityGenVent/i.test(matName) && tris > 8000) {
        ratio = 0.48; err = 0.025;
      } else if (tris > 12000) {
        ratio = 0.55; err = 0.025;
      }

      if (ratio !== null) {
        const prev = getPrimTris(prim);
        simplifyPrimitive(prim, ratio, err);
        const next = getPrimTris(prim);
        if (next < prev) simpCount++;
      }
    }
  }
  console.log(`  Simplified ${simpCount} heavy repeated city primitives (billboards/roads/signs untouched).`);

  // Compress & resize oversized textures (max 1024px, keep alpha, keep signs sharp!)
  let totalImgBefore = 0;
  let totalImgAfter = 0;
  const textures = doc.getRoot().listTextures();
  for (const tex of textures) {
    const raw = tex.getImage();
    if (!raw) continue;
    totalImgBefore += raw.byteLength;
    const tName = tex.getName() || '';
    const mime = tex.getMimeType() || '';

    const isSign = /sign|billboard|brand|indian|og|ad\b/i.test(tName);
    const maxDim = isSign ? 1024 : 1024;

    try {
      const rawBuf = Buffer.from(raw);
      const meta = await sharp(rawBuf).metadata();
      const w = meta.width || 0;
      const h = meta.height || 0;
      const needsResize = w > maxDim || h > maxDim;
      const hasAlpha = Boolean(meta.hasAlpha && mime === 'image/png');

      // Always build a fresh sharp pipeline (avoids sharp/libvips reuse quirk)
      let pipe = sharp(rawBuf);
      if (needsResize) {
        pipe = pipe.resize({
          width: maxDim,
          height: maxDim,
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      let outBuf;
      let outMime;
      if (hasAlpha) {
        outBuf = await pipe.png({ compressionLevel: 9 }).toBuffer();
        outMime = 'image/png';
      } else {
        outBuf = await pipe.jpeg({ quality: isSign ? 88 : 74 }).toBuffer();
        outMime = 'image/jpeg';
      }

      if (outBuf.byteLength < raw.byteLength) {
        tex.setImage(new Uint8Array(outBuf));
        tex.setMimeType(outMime);
      }
      totalImgAfter += tex.getImage().byteLength;
    } catch (e) {
      totalImgAfter += raw.byteLength;
      console.warn(`  Warning: skipped texture "${tName}":`, e.message);
    }
  }
  console.log(`  Textures: ${(totalImgBefore/1024/1024).toFixed(2)} MB -> ${(totalImgAfter/1024/1024).toFixed(2)} MB`);

  // Prune/dedup unused data WITHOUT flattening or merging tile nodes!
  await doc.transform(
    prune(),
    dedup()
  );

  const outPath = path.join(OUT_DIR, 'city.glb');
  await io.write(outPath, doc);

  const afterSize = fs.statSync(outPath).size / (1024 * 1024);
  const afterTris = countDocTris(doc);
  console.log(`City size: ${beforeSize.toFixed(2)} MB -> ${afterSize.toFixed(2)} MB`);
  console.log(`City unique tris: ${beforeTris.unique.toLocaleString()} -> ${afterTris.unique.toLocaleString()}`);
  console.log(`City total (if all 49 tiles drawn): ${beforeTris.rendered.toLocaleString()} -> ${afterTris.rendered.toLocaleString()}`);
}

async function main() {
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
  await optimizeCar();
  await optimizeCity();
  console.log('\nDone! Originals untouched.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
