// Kips logosunun tek kaynağı: SVG dosyaları, sayfa ve 3D sahne buradan beslenir.
// "i" harfi, arkası dönük oturan bir kedidir: nokta kafa, gövde çizgi, kuyruk satırın altına sarkar.
const arc = (cx, cy, rx, ry, a, b, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });
const bez = (p, q, r, s, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map((k) => u * u * u * p[k] + 3 * u * u * t * q[k] + 3 * u * t * t * r[k] + t * t * t * s[k]); });
// Bir çizgiye kalınlık verir (w: başlangıç ve bitiş kalınlığı, round: yuvarlak uç)
function stroke(line, w0, w1 = w0, round = false) {
  const L = [], R = [], dir = (i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  line.forEach(([x, y], i) => { const [dx, dy] = dir(i), w = (w0 + (w1 - w0) * i / (line.length - 1)) / 2; L.push([x - dy * w, y + dx * w]); R.push([x + dy * w, y - dx * w]); });
  const end = line.at(-1), [dx, dy] = dir(line.length - 1), a = Math.atan2(dy, dx) * 180 / Math.PI;
  return [...L, ...(round ? arc(...end, w1 / 2, w1 / 2, a + 90, a - 90, 10).slice(1, -1) : []), ...R.reverse()];
}
const cat = {
  head: [...bez([91, 1.5], [95, 3], [99, 6], [101.5, 8.5], 6), ...bez([112.5, 8.5], [115, 6], [119, 3], [123, 1.5], 6), ...bez([124.6, 10], [127, 25], [119, 34.5], [107, 34.5]), ...bez([107, 34.5], [95, 34.5], [87, 25], [89.4, 10]).slice(1)],
  body: [...bez([107, 39], [116, 39], [118.5, 46], [120, 55]), ...bez([120, 55], [121.5, 65], [131, 73], [131, 88]).slice(1), ...bez([131, 88], [131, 96], [127, 100], [120, 100], 8).slice(1), ...bez([94, 100], [87, 100], [83, 96], [83, 88], 8), ...bez([83, 88], [83, 73], [92.5, 65], [94, 55]).slice(1), ...bez([94, 55], [95.5, 46], [98, 39], [107, 39]).slice(1, -1)],
  tail: stroke([...bez([119, 95], [128, 112], [124, 127], [109, 126.5], 18), ...bez([109, 126.5], [100, 126], [97, 120], [100.5, 114.5], 10).slice(1)], 10, 7.5, true),
};
export const LOGO = {
  width: 262, height: 131,
  parts: [
    { id: 'k', pts: [[0,0],[20,0],[20,60],[43,36],[69,36],[42,64],[72,100],[47,100],[28,77],[20,85],[20,100],[0,100]] },
    { id: 'kafa', accent: true, pts: cat.head },
    { id: 'govde', accent: true, pts: cat.body },
    { id: 'kuyruk', accent: true, pts: cat.tail },
    { id: 'p', pts: [[142,36],[161,36],...arc(174, 68, 32, 32, -114, 114, 44),[161,131],[142,131]], hole: arc(174, 68, 13, 13, 0, 360, 32).slice(0, -1) },
    { id: 's', pts: stroke([...arc(236, 56.6, 16.2, 11.4, -28, -270, 26), ...arc(236, 79.4, 16.2, 11.4, -90, 152, 26).slice(1)], 18.4) },
  ],
};
export const CAT = LOGO.parts.filter((p) => p.accent);
export const BRAND = { ink: '#0F2438', sun: '#FFC21A', paper: '#F4F8FA' };
const ring = (q) => 'M' + q.map((v) => v.map((n) => +n.toFixed(1)).join(' ')).join('L') + 'Z';
export const pathOf = (p) => ring(p.pts) + (p.hole ? ring(p.hole) : '');

export function logoSVG({ ink = 'currentColor', accent = BRAND.sun, title = 'Kips', attrs = '' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO.width} ${LOGO.height}" role="img" aria-label="${title}" ${attrs}>` +
    LOGO.parts.map((p) => `<path fill="${p.accent ? accent : ink}" fill-rule="evenodd" d="${pathOf(p)}"/>`).join('') + '</svg>';
}
// Kare ikon: göz kırpan kedi yüzü (16 pikselde bile seçilsin diye yalnızca kafa)
export const iconSVG = (bg = BRAND.ink, fg = BRAND.sun) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280"><rect width="280" height="280" rx="62" fill="${bg}"/><g transform="translate(-428 36) scale(5.31 5.6)"><path fill="${fg}" d="${pathOf(CAT[0])}"/><ellipse cx="100" cy="19" rx="2.5" ry="4.2" fill="${bg}"/><path d="M110.4 20.2Q114.2 16.2 118 20.2" fill="none" stroke="${bg}" stroke-width="2.4" stroke-linecap="round"/></g></svg>`;
