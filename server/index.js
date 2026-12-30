import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeWmoShort(code, precipProb) {
  if (code === 99 || (code === 95 && precipProb >= 75)) return 'Hujan Deras & Petir';
  if (code === 96) return 'Hujan Petir';
  if (code === 95) return 'Badai Petir Tersebar';
  if (code === 65 || code === 82) return 'Hujan Deras';
  if (code === 63 || code === 81) return 'Hujan Sedang';
  if (code === 61 || code === 80) return 'Hujan Ringan';
  if (code >= 51 && code <= 57) return 'Gerimis';
  if (code === 45 || code === 48) return 'Berkabut';
  if (code === 3) return 'Berawan Tebal';
  if (code === 2 || code === 1) return 'Cerah Berawan';
  return 'Cerah';
}

// Health check for VPS / PM2 / Nginx monitoring
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'ZanForecast', time: new Date().toISOString() });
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

  let ogTitle = 'ZanForecast — Ramalan Cuaca Hiper-Lokal';
  let ogDesc = 'Cek prakiraan cuaca per jam, ringkasan pintar AI-style, dan langsung bagikan ke WhatsApp.';

  if (hasCoords) {
    ogTitle = `Cuaca ${name} — ZanForecast`;
    ogDesc = `Prakiraan cuaca terbaru & ringkasan pintar untuk ${area}. Klik buat lihat tabel per jam & kartu share WA.`;

    // Fast live fetch with 2.2s timeout so WhatsApp crawler never hangs
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&hourly=precipitation_probability,weather_code&timezone=auto&forecast_days=2`;
      const apiRes = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timeout);

      if (apiRes.ok) {
        const w = await apiRes.json();
        const curTemp = Math.round(w.current?.temperature_2m ?? 0);
        const curHourPrefix = String(w.current?.time || '').slice(0, 13);
        const times = w.hourly?.time || [];
        let startIdx = times.findIndex((t) => t.startsWith(curHourPrefix));
        if (startIdx < 0) startIdx = 0;

        const nextProbs = (w.hourly?.precipitation_probability || []).slice(startIdx, startIdx + 9);
        const curProb = Math.round(nextProbs[0] ?? 0);
        const maxProbNext = nextProbs.length ? Math.max(...nextProbs.map((n) => Math.round(n ?? 0))) : curProb;
        const cond = decodeWmoShort(w.current?.weather_code ?? 0, curProb);
        ogTitle = `${curTemp}°C ${cond} di ${name}`;
        ogDesc = `Peluang hujan puncak ${maxProbNext}% dalam 9 jam ke depan di ${area}. Lihat ringkasan pintar & tabel jam-jaman di ZanForecast.`;
      }
    } catch {
      // Fallback to static location OG description
    }
  }

  html = html
    .replace(/<title>.*?<\/title>/, `<title>${escapeAttr(ogTitle)}</title>`)
    .replace(
      /<meta property="og:title" content=".*?"\s*\/>/,
      `<meta property="og:title" content="${escapeAttr(ogTitle)}" />`
    )
    .replace(
      /<meta property="og:description" content=".*?"\s*\/>/,
      `<meta property="og:description" content="${escapeAttr(ogDesc)}" />`
    )
    .replace(
      /<meta property="og:url" content=".*?"\s*\/>/,
      `<meta property="og:url" content="${escapeAttr(currentUrl)}" />`
    );

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.send(html);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ ZanForecast server jalan di http://0.0.0.0:${PORT}`);
});
