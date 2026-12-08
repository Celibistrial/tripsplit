import { BarChart3, CalendarDays, Download, Lock, Printer, Receipt, Trophy, Unlock, Users, Wallet } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Area, Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Avatar, Badge, Button, Card, EmptyState, SectionTitle, Sheet, cx, errorMessage, useToast } from '../components/ui';
import { setTripStatus } from '../lib/db';
import { CATEGORY_META, fmtDate, fmtDateTime, tripDay } from '../lib/meta';
import { decimalsOf, formatMoney, fromMinor } from '../lib/money';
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
    const rows: { key: string; label: string; short: string; date: string; amount: number; cumulative: number }[] = [];
    let cum = 0;
    for (let d = new Date(start), i = 0; d <= end && i < 366; d.setDate(d.getDate() + 1), i++) {
      const k = dayKey(d.getTime());
      const amt = a.byDay[k] ?? 0;
      cum += amt;
      const n = tripDay(d.getTime(), trip.startDate);
      rows.push({ key: k, label: `Day ${n} · ${fmtDate(d.getTime())}`, short: n >= 1 ? `D${n}` : 'Pre', date: fmtDate(d.getTime()), amount: amt, cumulative: cum });
    }
    return rows;
  }, [real, a, trip.startDate, trip.endDate]);

  const personData = useMemo(() => members.map((m) => {
    const b = a.balances[m.id] ?? { paid: 0, consumed: 0, sent: 0, received: 0, net: 0 };
    return { id: m.id, name: m.name, color: m.color, ...b };
  }), [members, a]);

  const days = dayData.length;
  // chart helpers: round axis steps, the one bar worth a label, the widest bar in the people chart
  const dayTicks = useMemo(() => niceTicks(Math.max(...dayData.map((d) => d.cumulative), 0), 10 ** decimalsOf(cur)), [dayData, cur]);
  const peakDay = dayData.reduce((best, d, i) => (d.amount > (dayData[best]?.amount ?? 0) ? i : best), 0);
  const personMax = Math.max(1, ...personData.flatMap((p) => [p.paid, p.consumed]));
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
      <div className="rounded-[10px] bg-ink px-3 py-2 text-xs text-bg shadow-pop">
        {label != null && <div className="label mb-1.5 !text-bg/70">{String(label)}</div>}
        {payload.map((p, i) => (
          <div key={i} className="flex items-center gap-2 py-0.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: p.color ?? p.fill }} />
            <span className="opacity-80">{String(p.name ?? '')}</span>
            <span className="num ml-auto pl-4 font-display text-[15px] leading-none font-extrabold">{money(Number(p.value ?? 0))}</span>
          </div>
        ))}
      </div>
    );
  };

  // bars and the donut draw themselves in once, unless the visitor asked for less motion
  const still = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const draw = { isAnimationActive: !still, animationDuration: 650, animationEasing: 'ease-out' } as const;
  const axis = { fill: colors.ink3, fontSize: 11, fontFamily: 'Archivo, sans-serif' };
  const figure = { fill: colors.ink, fontSize: 14, fontWeight: 800, fontFamily: 'Archivo, sans-serif', fontStretch: '74%' } as const;
  // series colours: marigold = what was spent / consumed, ink = what was paid / the running total
  const cSpend = colors.brand, cInk = colors.ink;
  const LegendKey = ({ items }: { items: { color: string; label: string; line?: boolean }[] }) => (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <span className={it.line ? 'h-0.5 w-4 rounded-full' : 'size-2.5 rounded-[3px]'} style={{ background: it.color }} />{it.label}
        </span>
      ))}
    </div>
  );

  return (
    <div className="rise space-y-4 pb-6 sm:space-y-5">
      {/* status banner */}
      <div className={cx('no-print flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[14px] border px-4 py-3',
        closed ? 'border-good/35 bg-good-soft' : 'border-line bg-surface-2/70')}>
        {closed ? <Lock className="size-5 shrink-0 text-good" /> : <BarChart3 className="size-5 shrink-0 text-ink-3" />}
        <div className="min-w-0 flex-1 basis-56 text-sm leading-snug">
          {closed ? (
            <><b className="text-good">Trip closed{trip.closedAt ? ` on ${fmtDateTime(trip.closedAt)}` : ''}.</b> <span className="text-ink-2">This is the final report — expenses are locked.</span></>
          ) : (
            <><b className="text-ink">Live preview.</b> <span className="text-ink-2">The final report is generated when the admin closes the trip.</span></>
          )}
        </div>
        {isAdmin && (closed ? (
          <Button size="sm" variant="secondary" icon={<Unlock className="size-4" />} loading={busy} onClick={() => doClose('open')}>Reopen</Button>
        ) : (
          <Button size="sm" variant="sea" icon={<Lock className="size-4" />} onClick={() => setConfirmClose(true)}>Close trip & settle</Button>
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
          {/* headline figures: one ticket, the total on the stub */}
          <section className="ticket lg:flex" aria-label="Trip totals">
            <div className="on-brand px-5 py-4 lg:w-[27%] lg:px-6 lg:py-5">
              <div className="label flex items-center gap-1.5"><Wallet className="size-3.5" />Total trip cost</div>
              <div className="num mt-1.5 font-display text-[46px] leading-none font-black tracking-[-0.01em]">{money(a.total)}</div>
              <div className="mt-2 text-xs font-medium text-ink-2">{fmtDate(trip.startDate)} – {fmtDate(trip.endDate)} · {cur}</div>
            </div>
            <div className="perf-h lg:hidden" aria-hidden />
            <div className="perf-v hidden lg:block" aria-hidden />
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-y-4 px-5 py-4 sm:grid-cols-4 lg:items-start lg:gap-0 lg:divide-x lg:divide-dashed lg:divide-line lg:px-0 lg:py-5">
              <Kpi icon={<Users className="size-3.5" />} label="Per person" value={money(Math.round(avg))} sub={`average of ${members.length} people`} />
              <Kpi icon={<Receipt className="size-3.5" />} label="Expenses" value={String(real.length)} sub={biggest ? `Biggest: ${biggest.title}` : undefined} />
              <Kpi icon={<CalendarDays className="size-3.5" />} label="Days" value={String(days)} sub={`${money(Math.round(a.total / Math.max(1, days)))} / day`} />
              <Kpi icon={<Trophy className="size-3.5" />} label="Top category" value={topCat?.name ?? '—'} sub={topCat ? `${topCat.pct.toFixed(0)}% · ${money(topCat.value)}` : undefined} />
            </div>
          </section>

          {/* per person */}
          <Card className="p-4 sm:p-5">
            <SectionTitle>Who paid vs. who consumed</SectionTitle>
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full text-sm max-[359px]:text-[13px]">
                <thead>
                  <tr className="border-b border-ink text-left">
                    <th className="label py-2 pr-2 font-medium">Person</th>
                    <th className="label py-2 text-right font-medium">Paid</th>
                    <th className="label py-2 text-right font-medium">Consumed</th>
                    <th className="label hidden py-2 text-right font-medium sm:table-cell">Settled</th>
                    <th className="label py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {personData.map((p) => {
                    const m = memberById.get(p.id);
                    return (
                      <tr key={p.id} className="border-b border-dashed border-line">
                        <td className="py-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex max-[359px]:hidden"><Avatar name={p.name} color={p.color} size={28} dim={m?.leftAt != null} /></span>
                            <span className="truncate text-[15px] font-semibold max-[359px]:text-sm">{p.name}</span>
                            {m?.leftAt != null && <Badge className="hidden sm:inline-flex">left</Badge>}
                          </div>
                        </td>
                        <td className="py-3 pl-2 text-right">{money(p.paid)}</td>
                        <td className="py-3 pl-2 text-right">{money(p.consumed)}</td>
                        <td className="hidden py-3 pl-2 text-right text-xs text-ink-3 sm:table-cell">
                          {p.sent || p.received ? <>{p.sent ? `sent ${money(p.sent)}` : ''}{p.sent && p.received ? ' · ' : ''}{p.received ? `got ${money(p.received)}` : ''}</> : '—'}
                        </td>
                        <td className={cx('py-3 pl-2 text-right', p.net > 0 ? 'text-good' : p.net < 0 ? 'text-bad' : 'text-ink-3')}>
                          {p.net === 0 ? <span className="font-semibold">settled</span> : <><span className="hidden text-xs font-medium sm:inline">{p.net > 0 ? 'gets ' : 'owes '}</span><span className="font-display text-[18px] leading-none font-extrabold max-[359px]:text-[15px]">{money(p.net, true)}</span></>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="text-[13px] text-ink-2">
                    <td className="label pt-3">Total</td>
                    <td className="num pt-3 text-right font-semibold">{money(personData.reduce((s, p) => s + p.paid, 0))}</td>
                    <td className="num pt-3 text-right font-semibold">{money(personData.reduce((s, p) => s + p.consumed, 0))}</td>
                    <td className="hidden sm:table-cell" />
                    <td className="pt-3 text-right text-xs text-ink-3">sums to {money(personData.reduce((s, p) => s + p.net, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
            {/* category donut */}
            <Card className="flex flex-col p-4 sm:p-5">
              <SectionTitle>Spending by category</SectionTitle>
              <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row sm:gap-6">
                <div className="relative size-48 shrink-0 lg:size-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={0} stroke={colors.surface} strokeWidth={categoryData.length > 1 ? 2 : 0} startAngle={90} endAngle={-270} {...draw}>
                        {categoryData.map((c) => <Cell key={c.key} fill={c.color} />)}
                      </Pie>
                      <Tooltip content={(p) => <Tip {...(p as TipProps)} label={undefined} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="label">Total</span>
                    <span className="num mt-1 font-display text-[26px] leading-none font-black">{compact(a.total)}</span>
                  </div>
                </div>
                <ul className="w-full space-y-2.5">
                  {categoryData.map((c) => {
                    const Icon = CATEGORY_META[c.key as Category]?.Icon;
                    return (
                      <li key={c.key} className="text-sm">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-7 items-center justify-center rounded-[8px] text-white" style={{ background: c.color }}>{Icon && <Icon className="size-3.5" />}</span>
                          <span className="font-semibold">{c.name}</span>
                          <span className="leader" aria-hidden />
                          <span className="num font-display text-[17px] leading-none font-extrabold">{money(c.value)}</span>
                          <span className="label num w-9 text-right">{c.pct.toFixed(0)}%</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Card>

            {/* paid vs consumed: two bars a person on one shared scale */}
            <Card className="flex flex-col p-4 sm:p-5">
              <SectionTitle className="mb-2">Paid vs. consumed</SectionTitle>
              <LegendKey items={[{ color: cInk, label: 'Paid' }, { color: cSpend, label: 'Consumed (their share)' }]} />
              <ul className="mt-4 flex flex-1 flex-col justify-around gap-4">
                {personData.map((p) => (
                  <li key={p.id} className="flex items-start gap-3">
                    <Avatar name={p.name} color={p.color} size={28} dim={memberById.get(p.id)?.leftAt != null} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] leading-none font-semibold">{p.name}</p>
                      {([['Paid', p.paid, 'bg-ink'], ['Consumed', p.consumed, 'bg-brand']] as const).map(([k, v, fill]) => (
                        <div key={k} className={cx('flex items-center gap-2.5', k === 'Paid' ? 'mt-2' : 'mt-1')}>
                          <div className="h-3 min-w-0 flex-1" aria-hidden>
                            <div className={cx('grow-x h-full min-w-[3px] rounded-r-[4px]', fill, v === 0 && 'opacity-30')} style={{ width: `${(v / personMax) * 100}%` }} />
                          </div>
                          <span className="num w-[76px] shrink-0 text-right text-[13px] leading-none text-ink-2"><span className="sr-only">{k} </span>{money(v)}</span>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* day-wise trend */}
          <Card className="p-4 sm:p-5">
            <SectionTitle className="mb-2" action={<Badge tone="neutral">{days} day{days === 1 ? '' : 's'}</Badge>}>Day-by-day spending</SectionTitle>
            <LegendKey items={[{ color: cSpend, label: 'Spent that day' }, { color: cInk, label: 'Running total', line: true }]} />
            <div className="mt-3 h-64 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dayData} margin={{ top: 22, right: 14, left: 0, bottom: 0 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke={colors.line} />
                  <XAxis dataKey="short" tickLine={false} axisLine={{ stroke: colors.ink3 }} minTickGap={6} height={38}
                    tick={(props) => {
                      const t = props as { x: number; y: number; payload: { value: string; index: number } };
                      return (
                        <g transform={`translate(${t.x},${t.y})`}>
                          {/* "D1" on phones and long trips, "Day 1" where there is room */}
                          <text className={days > 8 ? undefined : 'sm:hidden'} textAnchor="middle" y={11} fill={colors.ink2} fontSize={11} fontWeight={600} fontFamily="Archivo, sans-serif">{t.payload.value}</text>
                          {days <= 8 && <text className="max-sm:hidden" textAnchor="middle" y={11} fill={colors.ink2} fontSize={11} fontWeight={600} fontFamily="Archivo, sans-serif">{String(t.payload.value).replace(/^D(?=\d)/, 'Day ')}</text>}
                          <text className={days > 5 ? 'max-[359px]:hidden' : undefined} textAnchor="middle" y={25} fill={colors.ink3} fontSize={10} fontFamily="Archivo, sans-serif">{dayData[t.payload.index]?.date}</text>
                        </g>
                      );
                    }} />
                  <YAxis tick={axis} tickLine={false} axisLine={false} width={50} ticks={dayTicks} domain={[0, dayTicks[dayTicks.length - 1]]} tickFormatter={(v: number) => compact(v)} />
                  <Tooltip cursor={{ fill: colors.surface2, opacity: 0.55 }} content={(p) => {
                    const tp = p as TipProps & { payload?: ReadonlyArray<{ payload?: { label?: string } }> };
                    return <Tip {...tp} label={tp.payload?.[0]?.payload?.label} />;
                  }} />
                  <Area type="linear" dataKey="cumulative" stroke="none" fill={cInk} fillOpacity={0.06} tooltipType="none" activeDot={false} isAnimationActive={false} />
                  <Bar dataKey="amount" name="Spent that day" fill={cSpend} radius={[4, 4, 0, 0]} maxBarSize={44} {...draw}>
                    {/* only the biggest day is labelled; the tooltip and the table carry the rest */}
                    <LabelList dataKey="amount" content={(l) => {
                      const { x, y, width, index, value } = l as { x?: number; y?: number; width?: number; index?: number; value?: number };
                      if (index !== peakDay || !value || x == null || y == null || (width ?? 0) < 40) return null;
                      const cx0 = x + (width ?? 0) / 2;
                      // keep clear of the running-total line when the peak is the first day
                      const above = dayData[peakDay].cumulative > dayData[peakDay].amount;
                      return <text x={cx0} y={above ? y - 7 : y + 24} textAnchor="middle" {...figure} fill={above ? colors.ink : '#17181c'} fontSize={13}>{money(value)}</text>;
                    }} />
                  </Bar>
                  <Line type="linear" dataKey="cumulative" name="Running total" stroke={cInk} strokeWidth={2} isAnimationActive={false}
                    dot={{ r: 4, fill: cInk, stroke: colors.surface, strokeWidth: 2 }} activeDot={{ r: 5, fill: cInk, stroke: colors.surface, strokeWidth: 2 }}
                    label={(props) => {
                      const l = props as { x?: number; y?: number; index?: number; value?: number };
                      return l.index === dayData.length - 1 && l.x != null && l.y != null
                        ? <text key="end" x={Number(l.x) + 4} y={Number(l.y) - 11} textAnchor="end" {...figure}>{money(Number(l.value ?? 0))}</text>
                        : <g key={l.index} />;
                    }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {/* the same numbers as a table, for screen readers */}
            <div className="sr-only">
              <table>
                <caption>Spending per day and running total</caption>
                <thead><tr><th>Day</th><th>Spent</th><th>Running total</th></tr></thead>
                <tbody>{dayData.map((d) => <tr key={d.key}><td>{d.label}</td><td>{money(d.amount)}</td><td>{money(d.cumulative)}</td></tr>)}</tbody>
              </table>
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
          <p className="flex items-baseline gap-2 rounded-[10px] bg-surface-2 px-3.5 py-3 text-sm">
            <span className="label">Total</span><b className="num font-display text-2xl leading-none font-extrabold text-ink">{money(a.total)}</b>
            <span className="leader" aria-hidden /><span>{a.transfers.length} payment{a.transfers.length === 1 ? '' : 's'} to settle</span>
          </p>
          <p className="text-sm text-ink-3">You can reopen it later if something was missed.</p>
        </div>
      </Sheet>
    </div>
  );
}

function Kpi({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 pr-3 lg:px-5">
      <div className="label flex items-center gap-1.5">{icon}<span className="truncate">{label}</span></div>
      <div className="num mt-1.5 truncate font-display text-[28px] leading-none font-extrabold">{value}</div>
      {sub && <div className="mt-1.5 truncate text-xs text-ink-3" title={sub}>{sub}</div>}
    </div>
  );
}

/** Round axis steps (1, 2, 2.5 or 5 × a power of ten, in whole currency units) that cover max. */
function niceTicks(maxMinor: number, unit: number): number[] {
  const max = Math.max(1, maxMinor / unit);
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= raw) ?? raw;
  const n = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * step * unit));
}
