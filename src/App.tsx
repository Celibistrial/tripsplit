import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import JoinPage from './pages/Join';
import { Spinner } from './components/ui';

const TripPage = lazy(() => import('./pages/Trip'));

export default function App() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center"><Spinner /></div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/join/:code?" element={<JoinPage />} />
        <Route path="/t/:tripId/*" element={<TripPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  );
}
