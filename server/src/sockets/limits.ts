import type { LiveSocket } from './index.ts';

// The map is local to one listener. Expire idle entries without a timer per IP.
export function attemptLimit(max: number, windowMs: number) {
  const buckets = new Map<string, { count: number; until: number }>();
  return (key: string) => {
    const now = Date.now();
    for (const [address, bucket] of buckets) {
      if (bucket.until > now) break;
      buckets.delete(address);
    }
    const bucket = buckets.get(key);
    if (bucket) return ++bucket.count <= max;
    if (buckets.size >= 10000) return false;
    buckets.set(key, { count: 1, until: now + windowMs });
    return true;
  };
}

export function protectSocket(socket: LiveSocket) {
  let expiry: NodeJS.Timeout | undefined;
  let stalled: NodeJS.Timeout | undefined;
  let queued = 0;
  const allowed = attemptLimit(30, 10000);

  function expire() {
    const remaining = socket.data.expiresAt - Date.now();
    if (remaining <= 0) socket.disconnect(true);
    else expiry = setTimeout(expire, Math.min(remaining, 2147483647)).unref();
  }

  socket.use(([event, ...args], next) => {
    if (!allowed(socket.id) || Date.now() >= socket.data.expiresAt) {
      socket.disconnect(true);
      return;
    }
    if (event !== 'match:join' && event !== 'match:leave') return;
    // Only a payload and the optional Socket.IO acknowledgement are supported.
    if ((args.length === 1 && typeof args[0] !== 'function') ||
        (args.length === 2 && typeof args[1] === 'function')) next();
  });

  // Limit the transport queue across all rooms, including replay and ACKs.
  function enqueue() {
    if (++queued > 256) {
      socket.conn.close(true);
      return;
    }
    stalled ??= setTimeout(() => socket.conn.close(true), 10000).unref();
  }
  function drained() {
    clearTimeout(stalled);
    stalled = undefined;
    queued = 0;
  }
  socket.conn.on('packetCreate', enqueue);
  socket.conn.on('drain', drained);
  socket.once('disconnect', () => {
    clearTimeout(expiry);
    drained();
    socket.conn.off('packetCreate', enqueue);
    socket.conn.off('drain', drained);
  });
  expire();
}
