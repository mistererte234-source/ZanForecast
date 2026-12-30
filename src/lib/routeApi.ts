import { WeatherLocation } from '../types/weather';
import { decodeWeatherCode, getTimezoneAbbr } from './weatherCodes';

export type TrafficLevel = 'auto' | 'lancar' | 'padat' | 'macet';

export interface RouteCheckpoint {
  index: number;
  label: string;         // e.g. "Surabaya", "Pandaan", "Malang"
  lat: number;
  lon: number;
  distanceKm: number;    // cumulative km from origin
  etaMinutes: number;    // minutes from departure (with traffic factor)
  etaLabel: string;      // e.g. "23:15"
  temp: number;
  precipProb: number;
  weatherCode: number;
  condition: string;
  emoji: string;
  severity: number;
  segmentColor: string;  // hex color for polyline segment
}

export interface RouteForecastResult {
  origin: WeatherLocation;
  destination: WeatherLocation;
  distanceKm: number;
  baseDurationMin: number;
  adjustedDurationMin: number;
  trafficLevelApplied: 'lancar' | 'padat' | 'macet';
  trafficFactor: number;
  trafficReason: string;
  tzLabel: string;
  coordinates: [number, number][]; // [lat, lon] for Leaflet polyline
  checkpoints: RouteCheckpoint[];
  summary: string;
  worstCheckpoint: RouteCheckpoint;
}

function getSeverityColor(severity: number, precipProb: number): string {
  if (severity >= 4 || precipProb >= 75) return '#F43F5E'; // red/rose storm
  if (severity >= 2.5 || precipProb >= 50) return '#F59E0B'; // amber rain
  if (severity >= 1.5 || precipProb >= 30) return '#38BDF8'; // sky drizzle
  return '#10B981'; // emerald clear/safe
}

export function estimateTrafficMultiplier(
  departureDate: Date,
  maxRainSeverity: number,
  override: TrafficLevel
): { level: 'lancar' | 'padat' | 'macet'; factor: number; reason: string } {
  if (override === 'lancar') {
    return { level: 'lancar', factor: 1.0, reason: 'Mode manual: Lalu lintas lancar.' };
  }
  if (override === 'padat') {
    return { level: 'padat', factor: 1.28, reason: 'Mode manual: Padat merayap (+28% waktu).' };
  }
  if (override === 'macet') {
    return { level: 'macet', factor: 1.58, reason: 'Mode manual: Macet parah (+58% waktu).' };
  }

  const h = departureDate.getHours() + departureDate.getMinutes() / 60;
  const day = departureDate.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const isWeekend = day === 0 || day === 6;

  let factor = 1.0;
  const reasons: string[] = [];

  if (!isWeekend && h >= 6.5 && h <= 9.25) {
    factor += 0.30;
    reasons.push('jam berangkat kerja/sekolah');
  } else if (!isWeekend && h >= 16.5 && h <= 19.75) {
    factor += 0.36;
    reasons.push('jam pulang kantor');
  } else if (day === 5 && h >= 17 && h <= 21.5) {
    factor += 0.32;
    reasons.push('Jumat malam');
  } else if (isWeekend && h >= 10 && h <= 19) {
    factor += 0.22;
    reasons.push('arus wisata/akhir pekan');
  } else if (h >= 22 || h <= 5) {
    factor = 0.96;
    reasons.push('malam/dini hari relatif lengang');
  }

  if (maxRainSeverity >= 3.5) {
    factor += 0.28;
    reasons.push('hujan deras/petir (kecepatan turun)');
  } else if (maxRainSeverity >= 1.5) {
    factor += 0.14;
    reasons.push('jalan basah/gerimis');
  }

  factor = Number(Math.min(1.85, Math.max(0.95, factor)).toFixed(2));
  const level: 'lancar' | 'padat' | 'macet' =
    factor >= 1.4 ? 'macet' : factor >= 1.16 ? 'padat' : 'lancar';

  const reason =
    reasons.length > 0
      ? `Estimasi otomatis (${reasons.join(' + ')}).`
      : 'Estimasi otomatis: arus lalu lintas normal.';

  return { level, factor, reason };
}

function sampleIndices(totalLen: number, count: number): number[] {
  if (totalLen <= count) return Array.from({ length: totalLen }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(Math.round((i / (count - 1)) * (totalLen - 1)));
  }
  return Array.from(new Set(out));
}

