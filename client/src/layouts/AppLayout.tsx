import { Outlet, useLocation } from 'react-router';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import Header from '../components/Header';

export default function AppLayout() {
  const dark = useSelector((state: RootState) => state.example.darkMode);
  const { pathname } = useLocation();
  const fullBleed = pathname === '/' || pathname === '/matches' || pathname.startsWith('/matches/') || pathname === '/leaderboard' || pathname === '/admin';

  if (fullBleed) {
    return (
      <div className="shell min-h-svh" data-theme={dark ? 'dark' : 'light'}>
        <Outlet />
      </div>
    );
  }

  return (
    <div className="shell min-h-svh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white"
      data-theme={dark ? 'dark' : 'light'}>
      <Header />
      <main className="page-width py-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
