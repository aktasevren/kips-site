import { writeFileSync } from 'node:fs';
import { BRAND, logoSVG, iconSVG } from '../src/logo.js';
const w = (n, s) => writeFileSync(new URL('../public/logo/' + n, import.meta.url), s + '\n');
w('kips-logo.svg', logoSVG({ ink: BRAND.ink }));
w('kips-logo-beyaz.svg', logoSVG({ ink: '#FFFFFF' }));
w('kips-logo-tek-renk.svg', logoSVG({ ink: BRAND.ink, accent: BRAND.ink }));
w('kips-ikon.svg', iconSVG()); // favicon, uygulama ikonu, profil resmi
