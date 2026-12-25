import type { Request, Response } from 'express';
import { z } from 'zod';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { reserveQuestion } from '../services/rateLimit.ts';
import { askMatch } from '../services/askMatch.ts';

const input = z.strictObject({
  question: z.string().trim().min(1, 'Enter a question.').max(400).regex(/[^\s\p{Cf}\p{Cc}]/u),
});

export async function ask(req: Request<{ id: string }>, res: Response) {
  if (!req.user) return res.sendStatus(401);
  const id = matchIdentifier.parse(req.params.id);
  const { question } = input.parse(req.body);
  const slot = await reserveQuestion(req.user.id);
  if (slot.status === 'limited') {
    res.set('Retry-After', String(slot.retryAfter));
    return res.status(429).json({ error: 'Please wait before asking another question.' });
  }
  const unavailable = { error: 'Ask the Match is temporarily unavailable.' };
  if (slot.status === 'unavailable') return res.status(503).json(unavailable);
  const result = await askMatch(id, question);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  if ('unavailable' in result) return res.status(503).json(unavailable);
  res.set('Cache-Control', 'no-store').json(result);
}
