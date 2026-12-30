import { HourlyForecastItem } from '../types/weather';

export type HotspotCategory =
  | 'transit'     // Stasiun, Terminal, Bandara
  | 'mall'        // Mall, Plaza, Pusat Belanja
  | 'campus'      // Universitas, Kampus
  | 'hospital'    // Rumah Sakit
  | 'culinary'    // Pasar, Food Court, Sentra Kuliner
  | 'office';     // Kawasan Perkantoran / Pemerintahan

export interface RawHotspotPOI {
  id: string;
  name: string;
  category: HotspotCategory;
  categoryLabel: string;
  lat: number;
  lon: number;
  distanceKm: number;
}

export interface ScoredHotspot extends RawHotspotPOI {
  demandScore: number;                     // 0-100
  demandTag: 'Sepi' | 'Normal' | 'Ramai' | 'Gacor';
  bestService: 'Car' | 'Food' | 'Ride';
  trafficLevel: 'Lancar' | 'Padat' | 'Macet';
  reason: string;
  markerColor: string;
}

const poiCache = new Map<string, RawHotspotPOI[]>();

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

function classifyElement(tags: Record<string, string>): { category: HotspotCategory; categoryLabel: string } | null {
  if (
    tags.railway === 'station' ||
    tags.railway === 'halt' ||
    tags.amenity === 'bus_station' ||
    tags.aeroway === 'aerodrome' ||
    tags.aeroway === 'terminal' ||
    tags.public_transport === 'station'
  ) {
    return { category: 'transit', categoryLabel: 'Stasiun / Terminal' };
  }
  if (tags.shop === 'mall' || tags.shop === 'department_store') {
    return { category: 'mall', categoryLabel: 'Mall / Pusat Belanja' };
  }
  if (tags.amenity === 'university' || tags.amenity === 'college') {
    return { category: 'campus', categoryLabel: 'Kampus / Universitas' };
  }
  if (tags.amenity === 'hospital') {
    return { category: 'hospital', categoryLabel: 'Rumah Sakit' };
  }
  if (tags.amenity === 'food_court' || tags.amenity === 'marketplace') {
    return {
      category: 'culinary',
      categoryLabel: tags.amenity === 'marketplace' ? 'Pasar / Sentra' : 'Sentra Kuliner',
    };
  }
  if (tags.office === 'government' || tags.building === 'commercial' || tags.landuse === 'commercial') {
    return { category: 'office', categoryLabel: 'Kawasan Kantor / Bisnis' };
  }
  return null;
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export async function fetchNearbyHotspots(
  centerLat: number,
  centerLon: number,
  radiusKm: number
): Promise<RawHotspotPOI[]> {
  const cacheKey = `${centerLat.toFixed(2)},${centerLon.toFixed(2)},${radiusKm}`;
  if (poiCache.has(cacheKey)) {
    return poiCache.get(cacheKey)!;
  }

  const rMeters = Math.round(radiusKm * 1000);
  const query = `
[out:json][timeout:10];
(
  nwr["railway"="station"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["amenity"="bus_station"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["aeroway"="terminal"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["shop"="mall"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["shop"="department_store"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["amenity"="university"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["amenity"="hospital"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["amenity"="marketplace"]["name"](around:${rMeters},${centerLat},${centerLon});
  nwr["amenity"="food_court"]["name"](around:${rMeters},${centerLat},${centerLon});
);
out center 90;
`.trim();

  let elements: any[] = [];
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.elements)) {
          elements = json.elements;
          break;
        }
      }
    } catch {
      // try next mirror
    }
  }

  // Parse & deduplicate nearby identical/similar names
  const parsed: RawHotspotPOI[] = [];
  const seenNames = new Set<string>();

  for (const el of elements) {
    const tags = el.tags || {};
    const name = (tags.name || '').trim();
    if (!name || name.length < 3) continue;

    const cls = classifyElement(tags);
    if (!cls) continue;

    const lat = Number(el.lat ?? el.center?.lat);
    const lon = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const normKey = `${cls.category}:${name.toLowerCase().replace(/\s+/g, ' ')}`;
    if (seenNames.has(normKey)) continue;

    // Also skip if another POI of same category is within 350m
    const tooClose = parsed.some(
      (p) => p.category === cls.category && haversineKm(p.lat, p.lon, lat, lon) < 0.35
    );
    if (tooClose) continue;

    seenNames.add(normKey);
    const distanceKm = haversineKm(centerLat, centerLon, lat, lon);
    if (distanceKm <= radiusKm + 0.5) {
      parsed.push({
        id: `${el.type}-${el.id}`,
        name,
        category: cls.category,
        categoryLabel: cls.categoryLabel,
        lat,
        lon,
        distanceKm,
      });
    }
  }

  // Ensure balanced diversity across categories (up to 28 top POIs)
  const priorityOrder: Record<HotspotCategory, number> = {
    transit: 1,
    mall: 2,
    campus: 3,
    culinary: 4,
    hospital: 5,
    office: 6,
  };
  parsed.sort((a, b) => priorityOrder[a.category] - priorityOrder[b.category] || a.distanceKm - b.distanceKm);

  const balanced: RawHotspotPOI[] = [];
  const perCatCount: Record<string, number> = {};
  for (const p of parsed) {
    const c = perCatCount[p.category] || 0;
    if (c < 7) {
      balanced.push(p);
      perCatCount[p.category] = c + 1;
    }
    if (balanced.length >= 28) break;
  }

  poiCache.set(cacheKey, balanced);
  return balanced;
}

