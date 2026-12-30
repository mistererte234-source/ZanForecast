import { HourlyForecastItem, WeatherData } from '../types/weather';
import { AirQualityData } from './airQualityApi';
import { ScoredHotspot } from './hotspotScanner';

export interface OjolDemandSlot {
  hourLabel: string;
  overall: number; // 0-100
  ride: number;
  car: number;
  food: number;
  tag: 'Sepi' | 'Normal' | 'Ramai' | 'Gacor';
  condition: string;
  precipProb: number;
  temp: number;
}

export interface OjolRadarResult {
  overallScore: number;
  status: 'Sepi' | 'Normal' | 'Ramai' | 'Gacor Parah';
  statusColor: string;
  rideScore: number;
  carScore: number;
  foodScore: number;
  bestService: 'Car' | 'Food' | 'Ride';
  headline: string;
  signals: string[];
  timeline: OjolDemandSlot[];
  peakSlot: OjolDemandSlot;
}

function clamp(n: number): number {
  return Math.max(12, Math.min(99, Math.round(n)));
}

function scoreHour(h: HourlyForecastItem, dayOfWeek: number): OjolDemandSlot {
  const hr = h.hourNum;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  // Base demand curves tailored to Indonesian urban commuting & meal times
  let ride = 34;
  let car = 32;
  let food = 30;

  if (!isWeekend) {
    if (hr >= 6 && hr <= 8) {
      ride += 38;
      car += 28;
      food += 10;
    } else if (hr >= 11 && hr <= 13) {
      ride += 14;
      car += 18;
      food += 42;
    } else if (hr >= 16 && hr <= 19) {
      ride += 40;
      car += 38;
      food += 28;
    } else if (hr >= 20 && hr <= 22) {
      ride += 12;
      car += 18;
      food += 30;
    } else if (hr >= 0 && hr <= 4) {
      ride -= 14;
      car -= 10;
      food -= 12;
    }
  } else {
    // Weekend: leisure, mall, culinary spikes
    if (hr >= 9 && hr <= 14) {
      ride += 22;
      car += 30;
      food += 32;
    } else if (hr >= 17 && hr <= 22) {
      ride += 28;
      car += 36;
      food += 38;
    } else if (hr >= 0 && hr <= 5) {
      ride -= 10;
      car -= 6;
      food -= 10;
    }
  }

  // Weather multipliers (the real secret sauce in Indonesia!)
  if (h.precipProb >= 70 || h.severity >= 3.5) {
    car += 34;   // huge car surge when raining hard!
    food += 30;  // people stay inside & order food
    ride -= 8;   // harder for motorbikes, though surge happens
  } else if (h.precipProb >= 40 || h.severity >= 1.5) {
    car += 20;
    food += 18;
    ride += 8;
  }

  // Heat / UV boost for Food & Car during daytime
  if (h.isDay && h.temp >= 33) {
    food += 18;
    car += 16;
    ride -= 4;
  }

  ride = clamp(ride);
  car = clamp(car);
  food = clamp(food);
  const overall = clamp(car * 0.36 + food * 0.34 + ride * 0.30);

  const tag: OjolDemandSlot['tag'] =
    overall >= 80 ? 'Gacor' : overall >= 62 ? 'Ramai' : overall >= 42 ? 'Normal' : 'Sepi';

  return {
    hourLabel: h.hourLabel,
    overall,
    ride,
    car,
    food,
    tag,
    condition: h.label,
    precipProb: h.precipProb,
    temp: h.temp,
  };
}

