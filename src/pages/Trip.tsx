import { ArrowLeft, BarChart3, CloudOff, Home as HomeIcon, Lock, Plus, Receipt, Route as RouteIcon, Share2, Users, WifiOff } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Badge, Button, Card, cx, ErrorBox } from '../components/ui';
import { useAuth } from '../lib/auth';
import { fmtTicketDate, plural } from '../lib/meta';
import { useTrip } from '../lib/useTrip';
import type { Expense } from '../lib/types';
import { TripContext, type ExpensePreset, type TripCtx } from '../trip/context';
import ExpenseForm from '../trip/ExpenseForm';
import InviteSheet from '../trip/InviteSheet';
import Overview from '../trip/Overview';

const RouteTab = lazy(() => import('../trip/RouteTab'));
const ExpensesTab = lazy(() => import('../trip/ExpensesTab'));
const PeopleTab = lazy(() => import('../trip/PeopleTab'));
const ReportTab = lazy(() => import('../trip/ReportTab'));

const TABS = [
  { to: '', label: 'Overview', Icon: HomeIcon },
  { to: 'route', label: 'Route', Icon: RouteIcon },
  { to: 'expenses', label: 'Expenses', Icon: Receipt },
  { to: 'people', label: 'People', Icon: Users },
  { to: 'report', label: 'Report', Icon: BarChart3 },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, []);
  return online;
}

