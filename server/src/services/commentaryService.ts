import { z } from 'zod';
import type { Types } from 'mongoose';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { history } from '../repositories/commentaryRepository.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { historyQuery } from './deliveryService.ts';

const querySchema = historyQuery.extend({
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(100)).default(25),
});

export function publicCommentary(row: {
  matchId: Types.ObjectId; innings: number; deliverySeq: number; text?: string | null; updatedAt: Date;
}) {
  if (!row.text) throw new Error('Incomplete commentary');
  return {
    matchId: row.matchId.toString(), innings: row.innings, deliverySeq: row.deliverySeq,
    text: row.text, timestamp: row.updatedAt.toISOString(),
  };
}

export async function getCommentary(id: string, query: unknown) {
  const { since, limit } = querySchema.parse(query);
  const match = await resolveMatchId(matchIdentifier.parse(id));
  if (!match) return null;
  const rows = await history(match._id, since, limit);
  return {
    commentary: rows.slice(0, limit).map(publicCommentary),
    nextSince: rows.length > limit ? rows[limit - 1].deliverySeq : null,
  };
}
