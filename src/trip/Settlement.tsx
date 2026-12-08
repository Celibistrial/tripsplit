import { ArrowRight, Check, Copy, HandCoins, MessageCircle, PartyPopper, Smartphone } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, Button, Card, SectionTitle, Sheet, cx, errorMessage, useToast } from '../components/ui';
import { addExpense } from '../lib/db';
import { formatMoney, fromMinor } from '../lib/money';
import { computeBalances, settle, type Transfer } from '../lib/settle';
import { useTripCtx } from './context';

// eslint-disable-next-line react-refresh/only-export-components
export function useSettlement() {
  const ctx = useTripCtx();
  return useMemo(() => {
    const balances = computeBalances(ctx.members.map((m) => m.id), ctx.expenses);
    const net = Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, v.net]));
    return { balances, ...settle(net) };
  }, [ctx.members, ctx.expenses]);
}

export default function SettlementPanel({ compact }: { compact?: boolean }) {
  const ctx = useTripCtx();
  const { trip, memberById } = ctx;
  const toast = useToast();
  const { transfers, exact } = useSettlement();
  const [confirm, setConfirm] = useState<Transfer | null>(null);
  const [saving, setSaving] = useState(false);

  const name = (id: string) => memberById.get(id)?.name ?? 'Someone';
  const money = (m: number) => formatMoney(m, trip.currency);

  const planText = useMemo(() => {
    const lines = transfers.map((t, i) => `${i + 1}. ${name(t.from)} pays ${name(t.to)} ${money(t.amount)}`);
    return `TripSplit · ${trip.name} — settlement plan\n${lines.length ? lines.join('\n') : 'Everyone is square!'}\n\n${location.origin}/t/${trip.id}/report`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transfers, trip.name, trip.id, trip.currency, memberById]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(planText);
      toast('Settlement plan copied', 'good');
    } catch {
      toast('Could not copy — select the text manually', 'bad');
    }
  };

  const record = async () => {
    if (!confirm) return;
    setSaving(true);
    try {
      await addExpense(trip.id, {
        kind: 'settlement',
        title: `${name(confirm.from)} paid ${name(confirm.to)}`,
        amount: confirm.amount,
        category: 'other',
        date: Date.now(),
        paidBy: confirm.from,
        splitType: 'equal',
        participants: [confirm.to],
      }, `${ctx.myName} recorded: ${name(confirm.from)} paid ${name(confirm.to)} ${money(confirm.amount)}`);
      toast('Payment recorded — balances updated for everyone', 'good');
      setConfirm(null);
    } catch (e) {
      toast(errorMessage(e), 'bad');
    } finally {
      setSaving(false);
    }
  };

  const shown = compact ? transfers.slice(0, 4) : transfers;

  // nothing to pay is good news in one line, not a second empty box under the report
  const body = transfers.length === 0 ? (
    <div className="flex items-center gap-3 rounded-[10px] bg-good-soft px-4 py-3 text-sm font-semibold text-good">
      <PartyPopper className="size-5 shrink-0" /> <span>All square! Nobody owes anybody.{!compact && <span className="font-medium"> Every balance is zero.</span>}</span>
    </div>
  ) : (
    <ul className="divide-y divide-dashed divide-line">
      {shown.map((t, i) => {
        const from = memberById.get(t.from);
        const to = memberById.get(t.to);
        const upi = to?.upi?.trim();
        const upiHref = upi && trip.currency === 'INR'
          ? `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(to?.name ?? '')}&am=${fromMinor(t.amount, 'INR').toFixed(2)}&cu=INR&tn=${encodeURIComponent(`TripSplit ${trip.name}`)}`
          : null;
        return (
          <li key={`${t.from}-${t.to}-${i}`} className={cx('flex items-center gap-x-3 gap-y-2 py-3 first:pt-1 last:pb-1', compact ? 'max-[380px]:flex-wrap' : 'max-sm:flex-wrap')}>
            <div className={cx('flex min-w-0 flex-1 items-center gap-2.5', compact ? 'max-[380px]:basis-full' : 'max-sm:basis-full')}>
              <span className="flex shrink-0 -space-x-2">
                <Avatar name={from?.name ?? '?'} color={from?.color ?? '#888'} size={compact ? 28 : 32} ring />
                <Avatar name={to?.name ?? '?'} color={to?.color ?? '#888'} size={compact ? 28 : 32} ring />
              </span>
              <div className="flex min-w-0 items-center text-[15px] leading-snug">
                <span className="truncate font-semibold">{from?.name ?? 'Someone'}</span>
                <ArrowRight className="mx-1 size-3.5 shrink-0 text-ink-3" aria-label="pays" />
                <span className="truncate font-semibold">{to?.name ?? 'Someone'}</span>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className={cx('num font-display leading-none font-extrabold', compact ? 'text-[20px]' : 'text-[22px]')}>{money(t.amount)}</span>
              {upiHref && (
                <a href={upiHref} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-sea-soft px-3 text-[13.5px] font-semibold text-sea hover:brightness-95" title={`Pay ${to?.name} via UPI (${upi})`}>
                  <Smartphone className="size-4" /> UPI
                </a>
              )}
              <Button size="sm" variant="secondary" icon={compact ? undefined : <Check className="size-4" />} onClick={() => setConfirm(t)}>
                {compact ? 'Paid' : 'Mark paid'}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <Card className={cx('min-w-0 p-4 sm:p-5', compact && 'rise rise-2')}>
      <SectionTitle
        action={transfers.length > 0 && !compact ? (
          <div className="no-print flex gap-1">
            <Button size="sm" variant="ghost" icon={<Copy className="size-4" />} onClick={copy}><span className="max-[359px]:sr-only">Copy</span></Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(planText)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13.5px] font-semibold text-good hover:bg-good-soft"
            >
              <MessageCircle className="size-4" /> <span className="max-[359px]:sr-only">WhatsApp</span>
            </a>
          </div>
        ) : compact && transfers.length > 0 ? <Badge>{transfers.length} payment{transfers.length === 1 ? '' : 's'}</Badge> : undefined}
      >
        <span className="flex items-center gap-2"><HandCoins className="size-5 text-ink-3" /> Settle up</span>
      </SectionTitle>

      {!compact && transfers.length > 0 && (
        <p className="mb-2 max-w-2xl text-sm text-ink-3">
          {exact
            ? <>This is the <b className="text-ink">minimum possible number of payments</b> (proved optimal) to settle every balance. Circular debts are cancelled out automatically.</>
            : <>A near-optimal plan (at most one payment fewer than the number of people with a balance).</>}
        </p>
      )}

      {body}

      {compact && transfers.length > 4 && (
        <Link to={`/t/${trip.id}/report`} className="tlink mt-3 inline-flex items-center gap-1 text-sm">See all {transfers.length} payments <ArrowRight className="size-4" /></Link>
      )}
      {compact && transfers.length > 0 && transfers.length <= 4 && (
        <Link to={`/t/${trip.id}/report`} className="tlink mt-3 inline-flex items-center gap-1 text-sm">Full report <ArrowRight className="size-4" /></Link>
      )}

      {ctx.closed && transfers.length > 0 && !compact && (
        <p className="mt-3 rounded-[10px] bg-surface-2 px-3 py-2 text-xs text-ink-2">
          The trip is closed, so expenses are locked. Pay each other (UPI or cash) and tap “Mark paid” as you go. Balances update for everyone.
        </p>
      )}

      <Sheet
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Record payment"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button className="flex-1" loading={saving} onClick={record} icon={<Check className="size-4" />}>Yes, it’s paid</Button>
          </div>
        }
      >
        {confirm && (
          <div className="py-2 text-center">
            <div className="flex items-center justify-center gap-3">
              <Avatar name={name(confirm.from)} color={memberById.get(confirm.from)?.color ?? '#888'} size={48} />
              <span className="flex w-16 items-center" aria-hidden>
                <span className="h-0 flex-1 border-t-2 border-dotted border-ink-3" /><ArrowRight className="size-4 text-ink-3" />
              </span>
              <Avatar name={name(confirm.to)} color={memberById.get(confirm.to)?.color ?? '#888'} size={48} />
            </div>
            <p className="mt-4 text-[15px] text-ink-2">
              Confirm that <b className="text-ink">{name(confirm.from)}</b> has paid <b className="text-ink">{name(confirm.to)}</b>
            </p>
            <p className="num mt-1 font-display text-5xl font-black">{money(confirm.amount)}</p>
            <p className="mx-auto mt-3 max-w-sm text-sm text-ink-3">This is saved as a settlement payment. It updates everyone’s balances but doesn’t count as trip spending.</p>
          </div>
        )}
      </Sheet>
    </Card>
  );
}
