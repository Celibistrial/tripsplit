import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconButton } from './ui';

export function Logo({ small }: { small?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2 font-display font-extrabold tracking-tight">
      <svg viewBox="0 0 64 64" className={small ? 'size-7' : 'size-8'} aria-hidden>
        <rect width="64" height="64" rx="16" fill="var(--brand)" />
        <path d="M16 44c6-14 14-22 32-26" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" strokeDasharray="2 8" />
        <circle cx="16" cy="44" r="6" fill="#fff" />
        <circle cx="48" cy="18" r="6" fill="#fff" />
      </svg>
      <span className={small ? 'text-lg' : 'text-xl'}>TripSplit</span>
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
