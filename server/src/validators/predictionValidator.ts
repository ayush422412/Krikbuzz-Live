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

const position = z.string().regex(/^[1-9]\d*$/).transform(Number);
export const ownPredictionQuery = z.strictObject({ innings: position, over: position })
  .pipe(predictionSchema.pick({ innings: true, over: true }));
