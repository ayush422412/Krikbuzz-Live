import type { Scoreboard as Board } from '../services/matchApi';
import { MatchBadge } from './MatchCard';

export default function Scoreboard({ board }: { board: Board }) {
  const { match, innings, recentDeliveries } = board;
  return (
    <>
      <section className="rounded-3xl bg-[#073c36] p-5 text-white sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <MatchBadge status={match.status} />
          <p className="text-sm text-emerald-100">{match.format} · {match.venue}</p>
        </div>
        <h2 className="mt-4 text-xl font-bold sm:text-2xl">{match.title}</h2>
        {innings ? (
          <div className="mt-5 grid items-end gap-5 border-t border-white/20 pt-5 md:grid-cols-2">
            <div>
              <p className="text-sm font-semibold text-lime-300">
                Innings {innings.inningsNumber} · {innings.status.replace('_', ' ')}
              </p>
              <p className="my-2 text-5xl font-extrabold tracking-tight tabular-nums sm:text-6xl">
                {innings.totalRuns}/{innings.totalWickets}
              </p>
              <p>Batting · <strong>{innings.battingTeam.name}</strong></p>
              <p>Bowling · <strong>{innings.bowlingTeam.name}</strong></p>
            </div>
            <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-white/10 p-4">
              {Object.entries({
                Overs: innings.overs, 'Run rate': innings.currentRunRate.toFixed(2),
                'Legal balls': innings.legalBalls, 'Balls left': innings.ballsRemaining ?? '—',
              }).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-emerald-100">{label}</dt>
                  <dd className="text-xl font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <p>{match.teamA.name} vs {match.teamB.name}</p>
            <time dateTime={match.startTime}>{new Date(match.startTime).toLocaleString()}</time>
            <p role="status">{match.status === 'UPCOMING' ? 'Play has not started.' : 'Innings information is unavailable.'}</p>
          </div>
        )}
      </section>
      {innings && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="panel">
            <h2 className="text-lg font-bold">Players</h2>
            <dl className="mt-3 space-y-2">
              {Object.entries({ Striker: innings.striker, 'Non-striker': innings.nonStriker, Bowler: innings.bowler })
                .map(([role, player]) => (
                  <div key={role} className="flex justify-between gap-4">
                    <dt className="shrink-0">{role}</dt>
                    <dd className="text-right font-semibold">{player || '—'}</dd>
                  </div>
                ))}
            </dl>
          </section>
          <section className="panel">
            <h2 className="text-lg font-bold">Extras</h2>
            <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
              {Object.entries({
                Wides: innings.extras.wides, 'No-balls': innings.extras.noBalls, Byes: innings.extras.byes,
                'Leg-byes': innings.extras.legByes, Penalties: innings.extras.penaltyRuns,
              }).map(([label, runs]) => (
                <div key={label}><dt>{label}</dt><dd className="text-lg font-semibold">{runs}</dd></div>
              ))}
            </dl>
          </section>
        </div>
      )}
      <section className="panel">
        <h2 className="text-lg font-bold">Recent deliveries</h2>
        {recentDeliveries.length ? (
          <ol className="mt-3 flex flex-wrap gap-2">
            {recentDeliveries.map(ball => (
              <li key={ball.seq} className={'rounded-full px-4 py-2 font-bold ' +
                (ball.wicket ? 'bg-rose-100 text-rose-900' : 'bg-emerald-50 text-emerald-900')}>
                <span className="sr-only">Ball {ball.seq}, runs </span>
                {ball.totalRuns}{ball.wicket && ' W'}{ball.extras.wides ? ' Wd' : ball.extras.noBalls ? ' Nb' : ''}
              </li>
            ))}
          </ol>
        ) : <p className="mt-2">No deliveries recorded for this innings.</p>}
      </section>
    </>
  );
}
