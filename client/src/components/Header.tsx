import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, useMatch } from 'react-router';
import type { AppDispatch, RootState } from '../app/store';
import { logout } from '../features/auth/authSlice';
import { toggleTheme } from '../features/example/exampleSlice';
import WicketAlerts from './WicketAlerts';
import { useScoreboardQuery } from '../services/matchApi';

const commonLinks = [
  ['/', 'Home'], ['/matches', 'Matches'], ['/leaderboard', 'Leaderboard'],
] as const;

export default function Header() {
  const centre = useMatch('/matches/:id');
  const matchId = centre?.params.id;
  const scoreboard = useScoreboardQuery(matchId ?? '', { skip: !matchId });
  const dispatch = useDispatch<AppDispatch>();
  const admin = useSelector((state: RootState) => state.auth.user?.role === 'admin');
  const links = admin ? [...commonLinks, ['/admin', 'Admin'] as const] : commonLinks;
  return (
    <header className={'site-header text-white' + (centre ? ' centre-header' : '')}>
      <div className="page-width flex flex-wrap items-center justify-between gap-x-5 lg:flex-nowrap">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <Link to="/" className="flex items-center gap-2 py-2 text-xl font-extrabold tracking-tight">
            <span aria-hidden="true" className="ball" />
            <span>Krikbuzz <span className="text-lime-300">Live</span></span>
          </Link>
          {scoreboard.currentData && <WicketAlerts compact
            matchId={scoreboard.currentData.match.publicId || scoreboard.currentData.match._id}
            completed={scoreboard.currentData.match.status === 'COMPLETED'} />}
        </div>
        <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-x-2 border-t border-white/15 lg:order-none lg:w-auto lg:gap-0 lg:border-0">
          {links.map(([path, label]) => (
            <NavLink key={path} to={path} end className="flex-1 whitespace-nowrap border-b-3 border-transparent py-3 text-center text-sm font-semibold text-emerald-50/80 hover:text-white aria-[current=page]:border-lime-300 aria-[current=page]:text-lime-300 lg:flex-none lg:px-4 lg:py-6">
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Toggle dark mode" onClick={() => dispatch(toggleTheme())}
            className="theme-switch">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path className="dark:hidden" d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
              <g className="hidden dark:block">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
              </g>
            </svg>
          </button>
          <button type="button" onClick={() => dispatch(logout())}
            className="min-h-11 px-1 text-sm font-semibold hover:text-lime-300 sm:px-3">Log out</button>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="7" r="4"/><path d="M4 22v-2a8 6 0 0 1 16 0v2"/></svg>
        </div>
      </div>
    </header>
  );
}