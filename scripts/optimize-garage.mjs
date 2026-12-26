import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const SRC = 'c:\\Users\\deepe\\Downloads\\8000_followerstm.glb';
const OUT = path.resolve('public/models/garage.glb');

// Showcase car nodes to REMOVE (keep ONLY the garage building — our own Supra goes inside!)
const CAR_NODE_NAMES = new Set([
  'Undercarriage_16',
  'Trunk.001_17',
  'Taillights.001_18',
  'Taillights_19',
  'Headlights_21',
  'Front Driver Side Door.002_22',
  'Front Driver Side Door.001_23',
  'EngineHood.001_24',
  'EngineHood_25',
  'DoorFrLeft_26',
  'Coloured.001_27',
  'Circle.002_28',
  'Circle.001_29',
  'Bodyshell.004_30',
  'Bodyshell.003_31',
  'Bodyshell.002_32',
  'Bodyshell.001_33',
  'Bodyshell_35',
  'Body.004_36',
  'Body.003_37',
  'Body.002_38',
  'Body.001_39',
  'Body_40',
]);

function countTris(doc) {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      t += Math.floor((idx ? idx.getCount() : (pos ? pos.getCount() : 0)) / 3);
    }
  }
  return t;
}

function simplifyNodeMeshes(node, targetRatio, errLimit = 0.05) {
  const walk = (n) => {
    const m = n.getMesh();
    if (m) {
      for (const p of m.listPrimitives()) {
        const idxAcc = p.getIndices();
        const posAcc = p.getAttribute('POSITION');
        if (!idxAcc || !posAcc) continue;
        const srcCount = posAcc.getCount();
        if (srcCount < 500) continue;
        const raw = idxAcc.getArray();
        const indices = raw instanceof Uint32Array ? raw : new Uint32Array(raw);
        const posArr = posAcc.getArray();
        const posF32 = posArr instanceof Float32Array ? posArr : new Float32Array(posArr);
        const target = Math.max(12, Math.floor((indices.length * targetRatio) / 3) * 3);
        if (target >= indices.length) continue;

        const [dst] = MeshoptSimplifier.simplifySloppy
          ? MeshoptSimplifier.simplifySloppy(indices, posF32, 3, target, errLimit)
          : MeshoptSimplifier.simplify(indices, posF32, 3, target, errLimit);
        if (dst && dst.length >= 12 && dst.length < indices.length) {
          idxAcc.setArray(srcCount > 65535 ? dst : new Uint16Array(dst));
        }
      }
    }
    for (const c of n.listChildren()) walk(c);
  };
  walk(node);
}

async function main() {
  await MeshoptSimplifier.ready;
  const beforeMB = fs.statSync(SRC).size / (1024 * 1024);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(SRC);
  const beforeTris = countTris(doc);

  const root = doc.getRoot().listNodes().find((n) => n.getName() === 'GLTF_SceneRootNode');
  if (!root) throw new Error('GLTF_SceneRootNode not found');

  let removed = 0;
  for (const ch of [...root.listChildren()]) {
    const nm = ch.getName() || '';
    if (CAR_NODE_NAMES.has(nm)) {
      ch.dispose();
      removed++;
    } else if (/^Plane\.004_14$/.test(nm)) {
      // Remove insane 2.1M-tri hyper-subdivided sheet (tiny prop/mat)
      console.log('Dropping ultra-heavy 2.1M-tri mesh:', nm);
      ch.dispose();
      removed++;
    } else if (/^Elice/i.test(nm)) {
      // Simplify the 3 wall fan blades (195k tris each -> ~6k each!)
      console.log('Simplifying fan:', nm);
      simplifyNodeMeshes(ch, 0.03, 0.1);
    }
  }

  await doc.transform(prune(), dedup());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await io.write(OUT, doc);

  const afterMB = fs.statSync(OUT).size / (1024 * 1024);
  const afterTris = countTris(doc);
  console.log(`Removed ${removed} car/ultra-heavy nodes.`);
  console.log(`Garage size: ${beforeMB.toFixed(2)} MB -> ${afterMB.toFixed(2)} MB`);
  console.log(`Garage tris: ${beforeTris.toLocaleString()} -> ${afterTris.toLocaleString()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
