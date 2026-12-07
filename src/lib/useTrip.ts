import { useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from './firebase';
import { useAuth } from './auth';
import type { Activity, Expense, Leg, Member, Stop, Trip } from './types';

export interface TripData {
  trip: Trip | null;
  members: Member[];
  stops: Stop[];
  legs: Record<string, Leg>;
  expenses: Expense[];
  activity: Activity[];
  loading: boolean;
  error: string | null;
  /** true while there are local writes not yet confirmed by the server */
  pending: boolean;
  me: Member | null;
  isAdmin: boolean;
  isMember: boolean;
}

/** Live subscription to every part of a trip. Every change by any member shows up for everyone instantly. */
export function useTrip(tripId: string | undefined): TripData {
  const { user } = useAuth();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [legs, setLegs] = useState<Record<string, Leg>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [pendingMap, setPendingMap] = useState<Record<string, boolean>>({});

  const isMember = !!(trip && user && trip.memberUids.includes(user.uid));

  useEffect(() => {
    if (!tripId || !user) return;
    setLoaded({});
    setError(null);
    return onSnapshot(
      doc(db, 'trips', tripId),
      { includeMetadataChanges: true },
      (s) => {
        setTrip(s.exists() ? ({ id: s.id, ...s.data() } as Trip) : null);
        setLoaded((l) => ({ ...l, trip: true }));
        setPendingMap((p) => ({ ...p, trip: s.metadata.hasPendingWrites }));
        if (!s.exists()) setError('This trip does not exist or was deleted.');
      },
      (e) => { setError(e.message); setLoaded((l) => ({ ...l, trip: true })); },
    );
  }, [tripId, user]);

  useEffect(() => {
    if (!tripId || !user) return;
    return onSnapshot(collection(db, 'trips', tripId, 'members'), (s) => {
      setMembers(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Member).sort((a, b) => a.joinedAt - b.joinedAt || (a.createdAt ?? 0) - (b.createdAt ?? 0)));
      setLoaded((l) => ({ ...l, members: true }));
    }, (e) => setError(e.message));
  }, [tripId, user]);

  useEffect(() => {
    if (!tripId || !user || !isMember) return;
    const opts = { includeMetadataChanges: true };
    const unsubs = [
      onSnapshot(collection(db, 'trips', tripId, 'stops'), opts, (s) => {
        setStops(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Stop).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)));
        setLoaded((l) => ({ ...l, stops: true }));
        setPendingMap((p) => ({ ...p, stops: s.metadata.hasPendingWrites }));
      }, (e) => setError(e.message)),
      onSnapshot(collection(db, 'trips', tripId, 'legs'), (s) => {
        setLegs(Object.fromEntries(s.docs.map((d) => [d.id, { id: d.id, ...d.data() } as Leg])));
      }, (e) => setError(e.message)),
      onSnapshot(collection(db, 'trips', tripId, 'expenses'), opts, (s) => {
        setExpenses(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Expense).sort((a, b) => b.date - a.date || (b.createdAt ?? 0) - (a.createdAt ?? 0)));
        setLoaded((l) => ({ ...l, expenses: true }));
        setPendingMap((p) => ({ ...p, expenses: s.metadata.hasPendingWrites }));
      }, (e) => setError(e.message)),
      onSnapshot(query(collection(db, 'trips', tripId, 'activity'), orderBy('at', 'desc'), limit(100)), (s) => {
        setActivity(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Activity));
      }, () => {}),
    ];
    return () => unsubs.forEach((u) => u());
  }, [tripId, user, isMember]);

  const me = useMemo(() => members.find((m) => m.uid === user?.uid) ?? null, [members, user]);
  const isAdmin = !!(trip && user && trip.adminUids.includes(user.uid));
  const loading = !loaded.trip || !loaded.members || (isMember && (!loaded.stops || !loaded.expenses));
  const pending = Object.values(pendingMap).some(Boolean);

  return { trip, members, stops, legs, expenses, activity, loading, error, pending, me, isAdmin, isMember };
}
