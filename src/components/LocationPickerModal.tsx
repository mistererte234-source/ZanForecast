import React, { useEffect, useState } from 'react';
import { Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import { WeatherLocation } from '../types/weather';
import { QUICK_LOCATIONS, reverseGeocode, searchLocations } from '../lib/weatherApi';
import { trackTelemetry } from '../lib/telemetry';

interface LocationPickerModalProps {
  open: boolean;
  currentLocation: WeatherLocation;
  onClose: () => void;
  onSelect: (loc: WeatherLocation) => void;
}

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  open,
  currentLocation,
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setGpsError(null);
      return;
    }
    const timer = setTimeout(async () => {
      if (query.trim().length < 2) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const list = await searchLocations(query);
        setResults(list);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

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
            event: 'Pakai GPS',
            viewLocation: loc,
            gps: {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              area: loc.areaDetail,
            },
          });
          onSelect(loc);
          onClose();
        } catch {
          setGpsError('Gagal mengenali nama daerah.');
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsError('Izin lokasi ditolak. Coba cari manual aja bro.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-md animate-fade-up"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Pilih Lokasi</h2>
            <p className="text-xs text-slate-400">Cari kelurahan, kecamatan, atau kota</p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 transition active:scale-95 cursor-pointer"
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search input */}
        <div className="relative mb-3">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Contoh: Wonorejo Surabaya, Kemang..."
            className="w-full pl-10 pr-10 py-3 rounded-2xl bg-white/7 border border-white/12 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400/60 focus:bg-white/10 transition"
          />
          {loading && (
            <Loader2 size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sky-400 animate-spin" />
          )}
        </div>

        {/* GPS Button */}
        <button
          onClick={handleUseGps}
          disabled={gpsLoading}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 text-sky-200 text-sm font-semibold transition active:scale-[0.98] mb-3 cursor-pointer"
        >
          {gpsLoading ? <Loader2 size={16} className="animate-spin" /> : <Navigation size={15} />}
          {gpsLoading ? 'Mendeteksi lokasimu...' : 'Pakai Lokasi Gw Saat Ini (GPS)'}
        </button>

        {gpsError && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/20 rounded-xl px-3 py-2 mb-3">
            {gpsError}
          </p>
        )}

        {/* List */}
        <div className="overflow-y-auto space-y-1.5 pr-1">
          {query.trim().length >= 2 ? (
            results.length > 0 ? (
              results.map((loc, idx) => (
                <button
                  key={`${loc.lat}-${loc.lon}-${idx}`}
                  onClick={() => {
                    onSelect(loc);
                    onClose();
                  }}
                  className="w-full text-left flex items-start gap-3 p-3 rounded-2xl hover:bg-white/10 transition active:scale-[0.99] cursor-pointer"
                >
                  <MapPin size={16} className="text-sky-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{loc.name}</div>
                    <div className="text-xs text-slate-400 truncate">{loc.areaDetail}</div>
                  </div>
                </button>
              ))
            ) : !loading ? (
              <div className="text-center py-8 text-sm text-slate-400">
                Lokasi nggak ketemu bro. Coba ketik nama kota atau kecamatan.
              </div>
            ) : null
          ) : (
            <>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1 pt-1 pb-1">
                Area Populer
              </div>
              {QUICK_LOCATIONS.map((loc) => {
                const isActive =
                  Math.abs(loc.lat - currentLocation.lat) < 0.01 &&
                  Math.abs(loc.lon - currentLocation.lon) < 0.01;
                return (
                  <button
                    key={loc.name}
                    onClick={() => {
                      onSelect(loc);
                      onClose();
                    }}
                    className={`w-full text-left flex items-start gap-3 p-3 rounded-2xl border transition active:scale-[0.99] cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/15 border-sky-400/35'
                        : 'bg-white/3 border-transparent hover:bg-white/8'
                    }`}
                  >
                    <MapPin
                      size={16}
                      className={`mt-0.5 shrink-0 ${isActive ? 'text-sky-300' : 'text-slate-400'}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">{loc.name}</div>
                      <div className="text-xs text-slate-400 truncate">{loc.areaDetail}</div>
                    </div>
                    {isActive && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 bg-sky-400/15 px-2 py-0.5 rounded-full">
                        Aktif
                      </span>
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
