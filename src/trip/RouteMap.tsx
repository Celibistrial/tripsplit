import L from 'leaflet';
import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { MODE_META } from '../lib/meta';
import type { Leg, Stop, TravelMode } from '../lib/types';

interface Props {
  stops: Stop[];
  legs: Record<string, Leg>;
  className?: string;
}

type Located = Stop & { lat: number; lng: number };

function numberIcon(n: number, kind: 'origin' | 'dest' | 'mid') {
  const bg = kind === 'origin' ? 'var(--sea)' : kind === 'dest' ? 'var(--brand)' : 'var(--ink)';
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:999px;background:${bg};color:var(--bg);display:flex;align-items:center;justify-content:center;font:700 12px/1 Inter,sans-serif;border:2px solid var(--surface);box-shadow:0 2px 6px rgba(0,0,0,.3)">${n}</div>`,
  });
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

  // Segments only between consecutive stops that both have coordinates.
  const segments = useMemo(() => {
    const out: { key: string; from: Located; to: Located; mode: TravelMode }[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
      out.push({ key: `${a.id}__${b.id}`, from: a as Located, to: b as Located, mode: legs[`${a.id}__${b.id}`]?.mode ?? 'car' });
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
      {segments.map((seg) => (
        <Polyline
          key={seg.key}
          positions={[[seg.from.lat, seg.from.lng], [seg.to.lat, seg.to.lng]]}
          pathOptions={{
            color: MODE_META[seg.mode].color,
            weight: 4,
            opacity: 0.9,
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
