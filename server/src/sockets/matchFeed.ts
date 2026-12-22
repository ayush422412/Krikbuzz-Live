import type { Types } from 'mongoose';
import { latestSequence } from '../repositories/deliveryRepository.ts';
import type { CommittedBall } from '../services/deliveryTransaction.ts';
import { logger } from '../utils/logger.ts';
import type { LiveSocket } from './index.ts';
import { replayHistory } from './replay.ts';

export const matchRoom = (id: string) => 'match:' + id;
const feeds = new WeakMap<LiveSocket, Map<string, Feed>>();

interface Feed {
  receive: (seq: number, ball?: CommittedBall) => void;
}

export function feedFor(socket: LiveSocket, id: string) {
  return feeds.get(socket)?.get(id);
}

export function removeFeed(socket: LiveSocket, id: string) {
  feeds.get(socket)?.delete(id);
}

export async function joinFeed(socket: LiveSocket, matchId: Types.ObjectId, since?: number) {
  const id = matchId.toString();
  let cursor = since ?? await latestSequence(matchId);
  if (!socket.connected) return;
  let target = cursor;
  let busy = true;
  const buffer = new Map<number, CommittedBall>();
  const feed = { receive };
  const active = () => socket.connected && feedFor(socket, id) === feed;

  function send(ball: CommittedBall) {
    cursor = ball.seq;
    buffer.delete(cursor);
    socket.emit('ball', ball);
  }

  function receive(seq: number, ball?: CommittedBall) {
    if (seq <= cursor) return;
    target = Math.max(target, seq);
    // Overflow needs only a high-water mark. Missing packets come from MongoDB.
    if (ball && buffer.size < 128) buffer.set(seq, ball);
    if (!busy) void drain();
  }

  async function drain() {
    busy = true;
    try {
      while (active() && cursor < target) {
        const next = buffer.get(cursor + 1);
        if (next) send(next);
        else await replayHistory(socket, { matchId, since: cursor }, target, send, active);
      }
    } catch {
      fail();
    } finally {
      busy = false;
    }
  }

  function fail() {
    if (!active()) return;
    logger.warn({ matchId: id, cursor }, 'Ball synchronization interrupted');
    buffer.clear();
    socket.disconnect(true);
  }

  if (!feeds.has(socket)) {
    feeds.set(socket, new Map());
    socket.once('disconnect', () => feeds.delete(socket));
  }
  feeds.get(socket)!.set(id, feed);
  try {
    await socket.join(matchRoom(id));
    if (!active()) return;
    // Membership is active before the watermark read. From now on every arrival
    // either raises target while busy or starts the same ordered drain.
    const through = await latestSequence(matchId);
    await replayHistory(socket, { matchId, since: cursor }, through, send, active);
    if (!active()) return;
    // Catch persisted arrivals even if a publisher went offline during replay.
    if (since !== undefined) receive(await latestSequence(matchId));
    await drain();
    if (active() && since !== undefined) socket.emit('replay:complete', { matchId: id, seq: cursor });
  } catch {
    fail();
  }
}

export async function startReplay(socket: LiveSocket) {
  const request = socket.data.replay;
  if (request) await joinFeed(socket, request.matchId, request.since);
}
