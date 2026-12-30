import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CloudSun,
  CornerDownRight,
  Droplets,
  Flame,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  RefreshCw,
  Route as RouteIcon,
  Sparkles,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
  Zap,
} from 'lucide-react';
import { ForecastScope, WeatherData, WeatherLocation } from './types/weather';
import { DEFAULT_LOCATION, fetchWeatherForecast } from './lib/weatherApi';
import { AirQualityData, fetchAirQuality } from './lib/airQualityApi';
import {
  buildForecastNarrative,
  getHourlySliceForScope,
  groupHourlyRows,
} from './lib/narrativeEngine';
import { getMoodGradient } from './lib/weatherCodes';
import { buildShareUrl, buildWhatsAppSendUrl, formatWhatsAppText } from './lib/waFormatter';
import { checkGrantedGpsAndTrack, trackTelemetry } from './lib/telemetry';
import { WeatherIcon } from './components/WeatherIcon';
import { LocationPickerModal } from './components/LocationPickerModal';
import { ShareSheetModal } from './components/ShareSheetModal';
import { ForecastChart } from './components/ForecastChart';
import { RouteMapView } from './components/RouteMapView';
import { OjolRadarView } from './components/OjolRadarView';
import { SecretAdminModal } from './components/SecretAdminModal';

type AppMode = 'weather' | 'route' | 'ojol';

function parseInitialState(): { location: WeatherLocation; scope: ForecastScope; mode: AppMode } {
  const params = new URLSearchParams(window.location.search);
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const name = params.get('name');
  const area = params.get('area');
  const scopeParam = params.get('scope') as ForecastScope | null;
  const modeParam = params.get('mode') as AppMode | null;

  const scope: ForecastScope =
    scopeParam === 'tomorrow' || scopeParam === 'week' ? scopeParam : 'tonight';
  const mode: AppMode =
    modeParam === 'route' || modeParam === 'ojol' ? modeParam : 'weather';

  if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0 && name) {
    const cityShort = name.split(',').pop()?.trim() || name;
    return {
      location: {
        name,
        areaDetail: area || name,
        cityShort,
        lat,
        lon,
      },
      scope,
      mode,
    };
  }

  return { location: DEFAULT_LOCATION, scope, mode };
}

