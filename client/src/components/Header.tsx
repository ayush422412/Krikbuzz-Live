import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink } from 'react-router';
import type { AppDispatch, RootState } from '../app/store';
import { logout } from '../features/auth/authSlice';
import { toggleTheme } from '../features/example/exampleSlice';

const commonLinks = [
  ['/', 'Home'], ['/matches', 'Matches'], ['/leaderboard', 'Leaderboard'],
] as const;

export default function Header() {
  const dispatch = useDispatch<AppDispatch>();
  const admin = useSelector((state: RootState) => state.auth.user?.role === 'admin');
  const links = admin ? [...commonLinks, ['/admin', 'Admin'] as const] : commonLinks;
  return (
    <header className="bg-[#073c36] text-white">
      <div className="page-width flex flex-wrap items-center justify-between gap-x-5 md:flex-nowrap">
        <Link to="/" className="flex items-center gap-2 py-4 text-xl font-extrabold tracking-tight">
          <span aria-hidden="true" className="ball" />
          <span>Krikbuzz <span className="text-lime-300">Live</span></span>
        </Link>
        <nav aria-label="Main" className="order-last flex w-full border-t border-white/15 md:order-none md:w-auto md:border-0">
          {links.map(([path, label]) => (
            <NavLink key={path} to={path} end className="flex-1 whitespace-nowrap border-b-3 border-transparent py-3 text-center text-sm font-semibold text-emerald-50/80 hover:text-white aria-[current=page]:border-lime-300 aria-[current=page]:text-lime-300 md:flex-none md:px-3 md:py-6 lg:px-5">
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Toggle dark mode" onClick={() => dispatch(toggleTheme())}
            className="grid size-11 place-items-center rounded-full hover:bg-white/10">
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
        </div>
      </div>
    </header>
  );
}
