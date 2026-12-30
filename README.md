# ⚡ ZanForecast

Web app ramalan cuaca hiper-lokal dengan tampilan **iOS Glassmorphism**, **ringkasan pintar AI-style** (mirip Google AI Overview), **tabel jam ringkas**, grafik suhu & hujan, dan fitur **share WhatsApp instan** (teks rapi + kartu gambar 4:5 / 9:16 WA Status + dynamic OG link preview).

## Fitur Utama
- ✦ **Ringkasan Cuaca Pintar** — Narasi otomatis Bahasa Indonesia dengan highlight jam puncak & peluang hujan tertinggi.
- 🕒 **Tabel Ringkas & Per Jam** — Otomatis mengelompokkan jam dengan kondisi sama (contoh: `23:00 - 01:00`, `20% - 25%`).
- 💬 **Share WhatsApp Instan** — Buka langsung `wa.me` dengan format rapi, bold, emoji, & link lokasi spesifik.
- 🖼️ **Generator Kartu Gambar PNG** — Render kartu glassmorphism resolusi tinggi langsung di browser (`4:5 Chat/Grup` & `9:16 WA Status`).
- 🔗 **Dynamic Open Graph Preview** — Server Express (`server/index.js`) otomatis menyuntikkan suhu & kondisi real-time ke `og:title` / `og:description` saat link dipaste di WA/Telegram.
- 📍 **Pencarian Lokasi Indonesia + GPS** — Support cari kelurahan, kecamatan, kota via Nominatim & Open-Meteo (tanpa API key!).

## Development
```bash
npm install
npm run dev
```

## Production Build & Run di VPS (`zanfor.zandev.id`)
```bash
git clone https://github.com/mistererte234-source/ZanForecast.git
cd ZanForecast
npm install
npm run build
```

Jalankan dengan PM2:
```bash
PORT=3000 pm2 start server/index.js --name zanforecast
pm2 save
```

Contoh Nginx Reverse Proxy (`/etc/nginx/sites-available/zanfor.zandev.id`):
```nginx
server {
    server_name zanfor.zandev.id;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Aktifkan SSL:
```bash
sudo certbot --nginx -d zanfor.zandev.id
```

---
Crafted by [Zandev](https://zandev.id)
