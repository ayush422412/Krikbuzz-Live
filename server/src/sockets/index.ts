import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { origins } from '../config/origins.ts';
import { logger } from '../utils/logger.ts';
import { authenticateSocket, type SocketData } from './authenticate.ts';
import { registerMatchRooms, type MatchRoomEvents } from './matchRooms.ts';
import { registerBallBroadcast, type BallEvents } from './ballBroadcast.ts';
import { prepareReplay, type ReplayEvents } from './replay.ts';
import { startReplay } from './matchFeed.ts';
import { deliveryEvents, type CommittedBall } from '../services/deliveryTransaction.ts';

type ClientEvents = MatchRoomEvents;
type ServerEvents = BallEvents & ReplayEvents;
interface InterServerEvents {
  'match:committed': (ball: CommittedBall) => void;
}
export type LiveServer = Server<ClientEvents, ServerEvents, InterServerEvents, SocketData>;
export type LiveSocket = Socket<ClientEvents, ServerEvents, InterServerEvents, SocketData>;

function handleConnection(socket: LiveSocket) {
  registerMatchRooms(socket, startReplay(socket));
  const log = logger.child({ socketId: socket.id });
  log.info('Socket connected');
  socket.once('disconnect', reason => log.info({ reason }, 'Socket disconnected'));
}

export function attachSocketServer(server: HttpServer, bus = deliveryEvents): LiveServer {
  const io: LiveServer = new Server(server, {
    path: '/ws',
    serveClient: false,
    cors: { origin: origins },
    allowRequest({ headers }, accept) {
      accept(null, !headers.origin || origins.includes(headers.origin));
    },
  });
  io.use(authenticateSocket);
  io.use(prepareReplay);
  registerBallBroadcast(io, bus);
  io.on('connection', handleConnection);
  return io;
}
