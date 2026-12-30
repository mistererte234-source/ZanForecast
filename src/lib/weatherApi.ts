import {
  DailyForecastItem,
  HourlyForecastItem,
  WeatherData,
  WeatherLocation,
} from '../types/weather';
import { decodeWeatherCode, getTimezoneAbbr } from './weatherCodes';

export const DEFAULT_LOCATION: WeatherLocation = {
  name: 'Wonorejo, Surabaya',
  areaDetail: 'Wonorejo, Rungkut, Surabaya',
  cityShort: 'Surabaya',
  lat: -7.3106,
  lon: 112.7851,
  timezone: 'Asia/Jakarta',
};

export const QUICK_LOCATIONS: WeatherLocation[] = [
  DEFAULT_LOCATION,
  {
    name: 'Kemang, Jakarta Selatan',
    areaDetail: 'Kemang, Mampang Prapatan, Jakarta Selatan',
    cityShort: 'Jakarta Selatan',
    lat: -6.2607,
    lon: 106.8133,
    timezone: 'Asia/Jakarta',
  },
  {
    name: 'Dago, Bandung',
    areaDetail: 'Dago, Coblong, Bandung',
    cityShort: 'Bandung',
    lat: -6.8852,
    lon: 107.6131,
    timezone: 'Asia/Jakarta',
  },
  {
    name: 'Malioboro, Yogyakarta',
    areaDetail: 'Sosromenduran, Gedongtengen, Yogyakarta',
    cityShort: 'Yogyakarta',
    lat: -7.7926,
    lon: 110.3658,
    timezone: 'Asia/Jakarta',
  },
  {
    name: 'Canggu, Bali',
    areaDetail: 'Canggu, Kuta Utara, Badung, Bali',
    cityShort: 'Bali',
    lat: -8.6478,
    lon: 115.1385,
    timezone: 'Asia/Makassar',
  },
  {
    name: 'Pantai Losari, Makassar',
    areaDetail: 'Losari, Ujung Pandang, Makassar',
    cityShort: 'Makassar',
    lat: -5.1431,
    lon: 119.4079,
    timezone: 'Asia/Makassar',
  },
];

const ID_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const ID_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatDayShort(dateISO: string, index: number): { dayName: string; dateShort: string } {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dateShort = `${d} ${ID_MONTHS[m - 1]}`;
  if (index === 0) return { dayName: 'Hari ini', dateShort };
  if (index === 1) return { dayName: 'Besok', dateShort };
  return { dayName: ID_DAYS[dt.getDay()], dateShort };
}

function formatHourFromISO(iso: string): string {
  const timePart = iso.split('T')[1] || '00:00';
  return timePart.slice(0, 5);
}

export async function fetchWeatherForecast(location: WeatherLocation): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: String(location.lat),
    longitude: String(location.lon),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
    hourly: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '7',
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
  if (!res.ok) {
    throw new Error('Gagal ngambil data cuaca dari Open-Meteo.');
  }
  const raw = await res.json();

  const timezone: string = raw.timezone || location.timezone || 'Asia/Jakarta';
  const tzLabel = getTimezoneAbbr(timezone);

  // Determine current local hour prefix from current.time (e.g. "2026-12-30T22:15" -> "2026-12-30T22")
  const currentTimeStr: string = raw.current?.time || '';
  const currentHourPrefix = currentTimeStr.slice(0, 13);

  const hourlyTimes: string[] = raw.hourly?.time || [];
  let startIdx = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
  if (startIdx < 0) startIdx = 0;

  const hourly: HourlyForecastItem[] = hourlyTimes.slice(startIdx, startIdx + 48).map((timeISO, offset) => {
    const idx = startIdx + offset;
    const temp = Math.round(raw.hourly.temperature_2m[idx] ?? 0);
    const apparentTemp = Math.round(raw.hourly.apparent_temperature[idx] ?? temp);
    const precipProb = Math.round(raw.hourly.precipitation_probability[idx] ?? 0);
    const precipitation = Number((raw.hourly.precipitation[idx] ?? 0).toFixed(1));
    const windSpeed = Math.round(raw.hourly.wind_speed_10m[idx] ?? 0);
    const humidity = Math.round(raw.hourly.relative_humidity_2m[idx] ?? 0);
    const weatherCode = raw.hourly.weather_code[idx] ?? 0;
    const isDay = Boolean(raw.hourly.is_day[idx] ?? 1);
    const hourLabel = formatHourFromISO(timeISO);
    const hourNum = Number(hourLabel.slice(0, 2));
    const dateISO = timeISO.slice(0, 10);
    const meta = decodeWeatherCode(weatherCode, isDay, precipProb, precipitation);

    return {
      timeISO,
      hourLabel,
      hourNum,
      dateISO,
      temp,
      apparentTemp,
      precipProb,
      precipitation,
      windSpeed,
      humidity,
      weatherCode,
      isDay,
      label: meta.label,
      shortLabel: meta.shortLabel,
      emoji: meta.emoji,
      iconKey: meta.iconKey,
      severity: meta.severity,
    };
  });

  const daily: DailyForecastItem[] = (raw.daily?.time || []).map((dateISO: string, i: number) => {
    const code = raw.daily.weather_code[i] ?? 0;
    const probMax = Math.round(raw.daily.precipitation_probability_max[i] ?? 0);
    const precipSum = Number((raw.daily.precipitation_sum[i] ?? 0).toFixed(1));
    const meta = decodeWeatherCode(code, true, probMax, precipSum);
    const { dayName, dateShort } = formatDayShort(dateISO, i);

    return {
      dateISO,
      dayName,
      dateShort,
      weatherCode: code,
      label: meta.label,
      emoji: meta.emoji,
      iconKey: meta.iconKey,
      tempMax: Math.round(raw.daily.temperature_2m_max[i] ?? 0),
      tempMin: Math.round(raw.daily.temperature_2m_min[i] ?? 0),
      precipProbMax: probMax,
      precipitationSum: precipSum,
      windMax: Math.round(raw.daily.wind_speed_10m_max[i] ?? 0),
      uvMax: Number((raw.daily.uv_index_max[i] ?? 0).toFixed(1)),
      sunrise: formatHourFromISO(raw.daily.sunrise[i] || ''),
      sunset: formatHourFromISO(raw.daily.sunset[i] || ''),
    };
  });

  const curCode = raw.current?.weather_code ?? hourly[0]?.weatherCode ?? 0;
  const curIsDay = Boolean(raw.current?.is_day ?? 1);
  const curProb = hourly[0]?.precipProb ?? 0;
  const curPrecip = raw.current?.precipitation ?? 0;
  const curMeta = decodeWeatherCode(curCode, curIsDay, curProb, curPrecip);

  // Mood prioritizes severe upcoming weather in next 4h for dramatic iOS vibe
  const next4Peak = hourly.slice(0, 4).reduce((best, item) => (item.severity > best.severity ? item : best), hourly[0]);
  const mood = next4Peak && next4Peak.severity >= 3.5 ? 'storm' : curMeta.mood;

  return {
    location: { ...location, timezone },
    updatedAt: currentTimeStr ? formatHourFromISO(currentTimeStr) : hourly[0]?.hourLabel || '--:--',
    tzLabel,
    timezone,
    current: {
      temp: Math.round(raw.current?.temperature_2m ?? hourly[0]?.temp ?? 0),
      apparentTemp: Math.round(raw.current?.apparent_temperature ?? hourly[0]?.apparentTemp ?? 0),
      humidity: Math.round(raw.current?.relative_humidity_2m ?? hourly[0]?.humidity ?? 0),
      windSpeed: Math.round(raw.current?.wind_speed_10m ?? hourly[0]?.windSpeed ?? 0),
      precipProb: curProb,
      weatherCode: curCode,
      isDay: curIsDay,
      label: curMeta.label,
      emoji: curMeta.emoji,
      iconKey: curMeta.iconKey,
      uvIndex: daily[0]?.uvMax ?? 0,
    },
    hourly,
    daily,
    mood,
  };
}

