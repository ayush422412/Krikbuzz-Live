import MatchCard from '../components/MatchCard';
import { matchApi } from '../services/matchApi';

export default function Demo() {
  const { currentData, isError, isLoading, refetch } = matchApi.useDemoMatchesQuery(undefined, {
    pollingInterval: 15000, skipPollingIfUnfocused: true, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const live = currentData?.matches.find(match => match.status === 'LIVE');
  const results = currentData?.matches.filter(match => match.status === 'COMPLETED') ?? [];

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">Demo</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-300">
          Join the live match with other fans or revisit the last two results.
        </p>
      </div>
      {isLoading && <p role="status">Loading matches…</p>}
      {isError && <p role="alert">Couldn’t refresh the matches. <button className="underline" onClick={() => refetch()}>Retry</button></p>}
      {currentData && <div className="grid gap-4 lg:grid-cols-3">
        {[live, results[0], results[1]].map((match, index) => match
          ? <MatchCard key={match._id} match={match} />
          : <div className="panel" key={index}>{index ? 'Waiting for a completed match.' : 'Starting the next match…'}</div>)}
      </div>}
    </section>
  );
}