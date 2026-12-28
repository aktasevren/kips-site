// Tabelalardaki ve "İşler" bölümündeki gerçek SnailTrail görsellerini web boyutuna indirir.
// Kullanım: node scripts/make-isler.mjs <snail-trail klasörü> <site ekran görüntüleri klasörü>
import sharp from 'sharp';
import { copyFileSync } from 'node:fs';
const [src, web] = process.argv.slice(2), out = new URL('../public/isler/', import.meta.url).pathname;
const store = `${src}/store-assets/gorsel/2026-09-magazada/ios/tr`;
for (const [n, f] of [[1, '01'], [2, '02'], [3, '03'], [4, '08']])
  await sharp(`${store}/${f}.png`).extract({ left: 108, top: 472, width: 1074, height: 2324 }).resize(560).webp({ quality: 82 }).toFile(`${out}tel-${n}.webp`);
for (const [n, f] of [[1, 'w1'], [2, 'snailtr'], [3, 'w3']])
  await sharp(`${web}/${f}.png`).resize(1200).webp({ quality: 82 }).toFile(`${out}site-${n}.webp`);
copyFileSync(`${src}/snailtrail-web/public/snail_logo_480.webp`, `${out}salyangoz.webp`);
