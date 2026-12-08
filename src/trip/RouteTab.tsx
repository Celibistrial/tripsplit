import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown, ArrowUp, CalendarClock, ChevronDown, Clock, Flag, GripVertical, LocateFixed, Map as MapIcon, MapPin, Pencil,
  Plus, Route as RouteIcon, StickyNote, Trash2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Badge, Button, Card, cx, EmptyState, ErrorBox, errorMessage, Field, IconButton, Input, Sheet, Spinner, Textarea, useToast } from '../components/ui';
import { addStop, deleteStop, moveStop, setLegMode, updateStop, updateTrip, newId, quick } from '../lib/db';
import { estimateLeg, fmtKm, geocode } from '../lib/geo';
import { fmtDateTime, fmtDuration, fromLocalInput, MODE_META, toLocalInput, tripDay, legMode } from '../lib/meta';
import { TRAVEL_MODES, type Stop, type TravelMode } from '../lib/types';
import { useTripCtx } from './context';

const RouteMap = lazy(() => import('./RouteMap'));


function orderBetween(prev: Stop | undefined, next: Stop | undefined): number {
  if (prev && next) return (prev.order + next.order) / 2;
  if (prev) return prev.order + 1000;
  if (next) return next.order - 1000;
  return 1000;
}

function stayHoursOf(s: Stop): number | null {
  if (s.arrival != null && s.departure != null && s.departure > s.arrival) return (s.departure - s.arrival) / 3600000;
  return s.stayHours ?? null;
}

type SheetState =
  | { mode: 'closed' }
  | { mode: 'add'; prev?: Stop; next?: Stop }
  | { mode: 'edit'; stop: Stop };

