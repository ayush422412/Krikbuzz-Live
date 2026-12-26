import { Types } from 'mongoose';
import type { LiveServer } from '../sockets/index.ts';
import { logger } from '../utils/logger.ts';
import { reportViewers } from './coordination.ts';

// Only authenticated, validated room membership reaches the adapter. Its sets
// already handle duplicate joins, separate tabs, explicit leaves and disconnects.
export function trackViewers(io: LiveServer, node: string, idleMs: number) {
  const adapter = io.of('/').adapter;
  const dirty = new Set<string>();
  const ignored = new Set<string>();
  const reported = new Set<string>();
  let pending: Promise<void> | undefined;
  let stopped = false;

  async function flush() {
    while (dirty.size && !stopped) {
      const rooms = [...dirty];
      dirty.clear();
      for (const room of rooms) {
        const count = adapter.rooms.get(room)?.size ?? 0;
        if (!count && !reported.has(room)) continue;
        const id = new Types.ObjectId(room.slice(6));
        const saved = await reportViewers(id, node, count, idleMs);
        if (count && saved) reported.add(room);
        else {
          reported.delete(room);
          if (count) ignored.add(room);
        }
      }
    }
  }
  function change(room: string) {
    if (stopped || !/^match:[a-f0-9]{24}$/.test(room)) return;
    if (ignored.has(room)) {
      if (!adapter.rooms.get(room)?.size) ignored.delete(room);
      return;
    }
    dirty.add(room);
    pending ??= Promise.resolve().then(flush)
      .catch(() => logger.warn('Demo viewer update deferred until next heartbeat'))
      .finally(() => { pending = undefined; });
  }
  function refresh() {
    for (const room of reported) change(room);
    for (const room of adapter.rooms.keys()) if (!reported.has(room)) change(room);
  }
  adapter.on('join-room', change);
  adapter.on('leave-room', change);
  const heartbeat = setInterval(refresh, 20000);
  return {
    refresh() {
      ignored.clear();
      refresh();
    },
    async stop() {
      stopped = true;
      clearInterval(heartbeat);
      adapter.off('join-room', change);
      adapter.off('leave-room', change);
      await pending;
      for (const room of reported) {
        await reportViewers(new Types.ObjectId(room.slice(6)), node, 0, idleMs)
          .catch(() => logger.warn('Demo presence will expire after shutdown'));
      }
    },
  };
}
