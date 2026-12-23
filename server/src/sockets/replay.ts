import type { Types } from 'mongoose';
import { history, latestSequence, replayScore } from '../repositories/deliveryRepository.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { historyQuery } from '../services/deliveryService.ts';
import { ballPayload, type CommittedBall } from '../services/deliveryTransaction.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import type { LiveSocket } from './index.ts';

export interface ReplayRequest {
  matchId: Types.ObjectId;
  since: number;
}

export interface ReplayEvents {
  'replay:complete': (result: { matchId: string; seq: number }) => void;
}

export async function prepareReplay(socket: LiveSocket, next: (error?: Error) => void) {
  // Engine.IO normalizes duplicate keys. Check the original query for ambiguity.
  const query = new URLSearchParams(socket.handshake.url.split('?').slice(1).join('?'));
  socket.handshake.query = {};
  socket.handshake.url = '/ws';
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
    if (cursor.data.since && cursor.data.since > await latestSequence(match._id)) {
      return next(new Error('Invalid replay request'));
    }
    // The token may have expired during the database lookups.
    if (socket.data.expiresAt <= Date.now()) return next(new Error('Unauthorized'));
    socket.data.replay = { matchId: match._id, since: cursor.data.since };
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

export async function replayHistory(
  socket: LiveSocket, { matchId, since }: ReplayRequest, through: number,
  send: (ball: CommittedBall) => void, active: () => boolean,
) {
  let cursor = since;
  let inningsId: string | undefined;
  let score: Awaited<ReturnType<typeof replayScore>> | undefined;
  while (active() && cursor < through) {
    const page = await history(matchId, cursor).where('seq').lte(through).limit(128).maxTimeMS(5000);
    if (!page.length) throw new Error('Incomplete match history');
    for (const row of page) {
      if (!active()) return;
      if (!Number.isSafeInteger(row.seq) || row.seq !== cursor + 1) throw new Error('Invalid sequence');
      if (!score || inningsId !== row.inningsId.toString()) {
        score = await replayScore(matchId, row.inningsId, inningsId ? 0 : since);
        inningsId = row.inningsId.toString();
        if (!active()) return;
      }
      score.totalRuns += row.totalRuns;
      score.totalWickets += Number(row.wicket);
      score.legalBalls += Number(row.isLegalDelivery);
      const drained = row === page.at(-1) ? pageDrain(socket) : undefined;
      send(ballPayload(row, {
        ...score, status: row.seq === score.finalSeq ? 'COMPLETED' : 'IN_PROGRESS',
      }));
      cursor = row.seq;
      if (drained) await drained;
    }
  }
}
