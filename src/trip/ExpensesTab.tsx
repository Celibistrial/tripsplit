import { AlertTriangle, Plus, Receipt, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Button, Card, cx, EmptyState, errorMessage, Input, Select, useToast } from '../components/ui';
import { CATEGORY_META, dayLabel, fmtDate, plural } from '../lib/meta';
import { formatMoney } from '../lib/money';
import { dayKey } from '../lib/settle';
import { computeShares, eligibilityIssues, removeParticipant } from '../lib/split';
import { applyMemberChange } from '../lib/db';
import { CATEGORIES, type Expense } from '../lib/types';
import { useTripCtx } from './context';
import { ExpenseRow } from './Overview';

export default function ExpensesTab() {
  const ctx = useTripCtx();
  const { expenses, members, trip } = ctx;
  const cur = trip.currency;
  const toast = useToast();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [who, setWho] = useState<string>('all');
  const [kind, setKind] = useState<'all' | 'fixed' | 'payments'>('all');

  const filtered = useMemo(() => expenses.filter((e) => {
    if (q && !e.title.toLowerCase().includes(q.toLowerCase()) && !(e.notes ?? '').toLowerCase().includes(q.toLowerCase())) return false;
    if (cat !== 'all' && (e.kind === 'settlement' || e.category !== cat)) return false;
    if (who !== 'all' && e.paidBy !== who && !e.participants.includes(who)) return false;
    if (kind === 'fixed' && !e.isFixed) return false;
    if (kind === 'payments' && e.kind !== 'settlement') return false;
    return true;
  }), [expenses, q, cat, who, kind]);

  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of filtered) {
      const k = dayKey(e.date);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()];
  }, [filtered]);

  const resolve = async (e: Expense, ids: string[], mode: 'remove' | 'keep') => {
    let cur: Expense = e;
    let patch: Partial<Expense> = {};
    for (const id of ids) {
      const r = mode === 'remove' ? removeParticipant(cur, id) : null;
      const p = r ?? { overrides: [...new Set([...(cur.overrides ?? []), id])] };
      cur = { ...cur, ...p };
      patch = { ...patch, ...p };
    }
    const names = ids.map((i) => ctx.memberById.get(i)?.name).join(', ');
    try {
      await applyMemberChange(trip.id, null, [{ e, patch }], mode === 'remove' ? `${ctx.myName} removed ${names} from “${e.title}”` : `${ctx.myName} kept ${names} in “${e.title}” (admin override)`);
      toast(mode === 'remove' ? `Re-split without ${names}` : 'Marked as admin override', 'good');
    } catch (err) { toast(errorMessage(err), 'bad'); }
  };

  const issues = useMemo(() => new Map(expenses.map((e) => [e.id, eligibilityIssues(e, members)])), [expenses, members]);
  const total = filtered.filter((e) => e.kind !== 'settlement').reduce((a, e) => a + e.amount, 0);
  const whoName = who !== 'all' ? ctx.memberById.get(who)?.name : null;
  const whoShare = useMemo(() => {
    if (who === 'all') return null;
    // that person's consumed share within the filtered list
    let s = 0;
    for (const e of filtered) {
      if (e.kind === 'settlement' || !e.participants.includes(who)) continue;
      const r = computeShares(e);
      if (r.ok) s += r.shares[who] ?? 0;
    }
    return s;
  }, [filtered, who]);

  if (expenses.length === 0) {
    return (
      <div className="rise">
        <EmptyState icon={<Receipt className="size-5" />} title="No expenses yet"
          body="Add hotel bookings and tickets up front as fixed costs, then log food, cabs and the rest as you go."
          action={!ctx.closed && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button icon={<Plus className="size-4" />} onClick={() => ctx.openExpense()}>Add expense</Button>
              <Button variant="secondary" onClick={() => ctx.openExpense(null, { isFixed: true, title: 'Hotel booking' })}>Add a fixed cost</Button>
            </div>
          )} />
      </div>
    );
  }

  return (
    <div className="rise space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search expenses" className="pl-9" aria-label="Search expenses" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="!w-auto" aria-label="Category filter">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}
        </Select>
        <Select value={who} onChange={(e) => setWho(e.target.value)} className="!w-auto" aria-label="Person filter">
          <option value="all">Everyone</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'fixed', 'payments'] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={cx('rounded-full border px-3 py-1 text-xs font-semibold transition', kind === k ? 'border-ink bg-ink text-bg' : 'border-line text-ink-2 hover:bg-surface-2')}>
            {k === 'all' ? 'All' : k === 'fixed' ? 'Fixed / pre-booked' : 'Payments'}
          </button>
        ))}
        <p className="ml-auto text-sm text-ink-3">
          {plural(filtered.length, 'item')} · <b className="num text-ink">{formatMoney(total, cur)}</b>
          {whoName && whoShare != null && <> · {whoName}'s share <b className="num text-ink">{formatMoney(whoShare, cur)}</b></>}
        </p>
      </div>

      {groups.length === 0 ? (
        <EmptyState icon={<Search className="size-5" />} title="Nothing matches" body="Try clearing the filters." action={<Button variant="secondary" size="sm" onClick={() => { setQ(''); setCat('all'); setWho('all'); setKind('all'); }}>Clear filters</Button>} />
      ) : groups.map(([day, list]) => {
        const dayTotal = list.filter((e) => e.kind !== 'settlement').reduce((a, e) => a + e.amount, 0);
        return (
          <Card key={day} className="p-2 sm:p-3">
            <div className="flex items-baseline justify-between px-2 pt-1 pb-2">
              <p className="font-display font-bold">{dayLabel(list[0].date, trip.startDate)} <span className="font-sans text-sm font-normal text-ink-3">· {fmtDate(list[0].date, { weekday: 'short', day: 'numeric', month: 'short' })}</span></p>
              <p className="num text-sm font-semibold text-ink-2">{formatMoney(dayTotal, cur)}</p>
            </div>
            <ul>
              {list.map((e) => {
                const iss = issues.get(e.id) ?? [];
                return (
                  <div key={e.id}>
                    <ExpenseRow e={e} />
                    {iss.length > 0 && (
                      <div className="mx-2 mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-warn-soft px-2 py-1.5 text-xs text-warn">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span className="min-w-0 flex-1">Includes {iss.map((i) => `${ctx.memberById.get(i.memberId)?.name} (${i.reason === 'not-joined' ? 'had not joined yet' : 'had left'})`).join(', ')}.{!ctx.isAdmin && ' An admin can fix this.'}</span>
                        {ctx.isAdmin && !ctx.closed && (
                          <span className="flex gap-1.5">
                            <button className="rounded-md bg-surface px-2 py-0.5 font-semibold text-ink" onClick={() => resolve(e, iss.map((i) => i.memberId), 'remove')}>Remove</button>
                            <button className="rounded-md px-2 py-0.5 font-semibold" onClick={() => resolve(e, iss.map((i) => i.memberId), 'keep')}>Keep</button>
                          </span>
                        )}
                      </div>
                    )}
                    {(e.overrides?.length ?? 0) > 0 && (
                      <p className="mx-2 mb-1 text-[11px] text-ink-3"><Badge tone="warn">Admin override</Badge> {e.overrides!.map((o) => ctx.memberById.get(o)?.name).join(', ')} included despite not being on the trip that day</p>
                    )}
                  </div>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
