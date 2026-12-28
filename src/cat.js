// Oturan kedi heykeli: yumuşak birleşen hacimlerden (SDF) tek parça yüzey üretir. +z izleyiciye, -z manzaraya bakar.
import * as THREE from 'three';
import { fbm } from './terrain.js';
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function cone(x, y, z, a, b, r0, r1) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (r0 + (r1 - r0) * t);
}
const egg = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2]; return (Math.hypot(a, b, d) - 1) * Math.min(...r); };
const TAIL = new THREE.CatmullRomCurve3([[.1, .45, 1.0], [.75, .28, 1.45], [1.12, .16, 1.82], [1.14, -.35, 2.22], [1.0, -1.0, 2.3], [.55, -1.42, 2.32], [.12, -1.2, 2.34], [.1, -.85, 2.32]].map((p) => new THREE.Vector3(...p))).getPoints(18).map((p) => p.toArray());
function sdf(x, y, z) {
  const ax = Math.abs(x);
  let d = cone(x, y, z, [0, 1.12, .28], [0, 3.15, -.42], 1.14, .74);                 // gövde
  d = smin(d, egg(ax, y, z, [.86, .86, .08], [.56, .92, 1.06]), .35);                 // kalçalar
  d = smin(d, cone(ax, y, z, [.98, .22, -.4], [.95, .2, -1.2], .24, .22), .2);        // arka patiler
  d = smin(d, cone(ax, y, z, [.38, 2.5, -.85], [.36, .24, -1.2], .34, .24), .3);      // ön bacaklar
  d = smin(d, cone(x, y, z, [0, 3.2, -.42], [0, 4.2, -.52], .7, .56), .4);            // boyun
  d = smin(d, egg(x, y, z, [0, 4.72, -.62], [.94, .8, .86]), .3);                     // kafa
  d = smin(d, egg(x, y, z, [0, 4.5, -1.36], [.4, .3, .3]), .25);                      // burun
  d = smin(d, cone(ax, y, (z + .58) * 1.9, [.52, 5.12, 0], [.74, 5.98, .05], .42, .03), .14); // kulaklar
  if (z > .4) for (let i = 1; i < TAIL.length; i++) d = smin(d, cone(x, y, z, TAIL[i - 1], TAIL[i], .235 - i * .004, .235 - (i + 1) * .004), i < 5 ? .22 : .05);
  return d;
}
export function catGeometry(step = .095) {
  const lo = [-1.75, -1.85, -1.85], n = [Math.ceil(3.5 / step), Math.ceil(8.1 / step), Math.ceil(4.6 / step)], [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k);
  const F = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], K = [], I = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = sdf(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  const c1 = new THREE.Color('#ffffff'), c2 = new THREE.Color('#6f8a72'), c = new THREE.Color(), e = .02;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0, sx = 0, sy = 0, sz = 0;
    for (const [a, b] of EDGES) { const fa = F[at(i + a[0], j + a[1], k + a[2])], fb = F[at(i + b[0], j + b[1], k + b[2])]; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; m++; }
    if (!m) continue;
    let x = lo[0] + (i + sx / m) * step, y = lo[1] + (j + sy / m) * step, z = lo[2] + (k + sz / m) * step;
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(gx, gy, gz) || 1, d = sdf(x, y, z); gx /= l; gy /= l; gz /= l;
    id[at(i, j, k)] = P.length / 3; P.push(x - gx * d, y - gy * d, z - gz * d); N.push(gx, gy, gz);
    c.copy(c1).lerp(c2, Math.max(0, Math.min(.75, (fbm(x * 1.3 + z + 7, y * .8 - z) - .42) * 2.2 + (gy < -.2 ? .25 : 0)))); K.push(c.r, c.g, c.b); // hafif bakır pası
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[at(i, j, k)] < 0;
    if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
    if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
    if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I);
  return g;
}
const EDGES = [0, 1, 2].flatMap((ax) => [[0, 0], [0, 1], [1, 0], [1, 1]].map(([u, v]) => { const a = [0, 0, 0], b = [0, 0, 0]; a[(ax + 1) % 3] = b[(ax + 1) % 3] = u; a[(ax + 2) % 3] = b[(ax + 2) % 3] = v; b[ax] = 1; return [a, b]; }));
