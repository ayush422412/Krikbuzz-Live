import { Link } from 'react-router';
import indiaTeam from '../assets/india-team.svg';
import australiaTeam from '../assets/australia-team.svg';
import { imageSource } from './SquadEditor';
import type { Match, Team } from '../services/matchApi';

const badges = {
  LIVE: 'bg-[#cf3343] text-white live-badge',
  UPCOMING: 'bg-sky-100 text-sky-900',
  COMPLETED: 'bg-slate-200 text-slate-800',
};

const glassBadges: Record<Match['status'], string> = {
  LIVE: 'glass-live-pill',
  UPCOMING: 'inline-flex items-center rounded-full border border-sky-300/35 bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200',
  COMPLETED: 'inline-flex items-center rounded-full border border-white/15 bg-white/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-200',
};

function formatOvers(legalBalls: number) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function MatchBadge({ status }: { status: Match['status'] }) {
  return <span className={'rounded-full px-2 py-1 text-[11px] font-bold ' + badges[status]}>{status}</span>;
}

export function TeamMark({ team, away = false }: { team: Team; away?: boolean }) {
  const demoLogo = team.code === 'IND' ? indiaTeam : team.code === 'AUS' ? australiaTeam : undefined;
  return team.logoUrl
    ? <img className="team-mark" alt="" src={imageSource(team.logoUrl)} />
    : demoLogo
      ? <img className="team-mark team-logo" alt="" src={demoLogo} />
      : <span aria-hidden="true" className={'team-mark crest' + (away ? ' away' : '')}>{team.code[0]}</span>;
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
            <div key={side} className="flex items-center justify-between gap-2">
              <dt className="flex min-w-0 items-center gap-2 text-sm font-medium">
                <TeamMark team={match[side]} away={side === 'teamB'} />
                {match[side].code} ·
                {match[side].name}
              </dt>
              <dd className="shrink-0 text-base font-bold tabular-nums">
                {scores.map(i => i.totalRuns + '/' + i.totalWickets).join(' & ') || '—'}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-auto border-t border-slate-200 pt-3 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
        <span>⌖ {match.venue} · </span>
        <time dateTime={match.startTime}>{new Date(match.startTime).toLocaleString(undefined, {
          dateStyle: 'medium', timeStyle: 'short',
        })}</time>
      </div>
    </>
  );
}

function GlassMatchCard({ match }: { match: Match }) {
  const active = match.innings.find(i => i.status === 'IN_PROGRESS');
  const subtitle =
    match.status === 'LIVE' && active
      ? `${match[active.battingTeam].name} batting · Innings ${active.inningsNumber}`
      : match.status === 'COMPLETED'
        ? `Match completed · ${match.format} scorecard ready`
        : `${match.format} fixture scheduled`;

  return (
    <Link className="glass-match-card group" to={'/matches/' + (match.publicId || match._id)}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-slate-300/80">
          {match.format} · {match.title}
        </span>
        <span className={glassBadges[match.status]}>
          {match.status === 'LIVE' && <span className="glass-live-dot" aria-hidden="true" />}
          {match.status}
        </span>
      </div>

      <h3 className="mt-2 line-clamp-1 text-[16px] font-extrabold tracking-tight text-white">
        {match.teamA.name} vs {match.teamB.name}
      </h3>

      <dl className="my-4 space-y-2.5">
        {(['teamA', 'teamB'] as const).map(side => {
          const team = match[side];
          const scores = match.innings.filter(i => i.battingTeam === side && i.status !== 'UPCOMING');
          return (
            <div key={side} className="flex items-center justify-between gap-3">
              <dt className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-slate-100">
                <TeamMark team={team} away={side === 'teamB'} />
                <span className="truncate">
                  <strong className="font-bold text-white">{team.code}</strong>
                  <span className="text-slate-300/85"> · {team.name}</span>
                </span>
              </dt>
              <dd className="shrink-0 text-right tabular-nums">
                {scores.length ? (
                  <>
                    <div className="text-[15px] font-extrabold leading-tight text-white">
                      {scores.map(i => `${i.totalRuns}/${i.totalWickets}`).join(' & ')}
                    </div>
                    <div className="text-[11px] font-medium text-slate-300/75">
                      {scores.map(i => `${formatOvers(i.legalBalls)} Ov`).join(' · ')}
                    </div>
                  </>
                ) : (
                  <span className="text-sm font-semibold text-slate-400">—</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-auto space-y-1.5 border-t border-white/10 pt-3">
        <p className="truncate text-xs text-slate-200/80">{subtitle}</p>
        <p className="flex flex-wrap items-center gap-1.5 truncate text-[11px] text-slate-300/70">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="shrink-0">
            <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          <span className="truncate">{match.venue}</span>
          <span>·</span>
          <time dateTime={match.startTime}>
            {new Date(match.startTime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        </p>
      </div>

      <div className="glass-match-cta">
        <span>Open match centre</span>
        <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
      </div>
    </Link>
  );
}

export default function MatchCard({ match, variant = 'default' }: { match: Match; variant?: 'default' | 'glass' }) {
  if (variant === 'glass') return <GlassMatchCard match={match} />;
  return (
    <Link className="panel fixture flex flex-col hover:border-emerald-500 hover:shadow-sm"
      to={'/matches/' + (match.publicId || match._id)}>
      <MatchSummary match={match} />
      <div className="open-match mt-4 text-sm font-semibold">Open match centre →</div>
    </Link>
  );
}
