import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BrowserRouter, Navigate, Route, Routes, useMatch } from 'react-router';
import Offline from './pages/Offline';
import { matchApi } from './services/matchApi';
import type { AppDispatch, RootState } from './app/store';
import AppLayout from './layouts/AppLayout';
import { Home, Matches, Leaderboard, MatchCentre } from './pages/MatchCentre';
import Demo from './pages/Demo';
import { useCurrentUserQuery } from './features/auth/authApi';
import { logout, setUser } from './features/auth/authSlice';
import AuthPage from './pages/AuthPage';
import Admin from './pages/Admin';
import ProtectedRoute from './routes/ProtectedRoute';

export default function App() {
  return <BrowserRouter><Connection /></BrowserRouter>;
}

function Connection() {
  const id = useMatch('/matches/:id')?.params.id;
  const [offline, setOffline] = useState(() => !navigator.onLine || document.documentElement.hasAttribute('data-offline'));
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const dispatch = useDispatch<AppDispatch>();
  useEffect(() => {
    function lost() { setOffline(true); setRefreshing(false); }
    function reconnect() {
      if (offline && navigator.onLine) setRefreshing(true);
    }
    window.addEventListener('offline', lost);
    window.addEventListener('online', reconnect);
    return () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', reconnect);
    };
  }, [offline]);
  useEffect(() => {
    if (!refreshing) return;
    let active = true;
    async function resume() {
      const result = id && await dispatch(matchApi.endpoints.scoreboard.initiate(id, {
        subscribe: false, forceRefetch: true,
      }));
      if (!active) return;
      setRefreshing(false);
      if (!navigator.onLine || (result && result.isError)) setFailed(true);
      else {
        setFailed(false);
        setOffline(false);
        document.documentElement.removeAttribute('data-offline');
        window.dispatchEvent(new Event('scorecard-restored'));
      }
    }
    void resume();
    return () => { active = false; };
  }, [refreshing, id, dispatch]);
  if (offline) return <Offline refreshing={refreshing} failed={failed}
    retry={() => setRefreshing(true)} />;
  return <OnlineApp />;
}

function OnlineApp() {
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
      <Routes>
        <Route element={<ProtectedRoute roles={['fan', 'admin']} />}>
          <Route element={<AppLayout />}>
            <Route element={<ProtectedRoute roles={['fan']} />}>
              <Route index element={<Home />} />
            </Route>
            <Route path="matches" element={<Matches />} />
            <Route path="demo" element={<Demo />} />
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
  );
}
