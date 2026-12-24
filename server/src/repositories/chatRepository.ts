import { Types } from 'mongoose';
import Chat from '../models/Chat.ts';

export function insert(matchId: Types.ObjectId, userId: string, text: string) {
  return Chat.create({ matchId, userId, text });
}

export function history(matchId: Types.ObjectId, limit: number, before?: string) {
  const [time, id] = before?.split(':') ?? [];
  const date = new Date(Number(time));
  const filter = before ? { $or: [
    { createdAt: { $lt: date } },
    { createdAt: date, _id: { $lt: new Types.ObjectId(id) } },
  ] } : {};
  return Chat.find({ matchId, ...filter }).sort({ createdAt: -1, _id: -1 }).limit(limit + 1)
    .populate<{ userId: { name: string } | null }>('userId', 'name -_id').lean();
}
