import { MODE_META } from './meta';
import type { TravelMode } from './types';

export interface LatLng {
  lat: number;
  lng: number;
}

const CACHE_KEY = 'tripsplit:geocode:v1';

function readCache(): Record<string, LatLng | null> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeCache(key: string, v: LatLng | null) {
  try {
    const c = readCache();
    c[key] = v;
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* storage unavailable — fine */
  }
}

// Nominatim's usage policy allows at most 1 request per second, so all lookups go through one queue.
let queue: Promise<unknown> = Promise.resolve();
let lastAt = 0;
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastAt + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

/**
 * Look up a place name with OpenStreetMap Nominatim. Never throws: returns null on any failure
 * (offline, rate-limited, timeout, not found), so the route keeps working without coordinates.
 */
export async function geocode(name: string): Promise<LatLng | null> {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  const cache = readCache();
  if (key in cache && cache[key]) return cache[key];
  try {
    return await enqueue(async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(name.trim())}`,
          { signal: ctrl.signal, headers: { Accept: 'application/json' } },
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { lat: string; lon: string }[];
        const hit = json[0] ? { lat: Number(json[0].lat), lng: Number(json[0].lon) } : null;
        if (hit && Number.isFinite(hit.lat) && Number.isFinite(hit.lng)) {
          writeCache(key, hit);
          return hit;
        }
        writeCache(key, null);
        return null;
      } finally {
        clearTimeout(timer);
      }
    });
  } catch {
    return null;
  }
}

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Roads and rails wind; planes fly straight. */
export const ROAD_FACTOR = 1.25;
export const FLIGHT_OVERHEAD_H = 2;

export interface LegEstimate {
  km: number;
  hours: number;
}

/** Deterministic distance/time estimate for a journey between two coordinates by a given mode. */
type MaybeCoords = { lat?: number | null; lng?: number | null } | null | undefined;

export function estimateLeg(a: MaybeCoords, b: MaybeCoords, mode: TravelMode): LegEstimate | null {
  if (a?.lat == null || a?.lng == null || b?.lat == null || b?.lng == null) return null;
  const straight = haversineKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
  const km = mode === 'flight' ? straight : straight * ROAD_FACTOR;
  const hours = km / MODE_META[mode].kmh + (mode === 'flight' ? FLIGHT_OVERHEAD_H : 0);
  return { km, hours };
}

export function fmtKm(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString('en-IN')} km`;
}
