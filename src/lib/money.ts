/** All money is stored as integers in minor units (paise/cents) so arithmetic is exact. */

export const CURRENCIES: Record<string, { symbol: string; name: string; decimals: number }> = {
  INR: { symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  USD: { symbol: '$', name: 'US Dollar', decimals: 2 },
  EUR: { symbol: '€', name: 'Euro', decimals: 2 },
  GBP: { symbol: '£', name: 'British Pound', decimals: 2 },
  AED: { symbol: 'AED ', name: 'UAE Dirham', decimals: 2 },
  THB: { symbol: '฿', name: 'Thai Baht', decimals: 2 },
  SGD: { symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  JPY: { symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  AUD: { symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  NPR: { symbol: 'Rs ', name: 'Nepalese Rupee', decimals: 2 },
  LKR: { symbol: 'Rs ', name: 'Sri Lankan Rupee', decimals: 2 },
};

export function decimalsOf(currency: string): number {
  return CURRENCIES[currency]?.decimals ?? 2;
}

/** Parse user input like "1,200.50" into integer minor units. Returns null if invalid. */
export function toMinor(input: string | number, currency = 'INR'): number | null {
  const d = decimalsOf(currency);
  const s = String(input).replace(/[,\s₹$€£¥]/g, '').trim();
  if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') return null;
  const [whole, frac = ''] = s.split('.');
  if (frac.length > d) {
    // round half up on the extra digits, using the digits themselves (no float error: 1.005 → 1.01)
    const kept = Number(whole || '0') * 10 ** d + Number(frac.slice(0, d) || '0');
    const n = kept + (Number(frac[d]) >= 5 ? 1 : 0);
    return Number.isSafeInteger(n) ? n : null;
  }
  const n = Number(whole || '0') * 10 ** d + Number((frac + '0'.repeat(d)).slice(0, d) || '0');
  return Number.isSafeInteger(n) ? n : null;
}

export function fromMinor(minor: number, currency = 'INR'): number {
  return minor / 10 ** decimalsOf(currency);
}

export function formatMoney(minor: number, currency = 'INR', opts: { sign?: boolean; compact?: boolean } = {}): string {
  const d = decimalsOf(currency);
  const value = minor / 10 ** d;
  const abs = Math.abs(value);
  const showDecimals = d > 0 && Math.abs(minor) % 10 ** d !== 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const num = opts.compact && abs >= 100000
    ? new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(abs)
    : new Intl.NumberFormat(locale, {
        minimumFractionDigits: showDecimals ? d : 0,
        maximumFractionDigits: showDecimals ? d : 0,
      }).format(abs);
  const sym = CURRENCIES[currency]?.symbol ?? currency + ' ';
  const sign = value < 0 ? '−' : opts.sign && value > 0 ? '+' : '';
  return `${sign}${sym}${num}`;
}
