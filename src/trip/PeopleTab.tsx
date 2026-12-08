import { CalendarClock, Crown, LogOut, Pencil, Settings, Share2, Smartphone, Trash2, UserPlus, UserRoundCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Avatar, Badge, Button, Card, ErrorBox, errorMessage, Field, IconButton, Input, SectionTitle, Sheet, useToast } from '../components/ui';
import { addPlaceholderMember, applyMemberChange, removeMember, setRole, updateMember, updateTrip } from '../lib/db';
import { eligibilityIssues, removeParticipant } from '../lib/split';
import type { Expense } from '../lib/types';
import { dayLabel, fmtDateTime, fromDateInput, fromLocalInput, toDateInput, toLocalInput, tripDay } from '../lib/meta';
import { formatMoney, fromMinor, toMinor } from '../lib/money';
import type { Member } from '../lib/types';
import { useTripCtx } from './context';
import { useSettlement } from './Settlement';

export default function PeopleTab({ onInvite }: { onInvite: () => void }) {
  const ctx = useTripCtx();
  const { members, trip, isAdmin, me, expenses } = ctx;
  const { balances } = useSettlement();
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const now = Date.now();

  return (
    <div className="rise space-y-4 sm:space-y-5">
      {/* invite ticket: the join code is the stub */}
      <section className="ticket sm:flex">
        <div className="min-w-0 flex-1 px-5 py-4 sm:px-6 sm:py-5">
          <p className="font-display text-[26px] leading-none font-extrabold">Invite people any time</p>
          <p className="mt-2 max-w-md text-sm text-ink-3">Share code <b className="font-mono tracking-widest text-ink sm:hidden">{trip.joinCode}</b><span className="max-sm:hidden">or link</span>. People who join mid-trip are only charged from their join time.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon={<Share2 className="size-4" />} onClick={onInvite}>Invite</Button>
            {isAdmin && <Button variant="secondary" icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>Add person</Button>}
          </div>
        </div>
        <div className="perf-v hidden sm:block" aria-hidden />
        <div className="on-brand hidden w-60 shrink-0 flex-col justify-between px-6 py-5 sm:flex">
          <div>
            <p className="label">Join code</p>
            <p className="mt-1 font-mono text-[28px] leading-none font-bold tracking-[0.14em]">{trip.joinCode}</p>
          </div>
          <div className="barcode mt-4 h-7 w-full text-ink opacity-80" aria-hidden />
        </div>
      </section>

      <Card className="p-2 sm:p-3">
        <SectionTitle className="mb-1 px-2 pt-2" action={isAdmin && <Button size="sm" variant="ghost" icon={<Settings className="size-4" />} onClick={() => setSettings(true)}>Trip settings</Button>}>
          {members.length} {members.length === 1 ? 'person' : 'people'}
        </SectionTitle>
        <ul className="divide-y divide-dashed divide-line">
          {members.map((m) => {
            const left = m.leftAt != null && m.leftAt <= now;
            const leaving = m.leftAt != null && m.leftAt > now;
            const notYet = m.joinedAt > now;
            const b = balances[m.id];
            const canEdit = isAdmin || m.id === me?.id;
            return (
              <li key={m.id} className="flex items-center gap-3 px-2 py-3.5">
                <Avatar name={m.name} color={m.color} size={42} dim={left} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-base leading-tight font-semibold">
                    {m.name}{m.id === me?.id && <span className="font-normal text-ink-3">(you)</span>}
                    {m.role === 'admin' && <Badge tone="brand"><Crown className="size-3" /> Admin</Badge>}
                    {left && <Badge tone="warn">Left</Badge>}
                    {leaving && <Badge tone="warn">Leaving</Badge>}
                    {notYet && <Badge tone="sea">Joining later</Badge>}
                    {!m.uid && <Badge>Not on the app yet</Badge>}
                  </p>
                  <p className="mt-1 text-xs leading-snug text-ink-3">
                    Joined {fmtDateTime(m.joinedAt)} ({dayLabel(m.joinedAt, trip.startDate)})
                    {m.leftAt != null && <> · {left ? 'left' : 'leaves'} {fmtDateTime(m.leftAt)} ({dayLabel(m.leftAt, trip.startDate)})</>}
                    {m.upi && <> · UPI {m.upi}</>}
                  </p>
                </div>
                {b && (
                  <div className="hidden text-right sm:block">
                    <p className={`num font-display text-[19px] leading-none font-extrabold ${b.net > 0 ? 'text-good' : b.net < 0 ? 'text-bad' : 'text-ink-3'}`}>{formatMoney(b.net, trip.currency, { sign: true })}</p>
                    <p className="mt-1 text-xs text-ink-3">paid {formatMoney(b.paid, trip.currency, { compact: true })}</p>
                  </div>
                )}
                {canEdit && <IconButton label={`Edit ${m.name}`} onClick={() => setEditing(m)}><Pencil className="size-4" /></IconButton>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="p-4 sm:p-5">
        <p className="font-display text-[22px] leading-none font-extrabold">How joining and leaving works</p>
        <ul className="mt-3 grid gap-x-8 gap-y-2.5 text-sm leading-snug text-ink-2 sm:grid-cols-2">
          {[
            <>New expenses only include people who were on the trip at the expense's date and time.</>,
            <>People marked as left are not charged for anything after they leave.</>,
            <>Admins can still include someone in an earlier expense on purpose. It's shown as an <Badge tone="warn">Admin override</Badge>.</>,
            <>Friends who aren't on the app can be added by an admin. When they open the invite link they can claim their spot.</>,
          ].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="mt-[9px] h-0 w-3 shrink-0 border-t-2 border-dotted border-ink-3" aria-hidden /><span>{t}</span></li>
          ))}
        </ul>
      </Card>

      {editing && <MemberSheet m={editing} onClose={() => setEditing(null)} expenses={expenses} usedInExpenses={expenses.some((e) => e.paidBy === editing.id || e.participants.includes(editing.id))} />}
      {adding && <AddPersonSheet onClose={() => setAdding(false)} />}
      {settings && <TripSettingsSheet onClose={() => setSettings(false)} />}
    </div>
  );
}

function MemberSheet({ m, onClose, usedInExpenses, expenses }: { m: Member; onClose: () => void; usedInExpenses: boolean; expenses: Expense[] }) {
  const ctx = useTripCtx();
  const { isAdmin, trip, me } = ctx;
  const toast = useToast();
  const isMe = m.id === me?.id;
  const [name, setName] = useState(m.name);
  const [upi, setUpi] = useState(m.upi ?? '');
  const [joined, setJoined] = useState(toLocalInput(m.joinedAt));
  const [hasLeft, setHasLeft] = useState(m.leftAt != null);
  const [leftAt, setLeftAt] = useState(toLocalInput(m.leftAt ?? Date.now()));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** expenses that the new join/leave time would charge them for — admin decides what to do */
  const [review, setReview] = useState<{ patch: Partial<Member>; affected: Expense[]; what: string } | null>(null);

  const commit = async (patch: Partial<Member>, what: string, affected: Expense[], mode: 'remove' | 'keep' | null) => {
    setBusy(true);
    try {
      const items = affected.map((e) => {
        const removed = mode === 'remove' ? removeParticipant(e, m.id) : null;
        // can't remove the only person in a split → keep them, recorded as an admin override
        return { e, patch: removed ?? { overrides: [...new Set([...(e.overrides ?? []), m.id])] } };
      });
      const suffix = affected.length ? (mode === 'remove' ? ` and removed from ${affected.length} expense${affected.length > 1 ? 's' : ''}` : ` (kept in ${affected.length} expense${affected.length > 1 ? 's' : ''} by admin)`) : '';
      await applyMemberChange(trip.id, { id: m.id, patch }, items, what + suffix);
      toast(affected.length && mode === 'remove' ? `Saved · balances recalculated without ${m.name}` : 'Saved', 'good');
      onClose();
    } catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!name.trim()) return setErr('Name cannot be empty');
    if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi.trim())) return setErr('That doesn’t look like a UPI ID (e.g. riya@okaxis)');
    const patch: Partial<Member> = {};
    if (name.trim() !== m.name) patch.name = name.trim();
    if ((upi.trim() || undefined) !== m.upi) patch.upi = upi.trim();
    if (isAdmin) {
      const j = fromLocalInput(joined);
      const l = hasLeft ? fromLocalInput(leftAt) : null;
      if (j == null) return setErr('Pick a join time');
      if (hasLeft && l == null) return setErr('Pick when they left');
      if (l != null && l <= j) return setErr('They have to leave after they join');
      if (j !== m.joinedAt) patch.joinedAt = j;
      if (l !== m.leftAt) patch.leftAt = l;
    }
    if (Object.keys(patch).length === 0) return onClose();
    const what = patch.leftAt !== undefined ? (patch.leftAt ? `${m.name} marked as leaving ${fmtDateTime(patch.leftAt)}` : `${m.name} is back on the trip`) : patch.joinedAt ? `${m.name}'s join time set to ${fmtDateTime(patch.joinedAt)}` : `${ctx.myName} updated ${m.name}'s details`;
    const after = { ...m, ...patch };
    const affected = patch.joinedAt !== undefined || patch.leftAt !== undefined
      ? expenses.filter((x) => eligibilityIssues(x, [after]).length > 0)
      : [];
    if (affected.length) { setReview({ patch, affected, what }); return; }
    if (patch.joinedAt !== undefined || patch.leftAt !== undefined) return commit(patch, what, [], null);
    setBusy(true);
    try {
      await updateMember(trip.id, m.id, patch, what);
      toast('Saved', 'good');
      onClose();
    } catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
  };

  if (review) {
    const total = review.affected.reduce((a, x) => a + x.amount, 0);
    return (
      <Sheet open onClose={onClose} title={`${m.name}'s existing expenses`}>
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            With the new {review.patch.leftAt !== undefined && review.patch.leftAt != null ? 'leave' : 'join'} time, {m.name} wasn't on the trip for{' '}
            <b>{review.affected.length} expense{review.affected.length > 1 ? 's' : ''}</b> they're currently charged for ({formatMoney(total, trip.currency)} in total):
          </p>
          <ul className="max-h-48 divide-y divide-dashed divide-line overflow-y-auto rounded-[12px] border border-line text-sm">
            {review.affected.map((x) => (
              <li key={x.id} className="flex items-baseline justify-between gap-3 px-3 py-2.5"><span className="truncate font-medium">{x.title} <span className="font-normal text-ink-3">· {dayLabel(x.date, trip.startDate)}</span></span><span className="num shrink-0 font-display text-[17px] font-extrabold">{formatMoney(x.amount, trip.currency)}</span></li>
            ))}
          </ul>
          <Button className="w-full" loading={busy} onClick={() => commit(review.patch, review.what, review.affected, 'remove')}>Remove {m.name} from these (recommended)</Button>
          <Button className="w-full" variant="secondary" disabled={busy} onClick={() => commit(review.patch, review.what, review.affected, 'keep')}>Keep {m.name} in them (admin override)</Button>
          <p className="text-xs text-ink-3">Removing re-splits each expense among the others with the same ratios. Totals still add up exactly.</p>
          {err && <ErrorBox>{err}</ErrorBox>}
        </div>
      </Sheet>
    );
  }

  const role = async () => {
    setBusy(true);
    try { await setRole(trip.id, m, m.role === 'admin' ? 'member' : 'admin', trip); toast('Role updated', 'good'); onClose(); }
    catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm(`Remove ${m.name} from the trip?`)) return;
    setBusy(true);
    try { await removeMember(trip.id, m); onClose(); } catch (e2) { setErr(errorMessage(e2)); setBusy(false); }
  };

  return (
    <Sheet open onClose={onClose} title={isMe ? 'Your details' : m.name}
      footer={<Button form="member-form" type="submit" className="w-full" loading={busy}>Save</Button>}>
      <form id="member-form" onSubmit={save} className="space-y-4">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} disabled={!isAdmin && !isMe} /></Field>
        <Field label={<span className="flex items-center gap-1.5"><Smartphone className="size-3.5" /> UPI ID (optional)</span>} hint="Lets friends pay this person with one tap from the settlement screen">
          <Input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okaxis" disabled={!isAdmin && !isMe} />
        </Field>
        {isAdmin ? (
          <div className="space-y-3 rounded-[12px] border border-line p-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-ink-3" /> On the trip</p>
            <Field label="Joined at" hint="Expenses before this time won't include them by default">
              <Input type="datetime-local" value={joined} onChange={(e) => setJoined(e.target.value)} />
            </Field>
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
              <input type="checkbox" checked={hasLeft} onChange={(e) => setHasLeft(e.target.checked)} className="size-[18px] accent-[var(--ink)]" />
              <LogOut className="size-4 text-ink-3" /> Left the trip early
            </label>
            {hasLeft && (
              <Field label="Left at" hint="They won't be charged for anything after this">
                <Input type="datetime-local" value={leftAt} onChange={(e) => setLeftAt(e.target.value)} />
              </Field>
            )}
          </div>
        ) : (
          <p className="text-xs text-ink-3">Only admins can change join or leave times.</p>
        )}
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            {m.uid && <Button type="button" variant="secondary" size="sm" icon={m.role === 'admin' ? <UserRoundCheck className="size-4" /> : <Crown className="size-4" />} onClick={role} disabled={busy}>
              {m.role === 'admin' ? 'Make member' : 'Make admin'}
            </Button>}
            {!isMe && <Button type="button" variant="danger" size="sm" icon={<Trash2 className="size-4" />} onClick={remove} disabled={busy || usedInExpenses} title={usedInExpenses ? 'They are part of expenses — mark them as left instead' : undefined}>
              Remove
            </Button>}
          </div>
        )}
        {isAdmin && usedInExpenses && !isMe && <p className="text-xs text-ink-3">{m.name} is part of some expenses, so they can't be removed. Mark them as left instead.</p>}
        {err && <ErrorBox>{err}</ErrorBox>}
      </form>
    </Sheet>
  );
}

