import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Check, CircleAlert, Loader2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

/** clsx + tailwind-merge: later classes override conflicting earlier ones (e.g. w-full → w-24) */
export const cx = (...a: ClassValue[]) => twMerge(clsx(a));

/* ---------- Button ---------- */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'sea';
export function Button({
  variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold tracking-[-0.005em] transition duration-150 active:translate-y-px disabled:opacity-45 disabled:pointer-events-none select-none whitespace-nowrap',
        size === 'sm' && 'h-10 px-3 text-[13.5px] sm:h-9',
        size === 'md' && 'h-11 px-4 text-[15px]',
        size === 'lg' && 'h-13 px-6 text-base',
        // marigold fill, ink type, a pressed bottom edge
        variant === 'primary' && 'bg-brand text-brand-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.16),inset_0_0_0_1px_rgb(0_0_0/0.10)] hover:brightness-[1.04] active:shadow-[inset_0_0_0_1px_rgb(0_0_0/0.14)]',
        // solid ink
        variant === 'sea' && 'bg-ink text-bg hover:opacity-90',
        variant === 'secondary' && 'bg-surface text-ink border border-line hover:border-ink-3 hover:bg-surface-2',
        variant === 'ghost' && 'text-ink-2 hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'bg-bad-soft text-bad hover:brightness-95',
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx('inline-flex size-10 items-center justify-center rounded-[10px] text-ink-2 transition hover:bg-surface-2 hover:text-ink active:scale-95 disabled:opacity-35 disabled:pointer-events-none', className)}
    >
      {children}
    </button>
  );
}

/* ---------- Card ---------- */
export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx('rounded-[14px] border border-line bg-surface', className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="font-display text-[22px] leading-none font-extrabold">{children}</h2>
      {action}
    </div>
  );
}

/* ---------- form controls ---------- */
const fieldCls = 'w-full rounded-[10px] border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-3/85 outline-none transition focus:border-ink focus:ring-[3px] focus:ring-brand/55 disabled:opacity-60';

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="label mb-1.5 block">{label}</span>}
      {children}
      {error ? <span className="mt-1 block text-[13px] text-bad">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx(fieldCls, className)} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(fieldCls, 'min-h-20 resize-y', className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cx(fieldCls, 'appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9', className)}
      style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23808289' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")` }}>
      {children}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = 'md' }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" className={cx('flex rounded-[10px] bg-surface-2 p-[3px]', className)}>
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === o.value}
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-[8px] font-semibold transition duration-150',
            size === 'md' ? 'h-10 px-3 text-sm' : 'h-10 px-2 text-[13px] sm:h-9',
            value === o.value ? 'bg-ink text-bg' : 'text-ink-2 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Avatar / Badge ---------- */
/** dark ink on light avatar colours, white on dark ones */
function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.36 ? '#17181c' : '#fff';
}

export function Avatar({ name, color, size = 32, dim, ring }: { name: string; color: string; size?: number; dim?: boolean; ring?: boolean }) {
  const initials = name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-display font-extrabold', dim && 'opacity-40 grayscale', ring && 'ring-2 ring-surface')}
      style={{ width: size, height: size, background: color, color: inkOn(color), fontSize: Math.round(size * 0.44) }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

/** Stamp-style label: mono caps in a hairline box */
export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'brand' | 'sea' | 'good' | 'bad' | 'warn'; children: ReactNode; className?: string }) {
  return (
    <span className={cx(
      'inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-[3px] font-mono text-[9.5px] leading-none font-semibold uppercase tracking-[0.06em] whitespace-nowrap',
      tone === 'neutral' && 'border-line bg-surface-2/60 text-ink-2',
      tone === 'brand' && 'border-brand bg-brand text-brand-ink',
      tone === 'sea' && 'border-sea/35 bg-sea-soft text-sea',
      tone === 'good' && 'border-good/35 bg-good-soft text-good',
      tone === 'bad' && 'border-bad/35 bg-bad-soft text-bad',
      tone === 'warn' && 'border-warn/35 bg-warn-soft text-warn',
      className,
    )}>{children}</span>
  );
}

/* ---------- states ---------- */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-ink-3', className)} />;
}

/** `bare` drops the dashed outline, for an empty state that already sits inside a card */
export function EmptyState({ icon, title, body, action, bare }: { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode; bare?: boolean }) {
  return (
    <div className={cx('flex flex-col items-center text-center', bare ? 'px-2 pt-4 pb-5' : 'rounded-[14px] border-2 border-dashed border-line px-6 py-10')}>
      <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-brand text-brand-ink">{icon}</div>
      <p className="font-display text-xl font-extrabold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-pretty text-ink-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-bad/35 bg-bad-soft px-3.5 py-2.5 text-sm text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** Inline note for neutral, good-to-know information */
export function Note({ icon, children, tone = 'neutral', className }: { icon?: ReactNode; children: ReactNode; tone?: 'neutral' | 'sea' | 'warn'; className?: string }) {
  return (
    <p className={cx('flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] leading-snug',
      tone === 'neutral' && 'bg-surface-2 text-ink-2', tone === 'sea' && 'bg-sea-soft text-sea', tone === 'warn' && 'bg-warn-soft text-warn', className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/* ---------- Sheet (bottom sheet on mobile, dialog on desktop) ---------- */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => (panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current?.querySelector<HTMLElement>('input,select,textarea'))?.focus(), 50);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div className="fade-in absolute inset-0 bg-[#0b0b0d]/55 backdrop-blur-[3px]" onClick={onClose} />
      <div ref={panel} className={cx('sheet-panel relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[22px] bg-surface shadow-pop ring-1 ring-line-strong/20 sm:rounded-[18px] dark:ring-line', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-5 pt-2 pb-3 sm:pt-4">
          <h3 className="min-w-0 font-display text-2xl leading-tight font-extrabold break-words">{title}</h3>
          <IconButton label="Close" onClick={onClose} className="-mr-2 shrink-0"><X className="size-5" /></IconButton>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain border-t border-line px-5 py-4">{children}</div>
        {footer && <div className="border-t border-line bg-surface px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone: 'good' | 'bad' | 'neutral' };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'neutral') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="rise pointer-events-auto flex max-w-md items-center gap-2.5 rounded-[12px] bg-ink py-2.5 pr-4 pl-3 text-sm font-medium text-bg shadow-pop">
            <span className={cx('flex size-5 shrink-0 items-center justify-center rounded-full',
              t.tone === 'good' && 'bg-brand text-brand-ink', t.tone === 'bad' && 'bg-bad text-white dark:text-[#2a0d06]', t.tone === 'neutral' && 'bg-bg/20 text-bg')}>
              {t.tone === 'bad' ? <X className="size-3" strokeWidth={3.5} /> : <Check className="size-3" strokeWidth={3.5} />}
            </span>
            <span className="min-w-0">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastCtx);

export function errorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === 'permission-denied') return 'You do not have permission to do that (only trip admins can, or the trip is closed).';
  if (code === 'unavailable' || code === 'auth/network-request-failed') return 'You seem to be offline. Please try again when you\'re back online.';
  return e instanceof Error ? e.message : String(e);
}