export function buildOjolRadar(data: WeatherData, aqi: AirQualityData | null): OjolRadarResult {
  const now = new Date();
  const day = now.getDay();
  const timeline = data.hourly.slice(0, 24).map((h) => scoreHour(h, day));
  const currentSlot = timeline[0];
  const peakSlot = timeline.reduce((best, s) => (s.overall > best.overall ? s : best), timeline[0]);

  const bestService: 'Car' | 'Food' | 'Ride' =
    currentSlot.car >= currentSlot.food && currentSlot.car >= currentSlot.ride
      ? 'Car'
      : currentSlot.food >= currentSlot.ride
      ? 'Food'
      : 'Ride';

  const status: OjolRadarResult['status'] =
    currentSlot.overall >= 82
      ? 'Gacor Parah'
      : currentSlot.overall >= 62
      ? 'Ramai'
      : currentSlot.overall >= 42
      ? 'Normal'
      : 'Sepi';

  const statusColor =
    currentSlot.overall >= 82
      ? 'text-emerald-300'
      : currentSlot.overall >= 62
      ? 'text-sky-300'
      : currentSlot.overall >= 42
      ? 'text-amber-300'
      : 'text-slate-300';

  const signals: string[] = [];
  if (currentSlot.precipProb >= 60) {
    signals.push(`Peluang hujan tinggi (${currentSlot.precipProb}%) -> order Mobil & Food biasanya meledak.`);
  } else if (currentSlot.precipProb >= 35) {
    signals.push(`Potensi gerimis (${currentSlot.precipProb}%) -> siapin jas hujan, potensi tarif/order naik.`);
  }
  if (data.current.temp >= 33) {
    signals.push(`Suhu panas (${data.current.temp}°C) -> warga cenderung pesan Food & Mobil ber-AC.`);
  }
  const hr = now.getHours();
  if (hr >= 6 && hr <= 8) signals.push('Jam sibuk berangkat kantor/sekolah.');
  else if (hr >= 11 && hr <= 13) signals.push('Jam makan siang — area kantor & kampus biasanya rame Food.');
  else if (hr >= 16 && hr <= 19) signals.push('Jam pulang kerja — titik stasiun, mall & perkantoran rawan ramai.');
  else if (hr >= 20 && hr <= 22) signals.push('Jam santai malam — order kuliner/Food cukup stabil.');
  else signals.push('Di luar jam puncak — fokus spot kuliner malam/RS/stasiun.');

  if (aqi && aqi.aqi > 100) {
    signals.push(`Kualitas udara ${aqi.label} (AQI ${aqi.aqi}) -> wajib masker buat driver motor.`);
  }

  const headline = `Saat ini potensi area ${data.location.name} berada di level ${status} (${currentSlot.overall}/100). Fokus terbaik: ${bestService}. Puncak ramai diperkirakan sekitar pukul ${peakSlot.hourLabel.replace(':', '.')} ${data.tzLabel} (${peakSlot.overall}/100).`;

  return {
    overallScore: currentSlot.overall,
    status,
    statusColor,
    rideScore: currentSlot.ride,
    carScore: currentSlot.car,
    foodScore: currentSlot.food,
    bestService,
    headline,
    signals,
    timeline,
    peakSlot,
  };
}

export function formatOjolWhatsAppText(
  data: WeatherData,
  radar: OjolRadarResult,
  extra?: {
    selectedHourLabel: string;
    radiusKm: number;
    topSpots: ScoredHotspot[];
    congestedSpots: ScoredHotspot[];
  }
): string {
  const lines: string[] = [];
  const hrLabel = extra?.selectedHourLabel || data.updatedAt;
  const rad = extra?.radiusKm || 10;

  lines.push(`*RADAR GACOR & MACET OJOL — ${data.location.name}*`);
  lines.push(`_Radius ${rad} km • Prediksi Pukul ${hrLabel} ${data.tzLabel}_`);
  lines.push('');
  lines.push(`*Skor Area: ${radar.overallScore}/100 (${radar.status})*`);
  lines.push(`• Car: ${radar.carScore}  |  Food: ${radar.foodScore}  |  Ride: ${radar.rideScore}`);
  lines.push(`• Rekomendasi: *Fokus ${radar.bestService}*`);
  lines.push(`• Puncak Ramai 24J: *${radar.peakSlot.hourLabel} ${data.tzLabel}* (${radar.peakSlot.overall}/100)`);

  if (extra && extra.topSpots.length > 0) {
    lines.push('');
    lines.push(`*Top Spot Peluang Ramai (Radius ${rad} km, Jam ${hrLabel}):*`);
    for (const s of extra.topSpots.slice(0, 5)) {
      lines.push(
        `• *${s.name}* (${s.distanceKm} km) — Skor ${s.demandScore} [${s.bestService}] • Lalin: ${s.trafficLevel}`
      );
    }
  }

  if (extra && extra.congestedSpots.length > 0) {
    lines.push('');
    lines.push(`*Titik Rawan Macet/Padat (Jam ${hrLabel}):*`);
    for (const c of extra.congestedSpots.slice(0, 3)) {
      lines.push(`• *${c.name}* (${c.distanceKm} km) — *${c.trafficLevel}*`);
    }
  }

  lines.push('');
  lines.push('*Prediksi Jam-Jaman Berikutnya:*');
  for (const s of radar.timeline.slice(0, 6)) {
    lines.push(`• *${s.hourLabel}* — ${s.tag} (${s.overall}) • ${s.condition} (${s.precipProb}%)`);
  }
  lines.push('');
  lines.push('Cek peta spot mangkal & macet live: https://zanfor.zandev.id/?mode=ojol');
  lines.push('— via *ZanForecast* (zandev.id)');
  return lines.join('\n');
}
