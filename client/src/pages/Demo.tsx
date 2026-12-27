import HomeNavbar from '../components/HomeNavbar';
import MatchCard from '../components/MatchCard';
import homeHeroBg from '../assets/home-hero-bg.jpg';
import { matchApi } from '../services/matchApi';

export default function Demo() {
  const { currentData, isError, isLoading, isFetching, refetch } = matchApi.useDemoMatchesQuery(undefined, {
    pollingInterval: 15000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const live = currentData?.matches.find(match => match.status === 'LIVE');
  const results = currentData?.matches.filter(match => match.status === 'COMPLETED') ?? [];

  return (
    <div className="home-stage">
      <img src={homeHeroBg} alt="" aria-hidden="true" className="home-stage-bg" />
      <div aria-hidden="true" className="glass-matches-overlay" />

      <HomeNavbar />

      <main className="relative z-20 mx-auto w-full max-w-[1380px] flex-1 px-3 pt-5 pb-24 sm:px-6 sm:pt-7 md:pb-14">
        <section className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Demo Match Centre
              </h1>
              <p className="text-xs text-slate-300/85 sm:text-sm">
                Join the live match with other fans or revisit the last two results.
              </p>
            </div>
            <button
              type="button"
              className="glass-refresh-btn shrink-0"
              disabled={isFetching}
              onClick={() => refetch()}
            >
              <svg className={'size-3.5 ' + (isFetching ? 'animate-spin' : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5" />
                <path d="M20 4v4.5h-4.5" />
              </svg>
              <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>

          {isLoading && (
            <div role="status" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-[220px] animate-pulse rounded-2xl border border-white/10 bg-white/8" />
              ))}
            </div>
          )}

          {isError && (
            <p role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-100">
              Couldn’t refresh the matches.{' '}
              <button type="button" className="font-bold underline" onClick={() => refetch()}>Retry</button>
            </p>
          )}

          {currentData && (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[live, results[0], results[1]].map((match, index) =>
                match ? (
                  <MatchCard key={match._id} match={match} variant="glass" />
                ) : (
                  <div className="glass-empty-card" key={index}>
                    <p className="text-sm font-bold text-white">
                      {index ? 'Waiting for a completed match.' : 'Starting the next match…'}
                    </p>
                    <p className="text-xs text-slate-300/75">
                      Updates automatically every 15 seconds.
                    </p>
                  </div>
                ),
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
