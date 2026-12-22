import mongoose, { Schema, type Types } from 'mongoose';
import Innings, { extrasSchema } from './Innings.ts';
import Match from './Match.ts';
import { dismissals } from '../scoring/types.ts';
import { deliveryTotal, isLegalDelivery } from '../scoring/calculations.ts';

export interface DeliveryData {
  eventId?: string;
  eventHash?: string;
  newBatter?: string;
  crossedOnRunOut?: boolean;
  matchId: Types.ObjectId;
  inningsId: Types.ObjectId;
  seq: number;
  over: number;
  ballInOver: number;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: mongoose.InferSchemaType<typeof extrasSchema>;
  totalRuns: number;
  wicket: boolean;
  dismissalType?: typeof dismissals[number];
  dismissedPlayer?: string;
  isLegalDelivery: boolean;
  timestamp: Date;
}

const positive = { type: Number, required: true, min: 1, validate: Number.isSafeInteger } as const;
const player = { type: String, required: true, trim: true } as const;
const deliverySchema = new Schema<DeliveryData>({
  eventId: { type: String, immutable: true, select: false },
  eventHash: { type: String, immutable: true, select: false },
  newBatter: { type: String, trim: true },
  crossedOnRunOut: Boolean,
  matchId: { type: Schema.Types.ObjectId, ref: Match.modelName, required: true, immutable: true },
  inningsId: { type: Schema.Types.ObjectId, ref: Innings.modelName, required: true, immutable: true },
  seq: { ...positive, immutable: true },
  over: positive,
  ballInOver: { ...positive, max: 6 },
  batsman: player,
  nonStriker: player,
  bowler: player,
  runs: { ...positive, min: 0, default: 0 },
  extras: { type: extrasSchema, required: true, default: () => ({}) },
  totalRuns: { ...positive, min: 0 },
  wicket: { type: Boolean, required: true, default: false },
  dismissalType: { type: String, enum: dismissals },
  dismissedPlayer: { type: String, trim: true },
  isLegalDelivery: { type: Boolean, required: true },
  timestamp: { type: Date, required: true, default: Date.now, immutable: true },
});

deliverySchema.pre('validate', function () {
  if (this.wicket) {
    if (!this.dismissalType) this.invalidate('dismissalType', 'Specify the dismissal type.');
    if (!this.dismissedPlayer || ![this.batsman, this.nonStriker].includes(this.dismissedPlayer)) {
      this.invalidate('dismissedPlayer', 'Identify the dismissed batter.');
    }
  } else if (this.dismissalType != null || this.dismissedPlayer != null) {
    this.invalidate('wicket', 'Dismissal details require a wicket.');
  }

  if (!this.extras) return;
  const total = deliveryTotal(this.runs, this.extras);
  if (this.totalRuns === undefined) this.totalRuns = total;
  if (this.totalRuns !== total) this.invalidate('totalRuns', 'Total must equal bat runs plus extras.');

  // Wides and no-balls repeat the same 1–6 ball position.
  const legal = isLegalDelivery(this.extras);
  if (this.isLegalDelivery === undefined) this.isLegalDelivery = legal;
  if (this.isLegalDelivery !== legal) this.invalidate('isLegalDelivery', 'Legality conflicts with extras.');
});

// Reject late inserts below the current high-water mark. The unique index
// handles equal numbers. Service writes already hold the match counter lock.
deliverySchema.pre('save', async function () {
  if (!this.isNew || (this.$locals.sequenceAllocated && this.$session()?.inTransaction())) return;
  const later = await Delivery.exists({ matchId: this.matchId, seq: { $gt: this.seq } })
    .session(this.$session());
  if (later) throw new Error('Delivery sequence must increase within the match.');
});

deliverySchema.index({ matchId: 1, seq: 1 }, { unique: true });
deliverySchema.index({ matchId: 1, eventId: 1 }, {
  unique: true, partialFilterExpression: { eventId: { $type: 'string' } },
});
deliverySchema.index({ matchId: 1, inningsId: 1, seq: 1 });
deliverySchema.index({ inningsId: 1, over: 1 });

const Delivery = mongoose.model('Delivery', deliverySchema);
export default Delivery;
