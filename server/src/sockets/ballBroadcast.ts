import { Types } from 'mongoose';
import { latestSequence } from '../repositories/deliveryRepository.ts';
import type { BallBus, CommittedBall } from '../services/deliveryTransaction.ts';
import { logger } from '../utils/logger.ts';
import type { LiveServer } from './index.ts';
import { feedFor, matchRoom } from './matchFeed.ts';

export interface BallEvents {
  ball: (payload: CommittedBall) => void;
}

export function registerBallBroadcast(io: LiveServer, bus: BallBus) {
  const rooms = io.sockets.adapter.rooms;
  function notify(id: string, seq: number, ball?: CommittedBall) {
    const members = rooms.get(matchRoom(id));
    if (!members) return;
    for (const member of members) {
      const socket = io.sockets.sockets.get(member);
      if (socket) feedFor(socket, id)?.receive(seq, ball);
    }
  }

  function broadcast(ball: CommittedBall) {
    notify(ball.matchId, ball.seq, ball);
  }

  const checking = new Set<string>();
  function resync() {
    for (const room of rooms.keys()) {
      if (!room.startsWith('match:') || checking.has(room)) continue;
      const id = room.slice(6);
      checking.add(room);
      void latestSequence(new Types.ObjectId(id)).then(seq => notify(id, seq))
        .catch(() => logger.warn({ matchId: id }, 'Ball sequence check failed'))
        .finally(() => checking.delete(room));
    }
  }
  bus.on('committed', broadcast);
  bus.on('received', broadcast);
  bus.on('resync', resync);
  io.httpServer.once('close', () => {
    bus.off('committed', broadcast);
    bus.off('received', broadcast);
    bus.off('resync', resync);
  });
}
