import { ArrowRight, CalendarDays, Calculator, Compass, LogIn, MapPinned, Plus, Radio, Sparkles, Ticket, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Badge, Button, Card, ErrorBox, errorMessage, Field, Input, Select, Sheet, Spinner, useToast } from '../components/ui';
import { useAuth } from '../lib/auth';
import { createTrip, myTrips } from '../lib/db';
import { createDemoTrip } from '../lib/demo';
import { fmtDate, fromDateInput, toDateInput } from '../lib/meta';
import { CURRENCIES, toMinor } from '../lib/money';
import type { Trip } from '../lib/types';

export default function Home() {
  const { user, ready, name, setName, ensureSignedIn, signInWithGoogle, error: authError } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [code, setCode] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) { setTrips(ready ? [] : null); return; }
    myTrips().then(setTrips).catch((e) => { setLoadError(errorMessage(e)); setTrips([]); });
  }, [user, ready]);

  const startDemo = async () => {
    setDemoBusy(true);
    try {
      await ensureSignedIn();
      // reopen your existing demo instead of piling up copies
      const existing = (trips ?? []).find((t) => t.isDemo && t.createdBy === user?.uid && t.status === 'open');
      if (existing) { navigate(`/t/${existing.id}`); return; }
      const id = await createDemoTrip(name || 'Aman');
      if (!name) await setName('Aman');
      navigate(`/t/${id}`);
    } catch (e) {
      toast(errorMessage(e), 'bad');
    } finally {
      setDemoBusy(false);
    }
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length < 4) return toast('Enter the 6-character join code', 'bad');
    navigate(`/join/${c}`);
  };

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-4">
        <Logo />
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {user && !user.isAnonymous ? (
            <Badge tone="good">{user.displayName ?? user.email}</Badge>
          ) : (
            <Button size="sm" variant="ghost" icon={<LogIn className="size-4" />} onClick={() => signInWithGoogle().catch((e) => toast(errorMessage(e), 'bad'))}>
              <span className="hidden sm:inline">Sign in with Google</span><span className="sm:hidden">Sign in</span>
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16">
        {authError && <div className="mb-4"><ErrorBox>{authError}</ErrorBox></div>}

        {/* hero */}
        <section className="grain rise relative overflow-hidden rounded-[28px] border border-line bg-surface px-5 py-10 sm:px-10 sm:py-14">
          <div className="relative z-10 max-w-xl">
            <Badge tone="brand"><Sparkles className="size-3" /> Built for group trips</Badge>
            <h1 className="mt-4 font-display text-[40px] leading-[1.02] font-extrabold tracking-tight sm:text-6xl">
              Plan the route.<br />Split the bill.<br /><span className="text-brand">Stay friends.</span>
            </h1>
            <p className="mt-4 max-w-md text-[15px] text-ink-2 sm:text-base">
              One shared plan for every stop, every ride and every rupee. Late joiners only pay for what they were there for, and at the end everyone settles up in the fewest possible payments.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button size="lg" icon={<Plus className="size-5" />} onClick={() => setCreating(true)}>Start a trip</Button>
              <Button size="lg" variant="secondary" loading={demoBusy} icon={<Compass className="size-5" />} onClick={startDemo}>Try the demo trip</Button>
            </div>
            <form onSubmit={join} className="mt-4 flex max-w-sm gap-2">
              <Input aria-label="Join code" placeholder="Have a code? e.g. K7Q2XP" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} className="font-mono tracking-widest uppercase" />
              <Button type="submit" variant="sea" icon={<Ticket className="size-4" />}>Join</Button>
            </form>
          </div>
          <HeroArt />
        </section>

        {/* my trips */}
        <section className="mt-10">
          <h2 className="mb-3 font-display text-xl font-bold">Your trips</h2>
          {loadError && <ErrorBox>{loadError}</ErrorBox>}
          {trips === null ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"><div className="skeleton h-28" /><div className="skeleton h-28" /></div>
          ) : trips.length === 0 ? (
            <Card className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center">
              <div className="flex size-11 items-center justify-center rounded-xl bg-sea-soft text-sea"><MapPinned className="size-5" /></div>
              <div className="flex-1">
                <p className="font-semibold">No trips yet</p>
                <p className="text-sm text-ink-3">Start one and share the link, or open the demo to see a full trip with a late joiner and settlement.</p>
              </div>
              <Button variant="secondary" onClick={startDemo} loading={demoBusy}>Open demo</Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {trips.map((t) => (
                <Link key={t.id} to={`/t/${t.id}`} className="group">
                  <Card className="h-full p-4 transition group-hover:-translate-y-0.5 group-hover:border-brand/40">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display text-lg font-bold leading-tight">{t.name}</p>
                      {t.status === 'closed' ? <Badge tone="warn">Closed</Badge> : t.isDemo ? <Badge tone="sea">Demo</Badge> : <Badge tone="good">Active</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-ink-2">{t.origin} → {t.destination}</p>
                    <p className="mt-3 flex items-center gap-3 text-xs text-ink-3">
                      <span className="flex items-center gap-1"><CalendarDays className="size-3.5" /> {fmtDate(t.startDate)} – {fmtDate(t.endDate)}</span>
                      <span className="flex items-center gap-1"><Users className="size-3.5" /> {t.memberUids.length}</span>
                    </p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* features */}
        <section className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { Icon: MapPinned, title: 'Multi-stop routes', body: 'Any number of stops, drag to reorder, a travel mode for every leg, and a live map.' },
            { Icon: Users, title: 'People come and go', body: 'Join mid-trip or leave early. You are only charged for what happened while you were there.' },
            { Icon: Calculator, title: 'Fair to the paisa', body: 'Equal, exact, shares or % splits. Rounding always adds up to the exact total.' },
            { Icon: Radio, title: 'Live for everyone', body: 'Every change syncs instantly to the whole group, even after you go offline for a while.' },
          ].map(({ Icon, title, body }) => (
            <Card key={title} className="p-4">
              <Icon className="size-5 text-brand" />
              <p className="mt-2 font-semibold">{title}</p>
              <p className="mt-1 text-sm text-ink-3">{body}</p>
            </Card>
          ))}
        </section>
        <p className="mt-10 text-center text-xs text-ink-3">Built for PromptWars × CodersOfIITP · GDG IIT Patna</p>
      </main>

      <CreateTripSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function HeroArt() {
  return (
    <svg viewBox="0 0 400 300" className="pointer-events-none absolute -right-16 -bottom-6 hidden h-[340px] opacity-90 md:block" aria-hidden>
      <path d="M40 250 C 120 240, 110 160, 190 150 S 300 90, 360 40" stroke="var(--line)" strokeWidth="5" fill="none" strokeDasharray="2 12" strokeLinecap="round" />
      {[[40, 250, 'var(--brand)'], [190, 150, 'var(--sea)'], [270, 108, '#a855f7'], [360, 40, 'var(--brand)']].map(([x, y, c], i) => (
        <g key={i}>
          <circle cx={x as number} cy={y as number} r="16" fill={c as string} opacity="0.15" />
          <circle cx={x as number} cy={y as number} r="8" fill={c as string} />
        </g>
      ))}
      <g transform="translate(205 205)">
        <rect width="150" height="64" rx="14" fill="var(--surface)" stroke="var(--line)" />
        <circle cx="26" cy="32" r="12" fill="#0ea5e9" /><circle cx="44" cy="32" r="12" fill="#f97316" />
        <text x="66" y="28" fontSize="11" fill="var(--ink-3)" fontFamily="Inter">Karan pays Aman</text>
        <text x="66" y="46" fontSize="15" fontWeight="700" fill="var(--ink)" fontFamily="Inter">₹2,416.67</text>
      </g>
    </svg>
  );
}

function CreateTripSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { name, setName, ensureSignedIn } = useAuth();
  const navigate = useNavigate();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [f, setF] = useState({
    name: '', origin: '', destination: '', myName: name,
    start: toDateInput(today.getTime()), end: toDateInput(today.getTime() + 3 * 86400000), currency: 'INR', budget: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) setF((x) => ({ ...x, myName: x.myName || name })); }, [open, name]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const start = fromDateInput(f.start), endDay = fromDateInput(f.end);
    if (!f.name.trim() || !f.origin.trim() || !f.destination.trim() || !f.myName.trim()) return setErr('Please fill in the trip name, origin, destination and your name.');
    if (start == null || endDay == null) return setErr('Pick valid dates.');
    if (endDay < start) return setErr('The trip cannot end before it starts.');
    const budget = f.budget ? toMinor(f.budget, f.currency) : null;
    if (f.budget && budget == null) return setErr('Budget must be a number.');
    setBusy(true);
    try {
      await ensureSignedIn();
      await setName(f.myName);
      const { tripId } = await createTrip({
        name: f.name, origin: f.origin, destination: f.destination, startDate: start, endDate: endDay + 86400000 - 60000,
        currency: f.currency, myName: f.myName, budget,
      });
      navigate(`/t/${tripId}`);
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Start a new trip"
      footer={<Button form="create-trip" type="submit" loading={busy} className="w-full" icon={<ArrowRight className="size-4" />}>Create trip</Button>}>
      <form id="create-trip" onSubmit={submit} className="space-y-3.5">
        <Field label="Trip name"><Input placeholder="Rajasthan Trip" value={f.name} onChange={set('name')} required maxLength={60} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Origin"><Input placeholder="Delhi" value={f.origin} onChange={set('origin')} required maxLength={60} /></Field>
          <Field label="Destination"><Input placeholder="Udaipur" value={f.destination} onChange={set('destination')} required maxLength={60} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date"><Input type="date" value={f.start} onChange={set('start')} required /></Field>
          <Field label="End date"><Input type="date" value={f.end} min={f.start} onChange={set('end')} required /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Base currency">
            <Select value={f.currency} onChange={set('currency')}>
              {Object.entries(CURRENCIES).map(([c, m]) => <option key={c} value={c}>{c} · {m.name}</option>)}
            </Select>
          </Field>
          <Field label="Budget (optional)" hint="Total for the group">
            <Input inputMode="decimal" placeholder="40000" value={f.budget} onChange={set('budget')} />
          </Field>
        </div>
        <Field label="Your name" hint="You'll be the trip admin. Add stops and invite friends next.">
          <Input placeholder="Aman" value={f.myName} onChange={set('myName')} required maxLength={40} />
        </Field>
        {err && <ErrorBox>{err}</ErrorBox>}
        {busy && <p className="flex items-center gap-2 text-sm text-ink-3"><Spinner className="size-4" /> Creating your trip…</p>}
      </form>
    </Sheet>
  );
}
