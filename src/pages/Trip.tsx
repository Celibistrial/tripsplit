import { BarChart3, Cloud, CloudOff, Home as HomeIcon, Lock, Plus, Receipt, Route as RouteIcon, Share2, Users, WifiOff } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { Logo, ThemeToggle } from '../components/Chrome';
import { Badge, Button, cx, ErrorBox, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { fmtDate } from '../lib/meta';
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
      <div className="mx-auto max-w-md px-4 py-20">
        <ErrorBox>{data.error}</ErrorBox>
        <Link to="/" className="mt-4 inline-block text-sm font-semibold text-brand">← Back home</Link>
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

  return (
    <TripContext.Provider value={ctx}>
      <div className="min-h-dvh pb-24 sm:pb-10">
        {/* header */}
        <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md no-print">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
            <Logo small />
            <div className="ml-auto flex items-center gap-1">
              <SyncPill online={online} pending={data.pending} />
              <ThemeToggle />
              <Button size="sm" variant="secondary" icon={<Share2 className="size-4" />} onClick={() => setInvite(true)}>
                <span className="hidden sm:inline">Invite</span>
              </Button>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-5xl px-4">
          <div className="rise pt-5 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[28px] leading-tight font-extrabold tracking-tight sm:text-4xl">{trip.name}</h1>
              {ctx.closed && <Badge tone="warn"><Lock className="size-3" /> Closed</Badge>}
              {trip.isDemo && <Badge tone="sea">Demo</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink-3">
              {fmtDate(trip.startDate)} – {fmtDate(trip.endDate, { day: 'numeric', month: 'short', year: 'numeric' })} · {data.stops.length} stops · {data.members.length} people · {trip.currency}
            </p>
          </div>

          {/* desktop tabs */}
          <nav className="no-print sticky top-[53px] z-20 -mx-4 mb-4 hidden gap-1 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:flex">
            {TABS.map(({ to, label, Icon }) => (
              <NavLink key={label} to={`/t/${trip.id}${to ? `/${to}` : ''}`} end={to === ''} className={({ isActive }) => cx(
                'flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition',
                isActive ? 'border-brand text-ink' : 'border-transparent text-ink-3 hover:text-ink',
              )}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
            {!ctx.closed && (
              <Button size="sm" className="my-auto ml-auto" icon={<Plus className="size-4" />} onClick={() => ctx.openExpense()}>Add expense</Button>
            )}
          </nav>

          <Suspense fallback={<div className="py-16 text-center"><Spinner /></div>}>
            <Routes>
              <Route index element={<Overview />} />
              <Route path="route" element={<RouteTab />} />
              <Route path="expenses" element={<ExpensesTab />} />
              <Route path="people" element={<PeopleTab onInvite={() => setInvite(true)} />} />
              <Route path="report" element={<ReportTab />} />
              <Route path="*" element={<Navigate to={`/t/${trip.id}`} replace />} />
            </Routes>
          </Suspense>
        </div>

        {/* mobile bottom bar */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden">
          <div className="relative grid grid-cols-5">
            {TABS.map(({ to, label, Icon }) => (
              <NavLink key={label} to={`/t/${trip.id}${to ? `/${to}` : ''}`} end={to === ''} className={({ isActive }) => cx(
                'flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold',
                isActive ? 'text-brand' : 'text-ink-3',
              )}>
                <Icon className="size-5" /> {label}
              </NavLink>
            ))}
          </div>
        </nav>
        {!ctx.closed && (
          <button
            onClick={() => ctx.openExpense()}
            aria-label="Add expense"
            className="no-print fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-2xl bg-brand text-brand-ink shadow-[0_10px_24px_-8px_var(--brand)] active:scale-95 sm:hidden"
          >
            <Plus className="size-7" />
          </button>
        )}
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
  if (!online) return <Badge tone="warn" className="mr-1"><WifiOff className="size-3" /> Offline · changes saved locally</Badge>;
  return (
    <span className="mr-1 hidden items-center gap-1.5 text-xs font-medium text-ink-3 sm:flex" title={pending ? 'Syncing your changes' : 'All changes synced live with your group'}>
      {pending ? <CloudOff className="size-4 animate-pulse" /> : <Cloud className="size-4 text-good" />}
      {pending ? 'Syncing…' : 'Live'}
    </span>
  );
}

function TripSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6" aria-busy="true" aria-label="Loading trip">
      <div className="skeleton mb-3 h-9 w-64" />
      <div className="skeleton mb-8 h-4 w-80" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="skeleton h-28" /><div className="skeleton h-28" /><div className="skeleton h-28" />
      </div>
      <div className="skeleton mt-4 h-64" />
    </div>
  );
}

