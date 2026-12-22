import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import { deliveryTransaction } from '../services/deliveryTransaction.ts';
import { persistDelivery } from '../services/deliveryService.ts';
import { finishTick, type Lease } from './coordination.ts';
import { generateDelivery } from './generator.ts';
import { advanceInnings, currentInnings } from './matchState.ts';

export function runTick(job: Lease) {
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
      });
      const receipt = await persistDelivery(input, `sim:${sequence}`, tx);
      if (receipt.seq !== sequence) throw new Error('Unexpected simulator sequence.');
      inningsEnded = Boolean(await Innings.exists({ _id: innings._id, status: 'COMPLETED' }).session(session));
      freeHit = match.format !== 'TEST' && !inningsEnded &&
        Boolean(input.extras?.noBalls || (job.freeHit && input.extras?.wides));
    }
    const completed = inningsEnded && await advanceInnings(match, innings.battingTeam, session);
    await finishTick(job, session, completed, freeHit);
    return completed ? 'completed' : 'running';
  });
}
