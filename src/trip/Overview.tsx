import { ArrowRight, Clock3, History, MapPin, Plus, Receipt, Route as RouteIcon, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, Button, Card, cx, EmptyState, SectionTitle } from '../components/ui';
import { CATEGORY_META, dayLabel, fmtDate, fmtDateTime, legMode, MODE_META, plural, timeAgo } from '../lib/meta';
import { formatMoney } from '../lib/money';
import { computeBalances } from '../lib/settle';
import type { Expense } from '../lib/types';
import { useTripCtx } from './context';
import SettlementPanel, { useSettlement } from './Settlement';

export default function Overview() {
  const ctx = useTripCtx();
  const { trip, members, expenses, stops, legs, me, activity } = ctx;
  const cur = trip.currency;
  const { balances } = useSettlement();
  const real = expenses.filter((e) => e.kind !== 'settlement');
  const total = real.reduce((a, e) => a + e.amount, 0);
  const mine = me ? balances[me.id] : null;

  return (
    <div className="rise space-y-5">
      {/* stat cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="min-w-0 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase"><Wallet className="size-3.5" /> Group spend</p>
          <p className="num mt-1 font-display text-3xl font-extrabold">{formatMoney(total, cur)}</p>
          {trip.budget ? <BudgetBar spent={total} budget={trip.budget} cur={cur} /> : <p className="mt-1 text-xs text-ink-3">{plural(real.length, 'expense')} · {formatMoney(members.length ? Math.round(total / members.length) : 0, cur)} avg / person</p>}
        </Card>
        <Card className={cx('min-w-0 p-4', mine && mine.net > 0 && 'border-good/30', mine && mine.net < 0 && 'border-bad/30')}>
          <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">Your balance</p>
          {mine ? (
            <>
              <p className={cx('num mt-1 font-display text-3xl font-extrabold', mine.net > 0 ? 'text-good' : mine.net < 0 ? 'text-bad' : '')}>
                {mine.net === 0 ? 'All square' : formatMoney(Math.abs(mine.net), cur)}
              </p>
              <p className="mt-1 text-xs text-ink-3">{mine.net > 0 ? 'the group owes you' : mine.net < 0 ? 'you owe the group' : 'nothing owed either way'} · you paid {formatMoney(mine.paid, cur)}, your share {formatMoney(mine.consumed, cur)}</p>
            </>
          ) : <p className="mt-2 text-sm text-ink-3">—</p>}
        </Card>
        <NextStopCard />
      </div>

      {/* route strip */}
      <Card className="min-w-0 p-4">
        <SectionTitle action={<Link to={`/t/${trip.id}/route`} className="flex items-center gap-1 text-sm font-semibold text-brand">Edit route <ArrowRight className="size-4" /></Link>}>Route</SectionTitle>
        <div className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-1">
          {stops.map((s, i) => {
            const next = stops[i + 1];
            const lm = next ? legMode(legs, s, next) : undefined;
            const M = MODE_META[lm ?? 'car'];
            return (
              <div key={s.id} className="flex shrink-0 items-center gap-1">
                <span className={cx('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold', i === 0 || i === stops.length - 1 ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line bg-surface-2')}>
                  <MapPin className="size-3.5" /> {s.name}
                </span>
                {next && (
                  <span className={cx('flex items-center gap-0.5 px-1', !lm && 'opacity-40')} title={M.label}>
                    <span className="h-px w-3 bg-line" /><M.Icon className="size-4" style={{ color: M.color }} /><span className="h-px w-3 bg-line" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <LiveBalances />
          <Card className="min-w-0 p-4">
            <SectionTitle action={<Link to={`/t/${trip.id}/expenses`} className="flex items-center gap-1 text-sm font-semibold text-brand">All <ArrowRight className="size-4" /></Link>}>Latest expenses</SectionTitle>
            {real.length === 0 ? (
              <EmptyState icon={<Receipt className="size-5" />} title="No expenses yet" body="Add the first one. It takes about five seconds."
                action={!ctx.closed && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => ctx.openExpense()}>Add expense</Button>} />
            ) : (
              <ul className="-mx-2">
                {expenses.slice(0, 6).map((e) => <ExpenseRow key={e.id} e={e} />)}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-5 lg:col-span-2">
          <SettlementPanel compact />
          <Card className="min-w-0 p-4">
            <SectionTitle><span className="flex items-center gap-2"><History className="size-4 text-ink-3" /> Activity</span></SectionTitle>
            {activity.length === 0 ? <p className="text-sm text-ink-3">Nothing yet.</p> : (
              <ol className="space-y-2.5">
                {activity.slice(0, 8).map((a) => (
                  <li key={a.id} className="flex gap-2.5 text-sm">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" />
                    <span className="min-w-0 flex-1 text-ink-2">{a.text}</span>
                    <span className="shrink-0 text-xs text-ink-3">{timeAgo(a.at)}</span>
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
    <div className="mt-2">
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className={cx('h-full rounded-full transition-all', over ? 'bg-bad' : pct > 80 ? 'bg-warn' : 'bg-good')} style={{ width: `${pct}%` }} />
      </div>
      <p className={cx('mt-1 text-xs', over ? 'font-semibold text-bad' : 'text-ink-3')}>
        {over ? `${formatMoney(spent - budget, cur)} over the ${formatMoney(budget, cur)} budget` : `${Math.round(pct)}% of ${formatMoney(budget, cur)} budget · ${formatMoney(budget - spent, cur)} left`}
      </p>
    </div>
  );
}

function NextStopCard() {
  const { stops } = useTripCtx();
  const now = Date.now();
  const current = [...stops].reverse().find((s) => s.arrival != null && s.arrival <= now && (s.departure == null || s.departure > now));
  const next = stops.find((s) => s.arrival != null && s.arrival > now);
  const s = current ?? next ?? stops[0];
  return (
    <Card className="min-w-0 p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase"><RouteIcon className="size-3.5" /> {current ? 'You are in' : next ? 'Next stop' : 'Starting from'}</p>
      <p className="mt-1 truncate font-display text-3xl font-extrabold">{s?.name ?? '—'}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-ink-3">
        <Clock3 className="size-3.5" />
        {current ? (current.departure ? `until ${fmtDateTime(current.departure)}` : 'final stop') : next?.arrival ? `arriving ${fmtDateTime(next.arrival)}` : `${stops.length} stops planned`}
      </p>
    </Card>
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

  return (
    <Card className="min-w-0 p-4">
      <SectionTitle action={<Badge tone={idx == null ? 'good' : 'sea'}>{idx == null ? '● Live' : `End of Day ${idx + 1}`}</Badge>}>Balances</SectionTitle>
      <ul className="space-y-2.5">
        {sorted.map((m) => {
          const n = bal[m.id]?.net ?? 0;
          const w = (Math.abs(n) / max) * 50;
          const gone = m.leftAt != null && m.leftAt <= (asOf ?? Date.now());
          const notYet = m.joinedAt > (asOf ?? Date.now());
          return (
            <li key={m.id} className="flex items-center gap-3">
              <Avatar name={m.name} color={m.color} size={30} dim={notYet} />
              <div className="w-24 min-w-0 sm:w-32">
                <p className="truncate text-sm font-semibold">{m.name}</p>
                <p className="text-[11px] text-ink-3">{notYet ? `joins ${fmtDate(m.joinedAt)}` : gone ? 'left the trip' : n > 0 ? 'gets back' : n < 0 ? 'owes' : 'settled'}</p>
              </div>
              <div className="relative h-6 flex-1">
                <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
                <div className={cx('absolute inset-y-1 rounded-md transition-all duration-300', n >= 0 ? 'left-1/2 bg-good/80' : 'right-1/2 bg-bad/80')} style={{ width: `${w}%` }} />
              </div>
              <p className={cx('num w-24 text-right text-sm font-bold', n > 0 ? 'text-good' : n < 0 ? 'text-bad' : 'text-ink-3')}>{formatMoney(n, cur, { sign: true })}</p>
            </li>
          );
        })}
      </ul>
      {days.length > 1 && (
        <div className="mt-4 border-t border-line pt-3">
          <label className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>Time travel: balances at the end of each day</span>
            {idx != null && <button className="text-brand" onClick={() => setIdx(null)}>Back to now</button>}
          </label>
          <input type="range" min={0} max={days.length - 1} value={idx ?? days.length - 1} onChange={(e) => setIdx(Number(e.target.value))} className="mt-2 w-full accent-[var(--brand)]" aria-label="Balance as of day" />
          <div className="flex justify-between text-[10px] text-ink-3"><span>Day 1 · {fmtDate(days[0])}</span><span>Day {days.length} · {fmtDate(days[days.length - 1])}</span></div>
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
  return (
    <li>
      <button onClick={() => ctx.openExpense(e)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-surface-2">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: isS ? 'var(--sea)' : C.color }}>
          {isS ? <Wallet className="size-4.5" /> : <C.Icon className="size-4.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold">{e.title}</span>
            {e.isFixed && <Badge tone="sea">Fixed</Badge>}
            {e.originalCurrency && <Badge>{e.originalCurrency}</Badge>}
          </span>
          <span className="block truncate text-xs text-ink-3">
            {isS ? 'Payment' : `${payer?.name ?? '?'} paid`} · {dayLabel(e.date, ctx.trip.startDate)} · {isS ? `to ${ctx.memberById.get(e.participants[0])?.name}` : `${plural(e.participants.length, 'person', 'people')}${mineShare ? ' incl. you' : ''}`}
          </span>
        </span>
        <span className="num shrink-0 text-right text-[15px] font-bold">{formatMoney(e.amount, cur)}</span>
      </button>
    </li>
  );
}
