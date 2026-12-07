import { BarChart3, CalendarDays, Download, Lock, Printer, Receipt, Trophy, Unlock, Users, Wallet } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Avatar, Badge, Button, Card, EmptyState, SectionTitle, Sheet, cx, errorMessage, useToast } from '../components/ui';
import { setTripStatus } from '../lib/db';
import { CATEGORY_META, fmtDate, fmtDateTime, tripDay } from '../lib/meta';
import { formatMoney, fromMinor } from '../lib/money';
import { analyse, dayKey } from '../lib/settle';
import { computeShares } from '../lib/split';
import type { Category } from '../lib/types';
import { useThemeColors } from '../lib/useThemeColors';
import { useTripCtx } from './context';
import SettlementPanel from './Settlement';

type TipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ name?: unknown; value?: unknown; color?: string; fill?: string; dataKey?: unknown }>;
  label?: unknown;
};

export default function ReportTab() {
  const ctx = useTripCtx();
  const { trip, members, expenses, memberById, isAdmin, closed } = ctx;
  const toast = useToast();
  const colors = useThemeColors();
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur = trip.currency;
  const money = (m: number, sign = false) => formatMoney(m, cur, { sign });
  const compact = (m: number) => formatMoney(Math.round(m), cur, { compact: true });

  const a = useMemo(() => analyse(members.map((m) => m.id), expenses), [members, expenses]);
  const real = useMemo(() => expenses.filter((e) => e.kind !== 'settlement'), [expenses]);

  const categoryData = useMemo(() =>
    (Object.entries(a.byCategory) as [Category, number][])
      .filter(([, v]) => v > 0)
      .sort((x, y) => y[1] - x[1])
      .map(([k, v]) => ({ key: k, name: CATEGORY_META[k]?.label ?? k, value: v, color: CATEGORY_META[k]?.color ?? '#888', pct: a.total ? (v / a.total) * 100 : 0 })),
  [a]);

  const dayData = useMemo(() => {
    const times = real.map((e) => e.date);
    const startT = Math.min(trip.startDate, ...(times.length ? times : [trip.startDate]));
    const endT = Math.max(trip.endDate, ...(times.length ? times : [trip.endDate]));
    const start = new Date(startT); start.setHours(12, 0, 0, 0);
    const end = new Date(endT); end.setHours(12, 0, 0, 0);
    const rows: { key: string; label: string; short: string; amount: number; cumulative: number }[] = [];
    let cum = 0;
    for (let d = new Date(start), i = 0; d <= end && i < 366; d.setDate(d.getDate() + 1), i++) {
      const k = dayKey(d.getTime());
      const amt = a.byDay[k] ?? 0;
      cum += amt;
      const n = tripDay(d.getTime(), trip.startDate);
      rows.push({ key: k, label: `Day ${n} · ${fmtDate(d.getTime())}`, short: n >= 1 ? `D${n}` : fmtDate(d.getTime()), amount: amt, cumulative: cum });
    }
    return rows;
  }, [real, a, trip.startDate, trip.endDate]);

  const personData = useMemo(() => members.map((m) => {
    const b = a.balances[m.id] ?? { paid: 0, consumed: 0, sent: 0, received: 0, net: 0 };
    return { id: m.id, name: m.name, color: m.color, ...b };
  }), [members, a]);

  const days = dayData.length;
  const topCat = categoryData[0];
  const avg = members.length ? a.total / members.length : 0;
  const biggest = real.reduce<typeof real[number] | null>((best, e) => (!best || e.amount > best.amount ? e : best), null);

  const doClose = async (status: 'open' | 'closed') => {
    setBusy(true);
    try {
      await setTripStatus(trip.id, status, ctx.myName);
      toast(status === 'closed' ? 'Trip closed — final report generated' : 'Trip reopened', 'good');
      setConfirmClose(false);
    } catch (e) {
      toast(errorMessage(e), 'bad');
    } finally {
      setBusy(false);
    }
  };

  const downloadCsv = () => {
    const esc = (v: unknown) => {
      let s = String(v ?? '');
      // stop spreadsheet formula injection from expense titles like "=HYPERLINK(...)"
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Date', 'Title', 'Type', 'Category', `Amount (${cur})`, 'Original amount', 'Paid by', 'Split', ...members.map((m) => `${m.name} share (${cur})`)];
    const rows = [...expenses].sort((x, y) => x.date - y.date).map((e) => {
      const r = computeShares(e);
      const shares = r.ok ? r.shares : {};
      return [
        new Date(e.date).toISOString(),
        e.title,
        e.kind === 'settlement' ? 'settlement' : e.isFixed ? 'fixed cost' : 'expense',
        e.kind === 'settlement' ? '' : CATEGORY_META[e.category]?.label ?? e.category,
        fromMinor(e.amount, cur).toFixed(2),
        e.originalCurrency && e.originalAmount != null ? `${fromMinor(e.originalAmount, e.originalCurrency)} ${e.originalCurrency}` : '',
        memberById.get(e.paidBy)?.name ?? '',
        e.splitType,
        ...members.map((m) => (shares[m.id] != null ? fromMinor(shares[m.id], cur).toFixed(2) : '')),
      ];
    });
    const summary = [[], ['Person', 'Paid', 'Consumed', 'Net'], ...personData.map((p) => [p.name, fromMinor(p.paid, cur).toFixed(2), fromMinor(p.consumed, cur).toFixed(2), fromMinor(p.net, cur).toFixed(2)]),
      [], ['Settlement'], ...a.transfers.map((t) => [`${memberById.get(t.from)?.name} pays ${memberById.get(t.to)?.name}`, fromMinor(t.amount, cur).toFixed(2)])];
    const csv = [header, ...rows, ...summary].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${trip.name.replace(/[^\w-]+/g, '_')}_tripsplit.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const Tip = ({ active, payload, label }: TipProps) => {
    if (!active || !payload?.length) return null;
    return (
      <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg">
        {label != null && <div className="mb-1 font-semibold text-ink">{String(label)}</div>}
        {payload.map((p, i) => (
          <div key={i} className="flex items-center gap-2 text-ink-2">
            <span className="size-2.5 rounded-full" style={{ background: p.color ?? p.fill }} />
            <span>{String(p.name ?? '')}</span>
            <span className="num ml-auto pl-3 font-semibold text-ink">{money(Number(p.value ?? 0))}</span>
          </div>
        ))}
      </div>
    );
  };

  const axis = { fill: colors.ink3, fontSize: 11 };

  return (
    <div className="rise space-y-4 pb-6">
      {/* status banner */}
      <div className={cx('no-print flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3',
        closed ? 'border-good/30 bg-good-soft' : 'border-warn/30 bg-warn-soft')}>
        {closed ? <Lock className="size-5 text-good" /> : <BarChart3 className="size-5 text-warn" />}
        <div className="min-w-0 flex-1 text-sm">
          {closed ? (
            <><b className="text-good">Trip closed{trip.closedAt ? ` on ${fmtDateTime(trip.closedAt)}` : ''}.</b> <span className="text-ink-2">This is the final report — expenses are locked.</span></>
          ) : (
            <><b className="text-warn">Live preview.</b> <span className="text-ink-2">The final report is generated when the admin closes the trip.</span></>
          )}
        </div>
        {isAdmin && (closed ? (
          <Button size="sm" variant="secondary" icon={<Unlock className="size-4" />} loading={busy} onClick={() => doClose('open')}>Reopen</Button>
        ) : (
          <Button size="sm" icon={<Lock className="size-4" />} onClick={() => setConfirmClose(true)}>Close trip & settle</Button>
        ))}
      </div>

      {/* print-only title */}
      <div className="hidden print:block">
        <h1 className="font-display text-2xl font-bold">{trip.name} — trip report</h1>
        <p className="text-sm">{fmtDate(trip.startDate)} – {fmtDate(trip.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
      </div>

      {real.length === 0 ? (
        <EmptyState icon={<Receipt className="size-6" />} title="No expenses yet" body="Add a few expenses and this page turns into a full breakdown: totals, categories, a day-by-day trend and the settlement plan."
          action={!closed ? <Button onClick={() => ctx.openExpense()}>Add the first expense</Button> : undefined} />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi icon={<Wallet className="size-4" />} label="Total trip cost" value={money(a.total)} accent />
            <Kpi icon={<Users className="size-4" />} label="Average per person" value={money(Math.round(avg))} sub={`${members.length} people`} />
            <Kpi icon={<Receipt className="size-4" />} label="Expenses" value={String(real.length)} sub={biggest ? `Biggest: ${biggest.title}` : undefined} />
            <Kpi icon={<CalendarDays className="size-4" />} label="Days" value={String(days)} sub={`${money(Math.round(a.total / Math.max(1, days)))} / day`} />
            <Kpi icon={<Trophy className="size-4" />} label="Top category" value={topCat?.name ?? '—'} sub={topCat ? `${topCat.pct.toFixed(0)}% · ${money(topCat.value)}` : undefined} className="col-span-2 lg:col-span-1" />
          </div>

          {/* per person */}
          <Card className="p-4 sm:p-5">
            <SectionTitle>Who paid vs. who consumed</SectionTitle>
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                    <th className="py-2 pr-2 font-semibold">Person</th>
                    <th className="py-2 text-right font-semibold">Paid</th>
                    <th className="py-2 text-right font-semibold">Consumed</th>
                    <th className="hidden py-2 text-right font-semibold sm:table-cell">Settled</th>
                    <th className="py-2 text-right font-semibold">Net</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {personData.map((p) => {
                    const m = memberById.get(p.id);
                    return (
                      <tr key={p.id} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <Avatar name={p.name} color={p.color} size={26} dim={m?.leftAt != null} />
                            <span className="truncate font-semibold">{p.name}</span>
                            {m?.leftAt != null && <Badge className="hidden sm:inline-flex">left</Badge>}
                          </div>
                        </td>
                        <td className="py-2.5 text-right">{money(p.paid)}</td>
                        <td className="py-2.5 text-right">{money(p.consumed)}</td>
                        <td className="hidden py-2.5 text-right text-xs text-ink-3 sm:table-cell">
                          {p.sent || p.received ? <>{p.sent ? `sent ${money(p.sent)}` : ''}{p.sent && p.received ? ' · ' : ''}{p.received ? `got ${money(p.received)}` : ''}</> : '—'}
                        </td>
                        <td className={cx('py-2.5 text-right font-bold', p.net > 0 ? 'text-good' : p.net < 0 ? 'text-bad' : 'text-ink-3')}>
                          {p.net === 0 ? 'settled' : <><span className="hidden sm:inline">{p.net > 0 ? 'gets ' : 'owes '}</span>{money(p.net, true)}</>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="text-xs text-ink-3">
                    <td className="pt-2 font-semibold">Total</td>
                    <td className="num pt-2 text-right font-semibold">{money(personData.reduce((s, p) => s + p.paid, 0))}</td>
                    <td className="num pt-2 text-right font-semibold">{money(personData.reduce((s, p) => s + p.consumed, 0))}</td>
                    <td className="hidden sm:table-cell" />
                    <td className="pt-2 text-right">sums to {money(personData.reduce((s, p) => s + p.net, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* category donut */}
            <Card className="p-4 sm:p-5">
              <SectionTitle>Spending by category</SectionTitle>
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <div className="relative h-52 w-52 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={categoryData.length > 1 ? 2 : 0} stroke={colors.surface} strokeWidth={2} isAnimationActive={false}>
                        {categoryData.map((c) => <Cell key={c.key} fill={c.color} />)}
                      </Pie>
                      <Tooltip content={(p) => <Tip {...(p as TipProps)} label={undefined} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Total</span>
                    <span className="num font-display text-lg font-extrabold">{compact(a.total)}</span>
                  </div>
                </div>
                <ul className="w-full space-y-2">
                  {categoryData.map((c) => {
                    const Icon = CATEGORY_META[c.key as Category]?.Icon;
                    return (
                      <li key={c.key} className="text-sm">
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 items-center justify-center rounded-lg text-white" style={{ background: c.color }}>{Icon && <Icon className="size-3.5" />}</span>
                          <span className="font-semibold">{c.name}</span>
                          <span className="num ml-auto font-semibold">{money(c.value)}</span>
                          <span className="num w-11 text-right text-xs text-ink-3">{c.pct.toFixed(0)}%</span>
                        </div>
                        <div className="mt-1 ml-8 h-1.5 rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${c.pct}%`, background: c.color }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Card>

            {/* paid vs consumed */}
            <Card className="p-4 sm:p-5">
              <SectionTitle>Paid vs. consumed</SectionTitle>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={personData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={2}>
                    <CartesianGrid vertical={false} stroke={colors.line} strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={{ stroke: colors.line }} interval={0} />
                    <YAxis tick={axis} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => compact(v)} />
                    <Tooltip cursor={{ fill: colors.surface2, opacity: 0.6 }} content={(p) => <Tip {...(p as TipProps)} />} />
                    <Bar dataKey="paid" name="Paid" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                      {personData.map((p) => <Cell key={p.id} fill={p.color} />)}
                    </Bar>
                    <Bar dataKey="consumed" name="Consumed" radius={[6, 6, 0, 0]} fill={colors.ink3} fillOpacity={0.45} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                <span className="flex items-center gap-1.5"><span className="flex -space-x-1">{personData.slice(0, 3).map((p) => <span key={p.id} className="size-2.5 rounded-sm" style={{ background: p.color }} />)}</span>Paid (each person's colour)</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ink-3/45" />Consumed (their share)</span>
              </div>
            </Card>
          </div>

          {/* day-wise trend */}
          <Card className="p-4 sm:p-5">
            <SectionTitle action={<Badge tone="neutral">{days} day{days === 1 ? '' : 's'}</Badge>}>Day-by-day spending</SectionTitle>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dayData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={colors.line} strokeDasharray="3 3" />
                  <XAxis dataKey="short" tick={axis} tickLine={false} axisLine={{ stroke: colors.line }} minTickGap={8} />
                  <YAxis yAxisId="d" tick={axis} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => compact(v)} />
                  <YAxis yAxisId="c" orientation="right" tick={axis} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => compact(v)} />
                  <Tooltip cursor={{ fill: colors.surface2, opacity: 0.6 }} content={(p) => {
                    const tp = p as TipProps & { payload?: ReadonlyArray<{ payload?: { label?: string } }> };
                    return <Tip {...tp} label={tp.payload?.[0]?.payload?.label} />;
                  }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: colors.ink2 }} />
                  <Bar yAxisId="d" dataKey="amount" name="Spent that day" fill={colors.brand} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Line yAxisId="c" type="monotone" dataKey="cumulative" name="Running total" stroke={colors.sea} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      <SettlementPanel />

      {/* export */}
      <div className="no-print flex flex-wrap gap-2">
        <Button variant="secondary" icon={<Download className="size-4" />} onClick={downloadCsv} disabled={expenses.length === 0}>Download CSV</Button>
        <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print / Save as PDF</Button>
      </div>

      <Sheet
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Close the trip?"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmClose(false)}>Not yet</Button>
            <Button className="flex-1" loading={busy} icon={<Lock className="size-4" />} onClick={() => doClose('closed')}>Close & settle</Button>
          </div>
        }
      >
        <div className="space-y-3 text-[15px] text-ink-2">
          <p>Closing locks all expenses and generates the final report with the settlement plan for everyone in the group.</p>
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
            Total: <b className="num text-ink">{money(a.total)}</b> · {a.transfers.length} payment{a.transfers.length === 1 ? '' : 's'} to settle
          </p>
          <p className="text-sm text-ink-3">You can reopen it later if something was missed.</p>
        </div>
      </Sheet>
    </div>
  );
}

function Kpi({ icon, label, value, sub, accent, className }: { icon: ReactNode; label: string; value: string; sub?: string; accent?: boolean; className?: string }) {
  return (
    <Card className={cx('p-4', accent && 'border-brand/30 bg-brand-soft', className)}>
      <div className={cx('flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide', accent ? 'text-brand' : 'text-ink-3')}>{icon}{label}</div>
      <div className="num mt-1.5 truncate font-display text-2xl font-extrabold">{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-ink-3">{sub}</div>}
    </Card>
  );
}
