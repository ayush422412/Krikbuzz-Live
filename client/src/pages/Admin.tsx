import { useState, type SubmitEvent } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router';
import type { AppDispatch } from '../app/store';
import MatchList from '../components/MatchList';
import { logout } from '../features/auth/authSlice';
import { matchApi, type Match } from '../services/matchApi';

const button = 'min-h-11 rounded-xl bg-emerald-800! px-4 py-2 font-semibold text-white! hover:bg-emerald-900! disabled:opacity-60';
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 dark:bg-slate-950';

export default function Admin() {
  const dispatch = useDispatch<AppDispatch>();
  const [create, creation] = matchApi.useCreateMatchMutation();
  const [simulate, simulation] = matchApi.useSimulateMutation();
  const [validation, setValidation] = useState('');
  const [denied, setDenied] = useState(false);

  function handleFailure(error: unknown) {
    if (!error || typeof error !== 'object' || !('status' in error)) return;
    if (error.status === 401) dispatch(logout());
    if (error.status === 403) setDenied(true);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creation.isLoading) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const title = value('title');
    const venue = value('venue');
    const format = value('format');
    const start = new Date(value('startTime'));
    const teamA = { name: value('teamA'), code: value('codeA').toUpperCase() };
    const teamB = { name: value('teamB'), code: value('codeB').toUpperCase() };
    creation.reset();
    if (!title || !venue || !teamA.name || !teamB.name) return setValidation('Fill in all match details.');
    if (teamA.name.toLowerCase() === teamB.name.toLowerCase() || teamA.code === teamB.code) {
      return setValidation('Use different team names and codes.');
    }
    if (format !== 'TEST' && format !== 'ODI' && format !== 'T20') return setValidation('Choose a format.');
    if (!Number.isFinite(start.getTime())) return setValidation('Enter a valid start time.');
    setValidation('');
    try {
      await create({ title, venue, teamA, teamB, format, startTime: start.toISOString() }).unwrap();
      form.reset();
    } catch (error) {
      handleFailure(error);
    }
  }

  function controls(match: Match) {
    if (match.status === 'COMPLETED') return null;
    const selected = simulation.originalArgs === match._id;
    return (
      <>
        <button className={button + ' w-full'} disabled={simulation.isLoading}
          onClick={() => simulate(match._id).unwrap().catch(handleFailure)}>
          {selected && simulation.isLoading ? 'Scheduling…' : match.status === 'LIVE' ? 'Resume simulator' : 'Start simulator'}
          <span className="sr-only"> for {match.title}</span>
        </button>
        {selected && simulation.data && <p role="status">
          {simulation.data.state === 'scheduled' ? 'Simulation scheduled.' : 'Simulation already scheduled.'}
        </p>}
        {selected && simulation.isError && <p role="alert">
          {'status' in simulation.error && simulation.error.status === 409
            ? 'Match already completed.' : 'Couldn’t schedule this match. Refresh and try again.'}
        </p>}
      </>
    );
  }

  if (denied) return <section className="panel">
    <p role="alert">You no longer have admin access. Log out and sign in again.</p>
  </section>;

  return (
    <>
      <h1 className="mb-5 text-3xl font-bold">Match management</h1>
      <details className="panel">
        <summary className="cursor-pointer text-lg font-bold">Create a match</summary>
        <form onSubmit={submit} className="mt-5 grid gap-4 text-sm font-semibold sm:grid-cols-2">
          <label>Match title<input className={field} name="title" required maxLength={200} /></label>
          <label>Venue<input className={field} name="venue" required maxLength={200} /></label>
          {['A', 'B'].map(side => (
            <fieldset className="grid min-w-0 gap-3" key={side}>
              <legend className="mb-2 font-bold">Team {side}</legend>
              <label>Name<input className={field} name={'team' + side} required maxLength={200} /></label>
              <label>Code (2–8 letters or digits)
                <input className={field + ' uppercase'} name={'code' + side} required pattern="[A-Za-z0-9]{2,8}" />
              </label>
            </fieldset>
          ))}
          <label>Format<select className={field} name="format">
            <option>T20</option><option>ODI</option><option>TEST</option>
          </select></label>
          <label className="min-w-0">Start time (local)<input className={field} name="startTime" type="datetime-local" required /></label>
          <button className={button} disabled={creation.isLoading}>{creation.isLoading ? 'Creating…' : 'Create match'}</button>
          {(validation || creation.isError) && <p role="alert">{validation || 'Couldn’t create the match. Check the details and try again.'}</p>}
          {creation.data && <p role="status">Match created. <Link className="underline" to={'/matches/' + creation.data._id}>Open match</Link></p>}
        </form>
      </details>
      <MatchList actions={controls} />
    </>
  );
}
