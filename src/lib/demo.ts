import { doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { newId, PALETTE, uid } from './db';
import type { Activity, Expense, Member, Stop, Trip } from './types';

/**
 * One-tap demo: the Rajasthan scenario from the problem statement, shifted so that "today" is Day 5
 * of the trip — evaluators land in a live, ongoing trip with a late joiner (Neha, Day 4) and an
 * early leaver (Karan, Day 5) already set up, and can keep adding expenses or close the trip.
 */
export async function createDemoTrip(myName: string): Promise<string> {
  const me = uid();
  if (!me) throw new Error('Not signed in');
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 4);
  const S = start.getTime();
  const at = (day: number, h: number, m = 0) => S + (day - 1) * 86400000 + h * 3600000 + m * 60000;
  const now = Date.now();

  const tripId = newId();
  const code = Array.from(crypto.getRandomValues(new Uint32Array(6)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
  const trip: Omit<Trip, 'id'> = {
    name: 'Rajasthan Trip', origin: 'Delhi', destination: 'Udaipur', startDate: S, endDate: at(6, 20), currency: 'INR',
    joinCode: code, status: 'open', closedAt: null, memberUids: [me], adminUids: [me], budget: 4000000,
    createdBy: me, createdAt: now, isDemo: true,
  };
  const ids = { me: newId(), riya: newId(), karan: newId(), neha: newId() };
  const members: Record<string, Omit<Member, 'id'>> = {
    [ids.me]: { name: myName || 'Aman', uid: me, role: 'admin', joinedAt: S, leftAt: null, color: PALETTE[0], createdAt: now },
    [ids.riya]: { name: 'Riya', uid: null, role: 'member', joinedAt: S, leftAt: null, color: PALETTE[1], createdAt: now + 1 },
    [ids.karan]: { name: 'Karan', uid: null, role: 'member', joinedAt: S, leftAt: at(5, 6, 30), color: PALETTE[2], createdAt: now + 2 },
    [ids.neha]: { name: 'Neha', uid: null, role: 'member', joinedAt: at(4, 10), leftAt: null, color: PALETTE[3], createdAt: now + 3 },
  };

  const b1 = writeBatch(db);
  b1.set(doc(db, 'trips', tripId), trip);
  b1.set(doc(db, 'joinCodes', code), { tripId, createdBy: me });
  b1.set(doc(db, 'trips', tripId, 'members', ids.me), members[ids.me]);
  await b1.commit();

  const b = writeBatch(db);
  const put = (col: string, id: string, data: object) => b.set(doc(db, 'trips', tripId, col, id), data);
  for (const id of [ids.riya, ids.karan, ids.neha]) put('members', id, members[id]);

  const st = { delhi: newId(), jaipur: newId(), ajmer: newId(), pushkar: newId(), udaipur: newId() };
  const stops: Record<string, Omit<Stop, 'id'>> = {
    [st.delhi]: { name: 'Delhi', order: 1000, arrival: null, departure: at(1, 6, 5), notes: 'Meet at New Delhi station, gate 1', lat: 28.6139, lng: 77.209 },
    [st.jaipur]: { name: 'Jaipur', order: 2000, arrival: at(1, 10, 40), departure: at(3, 9), notes: 'Hotel near Hawa Mahal · Amber Fort on Day 2', lat: 26.9124, lng: 75.7873 },
    [st.ajmer]: { name: 'Ajmer', order: 2500, arrival: at(3, 11, 30), departure: at(3, 16), notes: 'Added on Day 3 — Dargah Sharif + Ana Sagar lake', lat: 26.4499, lng: 74.6399 },
    [st.pushkar]: { name: 'Pushkar', order: 3000, arrival: at(3, 17), departure: at(5, 7), notes: 'Sunset at Savitri temple, scooters for the day', lat: 26.4897, lng: 74.5511 },
    [st.udaipur]: { name: 'Udaipur', order: 4000, arrival: at(5, 14), departure: null, notes: 'Lake Pichola boat ride', lat: 24.5854, lng: 73.7125 },
  };
  for (const [id, s] of Object.entries(stops)) put('stops', id, { ...s, updatedAt: now });
  const leg = (a: string, c: string, mode: string, notes = '') => put('legs', `${a}__${c}`, { from: a, to: c, mode, notes, updatedAt: now });
  leg(st.delhi, st.jaipur, 'train', 'Shatabdi 12015');
  leg(st.jaipur, st.ajmer, 'car');
  leg(st.ajmer, st.pushkar, 'car');
  leg(st.pushkar, st.udaipur, 'bus', 'Overnight sleeper cancelled — day bus');

  const all3 = [ids.me, ids.riya, ids.karan];
  const all4 = [ids.me, ids.riya, ids.karan, ids.neha];
  const after = [ids.me, ids.riya, ids.neha];
  type E = Omit<Expense, 'id'>;
  const base = { kind: 'expense' as const, splitValues: null, overrides: [], createdBy: me, createdAt: now, updatedAt: now, version: 1 };
  const expenses: E[] = [
    { ...base, title: 'Jaipur hotel (2 nights)', amount: 900000, category: 'stay', date: at(1, 12), paidBy: ids.me, splitType: 'equal', participants: all3, isFixed: true, notes: 'Booked in advance' },
    { ...base, title: 'Train Delhi → Jaipur', amount: 285000, category: 'transport', date: at(1, 6), paidBy: ids.karan, splitType: 'equal', participants: all3, isFixed: true },
    { ...base, title: 'Dinner at Chokhi Dhani', amount: 240000, category: 'food', date: at(2, 20), paidBy: ids.riya, splitType: 'equal', participants: all3 },
    { ...base, title: 'Amber Fort tickets + guide', amount: 150000, category: 'activities', date: at(2, 10), paidBy: ids.me, splitType: 'exact', participants: all3, splitValues: { [ids.me]: 45000, [ids.riya]: 60000, [ids.karan]: 45000 }, notes: 'Riya took the audio guide' },
    { ...base, title: 'Cab Jaipur → Ajmer → Pushkar', amount: 320000, category: 'transport', date: at(3, 9), paidBy: ids.karan, splitType: 'equal', participants: all3 },
    { ...base, title: 'Scooter rental', amount: 120000, category: 'transport', date: at(4, 11), paidBy: ids.karan, splitType: 'equal', participants: all4 },
    { ...base, title: 'Lunch at Sunset Café', amount: 100000, category: 'food', date: at(4, 14), paidBy: ids.neha, splitType: 'equal', participants: after, notes: 'Karan skipped lunch · ₹1000 ÷ 3 rounds to the paisa' },
    { ...base, title: 'Pushkar market shopping', amount: 275000, category: 'shopping', date: at(4, 17), paidBy: ids.riya, splitType: 'shares', participants: [ids.riya, ids.neha], splitValues: { [ids.riya]: 2, [ids.neha]: 1 } },
    { ...base, title: 'Bus Pushkar → Udaipur', amount: 180000, category: 'transport', date: at(5, 7), paidBy: ids.me, splitType: 'equal', participants: after, notes: 'Karan left in the morning, not charged' },
    { ...base, title: 'Lake Pichola boat ride', amount: 160000, category: 'activities', date: at(5, 16), paidBy: ids.neha, splitType: 'equal', participants: after },
  ].filter((e) => e.date <= now + 3600000) as E[];
  // fixed ids → rounding (who absorbs the extra paisa) is identical in every demo
  expenses.forEach((e, i) => put('expenses', `demo-expense-${i + 1}`, e));

  const acts: [number, string][] = [
    [S - 86400000 * 3, `${members[ids.me].name} created the trip`],
    [S - 86400000 * 3 + 60000, 'Riya and Karan joined via invite link'],
    [at(3, 8), 'added stop Ajmer between Jaipur and Pushkar'],
    [at(4, 10), 'Neha joined the trip (Day 4)'],
    [at(5, 6, 30), 'Karan left the trip (Day 5)'],
  ];
  for (const [t, text] of acts) put('activity', newId(), { at: t, actor: me, text, icon: 'dot' } satisfies Omit<Activity, 'id'>);
  await b.commit();
  return tripId;
}
