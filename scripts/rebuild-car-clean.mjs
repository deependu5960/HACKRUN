import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

function countTris(doc) {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      const c = idx ? idx.getCount() : (pos ? pos.getCount() : 0);
      t += Math.floor(c / 3);
    }
  }
  return t;
}

function simplifyNonBody(prim, ratio, errorLimit) {
  const idxAcc = prim.getIndices();
  const posAcc = prim.getAttribute('POSITION');
  if (!idxAcc || !posAcc) return;
  const srcCount = posAcc.getCount();
  if (srcCount < 100) return;

  const raw = idxAcc.getArray();
  const indices = raw instanceof Uint32Array ? raw : new Uint32Array(raw);
  const posArr = posAcc.getArray();
  const posF32 = posArr instanceof Float32Array ? posArr : new Float32Array(posArr);
  const targetIdx = Math.max(12, Math.floor((indices.length * ratio) / 3) * 3);
  if (targetIdx >= indices.length) return;

  const [dst] = MeshoptSimplifier.simplify(indices, posF32, 3, targetIdx, errorLimit);
  if (dst && dst.length >= 12 && dst.length < indices.length) {
    idxAcc.setArray(srcCount > 65535 ? dst : new Uint16Array(dst));
  }
}

async function main() {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read('scarletgt.glb');

  console.log('Original scarletgt.glb:', countTris(doc).toLocaleString(), 'tris,', (fs.statSync('scarletgt.glb').size / 1024 / 1024).toFixed(2), 'MB');

  // Remove only invisible micro interior/sidewall parts
  const dropMicro = new Set([
    'Rubber_Lettering',
    'Int_Gauge_White',
    'Int_Aluminium',
    'Int_Stitch_Red',
  ]);
  for (const node of [...doc.getRoot().listNodes()]) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prims = mesh.listPrimitives();
    if (prims.length === 1 && dropMicro.has(prims[0].getMaterial()?.getName() || '')) {
      node.setMesh(null);
      mesh.dispose();
    }
  }

  // ONLY simplify tires/rims/brakes/interior — EXTERIOR BODY, PAINT, TRIM, GLASS & LIGHTS 100% UNTOUCHED!
  const nonBodyRatios = {
    Rubber: [0.22, 0.015],
    Rubber_Band: [0.30, 0.015],
    Rim_SatinBlack: [0.42, 0.008],
    Rotor_Hat: [0.25, 0.015],
    Rotor_Steel: [0.28, 0.015],
    Steel_Bolts: [0.22, 0.02],
    Nut_BlackChrome: [0.25, 0.02],
    Caliper_Red: [0.30, 0.015],
    Int_Leather_Black: [0.25, 0.025],
    Int_Soft_Plastic: [0.25, 0.025],
    Int_Leather_Red: [0.25, 0.025],
    Int_Headliner: [0.25, 0.025],
  };

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mName = prim.getMaterial()?.getName() || '';
      const cfg = nonBodyRatios[mName];
      if (!cfg) continue;
      simplifyNonBody(prim, cfg[0], cfg[1]);
    }
  }

  await doc.transform(prune(), dedup());
  const outPath = path.resolve('public/models/car.glb');
  await io.write(outPath, doc);
  console.log('Clean car.glb:', countTris(doc).toLocaleString(), 'tris,', (fs.statSync(outPath).size / 1024 / 1024).toFixed(2), 'MB');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
