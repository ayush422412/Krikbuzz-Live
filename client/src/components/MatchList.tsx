import { useSearchParams, Link } from 'react-router';
import type { ReactNode } from 'react';
import { useMatchesQuery, type Match } from '../services/matchApi';
import MatchCard from './MatchCard';

const statuses = ['LIVE', 'UPCOMING', 'COMPLETED'] as const;
const control = 'min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:border-emerald-500 disabled:opacity-50';

export default function MatchList({ preview = false, actions }: {
  preview?: boolean;
  actions?: (match: Match) => ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const status = preview ? 'LIVE' : statuses.find(value => value === params.get('status'));
  const requested = Number(params.get('page'));
  const page = !preview && Number.isInteger(requested) && requested > 0 && requested <= 1000000 ? requested : 1;
  const { currentData, isFetching, isError, refetch } = useMatchesQuery(
    { status, page, limit: preview ? 3 : 9 },
    { refetchOnMountOrArgChange: 15, pollingInterval: actions || preview || status === 'LIVE' ? 10000 : 0 },
  );
  const pages = currentData?.pagination.totalPages ?? 0;
  const go = (next: number) => setParams({ ...(status && { status }), page: String(next) });

  return (
    <section aria-label={preview ? 'Live matches' : 'Match listing'} className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {preview ? <h2 className="text-2xl font-bold">Live now</h2> : (
          <label className="text-sm font-semibold">Status
            <select value={status ?? ''} className={control + ' ml-2 bg-white dark:bg-slate-900'}
              onChange={e => setParams(e.target.value ? { status: e.target.value } : {})}>
              <option value="">All matches</option>
              {statuses.map(value => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
            </select>
          </label>
        )}
        <button className={control} disabled={isFetching} onClick={() => refetch()}>
          {isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {isError && <p role="alert">Couldn’t load matches. Select Refresh to retry.</p>}
      {!currentData && isFetching && <p role="status">Loading matches…</p>}
      {currentData && (currentData.matches.length ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {currentData.matches.map(match => actions ? (
            <article key={match._id} className="space-y-2">
              <MatchCard match={match} />
              {actions(match)}
            </article>
          ) : <MatchCard key={match._id} match={match} />)}
        </div>
      ) : <p role="status" className="panel">{preview ? 'No matches are live right now.' : 'No matches found.'}</p>)}
      {preview ? <Link className="inline-block py-2 font-bold text-emerald-800 dark:text-lime-300" to="/matches">View all matches →</Link>
        : (pages > 1 || page > 1) && (
          <nav aria-label="Match pages" className="flex items-center justify-center gap-3">
            <button className={control} disabled={page === 1} onClick={() => go(Math.min(page - 1, pages || 1))}>Previous</button>
            <span aria-live="polite">Page {page}{pages >= page && ' of ' + pages}</span>
            <button className={control} disabled={page >= pages} onClick={() => go(page + 1)}>Next</button>
          </nav>
        )}
    </section>
  );
}
