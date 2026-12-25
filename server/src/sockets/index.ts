import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { origins } from '../config/origins.ts';
import { logger } from '../utils/logger.ts';
import { authenticateSocket, type SocketData } from './authenticate.ts';
import { registerMatchRooms, type MatchRoomEvents } from './matchRooms.ts';
import { registerBallBroadcast, type BallEvents } from './ballBroadcast.ts';
import { registerChatBroadcast, type ChatEvents } from './chatBroadcast.ts';
import type { publicCommentary } from '../services/commentaryService.ts';
import { prepareReplay, type ReplayEvents } from './replay.ts';
import { startReplay } from './matchFeed.ts';
import { attemptLimit, protectSocket } from './limits.ts';
import { deliveryEvents, type CommittedBall } from '../services/deliveryTransaction.ts';

type ClientEvents = MatchRoomEvents;
type ServerEvents = BallEvents & ReplayEvents & ChatEvents & {
  'innings:summary': (event: { matchId: string; innings: number; status: 'completed' }) => void;
  'commentary:update': (event: ReturnType<typeof publicCommentary>) => void;
};
interface InterServerEvents {
  'match:committed': (ball: CommittedBall) => void;
}
export type LiveServer = Server<ClientEvents, ServerEvents, InterServerEvents, SocketData>;
export type LiveSocket = Socket<ClientEvents, ServerEvents, InterServerEvents, SocketData>;

function handleConnection(socket: LiveSocket) {
  protectSocket(socket);
  if (!socket.connected) return;
  registerMatchRooms(socket, startReplay(socket));
  const log = logger.child({ socketId: socket.id });
  log.info('Socket connected');
  socket.once('disconnect', reason => log.info({ reason }, 'Socket disconnected'));
}

export function attachSocketServer(server: HttpServer, bus = deliveryEvents): LiveServer {
  const allowConnection = attemptLimit(60, 60000);
  const allowHandshake = attemptLimit(60, 60000);
  const io: LiveServer = new Server(server, {
    path: '/ws',
    maxHttpBufferSize: 8192,
    connectTimeout: 10000,
    serveClient: false,
    cors: { origin: origins },
    allowRequest({ headers, socket }, accept) {
      accept(null, (!headers.origin || origins.includes(headers.origin)) &&
        allowConnection(socket.remoteAddress ?? 'unknown'));
    },
  });
  io.use((socket, next) => {
    if (!allowHandshake(socket.handshake.address)) return next(new Error('Too many attempts'));
    return authenticateSocket(socket, next);
  });
  io.use(prepareReplay);
  registerBallBroadcast(io, bus);
  registerChatBroadcast(io);
  io.on('connection', handleConnection);
  return io;
}
