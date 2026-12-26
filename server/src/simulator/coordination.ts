import mongoose, { type ClientSession, type Types } from 'mongoose';
import { EventEmitter } from 'node:events';
import type { DemoConfig } from './demoConfig.ts';

export const scheduler = new EventEmitter<{ wake: [] }>();

export const deliveryIntervalMs = 1800;
const leaseMs = 2600;

// Each match has one durable work item, keyed by its unique MongoDB ID.
interface Job {
  demo?: boolean;
  intervalMs?: number;
  activeUntil?: Date;
  viewers?: { node: string; count: number; expires: Date }[];
  state?: 'paused' | 'stopped' | 'error' | 'running';
  _id: Types.ObjectId;
  owner: string | null;
  generation: number;
  dueAt: Date;
  leaseUntil: Date;
  freeHit: boolean;
}

function jobs() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Simulator database unavailable.');
  return db.collection<Job>('match_simulations');
}

export async function scheduleMatch(matchId: Types.ObjectId, demo?: DemoConfig, session?: ClientSession, carryUntil?: Date) {
  const result = await jobs().updateOne({ _id: matchId }, {
    ...(demo && {
      $set: { demo: true, intervalMs: demo.intervalMs },
      ...(demo.always && { $unset: { activeUntil: '' as const } }),
    }),
    $setOnInsert: {
      ...(demo && !demo.always && { activeUntil: carryUntil ?? new Date(0) }),
      owner: null, generation: 0, dueAt: new Date(0), leaseUntil: new Date(0), freeHit: false,
    },
  }, { upsert: true, ...(session ? { session } : { writeConcern: { w: 'majority' as const } }) });
  if (demo && !demo.always && !result.upsertedCount) {
    // Upgrade old jobs and handle a restart after leaving always-running mode.
    await jobs().updateOne({ _id: matchId, activeUntil: { $exists: false } },
      { $set: { activeUntil: new Date(0) } }, { session });
  }
  if (!session && result.upsertedCount) scheduler.emit('wake');
  return result.upsertedCount === 1;
}

// Socket.IO owns local membership. Store one expiring count per process, never user data.
export async function reportViewers(_id: Types.ObjectId, node: string, count: number, idleMs: number) {
  const result = await jobs().updateOne({ _id, demo: true, activeUntil: { $exists: true },
    ...(!count && { 'viewers.node': node }) }, [
    { $set: { viewers: { $concatArrays: [
      { $filter: { input: { $ifNull: ['$viewers', []] }, as: 'v', cond: {
        $and: [{ $ne: ['$$v.node', node] }, { $gt: ['$$v.expires', '$$NOW'] }],
      } } },
      count ? [{ node, count, expires: { $add: ['$$NOW', 60000] } }] : [],
    ] } } },
    { $set: { activeUntil: { $add: [{ $ifNull: [{ $max: '$viewers.expires' }, '$$NOW'] }, idleMs] } } },
  ], { writeConcern: { w: 'majority' } });
  if (count && result.matchedCount) scheduler.emit('wake');
  return result.matchedCount;
}

// A missing deadline means an ordinary game or explicitly continuous Demo.
const awake = { $or: [
  { $eq: [{ $type: '$activeUntil' }, 'missing'] },
  { $gt: ['$activeUntil', '$$NOW'] },
] };

export async function nextDelay(owner: string) {
  const [next] = await jobs().aggregate<{ wait: number }>([
    { $match: { state: { $nin: ['paused', 'stopped'] }, $expr: awake } },
    { $project: { wait: { $subtract: [{ $cond: [
      { $eq: ['$owner', owner] }, '$dueAt', { $max: ['$dueAt', '$leaseUntil'] },
    ] }, '$$NOW'] } } },
    { $sort: { wait: 1 } }, { $limit: 1 },
  ]).toArray();
  return next ? Math.max(5, Math.min(next.wait, 5000)) : 10000;
}

