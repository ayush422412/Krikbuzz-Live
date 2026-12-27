import { Outlet, useLocation } from 'react-router';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import Header from '../components/Header';
import MobileBottomNav from '../components/MobileBottomNav';

export default function AppLayout() {
  const dark = useSelector((state: RootState) => state.example.darkMode);
  const { pathname } = useLocation();
  const fullBleed = pathname === '/' || pathname === '/matches' || pathname.startsWith('/matches/') || pathname === '/leaderboard' || pathname === '/admin' || pathname === '/demo';

  if (fullBleed) {
    return (
      <div className="shell min-h-svh overflow-x-clip" data-theme={dark ? 'dark' : 'light'}>
        <Outlet />
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="shell min-h-svh overflow-x-clip bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white"
      data-theme={dark ? 'dark' : 'light'}>
      <Header />
      <main className="page-width py-6 pb-20 sm:py-10 md:pb-10">
        <Outlet />
      </main>
      <MobileBottomNav />
    </div>
  );
}