export default function RouteTab() {
  const ctx = useTripCtx();
  const { trip, legs } = ctx;
  const toast = useToast();
  const late = (e: unknown) => toast(errorMessage(e), 'bad');
  const [sheet, setSheet] = useState<SheetState>({ mode: 'closed' });
  const [showMap, setShowMap] = useState(false);
  const [locating, setLocating] = useState(false);
  // optimistic order overrides until the live snapshot confirms the move
  const [pendingOrder, setPendingOrder] = useState<Record<string, number>>({});

  useEffect(() => {
    setPendingOrder((p) => {
      const next = { ...p };
      let changed = false;
      for (const s of ctx.stops) {
        if (s.id in next && s.order === next[s.id]) { delete next[s.id]; changed = true; }
      }
      return changed ? next : p;
    });
  }, [ctx.stops]);

  const stops = useMemo(
    () => ctx.stops
      .map((s) => (s.id in pendingOrder ? { ...s, order: pendingOrder[s.id] } : s))
      .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)),
    [ctx.stops, pendingOrder],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // a journey keeps its mode even if the two stops were later swapped (B→A reuses A→B)
  const modeOf = (a?: Stop, b?: Stop): TravelMode | undefined => (a && b ? legMode(legs, a, b) : undefined);

  /** Keep the trip's origin/destination labels in step with the route ends. */
  const syncEnds = async (list: Stop[]) => {
    if (list.length === 0) return;
    const origin = list[0].name, destination = list[list.length - 1].name;
    if (origin !== trip.origin || destination !== trip.destination) {
      await updateTrip(trip.id, { origin, destination }).catch(() => {});
    }
  };

  /** Geocode in the background — the route works with or without coordinates. */
  const locateInBackground = (id: string, name: string) => {
    geocode(name).then((c) => {
      if (c) updateStop(trip.id, id, { lat: c.lat, lng: c.lng }).catch(() => {});
    });
  };

  // A new trip's origin and destination arrive without coordinates; put them on the map once, quietly.
  useEffect(() => {
    if (!stops.length) return;
    const missing = stops.filter((s) => s.lat == null || s.lng == null);
    if (!missing.length) return;
    const key = `tripsplit:located:${trip.id}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* storage blocked: still try once per mount */ }
    missing.forEach((s) => locateInBackground(s.id, s.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, stops.length]);

  const moveTo = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= stops.length) return;
    const list = arrayMove(stops, from, to);
    const s = list[to];
    const newOrder = orderBetween(list[to - 1], list[to + 1]);
    // Carry travel modes through the move: the gap it leaves keeps the mode it had, and the two
    // new journeys inherit the mode of the journey the stop was dropped into.
    const pOld = stops[from - 1], nOld = stops[from + 1], pNew = list[to - 1], nNew = list[to + 1];
    const into = modeOf(pNew, nNew);
    const newLegs: { from: Stop; to: Stop; mode: TravelMode }[] = [];
    const want = (a: Stop | undefined, b: Stop | undefined, mode: TravelMode | undefined) => {
      if (a && b && mode && !modeOf(a, b)) newLegs.push({ from: a, to: b, mode });
    };
    want(pOld, nOld, modeOf(pOld, s) ?? modeOf(s, nOld));
    want(pNew, s, into ?? modeOf(pOld, s));
    want(s, nNew, into ?? modeOf(s, nOld));
    setPendingOrder((p) => ({ ...p, [s.id]: newOrder }));
    try {
      await quick(moveStop(trip.id, s, newOrder, newLegs), late);
      await syncEnds(list.map((x) => (x.id === s.id ? { ...x, order: newOrder } : x)));
    } catch (e) {
      setPendingOrder((p) => { const n = { ...p }; delete n[s.id]; return n; });
      toast(errorMessage(e), 'bad');
    }
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = stops.findIndex((s) => s.id === e.active.id);
    const to = stops.findIndex((s) => s.id === e.over!.id);
    if (from >= 0 && to >= 0) void moveTo(from, to);
  };

  const onDelete = async (i: number) => {
    const s = stops[i];
    if (stops.length <= 2) { toast('A route needs at least an origin and a destination', 'bad'); return; }
    if (!confirm(`Remove ${s.name} from the route?`)) return;
    try {
      await quick(deleteStop(trip.id, s, stops[i - 1], stops[i + 1], modeOf(stops[i - 1], s)), late);
      await syncEnds(stops.filter((x) => x.id !== s.id));
      toast(`Removed ${s.name}`);
    } catch (e) {
      toast(errorMessage(e), 'bad');
    }
  };

  const setMode = async (a: Stop, b: Stop, mode: TravelMode) => {
    try {
      await quick(setLegMode(trip.id, a, b, mode), late);
    } catch (e) {
      toast(errorMessage(e), 'bad');
    }
  };

  const locateAll = async () => {
    const missing = stops.filter((s) => s.lat == null || s.lng == null);
    if (!missing.length) { toast('All stops are already on the map'); return; }
    setLocating(true);
    let found = 0;
    for (const s of missing) {
      const c = await geocode(s.name);
      if (c) {
        found++;
        await updateStop(trip.id, s.id, { lat: c.lat, lng: c.lng }).catch(() => {});
      }
    }
    setLocating(false);
    toast(found === missing.length ? `Located ${found} stop${found === 1 ? '' : 's'}` : `Located ${found} of ${missing.length}. Try more specific names for the rest.`, found ? 'good' : 'bad');
  };

  /* ---------- totals ---------- */
  const totals = useMemo(() => {
    let km = 0, hours = 0, estimated = 0;
    const mix: Partial<Record<TravelMode, number>> = {};
    for (let i = 0; i < stops.length - 1; i++) {
      const mode = legMode(legs, stops[i], stops[i + 1]) ?? 'car';
      mix[mode] = (mix[mode] ?? 0) + 1;
      const est = estimateLeg(stops[i], stops[i + 1], mode);
      if (est) { km += est.km; hours += est.hours; estimated++; }
    }
    return { km, hours, estimated, mix, legs: Math.max(0, stops.length - 1) };
  }, [stops, legs]);

  const located = stops.filter((s) => s.lat != null && s.lng != null).length;

  // where the group is on the rail right now, going by the stop times (display only)
  const now = Date.now();
  const hereId = [...stops].reverse().find((s) => s.arrival != null && s.arrival <= now && (s.departure == null || s.departure > now))?.id;
  const legState = (i: number): 'done' | 'moving' | undefined => {
    const a = stops[i], b = stops[i + 1];
    if (!a || !b) return undefined;
    if (b.arrival != null && b.arrival <= now) return 'done';
    return a.departure != null && a.departure <= now ? 'moving' : undefined;
  };

  if (stops.length === 0) {
    return (
      <EmptyState
        icon={<RouteIcon className="size-6" />}
        title="No stops yet"
        body="Add where the trip starts and where it ends, then any stops in between."
        action={<Button icon={<Plus className="size-4" />} onClick={() => setSheet({ mode: 'add' })}>Add first stop</Button>}
      />
    );
  }

  const mapCard = (
    <Card className="overflow-hidden">
      <div className="relative h-72 lg:h-[calc(100dvh-230px)] lg:max-h-[640px] lg:min-h-[360px]">
        {located === 0 ? (
          <div className="grain flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-brand text-brand-ink"><MapIcon className="size-6" /></div>
            <p className="font-display text-xl font-extrabold">Nothing on the map yet</p>
            <p className="max-w-xs text-sm text-ink-3">We look up each stop on OpenStreetMap. If the lookup was skipped or failed, try again.</p>
            <Button size="sm" variant="sea" loading={locating} icon={<LocateFixed className="size-4" />} onClick={locateAll}>Locate stops</Button>
          </div>
        ) : (
          <Suspense fallback={<div className="skeleton h-full w-full rounded-none" />}>
            <RouteMap stops={stops} legs={legs} />
          </Suspense>
        )}
      </div>
      {located > 0 && located < stops.length && (
        <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-ink-3">
          <span>{stops.length - located} stop{stops.length - located === 1 ? '' : 's'} not on the map</span>
          <Button size="sm" variant="ghost" loading={locating} icon={<LocateFixed className="size-4" />} onClick={locateAll}>Locate</Button>
        </div>
      )}
    </Card>
  );

  return (
    <div className="rise">
      {/* totals strip */}
      <Card className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3.5 sm:px-5">
        <div className="grid min-w-0 basis-full grid-cols-2 gap-y-3 min-[380px]:flex min-[380px]:divide-x min-[380px]:divide-dashed min-[380px]:divide-line sm:basis-auto">
          <Stat label="Stops" value={String(stops.length)} />
          <Stat label="Journeys" value={String(totals.legs)} />
          <Stat label="Distance" value={totals.estimated ? `~${fmtKm(totals.km)}` : '—'} />
          <Stat label="Travel" value={totals.estimated ? `~${fmtDuration(totals.hours)}` : '—'} />
        </div>
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          {(Object.entries(totals.mix) as [TravelMode, number][]).map(([m, n]) => {
            const { Icon, label, color } = MODE_META[m];
            return (
              <span key={m} className="num inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-xs font-semibold text-ink-2" title={label}>
                <Icon className="tint-fg size-3.5" style={{ '--c': color } as CSSProperties} /> {n}<span className="sr-only"> by {label}</span>
              </span>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          <div className="mb-4 lg:hidden">
            <Button variant="secondary" className="w-full" icon={<MapIcon className="size-4" />} onClick={() => setShowMap((v) => !v)}>
              {showMap ? 'Hide map' : 'Show map'} <ChevronDown className={cx('size-4 transition', showMap && 'rotate-180')} />
            </Button>
            {showMap && <div className="rise mt-3">{mapCard}</div>}
          </div>

          <InsertButton label="Add a stop before the start" onClick={() => setSheet({ mode: 'add', next: stops[0] })} />

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ol>
                {stops.map((s, i) => (
                  <li key={s.id}>
                    <SortableStop
                      stop={s}
                      index={i}
                      count={stops.length}
                      here={hereId === s.id}
                      railIn={i > 0 && legState(i - 1) === 'done'}
                      railOut={legState(i) != null}
                      startDate={trip.startDate}
                      onEdit={() => setSheet({ mode: 'edit', stop: s })}
                      onDelete={() => onDelete(i)}
                      onUp={() => moveTo(i, i - 1)}
                      onDown={() => moveTo(i, i + 1)}
                    />
                    {i < stops.length - 1 && (
                      <LegRow
                        progress={legState(i)}
                        from={s}
                        to={stops[i + 1]}
                        mode={legMode(legs, s, stops[i + 1])}
                        onMode={(m) => setMode(s, stops[i + 1], m)}
                        onInsert={() => setSheet({ mode: 'add', prev: s, next: stops[i + 1] })}
                      />
                    )}
                  </li>
                ))}
              </ol>
            </SortableContext>
          </DndContext>

          <InsertButton label="Add a stop after the destination" onClick={() => setSheet({ mode: 'add', prev: stops[stops.length - 1] })} />
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-[126px]">{mapCard}</div>
        </aside>
      </div>

      <StopSheet
        state={sheet}
        onClose={() => setSheet({ mode: 'closed' })}
        onAdd={async (draft, prev, next) => {
          const order = orderBetween(prev, next);
          const id = newId();
          await quick(addStop(trip.id, { ...draft, order }, prev ?? null, next ?? null, modeOf(prev, next), id), late);
          locateInBackground(id, draft.name);
          const list = [...stops, { ...draft, id, order } as Stop].sort((a, b) => a.order - b.order);
          await syncEnds(list);
          toast(`Added ${draft.name}${prev && next ? ` between ${prev.name} and ${next.name}` : ''}`, 'good');
        }}
        onSave={async (stop, patch) => {
          if (Object.keys(patch).length === 0) return;
          const renamed = patch.name != null && patch.name !== stop.name;
          await quick(updateStop(trip.id, stop.id, renamed ? { ...patch, lat: null, lng: null } : patch, `updated ${patch.name ?? stop.name}`), late);
          if (renamed) {
            locateInBackground(stop.id, patch.name!);
            await syncEnds(stops.map((x) => (x.id === stop.id ? { ...x, name: patch.name! } : x)));
          }
          toast('Stop updated', 'good');
        }}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-[380px]:flex-auto min-[380px]:px-2.5 min-[380px]:first:pl-0 sm:flex-none sm:px-5">
      <div className="label whitespace-nowrap">{label}</div>
      <div className="num mt-1 font-display text-[21px] leading-none font-extrabold whitespace-nowrap sm:text-[26px]">{value}</div>
    </div>
  );
}

/** Railway column on the left of the itinerary. */
const RAIL = 'relative w-9 shrink-0 sm:w-11';

function InsertButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="flex gap-2.5 sm:gap-3">
      <div className={RAIL} aria-hidden />
      <button
        type="button"
        onClick={onClick}
        className="my-1.5 inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-line text-[13px] font-semibold text-ink-3 transition hover:border-ink-3 hover:bg-surface hover:text-ink"
      >
        <Plus className="size-4" /> {label}
      </button>
    </div>
  );
}

/* ---------- stop card ---------- */
function SortableStop({ stop, index, count, startDate, here, railIn, railOut, onEdit, onDelete, onUp, onDown }: {
  stop: Stop; index: number; count: number; startDate: number; here: boolean; railIn: boolean; railOut: boolean;
  onEdit: () => void; onDelete: () => void; onUp: () => void; onDown: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const isFirst = index === 0, isLast = index === count - 1;
  const stay = stayHoursOf(stop);
  const day = stop.arrival != null ? tripDay(stop.arrival, startDate) : stop.departure != null ? tripDay(stop.departure, startDate) : null;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx('relative z-0 flex gap-2.5 sm:gap-3', isDragging && 'z-10')}
    >
      {/* rail: the dashed line runs through every stop, the marker sits on it */}
      <div className={RAIL} aria-hidden>
        {/* solid where the group has already been, dashed for what is still ahead */}
        {!isDragging && !isFirst && <span className={cx('absolute top-0 left-1/2 h-6 w-[2px] -translate-x-1/2', railIn ? 'bg-ink' : 'route-line')} />}
        {!isDragging && !isLast && <span className={cx('absolute top-6 bottom-0 left-1/2 w-[2px] -translate-x-1/2', railOut ? 'bg-ink' : 'route-line')} />}
        <span className={cx(
          'relative mx-auto mt-3 flex size-9 items-center justify-center rounded-full font-display text-[17px] leading-none font-extrabold sm:size-10',
          isFirst ? 'bg-ink text-bg' : isLast ? 'bg-brand text-brand-ink shadow-[inset_0_0_0_1.5px_rgb(0_0_0/0.14)]' : 'border-[1.5px] border-ink bg-surface text-ink',
        )}>
          {isFirst ? <MapPin className="size-[18px]" /> : isLast ? <Flag className="size-[18px]" /> : index + 1}
        </span>
      </div>

      <Card className={cx(
        'grid min-w-0 flex-1 grid-cols-[auto_1fr] transition sm:grid-cols-[auto_1fr_auto]',
        isDragging ? 'border-ink shadow-pop' : 'hover:border-ink-3',
      )}>
        <button type="button" onClick={onEdit} className="col-span-2 min-w-0 rounded-t-[13px] border-b border-dashed border-line px-3.5 pt-3 pb-3 text-left sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:rounded-none sm:border-0 sm:py-3.5 sm:pr-2 sm:pl-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="max-w-full font-display text-base leading-none font-extrabold break-words" style={{ fontSize: 23 }}>{stop.name}</span>
            {isFirst && <Badge tone="neutral" className="border-ink bg-ink text-bg">Origin</Badge>}
            {isLast && <Badge tone="brand">Destination</Badge>}
            {day != null && day >= 1 && <Badge>Day {day}</Badge>}
            {here && <Badge tone="good"><span className="live-dot" /> Here now</Badge>}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-ink-3">
            {stop.arrival != null && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" /> Arrive {fmtDateTime(stop.arrival)}</span>}
            {stop.departure != null && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" /> Leave {fmtDateTime(stop.departure)}</span>}
            {stay != null && stay > 0 && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> Stay {fmtDuration(stay)}</span>}
            {stop.arrival == null && stop.departure == null && stay == null && <span className="italic">Tap to add dates &amp; notes</span>}
          </div>
          {stop.notes && (
            <p className="mt-2 flex items-start gap-1.5 text-[13.5px] leading-snug text-ink-2">
              <StickyNote className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
              <span className="line-clamp-2">{stop.notes}</span>
            </p>
          )}
        </button>

        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Drag to reorder ${stop.name}`}
          className="row-start-2 m-1 flex h-10 w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-[10px] text-ink-3 hover:bg-surface-2 hover:text-ink active:cursor-grabbing sm:col-start-1 sm:row-start-1 sm:mr-0 sm:h-auto sm:w-7"
        >
          <GripVertical className="size-4" />
        </button>

        <div className="col-start-2 row-start-2 m-1 flex shrink-0 items-center justify-end sm:col-start-3 sm:row-start-1 sm:mr-2">
          <IconButton label={`Move ${stop.name} up`} disabled={isFirst} onClick={onUp}><ArrowUp className="size-4" /></IconButton>
          <IconButton label={`Move ${stop.name} down`} disabled={isLast} onClick={onDown}><ArrowDown className="size-4" /></IconButton>
          <IconButton label={`Edit ${stop.name}`} onClick={onEdit}><Pencil className="size-4" /></IconButton>
          <IconButton label={`Remove ${stop.name}`} disabled={count <= 2} onClick={onDelete} className="hover:bg-bad-soft hover:text-bad"><Trash2 className="size-4" /></IconButton>
        </div>
      </Card>
    </div>
  );
}

