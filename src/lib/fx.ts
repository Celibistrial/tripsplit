/**
 * Exchange rates for foreign-currency expenses (e.g. paying in USD on an INR trip).
 * Uses the free Frankfurter API (ECB rates, no key). Results are cached for 12h. If the API is
 * down or the currency is not covered, callers fall back to a rate the user types in — the app
 * never blocks on this.
 */
const KEY = 'tripsplit:fx:';
const TTL = 12 * 3600 * 1000;

export async function getRate(from: string, to: string): Promise<number | null> {
  if (from === to) return 1;
  const k = `${KEY}${from}:${to}`;
  try {
    const c = JSON.parse(localStorage.getItem(k) ?? 'null');
    if (c && Date.now() - c.at < TTL) return c.rate;
  } catch { /* ignore */ }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`, { signal: ctl.signal });
    if (!r.ok) return null;
    const j = await r.json();
    const rate = j?.rates?.[to];
    if (typeof rate !== 'number') return null;
    try { localStorage.setItem(k, JSON.stringify({ rate, at: Date.now() })); } catch { /* ignore */ }
    return rate;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Convert minor units of `from` to minor units of `to` with a rate (to per 1 from). Rounded half-up. */
export function convertMinor(minor: number, rate: number, fromDecimals: number, toDecimals: number): number {
  return Math.round((minor / 10 ** fromDecimals) * rate * 10 ** toDecimals);
}
