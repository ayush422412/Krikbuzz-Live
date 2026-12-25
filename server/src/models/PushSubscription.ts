import mongoose, { Schema } from 'mongoose';

const preference = new Schema({
  matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
  since: { type: Date, default: Date.now, required: true },
  claimed: { type: [Number], default: [] },
}, { _id: false });

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  endpoint: { type: String, unique: true, required: true, select: false },
  p256dh: { type: String, required: true, select: false },
  auth: { type: String, required: true, select: false },
  matches: [preference],
}, { timestamps: true });

schema.index({ 'matches.matchId': 1, userId: 1 });
export default mongoose.model('PushSubscription', schema);
