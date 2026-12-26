import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

async function inspect(path) {
  console.log(`\n========== INSPECT: ${path} ==========`);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(path);

  console.log('--- Materials ---');
  for (const m of doc.getRoot().listMaterials()) {
    const name = m.getName() || '';
    const bcf = m.getBaseColorFactor().map(v => +v.toFixed(3));
    const em = m.getEmissiveFactor().map(v => +v.toFixed(3));
    const hasMap = !!m.getBaseColorTexture();
    const hasMR = !!m.getMetallicRoughnessTexture();
    const hasNrm = !!m.getNormalTexture();
    const alphaMode = m.getAlphaMode();
    const metal = +m.getMetallicFactor().toFixed(2);
    const rough = +m.getRoughnessFactor().toFixed(2);
    const ds = m.getDoubleSided();
    console.log(
      `  [${name}] bcf=[${bcf}] alpha=${alphaMode} cut=${m.getAlphaCutoff()} ds=${ds} metal=${metal} rough=${rough} map=${hasMap} mr=${hasMR} nrm=${hasNrm} em=[${em}]`
    );
  }

  console.log('\n--- Parking / Road / Tile Nodes ---');
  const interestingNodes = ['Twelve parking parcels | asphalt', 'Parking bays | painted lines', 'Central public park lawn', 'City tile 03-03', 'City tile 03-02'];
  for (const target of interestingNodes) {
    const nd = doc.getRoot().listNodes().find(n => (n.getName() || '') === target);
    if (!nd) { console.log(`  MISSING node: ${target}`); continue; }
    let primCount = 0;
    let totalTris = 0;
    const samples = [];
    const walk = (node) => {
      const mesh = node.getMesh();
      if (mesh) {
        for (const p of mesh.listPrimitives()) {
          primCount++;
          const idx = p.getIndices();
          const pos = p.getAttribute('POSITION');
          const tris = Math.floor((idx ? idx.getCount() : (pos ? pos.getCount() : 0)) / 3);
          totalTris += tris;
          const mName = p.getMaterial()?.getName() || '';
          if (samples.length < 18 && (/Parking|CityGen_Streets|CityGen_lanes|roof|Facade|Glass|side_walk|Curb|material_34/i.test(mName) || target.toLowerCase().includes('parking'))) {
            samples.push({
              node: node.getName(),
              mat: mName,
              tris,
              sem: p.listSemantics(),
              posMin: pos?.getMin([])?.map(v => +v.toFixed(3)),
              posMax: pos?.getMax([])?.map(v => +v.toFixed(3)),
              trans: node.getTranslation().map(v => +v.toFixed(3)),
            });
          }
        }
      }
      for (const c of node.listChildren()) walk(c);
    };
    walk(nd);
    console.log(`  NODE "${target}": prims=${primCount}, tris=${totalTris.toLocaleString()}`);
    for (const s of samples) console.log('    ', JSON.stringify(s));
  }

  console.log('\n--- Tile 03-02 top 30 meshes ---');
  const tile = doc.getRoot().listNodes().find(n => n.getName() === 'City tile 03-02');
  if (tile) {
    const items = [];
    const walk = (node) => {
      const m = node.getMesh();
      if (m) {
        for (const p of m.listPrimitives()) {
          const idx = p.getIndices();
          const pos = p.getAttribute('POSITION');
          const tris = Math.floor((idx ? idx.getCount() : (pos ? pos.getCount() : 0)) / 3);
          items.push({ mesh: m.getName(), mat: p.getMaterial()?.getName(), tris, col: !!p.getAttribute('COLOR_0'), uv: !!p.getAttribute('TEXCOORD_0'), nrm: !!p.getAttribute('NORMAL') });
        }
      }
      for (const c of node.listChildren()) walk(c);
    };
    walk(tile);
    items.sort((a, b) => b.tris - a.tris);
    for (const it of items.slice(0, 30)) {
      console.log(`  ${it.mesh} mat="${it.mat}" tris=${it.tris} col=${it.col} uv=${it.uv} nrm=${it.nrm}`);
    }
    console.log(`  ... total meshes inside tile 03-02: ${items.length}`);
  }
}

await inspect('Metropolis_From_GLb.glb');
await inspect('public/models/city.glb');
