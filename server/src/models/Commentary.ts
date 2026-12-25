import mongoose, { Schema } from 'mongoose';
import Match from './Match.ts';
import Delivery from './Delivery.ts';

const positive = { type: Number, required: true, immutable: true, min: 1, validate: Number.isSafeInteger } as const;

const schema = new Schema({
  matchId: { type: Schema.Types.ObjectId, required: true, immutable: true, ref: Match.modelName },
  deliveryId: { type: Schema.Types.ObjectId, required: true, immutable: true, ref: Delivery.modelName },
  innings: positive,
  deliverySeq: positive,
  text: { type: String, trim: true, maxlength: 320, required(this: { status: string }) { return this.status === 'completed'; } },
  status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending', required: true },
  nextCheck: { type: Date, default: Date.now },
}, { timestamps: true });

schema.index({ matchId: 1, deliverySeq: 1 }, { unique: true });
schema.index({ nextCheck: 1 }, { partialFilterExpression: { status: 'pending' } });

export default mongoose.model('Commentary', schema);
