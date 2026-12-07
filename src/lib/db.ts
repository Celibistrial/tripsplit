import {
  arrayRemove, arrayUnion, collection, doc, getDoc, getDocs, query, runTransaction, where, writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { Activity, Expense, Member, Stop, TravelMode, Trip } from './types';

export const PALETTE = ['#f97316', '#0ea5e9', '#a855f7', '#10b981', '#ef4444', '#eab308', '#ec4899', '#14b8a6', '#6366f1', '#84cc16'];

export const uid = () => auth.currentUser?.uid ?? '';
export const newId = () => doc(collection(db, '_')).id;

const tripRef = (tripId: string) => doc(db, 'trips', tripId);
const sub = (tripId: string, name: string, id: string) => doc(db, 'trips', tripId, name, id);

export class ConflictError extends Error {
  latest: Expense | null;
  constructor(latest: Expense | null) {
    super(latest ? 'Someone else edited this expense while you were editing it.' : 'This expense was deleted by someone else.');
    this.latest = latest;
  }
}

/** Strip undefined so Firestore accepts the object. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = crypto.getRandomValues(new Uint32Array(6));
  for (const n of buf) s += alphabet[n % alphabet.length];
  return s;
}

/**
 * Wait for a write to be confirmed by the server, but at most `ms`. Offline, Firestore has already
 * applied the write locally and syncs it later, so the UI shouldn't hang waiting. Errors that
 * arrive after the timeout go to `onLateError`.
 */
export function quick<T>(p: Promise<T>, onLateError: (e: unknown) => void, ms = 1500): Promise<void> {
  let timedOut = false;
  p.catch((e) => { if (timedOut) onLateError(e); });
  return Promise.race([
    p.then(() => undefined),
    new Promise<void>((r) => setTimeout(() => { timedOut = true; r(); }, ms)),
  ]);
}

export function logActivity(b: WriteBatch, tripId: string, text: string, icon = 'dot') {
  const a: Omit<Activity, 'id'> = { at: Date.now(), actor: uid(), text, icon };
  b.set(sub(tripId, 'activity', newId()), a);
}

/* ---------------- trips ---------------- */

export interface NewTrip {
  name: string;
  origin: string;
  destination: string;
  startDate: number;
  endDate: number;
  currency: string;
  myName: string;
  budget?: number | null;
}

export async function createTrip(t: NewTrip, opts: { isDemo?: boolean; joinedAt?: number } = {}): Promise<{ tripId: string; meId: string }> {
  const me = uid();
  if (!me) throw new Error('Not signed in');
  const tripId = newId();
  const joinCode = makeCode();
  const meId = newId();
  const now = Date.now();
  const trip: Omit<Trip, 'id'> = {
    name: t.name.trim(), origin: t.origin.trim(), destination: t.destination.trim(),
    startDate: t.startDate, endDate: t.endDate, currency: t.currency, joinCode,
    status: 'open', closedAt: null, memberUids: [me], adminUids: [me], budget: t.budget ?? null,
    createdBy: me, createdAt: now, isDemo: !!opts.isDemo,
  };
  const b = writeBatch(db);
  b.set(tripRef(tripId), trip);
  b.set(doc(db, 'joinCodes', joinCode), { tripId, createdBy: me });
  const member: Omit<Member, 'id'> = {
    name: t.myName.trim(), uid: me, role: 'admin', joinedAt: opts.joinedAt ?? Math.min(now, t.startDate), leftAt: null, color: PALETTE[0], createdAt: now,
  };
  b.set(sub(tripId, 'members', meId), member);
  const o = newId(), d = newId();
  b.set(sub(tripId, 'stops', o), { name: trip.origin, order: 1000, arrival: null, departure: null, notes: '', updatedAt: now });
  b.set(sub(tripId, 'stops', d), { name: trip.destination, order: 2000, arrival: null, departure: null, notes: '', updatedAt: now });
  b.set(sub(tripId, 'legs', `${o}__${d}`), { from: o, to: d, mode: 'car', updatedAt: now });
  logActivity(b, tripId, `${member.name} created the trip`, 'plus');
  await b.commit();
  return { tripId, meId };
}

export async function updateTrip(tripId: string, patch: Partial<Trip>, activity?: string) {
  const b = writeBatch(db);
  b.update(tripRef(tripId), clean(patch));
  if (activity) logActivity(b, tripId, activity, 'settings');
  await b.commit();
}

export async function findTripByCode(code: string): Promise<string | null> {
  const s = await getDoc(doc(db, 'joinCodes', code.trim().toUpperCase()));
  return s.exists() ? (s.data().tripId as string) : null;
}

export async function getTripPreview(tripId: string) {
  const [t, ms] = await Promise.all([getDoc(tripRef(tripId)), getDocs(collection(db, 'trips', tripId, 'members'))]);
  if (!t.exists()) return null;
  return {
    trip: { id: t.id, ...t.data() } as Trip,
    members: ms.docs.map((d) => ({ id: d.id, ...d.data() }) as Member),
  };
}

/** Join an ongoing trip. Records the join time (now) — or claims a placeholder an admin created. */
export async function joinTrip(tripId: string, name: string, claimMemberId?: string | null): Promise<string> {
  const me = uid();
  const b = writeBatch(db);
  b.update(tripRef(tripId), { memberUids: arrayUnion(me) });
  let memberId = claimMemberId ?? '';
  if (claimMemberId) {
    b.update(sub(tripId, 'members', claimMemberId), { uid: me });
    logActivity(b, tripId, `${name} joined and claimed their spot`, 'join');
  } else {
    memberId = newId();
    const existing = await getDocs(collection(db, 'trips', tripId, 'members'));
    const m: Omit<Member, 'id'> = {
      name: name.trim(), uid: me, role: 'member', joinedAt: Date.now(), leftAt: null,
      color: PALETTE[existing.size % PALETTE.length], createdAt: Date.now(),
    };
    b.set(sub(tripId, 'members', memberId), m);
    logActivity(b, tripId, `${name} joined the trip`, 'join');
  }
  await b.commit();
  return memberId;
}

export async function myTrips(): Promise<Trip[]> {
  const s = await getDocs(query(collection(db, 'trips'), where('memberUids', 'array-contains', uid())));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }) as Trip).sort((a, b) => b.createdAt - a.createdAt);
}

