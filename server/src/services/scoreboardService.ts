import { matchVersion, scoreboardSnapshot } from '../repositories/matchRepository.ts';
import { currentRunRate, overProgress } from '../scoring/overs.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { cacheScoreboard, readScoreboard, scoreboardKey } from './scoreboardCache.ts';

export async function getScoreboard(id: string) {
  const version = await matchVersion(matchIdentifier.parse(id));
  if (!version) return null;
  const cached = await readScoreboard(scoreboardKey(version));
  if (cached) return cached;

  const snapshot = await scoreboardSnapshot(version._id, 18);
  if (!snapshot) return null;
  const board = scoreboardFromSnapshot(snapshot);
  await cacheScoreboard(scoreboardKey(snapshot), board);
  return board;
}

export function scoreboardFromSnapshot(snapshot: NonNullable<Awaited<ReturnType<typeof scoreboardSnapshot>>>) {
  const { innings, recentDeliveries, lastDeliverySeq, ...match } = snapshot;
  const state = innings?.scoringState;
  return {
    match,
    innings: innings ? {
      _id: innings._id, inningsNumber: innings.inningsNumber, status: innings.status,
      battingTeam: match[innings.battingTeam], bowlingTeam: match[innings.bowlingTeam],
      totalRuns: innings.totalRuns, totalWickets: innings.totalWickets,
      legalBalls: innings.legalBalls, extras: innings.extras,
      ...overProgress({ legalBalls: innings.legalBalls, format: match.format, maxOvers: state?.maxOvers ?? undefined }),
      currentRunRate: currentRunRate(innings.totalRuns, innings.legalBalls),
      striker: state?.striker ?? null, nonStriker: state?.nonStriker ?? null,
      bowler: recentDeliveries[0]?.bowler ?? null,
    } : null,
    recentDeliveries: recentDeliveries.slice().reverse(),
  };
}
