import { ArrowRight, Clock3, History, Plus, Receipt, Wallet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, Button, Card, cx, EmptyState, SectionTitle } from '../components/ui';
import { CATEGORY_META, dayLabel, fmtDate, fmtDateTime, legMode, MODE_META, plural, stopCode, timeAgo } from '../lib/meta';
import { formatMoney } from '../lib/money';
import { computeBalances } from '../lib/settle';
import type { Expense, Stop } from '../lib/types';
import { useTripCtx } from './context';
import SettlementPanel, { useSettlement } from './Settlement';

/** Where the group is right now, going by the stop times. */
function useWhere(stops: Stop[]) {
  const now = Date.now();
  const current = [...stops].reverse().find((s) => s.arrival != null && s.arrival <= now && (s.departure == null || s.departure > now));
  const next = stops.find((s) => s.arrival != null && s.arrival > now);
  return { current, next, shown: current ?? next ?? stops[0] };
}

export default function Overview() {
  const ctx = useTripCtx();
  const { trip, members, expenses, stops, legs, me, activity } = ctx;
  const cur = trip.currency;
  const { balances } = useSettlement();
  const real = expenses.filter((e) => e.kind !== 'settlement');
  const total = real.reduce((a, e) => a + e.amount, 0);
  const mine = me ? balances[me.id] : null;
  const where = useWhere(stops);
  const now = Date.now();
  // on a phone the strip scrolls sideways: start it at the stop (or leg) the group is on
  const strip = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = strip.current, at = el?.querySelector<HTMLElement>('[data-now]');
    if (el && at) el.scrollLeft = Math.max(0, at.offsetLeft - el.offsetLeft - 16);
  }, [stops.length]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* the pass: one ticket, three stubs */}
      <section className="ticket rise sm:flex" aria-label="Trip summary">
        <div className="on-brand min-w-0 px-5 pt-4 pb-5 sm:order-3 sm:w-[36%] sm:px-6 sm:py-5">
          <p className="label">Your balance</p>
          {mine ? (
            <>
              <p className="num mt-1.5 font-display text-[46px] leading-none font-black tracking-[-0.01em] sm:text-[52px]">
                {mine.net === 0 ? 'All square' : formatMoney(mine.net, cur, { sign: true })}
              </p>
              <p className="mt-2 text-[15px] leading-snug font-semibold">
                {mine.net > 0 ? 'The group owes you' : mine.net < 0 ? 'You owe the group' : 'Nothing owed either way'}
              </p>
              <p className="mt-0.5 text-[13px] leading-snug font-medium text-ink-2">
                You paid {formatMoney(mine.paid, cur)}, your share {formatMoney(mine.consumed, cur)}
              </p>
            </>
          ) : <p className="mt-2 text-sm text-ink-3">—</p>}
        </div>
        <div className="perf-h sm:hidden" aria-hidden />
        <div className="perf-v hidden sm:order-2 sm:block" aria-hidden />
        <div className="flex min-w-0 flex-1 sm:order-1">
          <div className="min-w-0 flex-1 px-5 py-4 sm:px-6 sm:py-5">
            <p className="label">Group spend</p>
            <p className="num mt-1.5 font-display text-[32px] leading-none font-black sm:text-[40px]">{formatMoney(total, cur)}</p>
            {trip.budget
              ? <BudgetBar spent={total} budget={trip.budget} cur={cur} />
              : <p className="mt-2 text-xs leading-snug text-ink-3">{plural(real.length, 'expense')} · {formatMoney(members.length ? Math.round(total / members.length) : 0, cur)} avg / person</p>}
          </div>
          <div className="my-4 border-l-2 border-dashed border-line sm:hidden" aria-hidden />
          <div className="perf-v hidden sm:block" aria-hidden />
          <NextStop where={where} count={stops.length} />
        </div>
      </section>

      {/* itinerary strip */}
      <Card className="rise rise-1 min-w-0 overflow-hidden p-4 sm:p-5">
        <SectionTitle action={<Link to={`/t/${trip.id}/route`} className="tlink flex items-center gap-1 text-sm">Edit route <ArrowRight className="size-4" /></Link>}>Route</SectionTitle>
        {/* the line doubles as progress: solid where the group has been, marigold on the leg they are on now */}
        <ol ref={strip} className="no-scrollbar -mx-4 flex items-start overflow-x-auto px-4 pt-1 sm:-mx-5 sm:px-5">
          {stops.map((s, i) => {
            const next = stops[i + 1];
            const lm = next ? legMode(legs, s, next) : undefined;
            const M = MODE_META[lm ?? 'car'];
            const here = where.current?.id === s.id;
            const done = next?.arrival != null && next.arrival <= now;
            const moving = !!next && !done && s.departure != null && s.departure <= now;
            const rule = (solid: boolean) => cx('h-0 flex-1 border-t-2', solid ? 'border-solid border-ink' : 'border-dotted border-ink-3/60');
            return (
              <li key={s.id} data-now={here || moving || undefined} className={cx('flex items-start', next ? 'min-w-[124px] flex-1' : 'shrink-0')}>
                <div className="shrink-0">
                  <p className="label">{String(i + 1).padStart(2, '0')}</p>
                  <p className={cx('mt-1 font-display text-[28px] leading-none font-black', here && '-mx-1.5 rounded-md bg-brand px-1.5 text-brand-ink')}>{stopCode(s.name)}</p>
                  <p className="mt-1.5 max-w-[92px] truncate text-xs font-medium text-ink-2" title={s.name}>{s.name}</p>
                </div>
                {next && (
                  <div className={cx('mt-[19px] flex min-w-9 flex-1 items-center px-2', !lm && 'opacity-45')} title={moving ? `${M.label}, on the way to ${next.name}` : M.label}>
                    <span className={rule(done || moving)} />
                    <span className={cx('mx-1 flex size-7 shrink-0 items-center justify-center rounded-full border', moving ? 'border-brand bg-brand text-brand-ink' : done ? 'border-ink bg-surface' : 'border-line bg-surface')}>
                      {moving ? <M.Icon className="size-3.5" /> : <M.Icon className="tint-fg size-3.5" style={{ '--c': M.color } as CSSProperties} />}
                    </span>
                    <span className={rule(done)} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-5">
        <div className="space-y-4 sm:space-y-5 lg:col-span-3">
          <LiveBalances />
          <Card className="rise rise-3 min-w-0 p-4 sm:p-5">
            <SectionTitle action={<Link to={`/t/${trip.id}/expenses`} className="tlink flex items-center gap-1 text-sm">All <ArrowRight className="size-4" /></Link>}>Latest expenses</SectionTitle>
            {real.length === 0 ? (
              <EmptyState bare icon={<Receipt className="size-5" />} title="No expenses yet" body="Add the first one. It takes about five seconds."
                action={!ctx.closed && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => ctx.openExpense()}>Add expense</Button>} />
            ) : (
              <ul className="-mx-2 -mb-1">
                {expenses.slice(0, 6).map((e) => <ExpenseRow key={e.id} e={e} />)}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4 sm:space-y-5 lg:col-span-2">
          <SettlementPanel compact />
          <Card className="rise rise-3 min-w-0 p-4 sm:p-5">
            <SectionTitle><span className="flex items-center gap-2"><History className="size-[18px] text-ink-3" /> Activity</span></SectionTitle>
            {activity.length === 0 ? <p className="text-sm text-ink-3">Nothing yet.</p> : (
              <ol className="relative">
                <span className="route-line absolute top-2 bottom-2 left-[4px] w-[2px] opacity-50" aria-hidden />
                {activity.slice(0, 8).map((a) => (
                  <li key={a.id} className="relative flex gap-3 py-1.5 text-sm">
                    <span className="mt-[5px] size-2.5 shrink-0 rounded-full border-2 border-ink bg-surface" />
                    <span className="min-w-0 flex-1 leading-snug text-ink-2">{a.text}</span>
                    <span className="label mt-0.5 shrink-0 normal-case">{timeAgo(a.at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function BudgetBar({ spent, budget, cur }: { spent: number; budget: number; cur: string }) {
  const pct = Math.min(100, (spent / budget) * 100);
  const over = spent > budget;
  return (
    <div className="mt-3">
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className={cx('grow-x h-full rounded-full transition-all', over ? 'bg-bad' : pct > 80 ? 'bg-warn' : 'bg-ink')} style={{ width: `${pct}%` }} />
      </div>
      <p className={cx('mt-1.5 text-xs leading-snug', over ? 'font-semibold text-bad' : 'text-ink-3')}>
        {over ? `${formatMoney(spent - budget, cur)} over the ${formatMoney(budget, cur)} budget` : `${Math.round(pct)}% of ${formatMoney(budget, cur)} budget · ${formatMoney(budget - spent, cur)} left`}
      </p>
    </div>
  );
}

function NextStop({ where, count }: { where: ReturnType<typeof useWhere>; count: number }) {
  const { current, next, shown: s } = where;
  return (
    <div className="min-w-0 flex-1 px-5 py-4 sm:px-6 sm:py-5">
      <p className="label">{current ? 'You are in' : next ? 'Next stop' : 'Starting from'}</p>
      <p className="mt-1.5 truncate font-display text-[32px] leading-none font-black sm:text-[40px]">{s?.name ?? '—'}</p>
      <p className="mt-3 flex items-start gap-1.5 text-xs leading-snug text-ink-3">
        <Clock3 className="mt-px size-3.5 shrink-0" />
        {current ? (current.departure ? `until ${fmtDateTime(current.departure)}` : 'final stop') : next?.arrival ? `arriving ${fmtDateTime(next.arrival)}` : `${count} stops planned`}
      </p>
    </div>
  );
}

/** Running balances at any point of the trip — drag the slider to travel back in time. */
function LiveBalances() {
  const { trip, members, expenses } = useTripCtx();
  const cur = trip.currency;
  const days = useMemo(() => {
    const last = Math.max(trip.endDate, ...expenses.map((e) => e.date), Date.now());
    const out: number[] = [];
    const d = new Date(trip.startDate); d.setHours(23, 59, 59, 999);
    for (let i = 0; i < 60 && d.getTime() <= last + 86400000; i++) { out.push(d.getTime()); d.setDate(d.getDate() + 1); }
    return out;
  }, [trip.startDate, trip.endDate, expenses]);
  const [idx, setIdx] = useState<number | null>(null); // null = now
  const asOf = idx == null ? undefined : days[idx];
  const bal = useMemo(() => computeBalances(members.map((m) => m.id), expenses, asOf), [members, expenses, asOf]);
  const max = Math.max(1, ...Object.values(bal).map((b) => Math.abs(b.net)));
  const sorted = [...members].sort((a, b) => (bal[b.id]?.net ?? 0) - (bal[a.id]?.net ?? 0));
  const pos = idx ?? days.length - 1;

  return (
    <Card className="rise rise-2 min-w-0 p-4 sm:p-5">
      <SectionTitle action={idx == null
        ? <Badge tone="good"><span className="live-dot" /> Live</Badge>
        : <Badge tone="brand">End of Day {idx + 1}</Badge>}>Balances</SectionTitle>
      <ul className="space-y-3.5 sm:space-y-3">
        {sorted.map((m) => {
          const n = bal[m.id]?.net ?? 0;
          const w = (Math.abs(n) / max) * 50;
          const gone = m.leftAt != null && m.leftAt <= (asOf ?? Date.now());
          const notYet = m.joinedAt > (asOf ?? Date.now());
          return (
            <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 sm:flex">
              <span className="row-span-2 flex self-start"><Avatar name={m.name} color={m.color} size={34} dim={notYet} /></span>
              <div className="min-w-0 sm:w-32">
                <p className="truncate text-[15px] leading-tight font-semibold">{m.name}</p>
                <p className="mt-0.5 truncate text-xs text-ink-3">{notYet ? `joins ${fmtDate(m.joinedAt)}` : gone ? 'left the trip' : n > 0 ? 'gets back' : n < 0 ? 'owes' : 'settled'}</p>
              </div>
              <div className="relative col-span-2 col-start-2 row-start-2 mt-0.5 h-3 min-w-0 sm:mt-0 sm:h-7 sm:flex-1" aria-hidden>
                <div className="absolute inset-y-0 left-1/2 w-px bg-ink-3/50" />
                <div
                  className={cx('absolute inset-y-[3px] transition-all duration-300 sm:inset-y-[7px]', n >= 0 ? 'grow-x left-1/2 rounded-r-[4px] bg-good' : 'grow-x-r right-1/2 rounded-l-[4px] bg-bad')}
                  style={{ width: `${w}%` }}
                />
              </div>
              <p className={cx('num col-start-3 row-start-1 shrink-0 text-right font-display text-[19px] leading-none font-extrabold sm:w-[104px]', n > 0 ? 'text-good' : n < 0 ? 'text-bad' : 'text-ink-3')}>{formatMoney(n, cur, { sign: true })}</p>
            </li>
          );
        })}
      </ul>
      {days.length > 1 && (
        <div className="mt-5 border-t border-dashed border-line pt-3.5">
          <label className="flex items-center justify-between gap-3" htmlFor="time-travel">
            <span className="label">Time travel · balance at the end of each day</span>
            {idx != null && <button type="button" className="tlink shrink-0 text-xs" onClick={() => setIdx(null)}>Back to now</button>}
          </label>
          <input
            id="time-travel" type="range" min={0} max={days.length - 1} value={pos}
            onChange={(e) => setIdx(Number(e.target.value))}
            className="range mt-1" aria-label="Balance as of day"
            style={{ '--fill': `${days.length > 1 ? (pos / (days.length - 1)) * 100 : 100}%` } as CSSProperties}
          />
          <div className="label flex justify-between normal-case"><span>Day 1 · {fmtDate(days[0])}</span><span>Day {days.length} · {fmtDate(days[days.length - 1])}</span></div>
        </div>
      )}
    </Card>
  );
}

export function ExpenseRow({ e }: { e: Expense }) {
  const ctx = useTripCtx();
  const cur = ctx.trip.currency;
  const payer = ctx.memberById.get(e.paidBy);
  const isS = e.kind === 'settlement';
  const C = CATEGORY_META[e.category] ?? CATEGORY_META.other;
  const mineShare = ctx.me && e.participants.includes(ctx.me.id);
  const tint = isS ? 'var(--sea)' : C.color;
  return (
    <li>
      <button onClick={() => ctx.openExpense(e)} className="group flex w-full items-center gap-3 rounded-[10px] px-2 py-2.5 text-left transition hover:bg-surface-2/70 active:bg-surface-2">
        <span className="tint flex size-10 shrink-0 items-center justify-center rounded-[10px]" style={{ '--c': tint } as CSSProperties}>
          {isS ? <Wallet className="size-[18px]" /> : <C.Icon className="size-[18px]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {/* two lines on phones, so a long title is not cut to a few letters */}
            <span className="line-clamp-2 min-w-0 text-[15px] leading-tight font-semibold break-words sm:line-clamp-1">{e.title}</span>
            {e.isFixed && <Badge tone="sea" className="shrink-0">Fixed</Badge>}
            {e.originalCurrency && <Badge className="shrink-0">{e.originalCurrency}</Badge>}
          </span>
          <span className="mt-0.5 line-clamp-2 text-xs text-ink-3 sm:line-clamp-1">
            {isS ? 'Payment' : `${payer?.name ?? '?'} paid`} · {dayLabel(e.date, ctx.trip.startDate)} · {isS ? `to ${ctx.memberById.get(e.participants[0])?.name}` : `${plural(e.participants.length, 'person', 'people')}${mineShare ? ' incl. you' : ''}`}
          </span>
        </span>
        <span className="num shrink-0 text-right font-display text-[19px] leading-none font-extrabold">{formatMoney(e.amount, cur)}</span>
      </button>
    </li>
  );
}
