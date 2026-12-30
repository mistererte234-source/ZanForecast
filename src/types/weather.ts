export type WeatherIconKey =
  | 'sun'
  | 'moon'
  | 'partly-day'
  | 'partly-night'
  | 'cloud'
  | 'fog'
  | 'drizzle'
  | 'rain-light'
  | 'rain-mod'
  | 'rain-heavy'
  | 'thunder-scattered'
  | 'thunder-heavy';

export type WeatherMood = 'storm' | 'rain' | 'cloudy' | 'clear-night' | 'clear-day';

export interface WeatherLocation {
  name: string;         // e.g. "Wonorejo, Surabaya"
  areaDetail: string;   // e.g. "Wonorejo, Rungkut, Surabaya"
  cityShort: string;    // e.g. "Surabaya"
  lat: number;
  lon: number;
  timezone?: string;
}

export interface HourlyForecastItem {
  timeISO: string;       // "2026-12-30T22:00"
  hourLabel: string;     // "22:00"
  hourNum: number;       // 22
  dateISO: string;       // "2026-12-30"
  temp: number;          // rounded °C
  apparentTemp: number;
  precipProb: number;    // 0-100
  precipitation: number; // mm
  windSpeed: number;     // km/h
  humidity: number;      // %
  weatherCode: number;
  isDay: boolean;
  label: string;         // Indonesian label
  shortLabel: string;
  emoji: string;
  iconKey: WeatherIconKey;
  severity: number;      // 0 (clear) to 5 (severe storm)
}

export interface GroupedForecastRow {
  timeRange: string;     // "22:00" or "23:00 - 01:00"
  startHour: string;
  endHour: string;
  condition: string;     // "Badai Petir Tersebar"
  emoji: string;
  iconKey: WeatherIconKey;
  tempText: string;      // "27°C" or "26° - 27°C"
  minTemp: number;
  maxTemp: number;
  probText: string;      // "50%" or "20% - 25%"
  minProb: number;
  maxProb: number;
  severity: number;
  count: number;
}

export interface DailyForecastItem {
  dateISO: string;
  dayName: string;       // "Hari ini", "Besok", "Kam", etc.
  dateShort: string;     // "31 Des"
  weatherCode: number;
  label: string;
  emoji: string;
  iconKey: WeatherIconKey;
  tempMax: number;
  tempMin: number;
  precipProbMax: number;
  precipitationSum: number;
  windMax: number;
  uvMax: number;
  sunrise: string;
  sunset: string;
}

export interface ForecastNarrative {
  leadBefore: string;
  highlight: string;
  leadAfter: string;
  trendParagraph: string;
  tip: string;
  tzLabel: string;       // "WIB" | "WITA" | "WIT" | local
  windowLabel: string;   // e.g. "malam hingga pagi"
  peakHour: string | null;
  peakProb: number;
}

export interface WeatherData {
  location: WeatherLocation;
  updatedAt: string;
  tzLabel: string;
  timezone: string;
  current: {
    temp: number;
    apparentTemp: number;
    humidity: number;
    windSpeed: number;
    precipProb: number;
    weatherCode: number;
    isDay: boolean;
    label: string;
    emoji: string;
    iconKey: WeatherIconKey;
    uvIndex: number;
  };
  hourly: HourlyForecastItem[];       // full 48h starting from current hour
  daily: DailyForecastItem[];         // 7 days
  mood: WeatherMood;
}

export type ForecastScope = 'tonight' | 'tomorrow' | 'week';
