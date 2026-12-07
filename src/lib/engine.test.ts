import { describe, expect, it } from 'vitest';
import { apportion, computeShares, defaultParticipants, eligibilityIssues, isActiveAt, removeParticipant } from './split';
import { analyse, computeBalances, settle } from './settle';
import { toMinor, formatMoney } from './money';
import type { Expense, Member } from './types';

const D = (day: number, h = 12) => Date.UTC(2026, 11, day, h);
const mem = (id: string, joinedAt = D(1, 0), leftAt: number | null = null): Member => ({
  id, name: id, uid: null, role: 'member', joinedAt, leftAt, color: '#000',
});
let n = 0;
const exp = (p: Partial<Expense> & Pick<Expense, 'amount' | 'paidBy' | 'participants'>): Expense => ({
  id: `e${++n}`, kind: 'expense', title: 't', category: 'other', date: D(1), splitType: 'equal', ...p,
});
const sumVals = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const nets = (b: ReturnType<typeof computeBalances>) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.net]));

describe('money parsing', () => {
  it('parses to integer minor units', () => {
    expect(toMinor('1,200.5')).toBe(120050);
    expect(toMinor('0.07')).toBe(7);
    expect(toMinor('abc')).toBeNull();
    expect(toMinor('100', 'JPY')).toBe(100);
    expect(formatMoney(240000)).toBe('₹2,400');
    expect(formatMoney(-1050)).toBe('−₹10.50');
  });
});

describe('rounding always sums to the total', () => {
  it('₹100 / 3', () => {
    const r = computeShares({ amount: 10000, splitType: 'equal', participants: ['a', 'b', 'c'] });
    expect(r.ok && sumVals(r.shares)).toBe(10000);
    expect(r.ok && Object.values(r.shares).sort()).toEqual([3333, 3333, 3334]);
  });
  it('fuzz: equal, shares and percent splits always add up exactly', () => {
    for (let i = 0; i < 3000; i++) {
      const k = 1 + (i % 9);
      const ids = Array.from({ length: k }, (_, j) => `p${j}`);
      const amount = 1 + ((i * 7919) % 999983);
      const w = ids.map((_, j) => ((i + j) % 5) + 1);
      expect(sumVals(apportion(amount, ids, w, `s${i}`))).toBe(amount);
      const eq = computeShares({ id: `x${i}`, amount, splitType: 'equal', participants: ids });
      expect(eq.ok && sumVals(eq.shares)).toBe(amount);
      if (eq.ok) expect(Math.max(...Object.values(eq.shares)) - Math.min(...Object.values(eq.shares))).toBeLessThanOrEqual(1);
    }
  });
  it('percent split with thirds', () => {
    const r = computeShares({ amount: 100001, splitType: 'percent', participants: ['a', 'b', 'c'], splitValues: { a: 33.33, b: 33.33, c: 33.34 } });
    expect(r.ok && sumVals(r.shares)).toBe(100001);
  });
  it('rejects exact splits that do not match and percents that do not add to 100', () => {
    expect(computeShares({ amount: 1000, splitType: 'exact', participants: ['a', 'b'], splitValues: { a: 500, b: 400 } }).ok).toBe(false);
    expect(computeShares({ amount: 1000, splitType: 'exact', participants: ['a', 'b'], splitValues: { a: 600, b: 400 } }).ok).toBe(true);
    expect(computeShares({ amount: 1000, splitType: 'percent', participants: ['a', 'b'], splitValues: { a: 50, b: 40 } }).ok).toBe(false);
  });
  it('the extra paisa rotates between expenses', () => {
    const who = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const r = computeShares({ id: `exp-${i}`, amount: 100, splitType: 'equal', participants: ['a', 'b', 'c'] });
      if (r.ok) who.add(Object.entries(r.shares).find(([, v]) => v === 34)![0]);
    }
    expect(who.size).toBe(3);
  });
});

