import { Link } from 'react-router';
import type { Match } from '../services/matchApi';

const badges = {
  LIVE: 'bg-rose-100 text-rose-900',
  UPCOMING: 'bg-sky-100 text-sky-900',
  COMPLETED: 'bg-slate-200 text-slate-800',
};

export function MatchBadge({ status }: { status: Match['status'] }) {
  return <span className={'rounded-full px-3 py-1 text-xs font-bold ' + badges[status]}>{status}</span>;
}

function MatchSummary({ match }: { match: Match }) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide">
        <MatchBadge status={match.status} />
        {match.format}
      </div>
      <h2 className="mt-4 font-semibold">{match.title}</h2>
      <dl className="my-5 grid gap-3">
        {(['teamA', 'teamB'] as const).map(side => {
          const scores = match.innings.filter(i => i.battingTeam === side && i.status !== 'UPCOMING');
          return (
            <div key={side} className="flex flex-wrap items-center justify-between gap-2">
              <dt className="flex min-w-0 items-center gap-2 font-semibold">
                <span className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-900">{match[side].code}</span>
                {match[side].name}
              </dt>
              <dd className="text-lg font-bold tabular-nums">
                {scores.map(i => i.totalRuns + '/' + i.totalWickets).join(' & ') || '—'}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-auto border-t border-slate-200 pt-3 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
        <p>{match.venue}</p>
        <time dateTime={match.startTime}>{new Date(match.startTime).toLocaleString(undefined, {
          dateStyle: 'medium', timeStyle: 'short',
        })}</time>
      </div>
    </>
  );
}

export default function MatchCard({ match }: { match: Match }) {
  return (
    <Link className="panel flex flex-col hover:border-emerald-500 hover:shadow-sm"
      to={'/matches/' + (match.publicId || match._id)}>
      <MatchSummary match={match} />
      <div className="mt-4 text-sm font-bold text-emerald-800 dark:text-lime-300">Open match centre →</div>
    </Link>
  );
}