function AddPersonSheet({ onClose }: { onClose: () => void }) {
  const { trip, members } = useTripCtx();
  const toast = useToast();
  const [name, setName] = useState('');
  const [joined, setJoined] = useState(toLocalInput(Math.min(Date.now(), trip.startDate)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const j = fromLocalInput(joined);
    if (!name.trim()) return setErr('Enter a name');
    if (members.some((m) => m.name.toLowerCase() === name.trim().toLowerCase())) return setErr('Someone with that name is already on the trip');
    if (j == null) return setErr('Pick a join time');
    setBusy(true);
    try { await addPlaceholderMember(trip.id, name, j, members.length); toast(`${name} added`, 'good'); onClose(); }
    catch (e2) { setErr(errorMessage(e2)); setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title="Add a person" footer={<Button form="add-person" type="submit" className="w-full" loading={busy}>Add to trip</Button>}>
      <form id="add-person" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-3">For friends who aren't on the app yet. You can log expenses for them now, and they can claim their spot later from the invite link.</p>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Karan" maxLength={40} /></Field>
        <Field label="Joins the trip at" hint="Set a later time for someone joining mid-trip">
          <Input type="datetime-local" value={joined} onChange={(e) => setJoined(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: Math.min(8, tripDay(trip.endDate, trip.startDate)) }, (_, i) => (
            <button type="button" key={i} onClick={() => { const d = new Date(trip.startDate); d.setDate(d.getDate() + i); d.setHours(9, 0, 0, 0); setJoined(toLocalInput(d.getTime())); }}
              className="h-10 rounded-full border border-line px-3.5 text-[13px] font-semibold text-ink-2 transition hover:border-ink-3 hover:text-ink sm:h-9">Day {i + 1}</button>
          ))}
        </div>
        {err && <ErrorBox>{err}</ErrorBox>}
      </form>
    </Sheet>
  );
}

function TripSettingsSheet({ onClose }: { onClose: () => void }) {
  const { trip, myName } = useTripCtx();
  const toast = useToast();
  const [f, setF] = useState({ name: trip.name, start: toDateInput(trip.startDate), end: toDateInput(trip.endDate), budget: trip.budget ? String(fromMinor(trip.budget, trip.currency)) : '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const s = fromDateInput(f.start), en = fromDateInput(f.end);
    if (!f.name.trim() || s == null || en == null) return setErr('Fill in the name and dates');
    if (en < s) return setErr('End date is before the start date');
    const budget = f.budget ? toMinor(f.budget, trip.currency) : null;
    if (f.budget && budget == null) return setErr('Budget must be a number');
    setBusy(true);
    try {
      await updateTrip(trip.id, { name: f.name.trim(), startDate: s, endDate: en + 86400000 - 60000, budget }, `${myName} updated trip settings`);
      toast('Trip updated', 'good');
      onClose();
    } catch (e2) { setErr(errorMessage(e2)); setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title="Trip settings" footer={<Button form="trip-settings" type="submit" className="w-full" loading={busy}>Save</Button>}>
      <form id="trip-settings" onSubmit={submit} className="space-y-4">
        <Field label="Trip name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start"><Input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
          <Field label="End"><Input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        </div>
        <Field label={`Group budget (${trip.currency})`} hint="Shows a progress bar on the overview"><Input inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} placeholder="No budget" /></Field>
        <p className="text-xs text-ink-3">Base currency ({trip.currency}) is fixed once the trip is created. Foreign-currency expenses are converted automatically.</p>
        {err && <ErrorBox>{err}</ErrorBox>}
      </form>
    </Sheet>
  );
}
