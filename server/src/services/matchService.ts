import * as repository from '../repositories/matchRepository.ts';
import { createMatchSchema, listMatchesSchema } from '../validators/matchValidator.ts';

export async function createMatch(input: unknown) {
  const match = await repository.createMatch(createMatchSchema.parse(input));
  return match.toObject({ versionKey: false });
}

// Internal setup only. Reading /matches/demo never creates or resets a match.
export function ensureDemoMatch(input: unknown) {
  return repository.ensureDemo(createMatchSchema.parse(input));
}

type Match = NonNullable<Awaited<ReturnType<typeof repository.findMatch>>>;

function withScore(match: Match) {
  const current = match.innings.find(i => i.inningsNumber === match.currentInnings);
  const currentScore = current ? {
    battingTeam: current.battingTeam,
    totalRuns: current.totalRuns,
    totalWickets: current.totalWickets,
    legalBalls: current.legalBalls,
  } : null;
  return { ...match, currentScore };
}

export async function listMatches(query: unknown) {
  const options = listMatchesSchema.parse(query);
  const { page, limit } = options;
  const { matches, total } = await repository.listMatches(options);
  return {
    matches: matches.map(withScore),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getMatch(id: string) {
  const match = await repository.findMatch(id);
  return match ? withScore(match) : null;
}
