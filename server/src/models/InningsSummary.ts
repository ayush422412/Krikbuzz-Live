import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  matchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Match', required: true },
  innings: { type: Number, required: true, min: 1, max: 4, validate: Number.isInteger },
  status: { type: String, enum: ['pending', 'completed', 'failed'], required: true, default: 'pending' },
  summary: { type: String, trim: true },
  highlights: { type: [String], default: undefined },
  nextCheck: { type: Date, default: Date.now },
}, { timestamps: true });

schema.index({ matchId: 1, innings: 1 }, { unique: true });
schema.index({ status: 1, nextCheck: 1 });
schema.pre('validate', function () {
  if (this.status !== 'completed') return;
  if (!this.summary) this.invalidate('summary', 'Missing summary');
  const lines = this.highlights?.map(line => line.trim()) ?? [];
  if (lines.length !== 3 || lines.includes('') || new Set(lines).size !== 3) {
    this.invalidate('highlights', 'Expected three distinct highlights');
  }
});

export default mongoose.model('InningsSummary', schema);
