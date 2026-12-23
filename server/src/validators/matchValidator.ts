import { z } from 'zod';

export const matchIdentifier = z.string().max(128).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'Invalid match ID.');

const text = z.string().trim().min(1).max(200);
export const playerRoles = ['batter', 'bowler', 'all-rounder', 'wicketkeeper'] as const;
export const imageRef = z.string().regex(/^\/api\/images\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.webp$/);
export const squad = z.array(z.strictObject({
  name: text.transform(name => name.replace(/\s+/g, ' ')),
  role: z.enum(playerRoles),
  captain: z.boolean().default(false),
  wicketkeeper: z.boolean().default(false),
  imageUrl: imageRef.optional(),
})).max(11).refine(players => new Set(players.map(p => p.name.toLowerCase())).size === players.length,
  'Player names must be unique within a team.').refine(players => players.filter(p => p.captain).length <= 1,
  'Choose only one captain per team.');
const team = z.strictObject({
  name: text,
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  logoUrl: z.union([z.httpUrl(), imageRef]).optional(),
  players: squad.optional(),
});

const matchFields = z.strictObject({
  title: text,
  format: z.enum(['T20', 'ODI', 'TEST']),
  teamA: team,
  teamB: team,
  venue: text,
  startTime: z.iso.datetime({ offset: true }).pipe(z.coerce.date()),
});
export const editMatchSchema = matchFields.partial().extend({
  teamA: team.partial().extend({ logoUrl: team.shape.logoUrl.nullable() }).optional(),
  teamB: team.partial().extend({ logoUrl: team.shape.logoUrl.nullable() }).optional(),
}).refine(input => Object.keys(input).length > 0, 'Enter match details.');
export const createMatchSchema = matchFields.refine(({ teamA, teamB }) =>
  teamA.code !== teamB.code && teamA.name.toLowerCase() !== teamB.name.toLowerCase(),
  'Teams must have different names and codes.');

const positive = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());
export const listMatchesSchema = z.strictObject({
  status: z.string().trim().toUpperCase().pipe(z.enum(['UPCOMING', 'LIVE', 'COMPLETED'])).optional(),
  page: positive.pipe(z.number().max(1_000_000)).default(1),
  limit: positive.pipe(z.number().max(100)).default(20),
});

export type MatchInput = z.output<typeof createMatchSchema>;
export type MatchList = z.output<typeof listMatchesSchema>;
