import type { Socket } from 'node:net';
import type { ChatMessage } from '../services/chatService.ts';
import { logger } from '../utils/logger.ts';
import type { LiveServer } from './index.ts';
import { matchRoom } from './matchFeed.ts';

export interface ChatEvents {
  'chat:message': (message: ChatMessage) => void;
}

// Express can serve multiple HTTP listeners in a single process. Publish only
// through the listener that accepted the POST. Its adapter handles other nodes.
const servers = new WeakMap<Socket, LiveServer>();

export function registerChatBroadcast(io: LiveServer) {
  const remember = (socket: Socket) => servers.set(socket, io);
  io.httpServer.on('connection', remember);
  io.httpServer.once('close', () => io.httpServer.off('connection', remember));
}

export function broadcastMessage(socket: Socket, message: ChatMessage) {
  try {
    servers.get(socket)?.to(matchRoom(message.matchId)).emit('chat:message', message);
  } catch {
    // The insert already succeeded. A failed live send must not prompt another POST.
    logger.warn({ messageId: message.id }, 'Chat broadcast failed, message available in history');
  }
}
