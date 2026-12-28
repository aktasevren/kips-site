// Poly Haven (CC0) kaynaklarını web boyutuna indirir.
// Kullanım: node scripts/make-assets.mjs <ham-klasör>   (içinde raw/<model>/ ve t/*.jpg)
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const IN = process.argv[2], OUT = new URL('../public/dunya/', import.meta.url).pathname;
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
doc.createExtension(EXTTextureWebP).setRequired(true);
let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

const tex = async (name, img) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(await img.webp({ quality: 78, alphaQuality: 90 }).toBuffer()));
const T = (m, f) => `${IN}/raw/${m}/textures/${f}_1k.jpg`;
async function rockMat(m, base, size) {
  return doc.createMaterial(base).setRoughnessFactor(1).setMetallicFactor(0)
    .setBaseColorTexture(await tex(base + '_c', sharp(T(m, base + '_diff')).resize(size)))
    .setNormalTexture(await tex(base + '_n', sharp(T(m, base + '_nor_gl')).resize(size >> 1)));
}
async function leafMat(name, file, region) {
  let img = sharp(file); if (region) img = img.extract(region);
  const { data, info } = await img.resize(512, 512, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const o = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]], a = Math.max(0, Math.min(255, (Math.max(r, g, b) - 22) * 7));
    o[i * 4] = a > 130 ? r : 84; o[i * 4 + 1] = a > 130 ? g : 108; o[i * 4 + 2] = a > 130 ? b : 40; o[i * 4 + 3] = a;
  }
  return doc.createMaterial(name).setAlphaMode('MASK').setAlphaCutoff(.4).setDoubleSided(true).setRoughnessFactor(1).setMetallicFactor(0)
    .setBaseColorTexture(await tex(name, sharp(o, { raw: { width: info.width, height: info.height, channels: 4 } })));
}
const grab = (p) => ({ P: Float32Array.from(p.getAttribute('POSITION').getArray()), N: Float32Array.from(p.getAttribute('NORMAL').getArray()), U: Float32Array.from(p.getAttribute('TEXCOORD_0').getArray()), I: Uint32Array.from(p.getIndices().getArray()) });
function simplify(g, tris, err = .08) {
  let [I] = MeshoptSimplifier.simplify(g.I, g.P, 3, tris * 3, err, []);
  return compact({ ...g, I });
}
function compact({ P, N, U, I }) {
  const map = new Map(), p = [], n = [], u = [];
  const J = Uint32Array.from(I, (i) => { if (!map.has(i)) { map.set(i, map.size); p.push(P[i*3], P[i*3+1], P[i*3+2]); n.push(N[i*3], N[i*3+1], N[i*3+2]); u.push(U[i*2], U[i*2+1]); } return map.get(i); });
  return { P: Float32Array.from(p), N: Float32Array.from(n), U: Float32Array.from(u), I: J };
}
function comps(I, n) {
  const q = new Uint32Array(n).map((_, i) => i), f = (x) => { while (q[x] !== x) { q[x] = q[q[x]]; x = q[x]; } return x; };
  for (let i = 0; i < I.length; i += 3) { q[f(I[i])] = f(I[i+1]); q[f(I[i+1])] = f(I[i+2]); }
  const m = new Map(); for (let i = 0; i < I.length; i += 3) { const r = f(I[i]); if (!m.has(r)) m.set(r, []); m.get(r).push(I[i], I[i+1], I[i+2]); }
  return [...m.values()];
}
const solve3 = (M, b) => { const d = (a) => a[0]*(a[4]*a[8]-a[5]*a[7]) - a[1]*(a[3]*a[8]-a[5]*a[6]) + a[2]*(a[3]*a[7]-a[4]*a[6]); const D = d(M); return [0,1,2].map((c) => { const a = [...M]; for (let r = 0; r < 3; r++) a[r*3+c] = b[r]; return d(a) / D; }); };
// Her yaprağı (24 üçgen) tek dörtgene çevirir: UV -> konum eşlemesi en küçük karelerle bulunur
function leaves(g, count, grow, uvFix) {
  let c = comps(g.I, g.P.length / 3); const keep = Math.min(1, count / c.length); c = c.filter(() => rnd() < keep);
  const ctr = [0,0,0]; for (let i = 0; i < g.P.length; i++) ctr[i % 3] += g.P[i] / (g.P.length / 3);
  const P = [], N = [], U = [], I = [];
  for (const ix of c) {
    const vs = [...new Set(ix)]; const M = Array(9).fill(0), B = [[0,0,0],[0,0,0],[0,0,0]]; let u0 = 9, u1 = -9, v0 = 9, v1 = -9; const m = [0,0,0];
    for (const i of vs) { const r = [g.U[i*2], g.U[i*2+1], 1]; u0 = Math.min(u0, r[0]); u1 = Math.max(u1, r[0]); v0 = Math.min(v0, r[1]); v1 = Math.max(v1, r[1]);
      for (let a = 0; a < 3; a++) { m[a] += g.P[i*3+a] / vs.length; for (let b = 0; b < 3; b++) { M[a*3+b] += r[a] * r[b]; B[b][a] += r[a] * g.P[i*3+b]; } } }
    M[0] += 1e-9; M[4] += 1e-9; const A = B.map((b) => solve3(M, b)); if (A.flat().some((x) => !isFinite(x))) continue;
    const base = P.length / 3; let o = m.map((x, k) => x - ctr[k]); o[1] += .35; const L = Math.hypot(...o) || 1;
    for (const [u, v] of [[u0,v0],[u1,v0],[u1,v1],[u0,v1]]) { for (let k = 0; k < 3; k++) P.push(m[k] + (A[k][0]*u + A[k][1]*v + A[k][2] - m[k]) * grow); N.push(o[0]/L, o[1]/L, o[2]/L); U.push(...uvFix(u, v)); }
    I.push(base, base+1, base+2, base, base+2, base+3);
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), I: Uint32Array.from(I) };
}
function mesh(name, prims) {
  const m = doc.createMesh(name);
  for (const [g, mat] of prims) {
    const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
    m.addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', g.P)).setAttribute('NORMAL', acc('VEC3', g.N)).setAttribute('TEXCOORD_0', acc('VEC2', g.U)).setIndices(acc('SCALAR', g.I)));
    console.log(name, mat.getName(), g.I.length / 3, 'üçgen');
  }
  scene.addChild(doc.createNode(name).setMesh(m));
}
const load = async (n) => (await io.read(`${IN}/raw/${n}/${n}_1k.gltf`)).getRoot().listMeshes().map((m) => m.listPrimitives().map((p) => ({ g: grab(p), m: p.getMaterial().getName() })));

