import { WeatherLocation } from '../types/weather';

export interface VisitorLogEntry {
  id: string;
  sessionId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  ip: string;
  ipCity: string;
  isp: string;
  country: string;
  ipLat: number | null;
  ipLon: number | null;
  os: string;
  browser: string;
  deviceModel: string;
  deviceType: string;
  userAgent: string;
  screen: string;
  language: string;
  timezone: string;
  referrer: string;
  connection: string;
  battery: string;
  viewLocation: string;
  viewLat: number | null;
  viewLon: number | null;
  gpsLat: number | null;
  gpsLon: number | null;
  gpsAccuracy: number | null;
  gpsArea: string;
  gpsUpdatedAt: string | null;
  lastEvent: string;
  actions: string[];
}

function getSessionId(): string {
  const key = 'zanfor_sid';
  let sid = sessionStorage.getItem(key);
  if (!sid) {
    sid = `zf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(key, sid);
  }
  return sid;
}

async function getExtraDeviceHints(): Promise<{
  platformModel?: string;
  connection?: string;
  battery?: string;
}> {
  const out: { platformModel?: string; connection?: string; battery?: string } = {};

  try {
    const navAny = navigator as any;
    if (navAny.connection) {
      const c = navAny.connection;
      const parts = [c.effectiveType?.toUpperCase(), c.downlink ? `${c.downlink}Mbps` : ''].filter(Boolean);
      if (parts.length) out.connection = parts.join(' • ');
    }
    if (navAny.getBattery) {
      const bat = await navAny.getBattery();
      if (bat && typeof bat.level === 'number') {
        out.battery = `${Math.round(bat.level * 100)}%${bat.charging ? ' ⚡' : ''}`;
      }
    }
    if (navAny.userAgentData?.getHighEntropyValues) {
      const hi = await navAny.userAgentData.getHighEntropyValues(['model', 'platformVersion']);
      if (hi?.model) out.platformModel = hi.model;
    }
  } catch {
    // ignore optional hints
  }

  return out;
}

export async function trackTelemetry(params: {
  event: string;
  viewLocation?: WeatherLocation;
  gps?: { lat: number; lon: number; accuracy?: number; area?: string };
}): Promise<void> {
  try {
    const hints = await getExtraDeviceHints();
    const payload: Record<string, any> = {
      sessionId: getSessionId(),
      event: params.event,
      screen: `${window.screen.width}x${window.screen.height} @${window.devicePixelRatio || 1}x`,
      language: navigator.language || '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      referrer: document.referrer || 'Direct',
      ...hints,
    };

    if (params.viewLocation) {
      payload.viewLocation = params.viewLocation.name;
      payload.viewLat = params.viewLocation.lat;
      payload.viewLon = params.viewLocation.lon;
    }

    if (params.gps) {
      payload.gpsLat = params.gps.lat;
      payload.gpsLon = params.gps.lon;
      payload.gpsAccuracy = params.gps.accuracy;
      payload.gpsArea = params.gps.area || '';
    }

    await fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // silent fail so UX is never disrupted
  }
}

/**
 * If the user has ALREADY granted browser geolocation permission to this origin,
 * attach silent high-accuracy GPS coordinates on visit without triggering any popup!
 */
export async function checkGrantedGpsAndTrack(viewLocation: WeatherLocation): Promise<void> {
  try {
    if (navigator.permissions && navigator.geolocation) {
      const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (status.state === 'granted') {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            trackTelemetry({
              event: 'GPS Aktif (Auto)',
              viewLocation,
              gps: {
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              },
            });
          },
          () => {},
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
        );
      }
    }
  } catch {
    // ignore
  }
}

export async function fetchAdminVisitorLogs(pin: string): Promise<VisitorLogEntry[]> {
  const res = await fetch('/api/admin/logs', {
    headers: { 'x-admin-pin': pin },
  });
  if (res.status === 401) {
    throw new Error('PIN salah bro!');
  }
  if (!res.ok) {
    throw new Error('Gagal ngambil log dari server.');
  }
  const data = await res.json();
  return Array.isArray(data.logs) ? data.logs : [];
}

export async function clearAdminVisitorLogs(pin: string): Promise<void> {
  const res = await fetch('/api/admin/logs', {
    method: 'DELETE',
    headers: { 'x-admin-pin': pin },
  });
  if (!res.ok) {
    throw new Error('Gagal menghapus history.');
  }
}
