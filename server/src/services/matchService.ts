import * as repository from '../repositories/matchRepository.ts';
import { checkImages } from './imageStorage.ts';
import { editMatchSchema, createMatchSchema, listMatchesSchema, matchIdentifier } from '../validators/matchValidator.ts';
import { controlSimulation, simulatorState } from '../simulator/coordination.ts';
import { logger } from '../utils/logger.ts';

export async function simulateMatch(id: string, action: Parameters<typeof controlSimulation>[1] = 'start') {
  const match = await repository.matchVersion(matchIdentifier.parse(id));
  if (!match) return null;
  if (match.status === 'COMPLETED') return { state: 'completed' };
  const state = await controlSimulation(match._id, action);
  logger.info({ matchId: match._id, state }, 'Admin requested match simulation');
  return { matchId: match._id, state };
}

export async function simulationStatus(id: string) {
  const match = await repository.matchVersion(matchIdentifier.parse(id));
  if (!match) return null;
  return { state: match.status === 'COMPLETED' ? 'completed' : await simulatorState(match._id) };
}

export async function createMatch(input: unknown) {
  const validated = createMatchSchema.parse(input);
  await checkImages(validated);
  const match = await repository.createMatch(validated);
  return match.toObject({ versionKey: false });
}

// Internal setup only. Reading /matches/demo never creates or resets a match.
export function ensureDemoMatch(input: unknown, round = 1) {
  const publicId = round === 1 ? 'demo' : 'demo-' + String(round).padStart(10, '0');
  return repository.ensureDemo(createMatchSchema.parse(input), publicId);
}

type Match = NonNullable<Awaited<ReturnType<typeof repository.findMatch>>>;

export async function demoMatches() {
  return { matches: (await repository.demoMatches()).map(withScore) };
}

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

export { overview } from '../repositories/matchRepository.ts';

export async function editMatch(id: string, body: unknown) {
  const patch = editMatchSchema.parse(body);
  const match = await repository.findEditable(matchIdentifier.parse(id));
  if (!match) return null;
  const side = (key: 'teamA' | 'teamB') => {
    const team = { ...match[key], ...patch[key] };
    if (!team.logoUrl) delete team.logoUrl;
    return team;
  };
  const input = createMatchSchema.parse({
    title: match.title, format: match.format, venue: match.venue,
    ...patch, startTime: (patch.startTime ?? match.startTime).toISOString(), teamA: side('teamA'), teamB: side('teamB'),
  });
  if (match.status !== 'UPCOMING' && (input.format !== match.format ||
    (['teamA', 'teamB'] as const).some(key =>
      JSON.stringify(input[key].players?.map(p => p.name) ?? []) !==
      JSON.stringify(match[key].players?.map(p => p.name) ?? [])))) {
    return 'locked';
  }
  await checkImages(input);
  return await repository.saveEdit(match, input) ?? 'conflict';
}
