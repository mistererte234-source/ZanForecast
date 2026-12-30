import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowLeftRight,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Route as RouteIcon,
  TrafficCone,
} from 'lucide-react';
import { WeatherLocation } from '../types/weather';
import { QUICK_LOCATIONS } from '../lib/weatherApi';
import {
  fetchRouteWeather,
  formatDuration,
  formatRouteWhatsAppText,
  RouteForecastResult,
  TrafficLevel,
} from '../lib/routeApi';
import { buildWhatsAppSendUrl } from '../lib/waFormatter';
import { LocationPickerModal } from './LocationPickerModal';

interface RouteMapViewProps {
  defaultOrigin: WeatherLocation;
}

function getCurrentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const RouteMapView: React.FC<RouteMapViewProps> = ({ defaultOrigin }) => {
  const [origin, setOrigin] = useState<WeatherLocation>(defaultOrigin);
  const [destination, setDestination] = useState<WeatherLocation>(
    QUICK_LOCATIONS.find((l) => Math.abs(l.lat - defaultOrigin.lat) > 0.2) || {
      name: 'Malang, Jawa Timur',
      areaDetail: 'Kota Malang, Jawa Timur',
      cityShort: 'Malang',
      lat: -7.9666,
      lon: 112.6326,
    }
  );
  const [departureTime, setDepartureTime] = useState<string>(getCurrentHHMM);
  const [traffic, setTraffic] = useState<TrafficLevel>('auto');
  const [result, setResult] = useState<RouteForecastResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickingFor, setPickingFor] = useState<'origin' | 'dest' | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const calculate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRouteWeather(origin, destination, departureTime, traffic);
      setResult(res);
    } catch (e: any) {
      setError(e?.message || 'Gagal menghitung rute cuaca.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    calculate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, destination, traffic]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: false,
    }).setView([origin.lat, origin.lon], 9);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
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

  // Draw colored route & checkpoint markers whenever result updates
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !result) return;

    group.clearLayers();
    const coords = result.coordinates;
    const cpCount = result.checkpoints.length;

    // Color-coded polyline segments between checkpoints
    for (let i = 0; i < cpCount - 1; i++) {
      const startIdx = Math.floor((i / (cpCount - 1)) * (coords.length - 1));
      const endIdx = Math.floor(((i + 1) / (cpCount - 1)) * (coords.length - 1));
      const segCoords = coords.slice(startIdx, Math.max(startIdx + 2, endIdx + 1));
      const color = result.checkpoints[i].segmentColor;

      L.polyline(segCoords, {
        color,
        weight: 6,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }

    // Glowing checkpoint markers
    result.checkpoints.forEach((cp, i) => {
      const isEnd = i === 0 || i === cpCount - 1;
      const html = `
        <div style="
          display:flex;align-items:center;gap:5px;
          padding:${isEnd ? '5px 10px' : '4px 8px'};
          border-radius:999px;
          background:rgba(10,16,30,0.92);
          border:2px solid ${cp.segmentColor};
          color:#fff;
          font-size:11px;
          font-weight:700;
          white-space:nowrap;
          box-shadow:0 6px 18px rgba(0,0,0,0.5);
          transform:translate(-50%,-50%);
        ">
          <span>${cp.temp}°</span>
          <span style="color:#7DD3FC">${cp.precipProb}%</span>
        </div>
      `;
      const icon = L.divIcon({
        html,
        className: '',
        iconSize: [0, 0],
      });

      L.marker([cp.lat, cp.lon], { icon })
        .bindPopup(
          `<div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:160px;color:#0f172a">
            <div style="font-weight:800;font-size:13px">${cp.label}</div>
            <div style="font-size:11px;color:#475569;margin-bottom:4px">ETA ${cp.etaLabel} ${result.tzLabel} • ${cp.distanceKm} km</div>
            <div style="font-size:12px;font-weight:600">${cp.condition}</div>
            <div style="font-size:12px">Suhu <b>${cp.temp}°C</b> • Hujan <b>${cp.precipProb}%</b></div>
          </div>`
        )
        .addTo(group);
    });

    if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36] });
    }
  }, [result]);

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleShareWA = () => {
    if (!result) return;
    window.open(buildWhatsAppSendUrl(formatRouteWhatsAppText(result)), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Input Card */}
      <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-sky-200">
            <RouteIcon size={15} className="text-sky-400" />
            <span>Rute Cuaca & Estimasi Macet</span>
          </div>
          <button
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
            title="Tukar asal & tujuan"
          >
            <ArrowLeftRight size={12} /> Tukar
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            onClick={() => setPickingFor('origin')}
            className="text-left flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/6 hover:bg-white/12 border border-white/12 transition cursor-pointer"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Titik A (Asal)</div>
              <div className="text-sm font-bold text-white truncate">{origin.name}</div>
            </div>
          </button>

          <button
            onClick={() => setPickingFor('dest')}
            className="text-left flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/6 hover:bg-white/12 border border-white/12 transition cursor-pointer"
          >
            <MapPin size={14} className="text-rose-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Titik B (Tujuan)</div>
              <div className="text-sm font-bold text-white truncate">{destination.name}</div>
            </div>
          </button>
        </div>

        {/* Departure + Traffic selector */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/6 border border-white/10">
            <Clock size={14} className="text-sky-300" />
            <span className="text-[11px] text-slate-300">Berangkat</span>
            <input
              type="time"
              value={departureTime}
              onChange={(e) => setDepartureTime(e.target.value)}
              className="bg-transparent text-xs font-bold text-white font-mono-num focus:outline-none"
            />
            <button
              onClick={calculate}
              className="text-[11px] font-bold text-sky-300 hover:text-sky-200 pl-2 border-l border-white/15 cursor-pointer"
            >
              Hitung
            </button>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-white/6 border border-white/10">
            {(
              [
                { k: 'auto', l: 'Auto' },
                { k: 'lancar', l: 'Lancar' },
                { k: 'padat', l: 'Padat' },
                { k: 'macet', l: 'Macet' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                onClick={() => setTraffic(opt.k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  traffic === opt.k ? 'bg-white/18 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.l}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Dark-Mode Map */}
      <section className="glass-panel rounded-3xl overflow-hidden relative">
        <div ref={mapContainerRef} className="w-full h-[300px] sm:h-[340px] z-0" />
        {loading && (
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center gap-2 text-sm text-white z-10">
            <Loader2 size={20} className="animate-spin text-sky-400" />
            <span>Menghitung rute & cuaca checkpoint...</span>
          </div>
        )}
        {/* Legend overlay */}
        <div className="absolute top-3 left-3 z-[400] flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/80 border border-white/12 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" />Aman</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" />Gerimis</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />Hujan</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />Badai</span>
        </div>
      </section>

      {error && (
        <div className="glass-subtle rounded-2xl p-4 text-xs text-rose-300 border border-rose-400/20">
          {error}
        </div>
      )}

      {/* Route Summary & Checkpoints */}
      {result && (
        <>
          <section className="glass-panel rounded-3xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Navigation size={14} className="text-sky-400" />
                <strong className="text-white font-mono-num">{result.distanceKm} km</strong>
                <span>•</span>
                <strong className="text-white font-mono-num">{formatDuration(result.adjustedDurationMin)}</strong>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                  result.trafficLevelApplied === 'macet'
                    ? 'bg-rose-500/18 border-rose-400/35 text-rose-200'
                    : result.trafficLevelApplied === 'padat'
                    ? 'bg-amber-500/18 border-amber-400/35 text-amber-200'
                    : 'bg-emerald-500/18 border-emerald-400/35 text-emerald-200'
                }`}
              >
                <TrafficCone size={12} /> {result.trafficLevelApplied}
              </span>
            </div>

            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-100">
              <span className="ai-highlight">{result.summary}</span>
            </p>
            <p className="text-xs text-slate-400">{result.trafficReason}</p>

            <div className="divide-y divide-white/8 pt-2">
              {result.checkpoints.map((cp) => (
                <div key={cp.index} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cp.segmentColor }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">
                        {cp.label}{' '}
                        <span className="text-xs font-normal text-slate-400">• {cp.distanceKm} km</span>
                      </div>
                      <div className="text-xs text-slate-300">{cp.condition}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num">
                    <div className="text-xs font-bold text-white">
                      ETA {cp.etaLabel} • {cp.temp}°C
                    </div>
                    <div className="text-[11px] font-semibold text-sky-300">Hujan {cp.precipProb}%</div>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={handleShareWA}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition active:scale-[0.98] cursor-pointer"
            >
              <MessageCircle size={16} /> Share Info Rute & ETA ke WA
            </button>
          </section>
        </>
      )}

      <LocationPickerModal
        open={pickingFor !== null}
        currentLocation={pickingFor === 'origin' ? origin : destination}
        onClose={() => setPickingFor(null)}
        onSelect={(loc) => {
          if (pickingFor === 'origin') setOrigin(loc);
          else if (pickingFor === 'dest') setDestination(loc);
        }}
      />
    </div>
  );
};
