import { useSearchParams, Link } from 'react-router';
import type { ReactNode } from 'react';
import { useMatchesQuery, type Match } from '../services/matchApi';
import MatchCard, { MatchBadge } from './MatchCard';
import { isDemoMatch } from '../services/matchIdentity';

const statuses = ['LIVE', 'UPCOMING', 'COMPLETED'] as const;
const control = 'min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:border-emerald-500 disabled:opacity-50';

export default function MatchList({ preview = false, glass = false, actions }: {
  preview?: boolean;
  glass?: boolean;
  actions?: (match: Match) => ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const status = preview ? 'LIVE' : statuses.find(value => value === params.get('status'));
  const requested = Number(params.get('page'));
  const page = !preview && Number.isInteger(requested) && requested > 0 && requested <= 1000000 ? requested : 1;
  const { currentData, isFetching, isError, refetch } = useMatchesQuery(
    { status, page, limit: preview ? 3 : 9 },
    { refetchOnMountOrArgChange: 15, skipPollingIfUnfocused: true, pollingInterval: actions || preview || status === 'LIVE' ? 10000 : 0 },
  );
  const pages = currentData?.pagination.totalPages ?? 0;
  const matches = currentData?.matches.filter(match => !actions || !isDemoMatch(match));
  const go = (next: number) => setParams({ ...(status && { status }), page: String(next) });

  return (
    <section aria-label={preview ? 'Live matches' : 'Match listing'} className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {preview ? (
          <h2 className="flex items-center gap-3 text-xl font-bold">
            Live now {currentData?.matches.length ? <MatchBadge status="LIVE" /> : null}
          </h2>
        ) : (
          <label className={'flex items-center gap-2.5 text-sm font-semibold ' + (glass ? 'text-slate-200' : '')}>
            <span>Status</span>
            <select
              value={status ?? ''}
              className={
                glass
                  ? 'min-h-9 rounded-xl border border-white/18 bg-[#121f28]/90 px-3 text-xs font-semibold text-white focus:border-[#34d399] focus:outline-none'
                  : control + ' ml-2 bg-white dark:bg-slate-900'
              }
              onChange={e => setParams(e.target.value ? { status: e.target.value } : {})}
            >
              <option value="">All matches</option>
              {statuses.map(value => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
            </select>
          </label>
        )}
        <button
          className={glass ? 'glass-refresh-btn' : control + ' refresh'}
          disabled={isFetching}
          onClick={() => refetch()}
        >
          {glass && (
            <svg className={'size-3.5 ' + (isFetching ? 'animate-spin' : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5" />
              <path d="M20 4v4.5h-4.5" />
            </svg>
          )}
          <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {isError && (
        <p role="alert" className={glass ? 'rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-100' : ''}>
          Couldn’t load matches. Select Refresh to retry.
        </p>
      )}
      {!currentData && isFetching && (
        <p role="status" className={glass ? 'text-sm text-slate-300' : ''}>Loading matches…</p>
      )}

      {currentData && (matches?.length ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {matches.map(match => actions ? (
            <article
              key={match._id}
              className={(glass ? 'glass-panel managed-card ' : 'panel managed-card ') + 'flex flex-col gap-3'}
            >
              <MatchCard match={match} variant={glass ? 'glass' : 'default'} />
              {actions(match)}
            </article>
          ) : <MatchCard key={match._id} match={match} variant={glass ? 'glass' : 'default'} />)}
        </div>
      ) : (
        <p role="status" className={glass ? 'glass-panel text-center text-sm text-slate-300' : 'panel'}>
          {preview ? 'No matches are live right now.' : 'No matches found.'}
        </p>
      ))}

      {preview ? (
        <Link className="inline-block py-2 text-sm font-semibold text-emerald-800 dark:text-lime-300" to="/matches">
          View all matches →
        </Link>
      ) : (pages > 1 || page > 1) && (
        <nav aria-label="Match pages" className="flex items-center justify-center gap-3 pt-2 text-xs">
          <button
            className={glass ? 'glass-secondary-btn' : control}
            disabled={page === 1}
            onClick={() => go(Math.min(page - 1, pages || 1))}
          >
            Previous
          </button>
          <span aria-live="polite" className={glass ? 'font-semibold text-slate-200' : ''}>
            Page {page}{pages >= page && ' of ' + pages}
          </span>
          <button
            className={glass ? 'glass-secondary-btn' : control}
            disabled={page >= pages}
            onClick={() => go(page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