function clamp(v: number): number {
  return Math.max(14, Math.min(98, Math.round(v)));
}

/**
 * Scores a real POI hotspot for a SPECIFIC hour + weather condition,
 * predicting both Passenger Demand (Gacor) AND Traffic Congestion around that spot.
 */
export function scoreHotspotForHour(
  poi: RawHotspotPOI,
  hourItem: HourlyForecastItem,
  dayOfWeek: number
): ScoredHotspot {
  const hr = hourItem.hourNum;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const isHeavyRain = hourItem.precipProb >= 65 || hourItem.severity >= 3.2;
  const isLightRain = !isHeavyRain && (hourItem.precipProb >= 38 || hourItem.severity >= 1.5);
  const isHotDay = hourItem.isDay && hourItem.temp >= 33;

  let demand = 38;
  let trafficScore = 25; // <45 Lancar, 45-69 Padat, >=70 Macet
  let bestService: 'Car' | 'Food' | 'Ride' = 'Ride';
  let reason = '';

  switch (poi.category) {
    case 'transit': {
      // Stasiun / Terminal / Bandara: huge commuter surges
      if ((hr >= 5 && hr <= 9) || (hr >= 16 && hr <= 20)) {
        demand = 86;
        trafficScore = 76;
        bestService = isHeavyRain || isLightRain ? 'Car' : 'Ride';
        reason = 'Jam puncak komuter turun/naik -> pickup penumpang padat & akses pintu macet.';
      } else if (hr >= 10 && hr <= 15) {
        demand = 64;
        trafficScore = 50;
        bestService = isHeavyRain || isHotDay ? 'Car' : 'Ride';
        reason = 'Penumpang antar-kota stabil siang hari.';
      } else if (hr >= 21 && hr <= 23) {
        demand = 68;
        trafficScore = 42;
        bestService = 'Car';
        reason = 'Kedatangan kereta/bus malam -> banyak penumpang cari tumpangan pulang.';
      } else {
        demand = 46;
        trafficScore = 18;
        bestService = 'Car';
        reason = 'Jadwal dini hari terbatas, tapi tetap ada penumpang kereta/bus awal.';
      }
      break;
    }

    case 'mall': {
      if (hr >= 11 && hr <= 14) {
        demand = isWeekend ? 82 : 72;
        trafficScore = isWeekend ? 66 : 52;
        bestService = 'Food';
        reason = 'Jam makan siang -> order Food dari tenant mall tinggi.';
      } else if (hr >= 15 && hr <= 19) {
        demand = isWeekend ? 88 : 78;
        trafficScore = isWeekend ? 78 : 68;
        bestService = isHeavyRain ? 'Car' : 'Food';
        reason = 'Jam ramai pengunjung & pulang kerja -> order Food/Car kencang, jalan depan padat.';
      } else if (hr >= 20 && hr <= 22) {
        demand = 85;
        trafficScore = 72;
        bestService = 'Car';
        reason = 'Jam bubaran pengunjung & karyawan mall -> titik jemput ramai & rawan macet.';
      } else if (hr === 10) {
        demand = 52;
        trafficScore = 36;
        bestService = 'Ride';
        reason = 'Jam buka mall & shift karyawan masuk.';
      } else {
        demand = 20;
        trafficScore = 15;
        bestService = 'Ride';
        reason = 'Mall tutup di jam ini — geser ke RS, stasiun, atau kuliner malam.';
      }
      break;
    }

    case 'campus': {
      if (!isWeekend && ((hr >= 7 && hr <= 10) || (hr >= 15 && hr <= 18))) {
        demand = 80;
        trafficScore = 68;
        bestService = isHeavyRain ? 'Car' : 'Ride';
        reason = 'Jam kuliah masuk/bubar -> order mahasiswa tinggi & akses kampus padat.';
      } else if (hr >= 11 && hr <= 14) {
        demand = isWeekend ? 54 : 76;
        trafficScore = isWeekend ? 35 : 55;
        bestService = 'Food';
        reason = 'Jam makan siang kos & kampus -> order Food kencang.';
      } else if (hr >= 19 && hr <= 22) {
        demand = 62;
        trafficScore = 36;
        bestService = 'Food';
        reason = 'Order makan malam area kos sekitar kampus cukup stabil.';
      } else {
        demand = 28;
        trafficScore = 15;
        bestService = 'Food';
        reason = 'Area kampus lengang di jam dini hari.';
      }
      break;
    }

    case 'hospital': {
      // Hospitals run 24/7 — huge lifesaver spot late at night!
      if (hr >= 7 && hr <= 14) {
        demand = 74;
        trafficScore = 58;
        bestService = 'Car';
        reason = 'Jam poli & besuk pagi-siang -> pasien/keluarga banyak butuh Car.';
      } else if (hr >= 16 && hr <= 20) {
        demand = 70;
        trafficScore = 54;
        bestService = 'Car';
        reason = 'Jam besuk sore & pergantian shift nakes.';
      } else {
        demand = 58;
        trafficScore = 22;
        bestService = hr >= 21 || hr <= 2 ? 'Food' : 'Car';
        reason = 'Aktif 24 jam! Spot andalan dini hari buat order nakes & penunggu pasien.';
      }
      break;
    }

    case 'culinary': {
      const isMarket = poi.categoryLabel.includes('Pasar');
      if (isMarket) {
        if (hr >= 5 && hr <= 10) {
          demand = 82;
          trafficScore = 74;
          bestService = 'Car';
          reason = 'Jam sibuk pasar pagi -> penumpang belanja ramai & jalan sekitar macet.';
        } else if (hr >= 11 && hr <= 16) {
          demand = 55;
          trafficScore = 46;
          bestService = 'Ride';
          reason = 'Aktivitas pasar mulai melandai siang-sore.';
        } else {
          demand = 30;
          trafficScore = 18;
          bestService = 'Food';
          reason = 'Pasar tutup malam, cek warung kuliner malam sekitarnya.';
        }
      } else {
        if ((hr >= 11 && hr <= 14) || (hr >= 18 && hr <= 22)) {
          demand = 84;
          trafficScore = 58;
          bestService = 'Food';
          reason = 'Jam puncak makan -> order Food beruntun di sentra kuliner.';
        } else if (hr === 23 || hr === 0) {
          demand = 64;
          trafficScore = 28;
          bestService = 'Food';
          reason = 'Order kuliner lapar tengah malam masih lumayan.';
        } else {
          demand = 34;
          trafficScore = 20;
          bestService = 'Food';
          reason = 'Belum masuk jam makan utama.';
        }
      }
      break;
    }

    case 'office':
    default: {
      if (!isWeekend && ((hr >= 7 && hr <= 9) || (hr >= 16 && hr <= 19))) {
        demand = 84;
        trafficScore = 80;
        bestService = isHeavyRain ? 'Car' : 'Ride';
        reason = 'Jam masuk/pulang perkantoran -> penumpang tinggi & jalur utama macet.';
      } else if (!isWeekend && hr >= 11 && hr <= 13) {
        demand = 78;
        trafficScore = 56;
        bestService = 'Food';
        reason = 'Jam istirahat kantor -> order Food karyawan meledak.';
      } else {
        demand = 32;
        trafficScore = 20;
        bestService = 'Ride';
        reason = 'Di luar jam kerja kantor.';
      }
      break;
    }
  }

  // Weather boost on active spots (only if spot isn't closed like a mall at 3 AM!)
  if (demand >= 40) {
    if (isHeavyRain) {
      demand += 14;
      trafficScore += 22;
      if (bestService === 'Ride') bestService = 'Car';
      reason += ` Hujan (${hourItem.precipProb}%) bikin order Car/Food naik & jalan makin padat.`;
    } else if (isLightRain) {
      demand += 8;
      trafficScore += 12;
    } else if (isHotDay && (poi.category === 'mall' || poi.category === 'culinary' || poi.category === 'office')) {
      demand += 7;
    }
  }

  const demandScore = clamp(demand);
  const finalTraffic = clamp(trafficScore);

  const demandTag: ScoredHotspot['demandTag'] =
    demandScore >= 80 ? 'Gacor' : demandScore >= 62 ? 'Ramai' : demandScore >= 42 ? 'Normal' : 'Sepi';

  const trafficLevel: ScoredHotspot['trafficLevel'] =
    finalTraffic >= 70 ? 'Macet' : finalTraffic >= 46 ? 'Padat' : 'Lancar';

  const markerColor =
    demandTag === 'Gacor'
      ? '#10B981' // emerald
      : demandTag === 'Ramai'
      ? '#38BDF8' // sky
      : demandTag === 'Normal'
      ? '#F59E0B' // amber
      : '#64748B'; // slate

  return {
    ...poi,
    demandScore,
    demandTag,
    bestService,
    trafficLevel,
    reason,
    markerColor,
  };
}
