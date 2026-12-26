import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

const outDir = 'public/models/cars';
fs.mkdirSync(outDir, { recursive: true });

// Keep already-optimized Supra MK5 copy
if (fs.existsSync('public/models/car.glb')) {
  fs.copyFileSync('public/models/car.glb', path.join(outDir, 'supra_mk5.glb'));
  console.log('Copied supra_mk5.glb:', (fs.statSync(path.join(outDir, 'supra_mk5.glb')).size / 1048576).toFixed(2), 'MB');
}

const jobs = [
  ['lamborghini_centenario_lp-770_interior_sdc.glb', 'centenario.glb'],
  ['bmw_m4_g82_custom_2.0__rt3x.glb', 'm4_g82.glb'],
  ['bmw_m4_f82.glb', 'm4_f82.glb'],
  ['chevrolet_corvette_c7.glb', 'corvette_c7.glb'],
  ['mazda_rx-7.glb', 'rx7.glb'],
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const [src, dst] of jobs) {
  const srcMB = fs.statSync(src).size / 1048576;
  console.log(`\nCompressing ${src} (${srcMB.toFixed(2)} MB) -> ${dst}...`);
  const doc = await io.read(src);

  let compressed = 0;
  let skipped = 0;
  for (const tex of doc.getRoot().listTextures()) {
    const raw = tex.getImage();
    if (!raw) continue;
    const mime = tex.getMimeType() || '';
    try {
      const buf = Buffer.from(raw);
      const meta = await sharp(buf).metadata();
      const maxDim = 1024;
      let pipe = sharp(buf);
      if ((meta.width || 0) > maxDim || (meta.height || 0) > maxDim) {
        pipe = pipe.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
      }
      const hasAlpha = Boolean(meta.hasAlpha && mime === 'image/png');
      const outBuf = hasAlpha
        ? await pipe.png({ compressionLevel: 9 }).toBuffer()
        : await pipe.jpeg({ quality: 78 }).toBuffer();
      const outMime = hasAlpha ? 'image/png' : 'image/jpeg';

      if (outBuf.byteLength < raw.byteLength) {
        tex.setImage(new Uint8Array(outBuf));
        tex.setMimeType(outMime);
        compressed++;
      }
    } catch {
      skipped++;
    }
  }

  const outPath = path.join(outDir, dst);
  await io.write(outPath, doc);
  const dstMB = fs.statSync(outPath).size / 1048576;
  console.log(`  DONE: ${srcMB.toFixed(2)} MB -> ${dstMB.toFixed(2)} MB (tex compressed: ${compressed}, skipped: ${skipped})`);
}
console.log('\nAll 6 cars ready in public/models/cars/!');
