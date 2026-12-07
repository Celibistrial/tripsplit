import { Bed, Bike, Bus, Car, Footprints, Plane, ShoppingBag, Sparkles, TrainFront, UtensilsCrossed, CarTaxiFront, Shapes } from 'lucide-react';
import type { Category, TravelMode } from './types';

export const MODE_META: Record<TravelMode, { label: string; Icon: typeof Car; kmh: number; color: string }> = {
  car: { label: 'Car / Cab', Icon: Car, kmh: 55, color: '#e0522d' },
  bus: { label: 'Bus', Icon: Bus, kmh: 45, color: '#8e5bd8' },
  train: { label: 'Train', Icon: TrainFront, kmh: 60, color: '#00938c' },
  flight: { label: 'Flight', Icon: Plane, kmh: 600, color: '#2f7fd6' },
  bike: { label: 'Bike / 2-wheeler', Icon: Bike, kmh: 35, color: '#c98a00' },
  walk: { label: 'Walking', Icon: Footprints, kmh: 4.5, color: '#2e9e63' },
};

export const CATEGORY_META: Record<Category, { label: string; Icon: typeof Car; color: string }> = {
  stay: { label: 'Stay', Icon: Bed, color: '#6a5fe0' },
  food: { label: 'Food', Icon: UtensilsCrossed, color: '#e0522d' },
  transport: { label: 'Transport', Icon: CarTaxiFront, color: '#00938c' },
  activities: { label: 'Activities', Icon: Sparkles, color: '#b98200' },
  shopping: { label: 'Shopping', Icon: ShoppingBag, color: '#d6409f' },
  other: { label: 'Other', Icon: Shapes, color: '#5e6168' },
};

/**
 * Three-letter ticket code for a place, like an airport code: "Delhi" → DEL, "New Delhi" → NDE,
 * "Mount Abu Road" → MAR. Purely decorative; the full name is always shown next to it.
 */
export function stopCode(name: string): string {
  const words = name.normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '···';
  let code: string;
  if (words.length >= 3) code = words.slice(0, 3).map((w) => [...w][0]).join('');
  else if (words.length === 2) code = [...words[0]][0] + [...words[1]].slice(0, 2).join('');
  else code = [...words[0]].slice(0, 3).join('');
  return code.toUpperCase();
}

/** Formats a day as it is printed on a ticket: "03 DEC" */
export function fmtTicketDate(t: number, year = false): string {
  const d = new Date(t);
  const s = `${String(d.getDate()).padStart(2, '0')} ${d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase().replace('.', '')}`;
  return year ? `${s} ${d.getFullYear()}` : s;
}

/* ---------- dates ---------- */
const pad = (n: number) => String(n).padStart(2, '0');

/** ms → value for <input type="datetime-local"> in local time */
export function toLocalInput(t: number | null | undefined): string {
  if (t == null) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function toDateInput(t: number | null | undefined): string {
  return toLocalInput(t).slice(0, 10);
}
export function fromLocalInput(s: string): number | null {
  if (!s) return null;
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
}
/** 'YYYY-MM-DD' → local midnight */
export function fromDateInput(s: string): number | null {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function fmtDate(t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(t).toLocaleDateString('en-IN', opts);
}
export function fmtDateTime(t: number) {
  return new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
export function fmtTime(t: number) {
  return new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** "Day 3" relative to the trip start (calendar days, local time) */
export function tripDay(t: number, start: number): number {
  const a = new Date(start); a.setHours(0, 0, 0, 0);
  const b = new Date(t); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
}

/** "Day 3", or "Before the trip" for pre-bookings dated before day 1 */
export function dayLabel(t: number, start: number): string {
  const d = tripDay(t, start);
  return d < 1 ? 'Before the trip' : `Day ${d}`;
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function timeAgo(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return fmtDate(t);
}

export function fmtDuration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (h >= 48) return `${Math.round(hours / 24)} days`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Mode of the journey a→b: falls back to b→a, ignores unknown values so bad data can never crash the UI. */
export function legMode(legs: Record<string, { mode?: string } | undefined>, a: { id: string }, b: { id: string }): TravelMode | undefined {
  const m = (legs[`${a.id}__${b.id}`] ?? legs[`${b.id}__${a.id}`])?.mode;
  return m && m in MODE_META ? (m as TravelMode) : undefined;
}
