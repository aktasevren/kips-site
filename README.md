# Kips

Drone çekimi, web sitesi, mobil uygulama ve grafik tasarım yapan Kips dijital ajansının sitesi. Kaydırdıkça bir adanın içinde gezilir; three.js ile yapıldı.

## Çalıştırma

Node 20 veya üstü gerekir.

```bash
npm install
npm run dev       # yerelde açar
npm run build     # dist/ klasörüne yayın sürümü
npm run logo      # logo dosyalarını yeniden üretir
```

## Nerede ne var

- `index.html`: metinler
- `src/config.js`: iletişim bilgileri (boş alan sitede görünmez, form da çalışmaz)
- `src/world.js`: 3D sahne ve kamera durakları
- `src/screens.js`: tabelalar, telefonlar ve afişler
- `src/logo.js`: logonun tek kaynağı

## İlham

Kaydırarak gezilen ada fikri Atul Meshram'ın [parikrama.world](https://parikrama.world) sitesinden esinlenmiştir. O sitenin kodu ve görselleri bu depoda yoktur.

Kullanılan model, doku ve videoların kaynakları: [KAYNAKLAR.md](KAYNAKLAR.md)
