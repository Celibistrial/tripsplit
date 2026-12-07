import type { Expense, Member, SplitType } from './types';

/**
 * Deterministic share computation. Every function here is pure and works in integer minor units,
 * so the shares of an expense ALWAYS sum exactly to its amount.
 */

export interface SplitInput {
  id?: string;
  amount: number;
  splitType: SplitType;
  participants: string[];
  splitValues?: Record<string, number> | null;
}

export type SplitResult = { ok: true; shares: Record<string, number> } | { ok: false; error: string };

/** Small stable hash so the "who absorbs the extra paisa" decision rotates between expenses instead of always hitting the same person. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Largest-remainder apportionment of `total` minor units over integer `weights`.
 * Each person first gets floor(total * w / W). The leftover units (always < number of people)
 * go one each to the people with the largest fractional remainders; ties are broken by a
 * rotation seeded from the expense id, so rounding is fair across many expenses.
 */
export function apportion(total: number, ids: string[], weights: number[], seed = ''): Record<string, number> {
  const W = weights.reduce((a, b) => a + b, 0);
  const out: Record<string, number> = {};
  if (ids.length === 0 || W <= 0) return out;
  const rot = ids.length ? hashString(seed) % ids.length : 0;
  const rows = ids.map((id, i) => {
    const num = total * weights[i];
    const base = Math.floor(num / W);
    return { id, i, base, rem: num - base * W, tie: (i - rot + ids.length) % ids.length };
  });
  let leftover = total - rows.reduce((a, r) => a + r.base, 0);
  const order = [...rows].sort((a, b) => b.rem - a.rem || a.tie - b.tie);
  for (const r of order) out[r.id] = r.base;
  for (let k = 0; leftover > 0 && k < order.length; k++, leftover--) out[order[k].id] += 1;
  return out;
}

/** Scale non-integer weights (e.g. 33.33 %) to integers without losing precision. */
function integerWeights(values: number[]): number[] {
  let scale = 1;
  while (scale < 1e6 && values.some((v) => Math.abs(v * scale - Math.round(v * scale)) > 1e-9)) scale *= 10;
  return values.map((v) => Math.round(v * scale));
}

export function computeShares(e: SplitInput): SplitResult {
  const ids = [...new Set(e.participants)];
  if (!Number.isSafeInteger(e.amount) || e.amount <= 0) return { ok: false, error: 'Amount must be greater than zero' };
  if (ids.length === 0) return { ok: false, error: 'Pick at least one person to split with' };
  const vals = e.splitValues ?? {};
  const seed = e.id ?? '';

  switch (e.splitType) {
    case 'equal':
      return { ok: true, shares: apportion(e.amount, ids, ids.map(() => 1), seed) };

    case 'exact': {
      const shares: Record<string, number> = {};
      let sum = 0;
      for (const id of ids) {
        const v = vals[id] ?? 0;
        if (!Number.isSafeInteger(v) || v < 0) return { ok: false, error: 'Exact amounts must be positive numbers' };
        shares[id] = v;
        sum += v;
      }
      if (sum !== e.amount) {
        const diff = e.amount - sum;
        return { ok: false, error: diff > 0 ? `Exact amounts are short by ${diff} (minor units)` : `Exact amounts exceed the total by ${-diff} (minor units)` };
      }
      return { ok: true, shares };
    }

    case 'shares': {
      const w = ids.map((id) => vals[id] ?? 0);
      if (w.some((x) => !Number.isFinite(x) || x < 0)) return { ok: false, error: 'Shares must be positive numbers' };
      const iw = integerWeights(w);
      if (iw.reduce((a, b) => a + b, 0) <= 0) return { ok: false, error: 'Give at least one person a share' };
      return { ok: true, shares: apportion(e.amount, ids, iw, seed) };
    }

    case 'percent': {
      const p = ids.map((id) => vals[id] ?? 0);
      if (p.some((x) => !Number.isFinite(x) || x < 0)) return { ok: false, error: 'Percentages must be positive numbers' };
      const total = p.reduce((a, b) => a + b, 0);
      if (Math.abs(total - 100) > 1e-6) return { ok: false, error: `Percentages add up to ${+total.toFixed(4)}%, not 100%` };
      return { ok: true, shares: apportion(e.amount, ids, integerWeights(p), seed) };
    }
  }
}

/* ---------------- membership / late-joiner rule ---------------- */

/** Expense times are entered to the minute, so join/leave times are compared at minute precision too
 *  (someone who joins at 14:05:30 is included in an expense logged at 14:05). */
export const toMinute = (t: number) => Math.floor(t / 60000) * 60000;

/** A member is chargeable for an expense dated `t` if they had joined by then and had not yet left. */
export function isActiveAt(m: Pick<Member, 'joinedAt' | 'leftAt'>, t: number): boolean {
  return toMinute(m.joinedAt) <= t && (m.leftAt == null || t < toMinute(m.leftAt));
}

/** Default participants for a new expense: everyone active at the expense date. */
export function defaultParticipants(members: Member[], t: number): string[] {
  return members.filter((m) => isActiveAt(m, t)).map((m) => m.id);
}

export interface ExpenseIssue {
  memberId: string;
  reason: 'not-joined' | 'left';
}

/** Participants who were not active on the expense date and were not explicitly included by an admin. */
export function eligibilityIssues(e: Pick<Expense, 'participants' | 'date' | 'overrides'> & { kind?: Expense['kind'] }, members: Member[]): ExpenseIssue[] {
  if (e.kind === 'settlement') return []; // a payment between two people is never a shared cost
  const byId = new Map(members.map((m) => [m.id, m]));
  const overrides = new Set(e.overrides ?? []);
  const issues: ExpenseIssue[] = [];
  for (const id of e.participants) {
    const m = byId.get(id);
    if (!m || overrides.has(id)) continue;
    if (e.date < toMinute(m.joinedAt)) issues.push({ memberId: id, reason: 'not-joined' });
    else if (m.leftAt != null && e.date >= toMinute(m.leftAt)) issues.push({ memberId: id, reason: 'left' });
  }
  return issues;
}

/**
 * Take one person out of an expense (used when an admin marks someone as left, or moves a join
 * time, after expenses were already logged). Returns the fields to update, or null if they are
 * the only participant. Exact and percent splits become proportional shares among the people
 * left, so the remaining split keeps the same ratios and still adds up exactly.
 */
export function removeParticipant(e: Expense, memberId: string): Pick<Expense, 'participants' | 'splitType' | 'splitValues' | 'overrides'> | null {
  const participants = e.participants.filter((p) => p !== memberId);
  if (participants.length === 0 || participants.length === e.participants.length) return null;
  const overrides = (e.overrides ?? []).filter((p) => p !== memberId);
  if (e.splitType === 'equal') return { participants, splitType: 'equal', splitValues: null, overrides };
  const w = Object.fromEntries(participants.map((p) => [p, Number(e.splitValues?.[p] ?? (e.splitType === 'shares' ? 1 : 0))]));
  const total = Object.values(w).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  if (!(total > 0)) return { participants, splitType: 'equal', splitValues: null, overrides };
  return { participants, splitType: 'shares', splitValues: w, overrides };
}