export async function setTripStatus(tripId: string, status: 'open' | 'closed', actorName: string) {
  const b = writeBatch(db);
  b.update(tripRef(tripId), { status, closedAt: status === 'closed' ? Date.now() : null });
  logActivity(b, tripId, status === 'closed' ? `${actorName} closed the trip and generated the settlement` : `${actorName} reopened the trip`, status === 'closed' ? 'lock' : 'unlock');
  await b.commit();
}

/* ---------------- members ---------------- */

export async function addPlaceholderMember(tripId: string, name: string, joinedAt: number, index: number) {
  const b = writeBatch(db);
  const m: Omit<Member, 'id'> = { name: name.trim(), uid: null, role: 'member', joinedAt, leftAt: null, color: PALETTE[index % PALETTE.length], createdAt: Date.now() };
  const id = newId();
  b.set(sub(tripId, 'members', id), m);
  logActivity(b, tripId, `${name} was added to the trip`, 'join');
  await b.commit();
  return id;
}

export async function updateMember(tripId: string, memberId: string, patch: Partial<Member>, activity?: string) {
  const b = writeBatch(db);
  b.update(sub(tripId, 'members', memberId), clean(patch));
  if (activity) logActivity(b, tripId, activity, 'user');
  await b.commit();
}

export async function setRole(tripId: string, m: Member, role: 'admin' | 'member', trip: Trip) {
  if (!m.uid) throw new Error('Only people who have joined with their own device can be admins');
  const admins = new Set(trip.adminUids);
  if (role === 'admin') admins.add(m.uid);
  else admins.delete(m.uid);
  if (admins.size === 0) throw new Error('A trip needs at least one admin');
  const b = writeBatch(db);
  b.update(sub(tripId, 'members', m.id), { role });
  b.update(tripRef(tripId), { adminUids: [...admins] });
  logActivity(b, tripId, `${m.name} is now ${role === 'admin' ? 'an admin' : 'a member'}`, 'shield');
  await b.commit();
}

/**
 * One atomic batch: optionally update a member (e.g. new leave time) and re-split the expenses that
 * affects. Each expense edit bumps `version`, so it conflicts cleanly with anyone editing it at once.
 */
export async function applyMemberChange(
  tripId: string,
  member: { id: string; patch: Partial<Member> } | null,
  expenses: { e: Expense; patch: Partial<Expense> }[],
  activity: string,
) {
  const b = writeBatch(db);
  if (member) b.update(sub(tripId, 'members', member.id), clean(member.patch));
  for (const { e, patch } of expenses) {
    b.update(sub(tripId, 'expenses', e.id), clean({ ...patch, version: (e.version ?? 1) + 1, updatedAt: Date.now() }));
  }
  logActivity(b, tripId, activity, 'user');
  await b.commit();
}

export async function removeMember(tripId: string, m: Member) {
  const b = writeBatch(db);
  b.delete(sub(tripId, 'members', m.id));
  // revoke their access too, otherwise they could still read the trip and couldn't rejoin
  if (m.uid) b.update(tripRef(tripId), { memberUids: arrayRemove(m.uid), adminUids: arrayRemove(m.uid) });
  logActivity(b, tripId, `${m.name} was removed`, 'user');
  await b.commit();
}

