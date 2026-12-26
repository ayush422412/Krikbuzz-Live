import { Queue, Worker } from 'bullmq';
import mongoose from 'mongoose';
import { sendNotification, type PushSubscription as Device, type RequestOptions } from 'web-push';
import { createRedisClient } from '../config/redis.ts';
import { endpoint, vapid } from '../config/push.ts';
import Delivery from '../models/Delivery.ts';
import Match from '../models/Match.ts';
import PushSubscription from '../models/PushSubscription.ts';
import User from '../models/User.ts';
import WicketAlert from '../models/WicketAlert.ts';
import { logger } from '../utils/logger.ts';
import { deliveryEvents, type CommittedBall } from './deliveryTransaction.ts';

type Send = (device: Device, payload: string, options: RequestOptions) => Promise<unknown>;

async function distribute(id: string, keys: NonNullable<ReturnType<typeof vapid>>, send: Send, stopping: () => boolean) {
  const alert = await WicketAlert.findOne({ _id: id, expires: { $gt: new Date() } }).lean();
  if (!alert) return;
  const { matchId, seq } = alert;
  const ball = await Delivery.findOne({ matchId, seq, wicket: true }).select('timestamp dismissedPlayer').lean();
  const match = await Match.findById(matchId).select('publicId teamA.code teamB.code').lean();
  if (!ball?.dismissedPlayer || !match) return;
  const payload = JSON.stringify({
    title: 'Wicket!',
    body: match.teamA.code + ' vs ' + match.teamB.code + ': ' + ball.dismissedPlayer + ' dismissed — ' + alert.score,
    data: { matchId: match.publicId || String(matchId), seq },
  });
  const eligible = { matches: { $elemMatch: { matchId, since: { $lte: ball.timestamp }, claimed: { $ne: seq } } } };
  let retry = false;
  const audience = PushSubscription.find(eligible).select('userId').lean().cursor();
  for await (const viewer of audience) {
    if (stopping()) throw new Error('Shutting down');
    if (Date.now() >= alert.expires.getTime()) break;
    if (!await User.exists({ _id: viewer.userId, role: 'fan' })) continue;
    // Claim per device immediately before sending. Retry only a confirmed rejection:
    // a timeout or process crash may mean the provider already accepted the push.
    const device = await PushSubscription.findOneAndUpdate({ _id: viewer._id, ...eligible },
      { $addToSet: { 'matches.$.claimed': seq } }, { writeConcern: { w: 'majority' } })
      .select('+endpoint +auth +p256dh').lean();
    if (!device || !endpoint.safeParse(device.endpoint).success) continue;
    try {
      await send({
        endpoint: device.endpoint, keys: { auth: device.auth, p256dh: device.p256dh },
      }, payload, { vapidDetails: keys, TTL: 60, timeout: 5000 });
    } catch (error) {
      const status = error && typeof error === 'object' && 'statusCode' in error ? Number(error.statusCode) : 0;
      if (status === 404 || status === 410) {
        await PushSubscription.deleteOne({ _id: device._id, auth: device.auth });
      } else if (status === 429 || status >= 500) {
        await PushSubscription.updateOne({ _id: device._id, 'matches.matchId': matchId },
          { $pull: { 'matches.$.claimed': seq } });
        retry = true;
      } else logger.warn('Push delivery unconfirmed');
    }
  }
  if (retry) throw new Error('Temporary push rejection');
}

export async function startWicketPush(send: Send = sendNotification) {
  const keys = vapid();
  if (!keys) {
    logger.warn('Wicket alerts disabled. Check Redis and VAPID configuration.');
    return;
  }
  const name = 'wickets-' + mongoose.connection.name;
  const connection = createRedisClient('krikbuzz-wickets');
  await connection.connect();
  const queue = new Queue<{ id: string }>(name, { connection, defaultJobOptions: {
    attempts: 3, backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 600 }, removeOnFail: { age: 600 },
  } });
  let stopping = false;
  const worker = new Worker<{ id: string }>(name, async job => {
    try {
      await distribute(job.data.id, keys, send, () => stopping);
      await WicketAlert.deleteOne({ _id: job.data.id });
    } catch {
      throw new Error('Wicket alert processing failed');
    }
  }, { connection, concurrency: 2 });
  worker.on('error', () => logger.warn('Wicket worker interrupted'));
  worker.on('failed', job => logger.warn({ attempt: job?.attemptsMade }, 'Wicket alert attempt failed'));
  queue.on('error', () => logger.warn('Wicket queue interrupted'));

  let active: Promise<void> | undefined;
  async function reconcile() {
    for (let i = 0; i < 20 && !stopping; i++) {
      const row = await WicketAlert.findOneAndUpdate({
        nextCheck: { $lte: new Date() }, expires: { $gt: new Date() },
      }, { nextCheck: new Date(Date.now() + 30000) }, { sort: { nextCheck: 1 } }).lean();
      if (!row) return;
      const jobId = String(row.matchId) + '-' + row.seq;
      await queue.add('wicket', { id: String(row._id) }, { jobId });
    }
  }
  function wake(ball?: CommittedBall) {
    if (stopping || active || !connection.isReady || (ball && !ball.delivery.wicket)) return;
    active = reconcile().catch(() => logger.warn('Wicket enqueue deferred'))
      .finally(() => { active = undefined; });
  }
  deliveryEvents.on('committed', wake);
  const timer = setInterval(wake, 30000);
  wake();
  return {
    async stop() {
      stopping = true;
      deliveryEvents.off('committed', wake);
      clearInterval(timer);
      await active;
      await worker.close();
      await queue.close();
      if (connection.isOpen) connection.destroy();
    },
  };
}
