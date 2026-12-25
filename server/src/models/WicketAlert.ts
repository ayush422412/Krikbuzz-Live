import mongoose, { Schema } from 'mongoose';

// Short-lived transactional outbox. A late worker must not send yesterday's alerts.
const schema = new Schema({
  matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
  seq: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  score: { type: String, required: true },
  nextCheck: { type: Date, default: Date.now, index: true },
  expires: { type: Date, default: () => new Date(Date.now() + 300000), expires: 0 },
});
schema.index({ matchId: 1, seq: 1 }, { unique: true });

export default mongoose.model('WicketAlert', schema);
