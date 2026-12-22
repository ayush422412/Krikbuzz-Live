import mongoose, { Schema, type Types } from 'mongoose';
import Match from './Match.ts';
import User from './User.ts';

const buckets = ['0-5', '6-10', '11+'] as const;

export interface PredictionData {
  userId: Types.ObjectId;
  matchId: Types.ObjectId;
  innings: number;
  over: number;
  bucket: typeof buckets[number];
  pointsAwarded: number;
  isScored: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const predictionSchema = new Schema<PredictionData>({
  userId: { type: Schema.Types.ObjectId, ref: User.modelName, required: true },
  matchId: { type: Schema.Types.ObjectId, ref: Match.modelName, required: true },
  innings: { type: Number, required: true, min: 1, max: 4, validate: Number.isInteger },
  over: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  bucket: { type: String, required: true, enum: buckets },
  pointsAwarded: { type: Number, required: true, min: 0, default: 0, validate: Number.isFinite },
  isScored: { type: Boolean, required: true, default: false },
}, { timestamps: true });

predictionSchema.index({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, innings: 1, over: 1 });
predictionSchema.index({ matchId: 1, pointsAwarded: -1 });

export default mongoose.model('Prediction', predictionSchema);
