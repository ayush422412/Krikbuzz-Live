import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router';
import type { AppDispatch } from '../app/store';
import HomeNavbar from '../components/HomeNavbar';
import MatchList from '../components/MatchList';
import MatchEditor from '../components/MatchEditor';
import { Rankings } from '../components/MatchPredictions';
import { imageSource } from '../components/SquadEditor';
import homeHeroBg from '../assets/home-hero-bg.jpg';
import { logout } from '../features/auth/authSlice';
import { matchApi, type Match, type SimulatorAction } from '../services/matchApi';

type Failure = (error: unknown) => void;

function Simulator({ id, failure, close }: { id: string; failure: Failure; close: () => void }) {
  const status = matchApi.useSimulationQuery(id, { skipPollingIfUnfocused: true, pollingInterval: 3000, refetchOnMountOrArgChange: true });
  const board = matchApi.useScoreboardQuery(id, { skipPollingIfUnfocused: true, pollingInterval: 3000, refetchOnMountOrArgChange: true });
  const [control, result] = matchApi.useSimulateMutation();
  const state = status.currentData?.state;
  const innings = board.currentData?.innings;
  const actions: Record<SimulatorAction, boolean> = {
    start: state === 'stopped', pause: state === 'running' || state === 'error',
    resume: state === 'paused', stop: state === 'running' || state === 'paused' || state === 'error',
  };
  useEffect(() => { if (status.error) failure(status.error); }, [status.error, failure]);

  return (
    <div className="space-y-4">
      <section className="glass-panel space-y-4" id="simulator">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight text-white">Simulator</h2>
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/18 px-3 py-1 text-xs font-bold capitalize text-emerald-200">
            {status.isError ? 'Status unavailable' : state ?? 'Checking…'}
          </span>
        </div>

        {board.isError && <p role="alert" className="text-sm text-rose-200">Scoreboard unavailable.</p>}

        {board.currentData && (
          <div className="space-y-3">
            <p className="text-sm font-bold text-white">
              {board.currentData.match.title} · <span className="text-slate-300">{board.currentData.match.status}</span>
            </p>
            <p className="text-base text-slate-200 tabular-nums">
              {innings ? (
                <>
                  Innings {innings.inningsNumber} · {innings.battingTeam.code}{' '}
                  <strong className="text-white">{innings.totalRuns}/{innings.totalWickets}</strong> · {innings.overs} overs
                </>
              ) : 'No innings recorded.'}
            </p>
            <Link
              to={'/matches/' + id}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 underline underline-offset-4 hover:text-emerald-200"
            >
              <span>Open live scoreboard</span>
              <span aria-hidden="true">→</span>
            </Link>

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              {[board.currentData.match.teamA, board.currentData.match.teamB].map(team => (
                <details key={team.code} className="rounded-xl border border-white/12 bg-white/5 p-3.5 text-slate-100">
                  <summary className="cursor-pointer text-sm font-semibold">
                    {team.logoUrl && (
                      <img src={imageSource(team.logoUrl)} className="mr-2 inline-block size-7 rounded-full object-cover" alt="" />
                    )}
                    {team.name} · Squad ({team.players?.length ?? 0})
                  </summary>
                  {!team.players?.length && <p className="mt-2 text-xs text-slate-300/75">Simulator lineup</p>}
                  {team.players?.map(p => (
                    <div key={p.name} className="mt-3 flex items-center gap-3 text-xs">
                      {p.imageUrl ? (
                        <img className="size-8 rounded-full object-cover" alt="" src={imageSource(p.imageUrl)} />
                      ) : (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15 font-bold text-white">
                          {p.name[0]}
                        </span>
                      )}
                      <p className="text-slate-200">{p.name}{p.captain && ' (C)'}{p.wicketkeeper && ' (WK)'} · {p.role}</p>
                    </div>
                  ))}
                </details>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:flex-wrap sm:items-center">
          {(Object.keys(actions) as SimulatorAction[]).map(action => (
            <button
              key={action}
              type="button"
              className={
                actions[action]
                  ? 'glass-primary-btn capitalize'
                  : 'glass-secondary-btn capitalize'
              }
              disabled={!actions[action] || result.isLoading || status.isError || status.isFetching || board.currentData?.match.status === 'COMPLETED'}
              onClick={() => control({ id, action }).unwrap().catch(failure)}
            >
              {action}
            </button>
          ))}
          {board.currentData?.match.status === 'COMPLETED' && (
            <span className="text-xs text-slate-300/80">Simulation finished · Match scorecard updated.</span>
          )}
        </div>

        {result.isLoading && <p role="status" className="text-xs text-slate-300">Sending command…</p>}
        {result.data && <p role="status" className="text-xs text-emerald-200">Last command · {result.data.state.replaceAll('_', ' ')}</p>}
        {result.isError && <p role="alert" className="text-xs text-rose-200">Command failed. Check the current status before retrying.</p>}
      </section>

      <button
        type="button"
        onClick={close}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 transition hover:text-white"
      >
        <span aria-hidden="true">←</span>
        <span>Back to Match Management</span>
      </button>
    </div>
  );
}

export default function Admin() {
  const dispatch = useDispatch<AppDispatch>();
  const overview = matchApi.useOverviewQuery(undefined, { skipPollingIfUnfocused: true, pollingInterval: 10000 });
  const [adminTab, setAdminTab] = useState<'matches' | 'leaderboard'>('matches');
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

  function show(id: string) {
    setAdminTab('matches');
    setSelected(id);
    requestAnimationFrame(() => document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' }));
  }

  return (
    <div className="home-stage">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <div aria-hidden="true" className="glass-matches-overlay" />

      <HomeNavbar />

      <main className="relative z-20 mx-auto w-full max-w-[1380px] flex-1 px-3 pt-5 pb-16 sm:px-6 sm:pt-7">
        {denied ? (
          <section className="glass-panel">
            <p role="alert" className="text-sm text-rose-200">
              You no longer have admin access. Log out and sign in again.
            </p>
          </section>
        ) : (
          <div className="space-y-5">
            {/* Header row + right-side Admin sub-tabs */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {adminTab === 'matches' ? 'Match management' : 'Leaderboard rankings'}
              </h1>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 p-1"
                  role="tablist"
                  aria-label="Admin sections"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminTab === 'matches'}
                    onClick={() => setAdminTab('matches')}
                    className={'glass-lb-tab ' + (adminTab === 'matches' ? 'glass-lb-tab-active' : '')}
                  >
                    Matches
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminTab === 'leaderboard'}
                    onClick={() => setAdminTab('leaderboard')}
                    className={'glass-lb-tab ' + (adminTab === 'leaderboard' ? 'glass-lb-tab-active' : '')}
                  >
                    Leaderboard rankings
                  </button>
                </div>
                {adminTab === 'matches' && (
                  <button
                    type="button"
                    className="glass-primary-btn"
                    onClick={() => { setNotice(''); setEditor('new'); }}
                  >
                    <span aria-hidden="true">＋</span>
                    <span>Create a match</span>
                  </button>
                )}
              </div>
            </div>

            {adminTab === 'leaderboard' ? (
              <Rankings live glass />
            ) : (
              <>
                {/* 4-column glass metrics */}
            {overview.isError ? (
              <p role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-100">
                Overview unavailable.
              </p>
            ) : counts ? (
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  {
                    label: 'Total',
                    count: counts.LIVE + counts.UPCOMING + counts.COMPLETED,
                    tone: 'text-white',
                    card: 'glass-panel',
                    icon: <span className="text-slate-300/80" aria-hidden="true">▤</span>,
                  },
                  {
                    label: 'Live',
                    count: counts.LIVE,
                    tone: 'text-[#34d399]',
                    card: 'glass-panel',
                    icon: <span className="size-2.5 rounded-full bg-[#ef4444] shadow-[0_0_10px_#ef4444]" aria-hidden="true" />,
                  },
                  {
                    label: 'Upcoming',
                    count: counts.UPCOMING,
                    tone: 'text-white',
                    card: 'glass-panel',
                    icon: <span className="text-slate-300/80" aria-hidden="true">◷</span>,
                  },
                  {
                    label: 'Completed',
                    count: counts.COMPLETED,
                    tone: 'text-white',
                    card: 'glass-panel !border-emerald-400/25 !bg-emerald-950/35',
                    icon: <span className="text-[#34d399]" aria-hidden="true">✓</span>,
                  },
                ].map(item => (
                  <div key={item.label} className={item.card + ' !p-4 sm:!p-5'}>
                    <dt className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-300/85">
                      <span>{item.label}</span>
                      {item.icon}
                    </dt>
                    <dd className={'text-3xl font-extrabold tabular-nums ' + item.tone}>{item.count}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div role="status" className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/8" />
                ))}
              </div>
            )}

            {notice && (
              <p role="status" className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-100">
                {notice}
              </p>
            )}

            {editor && (
              <section id="editor" className="glass-panel">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <h2 className="text-lg font-extrabold text-white">
                    {editor === 'new' ? 'New match' : 'Edit match'}
                  </h2>
                  <button
                    type="button"
                    className="text-xs font-semibold text-slate-300 underline underline-offset-4 hover:text-white"
                    onClick={() => setEditor(undefined)}
                  >
                    Cancel
                  </button>
                </div>
                <MatchEditor
                  key={editor === 'new' ? editor : editor._id}
                  match={editor === 'new' ? undefined : editor}
                  failure={failure}
                  cancel={() => setEditor(undefined)}
                  saved={id => { setEditor(undefined); setNotice('Match saved.'); show(id); }}
                />
              </section>
            )}

            {selected ? (
              <Simulator key={selected} id={selected} failure={failure} close={() => setSelected('')} />
            ) : (
              <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-4 py-3 text-xs font-medium text-emerald-100 sm:text-sm">
                ⓘ Select a match below to view squads, monitor the score and control the simulator.
              </p>
            )}

            <MatchList
              glass
              actions={match => (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="glass-primary-btn flex-1 justify-center !min-h-10"
                    onClick={() => show(match._id)}
                  >
                    Simulator &amp; squads
                  </button>
                  <button
                    type="button"
                    className="glass-secondary-btn !min-h-10 px-4"
                    onClick={() => {
                      setNotice('');
                      setEditor(match);
                      requestAnimationFrame(() => document.getElementById('editor')?.scrollIntoView({ behavior: 'smooth' }));
                    }}
                  >
                    Edit
                  </button>
                </div>
              )}
            />
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