describe('late joiners and early leavers', () => {
  const members = [mem('aman'), mem('riya'), mem('karan', D(1, 0), D(5, 0)), mem('neha', D(4, 9))];
  it('defaults include only people active on the expense date', () => {
    expect(defaultParticipants(members, D(2))).toEqual(['aman', 'riya', 'karan']);
    expect(defaultParticipants(members, D(4, 10))).toEqual(['aman', 'riya', 'karan', 'neha']);
    expect(defaultParticipants(members, D(5, 10))).toEqual(['aman', 'riya', 'neha']);
    expect(isActiveAt(members[3], D(4, 8))).toBe(false);
  });
  it('flags inactive participants unless an admin override is recorded', () => {
    const e = { participants: ['aman', 'neha', 'karan'], date: D(5, 10), overrides: [] as string[] };
    expect(eligibilityIssues(e, members)).toEqual([
      { memberId: 'neha', reason: 'not-joined' },
      { memberId: 'karan', reason: 'left' },
    ].filter((x) => x.memberId !== 'neha'));
    expect(eligibilityIssues({ ...e, date: D(2) }, members)).toEqual([{ memberId: 'neha', reason: 'not-joined' }]);
    expect(eligibilityIssues({ ...e, date: D(2), overrides: ['neha'] }, members)).toEqual([]);
  });
});

describe('balances', () => {
  it('payer in their own split is not owed their own share', () => {
    const b = computeBalances(['a', 'b'], [exp({ amount: 1000, paidBy: 'a', participants: ['a', 'b'] })]);
    expect(b.a.net).toBe(500);
    expect(b.b.net).toBe(-500);
  });
  it('split among only some people leaves others untouched', () => {
    const b = computeBalances(['a', 'b', 'c'], [exp({ amount: 900, paidBy: 'a', participants: ['a', 'b'] })]);
    expect(b.c.net).toBe(0);
  });
  it('balances always sum to zero', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const es = Array.from({ length: 200 }, (_, i) =>
      exp({ amount: 1 + ((i * 104729) % 50000), paidBy: ids[i % 5], participants: ids.filter((_, j) => (i + j) % 3 !== 0) }));
    expect(sumVals(nets(computeBalances(ids, es)))).toBe(0);
  });
  it('settlement payments reduce what is owed', () => {
    const es = [
      exp({ amount: 1000, paidBy: 'a', participants: ['a', 'b'] }),
      exp({ kind: 'settlement', amount: 500, paidBy: 'b', participants: ['a'] }),
    ];
    const b = computeBalances(['a', 'b'], es);
    expect(b.a.net).toBe(0);
    expect(b.b.net).toBe(0);
  });
  it('balance as of a point in time', () => {
    const es = [exp({ amount: 1000, paidBy: 'a', participants: ['a', 'b'], date: D(1) }), exp({ amount: 3000, paidBy: 'b', participants: ['a', 'b'], date: D(3) })];
    expect(computeBalances(['a', 'b'], es, D(2)).a.net).toBe(500);
    expect(computeBalances(['a', 'b'], es).a.net).toBe(-1000);
  });
});

describe('debt simplification', () => {
  const apply = (net: Record<string, number>, t: { from: string; to: string; amount: number }[]) => {
    const r = { ...net };
    for (const x of t) { r[x.from] += x.amount; r[x.to] -= x.amount; }
    return r;
  };
  it('circular debts A→B→C→A cancel out', () => {
    const es = [
      exp({ amount: 1000, paidBy: 'b', participants: ['a'] }),
      exp({ amount: 1000, paidBy: 'c', participants: ['b'] }),
      exp({ amount: 1000, paidBy: 'a', participants: ['c'] }),
    ];
    expect(settle(nets(computeBalances(['a', 'b', 'c'], es))).transfers).toEqual([]);
  });
  it('finds the true minimum where greedy would not', () => {
    // two independent zero-sum pairs + a triple: optimum is 1 + 1 + 2 = 4 transfers
    const net = { a: 500, b: -500, c: 700, d: -700, e: 300, f: 400, g: -700 };
    const r = settle(net);
    expect(r.exact).toBe(true);
    expect(r.transfers.length).toBe(4);
    expect(Object.values(apply(net, r.transfers)).every((v) => v === 0)).toBe(true);
  });
  it('fuzz: transfers always clear every balance, never exceed n-1', () => {
    for (let i = 0; i < 300; i++) {
      const k = 2 + (i % 10);
      const net: Record<string, number> = {};
      let s = 0;
      for (let j = 0; j < k - 1; j++) { const v = ((i * 31 + j * 17) % 2001) - 1000; net[`p${j}`] = v; s += v; }
      net[`p${k - 1}`] = -s;
      const { transfers } = settle(net);
      expect(Object.values(apply(net, transfers)).every((v) => v === 0)).toBe(true);
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, Object.values(net).filter((v) => v).length - 1));
      expect(transfers.every((t) => t.amount > 0)).toBe(true);
    }
  });
});

