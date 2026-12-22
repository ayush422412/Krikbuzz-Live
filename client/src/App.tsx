import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import type { AppDispatch, RootState } from './app/store';
import { toggleTheme } from './features/example/exampleSlice';
import { useCurrentUserQuery } from './features/auth/authApi';
import { logout, setUser } from './features/auth/authSlice';
import AuthPage from './pages/AuthPage';
import ProtectedRoute from './routes/ProtectedRoute';

function Home() {
  const user = useSelector((state: RootState) => state.auth.user);
  const dark = useSelector((state: RootState) => state.example.darkMode);
  const dispatch = useDispatch<AppDispatch>();

  return (
    <main className={dark ? 'dark' : ''}>
      <div className="ball" aria-hidden="true" />
      <h1>Krikbuzz <span>Live</span></h1>
      <p>Our cricket match centre is coming soon.</p>
      <p>Signed in as <strong>{user?.name}</strong> · {user?.role}</p>
      <div className="actions">
        <button onClick={() => dispatch(toggleTheme())}>Use {dark ? 'light' : 'dark'} mode</button>
        <button onClick={() => dispatch(logout())}>Log out</button>
      </div>
    </main>
  );
}

export default function App() {
  const { status, user } = useSelector((state: RootState) => state.auth);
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
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<Home />} />
        </Route>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <AuthPage key="login" />} />
        <Route path="/signup" element={user ? <Navigate to="/" replace /> : <AuthPage key="signup" signup />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
