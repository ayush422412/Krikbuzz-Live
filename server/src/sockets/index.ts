import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Socket as NetSocket } from 'node:net';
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
import { WebSocketServer, WebSocket } from 'ws';
import { URL } from 'node:url';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { historyQuery } from '../services/deliveryService.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { latestSequence, history } from '../repositories/deliveryRepository.ts';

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
interface NativeFeed {
  matchId: string;
  socket: WebSocket;
  cursor: number;
  target: number;
  ready: boolean;
  draining: boolean;
  pending: Map<number, CommittedBall>;
  receive: (ball: CommittedBall) => void;
}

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
    path: '/ws-io',
    maxHttpBufferSize: 8192,
    connectTimeout: 10000,
    serveClient: false,
    cors: { origin: origins },
    allowRequest({ headers, socket }, accept) {
      accept(null, (!headers.origin || origins.includes(headers.origin)) &&
        allowConnection(socket.remoteAddress ?? 'unknown'));
    },
  });
  // Keep Socket.IO available for app events on /ws-io and reserve /ws for the
  // contract’s plain JSON WebSocket.
  const native = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const nativeFeeds = new Map<string, Set<NativeFeed>>();
  function distribute(ball: CommittedBall) {
    for (const feed of nativeFeeds.get(ball.matchId) ?? []) feed.receive(ball);
  }
  bus.on('committed', distribute);
  bus.on('received', distribute);
  server.once('close', () => {
    bus.off('committed', distribute);
    bus.off('received', distribute);
  });
  const nativeConnections = attemptLimit(60, 60000);
  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    let url: URL;
    try { url = new URL(request.url ?? '/', 'http://localhost'); } catch { socket.destroy(); return; }
    if (url.pathname !== '/ws') return;
    const address = (socket as NetSocket).remoteAddress ?? 'unknown';
    const origin = request.headers.origin;
    if (!nativeConnections(address) || (origin && !origins.includes(origin))) { socket.destroy(); return; }
    native.handleUpgrade(request, socket, head, ws => native.emit('connection', ws, request, url));
  });
  native.on('connection', (ws: WebSocket, _request: IncomingMessage, url: URL) => {
    void (async () => {
      const matchParam = url.searchParams.get('matchId');
      const cursor = historyQuery.safeParse({ since: url.searchParams.get('since') ?? undefined });
      const id = matchIdentifier.safeParse(matchParam);
      if (!id.success || !cursor.success) { ws.close(4400, 'Invalid replay request'); return; }
      const match = await resolveMatchId(id.data);
      if (!match) { ws.close(4404, 'Match not found'); return; }
      const matchObjectId = match._id;
      const matchId = matchObjectId.toString();
      const feed: NativeFeed = {
        matchId, socket: ws, cursor: cursor.data.since, target: cursor.data.since,
        ready: false, draining: false, pending: new Map(), receive: () => undefined,
      };
      const feeds = nativeFeeds.get(matchId) ?? new Set<NativeFeed>();
      feeds.add(feed);
      nativeFeeds.set(matchId, feeds);
      const remove = () => {
        feeds.delete(feed);
        if (!feeds.size) nativeFeeds.delete(matchId);
      };
      ws.once('close', remove);

      function send(ball: { type: 'ball'; seq: number; matchId: string; delivery: unknown }) {
        if (ws.readyState !== WebSocket.OPEN) return false;
        if (ws.bufferedAmount > 1024 * 1024) { ws.close(1013, 'Client is too slow'); return false; }
        ws.send(JSON.stringify(ball));
        feed.cursor = ball.seq;
        feed.pending.delete(ball.seq);
        return true;
      }

      async function replayThrough(through: number) {
        while (feed.cursor < through && ws.readyState === WebSocket.OPEN) {
          const rows = await history(matchObjectId, feed.cursor).where('seq').lte(through).limit(128).lean();
          if (!rows.length) throw new Error('Incomplete ball history');
          for (const row of rows) {
            if (row.seq !== feed.cursor + 1) throw new Error('Invalid ball sequence');
            if (!send({ type: 'ball', seq: row.seq, matchId, delivery: row })) return;
          }
        }
      }

      async function drain() {
        if (feed.draining || !feed.ready) return;
        feed.draining = true;
        try {
          while (feed.cursor < feed.target && ws.readyState === WebSocket.OPEN) {
            const next = feed.pending.get(feed.cursor + 1);
            if (next) {
              if (!send({ type: 'ball', seq: next.seq, matchId, delivery: next.delivery })) return;
            } else {
              await replayThrough(feed.target);
            }
          }
        } catch {
          ws.close(1011, 'Replay failed');
        } finally {
          feed.draining = false;
        }
      }

      feed.receive = ball => {
        if (ball.seq <= feed.cursor || ws.readyState !== WebSocket.OPEN) return;
        feed.target = Math.max(feed.target, ball.seq);
        if (feed.pending.size < 256) feed.pending.set(ball.seq, ball);
        else if (!feed.pending.has(ball.seq)) { ws.close(1013, 'Client is too slow'); return; }
        void drain();
      };

      const latest = await latestSequence(matchObjectId);
      if (feed.cursor > latest) { ws.close(4400, 'Invalid replay cursor'); return; }
      await replayThrough(latest);
      feed.ready = true;
      await drain();
    })().catch(() => { if (ws.readyState === WebSocket.OPEN) ws.close(1011, 'Replay unavailable'); });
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
