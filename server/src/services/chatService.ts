import type { Types } from 'mongoose';
import * as chat from '../repositories/chatRepository.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { chatInput, chatQuery } from '../validators/chatValidator.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';

function publicMessage(row: { _id: Types.ObjectId; matchId: Types.ObjectId; text: string; createdAt: Date }, name: string) {
  return {
    id: row._id.toString(), matchId: row.matchId.toString(), text: row.text,
    createdAt: row.createdAt.toISOString(), sender: { name },
  };
}

export type ChatMessage = ReturnType<typeof publicMessage>;

export async function sendMessage(id: string, sender: { id: string; name: string }, body: unknown) {
  const { text } = chatInput.parse(body);
  const match = await resolveMatchId(matchIdentifier.parse(id));
  if (!match) return null;
  const saved = await chat.insert(match._id, sender.id, text);
  return publicMessage(saved, sender.name);
}

export async function chatHistory(id: string, query: unknown) {
  const { limit, before } = chatQuery.parse(query);
  const match = await resolveMatchId(matchIdentifier.parse(id));
  if (!match) return null;
  const rows = await chat.history(match._id, limit, before);
  const more = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  return {
    messages: page.map(row => publicMessage(row, row.userId?.name ?? 'Deleted user')),
    nextCursor: more ? page[0].createdAt.getTime() + ':' + page[0]._id : null,
  };
}
