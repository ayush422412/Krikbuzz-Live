import { useState, type SubmitEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useLocation } from 'react-router';
import type { RootState } from '../app/store';
import { useLoginMutation, useSignupMutation } from '../features/auth/authApi';
import { setUser } from '../features/auth/authSlice';
import { session } from '../features/auth/session';
import homeHeroBg from '../assets/home-hero-bg.jpg';
import homeBatter from '../assets/home-batter.jpg';

function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'status' in error) {
    if (error.status === 401) return 'Invalid email or password.';
    if (error.status === 409) return 'Email is already registered.';
    if (error.status === 400 && 'data' in error) {
      const data = error.data;
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        return data.error;
      }
    }
  }
  return 'We couldn’t complete your request. Please try again.';
}

function GlossyBallLogo() {
  return (
    <svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true" className="shrink-0 drop-shadow-[0_2px_10px_rgba(239,68,68,0.5)]">
      <defs>
        <radialGradient id="auth-logo-ball" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ff6b7a" />
          <stop offset="42%" stopColor="#e11d3a" />
          <stop offset="85%" stopColor="#8c0d22" />
          <stop offset="100%" stopColor="#5e0715" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="url(#auth-logo-ball)" />
      <path d="M5.5 29.5 C12 22.5, 22 13, 33.5 8.5" stroke="#fff7ed" strokeWidth="1.7" strokeDasharray="2.3 1.7" fill="none" opacity="0.95" />
      <path d="M7.5 32.5 C14 25.5, 24 16, 35.5 11.5" stroke="#fff7ed" strokeWidth="1.7" strokeDasharray="2.3 1.7" fill="none" opacity="0.95" />
    </svg>
  );
}

function FieldIcon({ type }: { type: 'user' | 'mail' | 'lock' }) {
  return (
    <svg
      className="pointer-events-none absolute left-3.5 size-4 text-slate-400"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {type === 'user' && <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>}
      {type === 'mail' && <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></>}
      {type === 'lock' && <><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>}
    </svg>
  );
}

