import mongoose, { type ClientSession, type Types } from 'mongoose';

export const deliveryIntervalMs = 1800;
const leaseMs = 2600;

// Each match has one durable work item, keyed by its unique MongoDB ID.
interface Job {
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

export async function scheduleMatch(matchId: Types.ObjectId) {
  const result = await jobs().updateOne({ _id: matchId }, {
    $setOnInsert: {
      owner: null, generation: 0, dueAt: new Date(0), leaseUntil: new Date(0), freeHit: false,
    },
  }, { upsert: true, writeConcern: { w: 'majority' } });
  return result.upsertedCount === 1;
}

export async function claimDueMatch(matchId: Types.ObjectId | undefined, owner: string) {
  // Use the database clock so hosts with different clocks cannot steal a lease.
  return jobs().findOneAndUpdate({
    ...(matchId && { _id: matchId }),
    state: { $nin: ['paused', 'stopped'] },
    $expr: { $lte: ['$dueAt', '$$NOW'] },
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
    $expr: { $gt: ['$leaseUntil', '$$NOW'] },
  };
}

// This must be the final write in the scoring transaction. A lost lease aborts
// the entire tick, even if another owner has already started processing it.
export async function finishTick(job: Lease, session: ClientSession, completed: boolean, freeHit: boolean) {
  if (completed) {
    const result = await jobs().deleteOne(fence(job), { session });
    if (result.deletedCount === 1) return;
  } else {
    const result = await jobs().updateOne(fence(job), [{
      $set: {
        state: 'running',
        dueAt: { $add: ['$$NOW', deliveryIntervalMs] },
        leaseUntil: { $add: ['$$NOW', leaseMs] },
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
  if (result.modifiedCount) return action === 'start' ? 'scheduled' : state;
  if (action === 'start' && await simulatorState(_id) === 'running') return 'already_scheduled';
  return 'conflict';
}

export async function releaseOwnership(owner: string) {
  await jobs().updateMany({ owner }, { $set: { owner: null, leaseUntil: new Date(0) } });
}
