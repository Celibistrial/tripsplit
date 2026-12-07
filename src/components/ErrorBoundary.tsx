import { Component, type ReactNode } from 'react';

/** Last line of defence: a bad document or bug shows a recoverable screen instead of a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('TripSplit crashed:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-display text-2xl font-extrabold">Something went wrong</p>
        <p className="mt-2 text-sm text-ink-3">Your trip data is safe. Reload to try again.</p>
        <p className="mt-2 text-xs text-ink-3">{this.state.error.message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="h-11 rounded-xl bg-brand px-4 font-semibold text-brand-ink" onClick={() => location.reload()}>Reload</button>
          <a className="inline-flex h-11 items-center rounded-xl border border-line px-4 font-semibold" href="/">Home</a>
        </div>
      </div>
    );
  }
}
