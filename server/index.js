import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;');
}

function decodeWmoShort(code, precipProb = 0) {
  if (code === 99 || (code === 95 && precipProb >= 75)) return 'Hujan Deras & Petir';
  if (code === 96) return 'Hujan Petir';
  if (code === 95) return 'Badai Petir';
  if (code === 65 || code === 82) return 'Hujan Deras';
  if (code === 63 || code === 81) return 'Hujan Sedang';
  if (code === 61 || code === 80) return 'Hujan Ringan';
  if (code >= 51 && code <= 57) return 'Gerimis';
  if (code === 45 || code === 48) return 'Berkabut';
  if (code === 3) return 'Berawan Tebal';
  if (code === 2 || code === 1) return 'Cerah Berawan';
  return 'Cerah';
}

function getTzLabel(timezone = 'Asia/Jakarta') {
  if (timezone === 'Asia/Jakarta' || timezone === 'Asia/Pontianak') return 'WIB';
  if (timezone === 'Asia/Makassar') return 'WITA';
  if (timezone === 'Asia/Jayapura') return 'WIT';
  return 'WIB';
}

async function fetchLiveSnapshot(lat, lon) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2800);
  const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&hourly=temperature_2m,precipitation_probability,weather_code&timezone=auto&forecast_days=2`;
  const apiRes = await fetch(apiUrl, { signal: controller.signal });
  clearTimeout(timeout);
  if (!apiRes.ok) throw new Error('Open-Meteo error');
  const w = await apiRes.json();

  const curTemp = Math.round(w.current?.temperature_2m ?? 0);
  const curHumidity = Math.round(w.current?.relative_humidity_2m ?? 0);
  const curWind = Math.round(w.current?.wind_speed_10m ?? 0);
  const curTime = String(w.current?.time || '');
  const curHourPrefix = curTime.slice(0, 13);
  const updatedAt = curTime.split('T')[1]?.slice(0, 5) || '--:--';
  const tzLabel = getTzLabel(w.timezone);

  const times = w.hourly?.time || [];
  let startIdx = times.findIndex((t) => t.startsWith(curHourPrefix));
  if (startIdx < 0) startIdx = 0;

  const nextHours = times.slice(startIdx, startIdx + 7).map((iso, i) => {
    const idx = startIdx + i;
    const prob = Math.round(w.hourly?.precipitation_probability?.[idx] ?? 0);
    const code = w.hourly?.weather_code?.[idx] ?? 0;
    return {
      hour: iso.split('T')[1]?.slice(0, 5) || '--:--',
      temp: Math.round(w.hourly?.temperature_2m?.[idx] ?? curTemp),
      prob,
      code,
      label: decodeWmoShort(code, prob),
    };
  });

  const curProb = nextHours[0]?.prob ?? 0;
  const peak = nextHours.reduce((best, h) => (h.prob > best.prob ? h : best), nextHours[0] || { hour: '--:--', prob: curProb, label: 'Cerah' });
  const cond = decodeWmoShort(w.current?.weather_code ?? 0, curProb);

  return { curTemp, curHumidity, curWind, curProb, cond, updatedAt, tzLabel, peak, nextHours };
}

function buildOgSvg({ name, area, snap }) {
  const safeName = escapeXml(name.length > 34 ? name.slice(0, 32) + '...' : name);
  const safeArea = escapeXml(area.length > 52 ? area.slice(0, 50) + '...' : area);
  const headline = snap
    ? `${snap.peak.label} sekitar pukul ${snap.peak.hour.replace(':', '.')} ${snap.tzLabel} • peluang hujan puncak ${snap.peak.prob}%`
    : 'Prakiraan cuaca hiper-lokal per jam & ringkasan pintar siap share WA.';

  const hours = snap?.nextHours?.slice(0, 6) || [];
  const cardTiles = hours
    .map((h, i) => {
      const x = 68 + i * 178;
      const isPeak = h.prob >= 65;
      const fill = isPeak ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.065)';
      const stroke = isPeak ? 'rgba(125,211,252,0.55)' : 'rgba(255,255,255,0.12)';
      const barW = Math.max(8, Math.round((h.prob / 100) * 124));
      return `
      <g>
        <rect x="${x}" y="408" width="162" height="140" rx="22" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
        <text x="${x + 81}" y="440" text-anchor="middle" fill="#CBD5E1" font-size="20" font-weight="600" font-family="DejaVu Sans, Arial, sans-serif">${escapeXml(h.hour)}</text>
        <text x="${x + 81}" y="486" text-anchor="middle" fill="#FFFFFF" font-size="34" font-weight="800" font-family="DejaVu Sans, Arial, sans-serif">${h.temp}°</text>
        <text x="${x + 81}" y="514" text-anchor="middle" fill="#7DD3FC" font-size="18" font-weight="700" font-family="DejaVu Sans, Arial, sans-serif">${h.prob}% hujan</text>
        <rect x="${x + 19}" y="527" width="124" height="6" rx="3" fill="rgba(255,255,255,0.14)"/>
        <rect x="${x + 19}" y="527" width="${barW}" height="6" rx="3" fill="${isPeak ? '#38BDF8' : '#818CF8'}"/>
      </g>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070B14"/>
      <stop offset="50%" stop-color="#0F1B33"/>
      <stop offset="100%" stop-color="#080D1C"/>
    </linearGradient>
    <radialGradient id="orb1" cx="18%" cy="18%" r="45%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="85%" cy="78%" r="42%">
      <stop offset="0%" stop-color="#6366F1" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#6366F1" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.04"/>
    </linearGradient>
    <linearGradient id="pill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#2563EB" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#6366F1" stop-opacity="0.45"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#orb1)"/>
  <rect width="1200" height="630" fill="url(#orb2)"/>

  <!-- Outer glass card -->
  <rect x="34" y="30" width="1132" height="570" rx="34" fill="url(#glass)" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>

  <!-- Top Brand Row -->
  <text x="68" y="84" fill="#38BDF8" font-size="22" font-weight="800" letter-spacing="2" font-family="DejaVu Sans, Arial, sans-serif">ZANFORECAST LIVE</text>
  <text x="1132" y="84" text-anchor="end" fill="#94A3B8" font-size="20" font-weight="600" font-family="DejaVu Sans, Arial, sans-serif">${snap ? `Update ${snap.updatedAt} ${snap.tzLabel}` : 'zanfor.zandev.id'}</text>

  <!-- Location & Big Temp -->
  <text x="68" y="168" fill="#FFFFFF" font-size="52" font-weight="800" font-family="DejaVu Sans, Arial, sans-serif">${safeName}</text>
  <text x="68" y="210" fill="#94A3B8" font-size="24" font-weight="500" font-family="DejaVu Sans, Arial, sans-serif">${safeArea}</text>

  ${snap ? `
  <text x="1132" y="182" text-anchor="end" fill="#FFFFFF" font-size="96" font-weight="800" font-family="DejaVu Sans, Arial, sans-serif">${snap.curTemp}°</text>
  <text x="1132" y="220" text-anchor="end" fill="#BAE6FD" font-size="26" font-weight="700" font-family="DejaVu Sans, Arial, sans-serif">${escapeXml(snap.cond)}</text>
  ` : ''}

  <!-- Highlight AI Summary Banner -->
  <rect x="68" y="256" width="1064" height="114" rx="22" fill="url(#pill)" stroke="rgba(125,211,252,0.34)" stroke-width="1.5"/>
  <text x="98" y="298" fill="#93C5FD" font-size="19" font-weight="800" letter-spacing="1.2" font-family="DejaVu Sans, Arial, sans-serif">RINGKASAN CUACA</text>
  <text x="98" y="340" fill="#FFFFFF" font-size="27" font-weight="700" font-family="DejaVu Sans, Arial, sans-serif">${escapeXml(headline)}</text>

  <!-- Hourly tiles -->
  ${cardTiles}

  <!-- Footer -->
  <text x="600" y="582" text-anchor="middle" fill="#94A3B8" font-size="19" font-weight="600" font-family="DejaVu Sans, Arial, sans-serif">zanfor.zandev.id  •  crafted by zandev.id</text>
