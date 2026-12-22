import { authenticateBearer, type publicUser } from '../services/authService.ts';
import { logger } from '../utils/logger.ts';
import type { LiveSocket } from './index.ts';
import type { ReplayRequest } from './replay.ts';

export interface SocketData {
  replay?: ReplayRequest;
  user: Pick<ReturnType<typeof publicUser>, 'id' | 'role'>;
}

function credentials({ handshake }: LiveSocket) {
  const header = handshake.headers.authorization;
  const token: unknown = handshake.auth?.token;
  if (token === undefined) return header;
  // Browser clients can send the JWT in auth.token instead of an upgrade header.
  if (header !== undefined || typeof token !== 'string' || token !== token.trim()) return undefined;
  return /^Bearer /i.test(token) ? token : 'Bearer ' + token;
}

export async function authenticateSocket(socket: LiveSocket, next: (error?: Error) => void) {
  try {
    const user = await authenticateBearer(credentials(socket));
    if (!user || (user.role !== 'fan' && user.role !== 'admin')) {
      return next(new Error('Unauthorized'));
    }
    socket.data.user = { id: user.id, role: user.role };
  } catch {
    logger.warn('Socket authentication unavailable');
    return next(new Error('Authentication unavailable'));
  }
  next();
}
