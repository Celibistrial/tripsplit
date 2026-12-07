import { Component, type ReactNode } from 'react';

/** Last line of defence: a bad document or bug shows a recoverable screen instead of a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('TripSplit crashed:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-20">
        <p className="label">Unexpected stop</p>
        <p className="mt-2 font-display text-[44px] leading-[0.92] font-black uppercase">Something went wrong</p>
        <p className="mt-3 text-sm text-ink-2">Your trip data is safe. Reload to try again.</p>
        <p className="mt-2 rounded-[10px] bg-surface-2 px-3 py-2 font-mono text-xs break-words text-ink-3">{this.state.error.message}</p>
        <div className="mt-5 flex gap-2">
          <button className="h-11 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)]" onClick={() => location.reload()}>Reload</button>
          <a className="inline-flex h-11 items-center rounded-[10px] border border-line bg-surface px-5 font-semibold" href="/">Home</a>
        </div>
      </div>
    );
  }
}
