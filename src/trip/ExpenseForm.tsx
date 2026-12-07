import { AlertTriangle, Check, ChevronDown, Lock, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { Avatar, Badge, Button, cx, ErrorBox, errorMessage, Field, Input, Segmented, Select, Sheet, Textarea, useToast } from '../components/ui';
import { addExpense, ConflictError, deleteExpense, newId, quick, updateExpense } from '../lib/db';
import { convertMinor, getRate } from '../lib/fx';
import { CATEGORY_META, dayLabel, fmtDate, fmtDateTime, fromLocalInput, toLocalInput } from '../lib/meta';
import { CURRENCIES, decimalsOf, formatMoney, fromMinor, toMinor } from '../lib/money';
import { computeShares, isActiveAt } from '../lib/split';
import { CATEGORIES, type Category, type Expense, type Member, type SplitType } from '../lib/types';
import { useTripCtx, type ExpensePreset } from './context';

const GUESS: [RegExp, Category][] = [
  [/hotel|hostel|stay|room|airbnb|resort|camp|lodge|night/i, 'stay'],
  [/dinner|lunch|breakfast|food|cafe|café|restaurant|chai|tea|coffee|snack|drinks?|dhaba|thali|pizza|biryani/i, 'food'],
  [/cab|taxi|uber|ola|train|bus|flight|fuel|petrol|diesel|toll|auto|metro|rental|scooter|bike|parking|ticket.*(train|bus)/i, 'transport'],
  [/ticket|entry|fort|museum|tour|guide|boat|safari|trek|show|park|ride|activity/i, 'activities'],
  [/shop|market|souvenir|gift|clothes|bazaar|mall/i, 'shopping'],
];

type Vals = Record<string, string>;

interface Props { open: boolean; expense: Expense | null; preset?: ExpensePreset; onClose: () => void }

/** The parent passes a fresh `key` each time it opens the sheet, so the form state starts clean. */
export default function ExpenseForm(props: Props) {
  if (!props.open) return null;
  return <ExpenseFormBody {...props} />;
}

function ExpenseFormBody({ open, expense, preset, onClose }: Props) {
  const ctx = useTripCtx();
  const { trip, members, me, isAdmin } = ctx;
  const toast = useToast();
  const cur = trip.currency;
  const isSettlement = (expense?.kind ?? preset?.kind) === 'settlement';
  // a closed trip locks expenses, but new payments can still be recorded to settle up
  const locked = ctx.closed && (!isSettlement || !!expense);
  const [id] = useState(() => expense?.id ?? newId());
  const [base, setBase] = useState<Expense | null>(expense);

  const init = (e: Expense | null) => ({
    title: e?.title ?? preset?.title ?? '',
    amount: e ? String(fromMinor(e.originalAmount ?? e.amount, e.originalCurrency ?? cur)) : preset?.amount ? String(fromMinor(preset.amount, cur)) : '',
    currency: e?.originalCurrency ?? cur,
    rate: e?.fxRate ? String(e.fxRate) : '',
    category: (e?.category ?? GUESS.find(([re]) => re.test(preset?.title ?? ''))?.[1] ?? 'food') as Category,
    categoryTouched: !!e,
    date: toLocalInput(e?.date ?? Date.now()),
    /** exact timestamp, kept until the user edits the date field */
    exactDate: (e?.date ?? Date.now()) as number | null,
    paidBy: e?.paidBy ?? preset?.paidBy ?? me?.id ?? members[0]?.id ?? '',
    splitType: (e?.splitType ?? 'equal') as SplitType,
    participants: new Set<string>(e?.participants ?? (preset?.to ? [preset.to] : [])),
    participantsTouched: !!e || !!preset?.to,
    overrides: new Set<string>(e?.overrides ?? []),
    vals: Object.fromEntries(Object.entries(e?.splitValues ?? {}).map(([k, v]) => [k, e?.splitType === 'exact' ? String(fromMinor(v, cur)) : String(v)])) as Vals,
    isFixed: e?.isFixed ?? preset?.isFixed ?? false,
    notes: e?.notes ?? '',
  });
  const [f, setF] = useState(() => init(expense));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictError | null>(null);
  const [rateState, setRateState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const patch = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const dateMs = f.exactDate ?? fromLocalInput(f.date) ?? Date.now();
  const activeAt = (m: Member) => isActiveAt(m, dateMs);

  // Late-joiner rule: by default only people active on the expense date are in the split.
  useEffect(() => {
    if (f.participantsTouched || isSettlement) return;
    setF((x) => ({ ...x, participants: new Set(members.filter((m) => isActiveAt(m, dateMs)).map((m) => m.id)), overrides: new Set() }));
  }, [dateMs, members, f.participantsTouched, isSettlement]);

  // Foreign currency → fetch an exchange rate (falls back to manual entry)
  useEffect(() => {
    if (f.currency === cur || (expense?.originalCurrency === f.currency && f.rate)) return;
    let cancelled = false;
    setRateState('loading');
    getRate(f.currency, cur).then((r) => {
      if (cancelled) return;
      if (r) { patch({ rate: String(+r.toFixed(6)) }); setRateState('idle'); } else setRateState('failed');
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.currency, cur]);

  const origMinor = toMinor(f.amount, f.currency);
  const rate = f.currency === cur ? 1 : Number(f.rate);
  const amount = origMinor == null ? null : f.currency === cur ? origMinor : rate > 0 ? convertMinor(origMinor, rate, decimalsOf(f.currency), decimalsOf(cur)) : null;

  const participants = members.filter((m) => f.participants.has(m.id)).map((m) => m.id);
  const splitValues = useMemo(() => {
    if (f.splitType === 'equal') return null;
    const out: Record<string, number> = {};
    for (const pid of participants) {
      const raw = f.vals[pid] ?? '';
      if (f.splitType === 'exact') out[pid] = toMinor(raw || '0', cur) ?? NaN;
      else out[pid] = raw === '' ? (f.splitType === 'shares' ? 1 : 0) : Number(raw);
    }
    return out;
  }, [f.splitType, f.vals, participants.join(','), cur]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = amount ? computeShares({ id, amount, splitType: isSettlement ? 'equal' : f.splitType, participants, splitValues: isSettlement ? null : splitValues }) : null;

  const exactAssigned = f.splitType === 'exact' && splitValues ? Object.values(splitValues).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) : 0;
  const pctAssigned = f.splitType === 'percent' && splitValues ? Object.values(splitValues).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) : 0;

  const toggle = (m: Member) => {
    const inactive = !activeAt(m);
    if (inactive && !isAdmin && !f.participants.has(m.id)) {
      toast(`${m.name} wasn't on the trip at that time. Only an admin can add them to this expense.`, 'bad');
      return;
    }
    const p = new Set(f.participants), o = new Set(f.overrides);
    if (p.has(m.id)) { p.delete(m.id); o.delete(m.id); } else { p.add(m.id); if (inactive) o.add(m.id); }
    patch({ participants: p, overrides: o, participantsTouched: true });
  };

  const onTitle = (title: string) => {
    const g = GUESS.find(([re]) => re.test(title));
    patch(f.categoryTouched || !g ? { title } : { title, category: g[1] });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!isSettlement && !f.title.trim()) return setErr('Give the expense a name, e.g. “Dinner”.');
    if (origMinor == null || origMinor <= 0) return setErr('Enter an amount greater than zero.');
    if (amount == null) return setErr('Enter a valid exchange rate.');
    if (!f.paidBy) return setErr('Who paid?');
    if (!result) return setErr('Check the amount.');
    if (!result.ok) return setErr(result.error);
    const badInactive = participants.filter((pid) => { const m = ctx.memberById.get(pid); return m && !isActiveAt(m, dateMs) && !f.overrides.has(pid); });
    if (badInactive.length && !isAdmin) return setErr('Some people in the split were not on the trip on this date. Ask an admin to include them.');
    const payer = ctx.memberById.get(f.paidBy)?.name ?? 'Someone';
    const data: Omit<Expense, 'id' | 'version' | 'createdAt' | 'updatedAt' | 'createdBy'> = {
      kind: isSettlement ? 'settlement' : 'expense',
      title: isSettlement ? (f.title.trim() || `${payer} paid ${ctx.memberById.get(participants[0])?.name ?? ''}`) : f.title.trim(),
      amount,
      originalAmount: f.currency === cur ? null : origMinor,
      originalCurrency: f.currency === cur ? null : f.currency,
      fxRate: f.currency === cur ? null : rate,
      category: isSettlement ? 'other' : f.category,
      date: dateMs,
      paidBy: f.paidBy,
      splitType: isSettlement ? 'equal' : f.splitType,
      participants,
      splitValues: isSettlement || f.splitType === 'equal' ? null : splitValues,
      overrides: [...f.overrides].filter((o) => f.participants.has(o)),
      isFixed: !isSettlement && f.isFixed,
      notes: f.notes.trim(),
    };
    setBusy(true);
    try {
      const money = formatMoney(amount, cur);
      if (base) {
        if (!navigator.onLine) {
          setErr('Editing a saved expense needs a connection, so nobody else\'s changes get overwritten. Your edit is still here. Save again once you\'re back online.');
          return;
        }
        await updateExpense(trip.id, base.id, base.version ?? 1, data, `${ctx.myName} edited “${data.title}” (${money})`);
        toast('Expense updated', 'good');
      } else {
        // don't wait for the server — Firestore applies it locally at once and syncs in the background (works offline)
        const p = addExpense(trip.id, data, isSettlement ? `${payer} paid ${ctx.memberById.get(participants[0])?.name} ${money}` : `${ctx.myName} added “${data.title}” · ${money} paid by ${payer}`, id);
        p.catch((e2) => toast(errorMessage(e2), 'bad'));
        await Promise.race([p, new Promise((r) => setTimeout(r, 1200))]);
        toast(isSettlement ? 'Payment recorded' : `Added · ${money} split ${participants.length} ways`, 'good');
      }
      onClose();
    } catch (e2) {
      if (e2 instanceof ConflictError) setConflict(e2);
      else setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!base || !confirm(`Delete “${base.title}”? This affects everyone's balances.`)) return;
    setBusy(true);
    try {
      await quick(deleteExpense(trip.id, base, ctx.myName), (e2) => toast(errorMessage(e2), 'bad'));
      toast('Expense deleted');
      onClose();
    } catch (e2) {
      setErr(errorMessage(e2));
      setBusy(false);
    }
  };

  const loadLatest = () => {
    if (!conflict) return;
    setBase(conflict.latest);
    setF(init(conflict.latest));
    setConflict(null);
  };
  const keepMine = () => {
    if (!conflict?.latest) return;
    setBase(conflict.latest); // retry on top of the latest version, keeping my values
    setConflict(null);
  };

  const shares = result?.ok ? result.shares : {};
  const memberRows = [...members].sort((a, b) => Number(activeAt(b)) - Number(activeAt(a)));

  return (
    <Sheet open={open} onClose={onClose} wide
      title={isSettlement ? 'Record a payment' : base ? 'Edit expense' : 'Add expense'}
      footer={
        <div className="flex items-center gap-2">
          {base && !locked && <Button type="button" variant="danger" size="lg" className="px-4" icon={<Trash2 className="size-4" />} onClick={remove} disabled={busy} aria-label="Delete expense"><span className="hidden sm:inline">Delete</span></Button>}
          <Button form="expense-form" type="submit" size="lg" className="num min-w-0 flex-1 px-3" loading={busy} disabled={locked} icon={locked ? <Lock className="size-4" /> : <Check className="size-[18px]" strokeWidth={3} />}>
            {locked ? 'Trip is closed' : amount && result?.ok ? `${base ? 'Save' : isSettlement ? 'Record' : 'Add'} · ${formatMoney(amount, cur)}${isSettlement ? '' : ` ÷ ${participants.length}`}` : base ? 'Save changes' : 'Add expense'}
          </Button>
        </div>
      }>
      <form id="expense-form" onSubmit={submit} className="space-y-5">
        {conflict && (
          <div className="rounded-[10px] border border-warn/40 bg-warn-soft p-3 text-sm text-warn">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 shrink-0" /> {conflict.message}</p>
            {conflict.latest && <p className="mt-1">Latest: “{conflict.latest.title}” · {formatMoney(conflict.latest.amount, cur)} paid by {ctx.memberById.get(conflict.latest.paidBy)?.name}. Nothing was lost; choose what to keep.</p>}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {conflict.latest && <Button type="button" size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={loadLatest}>Load their version</Button>}
              {conflict.latest && <Button type="button" size="sm" variant="secondary" onClick={keepMine}>Keep mine, then save again</Button>}
              {!conflict.latest && <Button type="button" size="sm" variant="secondary" onClick={onClose}>Close</Button>}
            </div>
          </div>
        )}

        {/* amount: the price printed on the ticket */}
        <div>
          <div className="flex items-stretch rounded-[14px] border-[1.5px] border-line-strong bg-surface transition focus-within:ring-[3px] focus-within:ring-brand/55">
            <Select aria-label="Currency" value={f.currency} onChange={(e) => patch({ currency: e.target.value })}
              className="w-[86px] shrink-0 rounded-r-none border-0 bg-transparent bg-[right_8px_center] py-0 pr-7 pl-3.5 font-mono text-[13px] font-semibold focus:ring-0">
              {Object.keys(CURRENCIES).map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <span className="my-2.5 border-l-2 border-dashed border-line" aria-hidden />
            <Input
              aria-label="Amount" inputMode="decimal" placeholder="0" data-autofocus={!base ? '' : undefined}
              value={f.amount} onChange={(e) => patch({ amount: e.target.value })}
              className="num h-16 min-w-0 flex-1 rounded-l-none border-0 bg-transparent px-3.5 py-0 font-display text-[44px] leading-none font-black tracking-[-0.01em] placeholder:text-ink-3/45 focus:ring-0"
            />
          </div>
          {f.currency !== cur && (
            <div className="mt-2 grid grid-cols-2 items-end gap-2 rounded-[10px] bg-surface-2 p-3">
              <Field label={`1 ${f.currency} = ? ${cur}`} hint={rateState === 'loading' ? 'Fetching live rate…' : rateState === 'failed' ? 'Live rate unavailable — enter it manually' : 'Live ECB rate, editable'}>
                <Input inputMode="decimal" value={f.rate} onChange={(e) => patch({ rate: e.target.value })} placeholder="83.2" />
              </Field>
              <p className="pb-6 text-right text-sm text-ink-2">= <b className="num font-display text-xl font-extrabold text-ink">{amount != null ? formatMoney(amount, cur) : '—'}</b></p>
            </div>
          )}
        </div>

        {!isSettlement && (
          <div className="space-y-2.5">
            <Field label="What was it for?">
              <Input placeholder="Dinner at Chokhi Dhani" value={f.title} onChange={(e) => onTitle(e.target.value)} maxLength={80} />
            </Field>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6" role="group" aria-label="Category">
              {CATEGORIES.map((c) => {
                const { Icon, label, color } = CATEGORY_META[c];
                const on = f.category === c;
                return (
                  <button type="button" key={c} onClick={() => patch({ category: c, categoryTouched: true })} aria-pressed={on}
                    className={cx('flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-[10px] border px-1 text-[12.5px] font-semibold transition duration-150',
                      on ? 'border-ink bg-ink text-bg' : 'border-line text-ink-2 hover:border-ink-3')}>
                    <Icon className={cx('size-4 shrink-0', !on && 'tint-fg')} style={{ '--c': color } as CSSProperties} /> <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={isSettlement ? 'Who paid' : 'Paid by'}>
            <Select value={f.paidBy} onChange={(e) => patch({ paidBy: e.target.value })}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === me?.id ? ' (you)' : ''}</option>)}
            </Select>
          </Field>
          {isSettlement ? (
            <Field label="Paid to">
              <Select value={participants[0] ?? ''} onChange={(e) => patch({ participants: new Set([e.target.value]), participantsTouched: true })}>
                <option value="" disabled>Choose…</option>
                {members.filter((m) => m.id !== f.paidBy).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
          ) : (
            <Field label="When" hint={dayLabel(dateMs, trip.startDate) === 'Before the trip' ? 'Before the trip starts (pre-booking)' : `${dayLabel(dateMs, trip.startDate)} of the trip`}>
              <Input type="datetime-local" value={f.date} onChange={(e) => patch({ date: e.target.value, exactDate: null })} required />
            </Field>
          )}
        </div>

        {!isSettlement && (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="label">Split between</p>
              <Segmented size="sm" value={f.splitType} onChange={(v) => patch({ splitType: v, vals: {} })} className="w-full sm:w-[300px]"
                options={[{ value: 'equal', label: 'Equal' }, { value: 'exact', label: 'Exact' }, { value: 'shares', label: 'Shares' }, { value: 'percent', label: '%' }]} />
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-[12px] border border-line">
              {memberRows.map((m) => {
                const on = f.participants.has(m.id);
                const inactive = !activeAt(m);
                const why = m.joinedAt > dateMs ? `Joined ${fmtDate(m.joinedAt)} (${dayLabel(m.joinedAt, trip.startDate)})` : m.leftAt != null && m.leftAt <= dateMs ? `Left ${fmtDateTime(m.leftAt)}` : '';
                return (
                  <li key={m.id} className={cx('flex items-center gap-3 px-3 transition-colors', inactive && !on && 'bg-surface-2/60')}>
                    <button type="button" onClick={() => toggle(m)} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 text-left" aria-pressed={on}>
                      <span className={cx('flex size-[22px] shrink-0 items-center justify-center rounded-[7px] border-[1.5px] transition', on ? 'border-ink bg-ink text-bg' : 'border-ink-3/70')}>
                        {on && <Check className="tick size-3.5" strokeWidth={3.5} />}
                      </span>
                      <Avatar name={m.name} color={m.color} size={30} dim={inactive && !on} />
                      <span className="min-w-0">
                        <span className={cx('block truncate text-[15px] leading-tight font-semibold', !on && 'text-ink-2')}>{m.name}{m.id === me?.id && <span className="font-normal text-ink-3"> (you)</span>}</span>
                        {on && f.splitType !== 'equal' && shares[m.id] != null && <span className="num block text-xs text-ink-3 sm:hidden">{formatMoney(shares[m.id], cur)}</span>}
                        {inactive && <span className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-ink-3">{why}{on && <Badge tone="warn" className="ml-1"><ShieldCheck className="size-3" />admin override</Badge>}{!on && isAdmin && ' · tap to include anyway'}</span>}
                      </span>
                    </button>
                    {on && f.splitType !== 'equal' && (
                      <Input
                        aria-label={`${m.name} ${f.splitType}`}
                        inputMode="decimal"
                        className="num h-10 w-24 py-0 text-right font-semibold"
                        placeholder={f.splitType === 'shares' ? '1' : '0'}
                        value={f.vals[m.id] ?? ''}
                        onChange={(e) => patch({ vals: { ...f.vals, [m.id]: e.target.value } })}
                      />
                    )}
                    {on && (
                      <span className={cx('num w-[88px] shrink-0 text-right font-display text-[19px] leading-none font-extrabold', f.splitType !== 'equal' && 'hidden sm:block')}>
                        {shares[m.id] != null ? formatMoney(shares[m.id], cur) : '—'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-1 flex items-center gap-1 text-[13px]">
              <button type="button" className="-ml-2 h-10 rounded-lg px-2 font-semibold text-ink underline decoration-brand decoration-2 underline-offset-4" onClick={() => patch({ participants: new Set(members.filter(activeAt).map((m) => m.id)), overrides: new Set(), participantsTouched: true })}>Everyone on the trip then</button>
              <span className="text-ink-3" aria-hidden>·</span>
              <button type="button" className="h-10 rounded-lg px-2 font-semibold text-ink-3 hover:text-ink" onClick={() => patch({ participants: new Set(), overrides: new Set(), participantsTouched: true })}>Clear</button>
            </div>
            {f.splitType === 'exact' && amount != null && (
              <p className={cx('mt-1 text-[13px] font-semibold', exactAssigned === amount ? 'text-good' : 'text-warn')}>
                {exactAssigned === amount ? 'Every rupee is assigned ✓' : exactAssigned < amount ? `${formatMoney(amount - exactAssigned, cur)} left to assign` : `${formatMoney(exactAssigned - amount, cur)} over the total`}
              </p>
            )}
            {f.splitType === 'percent' && (
              <p className={cx('mt-1 text-[13px] font-semibold', Math.abs(pctAssigned - 100) < 1e-6 ? 'text-good' : 'text-warn')}>{+pctAssigned.toFixed(4)}% of 100% assigned</p>
            )}
            {f.splitType === 'equal' && result?.ok && participants.length > 1 && amount != null && amount % participants.length !== 0 && (
              <p className="mt-1 text-xs text-ink-3">Doesn't divide evenly, so the leftover paisa goes to one person. Shares still add up to exactly {formatMoney(amount, cur)}.</p>
            )}
          </div>
        )}

        {!isSettlement && (
          <details className="group rounded-[12px] border border-line" open={f.isFixed || !!f.notes}>
            <summary className="flex h-11 cursor-pointer list-none items-center justify-between rounded-[12px] px-3.5 text-sm font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">
              More options <ChevronDown className="size-4 text-ink-3 transition group-open:rotate-180" />
            </summary>
            <div className="space-y-3 border-t border-dashed border-line px-3.5 py-3">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-[var(--ink)]" checked={f.isFixed} onChange={(e) => patch({ isFixed: e.target.checked })} />
                <span className="text-sm leading-snug"><b>Fixed / pre-booked cost</b><br /><span className="text-ink-3">Hotel bookings, rentals or tickets known in advance. Pick exactly who must pay.</span></span>
              </label>
              <Field label="Notes"><Textarea value={f.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="Optional" maxLength={300} /></Field>
            </div>
          </details>
        )}

        {err && <ErrorBox>{err}</ErrorBox>}
      </form>
    </Sheet>
  );
}
