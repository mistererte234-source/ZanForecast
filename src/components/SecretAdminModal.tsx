import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Battery,
  ChevronDown,
  ChevronUp,
  Delete,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  clearAdminVisitorLogs,
  fetchAdminVisitorLogs,
  VisitorLogEntry,
} from '../lib/telemetry';

interface SecretAdminModalProps {
  open: boolean;
  onClose: () => void;
}

function formatWibTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function timeAgoId(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} mnt lalu`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} jam lalu`;
  return `${Math.floor(hr / 24)} hari lalu`;
}

export const SecretAdminModal: React.FC<SecretAdminModalProps> = ({ open, onClose }) => {
  const [pin, setPin] = useState('');
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<VisitorLogEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'gps' | 'mobile'>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadLogs = useCallback(async (targetPin: string) => {
    setLoading(true);
    setPinError(null);
    try {
      const list = await fetchAdminVisitorLogs(targetPin);
      setLogs(list);
      setUnlockedPin(targetPin);
    } catch (e: any) {
      setPinError(e?.message || 'PIN salah bro!');
      setPin('');
    } finally {
      setLoading(false);
    }
  }, []);

  // Reset when modal closes
  useEffect(() => {
    if (!open) {
      setPin('');
      setPinError(null);
      setConfirmClear(false);
    }
  }, [open]);

  // Auto-submit when 4 digits entered
  useEffect(() => {
    if (open && !unlockedPin && pin.length === 4 && !loading) {
      loadLogs(pin);
    }
  }, [pin, open, unlockedPin, loading, loadLogs]);

  // Support physical keyboard typing for PIN!
  useEffect(() => {
    if (!open || unlockedPin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        setPinError(null);
        setPin((prev) => (prev.length < 4 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, unlockedPin, onClose]);

  const stats = useMemo(() => {
    const uniqueIps = new Set(logs.map((l) => l.ip)).size;
    const withGps = logs.filter((l) => l.gpsLat !== null && l.gpsLon !== null).length;
    const active15m = logs.filter(
      (l) => Date.now() - new Date(l.lastSeenAt).getTime() <= 15 * 60 * 1000
    ).length;
    return { total: logs.length, uniqueIps, withGps, active15m };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (filter === 'gps' && (l.gpsLat === null || l.gpsLon === null)) return false;
      if (filter === 'mobile' && l.deviceType !== 'Mobile' && l.deviceType !== 'Tablet') return false;
      if (!q) return true;
      const hay = [
        l.ip,
        l.ipCity,
        l.isp,
        l.os,
        l.browser,
        l.deviceModel,
        l.viewLocation,
        l.gpsArea,
        l.lastEvent,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [logs, filter, search]);

  if (!open) return null;

  const handleDigit = (d: string) => {
    if (pin.length >= 4 || loading) return;
    setPinError(null);
    setPin((p) => p + d);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zanforecast-visitors-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearAll = async () => {
    if (!unlockedPin) return;
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    setLoading(true);
    try {
      await clearAdminVisitorLogs(unlockedPin);
      setLogs([]);
      setConfirmClear(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-lg animate-fade-up"
      onClick={onClose}
    >
      {!unlockedPin ? (
        /* STEP 1: iOS Glass PIN Pad */
        <div
          className="glass-panel w-full sm:max-w-xs rounded-t-3xl sm:rounded-3xl p-6 text-center relative"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onClose}
            className="absolute right-4 top-4 w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X size={16} />
          </button>

          <div className="w-12 h-12 rounded-2xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center mx-auto mb-3 text-sky-300">
            {loading ? <Loader2 size={22} className="animate-spin" /> : <Lock size={22} />}
          </div>
          <h2 className="text-base font-extrabold text-white tracking-tight">Zandev Vault</h2>
          <p className="text-xs text-slate-400 mt-0.5">Masukkan kode PIN akses rahasia</p>

          {/* 4 PIN Dots */}
          <div className="flex items-center justify-center gap-3.5 my-5">
            {[0, 1, 2, 3].map((i) => {
              const filled = i < pin.length;
              return (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                    filled
                      ? 'bg-sky-400 scale-110 shadow-[0_0_12px_rgba(56,189,248,0.8)]'
                      : 'bg-white/15 border border-white/25'
                  }`}
                />
              );
            })}
          </div>

          {pinError && (
            <div className="text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-400/25 rounded-xl py-1.5 px-3 mb-4">
              {pinError}
            </div>
          )}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5 max-w-[230px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
              <button
                key={n}
                onClick={() => handleDigit(n)}
                className="h-13 rounded-2xl bg-white/7 hover:bg-white/16 active:scale-95 border border-white/10 text-lg font-bold font-mono-num text-white transition cursor-pointer"
              >
                {n}
              </button>
            ))}
            <div />
            <button
              onClick={() => handleDigit('0')}
              className="h-13 rounded-2xl bg-white/7 hover:bg-white/16 active:scale-95 border border-white/10 text-lg font-bold font-mono-num text-white transition cursor-pointer"
            >
              0
            </button>
            <button
              onClick={() => setPin((p) => p.slice(0, -1))}
              className="h-13 rounded-2xl bg-white/5 hover:bg-white/14 active:scale-95 border border-white/8 flex items-center justify-center text-slate-300 transition cursor-pointer"
              aria-label="Hapus"
            >
              <Delete size={18} />
            </button>
          </div>
        </div>
      ) : (
        /* STEP 2: Unlocked Visitor Telemetry Dashboard */
        <div
          className="glass-panel w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 max-h-[90vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center text-emerald-300">
                <ShieldCheck size={18} />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                  Visitor & GPS Telemetry
                </h2>
                <p className="text-[11px] text-slate-400">
                  Log koneksi real-time, Device, IP/ISP & koordinat GPS
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => loadLogs(unlockedPin)}
                disabled={loading}
                className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 flex items-center justify-center text-slate-200 transition cursor-pointer"
                title="Refresh"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin text-sky-300' : ''} />
              </button>
              <button
                onClick={handleExportJson}
                className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 flex items-center justify-center text-slate-200 transition cursor-pointer"
                title="Download JSON"
              >
                <Download size={14} />
              </button>
              <button
                onClick={handleClearAll}
                className={`px-2.5 h-8 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  confirmClear
                    ? 'bg-rose-500 text-white'
                    : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/25'
                }`}
                title="Hapus semua history"
              >
                <Trash2 size={13} />
                {confirmClear && <span>Yakin?</span>}
              </button>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 flex items-center justify-center text-slate-300 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-4 gap-2 mb-3.5">
            <div className="glass-subtle rounded-2xl p-2.5 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Sesi</div>
              <div className="text-lg font-extrabold font-mono-num text-white">{stats.total}</div>
            </div>
            <div className="glass-subtle rounded-2xl p-2.5 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Unique IP</div>
              <div className="text-lg font-extrabold font-mono-num text-sky-300">{stats.uniqueIps}</div>
            </div>
            <div className="glass-subtle rounded-2xl p-2.5 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Ada GPS</div>
              <div className="text-lg font-extrabold font-mono-num text-emerald-300">{stats.withGps}</div>
            </div>
            <div className="glass-subtle rounded-2xl p-2.5 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-semibold">Aktif 15m</div>
              <div className="text-lg font-extrabold font-mono-num text-amber-300">{stats.active15m}</div>
            </div>
          </div>

          {/* Filter + Search */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="inline-flex p-1 rounded-xl bg-white/6 border border-white/10">
              {(
                [
                  { k: 'all', l: 'Semua' },
                  { k: 'gps', l: 'GPS Akurat' },
                  { k: 'mobile', l: 'HP / Mobile' },
                ] as const
              ).map((f) => (
                <button
                  key={f.k}
                  onClick={() => setFilter(f.k)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    filter === f.k ? 'bg-white/18 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.l}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[160px]">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari IP, ISP, device, kota..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/6 border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400/50"
              />
            </div>
          </div>

          {/* Visitor Cards List */}
          <div className="overflow-y-auto flex-1 space-y-2.5 pr-1">
            {filteredLogs.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-400">
                Belum ada log pengunjung yang cocok bro.
              </div>
            ) : (
              filteredLogs.map((item) => {
                const hasGps = item.gpsLat !== null && item.gpsLon !== null;
                const expanded = expandedId === item.id;
                const isMobile = item.deviceType === 'Mobile' || item.deviceType === 'Tablet';
                const mapLat = hasGps ? item.gpsLat : item.ipLat ?? item.viewLat;
                const mapLon = hasGps ? item.gpsLon : item.ipLon ?? item.viewLon;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-2.5 hover:bg-white/7 transition"
                  >
                    {/* Top Row: Device + Time */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isMobile
                              ? 'bg-sky-500/18 text-sky-300 border border-sky-400/30'
                              : 'bg-indigo-500/18 text-indigo-300 border border-indigo-400/30'
                          }`}
                        >
                          {isMobile ? <Smartphone size={15} /> : <Laptop size={15} />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs sm:text-sm font-bold text-white truncate">
                              {item.deviceModel}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                              {item.os} • {item.browser}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className="font-mono-num text-sky-300 font-semibold">{item.ip}</span>
                            <span>•</span>
                            <span>{item.ipCity}</span>
                            {item.isp && item.isp !== 'Unknown ISP' && (
                              <>
                                <span>•</span>
                                <span className="text-slate-300">{item.isp}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-bold text-emerald-300">
                          {timeAgoId(item.lastSeenAt)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          {formatWibTime(item.lastSeenAt)}
                        </div>
                      </div>
                    </div>

                    {/* Middle Row: GPS / Location + Quick Map Link */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        {hasGps ? (
                          <div className="flex items-center gap-1.5 text-emerald-300 font-semibold flex-wrap">
                            <MapPin size={13} className="shrink-0" />
                            <span className="font-mono-num">
                              GPS: {item.gpsLat}, {item.gpsLon}
                            </span>
                            {item.gpsAccuracy && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-mono-num">
                                ±{item.gpsAccuracy}m
                              </span>
                            )}
                            {item.gpsArea && (
                              <span className="text-slate-200 font-normal truncate">({item.gpsArea})</span>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-slate-300 flex-wrap">
                            <Globe size={13} className="text-amber-300 shrink-0" />
                            <span>
                              Cek Cuaca: <strong className="text-white">{item.viewLocation || '-'}</strong>
                            </span>
                            {item.ipLat && item.ipLon && (
                              <span className="text-[11px] text-slate-400 font-mono-num">
                                (IP Geo: {item.ipLat}, {item.ipLon})
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-2.5 text-[11px] text-slate-400 flex-wrap">
                          <span>Aksi: <strong className="text-slate-200">{item.lastEvent}</strong></span>
                          {item.screen && <span>• Layar {item.screen}</span>}
                          {item.connection && (
                            <span className="inline-flex items-center gap-1">
                              • <Wifi size={10} /> {item.connection}
                            </span>
                          )}
                          {item.battery && (
                            <span className="inline-flex items-center gap-1">
                              • <Battery size={10} /> {item.battery}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {mapLat !== null && mapLon !== null && (
                          <a
                            href={`https://www.google.com/maps?q=${mapLat},${mapLon}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                              hasGps
                                ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/35 text-emerald-200'
                                : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/30 text-sky-200'
                            }`}
                          >
                            <span>{hasGps ? 'Peta GPS' : 'Peta Area'}</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                        <button
                          onClick={() => setExpandedId(expanded ? null : item.id)}
                          className="w-7 h-7 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
                          title="Detail lengkap"
                        >
                          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Detail Drawer */}
                    {expanded && (
                      <div className="pt-2.5 border-t border-white/8 text-[11px] text-slate-300 space-y-1.5 font-mono-num">
                        <div>First Seen: {formatWibTime(item.firstSeenAt)} WIB</div>
                        <div>Timezone: {item.timezone || '-'} • Lang: {item.language || '-'}</div>
                        <div>Referrer: {item.referrer || 'Direct'}</div>
                        <div className="break-all text-slate-400">UA: {item.userAgent}</div>
                        {Array.isArray(item.actions) && item.actions.length > 0 && (
                          <div className="pt-1">
                            <div className="text-slate-400 font-sans font-semibold mb-1">Riwayat Aktivitas:</div>
                            <ul className="space-y-0.5 text-slate-200">
                              {item.actions.map((act, idx) => (
                                <li key={idx}>• {act}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
