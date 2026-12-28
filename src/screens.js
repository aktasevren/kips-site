// Tabelalardaki içerik: gerçek işlerin görselleri (public/isler) ve çalışma anında çizilen afişler.
import * as THREE from 'three';
import { LOGO, BRAND, pathOf } from './logo.js';
const FONT = '"Outfit Variable", sans-serif';
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const rr = (g, x, y, w, h, r, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const text = (g, s, x, y, size, f, wt = 700) => { g.fillStyle = f; g.font = `${wt} ${size}px ${FONT}`; g.fillText(s, x, y); };
export function drawLogo(g, x, y, w, ink, accent, parts = LOGO.parts) {
  g.save(); g.translate(x, y); g.scale(w / LOGO.width, w / LOGO.width);
  for (const p of parts) { g.fillStyle = p.accent ? accent : ink; g.fill(new Path2D(pathOf(p)), 'evenodd'); }
  g.restore();
}
const img = async (n) => { const i = new Image(); i.src = `/isler/${n}`; await i.decode(); return i; };
export async function loadWorks() {
  const [s1, s2, s3, t1, t2, t3, snail, still] = await Promise.all(['site-1.webp', 'site-2.webp', 'site-3.webp', 'tel-1.webp', 'tel-2.webp', 'tel-3.webp', 'salyangoz.webp', 'cekim.jpg'].map(img));
  return { sites: [[s1, 'snailtrail.xyz/tr/trails/tr/likya-yolu'], [s2, 'snailtrail.xyz/tr'], [s3, 'snailtrail.xyz/tr/trails']], phones: [t1, t2, t3], snail, still };
}
// Tarayıcı penceresi içinde yayındaki site
export const webScreens = (W) => W.sites.map(([im, url]) => tex(1200, 844, (g, w, h) => {
  g.drawImage(im, 0, 54); g.fillStyle = '#e9e7e3'; g.fillRect(0, 0, w, 54);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((k, i) => { g.fillStyle = k; g.beginPath(); g.arc(30 + i * 26, 27, 8, 0, 7); g.fill(); });
  rr(g, 300, 10, 600, 34, 10, '#fff'); g.textAlign = 'center'; text(g, url, 600, 34, 20, '#4a4a48', 500);
}));
export const phoneScreens = (W) => W.phones.map((im) => tex(im.width, im.height, (g) => g.drawImage(im, 0, 0)));

// Havadan çekim ekranı: durağa yaklaşınca oynar, uzaklaşınca durur
export function videoScreen(W) {
  const v = document.createElement('video'); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'none', src: '/isler/cekim.mp4' });
  const still = tex(1280, 720, (g, w, h) => g.drawImage(W.still, 0, 0, w, h)), live = new THREE.VideoTexture(v); live.colorSpace = THREE.SRGBColorSpace;
  let on = false;
  return { still, set(want, mat) {
    if (want !== on) { on = want; if (on) v.play().catch(() => {}); else v.pause(); }
    if (mat.map === still && v.readyState > 2 && v.currentTime > .05) { mat.map = live; }
  } };
}

// Grafik tasarım durağındaki afişler: Kips kimliği ve Snail Trail tanıtım işleri
const phone = (g, im, x, y, w, rot = 0) => { const h = w * im.height / im.width; g.save(); g.translate(x, y); g.rotate(rot); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 34; rr(g, -w / 2 - 9, -9, w + 18, h + 18, 40, '#2b3138'); g.shadowBlur = 0; g.beginPath(); g.roundRect(-w / 2, 0, w, h, 32); g.clip(); g.drawImage(im, -w / 2, 0, w, h); g.restore(); };
export const posters = (W) => [
  tex(640, 960, (g, w, h) => { // uygulama tanıtımı
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#0d3a2c'); r.addColorStop(1, '#06100d'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    text(g, 'Likya Yolu’nu', 46, 112, 66, '#fff', 700); text(g, 'etap etap yürü', 46, 184, 66, '#4ade80', 700);
    phone(g, W.phones[0], 150, 330, 250, -.09); phone(g, W.phones[2], 490, 330, 250, .09); phone(g, W.phones[1], 320, 268, 290);
  }),
  tex(640, 960, (g, w, h) => { // marka karakteri
    g.fillStyle = '#f7f1e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8dcc6'; g.beginPath(); g.arc(320, 420, 262, 0, 7); g.fill(); g.drawImage(W.snail, 70, 170, 500, 500);
    text(g, 'Nereye', 46, 800, 96, '#16241d', 800); text(g, 'yürüyelim?', 46, 892, 96, '#a83a12', 800); text(g, 'Snail Trail', 46, 84, 38, '#16241d', 700); text(g, 'snailtrail.xyz', 398, 84, 32, '#16241d', 500);
  }),
  tex(640, 960, (g, w, h) => { // Kips kimliği
    g.fillStyle = BRAND.sun; g.fillRect(0, 0, w, h); drawLogo(g, 60, 96, 520, BRAND.ink, '#fff');
    g.save(); g.shadowColor = 'rgba(60,35,0,.4)'; g.shadowBlur = 30; g.shadowOffsetY = 12; rr(g, 60, 440, 430, 250, 12, BRAND.ink); rr(g, 150, 640, 430, 250, 12, '#fff'); g.restore();
    drawLogo(g, 150, 515, 210, '#fff', BRAND.sun); drawLogo(g, 420, 672, 220, BRAND.ink, BRAND.sun, LOGO.parts.filter((p) => p.accent));
    text(g, 'Kips', 184, 712, 40, BRAND.ink, 700); text(g, 'Dijital ajans', 184, 746, 24, BRAND.ink, 500); text(g, 'Çekim, web, uygulama, tasarım', 184, 856, 21, BRAND.ink, 500);
  }),
  tex(640, 960, (g, w, h) => { // logo kullanımı
    g.fillStyle = BRAND.ink; g.fillRect(0, 0, w, h); drawLogo(g, -330, 90, 1500, '#fff', BRAND.sun, LOGO.parts.filter((p) => p.accent)); text(g, 'kips', 46, 910, 60, '#fff', 700);
  }),
];
