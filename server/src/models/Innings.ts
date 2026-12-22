import mongoose from 'mongoose';
import Match from './Match.ts';

const count = {
  type: Number, required: true, default: 0, min: 0, validate: Number.isSafeInteger,
} as const;

export const extrasSchema = new mongoose.Schema({
  wides: count,
  noBalls: count,
  byes: count,
  legByes: count,
  penaltyRuns: count,
}, { _id: false });

// Identify each side by its stable slot on the referenced match.
const side = { type: String, required: true, enum: ['teamA', 'teamB'] } as const;

const inningsSchema = new mongoose.Schema({
  matchId: { type: mongoose.Schema.Types.ObjectId, ref: Match.modelName, required: true },
  inningsNumber: { type: Number, required: true, min: 1, max: 4, validate: Number.isInteger },
  battingTeam: side,
  bowlingTeam: side,
  totalRuns: count,
  totalWickets: { ...count, max: 10 },
  legalBalls: count,
  extras: { type: extrasSchema, required: true, default: () => ({}) },
  scoringState: {
    type: new mongoose.Schema({
      striker: String,
      nonStriker: String,
      dismissedBatters: [String],
      target: Number,
      maxOvers: Number,
    }, { _id: false }),
    select: false,
  },
  status: {
    type: String, required: true, enum: ['UPCOMING', 'IN_PROGRESS', 'COMPLETED'], default: 'UPCOMING',
  },
}, { timestamps: true });

inningsSchema.pre('validate', function () {
  if (this.battingTeam && this.battingTeam === this.bowlingTeam) {
    this.invalidate('bowlingTeam', 'Batting and bowling teams must be different.');
  }
});

// The leading matchId also supports fetching all innings for one match.
inningsSchema.index({ matchId: 1, inningsNumber: 1 }, { unique: true });

export type InningsData = mongoose.InferSchemaType<typeof inningsSchema>;
export default mongoose.model('Innings', inningsSchema);
