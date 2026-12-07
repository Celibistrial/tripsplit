import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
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
        <div className="rounded-2xl border border-line bg-white p-3">
          <QRCodeSVG value={link} size={176} fgColor="#1b2233" />
        </div>
        <p className="mt-4 text-xs font-semibold tracking-wide text-ink-3 uppercase">Join code</p>
        <button onClick={() => copy(trip.joinCode, 'code')} className="num mt-1 font-mono text-4xl font-bold tracking-[0.25em] text-ink" aria-label="Copy join code">
          {trip.joinCode}
        </button>
        <div className="mt-4 flex w-full items-center gap-2 rounded-xl border border-line bg-surface-2 p-1.5 pl-3">
          <span className="min-w-0 flex-1 truncate text-left text-sm text-ink-2">{link}</span>
          <Button size="sm" variant="secondary" icon={copied === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />} onClick={() => copy(link, 'link')}>
            {copied === 'link' ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div className="mt-3 grid w-full grid-cols-2 gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-semibold text-white">
            <MessageCircle className="size-4" /> WhatsApp
          </a>
          <Button variant="secondary" icon={<Share2 className="size-4" />}
            onClick={() => (navigator.share ? navigator.share({ title: trip.name, text, url: link }).catch(() => {}) : copy(text, 'text'))}>
            {copied === 'text' ? 'Copied' : 'Share…'}
          </Button>
        </div>
        <p className="mt-4 text-xs text-ink-3">Anyone with the link can join, even mid-trip. Their join time is recorded, so they won't be charged for earlier expenses.</p>
      </div>
    </Sheet>
  );
}
