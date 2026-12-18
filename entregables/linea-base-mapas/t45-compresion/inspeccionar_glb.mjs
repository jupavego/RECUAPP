// Inspección de un GLB: extensiones, texturas, bytes por atributo/modo de compresión
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';
await MeshoptDecoder.ready;
const f = process.argv[2];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const d = await io.readBinary(readFileSync(f));
const r = d.getRoot();
console.log('extensiones', r.listExtensionsUsed().map(e => e.extensionName));
console.log('mallas', r.listMeshes().length, 'texturas', r.listTextures().length, 'materiales', r.listMaterials().length);
for (const t of r.listTextures()) console.log(' tex', t.getMimeType(), t.getImage().length, t.getSize());
let tot = {};
for (const a of r.listAccessors()) { const k = a.getType() + '/' + a.getComponentType(); tot[k] = (tot[k] || 0) + a.getArray().byteLength; }
console.log('bytes sin comprimir por tipo', tot);
const j = JSON.parse(Buffer.from(readFileSync(f).subarray(20, 20 + readFileSync(f).readUInt32LE(12))).toString());
let modos = {}; for (const b of j.bufferViews || []) { const m = b.extensions?.EXT_meshopt_compression; if (m) { const k = m.mode + (m.filter && m.filter !== 'NONE' ? '+' + m.filter : ''); modos[k] = (modos[k] || 0) + m.byteLength; } }
console.log('meshopt (bytes comprimidos por modo/filtro)', modos);
