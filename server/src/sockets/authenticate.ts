import { bearerSession, type publicUser } from '../services/authService.ts';
import { logger } from '../utils/logger.ts';
import type { LiveSocket } from './index.ts';
import type { ReplayRequest } from './replay.ts';

export interface SocketData {
  expiresAt: number;
  replay?: ReplayRequest;
  user: Pick<ReturnType<typeof publicUser>, 'id' | 'role'>;
}

function credentials({ handshake }: LiveSocket) {
  const header = handshake.headers.authorization;
  const token: unknown = handshake.auth?.token;
  if (token === undefined) return header && header.length <= 4096 ? header : undefined;
  // Browser clients can send the JWT in auth.token instead of an upgrade header.
  if (header !== undefined || typeof token !== 'string' || token.length > 4096 || token !== token.trim()) return undefined;
  return /^Bearer /i.test(token) ? token : 'Bearer ' + token;
}

export async function authenticateSocket(socket: LiveSocket, next: (error?: Error) => void) {
  try {
    const session = await bearerSession(credentials(socket));
    if (!session || session.expiresAt <= Date.now() ||
        (session.user.role !== 'fan' && session.user.role !== 'admin')) {
      return next(new Error('Unauthorized'));
    }
    const { user, expiresAt } = session;
    socket.data.expiresAt = expiresAt;
    socket.data.user = { id: user.id, role: user.role };
    // Adapter room queries can serialize the handshake to other servers.
    socket.handshake.auth = {};
    socket.handshake.headers = {};
  } catch {
    logger.warn('Socket authentication unavailable');
    return next(new Error('Authentication unavailable'));
  }
  next();
}
