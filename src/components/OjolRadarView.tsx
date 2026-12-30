import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Bike,
  Car,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Sparkles,
  TrafficCone,
  Utensils,
} from 'lucide-react';
import { WeatherData, WeatherLocation } from '../types/weather';
import { AirQualityData } from '../lib/airQualityApi';
import { reverseGeocode } from '../lib/weatherApi';
import { buildOjolRadar, formatOjolWhatsAppText } from '../lib/ojolRadar';
import {
  fetchNearbyHotspots,
  RawHotspotPOI,
  ScoredHotspot,
  scoreHotspotForHour,
} from '../lib/hotspotScanner';
import { buildWhatsAppSendUrl } from '../lib/waFormatter';
import { trackTelemetry } from '../lib/telemetry';

interface OjolRadarViewProps {
  data: WeatherData;
  aqi: AirQualityData | null;
  onSelectLocation?: (loc: WeatherLocation) => void;
}

const RADIUS_OPTIONS = [5, 10, 15, 20] as const;

const ServiceGauge: React.FC<{
  label: string;
  score: number;
  icon: React.ReactNode;
  accent: string;
}> = ({ label, score, icon, accent }) => (
  <div className="glass-subtle rounded-2xl p-3.5 space-y-2">
    <div className="flex items-center justify-between">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
        {icon} {label}
      </span>
      <span className="font-mono-num text-sm font-extrabold text-white">{score}</span>
    </div>
    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-500 ${accent}`}
        style={{ width: `${score}%` }}
      />
    </div>
  </div>
);

export const OjolRadarView: React.FC<OjolRadarViewProps> = ({ data, aqi, onSelectLocation }) => {
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [selectedHourIdx, setSelectedHourIdx] = useState<number>(0);
  const [rawPois, setRawPois] = useState<RawHotspotPOI[]>([]);
  const [scanning, setScanning] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<'demand' | 'traffic'>('demand');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const radar = useMemo(() => buildOjolRadar(data, aqi), [data, aqi]);
  const hours24 = useMemo(() => data.hourly.slice(0, 24), [data.hourly]);
  const activeHourItem = hours24[selectedHourIdx] || hours24[0];
  const activeSlot = radar.timeline[selectedHourIdx] || radar.timeline[0];

  const activeBestService: 'Car' | 'Food' | 'Ride' =
    activeSlot.car >= activeSlot.food && activeSlot.car >= activeSlot.ride
      ? 'Car'
      : activeSlot.food >= activeSlot.ride
      ? 'Food'
      : 'Ride';

  const activeStatus =
    activeSlot.overall >= 80
      ? 'Gacor Parah'
      : activeSlot.overall >= 62
      ? 'Ramai'
      : activeSlot.overall >= 42
      ? 'Normal'
      : 'Sepi';

  const activeStatusColor =
    activeSlot.overall >= 80
      ? 'text-emerald-300'
      : activeSlot.overall >= 62
      ? 'text-sky-300'
      : activeSlot.overall >= 42
      ? 'text-amber-300'
      : 'text-slate-300';

  // Scan real POIs within radiusKm around current location
  useEffect(() => {
    let cancelled = false;
    setScanning(true);
    fetchNearbyHotspots(data.location.lat, data.location.lon, radiusKm)
      .then((pois) => {
        if (!cancelled) setRawPois(pois);
      })
      .finally(() => {
        if (!cancelled) setScanning(false);
      });
    return () => {
      cancelled = true;
    };
  }, [data.location.lat, data.location.lon, radiusKm]);

  // Score all POIs dynamically for the selected hour + that hour's forecast weather!
  const scoredSpots: ScoredHotspot[] = useMemo(() => {
    if (!activeHourItem) return [];
    const [y, m, d] = activeHourItem.dateISO.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay();
    return rawPois.map((poi) => scoreHotspotForHour(poi, activeHourItem, dayOfWeek));
  }, [rawPois, activeHourItem]);

  const topDemandSpots = useMemo(
    () => [...scoredSpots].sort((a, b) => b.demandScore - a.demandScore || a.distanceKm - b.distanceKm),
    [scoredSpots]
  );

  const trafficOrder = { Macet: 3, Padat: 2, Lancar: 1 };
  const congestedSpots = useMemo(
    () =>
      [...scoredSpots]
        .filter((s) => s.trafficLevel !== 'Lancar')
        .sort(
          (a, b) =>
            trafficOrder[b.trafficLevel] - trafficOrder[a.trafficLevel] ||
            b.demandScore - a.demandScore ||
            a.distanceKm - b.distanceKm
        ),
    [scoredSpots]
  );

  const displayedSpots = listFilter === 'demand' ? topDemandSpots.slice(0, 12) : congestedSpots.slice(0, 12);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: false,
    }).setView([data.location.lat, data.location.lon], 12);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center & fit radius circle when location or radius changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const circleBounds = L.latLng(data.location.lat, data.location.lon).toBounds(radiusKm * 2000);
    map.fitBounds(circleBounds, { padding: [18, 18] });
  }, [data.location.lat, data.location.lon, radiusKm]);

  // Draw radius circle, center GPS pin, and scored hotspot markers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Dashed radius ring
    L.circle([data.location.lat, data.location.lon], {
      radius: radiusKm * 1000,
      color: '#38BDF8',
      weight: 1.5,
      opacity: 0.45,
      dashArray: '6 6',
      fillColor: '#38BDF8',
      fillOpacity: 0.04,
    }).addTo(group);

    // Center driver/GPS marker
    const centerIcon = L.divIcon({
      className: 'zan-map-pin',
      html: `
        <div style="
          width:max-content;
          transform:translate(-50%,-50%);
          display:inline-flex;align-items:center;gap:5px;
          padding:4px 10px;border-radius:999px;
          background:#0EA5E9;color:#082F49;
          font-weight:800;font-size:11px;white-space:nowrap;
          border:2px solid #E0F2FE;
          box-shadow:0 0 18px rgba(56,189,248,0.8);
        ">
          📍 Pusat
        </div>
      `,
    });
    L.marker([data.location.lat, data.location.lon], { icon: centerIcon, zIndexOffset: 900 })
      .bindPopup(`<b>${data.location.name}</b><br/>Pusat scan radius ${radiusKm} km`)
      .addTo(group);

    // Top 14 spatially well-spaced hotspots on map so markers stay crisp & readable
    const placedCoords: [number, number][] = [];
    const mapSpots = topDemandSpots.filter((s) => {
      const minGapDeg = radiusKm >= 15 ? 0.014 : 0.008;
      const overlaps = placedCoords.some(
        ([plat, plon]) => Math.hypot(plat - s.lat, plon - s.lon) < minGapDeg
      );
      if (overlaps && placedCoords.length >= 5) return false;
      placedCoords.push([s.lat, s.lon]);
      return true;
    }).slice(0, 14);

    mapSpots.forEach((spot) => {
      const isJam = spot.trafficLevel === 'Macet' || spot.trafficLevel === 'Padat';
      const jamDot =
        spot.trafficLevel === 'Macet'
          ? '<span style="display:inline-block;width:7px;height:7px;border-radius:99px;background:#FB7185"></span>'
          : spot.trafficLevel === 'Padat'
          ? '<span style="display:inline-block;width:7px;height:7px;border-radius:99px;background:#FBBF24"></span>'
          : '';

      const icon = L.divIcon({
        className: 'zan-map-pin',
        html: `
          <div style="
            width:max-content;
            transform:translate(-50%,-50%);
            display:inline-flex;align-items:center;gap:5px;
            padding:4px 9px;border-radius:999px;
            background:rgba(10,15,28,0.94);
            border:2px solid ${spot.markerColor};
            color:#fff;font-size:11px;font-weight:800;white-space:nowrap;
            box-shadow:0 6px 16px rgba(0,0,0,0.6);
          ">
            ${jamDot}
            <span>${spot.demandScore}</span>
            <span style="font-size:10px;color:#BAE6FD;font-weight:700">${spot.bestService}</span>
          </div>
        `,
      });

      const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}`;
      L.marker([spot.lat, spot.lon], { icon, zIndexOffset: spot.demandScore })
        .bindPopup(
          `<div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:190px;max-width:230px;color:#0f172a">
            <div style="font-weight:800;font-size:13px;line-height:1.25">${spot.name}</div>
            <div style="font-size:11px;color:#475569;margin:2px 0 6px">${spot.categoryLabel} • ${spot.distanceKm} km</div>
            <div style="display:flex;gap:6px;margin-bottom:6px;font-size:11px;font-weight:700">
              <span style="background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:99px">Skor ${spot.demandScore} (${spot.bestService})</span>
              <span style="background:${isJam ? '#ffe4e6' : '#dcfce7'};color:${isJam ? '#be123c' : '#15803d'};padding:2px 7px;border-radius:99px">${spot.trafficLevel}</span>
            </div>
            <div style="font-size:11px;color:#334155;line-height:1.35;margin-bottom:8px">${spot.reason}</div>
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;background:#0ea5e9;color:#fff;text-decoration:none;font-weight:700;font-size:11.5px;padding:6px 10px;border-radius:10px">Arahkan ke Spot (GMaps)</a>
          </div>`
        )
        .addTo(group);
    });
  }, [data.location.lat, data.location.lon, data.location.name, radiusKm, topDemandSpots]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Browser lo belum support GPS.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const loc = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          trackTelemetry({
            event: 'Scan GPS Ojol',
            viewLocation: loc,
            gps: {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              area: loc.areaDetail,
            },
          });
          onSelectLocation?.(loc);
        } catch {
          setGpsError('Gagal mengenali titik GPS.');
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsError('Izin GPS ditolak browser. Aktifin lokasi atau pilih area di atas.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const handleShareWA = () => {
    const text = formatOjolWhatsAppText(data, radar, {
      selectedHourLabel: activeSlot.hourLabel,
      radiusKm,
      topSpots: topDemandSpots,
      congestedSpots,
    });
    window.open(buildWhatsAppSendUrl(text), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* GPS + Radius Scanner Bar */}
      <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            onClick={handleUseGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-100 text-xs font-bold transition active:scale-95 cursor-pointer"
          >
            {gpsLoading ? <Loader2 size={14} className="animate-spin" /> : <Navigation size={14} className="text-sky-300" />}
            <span>{gpsLoading ? 'Mendeteksi GPS...' : 'Scan GPS Sekitar Gw'}</span>
          </button>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/6 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2">Radius</span>
            {RADIUS_OPTIONS.map((r) => (
              <button
                key={r}
                onClick={() => setRadiusKm(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold font-mono-num transition cursor-pointer ${
                  radiusKm === r ? 'bg-white/18 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r}km
              </button>
            ))}
          </div>
        </div>

        {gpsError && (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/20 rounded-xl px-3 py-2">
            {gpsError}
          </div>
        )}

        {/* 24-Hour Interactive Picker */}
        <div className="pt-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
              <Clock size={13} className="text-sky-400" /> Pilih Jam Prediksi (24 Jam ke Depan)
            </span>
            <span className="font-mono-num text-sky-300 font-semibold">
              {activeSlot.hourLabel} {data.tzLabel} • {activeSlot.condition} ({activeSlot.precipProb}%)
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {radar.timeline.map((slot, idx) => {
              const active = idx === selectedHourIdx;
              const dotColor =
                slot.tag === 'Gacor'
                  ? 'bg-emerald-400'
                  : slot.tag === 'Ramai'
                  ? 'bg-sky-400'
                  : slot.tag === 'Normal'
                  ? 'bg-amber-400'
                  : 'bg-slate-500';
              return (
                <button
                  key={`${slot.hourLabel}-${idx}`}
                  onClick={() => setSelectedHourIdx(idx)}
                  className={`shrink-0 flex flex-col items-center px-3 py-2 rounded-2xl border text-xs transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/25 border-sky-400/50 text-white shadow-sm'
                      : 'bg-white/5 border-white/8 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <span className="font-mono-num font-bold text-[11px]">
                    {idx === 0 ? 'Skrg' : slot.hourLabel}
                  </span>
                  <div className="flex items-center gap-1 mt-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                    <span className="font-mono-num text-[11px] font-extrabold">{slot.overall}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive Hotspot & Congestion Radar Map */}
      <section className="glass-panel rounded-3xl overflow-hidden relative">
        <div ref={mapContainerRef} className="w-full h-[320px] sm:h-[360px] z-0" />
        {scanning && (
          <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center gap-2 text-xs sm:text-sm text-white z-10">
            <Loader2 size={18} className="animate-spin text-sky-400" />
            <span>Memindai titik keramaian & rawan macet radius {radiusKm} km...</span>
          </div>
        )}
        <div className="absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-950/85 border border-white/14 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" />Gacor</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" />Ramai</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />Padat</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-400" />Macet</span>
        </div>
      </section>

      {/* Hero Gacor Score for Selected Hour */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
              <Flame size={14} /> Prediksi Pukul {activeSlot.hourLabel} {data.tzLabel} • Radius {radiusKm} km
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-5xl font-extrabold font-mono-num text-white">{activeSlot.overall}</span>
              <span className="text-sm text-slate-400 font-semibold">/100</span>
            </div>
            <div className={`text-sm font-bold mt-1 ${activeStatusColor}`}>
              Status: {activeStatus} • Fokus {activeBestService}
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-2xl bg-white/6 border border-white/12 text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Puncak 24 Jam</div>
            <div className="font-mono-num text-base font-extrabold text-sky-300">
              {radar.peakSlot.hourLabel} {data.tzLabel}
            </div>
            <div className="text-[11px] text-slate-300">Skor {radar.peakSlot.overall}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <ServiceGauge
            label="Car"
            score={activeSlot.car}
            icon={<Car size={14} className="text-sky-300" />}
            accent="bg-gradient-to-r from-sky-400 to-indigo-400"
          />
          <ServiceGauge
            label="Food"
            score={activeSlot.food}
            icon={<Utensils size={14} className="text-amber-300" />}
            accent="bg-gradient-to-r from-amber-400 to-orange-400"
          />
          <ServiceGauge
            label="Ride"
            score={activeSlot.ride}
            icon={<Bike size={14} className="text-emerald-300" />}
            accent="bg-gradient-to-r from-emerald-400 to-teal-400"
          />
        </div>

        <button
          onClick={handleShareWA}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition active:scale-[0.98] cursor-pointer"
        >
          <MessageCircle size={16} /> Share Spot Mangkal & Titik Macet ke WA
        </button>
      </section>

      {/* Ranked Hotspots & Traffic Congestion List */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="p-3 sm:px-5 sm:py-3.5 bg-white/4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl bg-white/6 border border-white/10">
            <button
              onClick={() => setListFilter('demand')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                listFilter === 'demand' ? 'bg-white/18 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              🔥 Peluang Ramai ({topDemandSpots.length})
            </button>
            <button
              onClick={() => setListFilter('traffic')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                listFilter === 'traffic' ? 'bg-white/18 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              🚦 Rawan Macet ({congestedSpots.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400 font-mono-num">
            Jam {activeSlot.hourLabel} • ≤{radiusKm} km
          </span>
        </div>

        {scanning && scoredSpots.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
            <Loader2 size={20} className="animate-spin text-sky-400" />
            <span>Mencari mall, stasiun, kampus, RS & sentra kuliner sekitar...</span>
          </div>
        ) : displayedSpots.length === 0 ? (
          <div className="py-10 px-5 text-center text-xs text-slate-400">
            {listFilter === 'traffic'
              ? `Jalanan di radius ${radiusKm} km diprediksi relatif LANCAR pada pukul ${activeSlot.hourLabel} ${data.tzLabel}! Coba geser ke jam berangkat/pulang kantor atau perbesar radius.`
              : `Belum ketemu titik keramaian besar di radius ${radiusKm} km. Coba naikin radius ke 15km atau 20km bro!`}
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {displayedSpots.map((spot) => {
              const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}`;
              return (
                <div key={spot.id} className="p-4 sm:px-5 hover:bg-white/4 transition space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white truncate">{spot.name}</span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/8 text-slate-300">
                          {spot.categoryLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-mono-num text-sky-300 font-semibold">
                          <MapPin size={11} /> {spot.distanceKm} km
                        </span>
                        <span>•</span>
                        <span>Order utama: <strong className="text-white">{spot.bestService}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          spot.trafficLevel === 'Macet'
                            ? 'bg-rose-500/20 border-rose-400/35 text-rose-200'
                            : spot.trafficLevel === 'Padat'
                            ? 'bg-amber-500/20 border-amber-400/35 text-amber-200'
                            : 'bg-emerald-500/15 border-emerald-400/25 text-emerald-200'
                        }`}
                      >
                        <TrafficCone size={10} /> {spot.trafficLevel}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold font-mono-num ${
                          spot.demandTag === 'Gacor'
                            ? 'bg-emerald-500/22 text-emerald-300'
                            : spot.demandTag === 'Ramai'
                            ? 'bg-sky-500/22 text-sky-300'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {spot.demandScore}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    <p className="text-xs text-slate-300 leading-relaxed flex-1">{spot.reason}</p>
                    <a
                      href={gmapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/18 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-[11px] font-bold transition"
                    >
                      <span>Arahkan</span>
                      <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* General Signals */}
      <section className="glass-subtle rounded-2xl p-4 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-200">
          <Sparkles size={13} className="text-sky-400" /> Catatan Lapangan Area {data.location.cityShort}
        </div>
        <ul className="space-y-1">
          {radar.signals.map((s, i) => (
            <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
              <span className="text-sky-400">•</span>
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-center text-[11px] text-slate-400 px-4">
        Titik lokasi asli dipindai dari OpenStreetMap (Overpass) dalam radius {radiusKm} km; skor ramai & macet dihitung per jam dari kategori lokasi + pola jam sibuk + cuaca Open-Meteo.
      </p>
    </div>
  );
};
