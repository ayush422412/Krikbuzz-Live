import type { LiveServer } from '../sockets/index.ts';
import type { BallBus, CommittedBall } from './deliveryTransaction.ts';

export function publishBalls(io: LiveServer, bus: BallBus) {
  // The adapter excludes the originating server. Every server delivers through
  // its local room feeds so an ordinary room emit cannot bypass replay.
  function publish(ball: CommittedBall) {
    io.serverSideEmit('match:committed', ball);
  }
  bus.on('committed', publish);
  return () => bus.off('committed', publish);
}