for (const [n, tris, size, base] of [['mountainside', 9000, 1024, 'mountainside'], ['namaqualand_cliff_01', 6000, 1024, 'namaqualand_cliff_01'], ['namaqualand_boulder_03', 1600, 512, 'namaqualand_boulder_03'], ['rock_face_02', 3000, 512, 'rock_face_02']]) {
  mesh(n, [[simplify((await load(n))[0][0].g, tris), await rockMat(n, base, size)]]);
}
{ const L = await load('rock_moss_set_01'), mat = await rockMat('rock_moss_set_01', 'rock_moss_set_01', 512); [0, 3, 5].forEach((k, i) => 0); for (const [i, k] of [0, 3, 5].entries()) mesh('moss' + i, [[simplify(L[k][0].g, 520, .2), mat]]); }
{ const L = await load('rock_moss_set_02'), mat = await rockMat('rock_moss_set_02', 'rock_moss_set_02', 512); mesh('moss3', [[simplify(L[4][0].g, 420, .2), mat]]); }
{ // büyük ağaç
  const [t, l, b] = (await load('island_tree_02'))[0]; const n = 'island_tree_02';
  const bark = doc.createMaterial('bark').setRoughnessFactor(1).setMetallicFactor(0).setBaseColorTexture(await tex('bark_c', sharp(T(n, n + '_diff')).resize(1024))).setNormalTexture(await tex('bark_n', sharp(T(n, n + '_nor_gl')).resize(512)));
  const br = doc.createMaterial('dal').setRoughnessFactor(1).setMetallicFactor(0).setBaseColorTexture(await tex('dal_c', sharp(T(n, n + '_branches_diff')).resize(256)));
  const kept = comps(b.g.I, b.g.P.length / 3).filter(() => rnd() < .4).flat();
  mesh('agac', [[simplify(t.g, 7000), bark], [simplify({ ...b.g, I: Uint32Array.from(kept) }, 14000, .3), br], [leaves(l.g, 11000, 1.75, (u, v) => [u, v]), await leafMat('yaprak', T(n, n + '_leaves_diff'))]]);
}
{ // çalılar: tek atlas, yapraklar sol üstte
  const n = 'searsia_lucida', L = await load(n), R = { left: 0, top: 0, width: 640, height: 420 };
  const bark = doc.createMaterial('cali').setRoughnessFactor(1).setMetallicFactor(0).setBaseColorTexture(await tex('cali_c', sharp(T(n, n + '_diff')).resize(512))), leaf = await leafMat('cali_yaprak', T(n, n + '_diff'), R);
  for (const [i, k] of [0, 1, 2].entries()) { const [a, l] = L[k]; mesh('cali' + i, [[simplify(a.g, 600, .5), bark], [leaves(l.g, 850, 2.4, (u, v) => [u * 1024 / R.width, v * 1024 / R.height]), leaf]]); }
}
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT + 'ada.glb', doc);
await sharp(`${IN}/t/sky.jpg`).extract({ left: 0, top: 0, width: 8192, height: 2048 }).resize(4096, 1024, { fit: 'fill' }).webp({ quality: 80 }).toFile(OUT + 'gok.webp');
await sharp(`${IN}/t/leafy_grass.jpg`).resize(512).webp({ quality: 72 }).toFile(OUT + 'cimen.webp');
await sharp(`${IN}/t/coast_sand_01.jpg`).resize(512).webp({ quality: 72 }).toFile(OUT + 'kum.webp');
await sharp(T('mountainside', 'mountainside_diff')).extract({ left: 420, top: 160, width: 420, height: 420 }).resize(512).webp({ quality: 76 }).toFile(OUT + 'kaya.webp');
