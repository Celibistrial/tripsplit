import { ArrowRight, Compass, LogIn, LogOut, MapPinned, Plus, Ticket, TrainFront, Users, WifiOff } from 'lucide-react';
import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Badge, Button, Card, cx, ErrorBox, errorMessage, Field, IconButton, Input, Select, Sheet, Spinner, useToast } from '../components/ui';
import { DEMO_NAME, googleName, useAuth } from '../lib/auth';
import { createTrip, myTrips } from '../lib/db';
import { createDemoTrip } from '../lib/demo';
import { fmtTicketDate, fromDateInput, toDateInput } from '../lib/meta';
import { CURRENCIES, toMinor } from '../lib/money';
import type { Trip } from '../lib/types';

export default function Home() {
  const { user, ready, name, ensureSignedIn, signInWithGoogle, signOut, error: authError } = useAuth();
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
      // the demo's admin is "Aman" unless you've told us your name; don't adopt that as yours
      const id = await createDemoTrip(name || DEMO_NAME);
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

  const returning = !!trips && trips.length > 0;
  const settling = !ready || (!!user && trips === null && !loadError);
  const firstName = (googleName(user) ?? name).trim().split(/\s+/)[0] ?? '';
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const actions = (
    <>
      <div className="mt-7 flex flex-wrap gap-2.5">
        <Button size="lg" className="max-sm:px-4" icon={<Plus className="size-5" strokeWidth={2.5} />} onClick={() => setCreating(true)}>Start a trip</Button>
        <Button size="lg" variant="secondary" className="max-sm:px-4" loading={demoBusy} icon={<Compass className="size-5" />} onClick={startDemo}>Try the demo trip</Button>
      </div>
      <form onSubmit={join} className="mt-4 flex max-w-sm gap-2">
        <Input aria-label="Join code" placeholder="Have a code? K7Q2XP" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} className="h-11 min-w-0 py-0 font-mono text-[13px] tracking-[0.14em] uppercase placeholder:tracking-[0.04em]" />
        <Button type="submit" variant="sea" icon={<Ticket className="size-4" />}>Join</Button>
      </form>
    </>
  );

  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <Logo />
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {user && !user.isAnonymous ? (
            <>
              <Badge tone="good" className="max-w-[40vw] truncate">{googleName(user) ?? user.email ?? user.displayName}</Badge>
              <IconButton label="Sign out" onClick={() => signOut().then(() => { setTrips([]); toast('Signed out. Sign in with Google to get your trips back.'); }).catch((e) => toast(errorMessage(e), 'bad'))}>
                <LogOut className="size-[18px]" />
              </IconButton>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon={<LogIn className="size-4" />} onClick={() => signInWithGoogle().catch((e) => toast(errorMessage(e), 'bad'))}>
              <span className="hidden sm:inline">Sign in with Google</span><span className="sm:hidden">Sign in</span>
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16">
        {authError && <div className="mb-4"><ErrorBox>{authError}</ErrorBox></div>}

        {settling ? (
          /* signed in from a previous visit and still fetching their trips: don't flash the pitch */
          <div className="min-h-[46vh]" aria-hidden />
        ) : returning ? (
          /* returning traveller: their trips first, the pitch is for first-timers */
          <section className="rise pt-6 pb-2 sm:pt-12">
            <p className="label">{greeting}{firstName ? `, ${firstName}` : ''}</p>
            <h1 className="mt-2 font-display text-[clamp(40px,10vw,76px)] leading-[0.9] font-black tracking-[-0.01em] uppercase">Where to next?</h1>
            {actions}
          </section>
        ) : (
          /* first visit: the pitch */
          <section className="grid items-center gap-x-10 gap-y-12 pt-5 pb-4 sm:pt-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:pb-10">
            <div className="rise min-w-0">
              <h1 className="font-display text-[clamp(34px,12.3vw,92px)] leading-[0.88] font-black tracking-[-0.015em] whitespace-nowrap uppercase lg:text-[clamp(64px,7vw,92px)]">
                Plan the route.<br />Split the bill.<br />
                <span className="relative mt-[0.06em] swipe inline-block -rotate-[1.2deg] rounded-[0.08em] bg-brand px-[0.12em] pt-[0.03em] pb-[0.01em] text-brand-ink">Stay friends.</span>
              </h1>
              <p className="mt-6 max-w-[34rem] text-base leading-relaxed text-pretty text-ink-2 sm:text-[17px]">
                One shared plan for every stop, every ride and every rupee. Late joiners only pay for what they were there for, and at the end everyone settles up in the fewest possible payments.
              </p>
              {actions}
            </div>
            <HeroPass />
          </section>
        )}

        {/* my trips */}
        <section className="mt-10 sm:mt-14">
          <div className="mb-4 flex items-end justify-between gap-3 border-b-[1.5px] border-ink pb-2">
            <h2 className="font-display text-[28px] leading-none font-extrabold">Your trips</h2>
            {trips && trips.length > 0 && <span className="label">{trips.length} {user && !user.isAnonymous ? 'on your account' : 'on this device'}</span>}
          </div>
          {loadError && <ErrorBox>{loadError}</ErrorBox>}
          {trips === null ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading your trips"><div className="skeleton h-32 rounded-[14px]" /><div className="skeleton h-32 rounded-[14px]" /></div>
          ) : trips.length === 0 ? (
            <div className="flex flex-col items-start gap-4 rounded-[14px] border-2 border-dashed border-line p-5 sm:flex-row sm:items-center">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-ink"><MapPinned className="size-5" /></div>
              <div className="flex-1">
                <p className="font-display text-xl leading-tight font-extrabold">No trips yet</p>
                <p className="mt-0.5 text-sm text-ink-3">Start one and share the link, or open the demo to see a full trip with a late joiner and settlement.</p>
              </div>
              <Button variant="secondary" onClick={startDemo} loading={demoBusy}>Open demo</Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {trips.map((t) => (
                <Link key={t.id} to={`/t/${t.id}`} className="group rounded-[14px]">
                  <Card className="flex h-full flex-col p-4 transition duration-150 group-hover:-translate-y-0.5 group-hover:border-ink">
                    <div className="flex items-start justify-between gap-2">
                      <p className="label">{fmtTicketDate(t.startDate)} – {fmtTicketDate(t.endDate)}</p>
                      {t.status === 'closed' ? <Badge tone="warn">Closed</Badge> : t.isDemo ? <Badge tone="sea">Demo</Badge> : <Badge tone="good">Active</Badge>}
                    </div>
                    <p className="mt-2 font-display text-[26px] leading-[0.95] font-black break-words uppercase">{t.name}</p>
                    <div className="mt-auto flex items-center gap-2 pt-4 text-sm font-medium text-ink-2">
                      <span className="truncate">{t.origin}</span>
                      <span className="flex min-w-6 flex-1 items-center" aria-hidden><span className="h-0 flex-1 border-t-2 border-dotted border-ink-3/60" /><ArrowRight className="size-3.5 text-ink-3" /></span>
                      <span className="sr-only">to</span>
                      <span className="truncate">{t.destination}</span>
                      {/* the demo's other travellers are placeholders without accounts, so this count would read 1 */}
                      {!t.isDemo && <span className="label ml-2 flex shrink-0 items-center gap-1"><Users className="size-3.5" /> {t.memberUids.length}</span>}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* what it handles, each shown with a scrap of the demo trip rather than an icon (first visit only) */}
        {!returning && <section className="mt-12 grid gap-x-6 gap-y-8 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ title, body, specimen }) => (
            <div key={title} className="min-w-0 border-t-[1.5px] border-ink pt-3.5">
              <div className="flex h-6 items-center gap-1.5 overflow-hidden whitespace-nowrap" aria-hidden>{specimen}</div>
              <h3 className="mt-3.5 font-display text-[22px] leading-none font-extrabold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-ink-3">{body}</p>
            </div>
          ))}
        </section>}
        <p className="label mx-auto mt-14 max-w-xs text-center text-balance sm:max-w-none">Built for PromptWars × CodersOfIITP, GDG IIT Patna</p>
      </main>

      <CreateTripSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

const FEATURES: { title: string; body: string; specimen: ReactNode }[] = [
  {
    title: 'Multi-stop routes',
    body: 'Any number of stops, drag to reorder, a travel mode for every leg, and a live map.',
    specimen: ['DEL', 'JAI', 'AJM', 'PUS', 'UDA'].map((c, i) => (
      <Fragment key={c}>
        {i > 0 && <span className="h-0 min-w-2 flex-1 border-t-2 border-dotted border-ink-3/60" />}
        <span className={cx('font-display text-[17px] leading-none font-black', i === 2 && '-mx-0.5 rounded-[4px] bg-brand px-1 py-0.5 text-brand-ink')}>{c}</span>
      </Fragment>
    )),
  },
  {
    title: 'People come and go',
    body: 'Join mid-trip or leave early. You are only charged for what happened while you were there.',
    specimen: <><Badge tone="good">Neha joins Day 4</Badge><Badge>Karan leaves Day 5</Badge></>,
  },
  {
    title: 'Fair to the paisa',
    body: 'Equal, exact, shares or % splits. Rounding always adds up to the exact total.',
    specimen: <span className="num font-mono text-[11px] font-medium text-ink-2">₹1,000 ÷ 3 = 333.34 + 333.33 + 333.33</span>,
  },
  {
    title: 'Live for everyone',
    body: 'Every change syncs instantly to the whole group, even after you go offline for a while.',
    specimen: <><span className="label mr-1.5 flex items-center gap-1.5"><span className="live-dot text-good" /> Live</span><Badge tone="warn"><WifiOff className="size-3" /> Offline, saved locally</Badge></>,
  },
];

/** The product in one picture: a boarding pass for the demo trip, with the settlement on its stub. */
function HeroPass() {
  const field = (k: string, v: string) => (
    <div className="min-w-0"><p className="label">{k}</p><p className="num mt-1 font-display text-[17px] leading-none font-extrabold whitespace-nowrap min-[380px]:text-xl">{v}</p></div>
  );
  return (
    <div className="relative mx-auto w-full max-w-[440px] select-none lg:mr-0" aria-hidden>
      {/* second ticket peeking out behind */}
      <div className="ticket pass-fan absolute inset-x-3 -top-4 bottom-6 -rotate-[6deg] bg-surface-2" />
      <div className="ticket pass-in relative rotate-[2deg] shadow-pop">
        <div className="flex items-center justify-between bg-ink px-5 py-2.5 text-bg">
          <span className="font-mono text-[10.5px] font-semibold tracking-[0.1em] uppercase">Group pass</span>
          <span className="font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase opacity-70">TS 0412</span>
        </div>
        <div className="px-5 pt-5 pb-5">
          <div className="flex items-center gap-3">
            <div><p className="font-display text-[48px] leading-[0.85] font-black min-[380px]:text-[56px] sm:text-[64px]">DEL</p><p className="mt-1.5 text-xs font-medium text-ink-2">Delhi</p></div>
            <div className="flex flex-1 items-center pb-5">
              <span className="h-0 flex-1 border-t-2 border-dotted border-ink-3" />
              <span className="mx-1.5 flex size-8 items-center justify-center rounded-full bg-brand text-brand-ink"><TrainFront className="size-4" /></span>
              <span className="h-0 flex-1 border-t-2 border-dotted border-ink-3" />
            </div>
            <div className="text-right"><p className="font-display text-[48px] leading-[0.85] font-black min-[380px]:text-[56px] sm:text-[64px]">UDA</p><p className="mt-1.5 text-xs font-medium text-ink-2">Udaipur</p></div>
          </div>
          <div className="mt-5 grid grid-cols-[auto_auto_auto_auto] justify-between gap-2 border-t border-dashed border-line pt-4">
            {field('Date', fmtTicketDate(Date.now() - 4 * 86400000))}{field('Stops', '5')}{field('People', '4')}{field('Spend', '₹27,300')}
          </div>
        </div>
        <div className="perf-h" />
        <div className="on-brand flex items-center gap-3 px-5 py-4">
          <span className="flex shrink-0 -space-x-2">
            <span className="flex size-9 items-center justify-center rounded-full bg-[#0ea5e9] font-display text-base font-extrabold text-white ring-2 ring-brand">R</span>
            <span className="flex size-9 items-center justify-center rounded-full bg-[#17181c] font-display text-base font-extrabold text-white ring-2 ring-brand">A</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="label">Riya pays Aman</p>
            <p className="num mt-0.5 font-display text-[32px] leading-none font-black">₹4,266.67</p>
          </div>
          <div className="barcode h-10 w-16 shrink-0 text-ink opacity-85 max-[360px]:hidden" />
        </div>
      </div>
    </div>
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
      footer={<Button form="create-trip" type="submit" size="lg" loading={busy} className="w-full" icon={<ArrowRight className="size-4" />}>Create trip</Button>}>
      <form id="create-trip" onSubmit={submit} className="space-y-3.5">
        <Field label="Trip name"><Input placeholder="Goa with the college gang" value={f.name} onChange={set('name')} required maxLength={60} /></Field>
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
