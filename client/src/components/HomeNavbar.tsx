import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, useMatch } from 'react-router';
import type { AppDispatch, RootState } from '../app/store';
import { logout } from '../features/auth/authSlice';
import { toggleTheme } from '../features/example/exampleSlice';
import { useScoreboardQuery } from '../services/matchApi';
import WicketAlerts from './WicketAlerts';

function GlossyBallIcon({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="shrink-0 drop-shadow-[0_2px_10px_rgba(239,68,68,0.5)]">
      <defs>
        <radialGradient id="nav-ball-grad" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ff6b7a" />
          <stop offset="42%" stopColor="#e11d3a" />
          <stop offset="85%" stopColor="#8c0d22" />
          <stop offset="100%" stopColor="#5e0715" />
        </radialGradient>
        <radialGradient id="nav-ball-sheen" cx="30%" cy="22%" r="36%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="url(#nav-ball-grad)" />
      <path d="M5.5 29.5 C12 22.5, 22 13, 33.5 8.5" stroke="#fff7ed" strokeWidth="1.7" strokeDasharray="2.3 1.7" fill="none" opacity="0.95" />
      <path d="M7.5 32.5 C14 25.5, 24 16, 35.5 11.5" stroke="#fff7ed" strokeWidth="1.7" strokeDasharray="2.3 1.7" fill="none" opacity="0.95" />
      <path d="M6.5 31 C13 24, 23 14.5, 34.5 10" stroke="#7f1d1d" strokeWidth="0.9" fill="none" opacity="0.7" />
      <circle cx="20" cy="20" r="18" fill="url(#nav-ball-sheen)" />
    </svg>
  );
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M9.5 20v-5.5h5V20" />
    </svg>
  );
}

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M8 3v4m8-4v4M3 10h18" />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v5m-4 1h8" />
    </svg>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 4.5 6.5v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6.5L12 3Z" />
    </svg>
  );
}

export default function HomeNavbar() {
  const centre = useMatch('/matches/:id');
  const matchId = centre?.params.id;
  const scoreboard = useScoreboardQuery(matchId && matchId !== 'demo' ? matchId : '', {
    skip: !matchId || matchId === 'demo',
  });
  const dispatch = useDispatch<AppDispatch>();
  const user = useSelector((state: RootState) => state.auth.user);
  const dark = useSelector((state: RootState) => state.example.darkMode);
  const admin = user?.role === 'admin';

  const initials = (user?.name ?? 'User')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <header className="relative z-30 mx-auto w-full max-w-[1260px] px-3 pt-4 sm:px-6 sm:pt-6">
      <div className="home-glass-nav flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl px-4 py-2.5 sm:rounded-full sm:px-5 lg:flex-nowrap lg:py-2">
        {/* Brand + Wicket Alerts */}
        <div className="flex shrink-0 items-center gap-3">
          <Link to={admin ? '/admin' : '/'} className="flex shrink-0 items-center gap-2.5 text-lg font-extrabold tracking-tight text-white">
            <GlossyBallIcon size={30} />
            <span className="leading-none">
              Krikbuzz <span className="text-[#c5ff64]">Live</span>
            </span>
          </Link>
          {scoreboard.currentData && (
            <WicketAlerts
              compact
              matchId={scoreboard.currentData.match.publicId || scoreboard.currentData.match._id}
              completed={scoreboard.currentData.match.status === 'COMPLETED'}
            />
          )}
        </div>

        {/* Center Pills */}
        <nav
          aria-label="Main"
          className="order-last flex w-full items-center justify-center gap-1 border-t border-white/10 pt-2 lg:order-none lg:w-auto lg:translate-x-5 lg:gap-1.5 lg:border-0 lg:pt-0"
        >
          {!admin && (
            <>
              <NavLink to="/" end className={({ isActive }) => 'home-nav-pill ' + (isActive ? 'home-nav-pill-active' : '')}>
                <HomeIcon />
                <span>Home</span>
              </NavLink>
              <NavLink to="/matches" className={({ isActive }) => 'home-nav-pill ' + (isActive ? 'home-nav-pill-active' : '')}>
                <CalendarIcon />
                <span>Matches</span>
              </NavLink>
              <NavLink to="/leaderboard" className={({ isActive }) => 'home-nav-pill ' + (isActive ? 'home-nav-pill-active' : '')}>
                <TrophyIcon />
                <span>Leaderboard</span>
              </NavLink>
            </>
          )}
          {admin && (
            <NavLink to="/admin" className={({ isActive }) => 'home-nav-pill ' + (isActive ? 'home-nav-pill-active' : '')}>
              <ShieldIcon />
              <span>Admin</span>
            </NavLink>
          )}
        </nav>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {/* Theme toggle pill (moon / sun) */}
          <button
            type="button"
            aria-label="Toggle dark mode"
            title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => dispatch(toggleTheme())}
            className="home-theme-pill"
          >
            <span className={'home-theme-dot ' + (dark ? 'home-theme-dot-on' : '')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
              </svg>
            </span>
            <span className={'home-theme-dot ' + (!dark ? 'home-theme-dot-on' : '')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            </span>
          </button>

          {/* User chip */}
          <div className="flex items-center gap-2 pl-0.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/30 bg-gradient-to-br from-sky-200 to-emerald-100 text-[11px] font-extrabold text-[#10261d] shadow-inner">
              {initials}
            </span>
            <div className="hidden leading-tight sm:block">
              <p className="max-w-[116px] truncate text-xs font-bold text-white">{user?.name || 'User Name'}</p>
              <p className="text-[10px] capitalize text-white/65">{user?.role || 'fan'}</p>
            </div>
          </div>

          {/* Log out button */}
          <button
            type="button"
            onClick={() => dispatch(logout())}
            className="home-logout-btn"
          >
            <span>Log out</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <path d="m10 17 5-5-5-5M15 12H3" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
