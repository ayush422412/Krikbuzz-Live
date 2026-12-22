import { deliveryEvents, type CommittedBall } from '../services/deliveryTransaction.ts';
import type { LiveServer } from './index.ts';
import { matchRoom } from './matchRooms.ts';

export interface BallEvents {
  ball: (payload: CommittedBall) => void;
}

export function registerBallBroadcast(io: LiveServer) {
  const latest = new Map<string, number>();
  function broadcast(ball: CommittedBall) {
    const room = matchRoom(ball.matchId);
    if (!io.sockets.adapter.rooms.has(room) || ball.seq <= (latest.get(room) ?? 0)) return;
    latest.set(room, ball.seq);
    io.to(room).emit('ball', ball);
  }
  io.sockets.adapter.on('delete-room', (room: string) => latest.delete(room));
  deliveryEvents.on('committed', broadcast);
  io.httpServer.once('close', () => deliveryEvents.off('committed', broadcast));
}
