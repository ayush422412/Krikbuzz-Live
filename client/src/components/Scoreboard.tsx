import type { Delivery, Match, Team, Scoreboard as Board } from '../services/matchApi';
import { MatchBadge, TeamMark } from './MatchCard';
import { imageSource } from './SquadEditor';

function PlayerMark({ team, name }: { team: Team; name: string | null }) {
  if (!name) return null;
  const image = team.players?.find(player => player.name === name)?.imageUrl;
  return image ? (
    <img src={imageSource(image)} alt="" className="size-8 shrink-0 rounded-full border border-white/20 object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-full border border-white/15 bg-white/10 text-[11px] font-bold text-emerald-200"
    >
      {name.split(' ').map(part => part[0]).slice(0, 2).join('')}
    </span>
  );
}

export function ScoreHero({ board, completed = [] }: { board: Board; completed?: Match['innings'] }) {
  const { match, innings } = board;
  function team(side: 'teamA' | 'teamB') {
    const info = match[side];
    const batting = innings?.battingTeam.code === info.code;
    const scores = completed.filter(row => row.battingTeam === side && row.inningsNumber !== innings?.inningsNumber);
    return (
      <div className="team-side">
        <TeamMark team={info} away={side === 'teamB'} />
        <div className="min-w-0">
          <strong className="block text-xl font-extrabold tracking-tight text-white">{info.code}</strong>
          <p className="truncate text-xs text-slate-300/80">{info.name}</p>
          {scores.map(row => (
            <p key={row.inningsNumber} className="mt-0.5 text-xs font-semibold text-slate-200 tabular-nums">
              {row.totalRuns}/{row.totalWickets}
            </p>
          ))}
          {innings && (
            <p className="mt-1 text-xs font-medium text-slate-200/85 tabular-nums">
              {batting
                ? `${innings.totalRuns}/${innings.totalWickets} (${innings.overs} ov)`
                : match.status === 'LIVE' ? 'Bowling' : ''}
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <section id="overview" className="glass-score-hero text-center text-white" aria-label={match.title}>
      <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-medium text-slate-200/90 sm:text-sm">
        <span>{match.format} · {match.venue}</span>
        {match.status === 'LIVE' ? (
          <span className="glass-live-pill">
            <span className="glass-live-dot" aria-hidden="true" />
            LIVE
          </span>
        ) : (
          <MatchBadge status={match.status} />
        )}
      </div>

      <div className="score-sides">
        {team('teamA')}
        <div className="score-main">
          {innings ? (
            <>
              <h1 className="text-4xl font-extrabold tracking-tight text-[#b7f36b] tabular-nums drop-shadow-[0_4px_20px_rgba(183,243,107,0.22)] sm:text-5xl">
                {innings.totalRuns}/{innings.totalWickets}
              </h1>
              <p className="mt-2 text-base font-bold text-white">{innings.battingTeam.name}</p>
              <p className="mt-0.5 text-xs text-slate-300/80">
                Innings {innings.inningsNumber} · {innings.status.replace('_', ' ')} · {innings.overs} ov
              </p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{match.title}</h1>
              <time className="mt-1 block text-xs text-slate-300" dateTime={match.startTime}>
                {new Date(match.startTime).toLocaleString()}
              </time>
              <p className="mt-2 text-xs text-slate-300/85">
                {match.status === 'UPCOMING' ? 'Play has not started.' : 'Innings information is unavailable.'}
              </p>
            </>
          )}
        </div>
        {team('teamB')}
      </div>

      {innings && (
        <dl className="score-stats">
          {Object.entries({
            Overs: innings.overs,
            'Run rate': innings.currentRunRate.toFixed(2),
            'Legal balls': innings.legalBalls,
            'Balls left': innings.ballsRemaining ?? '—',
            Wickets: innings.totalWickets,
            Innings: innings.inningsNumber,
          }).map(([label, value]) => (
            <div key={label} className="glass-stat-box">
              <dt className="text-[11px] font-medium text-slate-300/75">{label}</dt>
              <dd className="mt-1 text-base font-extrabold text-white tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export default function Scoreboard({ board }: { board: Board }) {
  return <><ScoreHero board={board} /><ScoreDetails board={board} /></>;
}

export function ScoreDetails({ board: { innings, recentDeliveries }, balls }: { board: Board; balls?: Delivery[] }) {
  const inningsBalls = innings && balls?.filter(ball => ball.inningsId === innings._id).slice().sort((a, b) => a.seq - b.seq);
  const batting = new Map<string, { runs: number; balls: number; fours: number; sixes: number; out: boolean }>();
  const bowling = new Map<string, { balls: number; conceded: number; wickets: number }>();
  for (const ball of inningsBalls ?? []) {
    const batter = batting.get(ball.batsman) ?? { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
    batter.runs += ball.runs;
    if (ball.extras.wides === 0) batter.balls++;
    if (ball.runs === 4) batter.fours++;
    if (ball.runs === 6) batter.sixes++;
    if (ball.wicket && ball.dismissedPlayer === ball.batsman) batter.out = true;
    batting.set(ball.batsman, batter);

    const bowler = bowling.get(ball.bowler) ?? { balls: 0, conceded: 0, wickets: 0 };
    if (ball.isLegalDelivery) bowler.balls++;
    bowler.conceded += ball.runs + ball.extras.wides + ball.extras.noBalls;
    if (ball.wicket && ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET'].includes(ball.dismissalType ?? '')) bowler.wickets++;
    bowling.set(ball.bowler, bowler);
  }
  if (innings) {
    for (const name of [innings.striker, innings.nonStriker]) {
      if (name && !batting.has(name)) batting.set(name, { runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
    }
    for (const ball of inningsBalls ?? []) {
      if (ball.nonStriker && !batting.has(ball.nonStriker)) batting.set(ball.nonStriker, { runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
      if (ball.wicket && ball.dismissedPlayer) {
        const batter = batting.get(ball.dismissedPlayer) ?? { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
        batter.out = true;
        batting.set(ball.dismissedPlayer, batter);
      }
    }
  }
  return (
    <>
      {innings && (
        <div className="grid gap-4 sm:grid-cols-[1.65fr_1fr]">
          <section className="glass-panel">
            <h2 className="text-base font-extrabold tracking-tight text-white">Players</h2>
            <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {Object.entries({ Striker: innings.striker, 'Non-striker': innings.nonStriker, Bowler: innings.bowler })
                .map(([role, player]) => (
                  <div key={role} className="min-w-0">
                    <dt className="text-[11px] font-medium text-slate-300/75">{role}</dt>
                    <dd className="mt-2 flex items-center gap-2 text-sm font-semibold text-white">
                      <PlayerMark team={role === 'Bowler' ? innings.bowlingTeam : innings.battingTeam} name={player} />
                      <span className="truncate">{player || '—'}</span>
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
          <section className="glass-panel">
            <h2 className="flex items-center justify-between text-base font-extrabold tracking-tight text-white">
              <span>Extras</span>
              <span className="text-lg font-extrabold text-[#34d399] tabular-nums">
                {Object.values(innings.extras).reduce((a, b) => a + b, 0)}
              </span>
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-2 gap-y-3 text-xs sm:grid-cols-3">
              {Object.entries({
                Wides: innings.extras.wides,
                'No-balls': innings.extras.noBalls,
                Byes: innings.extras.byes,
                'Leg-byes': innings.extras.legByes,
                Penalties: innings.extras.penaltyRuns,
              }).map(([label, runs]) => (
                <div key={label}>
                  <dt className="text-[11px] text-slate-300/75">{label}</dt>
                  <dd className="mt-0.5 text-sm font-bold text-white tabular-nums">{runs}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}

      {inningsBalls && innings && (
        <div className="grid gap-4 xl:grid-cols-2">
          <section className="glass-panel min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-white">Batting scorecard</h2>
            {batting.size ? <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-xs">
                <thead className="border-b border-white/10 text-[10px] font-semibold text-slate-300/70">
                  <tr><th className="pb-2">Batter</th><th className="pb-2 text-right">R</th><th className="pb-2 text-right">B</th><th className="pb-2 text-right">4s</th><th className="pb-2 text-right">6s</th><th className="pb-2 pl-3">Status</th></tr>
                </thead>
                <tbody>{[...batting].map(([name, stats]) => (
                  <tr key={name} className="border-b border-white/6 last:border-0">
                    <th scope="row" className="py-2.5 pr-2 font-semibold text-white">{name}</th>
                    <td className="py-2.5 text-right font-bold text-white tabular-nums">{stats.runs}</td>
                    <td className="py-2.5 text-right text-slate-200 tabular-nums">{stats.balls}</td>
                    <td className="py-2.5 text-right text-slate-200 tabular-nums">{stats.fours}</td>
                    <td className="py-2.5 text-right text-slate-200 tabular-nums">{stats.sixes}</td>
                    <td className="py-2.5 pl-3 text-[10px] text-slate-300/75">{stats.out ? 'Out' : 'Not out'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div> : <p className="mt-3 text-xs text-slate-300/75">No batting figures recorded yet.</p>}
          </section>
          <section className="glass-panel min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-white">Bowling figures</h2>
            {bowling.size ? <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-xs">
                <thead className="border-b border-white/10 text-[10px] font-semibold text-slate-300/70">
                  <tr><th className="pb-2">Bowler</th><th className="pb-2 text-right">Ov</th><th className="pb-2 text-right">Balls</th><th className="pb-2 text-right">Runs</th><th className="pb-2 text-right">W</th></tr>
                </thead>
                <tbody>{[...bowling].map(([name, stats]) => (
                  <tr key={name} className="border-b border-white/6 last:border-0">
                    <th scope="row" className="py-2.5 pr-2 font-semibold text-white">{name}</th>
                    <td className="py-2.5 text-right text-slate-200 tabular-nums">{Math.floor(stats.balls / 6)}.{stats.balls % 6}</td>
                    <td className="py-2.5 text-right text-slate-200 tabular-nums">{stats.balls}</td>
                    <td className="py-2.5 text-right font-bold text-white tabular-nums">{stats.conceded}</td>
                    <td className="py-2.5 text-right font-bold text-[#6ee7b7] tabular-nums">{stats.wickets}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div> : <p className="mt-3 text-xs text-slate-300/75">No bowling figures recorded yet.</p>}
          </section>
        </div>
      )}

      <section className="glass-panel">
        <h2 className="text-base font-extrabold tracking-tight text-white">Recent deliveries</h2>
        {recentDeliveries.length ? (
          <ol className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {recentDeliveries.map((ball, index) => (
              <li key={ball.seq} className="flex items-center gap-1.5">
                {index > 0 && recentDeliveries[index - 1].over !== ball.over && (
                  <span aria-hidden="true" className="px-0.5 text-slate-400/60">|</span>
                )}
                <span
                  className={
                    'min-w-7 rounded-md px-2 py-0.5 text-center text-xs leading-6 font-bold tabular-nums ' +
                    (ball.wicket
                      ? 'border border-rose-400/40 bg-rose-500/25 text-rose-200'
                      : ball.runs === 4 || ball.runs === 6
                        ? 'bg-[#10b981] text-white shadow-[0_2px_10px_rgba(16,185,129,0.4)]'
                        : 'border border-white/10 bg-white/8 text-slate-200')
                  }
                >
                  <span className="sr-only">Over {ball.over}, ball {ball.ballInOver}, runs </span>
                  {ball.totalRuns}{ball.wicket && ' W'}{ball.extras.wides ? ' Wd' : ball.extras.noBalls ? ' Nb' : ''}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-xs text-slate-300/75">No deliveries recorded for this innings.</p>
        )}
      </section>
    </>
  );
}