/* ---------------- route ---------------- */

export async function addStop(tripId: string, s: Omit<Stop, 'id'>, prev?: Stop | null, next?: Stop | null, inheritMode?: TravelMode, id = newId()) {
  const now = Date.now();
  const b = writeBatch(db);
  b.set(sub(tripId, 'stops', id), clean({ ...s, updatedAt: now }));
  // When a stop is inserted between A and C, both new journeys inherit the old A→C mode.
  if (prev) b.set(sub(tripId, 'legs', `${prev.id}__${id}`), { from: prev.id, to: id, mode: inheritMode ?? 'car', updatedAt: now });
  if (next) b.set(sub(tripId, 'legs', `${id}__${next.id}`), { from: id, to: next.id, mode: inheritMode ?? 'car', updatedAt: now });
  logActivity(b, tripId, `added stop ${s.name}${prev && next ? ` between ${prev.name} and ${next.name}` : ''}`, 'pin');
  await b.commit();
  return id;
}

/** Field-level update: two people editing different fields of the same stop never overwrite each other. */
export async function updateStop(tripId: string, stopId: string, patch: Partial<Stop>, activity?: string) {
  const b = writeBatch(db);
  b.update(sub(tripId, 'stops', stopId), clean({ ...patch, updatedAt: Date.now() }));
  if (activity) logActivity(b, tripId, activity, 'pin');
  await b.commit();
}

export async function deleteStop(tripId: string, s: Stop, prev?: Stop | null, next?: Stop | null, bridgeMode?: TravelMode) {
  const b = writeBatch(db);
  b.delete(sub(tripId, 'stops', s.id));
  // keep the journey that now directly connects the neighbours
  if (prev && next) b.set(sub(tripId, 'legs', `${prev.id}__${next.id}`), { from: prev.id, to: next.id, mode: bridgeMode ?? 'car', updatedAt: Date.now() }, { merge: true });
  logActivity(b, tripId, `removed stop ${s.name}`, 'trash');
  await b.commit();
}

/** Reordering writes a single fractional `order` value, so concurrent reorders never corrupt the list. */
export async function moveStop(tripId: string, s: Stop, newOrder: number, newLegs: { from: Stop; to: Stop; mode: TravelMode }[] = []) {
  const b = writeBatch(db);
  b.update(sub(tripId, 'stops', s.id), { order: newOrder, updatedAt: Date.now() });
  for (const l of newLegs) b.set(sub(tripId, 'legs', `${l.from.id}__${l.to.id}`), { from: l.from.id, to: l.to.id, mode: l.mode, updatedAt: Date.now() });
  logActivity(b, tripId, `moved ${s.name} in the route`, 'route');
  await b.commit();
}

export async function setLegMode(tripId: string, from: Stop, to: Stop, mode: TravelMode, notes?: string) {
  const b = writeBatch(db);
  b.set(sub(tripId, 'legs', `${from.id}__${to.id}`), clean({ from: from.id, to: to.id, mode, notes, updatedAt: Date.now() }), { merge: true });
  logActivity(b, tripId, `set ${from.name} → ${to.name} to ${mode}`, 'route');
  await b.commit();
}

/* ---------------- expenses ---------------- */

export async function addExpense(tripId: string, e: Omit<Expense, 'id' | 'version' | 'createdAt' | 'updatedAt' | 'createdBy'>, activity: string, id = newId()) {
  const now = Date.now();
  const b = writeBatch(db);
  b.set(sub(tripId, 'expenses', id), clean({ ...e, createdBy: uid(), createdAt: now, updatedAt: now, version: 1 }));
  logActivity(b, tripId, activity, e.kind === 'settlement' ? 'handshake' : 'receipt');
  await b.commit();
  return id;
}

/**
 * Optimistic concurrency: the edit only applies if nobody changed the expense since the editor
 * opened it (same `version`). Otherwise a ConflictError carries the latest copy back to the UI.
 */
export async function updateExpense(tripId: string, id: string, baseVersion: number, patch: Partial<Expense>, activity: string) {
  const ref = sub(tripId, 'expenses', id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ConflictError(null);
    const cur = { id: snap.id, ...snap.data() } as Expense;
    if ((cur.version ?? 1) !== baseVersion) throw new ConflictError(cur);
    tx.update(ref, clean({ ...patch, version: baseVersion + 1, updatedAt: Date.now() }));
    tx.set(sub(tripId, 'activity', newId()), { at: Date.now(), actor: uid(), text: activity, icon: 'edit' });
  });
}

export async function deleteExpense(tripId: string, e: Expense, actorName: string) {
  const b = writeBatch(db);
  b.delete(sub(tripId, 'expenses', e.id));
  logActivity(b, tripId, `${actorName} deleted “${e.title}”`, 'trash');
  await b.commit();
}