export default function TripPage() {
  const { tripId } = useParams();
  const { user, ready, ensureSignedIn, name } = useAuth();
  const data = useTrip(tripId);
  const navigate = useNavigate();
  const online = useOnline();
  const [editing, setEditing] = useState<{ open: boolean; expense: Expense | null; preset?: ExpensePreset; n: number }>({ open: false, expense: null, n: 0 });
  const [invite, setInvite] = useState(false);

  useEffect(() => {
    if (ready && !user) ensureSignedIn().catch(() => {});
  }, [ready, user, ensureSignedIn]);

  // Not a member yet → go through the join flow (records join time / lets you claim your spot)
  useEffect(() => {
    if (data.trip && user && !data.loading && !data.isMember) navigate(`/join/${data.trip.joinCode}`, { replace: true });
  }, [data.trip, data.isMember, data.loading, user, navigate]);

  const memberById = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);

  if (!ready || (!data.trip && !data.error) || (data.loading && !data.error)) return <TripSkeleton />;
  if (data.error && !data.trip) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
        <Logo />
        <Card className="rise mt-8 p-5 sm:p-6">
          <h1 className="font-display text-[28px] leading-none font-extrabold">This trip can’t be opened</h1>
          <p className="mt-2 text-sm text-ink-3">The link may be mistyped, or the trip was deleted. If a friend invited you, ask them for the join code.</p>
          <div className="mt-4"><ErrorBox>{data.error}</ErrorBox></div>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/" className="tlink inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" /> Back home</Link>
            <Link to="/join" className="tlink inline-flex items-center gap-1.5 text-sm">Enter a join code</Link>
          </div>
        </Card>
      </div>
    );
  }
  const trip = data.trip!;
  if (!data.isMember) return <TripSkeleton />;

  const ctx: TripCtx = {
    ...data,
    trip,
    memberById,
    myName: data.me?.name ?? name ?? 'Someone',
    closed: trip.status === 'closed',
    openExpense: (e, preset) => setEditing((s) => ({ open: true, expense: e ?? null, preset, n: s.n + 1 })),
  };

  const tabLink = (to: string) => `/t/${trip.id}${to ? `/${to}` : ''}`;
  const dockTab = ({ to, label, Icon }: typeof TABS[number]) => (
    <NavLink key={label} to={tabLink(to)} end={to === ''} className={({ isActive }) => cx(
      'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] py-2 outline-[#ffc530] text-[10px] leading-none font-semibold tracking-wide transition active:scale-[0.96] max-[359px]:text-[9px] max-[359px]:tracking-normal',
      isActive ? 'text-[#ffc530]' : 'text-[#f4f0e7]/65 active:text-[#f4f0e7]',
    )}>
      <Icon className="size-5" /> {label}
    </NavLink>
  );

  return (
    <TripContext.Provider value={ctx}>
      <div className="min-h-dvh pb-32 sm:pb-12">
        {/* header */}
        <header className="no-print sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
            <Logo small />
            <div className="ml-auto flex items-center gap-1">
              <SyncPill online={online} pending={data.pending} />
              <ThemeToggle />
              <Button size="sm" variant="secondary" aria-label="Invite" className="max-sm:w-10 max-sm:px-0" icon={<Share2 className="size-4" />} onClick={() => setInvite(true)}>
                <span className="hidden sm:inline">Invite</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4">
          {/* trip title */}
          <div className="rise pt-5 pb-4 sm:pt-8 sm:pb-6">
            <p className="label flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{fmtTicketDate(trip.startDate)} – {fmtTicketDate(trip.endDate, true)}</span>
              <span aria-hidden className="text-line-strong/40">/</span>
              <span>{plural(data.stops.length, 'stop')}</span>
              <span aria-hidden className="text-line-strong/40">/</span>
              <span>{plural(data.members.length, 'person', 'people')}</span>
              <span aria-hidden className="text-line-strong/40">/</span>
              <span>{trip.currency}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="min-w-0 font-display text-[40px] leading-[0.92] font-black tracking-[-0.01em] break-words uppercase sm:text-[64px]">{trip.name}</h1>
              {(ctx.closed || trip.isDemo) && (
                <span className="flex items-center gap-1.5 sm:self-end sm:pb-2">
                  {ctx.closed && <Badge tone="warn"><Lock className="size-3" /> Closed</Badge>}
                  {trip.isDemo && <Badge tone="sea">Demo</Badge>}
                </span>
              )}
            </div>
          </div>

          {/* desktop tabs */}
          <nav className="no-print sticky top-[57px] z-20 -mx-4 mb-5 hidden items-center gap-1 border-y border-line bg-bg/90 px-4 py-2 backdrop-blur-md sm:flex">
            {TABS.map(({ to, label, Icon }) => (
              <NavLink key={label} to={tabLink(to)} end={to === ''} className={({ isActive }) => cx(
                'flex h-9 items-center gap-2 rounded-[9px] px-3 text-sm font-semibold transition duration-150',
                isActive ? 'bg-ink text-bg' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
              )}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
            {!ctx.closed && (
              <Button size="sm" className="ml-auto" icon={<Plus className="size-4" strokeWidth={2.5} />} onClick={() => ctx.openExpense()}>Add expense</Button>
            )}
          </nav>

          <Suspense fallback={<TabSkeleton />}>
            <Routes>
              <Route index element={<Overview />} />
              <Route path="route" element={<RouteTab />} />
              <Route path="expenses" element={<ExpensesTab />} />
              <Route path="people" element={<PeopleTab onInvite={() => setInvite(true)} />} />
              <Route path="report" element={<ReportTab />} />
              <Route path="*" element={<Navigate to={`/t/${trip.id}`} replace />} />
            </Routes>
          </Suspense>
        </main>

        {/* mobile dock: tabs with the add button in the middle, in thumb reach */}
        <nav className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg/85 to-transparent px-3 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden">
          <div className="pointer-events-auto mx-auto flex max-w-md items-stretch rounded-[20px] bg-[#17181c] p-1.5 shadow-pop ring-1 ring-white/10">
            {TABS.slice(0, 2).map(dockTab)}
            {!ctx.closed && (
              <button
                onClick={() => ctx.openExpense()}
                aria-label="Add expense"
                className="mx-1 flex w-[54px] shrink-0 items-center justify-center rounded-[14px] bg-[#f6b417] text-[#17181c] outline-[#f4f0e7] shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)] transition active:scale-95 dark:bg-brand"
              >
                <Plus className="size-7" strokeWidth={2.5} />
              </button>
            )}
            {TABS.slice(2).map(dockTab)}
          </div>
        </nav>
      </div>

      <ExpenseForm
        key={editing.n}
        open={editing.open}
        expense={editing.expense}
        preset={editing.preset}
        onClose={() => setEditing((s) => ({ ...s, open: false }))}
      />
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
    </TripContext.Provider>
  );
}

function SyncPill({ online, pending }: { online: boolean; pending: boolean }) {
  if (!online) {
    return (
      <Badge tone="warn" className="mr-1 py-1.5">
        <WifiOff className="size-3" /> Offline<span className="max-[430px]:sr-only"> · changes saved locally</span>
      </Badge>
    );
  }
  return (
    <span className="label mr-1 flex items-center gap-1.5" title={pending ? 'Syncing your changes' : 'All changes synced live with your group'}>
      {pending ? <CloudOff className="size-3.5 animate-pulse" /> : <span className="live-dot text-good" />}
      <span className="max-sm:sr-only">{pending ? 'Syncing…' : 'Live'}</span>
    </span>
  );
}

/** Shown while a tab's code loads. It waits a beat before appearing, so a fast load shows nothing at all. */
function TabSkeleton() {
  return (
    <div className="late space-y-4 sm:space-y-5" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-[72px] rounded-[14px]" />
      <div className="skeleton h-44 rounded-[14px]" />
      <div className="skeleton h-64 rounded-[14px]" />
    </div>
  );
}

function TripSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading trip">
      <div className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4"><div className="skeleton h-6 w-32" /></div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:pt-8">
        <div className="skeleton h-3 w-56" />
        <div className="skeleton mt-3 h-10 w-72 max-w-full sm:h-14 sm:w-96" />
        <div className="skeleton mt-6 hidden h-[54px] sm:block" />
        <div className="skeleton mt-5 h-52 rounded-[16px] sm:h-40" />
        <div className="skeleton mt-4 h-28 rounded-[14px]" />
        <div className="mt-4 grid gap-4 lg:grid-cols-5">
          <div className="skeleton h-64 rounded-[14px] lg:col-span-3" />
          <div className="skeleton h-64 rounded-[14px] lg:col-span-2" />
        </div>
      </div>
    </div>
  );
}
