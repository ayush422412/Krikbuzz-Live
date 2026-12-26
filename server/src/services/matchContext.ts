import { scoreboardSnapshot, resolveMatchId } from '../repositories/matchRepository.ts';
import { leadingBatters } from '../repositories/deliveryRepository.ts';
import { currentRunRate } from '../scoring/overs.ts';
import { scoreboardFromSnapshot } from './scoreboardService.ts';

export async function matchContext(id: string, question: string) {
  const ref = await resolveMatchId(id);
  if (!ref) return null;
  const snapshot = await scoreboardSnapshot(ref._id);
  if (!snapshot) return null;
  const { match, innings, recentDeliveries } = scoreboardFromSnapshot(snapshot);
  const facts: Record<string, string> = {
    match: match.teamA.name + ' vs ' + match.teamB.name + ' (' + match.format + ') at ' + match.venue + '.',
    status: 'Match status: ' + match.status + '.',
  };
  if (!innings) return facts;
  const { inningsNumber, battingTeam, bowlingTeam, totalRuns, totalWickets, overs, legalBalls,
    ballsRemaining, striker, nonStriker, bowler, extras } = innings;
  const live = match.status === 'LIVE' && innings.status === 'IN_PROGRESS';
  facts.score = 'Innings ' + inningsNumber + ': ' + battingTeam.name + ' ' + totalRuns + '/' + totalWickets +
    ' after ' + overs + ' overs (' + legalBalls + ' legal balls).';
  facts.teams = 'Innings ' + inningsNumber + ': ' + battingTeam.name + ' batting, ' + bowlingTeam.name + ' bowling.';
  facts.extras = 'Extras: ' + Object.values(extras).reduce((sum, value) => sum + value, 0) +
    ' (wides ' + extras.wides + ', no-balls ' + extras.noBalls + ', byes ' + extras.byes +
    ', leg-byes ' + extras.legByes + ', penalty runs ' + extras.penaltyRuns + ').';
  if (legalBalls) facts.runRate = 'Current run rate: ' + innings.currentRunRate.toFixed(2) + ' runs per over.';
  if (live && striker && nonStriker) {
    facts.batters = battingTeam.name + ': ' + striker + ' is on strike and ' + nonStriker + ' is at the other end.';
  }
  if (bowler) facts.bowler = 'The last recorded bowler was ' + bowler + ' for ' + bowlingTeam.name + '.';
  const target = snapshot.innings?.scoringState?.target;
  if (target && target > 0) {
    facts.target = 'The target for ' + battingTeam.name + ' is ' + target + '.';
    if (live && target > totalRuns && ballsRemaining !== 0) {
      const needed = target - totalRuns;
      facts.chase = battingTeam.name + ' need ' + needed + (needed === 1 ? ' run' : ' runs') +
        (ballsRemaining === null ? '' : ' from ' + ballsRemaining + ' legal balls') + ' to win.';
      if (ballsRemaining) facts.requiredRate = 'Required run rate: ' + currentRunRate(needed, ballsRemaining).toFixed(2) + ' runs per over.';
    }
  }
  const latest = recentDeliveries.at(-1);
  if (latest) {
    const describe = (ball: typeof latest) => 'Over ' + ball.over + ', ball ' + ball.ballInOver + ': ' +
      ball.bowler + ' to ' + ball.batsman + ', ' + ball.totalRuns + (ball.totalRuns === 1 ? ' run' : ' runs') +
      (ball.isLegalDelivery ? '' : ' (illegal delivery)') +
      (ball.wicket ? ', ' + ball.dismissedPlayer + ' out (' + ball.dismissalType + ')' : '') + '.';
    facts.lastBall = describe(latest);
    facts.recent = recentDeliveries.map(describe).join(' ');
    if (/\b(top|most|highest|leading|best|leader)\b/i.test(question)) {
      const leaders = await leadingBatters(ref._id, innings._id, latest.seq);
      if (leaders.length) facts.topScorer = 'Innings ' + inningsNumber + ': ' +
        leaders.map(row => row._id).join(', ') + ' scored the most runs (' + leaders[0].runs +
        (leaders[0].runs === 1 ? ' run' : ' runs') + (leaders.length > 1 ? ' each' : '') + ').';
    }
  }
  return facts;
}
