import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown, ArrowUp, CalendarClock, ChevronDown, Clock, Flag, GripVertical, LocateFixed, Map as MapIcon, MapPin, Pencil,
  Plus, Route as RouteIcon, StickyNote, Trash2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, cx, EmptyState, errorMessage, Field, IconButton, Input, Sheet, Spinner, Textarea, useToast } from '../components/ui';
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
      <div className="relative h-72 lg:h-[calc(100dvh-220px)] lg:max-h-[640px] lg:min-h-[360px]">
        {located === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-sea-soft text-sea"><MapIcon className="size-6" /></div>
            <p className="font-display font-bold">Nothing on the map yet</p>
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
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
        <Stat label="Stops" value={String(stops.length)} />
        <Stat label="Journeys" value={String(totals.legs)} />
        <Stat label="Est. distance" value={totals.estimated ? fmtKm(totals.km) : '—'} />
        <Stat label="Est. travel" value={totals.estimated ? fmtDuration(totals.hours) : '—'} />
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          {(Object.entries(totals.mix) as [TravelMode, number][]).map(([m, n]) => {
            const { Icon, label, color } = MODE_META[m];
            return (
              <span key={m} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-xs font-semibold text-ink-2" title={label}>
                <Icon className="size-3.5" style={{ color }} /> {n}
              </span>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div>
          <div className="mb-3 lg:hidden">
            <Button size="sm" variant="secondary" className="w-full" icon={<MapIcon className="size-4" />} onClick={() => setShowMap((v) => !v)}>
              {showMap ? 'Hide map' : 'Show map'} <ChevronDown className={cx('size-4 transition', showMap && 'rotate-180')} />
            </Button>
            {showMap && <div className="mt-3">{mapCard}</div>}
          </div>

          <InsertButton label="Add a stop before the start" onClick={() => setSheet({ mode: 'add', next: stops[0] })} compact />

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ol>
                {stops.map((s, i) => (
                  <li key={s.id}>
                    <SortableStop
                      stop={s}
                      index={i}
                      count={stops.length}
                      startDate={trip.startDate}
                      onEdit={() => setSheet({ mode: 'edit', stop: s })}
                      onDelete={() => onDelete(i)}
                      onUp={() => moveTo(i, i - 1)}
                      onDown={() => moveTo(i, i + 1)}
                    />
                    {i < stops.length - 1 && (
                      <LegRow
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

          <InsertButton label="Add a stop after the destination" onClick={() => setSheet({ mode: 'add', prev: stops[stops.length - 1] })} compact />
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-[118px]">{mapCard}</div>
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
    <div>
      <div className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="num font-display text-lg font-bold">{value}</div>
    </div>
  );
}

function InsertButton({ label, onClick, compact }: { label: string; onClick: () => void; compact?: boolean }) {
  return (
    <div className={cx('flex justify-center', compact ? 'py-1' : 'py-0')}>
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-ink-3 transition hover:bg-brand-soft hover:text-brand"
      >
        <Plus className="size-3.5" /> {label}
      </button>
    </div>
  );
}

/* ---------- stop card ---------- */
function SortableStop({ stop, index, count, startDate, onEdit, onDelete, onUp, onDown }: {
  stop: Stop; index: number; count: number; startDate: number;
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
      className={cx('relative z-0', isDragging && 'z-10')}
    >
      <Card className={cx('flex items-stretch gap-1 p-2 pr-1 transition', isDragging && 'shadow-2xl ring-2 ring-brand/40')}>
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Drag to reorder ${stop.name}`}
          className="flex w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-ink-3 hover:bg-surface-2 active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>

        <div className={cx(
          'mt-1 flex size-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold',
          isFirst ? 'bg-sea text-white dark:text-[#06222a]' : isLast ? 'bg-brand text-brand-ink' : 'bg-surface-2 text-ink',
        )}>
          {isFirst ? <MapPin className="size-4" /> : isLast ? <Flag className="size-4" /> : index + 1}
        </div>

        <button type="button" onClick={onEdit} className="min-w-0 flex-1 px-2 py-1 text-left">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="max-w-full font-display text-base font-bold break-words">{stop.name}</span>
            {isFirst && <Badge tone="sea">Origin</Badge>}
            {isLast && <Badge tone="brand">Destination</Badge>}
            {day != null && day >= 1 && <Badge>Day {day}</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-3">
            {stop.arrival != null && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" /> Arrive {fmtDateTime(stop.arrival)}</span>}
            {stop.departure != null && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" /> Leave {fmtDateTime(stop.departure)}</span>}
            {stay != null && stay > 0 && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" /> Stay {fmtDuration(stay)}</span>}
            {stop.arrival == null && stop.departure == null && stay == null && <span className="italic">Tap to add dates &amp; notes</span>}
          </div>
          {stop.notes && (
            <p className="mt-1.5 flex items-start gap-1 text-[13px] text-ink-2">
              <StickyNote className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
              <span className="line-clamp-2">{stop.notes}</span>
            </p>
          )}
        </button>

        <div className="flex shrink-0 flex-col items-center justify-center sm:flex-row">
          <IconButton label={`Move ${stop.name} up`} disabled={isFirst} onClick={onUp} className="size-8"><ArrowUp className="size-4" /></IconButton>
          <IconButton label={`Move ${stop.name} down`} disabled={isLast} onClick={onDown} className="size-8"><ArrowDown className="size-4" /></IconButton>
          <IconButton label={`Edit ${stop.name}`} onClick={onEdit} className="hidden size-8 sm:inline-flex"><Pencil className="size-4" /></IconButton>
          <IconButton label={`Remove ${stop.name}`} disabled={count <= 2} onClick={onDelete} className="size-8 hover:text-bad"><Trash2 className="size-4" /></IconButton>
        </div>
      </Card>
    </div>
  );
}

/* ---------- journey between two stops ---------- */
function LegRow({ from, to, mode, onMode, onInsert }: {
  from: Stop; to: Stop; mode: TravelMode | undefined; onMode: (m: TravelMode) => void; onInsert: () => void;
}) {
  const [open, setOpen] = useState(false);
  const effective = mode ?? 'car';
  const { Icon, label, color } = MODE_META[effective];
  const est = estimateLeg(from, to, effective);

  return (
    <div className="relative flex gap-3 py-1 pl-[46px]">
      <div className="route-line absolute top-0 bottom-0 left-[54px] w-[2px]" aria-hidden />
      <div className="relative z-[1] min-w-0 flex-1 py-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={`Travel mode from ${from.name} to ${to.name}: ${mode ? label : 'not set'}. Change`}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border bg-surface px-3 py-1.5 text-xs font-semibold transition hover:border-brand',
              mode ? 'border-line text-ink' : 'border-dashed border-line text-ink-3',
            )}
          >
            <Icon className="size-4" style={{ color: mode ? color : undefined }} />
            {mode ? label : 'Mode not set'}
            <ChevronDown className={cx('size-3.5 text-ink-3 transition', open && 'rotate-180')} />
          </button>
          {est && (
            <span className="num text-xs text-ink-3">
              ~{fmtKm(est.km)} · {fmtDuration(est.hours)}
            </span>
          )}
          <button
            type="button"
            onClick={onInsert}
            className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-ink-3 transition hover:bg-brand-soft hover:text-brand"
            aria-label={`Add a stop between ${from.name} and ${to.name}`}
          >
            <Plus className="size-3.5" /> Add stop here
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
                    'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-semibold transition',
                    active ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-surface text-ink-2 hover:bg-surface-2',
                  )}
                >
                  <meta.Icon className="size-5" style={{ color: meta.color }} />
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
        {error && <p className="text-sm text-bad" role="alert">{error}</p>}
        {busy && <div className="flex justify-center"><Spinner /></div>}
      </form>
    </Sheet>
  );
}
