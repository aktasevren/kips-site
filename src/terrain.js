// Adanın yükseklik fonksiyonu. Zemin, bitki yerleşimi, kamera ve kıyı köpüğü aynı kaynağı kullanır.
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 9, y * 2.1) * .3 + noise(x * 4.3, y * 4.3 + 5) * .15;
export const EXTENT = 190;
export const HILL = { x: 8, z: -14, fx: -.6, fz: .8 };      // f: şelale yüzünün baktığı yön
export const POND = { x: -2.6, z: .2, r: 4.6, y: 3.3 };
export function height(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  const edge = 48 + Math.sin(a * 3 + 1) * 3.5 + Math.sin(a * 5 + 2) * 2 + (fbm(x * .06 + 40, z * .06 + 40) - .5) * 9;
  let h = mix(-9, 1.5, smooth(edge + 9, edge - 7, r));
  const inland = smooth(edge - 5, edge - 22, r);
  h += 1.7 * inland + (fbm(x * .055, z * .055) - .45) * 4.2 * inland;
  const dx = x - HILL.x, dz = z - HILL.z, d = Math.hypot(dx, dz);
  const along = dx * HILL.fx + dz * HILL.fz, lat = dx * HILL.fz - dz * HILL.fx;
  const cut = smooth(8.5, 11.5, along) * smooth(13, 8, Math.abs(lat));
  h += (20.5 * smooth(29, 3, d + (fbm(x * .1, z * .1) - .5) * 7) + (noise(x * .2, z * .2) - .5) * 1.2 * inland) * (1 - cut * .96);
  h = mix(h, 22.6, smooth(7.5, 4.6, d));
  h = mix(h, POND.y - 1.1, smooth(POND.r + 1.4, POND.r - 1.6, Math.hypot(x - POND.x, z - POND.z)));
  if (h < -1) h += (fbm(x * .12, z * .12) - .5) * 1.6;
  return h;
}
