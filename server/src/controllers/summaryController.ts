import type { Request, Response } from 'express';
import { z } from 'zod';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import InningsSummary from '../models/InningsSummary.ts';
import { scorecardRecap } from '../services/inningsSummary.ts';

export async function summary(req: Request, res: Response) {
  const id = matchIdentifier.parse(req.params.id);
  const innings = Number(z.string().regex(/^[1-4]$/).parse(req.params.innings));
  const match = await resolveMatchId(id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  const row = await InningsSummary.findOne({ matchId: match._id, innings })
    .select('-_id matchId innings status summary highlights createdAt').lean();
  if (row) {
    const { createdAt, ...result } = row;
    if (row.status === 'completed' || (row.status === 'pending' && Date.now() - createdAt.getTime() < 30000)) {
      return res.json(result);
    }
  }
  const recap = await scorecardRecap(match._id, innings);
  if (!recap) return res.status(404).json({ error: 'No summary for this innings.' });
  res.json({ matchId: match._id, innings, status: row?.status ?? 'unavailable', recap });
}