export async function searchLocations(query: string): Promise<WeatherLocation[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  // Use Nominatim for crisp Indonesian kelurahan/kecamatan support (e.g. "Wonorejo, Rungkut, Surabaya")
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=id&limit=6&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const items = await res.json();
      if (Array.isArray(items) && items.length > 0) {
        return items.map((it: any) => {
          const addr = it.address || {};
          const sub = addr.suburb || addr.village || addr.neighbourhood || addr.quarter || addr.town || addr.city_district;
          const district = addr.city_district || addr.municipality || addr.county;
          const city = addr.city || addr.town || addr.regency || addr.state || it.name;

          const shortParts = [sub, city].filter((v, i, arr) => v && arr.indexOf(v) === i);
          const detailParts = [sub, district, city].filter((v, i, arr) => v && arr.indexOf(v) === i);

          return {
            name: shortParts.slice(0, 2).join(', ') || it.display_name.split(',').slice(0, 2).join(', '),
            areaDetail: detailParts.join(', ') || shortParts.join(', ') || it.name,
            cityShort: city || shortParts[0] || it.name,
            lat: Number(Number(it.lat).toFixed(4)),
            lon: Number(Number(it.lon).toFixed(4)),
          };
        });
      }
    }
  } catch {
    // Fallback to Open-Meteo geocoding
  }

  const omRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=id&format=json`
  );
  if (!omRes.ok) return [];
  const data = await omRes.json();
  if (!Array.isArray(data.results)) return [];

  return data.results.map((r: any) => {
    const city = r.admin2 || r.admin1 || r.country || '';
    return {
      name: [r.name, r.admin1].filter(Boolean).join(', '),
      areaDetail: [r.name, r.admin2, r.admin1].filter((v, i, a) => v && a.indexOf(v) === i).join(', '),
      cityShort: r.admin1 || city || r.name,
      lat: Number(r.latitude.toFixed(4)),
      lon: Number(r.longitude.toFixed(4)),
      timezone: r.timezone,
    };
  });
}

export async function reverseGeocode(lat: number, lon: number): Promise<WeatherLocation> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&accept-language=id&lat=${lat}&lon=${lon}`;
    const res = await fetch(url);
    if (res.ok) {
      const it = await res.json();
      const addr = it.address || {};
      const sub = addr.suburb || addr.village || addr.neighbourhood || addr.quarter || addr.town;
      const district = addr.city_district || addr.municipality;
      const city = addr.city || addr.town || addr.regency || addr.state || 'Lokasimu';
      const shortParts = [sub, city].filter((v, i, arr) => v && arr.indexOf(v) === i);
      const detailParts = [sub, district, city].filter((v, i, arr) => v && arr.indexOf(v) === i);
      return {
        name: shortParts.slice(0, 2).join(', ') || city,
        areaDetail: detailParts.join(', ') || city,
        cityShort: city,
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
      };
    }
  } catch {
    // ignore
  }
  return {
    name: 'Lokasi Saat Ini',
    areaDetail: `Koordinat ${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    cityShort: 'Lokasi Saat Ini',
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
  };
}
