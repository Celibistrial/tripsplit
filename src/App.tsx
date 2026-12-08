import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import JoinPage from './pages/Join';
import { Spinner } from './components/ui';
import ErrorBoundary from './components/ErrorBoundary';

const TripPage = lazy(() => import('./pages/Trip'));

export default function App() {
  return (
    <ErrorBoundary>
    <Suspense fallback={<div className="late flex min-h-dvh items-center justify-center" aria-busy="true"><Spinner /></div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/join/:code?" element={<JoinPage />} />
        <Route path="/t/:tripId/*" element={<TripPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