</svg>`;
}

// Health check for VPS / PM2 / Nginx monitoring
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'ZanForecast', time: new Date().toISOString() });
});

// Dynamic PNG OG Image for rich WhatsApp / Telegram link previews!
app.get('/api/og-image.png', async (req, res) => {
  const lat = Number(req.query.lat) || -7.3106;
  const lon = Number(req.query.lon) || 112.7851;
  const name = typeof req.query.name === 'string' && req.query.name.trim() ? req.query.name.trim().slice(0, 60) : 'Wonorejo, Surabaya';
  const area = typeof req.query.area === 'string' && req.query.area.trim() ? req.query.area.trim().slice(0, 90) : name;

  let snap = null;
  try {
    snap = await fetchLiveSnapshot(lat, lon);
  } catch {
    snap = null;
  }

  try {
    const svg = buildOgSvg({ name, area, snap });
    const png = await sharp(Buffer.from(svg)).png({ quality: 90 }).toBuffer();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(png);
  } catch (err) {
    console.error('OG image render error:', err);
    res.status(500).send('Failed to render OG image');
  }
});

// Serve static assets from Vite build (disable auto index so we can inject OG tags on "/")
app.use(express.static(distDir, { index: false }));

// Dynamic OG meta tag injection for WhatsApp / Telegram link previews
app.get('/{*splat}', async (req, res) => {
  if (!fs.existsSync(indexHtmlPath)) {
    return res.status(503).send('Build belum tersedia. Jalankan "npm run build" dulu.');
  }

  let html = fs.readFileSync(indexHtmlPath, 'utf-8');

  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 80) : '';
  const area = typeof req.query.area === 'string' ? req.query.area.slice(0, 120) : name;

  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && name;
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'zanfor.zandev.id';
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const currentUrl = `${proto}://${host}${req.originalUrl}`;

  const ogParams = new URLSearchParams();
  if (hasCoords) {
    ogParams.set('lat', String(lat));
    ogParams.set('lon', String(lon));
    ogParams.set('name', name);
    ogParams.set('area', area);
  }
  const ogImageUrl = `${proto}://${host}/api/og-image.png${ogParams.toString() ? `?${ogParams.toString()}` : ''}`;

  let ogTitle = 'ZanForecast — Ramalan Cuaca Hiper-Lokal';
  let ogDesc = 'Cek prakiraan cuaca per jam, ringkasan pintar AI-style, dan langsung bagikan ke WhatsApp.';

  if (hasCoords) {
    ogTitle = `Cuaca ${name} — ZanForecast`;
    ogDesc = `Prakiraan cuaca terbaru & ringkasan pintar untuk ${area}. Klik buat lihat tabel per jam & kartu share WA.`;

    try {
      const snap = await fetchLiveSnapshot(lat, lon);
      ogTitle = `${snap.curTemp}°C ${snap.cond} di ${name}`;
      ogDesc = `Peluang hujan puncak ${snap.peak.prob}% sekitar ${snap.peak.hour.replace(':', '.')} ${snap.tzLabel} di ${area}.`;
    } catch {
      // Fallback to static location OG description
    }
  }

  html = html
    .replace(/<title>.*?<\/title>/, `<title>${escapeXml(ogTitle)}</title>`)
    .replace(
      /<meta property="og:title" content=".*?"\s*\/>/,
      `<meta property="og:title" content="${escapeXml(ogTitle)}" />`
    )
    .replace(
      /<meta property="og:description" content=".*?"\s*\/>/,
      `<meta property="og:description" content="${escapeXml(ogDesc)}" />`
    )
    .replace(
      /<meta property="og:image" content=".*?"\s*\/>/,
      `<meta property="og:image" content="${escapeXml(ogImageUrl)}" />`
    )
    .replace(
      /<meta property="og:url" content=".*?"\s*\/>/,
      `<meta property="og:url" content="${escapeXml(currentUrl)}" />`
    );

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.send(html);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ ZanForecast server jalan di http://0.0.0.0:${PORT}`);
});
