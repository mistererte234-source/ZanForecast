import {
  ForecastNarrative,
  ForecastScope,
  GroupedForecastRow,
  HourlyForecastItem,
  WeatherData,
} from '../types/weather';

function getDaypart(hour: number): string {
  if (hour >= 0 && hour < 5) return 'dini hari nanti';
  if (hour >= 5 && hour < 10) return 'pagi hari';
  if (hour >= 10 && hour < 15) return 'siang hari';
  if (hour >= 15 && hour < 18) return 'sore hari';
  if (hour >= 18 && hour < 22) return 'malam hari';
  return 'tengah malam';
}

function formatHourDot(hourLabel: string): string {
  return hourLabel.replace(':', '.');
}

export function getHourlySliceForScope(data: WeatherData, scope: ForecastScope): HourlyForecastItem[] {
  if (scope === 'tomorrow') {
    const todayISO = data.hourly[0]?.dateISO;
    const tomorrowItems = data.hourly.filter((h) => h.dateISO !== todayISO && h.hourNum >= 8 && h.hourNum <= 22);
    if (tomorrowItems.length >= 6) return tomorrowItems.slice(0, 12);
    return data.hourly.slice(10, 22);
  }
  // Default 'tonight': next 9 hours (feels super crisp like the screenshot!)
  return data.hourly.slice(0, 9);
}

/**
 * Smartly merges consecutive hours with the exact same weather condition
 * (e.g. 23:00, 00:00, 01:00 all "Hujan Ringan" -> "23:00 - 01:00", "27°C", "20% - 25%")
 */
export function groupHourlyRows(hours: HourlyForecastItem[]): GroupedForecastRow[] {
  if (!hours.length) return [];

  const groups: HourlyForecastItem[][] = [];
  for (const h of hours) {
    const prevGroup = groups[groups.length - 1];
    if (prevGroup && prevGroup[0].label === h.label) {
      prevGroup.push(h);
    } else {
      groups.push([h]);
    }
  }

  return groups.map((g) => {
    const first = g[0];
    const last = g[g.length - 1];
    const minTemp = Math.min(...g.map((x) => x.temp));
    const maxTemp = Math.max(...g.map((x) => x.temp));
    const minProb = Math.min(...g.map((x) => x.precipProb));
    const maxProb = Math.max(...g.map((x) => x.precipProb));

    const timeRange = g.length === 1 ? first.hourLabel : `${first.hourLabel} - ${last.hourLabel}`;
    const tempText = minTemp === maxTemp ? `${minTemp}°C` : `${minTemp}° - ${maxTemp}°C`;
    const probText = minProb === maxProb ? `${minProb}%` : `${minProb}% - ${maxProb}%`;

    return {
      timeRange,
      startHour: first.hourLabel,
      endHour: last.hourLabel,
      condition: first.label,
      emoji: first.emoji,
      iconKey: first.iconKey,
      tempText,
      minTemp,
      maxTemp,
      probText,
      minProb,
      maxProb,
      severity: first.severity,
      count: g.length,
    };
  });
}

/**
 * Builds the Google AI Overview-inspired natural Indonesian narrative.
 */