export async function claimDueMatch(matchId: Types.ObjectId | undefined, owner: string) {
  // Use the database clock so hosts with different clocks cannot steal a lease.
  return jobs().findOneAndUpdate({
    ...(matchId && { _id: matchId }),
    state: { $nin: ['paused', 'stopped'] },
    $expr: { $and: [awake, { $lte: ['$dueAt', '$$NOW'] }] },
    $or: [{ owner }, { $expr: { $lte: ['$leaseUntil', '$$NOW'] } }],
  }, [{
    $set: {
      owner, leaseUntil: { $add: ['$$NOW', leaseMs] },
      generation: { $add: ['$generation', 1] },
    },
  }], { sort: { dueAt: 1 }, returnDocument: 'after', writeConcern: { w: 'majority' } });
}

export type Lease = NonNullable<Awaited<ReturnType<typeof claimDueMatch>>>;

function fence(job: Lease) {
  return {
    _id: job._id, owner: job.owner, generation: job.generation,
    $expr: { $and: [awake, { $gt: ['$leaseUntil', '$$NOW'] }] },
  };
}

// This must be the final write in the scoring transaction. A lost lease aborts
// the entire tick, even if another owner has already started processing it.
export async function finishTick(job: Lease, session: ClientSession, completed: boolean, freeHit: boolean) {
  if (completed) {
    const result = await jobs().deleteOne(fence(job), { session });
    if (result.deletedCount === 1) return;
  } else {
    const interval = { $ifNull: ['$intervalMs', deliveryIntervalMs] };
    const result = await jobs().updateOne(fence(job), [{
      $set: {
        state: 'running',
        // Keep the normal cadence anchored to the previous scheduled tick.
        // After a long outage, start a fresh interval without a catch-up burst.
        dueAt: { $cond: [
          { $gt: ['$dueAt', { $subtract: ['$$NOW', interval] }] },
          { $max: [{ $add: ['$dueAt', interval] }, { $add: ['$$NOW', 500] }] },
          { $add: ['$$NOW', interval] },
        ] },
        leaseUntil: { $add: ['$$NOW', { $max: [leaseMs, { $ifNull: ['$intervalMs', 0] }] }] },
        generation: { $add: ['$generation', 1] },
        freeHit,
      },
    }], { session });
    if (result.matchedCount === 1) return;
  }
  throw new Error('Simulation lease lost.');
}

export async function deferTick(job: Lease) {
  await jobs().updateOne(fence(job), [{ $set: { state: 'error', dueAt: { $add: ['$$NOW', 1500] } } }]);
}

export async function simulatorState(_id: Types.ObjectId) {
  const job = await jobs().findOne({ _id });
  return job ? job.state ?? 'running' : 'stopped';
}

export async function controlSimulation(_id: Types.ObjectId, action: 'start' | 'pause' | 'resume' | 'stop') {
  if (action === 'start' && await scheduleMatch(_id)) return 'scheduled';
  const state = action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'running';
  const allowed = action === 'start' ? ['stopped'] : action === 'resume' ? ['paused']
    : action === 'pause' ? ['running', 'error'] : ['running', 'error', 'paused'];
  // Revoke the old tick's fence atomically, retaining free-hit and innings state.
  const result = await jobs().updateOne({ _id, $expr: { $in: [{ $ifNull: ['$state', 'running'] }, allowed] } }, {
    $set: { state, owner: null, leaseUntil: new Date(0), dueAt: new Date(0) },
    $inc: { generation: 1 },
  }, { writeConcern: { w: 'majority' } });
  if (result.modifiedCount) {
    scheduler.emit('wake');
    return action === 'start' ? 'scheduled' : state;
  }
  if (action === 'start' && await simulatorState(_id) === 'running') return 'already_scheduled';
  return 'conflict';
}

export async function releaseOwnership(owner: string) {
  await jobs().updateMany({ owner }, { $set: { owner: null, leaseUntil: new Date(0) } });
}
