import { z } from 'zod';

export const matchIdentifier = z.string().max(128).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'Invalid match ID.');

const text = z.string().trim().min(1).max(200);
const team = z.strictObject({
  name: text,
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  logoUrl: z.httpUrl().optional(),
});

export const createMatchSchema = z.strictObject({
  title: text,
  format: z.enum(['T20', 'ODI', 'TEST']),
  teamA: team,
  teamB: team,
  venue: text,
  startTime: z.iso.datetime({ offset: true }).pipe(z.coerce.date()),
}).refine(({ teamA, teamB }) =>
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
