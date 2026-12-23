import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import type { AppDispatch, RootState } from './app/store';
import AppLayout from './layouts/AppLayout';
import { Home, Matches, Leaderboard, MatchCentre } from './pages/MatchCentre';
import { useCurrentUserQuery } from './features/auth/authApi';
import { logout, setUser } from './features/auth/authSlice';
import AuthPage from './pages/AuthPage';
import Admin from './pages/Admin';
import ProtectedRoute from './routes/ProtectedRoute';

export default function App() {
  const { status } = useSelector((state: RootState) => state.auth);
  const dispatch = useDispatch<AppDispatch>();
  const checking = status === 'checking';
  const { data, error, isFetching, refetch } = useCurrentUserQuery(undefined, { skip: !checking });
  const unauthorized = error && 'status' in error && error.status === 401;

  useEffect(() => {
    if (!checking) return;
    if (unauthorized) dispatch(logout());
    else if (data) dispatch(setUser(data));
  }, [checking, unauthorized, data, dispatch]);

  if (checking) {
    if (error && !unauthorized && !isFetching) {
      return <main>
        <p role="alert">We couldn’t check your session.</p>
        <div className="actions">
          <button onClick={() => refetch()}>Try again</button>
          <button onClick={() => dispatch(logout())}>Log out</button>
        </div>
      </main>;
    }
    return <main role="status">Checking your session…</main>;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ProtectedRoute roles={['fan', 'admin']} />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route path="matches" element={<Matches />} />
            <Route path="matches/:id" element={<MatchCentre />} />
            <Route path="leaderboard" element={<Leaderboard />} />
            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route path="admin" element={<Admin />} />
            </Route>
          </Route>
        </Route>
        <Route path="/login" element={<AuthPage key="login" />} />
        <Route path="/signup" element={<AuthPage key="signup" signup />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
