import { useState, type SubmitEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useLocation } from 'react-router';
import type { RootState } from '../app/store';
import { useLoginMutation, useSignupMutation } from '../features/auth/authApi';
import { setUser } from '../features/auth/authSlice';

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
  if (user) return <Navigate to={returnTo} replace />;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    const name = String(form.get('name') ?? '').trim();
    if (signup && !name) return setError('Enter your name.');
    if (new TextEncoder().encode(password).length > 72) {
      return setError('Password must be at most 72 bytes. Some characters use more than one byte.');
    }
    if (signup && password !== form.get('confirm')) return setError('Passwords do not match.');
    setError('');
    try {
      const request = signup ? register({ name, email, password }) : login({ email, password });
      dispatch(setUser(await request.unwrap()));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <main className="auth">
      <section className="card" aria-labelledby="heading">
        <div className="brand"><div className="ball" aria-hidden="true" />Krikbuzz <span>Live</span></div>
        <h1 id="heading">{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p>{signup ? 'Sign up for Krikbuzz Live.' : 'Log in to your Krikbuzz Live account.'}</p>
        <form onSubmit={submit} aria-busy={busy} onInput={() => setError('')}>
          {signup && <label>Name<input name="name" autoComplete="name" required /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" required
            minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} />
            {signup && <small>Use at least 8 characters.</small>}
          </label>
          {signup && <label>Confirm password<input name="confirm" type="password" required autoComplete="new-password" /></label>}
          {error && <div role="alert">{error}</div>}
          <button type="submit" disabled={busy} className="flex items-center justify-center gap-2">
            {busy && <span aria-hidden="true" className="size-4 rounded-full border-2 border-white border-t-transparent motion-safe:animate-spin" />}
            <span aria-live="polite" className="text-white">{busy ? (signup ? 'Creating account…' : 'Logging in…') : (signup ? 'Sign up' : 'Log in')}</span>
          </button>
        </form>
        <footer>{signup ? 'Already have an account?' : 'New to Krikbuzz Live?'}{' '}
          {busy ? null : <Link state={{ returnTo }} to={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Sign up'}</Link>}
        </footer>
      </section>
    </main>
  );
}
