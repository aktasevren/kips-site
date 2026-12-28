import '@fontsource-variable/outfit/index.css';
import './style.css';
import { logoSVG } from './logo.js';
import { CONTACT } from './config.js';

for (const l of document.querySelectorAll('.logo')) l.innerHTML = logoSVG({ ink: '#fff' });

// --- İletişim kanalları
const links = [
  CONTACT.email && ['E-posta gönder', `mailto:${CONTACT.email}`],
  CONTACT.phone && ['Telefonla ara', `tel:${CONTACT.phone.replace(/\s/g, '')}`],
  CONTACT.whatsapp && ['WhatsApp’tan yaz', `https://wa.me/${CONTACT.whatsapp}`],
  CONTACT.instagram && ['Instagram', `https://instagram.com/${CONTACT.instagram}`],
].filter(Boolean);
const box = document.getElementById('iletisim-kanallari');
for (const [text, href] of links) {
  const a = Object.assign(document.createElement('a'), { className: 'cam vurgu', textContent: text, href });
  box.append(a);
}
// Form sunucuya bir şey göndermez: mesajı WhatsApp'ta ya da e-posta uygulamasında hazır açar.
const form = document.getElementById('form'), send = form.querySelector('button'), note = document.getElementById('form-not');
const ready = CONTACT.whatsapp || CONTACT.email;
form.hidden = !ready && !import.meta.env.DEV;
send.textContent = CONTACT.whatsapp || !CONTACT.email ? 'WhatsApp’ta gönder' : 'E-postayla gönder';
send.disabled = !ready;
note.textContent = ready ? 'Mesajınız hazır açılır, son kontrolü yapıp siz gönderirsiniz.' : 'Taslak: WhatsApp numarası ya da e-posta src/config.js dosyasına yazılınca çalışır.';
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const d = new FormData(form), jobs = d.getAll('is').join(', ');
  const body = `Merhaba, ben ${d.get('ad')}.${jobs ? `\nİlgilendiğim iş: ${jobs}` : ''}\n\n${d.get('mesaj')}`;
  if (CONTACT.whatsapp) open(`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
  else location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(jobs || 'Yeni iş')}&body=${encodeURIComponent(body)}`;
});

// --- Kaydırma -> durak ilerlemesi (0..5). Ölçüler yalnızca boyut değişince okunur.
const sections = [...document.querySelectorAll('#ada section')];
const navLinks = [...document.querySelectorAll('nav a')];
let stops = [], pageTop = 0;
function measure() {
  const vh = innerHeight, max = document.getElementById('ada').offsetHeight - vh;
  pageTop = max + vh;
  stops = sections.map((s, i) => i === 0 ? 0 : i === sections.length - 1 ? max : s.offsetTop + (s.offsetHeight - vh) / 2);
}
function progress() {
  const y = scrollY;
  for (let i = 1; i < stops.length; i++) {
    if (y <= stops[i]) return i - 1 + Math.max(0, (y - stops[i - 1]) / (stops[i] - stops[i - 1]));
  }
  return stops.length - 1;
}
let active = -1;
function markNav() {
  document.documentElement.classList.toggle('sayfada', scrollY > pageTop - innerHeight * .6);
  const i = Math.round(progress());
  if (i === active) return;
  active = i;
  sections.forEach((s, k) => s.classList.toggle('etkin', k === i));
  for (const a of navLinks) {
    if (a.hash === '#' + sections[i].id) {
      a.setAttribute('aria-current', 'true');
    }
    else a.removeAttribute('aria-current');
  }
}
measure(); markNav();
addEventListener('resize', measure);
document.fonts.ready.then(measure);
addEventListener('scroll', markNav, { passive: true });
// Menü, bölümün başına değil kameranın durduğu noktaya götürür.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  const i = a ? sections.findIndex((s) => '#' + s.id === a.hash) : -1;
  if (i < 0) return;
  e.preventDefault();
  history.replaceState(null, '', a.hash);
  scrollTo({ top: stops[i] });
});

// --- Dalga sesi: dosya yok, tarayıcıda üretilir
let audio;
function sound(on) {
  if (on && !audio) {
    const ctx = new AudioContext(), len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) d[i] = (b = b * .97 + (Math.random() * 2 - 1) * .03) * 6;
    const src = new AudioBufferSourceNode(ctx, { buffer: buf, loop: true }), low = new BiquadFilterNode(ctx, { frequency: 900 }), swell = new GainNode(ctx, { gain: .5 }), out = new GainNode(ctx, { gain: 0 });
    const lfo = new OscillatorNode(ctx, { frequency: .11 }), depth = new GainNode(ctx, { gain: .32 });
    lfo.connect(depth).connect(swell.gain); src.connect(low).connect(swell).connect(out).connect(ctx.destination); src.start(); lfo.start();
    audio = { ctx, low, out };
    setInterval(() => { const p = progress(); low.frequency.setTargetAtTime(p > 2.8 && p < 3.25 ? 190 : 900, ctx.currentTime, .4); }, 300);
  }
  if (!audio) return;
  audio.ctx.resume(); audio.out.gain.setTargetAtTime(on ? .35 : 0, audio.ctx.currentTime, .4);
}
function toggle(id, on, off, initial, fn) {
  const b = document.getElementById(id); let v = initial;
  const set = () => { b.setAttribute('aria-pressed', v); b.textContent = v ? on : off; fn(v); };
  b.onclick = () => { v = !v; set(); }; set();
}
toggle('ses', 'Sesi kapat', 'Sesi aç', false, sound);

// --- 3D sahne ayrı parça olarak, metin ekrana geldikten sonra yüklenir.
const canvas = document.getElementById('sahne');
requestAnimationFrame(() => setTimeout(async () => {
  try {
    const { startWorld } = await import('./world.js');
    const world = await startWorld(canvas, progress, () => scrollY >= pageTop + 4);
    canvas.classList.add('hazir');
    toggle('hareket', 'Hareketi başlat', 'Hareketi durdur', matchMedia('(prefers-reduced-motion: reduce)').matches, world.setPaused);
    toggle('gece', 'Gündüz görünümü', 'Gece görünümü', false, world.setNight);
  } catch (err) {
    console.warn('3D sahne açılamadı, sade görünüm kullanılıyor.', err);
    document.documentElement.classList.add('sahnesiz');
  }
}, 0));
