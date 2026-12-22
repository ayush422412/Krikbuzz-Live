import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const logoUrl = z.httpUrl();

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9]{2,8}$/ },
  logoUrl: {
    type: String,
    trim: true,
    validate: {
      validator: (value: string) => logoUrl.safeParse(value).success,
      message: 'Enter a valid HTTP or HTTPS logo URL.',
    },
  },
}, { _id: false });

const matchSchema = new mongoose.Schema({
  lastDeliverySeq: { type: Number, select: false, min: 0, validate: Number.isSafeInteger },
  publicId: { type: String, default: () => randomUUID(), immutable: true, trim: true },
  title: { type: String, required: true, trim: true },
  format: { type: String, required: true, enum: ['T20', 'ODI', 'TEST'] },
  status: {
    type: String, required: true, enum: ['UPCOMING', 'LIVE', 'COMPLETED'], default: 'UPCOMING',
  },
  teamA: { type: teamSchema, required: true },
  teamB: { type: teamSchema, required: true },
  venue: { type: String, required: true, trim: true },
  startTime: { type: Date, required: true },
  currentInnings: {
    type: Number, required: true, default: 1, min: 1, max: 4, validate: Number.isInteger,
  },
}, { timestamps: true });

matchSchema.pre('validate', function () {
  if (this.teamA?.code && this.teamA.code === this.teamB?.code) {
    this.invalidate('teamB.code', 'Team codes must be different.');
  }
});

// Older matches may only have a MongoDB ID.
matchSchema.index({ publicId: 1 }, { unique: true, sparse: true });
matchSchema.index({ status: 1, startTime: 1, _id: 1 });
matchSchema.index({ startTime: 1, _id: 1 });

export type MatchData = mongoose.InferSchemaType<typeof matchSchema>;
export default mongoose.model('Match', matchSchema);
