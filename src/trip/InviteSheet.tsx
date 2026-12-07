import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type CSSProperties } from 'react';
import { Button, Sheet, useToast } from '../components/ui';
import { useTripCtx } from './context';

export function inviteLink(code: string) {
  return `${location.origin}/join/${code}`;
}

export default function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip } = useTripCtx();
  const toast = useToast();
  const [copied, setCopied] = useState<string | null>(null);
  const link = inviteLink(trip.joinCode);
  const text = `Join our trip “${trip.name}” on TripSplit: ${link} (code ${trip.joinCode})`;

  const copy = async (v: string, what: string) => {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast('Copy failed. Long-press to copy instead.', 'bad');
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Invite your group">
      <div className="flex flex-col items-center text-center">
        {/* a boarding pass for the group: QR on top, the code on the stub */}
        <div className="ticket w-full max-w-[280px]" style={{ '--notch': 'var(--surface)' } as CSSProperties}>
          <div className="flex justify-center bg-white px-6 pt-6 pb-5">
            <QRCodeSVG value={link} size={168} fgColor="#17181c" />
          </div>
          <div className="perf-h" aria-hidden />
          <div className="on-brand px-4 pt-3.5 pb-4">
            <p className="label">Join code</p>
            <button onClick={() => copy(trip.joinCode, 'code')} className="num mt-1 rounded-md font-mono text-[34px] leading-none font-bold tracking-[0.16em] text-ink" aria-label="Copy join code">
              {trip.joinCode}
            </button>
            <p className="label mt-1.5 normal-case" aria-live="polite">{copied === 'code' ? 'Copied ✓' : 'Tap the code to copy'}</p>
          </div>
        </div>
        <div className="mt-4 flex w-full items-center gap-2 rounded-[12px] border border-line bg-surface-2/60 p-1.5 pl-3.5">
          <span className="min-w-0 flex-1 truncate text-left text-sm text-ink-2">{link}</span>
          <Button size="sm" variant="secondary" icon={copied === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />} onClick={() => copy(link, 'link')}>
            {copied === 'link' ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div className="mt-2.5 grid w-full grid-cols-2 gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-[#1faa53] font-semibold text-white transition hover:brightness-105">
            <MessageCircle className="size-4" /> WhatsApp
          </a>
          <Button variant="secondary" icon={<Share2 className="size-4" />}
            onClick={() => (navigator.share ? navigator.share({ title: trip.name, text, url: link }).catch(() => {}) : copy(text, 'text'))}>
            {copied === 'text' ? 'Copied' : 'Share…'}
          </Button>
        </div>
        <p className="mt-4 max-w-sm text-xs leading-relaxed text-ink-3">Anyone with the link can join, even mid-trip. Their join time is recorded, so they won't be charged for earlier expenses.</p>
      </div>
    </Sheet>
  );
}