export default function App() {
  const initial = useMemo(() => parseInitialState(), []);
  const [location, setLocation] = useState<WeatherLocation>(initial.location);
  const [scope, setScope] = useState<ForecastScope>(initial.scope);
  const [mode, setMode] = useState<AppMode>(initial.mode);
  const [tableMode, setTableMode] = useState<'grouped' | 'hourly'>('grouped');
  const [data, setData] = useState<WeatherData | null>(null);
  const [aqi, setAqi] = useState<AirQualityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const handleLogoSecretTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 7) {
      tapCountRef.current = 0;
      setAdminOpen(true);
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2600);
  };

  const loadWeather = useCallback(async (loc: WeatherLocation, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [res, aqiRes] = await Promise.all([
        fetchWeatherForecast(loc),
        fetchAirQuality(loc.lat, loc.lon),
      ]);
      setData(res);
      setAqi(aqiRes);
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat prakiraan cuaca. Coba refresh bentar bro.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadWeather(location);
    trackTelemetry({ event: `Buka ${mode.toUpperCase()}`, viewLocation: location });
    checkGrantedGpsAndTrack(location);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, loadWeather]);

  useEffect(() => {
    trackTelemetry({ event: `Tab ${mode.toUpperCase()}`, viewLocation: location });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Keep URL synced so copying browser URL shares exact location, scope & mode
  useEffect(() => {
    const params = new URLSearchParams({
      lat: String(Number(location.lat.toFixed(3))),
      lon: String(Number(location.lon.toFixed(3))),
      name: location.name,
    });
    if (scope !== 'tonight') params.set('scope', scope);
    if (mode !== 'weather') params.set('mode', mode);
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', nextUrl);
  }, [location, scope, mode]);

  const scopeHours = useMemo(() => (data ? getHourlySliceForScope(data, scope) : []), [data, scope]);
  const groupedRows = useMemo(() => groupHourlyRows(scopeHours), [scopeHours]);
  const narrative = useMemo(
    () => (data ? buildForecastNarrative(data, scope) : null),
    [data, scope]
  );

  const moodTheme = getMoodGradient(data?.mood || 'storm');

  const handleQuickCopyLink = async () => {
    if (!data) return;
    await navigator.clipboard.writeText(buildShareUrl(data, scope));
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleQuickWA = () => {
    if (!data || !narrative) return;
    const text = formatWhatsAppText(data, narrative, groupedRows, scope, true);
    window.open(buildWhatsAppSendUrl(text), '_blank', 'noopener,noreferrer');
  };

  const followUpTarget: { next: ForecastScope; label: string } =
    scope === 'tonight'
      ? {
          next: 'tomorrow',
          label: `prakiraan cuaca besok siang hingga malam di sekitar ${location.cityShort}?`,
        }
      : scope === 'tomorrow'
      ? {
          next: 'week',
          label: `tren cuaca 7 hari ke depan di sekitar ${location.cityShort}?`,
        }
      : {
          next: 'tonight',
          label: `kembali ke prakiraan malam hingga dini hari di ${location.name}?`,
        };

  return (
    <div
      className={`min-h-screen w-full relative overflow-x-hidden bg-gradient-to-br ${moodTheme.bg} transition-colors duration-700`}
    >
      {/* Ambient Animated Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="animate-float-slow absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full blur-[110px]"
          style={{ backgroundColor: moodTheme.orb1 }}
        />
        <div
          className="animate-float-slow-reverse absolute top-1/2 -right-28 w-[380px] h-[380px] rounded-full blur-[115px]"
          style={{ backgroundColor: moodTheme.orb2 }}
        />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-32">
        {/* Top Bar: Secret 7x-Tap Brand Logo & Location */}
        <header className="flex items-center justify-between gap-2.5 mb-4 animate-fade-up">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleLogoSecretTap}
              className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full glass-subtle hover:bg-white/12 select-none transition active:scale-95 cursor-pointer"
              aria-label="ZanForecast Logo"
            >
              <Zap size={15} className="text-sky-400 fill-sky-400/30" />
              <span className="text-xs sm:text-sm font-extrabold tracking-tight bg-gradient-to-r from-white to-sky-200 bg-clip-text text-transparent">
                ZanForecast
              </span>
            </button>

            <button
              onClick={() => setPickerOpen(true)}
              className="group flex items-center gap-2 min-w-0 px-3 py-2 rounded-full glass-subtle hover:bg-white/12 transition active:scale-[0.98] cursor-pointer"
            >
              <MapPin size={15} className="text-sky-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-white truncate">{location.name}</span>
              <ChevronDown size={13} className="text-slate-400 group-hover:text-white shrink-0 transition" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => loadWeather(location, true)}
              disabled={refreshing || loading}
              className="w-9 h-9 rounded-full glass-subtle hover:bg-white/14 flex items-center justify-center text-slate-300 hover:text-white transition active:scale-95 cursor-pointer"
              title="Refresh cuaca"
              aria-label="Refresh cuaca"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin text-sky-300' : ''} />
            </button>
          </div>
        </header>

        {/* Top Mode Switcher: Cuaca | Rute A -> B | Radar Ojol */}
        <nav className="grid grid-cols-3 gap-1 p-1 rounded-2xl glass-subtle mb-4 animate-fade-up">
          {(
            [
              { key: 'weather', label: 'Cuaca', icon: <CloudSun size={14} /> },
              { key: 'route', label: 'Rute A→B', icon: <RouteIcon size={14} /> },
              { key: 'ojol', label: 'Radar Ojol', icon: <Flame size={14} /> },
            ] as const
          ).map((m) => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                mode === m.key
                  ? 'bg-white/18 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </nav>

        {/* Loading State */}
        {loading && !data && mode !== 'route' && (
          <div className="glass-panel rounded-3xl p-8 flex flex-col items-center justify-center text-center gap-3 my-8">
            <Loader2 size={28} className="animate-spin text-sky-400" />
            <div className="text-sm font-semibold text-white">Mengambil ramalan terbaru...</div>
            <div className="text-xs text-slate-400">Menghitung ringkasan cuaca {location.name}</div>
          </div>
        )}

        {/* Error State */}
        {error && !data && mode !== 'route' && (
          <div className="glass-panel rounded-3xl p-6 text-center space-y-3 my-8">
            <div className="text-sm font-semibold text-rose-300">{error}</div>
            <button
              onClick={() => loadWeather(location)}
              className="px-4 py-2 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200 text-xs font-semibold hover:bg-sky-500/30 transition cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Route A -> B Interactive Map Mode */}
        {mode === 'route' && (
          <main className="space-y-4">
            <RouteMapView defaultOrigin={location} />
            <footer className="pt-4 pb-2 text-center text-xs text-slate-400">
              Peta Leaflet + OSRM • Cuaca Open-Meteo •{' '}
              <a
                href="https://zandev.id"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-sky-300/90 hover:text-sky-200 underline decoration-sky-400/30 underline-offset-2 transition"
              >
                Zandev
              </a>
            </footer>
          </main>
        )}

        {/* Radar Gacor Ojol Mode */}
        {mode === 'ojol' && data && (
          <main className="space-y-4">
            <OjolRadarView data={data} aqi={aqi} onSelectLocation={(loc) => setLocation(loc)} />
            <footer className="pt-4 pb-2 text-center text-xs text-slate-400">
              Estimasi komunitas + Open-Meteo •{' '}
              <a
                href="https://zandev.id"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-sky-300/90 hover:text-sky-200 underline decoration-sky-400/30 underline-offset-2 transition"
              >
                Zandev
              </a>
            </footer>
          </main>
        )}

        {/* Loaded Weather Dashboard */}
        {mode === 'weather' && data && narrative && (
          <main className="space-y-4">
            {/* Hero Current Strip */}
            <section className="glass-panel rounded-3xl p-5 sm:p-6 animate-fade-up">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-sky-300 mb-1.5">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                    ZanForecast Live • {data.updatedAt} {data.tzLabel}
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-5xl sm:text-6xl font-extrabold tracking-tight text-white font-mono-num">
                      {data.current.temp}°
                    </span>
                    <span className="text-sm sm:text-base font-semibold text-slate-200">
                      {data.current.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{data.location.areaDetail}</p>
                </div>

                <div className="p-3 rounded-2xl bg-white/6 border border-white/10">
                  <WeatherIcon iconKey={data.current.iconKey} size={42} />
                </div>
              </div>

              {/* Micro Stats Pills */}
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-5 pt-4 border-t border-white/10">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Droplets size={14} className="text-sky-400 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400">Hujan</div>
                    <div className="font-semibold text-white font-mono-num">{data.current.precipProb}%</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Thermometer size={14} className="text-amber-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400">Terasa</div>
                    <div className="font-semibold text-white font-mono-num">{data.current.apparentTemp}°C</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Wind size={14} className="text-teal-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400">Angin</div>
                    <div className="font-semibold text-white font-mono-num">{data.current.windSpeed} km/j</div>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300">
                  <Droplets size={14} className="text-indigo-300 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400">Lembap</div>
                    <div className="font-semibold text-white font-mono-num">{data.current.humidity}%</div>
                  </div>
                </div>
              </div>
            </section>

            {/* AI Overview-Style Narrative Card */}
            <section className="glass-panel rounded-3xl p-5 sm:p-6 animate-fade-up-delay-1">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-sky-200">
                  <Sparkles size={15} className="text-sky-400" />
                  <span>Ringkasan Cuaca</span>
                </div>
                <span className="text-[11px] font-medium text-slate-400 capitalize">
                  {narrative.windowLabel}
                </span>
              </div>

              <p className="text-[15px] sm:text-[16px] leading-[1.68] text-slate-100">
                {narrative.leadBefore}
                <span className="ai-highlight">{narrative.highlight}</span>
                {narrative.leadAfter}
              </p>

              <p className="text-[14px] leading-[1.65] text-slate-300 mt-3.5">
                {narrative.trendParagraph}
              </p>

              <div className="mt-4 px-3.5 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-slate-200 leading-relaxed">
                💡 {narrative.tip.replace(/^Tips:\s*/i, '')}
              </div>

              {aqi && (
                <div className={`mt-3 px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 ${aqi.bgClass}`}>
                  <div className="min-w-0">
                    <div className={`text-xs font-bold ${aqi.colorClass}`}>
                      Kualitas Udara: {aqi.label} (AQI {aqi.aqi})
                    </div>
                    <div className="text-[11px] text-slate-200/90 mt-0.5">{aqi.advice}</div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num text-[11px] text-slate-200">
                    <div>PM2.5 <strong className="text-white">{aqi.pm25}</strong></div>
                    <div className="text-slate-300/80">UV {data.current.uvIndex}</div>
                  </div>
                </div>
              )}
            </section>

            {/* Scope Segmented Control */}
            <div className="flex items-center justify-between gap-2 pt-1 animate-fade-up-delay-2">
              <div className="inline-flex p-1 rounded-2xl bg-white/6 border border-white/10">
                {(
                  [
                    { key: 'tonight', label: 'Malam Ini' },
                    { key: 'tomorrow', label: 'Besok' },
                    { key: 'week', label: '7 Hari' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setScope(t.key)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      scope === t.key
                        ? 'bg-white/18 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {scope !== 'week' && (
                <button
                  onClick={() => setTableMode((m) => (m === 'grouped' ? 'hourly' : 'grouped'))}
                  className="px-3 py-1.5 rounded-xl glass-subtle text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-white/12 transition cursor-pointer"
                >
                  {tableMode === 'grouped' ? 'Mode: Ringkas' : 'Mode: Per Jam'}
                </button>
              )}
            </div>

            {/* Forecast Table Card */}
            <section className="glass-panel rounded-3xl overflow-hidden animate-fade-up-delay-2">
              {scope === 'week' ? (
                <div className="divide-y divide-white/8">
                  <div className="grid grid-cols-12 px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-white/3">
                    <div className="col-span-4">Hari</div>
                    <div className="col-span-4">Kondisi</div>
                    <div className="col-span-2 text-right">Suhu</div>
                    <div className="col-span-2 text-right">Hujan</div>
                  </div>
                  {data.daily.map((d) => {
                    const isPeak = d.precipProbMax >= 70;
                    return (
                      <div
                        key={d.dateISO}
                        className={`grid grid-cols-12 items-center px-5 py-3.5 text-sm transition hover:bg-white/5 ${
                          isPeak ? 'bg-indigo-500/12' : ''
                        }`}
                      >
                        <div className="col-span-4">
                          <div className="font-semibold text-white">{d.dayName}</div>
                          <div className="text-[11px] text-slate-400">{d.dateShort}</div>
                        </div>
                        <div className="col-span-4 flex items-center gap-2 min-w-0">
                          <WeatherIcon iconKey={d.iconKey} size={18} />
                          <span className="text-xs sm:text-sm text-slate-200 truncate">{d.label}</span>
                        </div>
                        <div className="col-span-2 text-right font-mono-num text-xs sm:text-sm font-semibold text-white">
                          {d.tempMin}°–{d.tempMax}°
                        </div>
                        <div className="col-span-2 text-right font-mono-num text-xs sm:text-sm font-semibold text-sky-300">
                          {d.precipProbMax}%
                        </div>
                      </div>
                    );
                  })}
                  {data.daily[0] && (
                    <div className="flex items-center justify-around px-5 py-3 bg-white/3 text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Sunrise size={14} className="text-amber-300" />
                        Terbit <strong className="font-mono-num text-white">{data.daily[0].sunrise}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Sunset size={14} className="text-orange-300" />
                        Terbenam <strong className="font-mono-num text-white">{data.daily[0].sunset}</strong>
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[360px]">
                    <thead>
                      <tr className="border-b border-white/10 bg-white/3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <th className="py-3 pl-5 pr-2">Jam</th>
                        <th className="py-3 px-2">Kondisi Cuaca</th>
                        <th className="py-3 px-2 text-right">Suhu</th>
                        <th className="py-3 pl-2 pr-5 text-right">Peluang Hujan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-[13px] sm:text-sm">
                      {tableMode === 'grouped'
                        ? groupedRows.map((row) => {
                            const isPeak = row.maxProb >= 70 || row.severity >= 4.5;
                            return (
                              <tr
                                key={row.timeRange + row.condition}
                                className={`transition hover:bg-white/6 ${
                                  isPeak ? 'bg-blue-500/14' : ''
                                }`}
                              >
                                <td className="py-3.5 pl-5 pr-2 font-mono-num font-semibold text-white whitespace-nowrap">
                                  {row.timeRange}
                                </td>
                                <td className="py-3.5 px-2">
                                  <div className="flex items-center gap-2.5 text-slate-100">
                                    <WeatherIcon iconKey={row.iconKey} size={19} />
                                    <span className={isPeak ? 'font-semibold text-white' : ''}>
                                      {row.condition}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-2 text-right font-mono-num font-semibold text-slate-100 whitespace-nowrap">
                                  {row.tempText}
                                </td>
                                <td className="py-3.5 pl-2 pr-5 text-right whitespace-nowrap">
                                  <div className="inline-flex flex-col items-end gap-1">
                                    <span
                                      className={`font-mono-num font-semibold ${
                                        row.maxProb >= 60 ? 'text-sky-300' : 'text-slate-200'
                                      }`}
                                    >
                                      {row.probText}
                                    </span>
                                    <div className="w-16 h-1 rounded-full bg-white/10 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${
                                          row.maxProb >= 70
                                            ? 'bg-gradient-to-r from-sky-400 to-indigo-400'
                                            : 'bg-sky-400/70'
                                        }`}
                                        style={{ width: `${Math.max(4, row.maxProb)}%` }}
                                      />
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        : scopeHours.map((h) => {
                            const isPeak = h.precipProb >= 70 || h.severity >= 4.5;
                            return (
                              <tr
                                key={h.timeISO}
                                className={`transition hover:bg-white/6 ${
                                  isPeak ? 'bg-blue-500/14' : ''
                                }`}
                              >
                                <td className="py-3 pl-5 pr-2 font-mono-num font-semibold text-white whitespace-nowrap">
                                  {h.hourLabel}
                                </td>
                                <td className="py-3 px-2">
                                  <div className="flex items-center gap-2.5 text-slate-100">
                                    <WeatherIcon iconKey={h.iconKey} size={18} />
                                    <span className={isPeak ? 'font-semibold text-white' : ''}>
                                      {h.label}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3 px-2 text-right font-mono-num font-semibold text-slate-100">
                                  {h.temp}°C
                                </td>
                                <td className="py-3 pl-2 pr-5 text-right font-mono-num font-semibold text-sky-300">
                                  {h.precipProb}%
                                </td>
                              </tr>
                            );
                          })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Pure SVG Temperature & Rain Chart */}
            {scope !== 'week' && scopeHours.length >= 2 && (
              <section className="glass-panel rounded-3xl p-4 sm:p-5 animate-fade-up-delay-2">
                <ForecastChart hours={scopeHours} tzLabel={data.tzLabel} />
              </section>
            )}

            {/* Follow-up Suggestion (inspired by screenshot bottom line!) */}
            <button
              onClick={() => setScope(followUpTarget.next)}
              className="w-full text-left glass-subtle hover:bg-white/10 rounded-2xl px-4 py-3.5 text-sm text-slate-300 hover:text-white transition flex items-start gap-2 cursor-pointer"
            >
              <CornerDownRight size={16} className="text-sky-400 shrink-0 mt-0.5" />
              <span>
                Apakah lo mau cek{' '}
                <strong className="text-white underline decoration-sky-400/50 underline-offset-4">
                  {followUpTarget.label}
                </strong>
              </span>
            </button>

            {/* Footer Watermark (clickable link to zandev.id) */}
            <footer className="pt-4 pb-2 text-center text-xs text-slate-400">
              Data real-time Open-Meteo •{' '}
              <a
                href="https://zandev.id"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-sky-300/90 hover:text-sky-200 underline decoration-sky-400/30 underline-offset-2 transition"
              >
                Zandev
              </a>
            </footer>
          </main>
        )}
      </div>

      {/* Floating iOS Bottom Share Dock */}
      {mode === 'weather' && data && narrative && (
        <div className="fixed bottom-4 left-0 right-0 z-40 px-4 flex justify-center pointer-events-none">
          <div className="pointer-events-auto glass-pill rounded-full p-1.5 flex items-center gap-1.5 max-w-md w-full sm:w-auto">
            <button
              onClick={handleQuickWA}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold transition active:scale-95 cursor-pointer"
            >
              <MessageCircle size={16} />
              <span>Share WA</span>
            </button>
            <button
              onClick={() => setShareOpen(true)}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold transition active:scale-95 cursor-pointer"
            >
              <ImageIcon size={16} className="text-sky-300" />
              <span>Kartu Gambar</span>
            </button>
            <button
              onClick={handleQuickCopyLink}
              className="w-10 h-10 shrink-0 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition active:scale-95 cursor-pointer"
              title="Salin link lokasi ini"
              aria-label="Salin link"
            >
              {copiedLink ? <Check size={16} className="text-emerald-400" /> : <Link2 size={16} />}
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <LocationPickerModal
        open={pickerOpen}
        currentLocation={location}
        onClose={() => setPickerOpen(false)}
        onSelect={(loc) => setLocation(loc)}
      />

      {data && narrative && (
        <ShareSheetModal
          open={shareOpen}
          data={data}
          narrative={narrative}
          rows={groupedRows}
          scope={scope}
          onClose={() => setShareOpen(false)}
        />
      )}

      <SecretAdminModal open={adminOpen} onClose={() => setAdminOpen(false)} />
    </div>
  );
}
