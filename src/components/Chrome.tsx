import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cx, IconButton } from './ui';

/** The mark is a ticket stub; the wordmark is split by its perforation. */
export function Logo({ small }: { small?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2 rounded-md whitespace-nowrap" aria-label="TripSplit home">
      <svg viewBox="0 0 40 28" className={small ? 'h-[22px] w-auto shrink-0' : 'h-[26px] w-auto shrink-0'} aria-hidden>
        <path d="M0 4a4 4 0 0 1 4-4h32a4 4 0 0 1 4 4v5.5a4.5 4.5 0 0 0 0 9V24a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4v-5.5a4.5 4.5 0 0 0 0-9z" fill="var(--brand)" />
        <path d="M0 4a4 4 0 0 1 4-4h32a4 4 0 0 1 4 4v5.5a4.5 4.5 0 0 0 0 9V24a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4v-5.5a4.5 4.5 0 0 0 0-9z" fill="none" stroke="#17181c" strokeOpacity="0.18" />
        <path d="M25.5 5v18" stroke="#17181c" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.5 4.5" />
        <circle cx="14" cy="14" r="4" fill="#17181c" />
      </svg>
      <span className={cx('font-display leading-none font-black tracking-[0.01em] uppercase', small ? 'text-[19px]' : 'text-[22px]')}>
        Trip<span className="mx-[3px] inline-block h-[0.72em] w-0 border-l-2 border-dotted border-ink-3 align-baseline" aria-hidden />Split
      </span>
    </Link>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('tripsplit:theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);
  return (
    <IconButton label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark((d) => !d)}>
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </IconButton>
  );
}
