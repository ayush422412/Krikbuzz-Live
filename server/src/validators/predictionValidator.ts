import { z } from 'zod';
import { buckets } from '../models/Prediction.ts';
import { listMatchesSchema } from './matchValidator.ts';

export const leaderboardQuery = listMatchesSchema.pick({ page: true, limit: true });

export const predictionSchema = z.strictObject({
  innings: z.int().min(1).max(4),
  over: z.int().positive(),
  bucket: z.enum(buckets),
});

export type PredictionInput = z.infer<typeof predictionSchema>;
