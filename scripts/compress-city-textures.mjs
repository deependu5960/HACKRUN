import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

const inputPath = process.argv[2] || 'public/models/city.glb';
const outputPath = process.argv[3] || 'public/models/city.glb';

async function main() {
  console.log(`Compressing textures: ${inputPath} -> ${outputPath}`);
  const beforeFileMB = fs.statSync(inputPath).size / (1024 * 1024);

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(inputPath);

  let totalBefore = 0;
  let totalAfter = 0;
  let compressedCount = 0;
  let skippedCount = 0;

  for (const tex of doc.getRoot().listTextures()) {
    const raw = tex.getImage();
    if (!raw) continue;
    totalBefore += raw.byteLength;

    const tName = tex.getName() || 'tex';
    const mime = tex.getMimeType() || '';
    const isSign = /sign|billboard|brand|indian|og|ad\b/i.test(tName);
    const maxDim = isSign ? 1024 : 1024;

    try {
      const buf = Buffer.from(raw);
      const meta = await sharp(buf).metadata();
      const needsResize = (meta.width || 0) > maxDim || (meta.height || 0) > maxDim;
      const hasAlpha = Boolean(meta.hasAlpha && mime === 'image/png');

      let pipe = sharp(buf);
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
        compressedCount++;
      }
      totalAfter += tex.getImage().byteLength;
    } catch (e) {
      skippedCount++;
      totalAfter += raw.byteLength;
      console.warn(`  Skipped ${tName}: ${e.message}`);
    }
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, doc);

  const afterFileMB = fs.statSync(outputPath).size / (1024 * 1024);
  console.log(`Textures compressed: ${compressedCount}, skipped: ${skippedCount}`);
  console.log(`Texture data: ${(totalBefore / 1024 / 1024).toFixed(2)} MB -> ${(totalAfter / 1024 / 1024).toFixed(2)} MB`);
  console.log(`City GLB size: ${beforeFileMB.toFixed(2)} MB -> ${afterFileMB.toFixed(2)} MB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