describe('PS sample scenario: Rajasthan trip', () => {
  const members = [mem('aman'), mem('riya'), mem('karan'), mem('neha', D(4, 9))];
  const ids = members.map((m) => m.id);
  const es = [
    exp({ title: 'Jaipur hotel', amount: 900000, paidBy: 'aman', participants: ['aman', 'riya', 'karan'], category: 'stay', isFixed: true, date: D(1) }),
    exp({ title: 'Dinner', amount: 240000, paidBy: 'riya', participants: defaultParticipants(members, D(2, 20)), category: 'food', date: D(2, 20) }),
    exp({ title: 'Scooter rental', amount: 120000, paidBy: 'karan', participants: defaultParticipants(members, D(4, 11)), category: 'transport', date: D(4, 11) }),
  ];
  it('Neha is only charged for the scooter', () => {
    const b = computeBalances(ids, es);
    expect(b.neha.consumed).toBe(30000);
    expect(sumVals(nets(b))).toBe(0);
  });
  it('produces a minimal settlement', () => {
    const a = analyse(ids, es);
    expect(a.total).toBe(1260000);
    // aman +9000 − 3000 − 800 − 300 = +4900 ; riya −1700 ; karan −2900 ; neha −300
    expect(a.balances.aman.net).toBe(900000 - 300000 - 80000 - 30000);
    expect(a.transfers.length).toBeLessThanOrEqual(3);
    const after = { ...nets(a.balances) };
    for (const t of a.transfers) { after[t.from] += t.amount; after[t.to] -= t.amount; }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
});

describe('review fixes', () => {
  it('toMinor rounds half up without float error', () => {
    expect(toMinor('1.005')).toBe(101);
    expect(toMinor('2.675')).toBe(268);
    expect(toMinor('0.004')).toBe(0);
    expect(toMinor('7.5', 'JPY')).toBe(8);
  });
  it('rejects non-finite and vanishing weights', () => {
    expect(computeShares({ amount: 1000, splitType: 'shares', participants: ['a', 'b'], splitValues: { a: Infinity, b: 1 } }).ok).toBe(false);
    expect(computeShares({ amount: 1000, splitType: 'shares', participants: ['a', 'b'], splitValues: { a: NaN, b: 1 } }).ok).toBe(false);
    expect(computeShares({ amount: 1000, splitType: 'shares', participants: ['a'], splitValues: { a: 1e-9 } }).ok).toBe(false);
    expect(computeShares({ amount: 1000, splitType: 'percent', participants: ['a', 'b'], splitValues: { a: Infinity, b: 0 } }).ok).toBe(false);
  });
  it('settlement payments never raise eligibility issues', () => {
    const members = [mem('a'), mem('b', D(5))];
    expect(eligibilityIssues({ kind: 'settlement', participants: ['b'], date: D(2), overrides: [] }, members)).toEqual([]);
  });
  it('removeParticipant keeps ratios and exact totals', () => {
    const eq = exp({ amount: 1000, paidBy: 'a', participants: ['a', 'b', 'c'] });
    expect(removeParticipant(eq, 'c')).toMatchObject({ participants: ['a', 'b'], splitType: 'equal' });
    const ex = exp({ amount: 1000, paidBy: 'a', participants: ['a', 'b', 'c'], splitType: 'exact', splitValues: { a: 500, b: 300, c: 200 } });
    const r = removeParticipant(ex, 'c')!;
    expect(r.splitType).toBe('shares');
    const s = computeShares({ ...ex, ...r });
    expect(s.ok && s.shares).toEqual({ a: 625, b: 375 });
    const pc = exp({ amount: 999, paidBy: 'a', participants: ['a', 'b', 'c'], splitType: 'percent', splitValues: { a: 50, b: 25, c: 25 } });
    const s2 = computeShares({ ...pc, ...removeParticipant(pc, 'b')! });
    expect(s2.ok && sumVals(s2.shares)).toBe(999);
    expect(removeParticipant(exp({ amount: 1, paidBy: 'a', participants: ['a'] }), 'a')).toBeNull();
  });
  it('join at 14:05:30 is included in an expense logged at 14:05', () => {
    const m = mem('n', Date.UTC(2026, 11, 4, 14, 5, 30));
    expect(isActiveAt(m, Date.UTC(2026, 11, 4, 14, 5))).toBe(true);
    expect(isActiveAt(m, Date.UTC(2026, 11, 4, 14, 4))).toBe(false);
  });
});
