import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router';
import type { AppDispatch } from '../app/store';
import MatchList from '../components/MatchList';
import MatchEditor from '../components/MatchEditor';
import { button, imageSource } from '../components/SquadEditor';
import { logout } from '../features/auth/authSlice';
import { matchApi, type Match, type SimulatorAction } from '../services/matchApi';

type Failure = (error: unknown) => void;

function Simulator({ id, failure }: { id: string; failure: Failure }) {
  const status = matchApi.useSimulationQuery(id, { pollingInterval: 3000, refetchOnMountOrArgChange: true });
  const board = matchApi.useScoreboardQuery(id, { pollingInterval: 3000, refetchOnMountOrArgChange: true });
  const [control, result] = matchApi.useSimulateMutation();
  const state = status.currentData?.state;
  const innings = board.currentData?.innings;
  const actions: Record<SimulatorAction, boolean> = {
    start: state === 'stopped', pause: state === 'running' || state === 'error',
    resume: state === 'paused', stop: state === 'running' || state === 'paused' || state === 'error',
  };
  useEffect(() => { if (status.error) failure(status.error); }, [status.error, failure]);

  return (
    <section className="rounded-2xl bg-[#073c36] p-5 text-white sm:p-7" id="simulator">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Simulator</h2>
        <span className="rounded-full bg-white/15 px-3 py-1 capitalize">
          {status.isError ? 'Status unavailable' : state ?? 'Checking…'}
        </span>
      </div>
      {board.isError && <p role="alert">Scoreboard unavailable.</p>}
      {board.currentData && <>
        <p className="mt-4 font-bold">{board.currentData.match.title} · {board.currentData.match.status}</p>
        <p className="my-3 text-lg tabular-nums">{innings ?
          <>Innings {innings.inningsNumber} · {innings.battingTeam.code} <strong>{innings.totalRuns}/{innings.totalWickets}</strong> · {innings.overs} overs</>
          : 'No innings recorded.'}</p>
        <Link to={'/matches/' + id} className="underline">Open live scoreboard</Link>
        <div className="my-4 grid gap-3 sm:grid-cols-2">
          {[board.currentData.match.teamA, board.currentData.match.teamB].map(team => (
            <details key={team.code} className="rounded-xl bg-black/15 p-3">
              <summary className="cursor-pointer font-semibold">
                {team.logoUrl && <img src={imageSource(team.logoUrl)} className="mr-2 inline-block size-9 rounded-full object-cover" alt="" />}
                {team.name} · Squad ({team.players?.length ?? 0})
              </summary>
              {!team.players?.length && <p>Simulator lineup</p>}
              {team.players?.map(p => (
                <div key={p.name} className="mt-3 flex items-center gap-3 text-sm">
                  {p.imageUrl ? <img className="size-10 rounded-full object-cover" alt=""
                    src={imageSource(p.imageUrl)} /> :
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15">{p.name[0]}</span>}
                  <p>{p.name}{p.captain && ' (C)'}{p.wicketkeeper && ' (WK)'} · {p.role}</p>
                </div>
              ))}
            </details>
          ))}
        </div>
      </>}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(actions) as SimulatorAction[]).map(action => (
          <button key={action} className="min-h-11 rounded-xl border px-4 font-bold capitalize disabled:opacity-45"
            disabled={!actions[action] || result.isLoading || status.isError || status.isFetching || board.currentData?.match.status === 'COMPLETED'}
            onClick={() => control({ id, action }).unwrap().catch(failure)}>{action}</button>
        ))}
      </div>
      {result.isLoading && <p role="status">Sending command…</p>}
      {result.data && <p role="status">Last command · {result.data.state.replaceAll('_', ' ')}</p>}
      {result.isError && <p role="alert">Command failed. Check the current status before retrying.</p>}
    </section>
  );
}

export default function Admin() {
  const dispatch = useDispatch<AppDispatch>();
  const overview = matchApi.useOverviewQuery(undefined, { pollingInterval: 10000 });
  const [selected, setSelected] = useState('');
  const [editor, setEditor] = useState<Match | 'new'>();
  const [notice, setNotice] = useState('');
  const [denied, setDenied] = useState(false);
  const counts = overview.data;

  const failure = useCallback((error: unknown) => {
    if (!error || typeof error !== 'object' || !('status' in error)) return;
    if (error.status === 401) dispatch(logout());
    if (error.status === 403) setDenied(true);
  }, [dispatch]);
  useEffect(() => { if (overview.error) failure(overview.error); }, [overview.error, failure]);
  if (denied) return <section className="panel">
    <p role="alert">You no longer have admin access. Log out and sign in again.</p>
  </section>;

  function show(id: string) {
    setSelected(id);
    requestAnimationFrame(() => document.getElementById('simulator')?.scrollIntoView());
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Match management</h1>
        <button className={button} onClick={() => { setNotice(''); setEditor('new'); }}>Create a match</button>
      </div>
      {overview.isError ? <p role="alert">Overview unavailable.</p> : counts ? (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Object.entries({ Total: counts.LIVE + counts.UPCOMING + counts.COMPLETED, Live: counts.LIVE,
            Upcoming: counts.UPCOMING, Completed: counts.COMPLETED }).map(([label, count]) => (
            <div key={label} className="panel"><dt>{label}</dt><dd className="text-3xl font-bold">{count}</dd></div>
          ))}
        </dl>
      ) : <p role="status">Loading overview…</p>}
      {notice && <p role="status">{notice}</p>}
      {editor && <section id="editor" className="panel">
        <button className="float-right underline" onClick={() => setEditor(undefined)}>Cancel</button>
        <h2 className="text-xl font-bold">{editor === 'new' ? 'New match' : 'Edit match'}</h2>
        <MatchEditor key={editor === 'new' ? editor : editor._id} match={editor === 'new' ? undefined : editor}
          failure={failure} saved={id => { setEditor(undefined); setNotice('Match saved.'); show(id); }} />
      </section>}
      {selected ? <Simulator key={selected} id={selected} failure={failure} /> :
        <p className="panel">Select a match below to view squads, monitor the score and control the simulator.</p>}
      <MatchList actions={match => (
        <div className="flex gap-2">
          <button className={button + ' flex-1'} onClick={() => show(match._id)}>Simulator &amp; squads</button>
          <button className="rounded-xl border px-4 font-semibold" onClick={() => {
            setNotice('');
            setEditor(match);
            requestAnimationFrame(() => document.getElementById('editor')?.scrollIntoView());
          }}>Edit</button>
        </div>
      )} />
    </div>
  );
}
