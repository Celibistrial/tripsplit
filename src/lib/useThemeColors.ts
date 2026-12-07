import { useEffect, useState } from 'react';

const read = () => {
  const s = getComputedStyle(document.documentElement);
  const v = (k: string) => s.getPropertyValue(k).trim();
  return { ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), line: v('--line'), surface: v('--surface'), surface2: v('--surface-2'), brand: v('--brand'), sea: v('--sea'), good: v('--good'), bad: v('--bad') };
};

/** Resolved CSS token colours for SVG charts (SVG attributes can't use var()). Updates when the theme toggles. */
export function useThemeColors() {
  const [c, setC] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setC(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return c;
}
