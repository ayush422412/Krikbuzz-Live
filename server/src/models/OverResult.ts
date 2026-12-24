import mongoose, { Schema } from 'mongoose';
import { buckets } from './Prediction.ts';

const schema = new Schema({
  matchId: { type: Schema.Types.ObjectId, required: true, ref: 'Match' },
  inningsId: { type: Schema.Types.ObjectId, required: true, ref: 'Innings' },
  innings: { type: Number, required: true, min: 1, max: 4, validate: Number.isInteger },
  over: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  totalRuns: { type: Number, min: 0, validate: Number.isSafeInteger },
  bucket: { type: String, enum: buckets },
  scored: { type: Boolean, required: true, default: false },
}, { timestamps: true });

schema.index({ matchId: 1, innings: 1, over: 1 }, { unique: true });
schema.index({ updatedAt: 1 }, { partialFilterExpression: { scored: false } });

export default mongoose.model('OverResult', schema);