function addMinutesFormat(base: Date, addMin: number): string {
  const dt = new Date(base.getTime() + addMin * 60 * 1000);
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function quickPointName(lat: number, lon: number, fallback: string): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&accept-language=id&lat=${lat}&lon=${lon}`
    );
    if (!res.ok) return fallback;
    const j = await res.json();
    const a = j.address || {};
    return a.town || a.city_district || a.suburb || a.village || a.city || a.county || fallback;
  } catch {
    return fallback;
  }
}

export async function fetchRouteWeather(
  origin: WeatherLocation,
  destination: WeatherLocation,
  departureHHMM: string,
  trafficOverride: TrafficLevel = 'auto'
): Promise<RouteForecastResult> {
  // 1. Fetch driving route from OSRM (free, no API key)
  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=full&geometries=geojson`;
  const rRes = await fetch(osrmUrl);
  if (!rRes.ok) {
    throw new Error('Gagal menghitung rute jalan dari OSRM.');
  }
  const rData = await rRes.json();
  const route = rData.routes?.[0];
  if (!route) {
    throw new Error('Rute tidak ditemukan antara dua lokasi tersebut.');
  }

  const distanceKm = Number((route.distance / 1000).toFixed(1));
  const baseDurationMin = Math.max(5, Math.round(route.duration / 60));
  const rawCoords: [number, number][] = route.geometry.coordinates; // [lon, lat]
  const leafletCoords: [number, number][] = rawCoords.map(([lon, lat]) => [lat, lon]);

  // 2. Sample 5–6 evenly distributed checkpoints along the route
  const numCheckpoints = distanceKm < 18 ? 4 : distanceKm < 80 ? 5 : 6;
  const indices = sampleIndices(leafletCoords.length, numCheckpoints);
  const rawPoints = indices.map((idx, i) => {
    const [lat, lon] = leafletCoords[idx];
    const ratio = idx / Math.max(1, leafletCoords.length - 1);
    return { index: i, lat, lon, ratio };
  });

  // 3. Batch-fetch weather for ALL checkpoints in ONE Open-Meteo call!
  const lats = rawPoints.map((p) => p.lat.toFixed(4)).join(',');
  const lons = rawPoints.map((p) => p.lon.toFixed(4)).join(',');
  const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,is_day&timezone=auto&forecast_days=2`;
  const wRes = await fetch(wUrl);
  if (!wRes.ok) {
    throw new Error('Gagal mengambil cuaca sepanjang rute.');
  }
  const wJson = await wRes.json();
  const wArray: any[] = Array.isArray(wJson) ? wJson : [wJson];
  const tzLabel = getTimezoneAbbr(wArray[0]?.timezone || 'Asia/Jakarta');

  // Parse departure Date (today at departureHHMM)
  const now = new Date();
  const [depH, depM] = departureHHMM.split(':').map(Number);
  const depDate = new Date(now);
  depDate.setHours(Number.isFinite(depH) ? depH : now.getHours(), Number.isFinite(depM) ? depM : now.getMinutes(), 0, 0);

  // First pass max severity using base ETA to inform auto traffic multiplier
  const getWeatherAtOffset = (wObj: any, offsetMin: number) => {
    const targetDt = new Date(depDate.getTime() + offsetMin * 60 * 1000);
    const yyyy = targetDt.getFullYear();
    const mm = String(targetDt.getMonth() + 1).padStart(2, '0');
    const dd = String(targetDt.getDate()).padStart(2, '0');
    const hh = String(targetDt.getHours()).padStart(2, '0');
    const prefix = `${yyyy}-${mm}-${dd}T${hh}`;

    const times: string[] = wObj?.hourly?.time || [];
    let idx = times.findIndex((t) => t.startsWith(prefix));
    if (idx < 0) idx = 0;

    const temp = Math.round(wObj?.hourly?.temperature_2m?.[idx] ?? 0);
    const precipProb = Math.round(wObj?.hourly?.precipitation_probability?.[idx] ?? 0);
    const precip = Number(wObj?.hourly?.precipitation?.[idx] ?? 0);
    const code = wObj?.hourly?.weather_code?.[idx] ?? 0;
    const isDay = Boolean(wObj?.hourly?.is_day?.[idx] ?? 1);
    const meta = decodeWeatherCode(code, isDay, precipProb, precip);

    return { temp, precipProb, code, meta };
  };

  let maxBaseSeverity = 0;
  for (let i = 0; i < rawPoints.length; i++) {
    const wObj = wArray[i] || wArray[0];
    const baseMin = Math.round(rawPoints[i].ratio * baseDurationMin);
    const snap = getWeatherAtOffset(wObj, baseMin);
    if (snap.meta.severity > maxBaseSeverity) maxBaseSeverity = snap.meta.severity;
  }

  // 4. Compute traffic multiplier & adjusted ETA
  const traffic = estimateTrafficMultiplier(depDate, maxBaseSeverity, trafficOverride);
  const adjustedDurationMin = Math.round(baseDurationMin * traffic.factor);

  // 5. Reverse-geocode middle checkpoints in parallel (origin & dest already named!)
  const names = await Promise.all(
    rawPoints.map((p, i) => {
      if (i === 0) return Promise.resolve(origin.cityShort || origin.name);
      if (i === rawPoints.length - 1) return Promise.resolve(destination.cityShort || destination.name);
      return quickPointName(p.lat, p.lon, `Titik ${i + 1}`);
    })
  );

  // 6. Build final checkpoints with ETA-adjusted weather
  const checkpoints: RouteCheckpoint[] = rawPoints.map((p, i) => {
    const wObj = wArray[i] || wArray[0];
    const etaMinutes = Math.round(p.ratio * adjustedDurationMin);
    const snap = getWeatherAtOffset(wObj, etaMinutes);
    return {
      index: i,
      label: names[i],
      lat: p.lat,
      lon: p.lon,
      distanceKm: Number((p.ratio * distanceKm).toFixed(1)),
      etaMinutes,
      etaLabel: addMinutesFormat(depDate, etaMinutes),
      temp: snap.temp,
      precipProb: snap.precipProb,
      weatherCode: snap.code,
      condition: snap.meta.label,
      emoji: snap.meta.emoji,
      severity: snap.meta.severity,
      segmentColor: getSeverityColor(snap.meta.severity, snap.precipProb),
    };
  });

  const worstCheckpoint = checkpoints.reduce(
    (best, c) => (c.severity * 25 + c.precipProb > best.severity * 25 + best.precipProb ? c : best),
    checkpoints[0]
  );

  const summary =
    worstCheckpoint.precipProb >= 40 || worstCheckpoint.severity >= 2
      ? `Waspada ${worstCheckpoint.condition.toLowerCase()} di sekitar ${worstCheckpoint.label} sekitar pukul ${worstCheckpoint.etaLabel.replace(':', '.')} ${tzLabel} (peluang ${worstCheckpoint.precipProb}%).`
      : `Rute relatif aman & bersahabat! Cuaca didominasi ${worstCheckpoint.condition.toLowerCase()} sepanjang perjalanan.`;

  return {
    origin,
    destination,
    distanceKm,
    baseDurationMin,
    adjustedDurationMin,
    trafficLevelApplied: traffic.level,
    trafficFactor: traffic.factor,
    trafficReason: traffic.reason,
    tzLabel,
    coordinates: leafletCoords,
    checkpoints,
    summary,
    worstCheckpoint,
  };
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} mnt`;
  if (m === 0) return `${h} jam`;
  return `${h}j ${m}m`;
}

export function formatRouteWhatsAppText(route: RouteForecastResult): string {
  const lines: string[] = [];
  lines.push(`*INFO RUTE CUACA & ETA*`);
  lines.push(`${route.origin.name} -> ${route.destination.name}`);
  lines.push(`Jarak ${route.distanceKm} km • Estimasi ${formatDuration(route.adjustedDurationMin)} (${route.trafficLevelApplied.toUpperCase()})`);
  lines.push('');
  lines.push(`*Ringkasan:* ${route.summary}`);
  lines.push(`_${route.trafficReason}_`);
  lines.push('');
  lines.push('*Titik Checkpoint (Sesuai ETA):*');
  for (const c of route.checkpoints) {
    lines.push(`• *${c.etaLabel}* ${c.label} — ${c.condition}, ${c.temp}°C (Hujan ${c.precipProb}%)`);
  }
  lines.push('');
  lines.push(`Cek peta rute live: https://zanfor.zandev.id/?mode=route`);
  lines.push('— via *ZanForecast* (zandev.id)');
  return lines.join('\n');
}
