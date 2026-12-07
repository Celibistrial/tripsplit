import L from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { MODE_META, legMode } from '../lib/meta';
import type { Leg, Stop, TravelMode } from '../lib/types';

interface Props {
  stops: Stop[];
  legs: Record<string, Leg>;
  className?: string;
}

type Located = Stop & { lat: number; lng: number };

function numberIcon(n: number, kind: 'origin' | 'dest' | 'mid') {
  const bg = kind === 'dest' ? 'var(--brand)' : kind === 'origin' ? 'var(--ink)' : 'var(--surface)';
  const fg = kind === 'dest' ? 'var(--brand-ink)' : kind === 'origin' ? 'var(--bg)' : 'var(--ink)';
  return L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:999px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font:800 15px/1 Archivo,sans-serif;font-stretch:74%;border:2px solid var(--ink);box-shadow:0 2px 0 rgba(0,0,0,.18)">${n}</div>`,
  });
}

/** follows the light/dark toggle so the map tiles match the theme */
function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 10);
    else map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 11 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export default function RouteMap({ stops, legs, className }: Props) {
  const located = useMemo(
    () => stops.map((s, i) => ({ s, i })).filter((x): x is { s: Located; i: number } => x.s.lat != null && x.s.lng != null),
    [stops],
  );
  const points = located.map(({ s }) => [s.lat, s.lng] as [number, number]);
  const dark = useIsDark();

  // Segments only between consecutive stops that both have coordinates.
  const segments = useMemo(() => {
    const out: { key: string; from: Located; to: Located; mode: TravelMode }[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
      out.push({ key: `${a.id}__${b.id}`, from: a as Located, to: b as Located, mode: legMode(legs, a, b) ?? 'car' });
    }
    return out;
  }, [stops, legs]);

  return (
    <MapContainer
      center={points[0] ?? [22.5, 79]}
      zoom={points.length ? 6 : 4}
      scrollWheelZoom={false}
      className={className}
      style={{ height: '100%', width: '100%' }}
      attributionControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      {/* ink casing under each coloured leg keeps the route readable on any tile */}
      {segments.map((seg) => (
        <Polyline
          key={`${seg.key}-case`}
          positions={[[seg.from.lat, seg.from.lng], [seg.to.lat, seg.to.lng]]}
          pathOptions={{ color: dark ? '#111110' : '#17181c', weight: 7, opacity: dark ? 0.9 : 0.85, lineCap: 'round', interactive: false }}
        />
      ))}
      {segments.map((seg) => (
        <Polyline
          key={seg.key}
          positions={[[seg.from.lat, seg.from.lng], [seg.to.lat, seg.to.lng]]}
          pathOptions={{
            color: MODE_META[seg.mode].color,
            weight: 4,
            opacity: 1,
            dashArray: seg.mode === 'flight' ? '8 10' : seg.mode === 'walk' ? '2 8' : undefined,
            lineCap: 'round',
          }}
        >
          <Tooltip sticky>{seg.from.name} → {seg.to.name} · {MODE_META[seg.mode].label}</Tooltip>
        </Polyline>
      ))}
      {located.map(({ s, i }) => (
        <Marker key={s.id} position={[s.lat, s.lng]} icon={numberIcon(i + 1, i === 0 ? 'origin' : i === stops.length - 1 ? 'dest' : 'mid')}>
          <Tooltip direction="top" offset={[0, -12]}>{s.name}</Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