/* ---------- journey between two stops ---------- */
function LegRow({ from, to, mode, progress, onMode, onInsert }: {
  from: Stop; to: Stop; mode: TravelMode | undefined; progress?: 'done' | 'moving'; onMode: (m: TravelMode) => void; onInsert: () => void;
}) {
  const [open, setOpen] = useState(false);
  const effective = mode ?? 'car';
  const { Icon, label, color } = MODE_META[effective];
  const est = estimateLeg(from, to, effective);

  return (
    <div className="flex gap-2.5 sm:gap-3">
      <div className={RAIL} aria-hidden>
        {progress === 'moving' ? (
          <>
            <span className="absolute top-0 left-1/2 h-1/2 w-[2px] -translate-x-1/2 bg-ink" />
            <span className="route-line absolute top-1/2 bottom-0 left-1/2 w-[2px] -translate-x-1/2" />
            <span className="absolute top-1/2 left-1/2 size-2.5 -translate-1/2 rounded-full bg-brand shadow-[0_0_0_2px_var(--ink)]" />
          </>
        ) : <span className={cx('absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2', progress === 'done' ? 'bg-ink' : 'route-line')} />}
      </div>
      <div className="min-w-0 flex-1 py-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={`Travel mode from ${from.name} to ${to.name}: ${mode ? label : 'not set'}. Change`}
            className={cx(
              'inline-flex h-10 items-center gap-2 rounded-full border bg-surface pr-2.5 pl-1.5 text-[13px] font-semibold transition hover:border-ink',
              mode ? 'border-line text-ink' : 'border-dashed border-ink-3 text-ink-3',
              open && 'border-ink',
            )}
          >
            <span className={cx('flex size-7 items-center justify-center rounded-full', mode && 'tint')} style={{ '--c': color } as CSSProperties}>
              <Icon className="size-4" />
            </span>
            {mode ? label : 'Mode not set'}
            <ChevronDown className={cx('size-3.5 text-ink-3 transition', open && 'rotate-180')} />
          </button>
          {est && (
            <span className="label num normal-case">
              ~{fmtKm(est.km)} · {fmtDuration(est.hours)}
            </span>
          )}
          {/* on phones the badge takes its own line so the add button stays level with the mode */}
          {progress === 'moving' && <span className="flex max-sm:order-last max-sm:basis-full"><Badge tone="brand">On the way</Badge></span>}
          <button
            type="button"
            onClick={onInsert}
            className="ml-auto inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-full border border-dashed border-line px-2.5 text-[13px] font-semibold text-ink-3 transition hover:border-ink-3 hover:bg-surface hover:text-ink sm:border-transparent"
            aria-label={`Add a stop between ${from.name} and ${to.name}`}
            title="Add a stop here"
          >
            <Plus className="size-4" /> <span className="max-sm:sr-only">Add stop here</span>
          </button>
        </div>
        {open && (
          <div className="rise mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6" role="radiogroup" aria-label="Travel mode">
            {TRAVEL_MODES.map((m) => {
              const meta = MODE_META[m];
              const active = m === mode;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { onMode(m); setOpen(false); }}
                  className={cx(
                    'flex flex-col items-center gap-1.5 rounded-[10px] border px-1 py-2.5 text-[11.5px] leading-tight font-semibold transition',
                    active ? 'border-ink bg-ink text-bg' : 'border-line bg-surface text-ink-2 hover:border-ink-3',
                  )}
                >
                  <meta.Icon className={cx('size-5', !active && 'tint-fg')} style={{ '--c': meta.color } as CSSProperties} />
                  {meta.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- add / edit stop ---------- */
type StopDraft = Omit<Stop, 'id' | 'order'>;

function StopSheet({ state, onClose, onAdd, onSave }: {
  state: SheetState;
  onClose: () => void;
  onAdd: (draft: StopDraft, prev?: Stop, next?: Stop) => Promise<void>;
  onSave: (stop: Stop, patch: Partial<Stop>) => Promise<void>;
}) {
  const toast = useToast();
  const editing = state.mode === 'edit' ? state.stop : null;
  const [name, setName] = useState('');
  const [arrival, setArrival] = useState('');
  const [departure, setDeparture] = useState('');
  const [stayHours, setStayHours] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.mode === 'closed') return;
    const s = state.mode === 'edit' ? state.stop : null;
    setName(s?.name ?? '');
    setArrival(toLocalInput(s?.arrival));
    setDeparture(toLocalInput(s?.departure));
    setStayHours(s?.stayHours != null ? String(s.stayHours) : '');
    setNotes(s?.notes ?? '');
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.mode === 'edit' ? state.stop.id : null]);

  if (state.mode === 'closed') return null;

  const arr = fromLocalInput(arrival);
  const dep = fromLocalInput(departure);
  const derivedStay = arr != null && dep != null && dep > arr ? (dep - arr) / 3600000 : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setError('Give the stop a name'); return; }
    if (arr != null && dep != null && dep < arr) { setError('Departure must be after arrival'); return; }
    const sh = stayHours.trim() === '' ? null : Number(stayHours);
    if (sh != null && !(sh >= 0)) { setError('Stay must be a positive number of hours'); return; }
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        // only send fields that actually changed → concurrent edits to other fields survive
        const patch: Partial<Stop> = {};
        if (n !== editing.name) patch.name = n;
        if ((arr ?? null) !== (editing.arrival ?? null)) patch.arrival = arr;
        if ((dep ?? null) !== (editing.departure ?? null)) patch.departure = dep;
        if ((sh ?? null) !== (editing.stayHours ?? null)) patch.stayHours = sh;
        if (notes.trim() !== (editing.notes ?? '')) patch.notes = notes.trim();
        await onSave(editing, patch);
      } else if (state.mode === 'add') {
        await onAdd({ name: n, arrival: arr, departure: dep, stayHours: sh, notes: notes.trim(), lat: null, lng: null }, state.prev, state.next);
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      toast(errorMessage(err), 'bad');
    } finally {
      setBusy(false);
    }
  };

  const title = editing
    ? `Edit ${editing.name}`
    : state.mode === 'add' && state.prev && state.next
      ? `Stop between ${state.prev.name} & ${state.next.name}`
      : state.mode === 'add' && state.next
        ? 'New starting point'
        : 'Add a stop';

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="stop-form" className="flex-1" loading={busy}>{editing ? 'Save' : 'Add stop'}</Button>
        </div>
      }
    >
      <form id="stop-form" onSubmit={submit} className="space-y-4">
        <Field label="Place" hint="City or landmark. We use it to put the stop on the map.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ajmer" autoComplete="off" maxLength={80} required />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Arrival">
            <Input type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} />
          </Field>
          <Field label="Departure">
            <Input type="datetime-local" value={departure} onChange={(e) => setDeparture(e.target.value)} />
          </Field>
        </div>
        <Field
          label="Duration of stay (hours)"
          hint={derivedStay != null ? `From arrival & departure: ${fmtDuration(derivedStay)}` : 'Optional if you set arrival and departure'}
        >
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.5"
            value={derivedStay != null && stayHours === '' ? '' : stayHours}
            placeholder={derivedStay != null ? derivedStay.toFixed(1) : 'e.g. 24'}
            onChange={(e) => setStayHours(e.target.value)}
          />
        </Field>
        <Field label="Notes">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Hotel name, things to see, meeting point…" maxLength={1000} />
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        {busy && <div className="flex justify-center"><Spinner /></div>}
      </form>
    </Sheet>
  );
}
