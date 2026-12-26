import { useMatchesQuery, type MatchStatus } from '../services/matchApi';
import { isDemoMatch } from '../services/matchIdentity';
import MatchCard from './MatchCard';

const groups: { status: MatchStatus; title: string; description: string; emptyHint: string }[] = [
  {
    status: 'LIVE',
    title: 'Live matches',
    description: 'Follow the action as it happens.',
    emptyHint: 'Check back when play gets underway or try the live Demo match.',
  },
  {
    status: 'UPCOMING',
    title: 'Scheduled matches',
    description: 'Fixtures coming up next.',
    emptyHint: 'Check back soon for upcoming fixtures and tournament schedules.',
  },
  {
    status: 'COMPLETED',
    title: 'Completed matches',
    description: 'Results and finished scorecards.',
    emptyHint: 'Finished matches and scorecards will appear here.',
  },
];

function EmptyScheduleIcon() {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" className="text-slate-300/75">
      <rect x="8" y="14" width="38" height="36" rx="6" fill="rgba(255,255,255,0.08)" stroke="currentColor" strokeWidth="2.2" />
      <path d="M8 25h38M18 9v8M36 9v8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <g fill="currentColor" opacity="0.65">
        <rect x="16" y="31" width="5" height="4" rx="1" />
        <rect x="24.5" y="31" width="5" height="4" rx="1" />
        <rect x="33" y="31" width="5" height="4" rx="1" />
        <rect x="16" y="39" width="5" height="4" rx="1" />
        <rect x="24.5" y="39" width="5" height="4" rx="1" />
      </g>
      <circle cx="45" cy="43" r="11" fill="#1b2a33" stroke="currentColor" strokeWidth="2.2" />
      <path d="M37.5 36.5c4 3 9 7.5 13 13" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2.5 2" />
      <path d="M39.5 34.5c4 3 9 7.5 13 13" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2.5 2" opacity="0.7" />
    </svg>
  );
}

const columnTheme: Record<MatchStatus, string> = {
  LIVE: 'glass-col-live',
  UPCOMING: 'glass-col-upcoming',
  COMPLETED: 'glass-col-completed',
};

function MatchGroup({ status, title, description, emptyHint }: (typeof groups)[number]) {
  const { currentData, isFetching, isError, refetch } = useMatchesQuery(
    { status, page: 1, limit: 100 },
    { refetchOnMountOrArgChange: 15, skipPollingIfUnfocused: true, pollingInterval: status === 'LIVE' ? 10000 : 0 },
  );
  const matches = currentData?.matches.filter(match => status !== 'LIVE' || !isDemoMatch(match));

  return (
    <section
      aria-labelledby={'matches-' + status.toLowerCase()}
      className={'glass-match-col flex w-[min(86vw,25rem)] shrink-0 snap-start flex-col gap-4 lg:w-auto lg:min-w-0 lg:flex-1 ' + columnTheme[status]}
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 id={'matches-' + status.toLowerCase()} className="text-lg font-extrabold tracking-tight text-white">
              {title}
            </h2>
            {status === 'LIVE' && matches?.length ? (
              <span className="glass-live-pill">
                <span className="glass-live-dot" aria-hidden="true" />
                Live
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-slate-300/75">{description}</p>
        </div>
        <button
          type="button"
          className="glass-refresh-btn shrink-0"
          disabled={isFetching}
          onClick={() => refetch()}
        >
          {isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {isError && (
        <div role="alert" className="rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-100">
          Couldn’t load {title.toLowerCase()}. Select Refresh to retry.
        </div>
      )}

      {!currentData && isFetching && (
        <div role="status" className="space-y-3">
          {Array.from({ length: status === 'UPCOMING' ? 1 : 2 }).map((_, i) => (
            <div key={i} className="h-[220px] animate-pulse rounded-2xl border border-white/10 bg-white/8" />
          ))}
        </div>
      )}

      {currentData && (matches?.length ? (
        <div
          aria-label={title + ' list'}
          className="glass-scroll grid max-h-[min(68vh,600px)] gap-4 overflow-y-auto overscroll-contain pr-1.5"
        >
          {matches.map(match => <MatchCard key={match._id} match={match} variant="glass" />)}
        </div>
      ) : (
        <div role="status" className="glass-empty-card">
          <EmptyScheduleIcon />
          <p className="text-[15px] font-bold text-white">No {title.toLowerCase()} right now.</p>
          <p className="max-w-[230px] text-xs leading-relaxed text-slate-300/75">{emptyHint}</p>
        </div>
      ))}
    </section>
  );
}

export default function MatchSections() {
  return (
    <div className="flex snap-x snap-mandatory gap-5 overflow-x-auto overscroll-x-contain pb-3 lg:items-start lg:overflow-x-visible">
      {groups.map(group => <MatchGroup key={group.status} {...group} />)}
    </div>
  );
}
