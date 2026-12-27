import { NavLink, useLocation } from 'react-router';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';

export default function MobileBottomNav() {
  const user = useSelector((state: RootState) => state.auth.user);
  const { pathname } = useLocation();
  if (!user || user.role === 'admin') return null;

  const items = [
    {
      to: '/',
      label: 'Home',
      active: pathname === '/',
      icon: (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
          <path d="M9.5 20v-5.5h5V20" />
        </svg>
      ),
    },
    {
      to: '/matches',
      label: 'Matches',
      active: pathname === '/matches' || pathname.startsWith('/matches/'),
      icon: (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2.5" />
          <path d="M8 3v4m8-4v4M3 10h18" />
        </svg>
      ),
    },
    {
      to: '/leaderboard',
      label: 'Rankings',
      active: pathname === '/leaderboard',
      icon: (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v5m-4 1h8" />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/14 bg-[#0b161c]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <div className="grid grid-cols-3">
        {items.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            className={
              'relative flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ' +
              (item.active ? 'text-[#c5ff64]' : 'text-slate-300/80 hover:text-white')
            }
          >
            {item.active && (
              <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[#c5ff64]" />
            )}
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