export default function AuthPage({ signup = false }: { signup?: boolean }) {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const destination: unknown = useLocation().state?.returnTo;
  const returnTo = typeof destination === 'string' && /^\/(?!\/)/.test(destination)
    && !/[\\\s]/.test(destination) ? destination : '/';

  const [login, loginState] = useLoginMutation();
  const [register, signupState] = useSignupMutation();
  const busy = loginState.isLoading || signupState.isLoading;

  const [error, setError] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => session.isRemembered());
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [forgotNotice, setForgotNotice] = useState(false);

  if (user) return <Navigate to={returnTo} replace />;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    const name = String(form.get('name') ?? '').trim();

    if (signup && !name) return setError('Enter your full name.');
    if (new TextEncoder().encode(password).length > 72) {
      return setError('Password must be at most 72 bytes. Some characters use more than one byte.');
    }
    if (signup && password !== form.get('confirm')) return setError('Passwords do not match.');
    if (signup && !termsAccepted) return setError('Please agree to the Terms of Service & Privacy Policy.');

    setError('');
    setForgotNotice(false);
    session.setRemember(signup ? false : rememberMe);

    try {
      const request = signup ? register({ name, email, password }) : login({ email, password });
      dispatch(setUser(await request.unwrap()));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <main className="glass-auth-shell">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="glass-auth-bg" />
      <div aria-hidden="true" className="glass-auth-overlay" />

      <div className="relative z-10 mx-auto grid min-h-svh w-full max-w-[1160px] grid-cols-1 items-center gap-6 px-4 py-6 sm:px-8 lg:grid-cols-[1.08fr_440px] lg:gap-10 lg:py-8">
        {/* Left photorealistic editorial showcase */}
        <section
          className="glass-auth-showcase hidden min-h-[590px] flex-col justify-between p-8 lg:flex"
          aria-label="Krikbuzz Live cricket"
        >
          <img
            src={homeBatter}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full object-cover object-[center_18%] opacity-90"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061115] via-[#061115]/30 to-[#061115]/55"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#061115]/70 via-transparent to-transparent"
          />

          <div className="relative z-10 flex items-center justify-between">
            <Link to="/" className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white">
              <GlossyBallLogo />
              <span>
                Krikbuzz <span className="text-[#c5ff64]">Live</span>
              </span>
            </Link>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-200 backdrop-blur-md">
              <span className="size-1.5 rounded-full bg-[#34d399] shadow-[0_0_8px_#34d399]" />
              Live Match Centre
            </span>
          </div>

          <div className="relative z-10 max-w-md space-y-3">
            <h2 className="text-[44px] font-extrabold uppercase leading-[0.98] tracking-[-0.035em] text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]">
              Every ball.<br />
              Every roar.<br />
              <span className="text-[#c5ff64]">Live.</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-200/85">
              Real-time ball-by-ball scores, AI match insights, over predictions, and fan rankings in one stadium.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {['Ball-by-ball Feed', 'AI Insights', 'Over Predictions'].map(tag => (
                <span
                  key={tag}
                  className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-sm"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Mobile brand header */}
        <div className="flex items-center justify-between lg:hidden">
          <Link to="/" className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-white">
            <GlossyBallLogo />
            <span>
              Krikbuzz <span className="text-[#c5ff64]">Live</span>
            </span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
            <span className="size-1.5 rounded-full bg-[#34d399]" />
            Live
          </span>
        </div>

        {/* Right glass form card */}
        <section className="glass-auth-card mx-auto w-full max-w-[440px]" aria-labelledby="heading">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300/85">
            {signup ? 'Join the community' : 'Welcome back, cricket fan'}
          </p>
          <h1 id="heading" className="mt-2 text-[30px] font-extrabold leading-tight tracking-[-0.03em] text-white">
            {signup ? 'Create Account' : 'Sign In'}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-300/85">
            {signup
              ? 'Register to predict overs, chat live, and climb the rankings.'
              : 'Pick up where you left off inside the live match centre.'}
          </p>

          <form
            className="mt-6 space-y-4"
            onSubmit={submit}
            aria-busy={busy}
            onInput={() => { setError(''); setForgotNotice(false); }}
          >
            {signup && (
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-slate-200">Full Name</span>
                <span className="relative flex items-center">
                  <FieldIcon type="user" />
                  <input
                    name="name"
                    autoComplete="name"
                    placeholder="e.g. John Doe"
                    required
                    className="glass-auth-input"
                  />
                </span>
              </label>
            )}

            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-slate-200">Email Address</span>
              <span className="relative flex items-center">
                <FieldIcon type="mail" />
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  required
                  className="glass-auth-input"
                />
              </span>
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-slate-200">Password</span>
              <span className="relative flex items-center">
                <FieldIcon type="lock" />
                <input
                  name="password"
                  type={passwordVisible ? 'text' : 'password'}
                  placeholder="Enter your password"
                  required
                  minLength={signup ? 8 : undefined}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  className="glass-auth-input !pr-16"
                />
                <button
                  type="button"
                  aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                  aria-pressed={passwordVisible}
                  onClick={() => setPasswordVisible(v => !v)}
                  className="glass-auth-toggle"
                >
                  {passwordVisible ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>

            {signup && (
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-slate-200">Confirm Password</span>
                <span className="relative flex items-center">
                  <FieldIcon type="lock" />
                  <input
                    name="confirm"
                    type={passwordVisible ? 'text' : 'password'}
                    placeholder="Re-enter your password"
                    required
                    autoComplete="new-password"
                    className="glass-auth-input"
                  />
                </span>
              </label>
            )}

            {!signup ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 text-slate-200 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    className="size-4 rounded border-white/30 bg-white/10 accent-[#16c784]"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setForgotNotice(v => !v)}
                  className="glass-auth-link-btn"
                >
                  Forgot password?
                </button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-start gap-2.5 pt-0.5 text-xs leading-snug text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={e => { setTermsAccepted(e.target.checked); if (error) setError(''); }}
                  className="mt-0.5 size-4 shrink-0 rounded border-white/30 bg-white/10 accent-[#16c784]"
                />
                <span>
                  I agree to the{' '}
                  <span className="font-semibold text-[#6ee7b7]">Terms of Service &amp; Privacy Policy</span>
                </span>
              </label>
            )}

            {forgotNotice && (
              <p role="status" className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100">
                Password reset isn’t configured on this server yet. Contact your Krikbuzz Live administrator for assistance.
              </p>
            )}

            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-xl border border-rose-400/40 bg-rose-500/18 px-3.5 py-2.5 text-xs font-medium text-rose-100"
              >
                {error}
              </div>
            )}

            <button type="submit" disabled={busy} className="glass-auth-submit">
              {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-[#042014]/80 border-t-transparent" />}
              <span aria-live="polite">
                {busy
                  ? signup ? 'Creating account…' : 'Signing in…'
                  : signup ? 'Create Account' : 'Sign In'}
              </span>
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <footer className="mt-6 border-t border-white/10 pt-4 text-center text-xs text-slate-300/85">
            {signup ? 'Already have an account?' : 'New to Krikbuzz Live?'}{' '}
            {!busy && (
              <Link
                state={{ returnTo }}
                to={signup ? '/login' : '/signup'}
                className="font-bold text-[#6ee7b7] transition hover:text-[#a7f3d0] hover:underline"
              >
                {signup ? 'Sign in' : 'Create account'}
              </Link>
            )}
          </footer>
        </section>
      </div>
    </main>
  );
}
