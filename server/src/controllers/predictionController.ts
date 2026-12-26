import type { Request, Response } from 'express';
import * as predictions from '../services/predictionService.ts';

export async function ownPrediction(req: Request<{ id: string }>, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  const result = await predictions.ownPrediction(req.params.id, req.user.id, req.query);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  res.set('Cache-Control', 'no-store').json(result);
}

export async function globalLeaderboard(req: Request, res: Response) {
  const result = await predictions.globalLeaderboard(req.query);
  if (!result) return res.status(400).json({ error: 'Invalid leaderboard pagination.' });
  res.json(result);
}

export async function leaderboard(req: Request<{ id: string }>, res: Response) {
  const result = await predictions.leaderboard(req.params.id, req.query);
  if (!result) return res.status(404).json({ error: 'Match not found.' });
  res.json(result);
}

export async function submitPrediction(req: Request<{ id: string }>, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  try {
    const prediction = await predictions.submitPrediction(req.params.id, req.user.id, req.body);
    res.status(201).json({ prediction });
  } catch (error) {
    if (error instanceof predictions.PredictionError) {
      return res.status(error.status).json({ error: error.message });
    }
    throw error;
  }
}
