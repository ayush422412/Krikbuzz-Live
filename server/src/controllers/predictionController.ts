import type { Request, Response } from 'express';
import * as predictions from '../services/predictionService.ts';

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
