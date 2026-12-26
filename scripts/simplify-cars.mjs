import fs from 'fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const targets = [
  { file: 'public/models/cars/centenario.glb', heavyMat: /^(pneu\.005|CRBN_JANTE|plastique|chrome|CUIR|material)$/i, ratio: 0.14 },
  { file: 'public/models/cars/corvette_c7.glb', heavyMat: /^(TireMaterial|Brake_Caliper|Brake_Disc|Lug_Nuts|Undercarriage)$/i, ratio: 0.10 },
  { file: 'public/models/cars/m4_f82.glb', heavyMat: /^(ARm4_common_black|ARm4_forged_carbon|ARm4_common_carbon|michelin_diff|amdb11_brake|amdb11_caliper)/i, ratio: 0.25 },
  { file: 'public/models/cars/m4_g82.glb', heavyMat: /^(SVMI_Change|RIM_BMW|EXT_PL_AO|EXT_CHROME)/i, ratio: 0.45 },
  { file: 'public/models/cars/rx7.glb', heavyMat: /^(wheel|Black_Parts)$/i, ratio: 0.16 },
];

for (const t of targets) {
  const doc = await io.read(t.file);
  const root = doc.getRoot();
  let before = 0;
  let after = 0;

  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const i = p.getIndices();
      const pos = p.getAttribute('POSITION');
      if (pos) before += i ? i.getCount() / 3 : pos.getCount() / 3;
    }
  }

  // Simplify ONLY primitives matching heavyMat (exterior body paint stays 100% untouched!)
  const keepPrims = new Set();
  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const matName = p.getMaterial()?.getName() || '';
      if (!t.heavyMat.test(matName)) continue;
      const pos = p.getAttribute('POSITION');
      const idx = p.getIndices();
      if (!pos || !idx || idx.getCount() < 1200) continue;

      // Build lightweight temp document? Easier: use MeshoptSimplifier directly on the primitive!
      const posArr = pos.getArray();
      const idxArr = idx.getArray();
      const srcIdx = idxArr instanceof Uint32Array ? idxArr : new Uint32Array(idxArr);
      const targetCount = Math.max(600, Math.floor((srcIdx.length * t.ratio) / 3) * 3);
      if (targetCount >= srcIdx.length) continue;

      try {
        const [newIdx] = MeshoptSimplifier.simplify(
          srcIdx,
          posArr,
          3,
          targetCount,
          0.015
        );
        if (newIdx && newIdx.length >= 60 && newIdx.length < srcIdx.length) {
          idx.setArray(pos.getCount() > 65535 ? newIdx : new Uint16Array(newIdx));
          keepPrims.add(matName);
        }
      } catch {}
    }
  }

  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const i = p.getIndices();
      const pos = p.getAttribute('POSITION');
      if (pos) after += i ? i.getCount() / 3 : pos.getCount() / 3;
    }
  }

  await io.write(t.file, doc);
  const mb = fs.statSync(t.file).size / 1048576;
  console.log(`${t.file}: ${Math.round(before).toLocaleString()} -> ${Math.round(after).toLocaleString()} tris (${mb.toFixed(2)} MB)`);
}
console.log('Done! Exterior car body meshes 100% untouched.');
