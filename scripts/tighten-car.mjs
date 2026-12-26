import fs from 'fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

async function main() {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read('public/models/car.glb');

  const countTris = () => {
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
  };

  console.log('Car before:', countTris().toLocaleString(), 'tris,', (fs.statSync('public/models/car.glb').size / 1024 / 1024).toFixed(2), 'MB');

  // Remove only micro/hidden sub-meshes invisible from gameplay camera
  // so exterior body, glass, lights, tires, rims, rotors & calipers stay intact!
  const dropHiddenMicro = new Set([
    'Rubber_Lettering', // 17.6k tiny sidewall letters
    'Int_Gauge_White',  // 9.0k tiny dashboard dial ticks behind tinted glass
    'Int_Stitch_Red',   // 2.3k tiny seat stitching behind tinted glass
    'Int_Aluminium',    // 6.4k tiny interior trim behind tinted glass
  ]);

  let dropped = 0;
  for (const node of [...doc.getRoot().listNodes()]) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prims = mesh.listPrimitives();
    if (prims.length === 1) {
      const mName = prims[0].getMaterial()?.getName() || '';
      if (dropHiddenMicro.has(mName)) {
        const idx = prims[0].getIndices();
        const tris = idx ? Math.floor(idx.getCount() / 3) : 0;
        console.log(`  Removed micro/hidden [${mName}]: ${tris.toLocaleString()} tris`);
        node.setMesh(null);
        mesh.dispose();
        dropped++;
      }
    }
  }

  await doc.transform(prune());
  await io.write('public/models/car.glb', doc);
  console.log(`Removed ${dropped} micro/hidden meshes.`);
  console.log('Car after:', countTris().toLocaleString(), 'tris,', (fs.statSync('public/models/car.glb').size / 1024 / 1024).toFixed(2), 'MB');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