export function buildForecastNarrative(data: WeatherData, scope: ForecastScope): ForecastNarrative {
  const tz = data.tzLabel;
  const area = data.location.areaDetail || data.location.name;

  if (scope === 'week') {
    const peakDay = data.daily.reduce((best, d) => (d.precipProbMax > best.precipProbMax ? d : best), data.daily[0]);
    const hottestDay = data.daily.reduce((best, d) => (d.tempMax > best.tempMax ? d : best), data.daily[0]);
    const rainyDays = data.daily.filter((d) => d.precipProbMax >= 50).length;

    return {
      leadBefore: `Selama 7 hari ke depan di daerah ${area}, potensi cuaca paling basah diprediksi terjadi pada `,
      highlight: `${peakDay.dayName} (${peakDay.dateShort}) dengan ${peakDay.label.toLowerCase()} dan peluang hujan hingga ${peakDay.precipProbMax}%`,
      leadAfter: '.',
      trendParagraph: `Secara umum terdapat sekitar ${rainyDays} hari dengan peluang hujan cukup tinggi (≥50%). Suhu maksimum tertinggi diperkirakan mencapai ${hottestDay.tempMax}°C pada ${hottestDay.dayName} (${hottestDay.dateShort}).`,
      tip: rainyDays >= 3 ? 'Tips: Sedia payung atau jas hujan di tas selama seminggu ini ya bro.' : 'Tips: Cuaca relatif bersahabat, tetap pantau update jam-jaman sebelum jalan.',
      tzLabel: tz,
      windowLabel: '7 hari ke depan',
      peakHour: peakDay.dayName,
      peakProb: peakDay.precipProbMax,
    };
  }

  const slice = getHourlySliceForScope(data, scope);
  const startDaypart = getDaypart(slice[0]?.hourNum ?? 0);
  const endDaypart = getDaypart(slice[slice.length - 1]?.hourNum ?? 0);
  const scopePrefix = scope === 'tomorrow' ? 'besok ' : '';

  // Find peak hour by combining severity and precip probability
  const peakIdx = slice.reduce((bestI, item, i, arr) => {
    const best = arr[bestI];
    const score = item.severity * 25 + item.precipProb;
    const bestScore = best.severity * 25 + best.precipProb;
    return score > bestScore ? i : bestI;
  }, 0);
  const peak = slice[peakIdx] || slice[0];

  const isWetForecast = peak.precipProb >= 35 || peak.severity >= 2;
  const maxTemp = Math.max(...slice.map((h) => h.temp));
  const minTemp = Math.min(...slice.map((h) => h.temp));

  if (!isWetForecast) {
    const avgProb = Math.round(slice.reduce((a, b) => a + b.precipProb, 0) / slice.length);
    return {
      leadBefore: `Daerah ${area} diperkirakan ${scopePrefix}akan didominasi cuaca `,
      highlight: `${peak.label.toLowerCase()} dengan suhu ${minTemp}°C – ${maxTemp}°C dan peluang hujan rendah (${avgProb}%)`,
      leadAfter: '.',
      trendParagraph: `Dari ${startDaypart} sekitar pukul ${formatHourDot(slice[0].hourLabel)} ${tz} hingga ${endDaypart} pukul ${formatHourDot(slice[slice.length - 1].hourLabel)} ${tz}, kondisi langit relatif bersahabat dan nyaman buat aktivitas di luar ruangan.`,
      tip: 'Tips: Aman buat riding atau nongkrong outdoor. Tetap minum cukup air biar nggak dehidrasi.',
      tzLabel: tz,
      windowLabel: scope === 'tomorrow' ? 'besok siang hingga malam' : 'beberapa jam ke depan',
      peakHour: peak.hourLabel,
      peakProb: peak.precipProb,
    };
  }

  // Wet / stormy forecast — craft that signature crisp narrative!
  const beforePeak = slice.slice(0, peakIdx);
  const afterPeak = slice.slice(peakIdx + 1);

  const conditionText =
    peak.severity >= 4.5
      ? 'hujan deras disertai badai petir'
      : peak.severity >= 3.5
      ? peak.label.toLowerCase()
      : peak.label.toLowerCase();

  const peakDaypart = scope === 'tomorrow' ? `besok ${getDaypart(peak.hourNum)}` : getDaypart(peak.hourNum);

  let trendParagraph = '';
  if (beforePeak.length > 0 && afterPeak.length > 0) {
    const dominantBefore = beforePeak[Math.min(1, beforePeak.length - 1)].label.toLowerCase();
    const rampUpItem = beforePeak[beforePeak.length - 1];
    const easeItem = afterPeak[0];
    trendParagraph = `Sebelum mencapai puncaknya, cuaca didominasi ${dominantBefore} dari ${startDaypart} sekitar pukul ${formatHourDot(beforePeak[0].hourLabel)} ${tz}, lalu intensitas mulai berubah sekitar pukul ${formatHourDot(rampUpItem.hourLabel)} ${tz} dan perlahan mereda setelah pukul ${formatHourDot(easeItem.hourLabel)} ${tz}.`;
  } else if (afterPeak.length > 0) {
    const laterLabel = afterPeak[afterPeak.length - 1].label.toLowerCase();
    trendParagraph = `Puncak cuaca terjadi di awal rentang waktu ini, lalu berangsur bergeser menjadi ${laterLabel} hingga pukul ${formatHourDot(afterPeak[afterPeak.length - 1].hourLabel)} ${tz}.`;
  } else {
    trendParagraph = `Intensitas cuaca cenderung meningkat menjelang pukul ${formatHourDot(peak.hourLabel)} ${tz} dengan suhu berkisar antara ${minTemp}°C hingga ${maxTemp}°C.`;
  }

  const tip =
    peak.severity >= 4
      ? 'Tips: Hindari berteduh di bawah pohon atau baliho saat puncak petir, dan amankan kendaraan.'
      : peak.precipProb >= 60
      ? 'Tips: Wajib sedia payung atau jas hujan kalau ada rencana keluar sekitar jam puncak.'
      : 'Tips: Bawa jas hujan tipis buat jaga-jaga, potensi hujan bisa datang tiba-tiba.';

  return {
    leadBefore: `Daerah ${area} diperkirakan akan mengalami `,
    highlight: `${conditionText} pada ${peakDaypart} sekitar pukul ${formatHourDot(peak.hourLabel)} ${tz}, dengan peluang hujan mencapai ${peak.precipProb}%`,
    leadAfter: '.',
    trendParagraph,
    tip,
    tzLabel: tz,
    windowLabel: scope === 'tomorrow' ? 'besok siang hingga malam' : 'malam hingga dini hari',
    peakHour: peak.hourLabel,
    peakProb: peak.precipProb,
  };
}
