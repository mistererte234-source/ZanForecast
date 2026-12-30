import { WeatherIconKey, WeatherMood } from '../types/weather';

export interface WeatherCodeMeta {
  label: string;
  shortLabel: string;
  emoji: string;
  iconKey: WeatherIconKey;
  severity: number; // 0-5
  mood: WeatherMood;
}

export function decodeWeatherCode(
  code: number,
  isDay: boolean,
  precipProb = 0,
  precipitation = 0
): WeatherCodeMeta {
  // Thunderstorm
  if (code === 99 || (code === 95 && (precipProb >= 75 || precipitation >= 4))) {
    return {
      label: 'Hujan Deras & Petir',
      shortLabel: 'Deras & Petir',
      emoji: '⛈️',
      iconKey: 'thunder-heavy',
      severity: 5,
      mood: 'storm',
    };
  }
  if (code === 96) {
    return {
      label: 'Hujan Petir',
      shortLabel: 'Hujan Petir',
      emoji: '⛈️',
      iconKey: 'thunder-heavy',
      severity: 4.5,
      mood: 'storm',
    };
  }
  if (code === 95) {
    if (precipProb >= 55 && precipProb < 75 && precipitation >= 1.5) {
      return {
        label: 'Hujan Petir',
        shortLabel: 'Hujan Petir',
        emoji: '⛈️',
        iconKey: 'thunder-heavy',
        severity: 4.2,
        mood: 'storm',
      };
    }
    return {
      label: 'Badai Petir Tersebar',
      shortLabel: 'Petir Tersebar',
      emoji: '🌩️',
      iconKey: 'thunder-scattered',
      severity: 3.8,
      mood: 'storm',
    };
  }

  // Heavy rain / showers
  if (code === 65 || code === 82) {
    return {
      label: 'Hujan Deras',
      shortLabel: 'Hujan Deras',
      emoji: '🌧️',
      iconKey: 'rain-heavy',
      severity: 3.5,
      mood: 'rain',
    };
  }

  // Moderate rain / showers
  if (code === 63 || code === 81) {
    return {
      label: 'Hujan Sedang',
      shortLabel: 'Hujan Sedang',
      emoji: '🌧️',
      iconKey: 'rain-mod',
      severity: 2.8,
      mood: 'rain',
    };
  }

  // Light rain / showers
  if (code === 61 || code === 80) {
    return {
      label: 'Hujan Ringan',
      shortLabel: 'Hujan Ringan',
      emoji: '🌦️',
      iconKey: 'rain-light',
      severity: 2,
      mood: 'rain',
    };
  }

  // Drizzle / freezing drizzle
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57 || code === 66 || code === 67) {
    return {
      label: code === 55 ? 'Gerimis Lebat' : 'Gerimis Ringan',
      shortLabel: 'Gerimis',
      emoji: '🌦️',
      iconKey: 'drizzle',
      severity: 1.5,
      mood: 'rain',
    };
  }

  // Fog
  if (code === 45 || code === 48) {
    return {
      label: 'Berkabut',
      shortLabel: 'Berkabut',
      emoji: '🌫️',
      iconKey: 'fog',
      severity: 1,
      mood: 'cloudy',
    };
  }

  // Overcast
  if (code === 3) {
    return {
      label: 'Berawan Tebal',
      shortLabel: 'Mendung',
      emoji: '☁️',
      iconKey: 'cloud',
      severity: 0.8,
      mood: 'cloudy',
    };
  }

  // Partly cloudy
  if (code === 2 || code === 1) {
    return {
      label: code === 2 ? 'Berawan Sebagian' : 'Cerah Berawan',
      shortLabel: code === 2 ? 'Berawan' : 'Cerah Berawan',
      emoji: isDay ? '⛅' : '🌙',
      iconKey: isDay ? 'partly-day' : 'partly-night',
      severity: 0.3,
      mood: isDay ? 'clear-day' : 'clear-night',
    };
  }

  // Clear
  return {
    label: isDay ? 'Cerah' : 'Cerah Malam',
    shortLabel: 'Cerah',
    emoji: isDay ? '☀️' : '🌙',
    iconKey: isDay ? 'sun' : 'moon',
    severity: 0,
    mood: isDay ? 'clear-day' : 'clear-night',
  };
}

export function getTimezoneAbbr(timezone: string): string {
  if (timezone === 'Asia/Jakarta' || timezone === 'Asia/Pontianak') return 'WIB';
  if (timezone === 'Asia/Makassar') return 'WITA';
  if (timezone === 'Asia/Jayapura') return 'WIT';
  return timezone.split('/').pop()?.replace('_', ' ') || 'WIB';
}

export function getMoodGradient(mood: WeatherMood): {
  bg: string;
  orb1: string;
  orb2: string;
  accent: string;
} {
  switch (mood) {
    case 'storm':
      return {
        bg: 'from-[#070B14] via-[#10162B] to-[#0B0D1B]',
        orb1: 'rgba(99, 102, 241, 0.24)',
        orb2: 'rgba(56, 189, 248, 0.16)',
        accent: '#818CF8',
      };
    case 'rain':
      return {
        bg: 'from-[#060C16] via-[#0C1A2B] to-[#080F1B]',
        orb1: 'rgba(14, 165, 233, 0.22)',
        orb2: 'rgba(45, 212, 191, 0.12)',
        accent: '#38BDF8',
      };
    case 'cloudy':
      return {
        bg: 'from-[#090D16] via-[#131B2A] to-[#0B101A]',
        orb1: 'rgba(148, 163, 184, 0.18)',
        orb2: 'rgba(56, 189, 248, 0.10)',
        accent: '#94A3B8',
      };
    case 'clear-day':
      return {
        bg: 'from-[#081529] via-[#0E2747] to-[#09182D]',
        orb1: 'rgba(56, 189, 248, 0.25)',
        orb2: 'rgba(251, 191, 36, 0.14)',
        accent: '#38BDF8',
      };
    case 'clear-night':
    default:
      return {
        bg: 'from-[#050814] via-[#0C1430] to-[#060917]',
        orb1: 'rgba(99, 102, 241, 0.20)',
        orb2: 'rgba(14, 165, 233, 0.12)',
        accent: '#60A5FA',
      };
  }
}
