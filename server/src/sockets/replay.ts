import type { Types } from 'mongoose';
import { history, latestSequence, replayScore } from '../repositories/deliveryRepository.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { historyQuery } from '../services/deliveryService.ts';
import { ballPayload } from '../services/deliveryTransaction.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { logger } from '../utils/logger.ts';
import type { LiveSocket } from './index.ts';
import { matchRoom } from './matchRooms.ts';

export interface ReplayRequest {
  matchId: Types.ObjectId;
  since: number;
  through: number;
}

export interface ReplayEvents {
  'replay:complete': (result: { matchId: string; seq: number }) => void;
}

export async function prepareReplay(socket: LiveSocket, next: (error?: Error) => void) {
  // Engine.IO normalizes duplicate keys. Check the original query for ambiguity.
  const query = new URLSearchParams(socket.handshake.url.split('?').slice(1).join('?'));
  if (!query.has('matchId') && !query.has('since')) return next();
  if (query.getAll('matchId').length !== 1 || query.getAll('since').length > 1) {
    return next(new Error('Invalid replay request'));
  }
  const matchId = query.get('matchId');
  const since = query.get('since') ?? undefined;
  const id = matchIdentifier.safeParse(matchId);
  const cursor = historyQuery.safeParse({ since });
  if (!id.success || !cursor.success) return next(new Error('Invalid replay request'));
  try {
    const match = await resolveMatchId(id.data);
    if (!match) return next(new Error('Match not found'));
    const through = await latestSequence(match._id);
    if (cursor.data.since > through) return next(new Error('Invalid replay request'));
    socket.data.replay = { matchId: match._id, since: cursor.data.since, through };
  } catch {
    return next(new Error('Replay unavailable'));
  }
  next();
}

// Wait for the last packet of a page to leave Engine.IO's write buffer before
// fetching another page. A disconnected client must also release the wait.
function pageDrain(socket: LiveSocket) {
  return new Promise<void>(resolve => {
    function done() {
      socket.conn.off('drain', done);
      socket.off('disconnect', done);
      resolve();
    }
    socket.conn.once('drain', done);
    socket.once('disconnect', done);
  });
}

export async function replayHistory(socket: LiveSocket) {
  const request = socket.data.replay;
  if (!request) return;
  const { matchId, since, through } = request;
  let cursor = since;
  let inningsId: string | undefined;
  let score: Awaited<ReturnType<typeof replayScore>> | undefined;
  try {
    while (socket.connected && cursor < through) {
      const page = await history(matchId, cursor).where('seq').lte(through).limit(128);
      if (!page.length) throw new Error('Incomplete match history');
      for (const row of page) {
        if (!socket.connected) return;
        if (!Number.isSafeInteger(row.seq) || row.seq <= cursor) throw new Error('Invalid sequence');
        if (!score || inningsId !== row.inningsId.toString()) {
          score = await replayScore(matchId, row.inningsId, inningsId ? 0 : since);
          inningsId = row.inningsId.toString();
          if (!socket.connected) return;
        }
        score.totalRuns += row.totalRuns;
        score.totalWickets += Number(row.wicket);
        score.legalBalls += Number(row.isLegalDelivery);
        const drained = row === page.at(-1) ? pageDrain(socket) : undefined;
        socket.emit('ball', ballPayload(row, {
          ...score, status: row.seq === score.finalSeq ? 'COMPLETED' : 'IN_PROGRESS',
        }));
        cursor = row.seq;
        if (drained) await drained;
      }
    }
    if (!socket.connected) return;
    // Bounded history only. Commits between the cutoff and join are not buffered.
    await socket.join(matchRoom(matchId.toString()));
    socket.emit('replay:complete', { matchId: matchId.toString(), seq: cursor });
  } catch {
    logger.warn({ matchId, cursor }, 'Ball replay interrupted');
    socket.disconnect(true);
  }
}
