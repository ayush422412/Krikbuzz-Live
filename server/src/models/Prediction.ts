import mongoose, { Schema, type Types } from 'mongoose';
import Match from './Match.ts';
import User from './User.ts';

export const buckets = ['0-5', '6-10', '11+'] as const;

export interface PredictionData {
  userId: Types.ObjectId;
  matchId: Types.ObjectId;
  innings: number;
  over: number;
  bucket: typeof buckets[number];
  points: number;
  status: 'pending' | 'scored';
  createdAt: Date;
  updatedAt: Date;
}

const predictionSchema = new Schema<PredictionData>({
  userId: { type: Schema.Types.ObjectId, ref: User.modelName, required: true },
  matchId: { type: Schema.Types.ObjectId, ref: Match.modelName, required: true },
  innings: { type: Number, required: true, min: 1, max: 4, validate: Number.isInteger },
  over: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  bucket: { type: String, required: true, enum: buckets },
  points: { type: Number, required: true, min: 0, default: 0, validate: Number.isSafeInteger },
  status: { type: String, required: true, enum: ['pending', 'scored'], default: 'pending' },
}, { timestamps: true });

predictionSchema.index({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, innings: 1, over: 1 });
predictionSchema.index({ matchId: 1, userId: 1, points: 1 }, { partialFilterExpression: { status: 'scored' } });

export default mongoose.model('Prediction', predictionSchema);
