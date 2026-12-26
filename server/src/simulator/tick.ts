import Delivery from '../models/Delivery.ts';
import { redisClient } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import { deliveryTransaction } from '../services/deliveryTransaction.ts';
import { persistDelivery } from '../services/deliveryService.ts';
import { finishTick, scheduleMatch, type Lease } from './coordination.ts';
import { demoConfig, type DemoConfig } from './demoConfig.ts';
import { generateDelivery, lineup } from './generator.ts';
import { advanceInnings, currentInnings } from './matchState.ts';
import { liveDemo } from './demo.ts';

export async function runTick(job: Lease, config = demoConfig()) {
  // Redis guards one tick. MongoDB's transactional fence remains authoritative
  // during an outage, after a pause, or when an expired lease changes hands.
  if (!redisClient?.isReady) return scoreTick(job, config);
  const client = redisClient.withCommandOptions({ timeout: 500, rejectInFlight: true });
  const key = 'krikbuzz:tick:' + job._id;
  const token = job.owner + ':' + job.generation;
  if (!await client.set(key, token, { NX: true, PX: 2600 })) throw new Error('Simulation busy');
  const owned = "if redis.call('get',KEYS[1]) == ARGV[1] then return ";
  const options = { keys: [key], arguments: [token] };
  try {
    return await scoreTick(job, config, async () => {
      if (!await client.eval(owned + "redis.call('pexpire',KEYS[1],2600) end", options)) {
        throw new Error('Simulation lease lost');
      }
    });
  } finally {
    await client.eval(owned + "redis.call('del',KEYS[1]) end", options)
      .catch(() => logger.warn({ matchId: job._id }, 'Tick lock will expire'));
  }
}

function scoreTick(job: Lease, config: DemoConfig, renew?: () => Promise<void>) {
  return deliveryTransaction(String(job._id), async tx => {
    const { session } = tx;
    const match = await Match.findById(job._id).select('+lastDeliverySeq').session(session).lean();
    if (!match || match.status === 'COMPLETED') {
      await finishTick(job, session, true, false);
      return 'completed';
    }
    const innings = await currentInnings(match, session);
    let inningsEnded = innings.status === 'COMPLETED';
    let freeHit = false;
    if (!inningsEnded) {
      if (match.status === 'UPCOMING') {
        await Match.updateOne({ _id: match._id }, { status: 'LIVE' }, { session });
      }
      const last = match.lastDeliverySeq ??
        (await Delivery.findOne({ matchId: match._id }).select('seq').sort({ seq: -1 }).session(session))?.seq ?? 0;
      const sequence = last + 1;
      const input = generateDelivery({
        ...innings.toObject(), matchId: String(match._id), inningsId: innings.id,
        sequence, freeHit: job.freeHit,
      }, lineup(match));
      const receipt = await persistDelivery(input, `sim:${sequence}`, tx);
      if (receipt.seq !== sequence) throw new Error('Unexpected simulator sequence.');
      inningsEnded = Boolean(await Innings.exists({ _id: innings._id, status: 'COMPLETED' }).session(session));
      freeHit = match.format !== 'TEST' && !inningsEnded &&
        Boolean(input.extras?.noBalls || (job.freeHit && input.extras?.wides));
    }
    const completed = inningsEnded && await advanceInnings(match, innings.battingTeam, session);
    if (completed && match.publicId === 'demo') {
      const next = await liveDemo(session);
      await scheduleMatch(next, config, session, job.activeUntil);
    }
    await renew?.();
    await finishTick(job, session, completed, freeHit);
    return completed ? 'completed' : 'running';
  });
}
