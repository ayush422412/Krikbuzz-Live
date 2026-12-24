import mongoose, { Schema } from 'mongoose';
import Match from './Match.ts';
import User from './User.ts';

export const maxChatLength = 500;

export function cleanText(text: string) {
  return text.normalize('NFC').replace(/[\p{Cc}\u200B\u202A-\u202E\u2066-\u2069]/gu, ' ').trim();
}

const chatSchema = new Schema({
  matchId: { type: Schema.Types.ObjectId, ref: Match.modelName, required: true },
  userId: { type: Schema.Types.ObjectId, ref: User.modelName, required: true },
  text: {
    type: String, required: true, maxlength: maxChatLength,
    set: (value: unknown) => typeof value === 'string' ? cleanText(value) : value,
    validate: /[^\s\p{Cf}]/u,
  },
}, { timestamps: true });

chatSchema.index({ matchId: 1, createdAt: -1, _id: -1 });
export default mongoose.model('Chat', chatSchema);
