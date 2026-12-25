import { useSelector } from 'react-redux';
import { Link, useParams } from 'react-router';
import MatchList from '../components/MatchList';
import Scoreboard from '../components/Scoreboard';
import BallFeed from '../components/BallFeed';
import MatchPredictions from '../components/MatchPredictions';
import MatchChat from '../components/MatchChat';
import MatchAI from '../components/MatchAI';
import WicketAlerts from '../components/WicketAlerts';
import { useLiveMatch } from '../hooks/useLiveMatch';
import { useBallsQuery, useScoreboardQuery } from '../services/matchApi';
import type { RootState } from '../app/store';

const sections = {
  matches: {
    name: 'Matches', description: 'Fixtures, live scores and results',
    icon: 'M4 5h16v16H4zM8 2v6m8-6v6M4 11h16M8 16h2m4 0h2',
  },
  leaderboard: {
    name: 'Leaderboard', description: 'Fan rankings and points',
    icon: 'M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v6m-5 1h10',
  },
};

function SectionIcon({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round"
      className="size-12 shrink-0 rounded-xl bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950 dark:text-lime-300">
      <path d={path} />
    </svg>
  );
}

export function Home() {
  const user = useSelector((state: RootState) => state.auth.user);
  return (
    <>
      <section className="hero rounded-3xl px-6 pt-10 pb-36 text-white sm:px-10 sm:py-20">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-lime-300">Krikbuzz Live</p>
        <h1 className="my-3 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">Match centre</h1>
        <p className="max-w-full text-emerald-50 sm:max-w-1/2">
          Signed in as <strong>{user?.name}</strong> · <span className="capitalize">{user?.role}</span>
        </p>
      </section>
      <MatchList preview />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-6">
        {Object.entries(sections).map(([path, section]) => (
          <Link to={'/' + path} key={path} className="panel flex items-center gap-4 hover:border-emerald-500">
            <SectionIcon path={section.icon} />
            <div>
              <h2 className="text-lg font-bold">{section.name}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{section.description}</p>
            </div>
            <span aria-hidden="true" className="ml-auto text-2xl">→</span>
          </Link>
        ))}
      </div>
    </>
  );
}

export function Leaderboard() {
  return (
    <section>
      <h1 className="text-3xl font-bold">Leaderboards</h1>
      <p>Select a match to see fan rankings and points.</p>
      <MatchList />
    </section>
  );
}

export function Matches() {
  return <><h1 className="text-3xl font-bold">Matches</h1><MatchList /></>;
}

export function MatchCentre() {
  const { id = '' } = useParams();
  const { currentData, error, refetch, isFetching } = useScoreboardQuery(id, {
    refetchOnMountOrArgChange: 1,
  });
  const history = useBallsQuery(id, { refetchOnMountOrArgChange: true });
  const missing = error && 'status' in error && error.status === 404;
  const active = !missing && history.currentData;
  const { connection, chat, commentary } = useLiveMatch(id, history.currentData?.balls.at(-1)?.seq ?? 0,
    active ? currentData?.match._id : undefined);
  const refreshing = isFetching || history.isFetching;
  return (
    <section className="space-y-4">
      <Link to="/matches" className="font-semibold underline">← All matches</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold">Match centre</h1>
        {connection && <p role="status" className="text-sm font-semibold">{connection}</p>}
        <button className="min-h-11 rounded-xl border border-slate-400 px-4 font-semibold disabled:opacity-60"
          disabled={refreshing} onClick={() => { refetch(); history.refetch(); }}>
          {refreshing ? 'Refreshing…' : error || history.isError ? 'Retry' : 'Refresh'}
        </button>
      </div>
      {error && <p role="alert">
        {missing ? 'Match not found.' : 'Couldn’t load the latest scoreboard.'}
      </p>}
      {currentData && !missing && <Scoreboard board={currentData} />}
      {currentData && !missing &&
        <WicketAlerts matchId={currentData.match.publicId || currentData.match._id}
          completed={currentData.match.status === 'COMPLETED'} />}
      {currentData && !missing && <MatchAI key={currentData.match._id} board={currentData} />}
      {currentData && history.currentData && !missing &&
        <MatchPredictions key={'picks:' + id} id={id} board={currentData} balls={history.currentData.balls} />}
      {!currentData && isFetching && <p role="status">Loading scoreboard…</p>}
      {currentData && !missing &&
        <MatchChat key={'chat:' + id} id={currentData.match._id} ref={chat} />}
      {!missing && (
        <BallFeed key={id} id={currentData?.match._id} ref={commentary} balls={history.currentData?.balls} failed={history.isError} />
      )}
    </section>
  );
}
