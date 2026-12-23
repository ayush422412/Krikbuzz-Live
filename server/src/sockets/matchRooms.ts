import { z } from 'zod';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { currentUser } from '../services/authService.ts';
import { logger } from '../utils/logger.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import type { LiveSocket } from './index.ts';
import { joinFeed, matchRoom, removeFeed } from './matchFeed.ts';

const request = z.strictObject({ matchId: matchIdentifier });
type RoomRequest = z.infer<typeof request>;
type RoomResult =
  | { ok: true; matchId: string; joined: boolean }
  | { ok: false; error: 'INVALID_REQUEST' | 'MATCH_NOT_FOUND' | 'ROOM_UNAVAILABLE' };
type RoomHandler = (payload: RoomRequest, ack?: (result: RoomResult) => void) => void;

export interface MatchRoomEvents {
  'match:join': RoomHandler;
  'match:leave': RoomHandler;
}

async function updateMembership(socket: LiveSocket, payload: unknown, join: boolean): Promise<RoomResult> {
  const parsed = request.safeParse(payload);
  if (!parsed.success) return { ok: false, error: 'INVALID_REQUEST' };
  if (join) {
    const user = await currentUser(socket.data.user.id);
    if (!user || !['fan', 'admin'].includes(user.role) || socket.data.expiresAt <= Date.now()) {
      socket.disconnect(true);
      return { ok: false, error: 'ROOM_UNAVAILABLE' };
    }
    socket.data.user = { id: user.id, role: user.role };
  }
  const match = await resolveMatchId(parsed.data.matchId);
  if (!match) return { ok: false, error: 'MATCH_NOT_FOUND' };
  if (!socket.connected) return { ok: false, error: 'ROOM_UNAVAILABLE' };

  const matchId = match._id.toHexString();
  const room = matchRoom(matchId);
  if (socket.rooms.has(room) !== join) {
    if (join) {
      // Each socket also has a private room named after its ID.
      if (socket.rooms.size >= 9) return { ok: false, error: 'ROOM_UNAVAILABLE' };
      await joinFeed(socket, match._id);
    } else {
      removeFeed(socket, matchId);
      await socket.leave(room);
    }
  }
  return { ok: true, matchId, joined: join };
}

export function registerMatchRooms(socket: LiveSocket, initialMembership: Promise<void>) {
  // Preserve arrival order even when a public ID and ObjectId refer to the same match.
  let pending = initialMembership;
  let queued = 0;
  const handler = (join: boolean): RoomHandler => (payload, ack) => {
    if (++queued > 16) {
      socket.disconnect(true);
      return;
    }
    pending = pending.then(async () => {
      if (!socket.connected) return;
      const result = await updateMembership(socket, payload, join);
      if (typeof ack === 'function') ack(result);
    }).catch(() => {
      logger.warn({ socketId: socket.id }, 'Match room update failed');
      if (typeof ack === 'function') ack({ ok: false, error: 'ROOM_UNAVAILABLE' });
    }).finally(() => { queued--; });
  };
  socket.on('match:join', handler(true));
  socket.on('match:leave', handler(false));
}
