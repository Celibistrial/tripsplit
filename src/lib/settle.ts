import { computeShares } from './split';
import type { Expense } from './types';

/* ---------------- balances ---------------- */

export interface PersonTotals {
  /** total this person paid out for real expenses */
  paid: number;
  /** total this person consumed (their shares of real expenses) */
  consumed: number;
  /** settlement payments sent / received */
  sent: number;
  received: number;
  /** positive = is owed money, negative = owes money */
  net: number;
}

/**
 * Net balance per member. Paying for an expense credits the payer with the full amount; every
 * participant (including the payer) is debited with their share. So if the payer is also in the
 * split, their own share cancels out and is never "owed to themselves".
 * Settlement payments move money directly: sender's net goes up, receiver's goes down.
 */
export function computeBalances(memberIds: string[], expenses: Expense[], asOf?: number): Record<string, PersonTotals> {
  const out: Record<string, PersonTotals> = {};
  const row = (id: string) => (out[id] ??= { paid: 0, consumed: 0, sent: 0, received: 0, net: 0 });
  memberIds.forEach(row);
  for (const e of expenses) {
    if (asOf != null && e.date > asOf) continue;
    const r = computeShares(e);
    if (!r.ok) continue; // invalid expenses are never counted (the UI blocks saving them)
    if (e.kind === 'settlement') {
      row(e.paidBy).sent += e.amount;
      row(e.paidBy).net += e.amount;
      for (const [id, s] of Object.entries(r.shares)) {
        row(id).received += s;
        row(id).net -= s;
      }
      continue;
    }
    row(e.paidBy).paid += e.amount;
    row(e.paidBy).net += e.amount;
    for (const [id, s] of Object.entries(r.shares)) {
      row(id).consumed += s;
      row(id).net -= s;
    }
  }
  return out;
}

/* ---------------- debt simplification ---------------- */

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** Greedy: repeatedly match the biggest debtor with the biggest creditor. At most n-1 transfers. */
function greedy(entries: [string, number][]): Transfer[] {
  const cred = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const debt = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const byAmt = (a: { id: string; v: number }, b: { id: string; v: number }) => b.v - a.v || (a.id < b.id ? -1 : 1);
  const out: Transfer[] = [];
  while (cred.length && debt.length) {
    cred.sort(byAmt);
    debt.sort(byAmt);
    const c = cred[0], d = debt[0];
    const amt = Math.min(c.v, d.v);
    out.push({ from: d.id, to: c.id, amount: amt });
    c.v -= amt;
    d.v -= amt;
    if (c.v === 0) cred.shift();
    if (d.v === 0) debt.shift();
  }
  return out;
}

export const EXACT_LIMIT = 18;

/**
 * Minimum-transaction settlement.
 *
 * The minimum number of transfers to settle n non-zero balances is n − k, where k is the largest
 * number of disjoint groups that each sum to zero (each group of size s settles in s−1 transfers).
 * For up to EXACT_LIMIT people with non-zero balances we find k exactly with a bitmask DP over
 * subsets (O(2^n · n)); larger groups fall back to the greedy heuristic (≤ n−1 transfers).
 * Circular debts (A→B→C→A) disappear automatically because only net balances are settled.
 */
export function settle(net: Record<string, number>): { transfers: Transfer[]; exact: boolean } {
  const entries = Object.entries(net)
    .filter(([, v]) => v !== 0)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const n = entries.length;
  if (n === 0) return { transfers: [], exact: true };
  if (n > EXACT_LIMIT) return { transfers: greedy(entries), exact: false };

  const full = (1 << n) - 1;
  const sum = new Float64Array(1 << n);
  for (let m = 1; m <= full; m++) {
    const low = m & -m;
    sum[m] = sum[m ^ low] + entries[31 - Math.clz32(low)][1];
  }
  const dp = new Int8Array(1 << n);
  for (let m = 1; m <= full; m++) {
    let best = 0;
    for (let rest = m; rest; rest &= rest - 1) {
      const v = dp[m ^ (rest & -rest)];
      if (v > best) best = v;
    }
    dp[m] = best + (sum[m] === 0 ? 1 : 0);
  }

  // Reconstruct the zero-sum groups by walking back from the full set.
  const groups: [string, number][][] = [];
  let mask = full;
  let current: [string, number][] = [];
  while (mask) {
    const target = dp[mask] - (sum[mask] === 0 ? 1 : 0);
    for (let rest = mask; rest; rest &= rest - 1) {
      const bit = rest & -rest;
      if (dp[mask ^ bit] === target) {
        current.push(entries[31 - Math.clz32(bit)]);
        mask ^= bit;
        break;
      }
    }
    if (sum[mask] === 0) {
      groups.push(current);
      current = [];
    }
  }

  return { transfers: groups.flatMap(greedy), exact: true };
}

/* ---------------- analytics ---------------- */

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function analyse(memberIds: string[], expenses: Expense[]) {
  const real = expenses.filter((e) => e.kind !== 'settlement');
  const total = real.reduce((a, e) => a + e.amount, 0);
  const byCategory: Record<string, number> = {};
  const byDay: Record<string, number> = {};
  for (const e of real) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
    const k = dayKey(e.date);
    byDay[k] = (byDay[k] ?? 0) + e.amount;
  }
  const balances = computeBalances(memberIds, expenses);
  const { transfers, exact } = settle(Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, v.net])));
  return { total, byCategory, byDay, balances, transfers, exact };
}
