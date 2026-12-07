import { ArrowRight, CalendarDays, Clock, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Avatar, Badge, Button, Card, cx, ErrorBox, errorMessage, Field, Input, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { findTripByCode, getTripPreview, joinTrip } from '../lib/db';
import { fmtDate, fmtDateTime } from '../lib/meta';
import type { Member, Trip } from '../lib/types';

export default function JoinPage() {
  const { code: codeParam } = useParams();
  const { ready, user, ensureSignedIn, name, setName } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeParam ?? '');
  const [preview, setPreview] = useState<{ trip: Trip; members: Member[] } | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'notfound' | 'error'>(codeParam ? 'loading' : 'idle');
  const [err, setErr] = useState<string | null>(null);
  const [myName, setMyName] = useState(name);
  const [claim, setClaim] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMyName((n) => n || name), [name]);

  useEffect(() => {
    if (!ready || !codeParam) return;
    let cancelled = false;
    (async () => {
      setStatus('loading');
      try {
        await ensureSignedIn();
        const tripId = codeParam.length > 10 ? codeParam : await findTripByCode(codeParam);
        if (!tripId) { if (!cancelled) setStatus('notfound'); return; }
        const p = await getTripPreview(tripId);
        if (cancelled) return;
        if (!p) return setStatus('notfound');
        setPreview(p);
        setStatus('idle');
      } catch (e) {
        if (!cancelled) { setErr(errorMessage(e)); setStatus('error'); }
      }
    })();
    return () => { cancelled = true; };
  }, [codeParam, ready, ensureSignedIn]);

  const alreadyMember = !!(preview && user && preview.trip.memberUids.includes(user.uid));
  useEffect(() => {
    if (alreadyMember && preview) navigate(`/t/${preview.trip.id}`, { replace: true });
  }, [alreadyMember, preview, navigate]);

  const placeholders = preview?.members.filter((m) => !m.uid) ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    const claimed = placeholders.find((m) => m.id === claim);
    const finalName = claimed?.name ?? myName.trim();
    if (!finalName) return setErr('Tell the group your name');
    setBusy(true);
    setErr(null);
    try {
      await setName(finalName);
      await joinTrip(preview.trip.id, finalName, claimed?.id ?? null);
      navigate(`/t/${preview.trip.id}`);
    } catch (e2) {
      setErr(errorMessage(e2));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center px-4 py-4"><Logo /><div className="ml-auto"><ThemeToggle /></div></header>
      <main className="mx-auto max-w-md px-4 pb-16">
        {!codeParam && (
          <Card className="rise p-5">
            <h1 className="font-display text-2xl font-extrabold">Join a trip</h1>
            <p className="mt-1 text-sm text-ink-3">Enter the code your friend shared.</p>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate(`/join/${code.trim().toUpperCase()}`); }}>
              <Input autoFocus placeholder="K7Q2XP" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="font-mono tracking-widest" maxLength={8} />
              <Button type="submit" variant="sea">Find</Button>
            </form>
          </Card>
        )}

        {status === 'loading' && (
          <Card className="flex items-center gap-3 p-5"><Spinner /> <span className="text-sm text-ink-2">Finding your trip…</span></Card>
        )}
        {status === 'notfound' && (
          <Card className="p-5">
            <p className="font-display text-lg font-bold">No trip with code “{codeParam}”</p>
            <p className="mt-1 text-sm text-ink-3">Check the code with whoever invited you. Codes are 6 letters and numbers.</p>
            <Link to="/join" className="mt-3 inline-block text-sm font-semibold text-brand">Try another code</Link>
          </Card>
        )}
        {status === 'error' && <ErrorBox>{err}</ErrorBox>}

        {preview && !alreadyMember && (
          <Card className="rise overflow-hidden">
            <div className="grain border-b border-line bg-surface-2/50 p-5">
              <Badge tone="brand">You're invited</Badge>
              <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight">{preview.trip.name}</h1>
              <p className="mt-1 text-ink-2">{preview.trip.origin} → {preview.trip.destination}</p>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-ink-3">
                <span className="flex items-center gap-1"><CalendarDays className="size-3.5" />{fmtDate(preview.trip.startDate)} – {fmtDate(preview.trip.endDate)}</span>
                <span className="flex items-center gap-1"><Users className="size-3.5" />{preview.members.length} people</span>
              </div>
              <div className="mt-3 flex -space-x-2">
                {preview.members.slice(0, 8).map((m) => <Avatar key={m.id} name={m.name} color={m.color} size={30} ring />)}
              </div>
            </div>
            <form onSubmit={submit} className="space-y-4 p-5">
              {preview.trip.status === 'closed' && <ErrorBox>This trip has been closed by the admin. You can still join to view the settlement.</ErrorBox>}
              {placeholders.length > 0 && (
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-ink-2">Are you one of these people?</p>
                  <div className="flex flex-wrap gap-2">
                    {placeholders.map((m) => (
                      <button type="button" key={m.id} onClick={() => setClaim(claim === m.id ? null : m.id)}
                        className={cx('flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm font-medium transition', claim === m.id ? 'border-brand bg-brand-soft text-brand' : 'border-line hover:bg-surface-2')}>
                        <Avatar name={m.name} color={m.color} size={24} /> {m.name}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-ink-3">The admin added these people already. Pick yours to take over their expenses, or join as someone new below.</p>
                </div>
              )}
              {!claim && (
                <Field label="Your name"><Input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="Neha" maxLength={40} required /></Field>
              )}
              {!claim && (
                <p className="flex items-start gap-2 rounded-xl bg-sea-soft px-3 py-2 text-[13px] text-sea">
                  <Clock className="mt-0.5 size-4 shrink-0" />
                  Your join time will be recorded as {fmtDateTime(Date.now())}. You won't be charged for anything the group spent before that unless an admin adds you to it.
                </p>
              )}
              {err && <ErrorBox>{err}</ErrorBox>}
              <Button type="submit" loading={busy} className="w-full" icon={<ArrowRight className="size-4" />}>
                {claim ? `Join as ${placeholders.find((m) => m.id === claim)?.name}` : 'Join trip'}
              </Button>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
}
