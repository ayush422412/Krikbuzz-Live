import type { ClientSession, Types } from 'mongoose';
import Innings, { type InningsData } from '../models/Innings.ts';
import Match, { type MatchData } from '../models/Match.ts';
import { lineup, openingPair } from './generator.ts';

type Side = InningsData['battingTeam'];
type SimulationMatch = Pick<MatchData, 'format' | 'currentInnings' | 'teamA' | 'teamB'> & { _id: Types.ObjectId };

async function openInnings(
  match: SimulationMatch, inningsNumber: number, battingTeam: Side,
  session: ClientSession, target?: number,
) {
  const [innings] = await Innings.create([{
    matchId: match._id, inningsNumber, battingTeam,
    bowlingTeam: battingTeam === 'teamA' ? 'teamB' : 'teamA',
    scoringState: { ...openingPair(battingTeam, lineup(match)), target },
    status: 'IN_PROGRESS',
  }], { session });
  return innings;
}

export async function currentInnings(match: SimulationMatch, session: ClientSession) {
  const innings = await Innings.findOne({ matchId: match._id, inningsNumber: match.currentInnings })
    .select('+scoringState').session(session);
  if (innings) return innings;
  if (match.currentInnings !== 1) throw new Error('Missing current innings.');
  return openInnings(match, 1, 'teamA', session);
}

export async function advanceInnings(match: SimulationMatch, battingTeam: Side, session: ClientSession) {
  const finalInnings = match.format === 'TEST' ? 4 : 2;
  const next = match.currentInnings + 1;
  let target: number | undefined;
  if (next === finalInnings) {
    const scores = await Innings.find({ matchId: match._id })
      .select('battingTeam totalRuns').session(session).lean();
    const lead = scores.reduce((sum, score) =>
      sum + (score.battingTeam === battingTeam ? score.totalRuns : -score.totalRuns), 0);
    target = lead + 1;
  }

  if (next > finalInnings || (target !== undefined && target <= 0)) {
    await Match.updateOne({ _id: match._id }, { status: 'COMPLETED' }, { session });
    return true;
  }

  const side = battingTeam === 'teamA' ? 'teamB' : 'teamA';
  await openInnings(match, next, side, session, target);
  await Match.updateOne({ _id: match._id }, { status: 'LIVE', currentInnings: next }, { session });
  return false;
}
