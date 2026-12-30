export interface AirQualityData {
  aqi: number;          // US AQI (0-500)
  pm25: number;         // µg/m³
  pm10: number;         // µg/m³
  label: string;        // "Baik" | "Sedang" | "Kurang Sehat" | "Tidak Sehat"
  advice: string;
  colorClass: string;
  bgClass: string;
}

export async function fetchAirQuality(lat: number, lon: number): Promise<AirQualityData | null> {
  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const raw = await res.json();
    const aqi = Math.round(raw.current?.us_aqi ?? 0);
    const pm25 = Number((raw.current?.pm2_5 ?? 0).toFixed(1));
    const pm10 = Number((raw.current?.pm10 ?? 0).toFixed(1));

    if (aqi <= 50) {
      return {
        aqi,
        pm25,
        pm10,
        label: 'Baik',
        advice: 'Udara bersih, aman buat lari, riding, atau buka jendela.',
        colorClass: 'text-emerald-300',
        bgClass: 'bg-emerald-500/15 border-emerald-400/30',
      };
    }
    if (aqi <= 100) {
      return {
        aqi,
        pm25,
        pm10,
        label: 'Sedang',
        advice: 'Masih aman buat aktivitas luar. Yang sensitif debu bisa pakai masker ringan.',
        colorClass: 'text-amber-300',
        bgClass: 'bg-amber-500/15 border-amber-400/30',
      };
    }
    if (aqi <= 150) {
      return {
        aqi,
        pm25,
        pm10,
        label: 'Kurang Sehat',
        advice: 'Disarankan pakai masker saat riding atau lama di luar ruangan.',
        colorClass: 'text-orange-300',
        bgClass: 'bg-orange-500/15 border-orange-400/30',
      };
    }
    return {
      aqi,
      pm25,
      pm10,
      label: 'Tidak Sehat',
      advice: 'Kualitas udara buruk! Wajib pakai masker & kurangi aktivitas outdoor berat.',
      colorClass: 'text-rose-300',
      bgClass: 'bg-rose-500/15 border-rose-400/30',
    };
  } catch {
    return null;
  }
}
