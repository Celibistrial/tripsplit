import { ArrowRight, Clock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Avatar, Button, Card, cx, ErrorBox, errorMessage, Field, Input, Note, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { findTripByCode, getTripPreview, joinTrip } from '../lib/db';
import { fmtDateTime, fmtTicketDate } from '../lib/meta';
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
      <header className="mx-auto flex h-16 max-w-6xl items-center px-4"><Logo /><div className="ml-auto"><ThemeToggle /></div></header>
      <main className="mx-auto max-w-md px-4 pt-2 pb-16 sm:pt-8">
        {!codeParam && (
          <Card className="rise p-5 sm:p-6">
            <p className="label">Got an invite?</p>
            <h1 className="mt-2 font-display text-[40px] leading-[0.92] font-black uppercase">Join a trip</h1>
            <p className="mt-2 text-sm text-ink-3">Enter the code your friend shared.</p>
            <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) navigate(`/join/${code.trim().toUpperCase()}`); }}>
              <Input autoFocus aria-label="Join code" placeholder="K7Q2XP" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="h-12 py-0 font-mono text-lg font-semibold tracking-[0.2em]" maxLength={8} />
              <Button type="submit" variant="sea" className="h-12 px-5">Find</Button>
            </form>
          </Card>
        )}

        {status === 'loading' && (
          // the outline of the pass that is about to arrive, so the page does not jump when it does
          <div className="ticket late" aria-busy="true">
            <div className="px-5 pt-4 pb-5 sm:px-6">
              <p className="label flex items-center gap-2"><Spinner className="size-3.5" /> Finding your trip…</p>
              <div className="skeleton mt-3 h-10 w-3/4" />
              <div className="skeleton mt-3 h-4 w-1/2" />
              <div className="skeleton mt-4 h-[30px] w-28 rounded-full" />
            </div>
            <div className="perf-h" aria-hidden />
            <div className="space-y-4 px-5 pt-5 pb-5 sm:px-6">
              <div className="skeleton h-12" />
              <div className="skeleton h-[52px]" />
            </div>
          </div>
        )}
        {status === 'notfound' && (
          <Card className="rise p-5 sm:p-6">
            <p className="label">Ticket not found</p>
            <p className="mt-2 font-display text-[28px] leading-none font-extrabold">No trip with code “{codeParam}”</p>
            <p className="mt-2 text-sm text-ink-3">Check the code with whoever invited you. Codes are 6 letters and numbers.</p>
            <Link to="/join" className="tlink mt-4 inline-flex items-center gap-1 text-sm">Try another code <ArrowRight className="size-4" /></Link>
          </Card>
        )}
        {status === 'error' && (
          <Card className="rise p-5 sm:p-6">
            <h1 className="font-display text-[28px] leading-none font-extrabold">Couldn’t look up that trip</h1>
            <div className="mt-3"><ErrorBox>{err}</ErrorBox></div>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" className="tlink text-sm" onClick={() => location.reload()}>Try again</button>
              <Link to="/" className="tlink text-sm">Back home</Link>
            </div>
          </Card>
        )}

        {preview && !alreadyMember && (
          <div className="ticket">
            <div className="on-brand px-5 pt-4 pb-5 sm:px-6">
              <p className="label">You're invited · {fmtTicketDate(preview.trip.startDate)} – {fmtTicketDate(preview.trip.endDate)}</p>
              <h1 className="mt-2 font-display text-[44px] leading-[0.9] font-black break-words uppercase">{preview.trip.name}</h1>
              <p className="mt-2.5 flex items-center gap-2 text-[15px] font-semibold">
                <span className="truncate">{preview.trip.origin}</span><ArrowRight className="size-4 shrink-0" aria-label="to" /><span className="truncate">{preview.trip.destination}</span>
              </p>
              <div className="mt-4 flex items-center gap-3">
                <div className="flex -space-x-2">
                  {preview.members.slice(0, 8).map((m) => <span key={m.id} className="rounded-full ring-2 ring-brand"><Avatar name={m.name} color={m.color} size={30} /></span>)}
                </div>
                <span className="text-xs font-medium text-ink-2">{preview.members.length} people going</span>
              </div>
            </div>
            <div className="perf-h" aria-hidden />
            <form onSubmit={submit} className="space-y-4 px-5 pt-5 pb-5 sm:px-6">
              {preview.trip.status === 'closed' && <ErrorBox>This trip has been closed by the admin. You can still join to view the settlement.</ErrorBox>}
              {placeholders.length > 0 && (
                <div>
                  <p className="label mb-2">Are you one of these people?</p>
                  <div className="flex flex-wrap gap-2">
                    {placeholders.map((m) => (
                      <button type="button" key={m.id} onClick={() => setClaim(claim === m.id ? null : m.id)} aria-pressed={claim === m.id}
                        className={cx('flex h-10 items-center gap-2 rounded-full border pr-3.5 pl-1.5 text-sm font-semibold transition duration-150', claim === m.id ? 'border-ink bg-ink text-bg' : 'border-line hover:border-ink-3')}>
                        <Avatar name={m.name} color={m.color} size={28} /> {m.name}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-3">The admin added these people already. Pick yours to take over their expenses, or join as someone new below.</p>
                </div>
              )}
              {!claim && (
                <Field label="Your name"><Input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="Neha" maxLength={40} required className="h-12 py-0 text-base font-medium" /></Field>
              )}
              {!claim && (
                <Note icon={<Clock className="size-4" />}>
                  Your join time will be recorded as {fmtDateTime(Date.now())}. You won't be charged for anything the group spent before that unless an admin adds you to it.
                </Note>
              )}
              {err && <ErrorBox>{err}</ErrorBox>}
              <Button type="submit" size="lg" loading={busy} className="w-full" icon={<ArrowRight className="size-4" />}>
                {claim ? `Join as ${placeholders.find((m) => m.id === claim)?.name}` : 'Join trip'}
              </Button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
