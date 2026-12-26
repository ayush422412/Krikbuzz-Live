import { Queue, Worker } from 'bullmq';
import mongoose from 'mongoose';
import { createRedisClient } from '../config/redis.ts';
import * as records from '../repositories/commentaryRepository.ts';
import { generateCommentary } from './commentaryGenerator.ts';
import { CreditUnavailable } from './structuredAI.ts';
import { claimSummary, failSummary, generateSummary } from './inningsSummary.ts';
import { publicCommentary } from './commentaryService.ts';
import { deliveryEvents } from './deliveryTransaction.ts';
import type { LiveServer } from '../sockets/index.ts';
import { matchRoom } from '../sockets/matchFeed.ts';
import { logger } from '../utils/logger.ts';

const attempts = 3;
interface Task { id: string }

function failureReason(error: unknown) {
  if (!(error instanceof Error)) return 'unknown_error';
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'provider_timeout';
  const status = /^Gemini API request failed \(HTTP \d{3}(?: [A-Z_]+)?\)$/.exec(error.message);
  if (status) return status[0];
  if (error.name === 'ZodError' || error.name === 'SyntaxError') return 'invalid_model_output';
  if (error instanceof TypeError) return 'provider_network_error';
  return 'generation_error';
}

export async function startCommentary(io: LiveServer) {
  if (!process.env.REDIS_URL) {
    logger.warn('Commentary paused until Redis is configured');
    return;
  }
  const name = 'commentary-' + mongoose.connection.name;
  const connection = createRedisClient('krikbuzz-commentary');
  await connection.connect();
  const queue = new Queue<Task>(name, { connection, defaultJobOptions: {
    attempts, backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: true, removeOnFail: { age: 86400, count: 1000 },
  } });
  await records.retryFailed();
  let resumeAt = 0;
  const worker = new Worker<Task>(name, async job => {
    const { id } = job.data;
    const summary = job.name === 'summary';
    try {
      if (summary) {
        if (!process.env.GEMINI_API_KEY?.trim()) return;
        const saved = await generateSummary(id);
        if (saved) io.to(matchRoom(String(saved.matchId))).emit('innings:summary', {
          matchId: String(saved.matchId), innings: saved.innings, status: 'completed',
        });
        return;
      }
      const facts = await records.deliveryFacts(id);
      if (!facts) return;
      const cutoff = process.env.COMMENTARY_START_AT;
      if (cutoff && facts.ball.timestamp < new Date(cutoff)) return;
      const text = await generateCommentary(facts);
      const saved = await records.finish(id, text);
      if (saved) io.to(matchRoom(String(saved.matchId))).emit('commentary:update', publicCommentary(saved));
    } catch (error) {
      if (error instanceof CreditUnavailable) {
        // Leave MongoDB records pending. The normal sweep requeues them after cooldown.
        if (Date.now() >= resumeAt) {
          resumeAt = Date.now() + 300_000;
          logger.warn('Gemini quota exhausted. Innings summaries paused for five minutes.');
        }
        return;
      }
      const reason = failureReason(error);
      if (job.attemptsMade + 1 >= attempts) await (summary ? failSummary(id) : records.fail(id));
      throw new Error(`Match AI generation failed (${reason})`);
    }
  }, { connection, concurrency: 3 });
  worker.on('error', () => logger.warn('Commentary worker connection interrupted'));
  queue.on('error', () => logger.warn('Commentary queue connection interrupted'));
  worker.on('failed', (job, error) => logger.warn({
    task: job?.name, attempt: job?.attemptsMade, reason: error.message,
  }, 'Match AI attempt failed'));

  let stopping = false;
  let active: Promise<void> | undefined;
  async function reconcile() {
    for (let i = 0; i < 5 && !stopping; i++) {
      if (!process.env.GEMINI_API_KEY?.trim() || Date.now() < resumeAt) break;
      const row = await claimSummary();
      if (!row) break;
      const jobId = 'summary-' + row.matchId + '-' + row.innings;
      const id = String(row._id);
      const state = await queue.getJobState(jobId);
      if (state === 'failed') await failSummary(id);
      else if (state === 'unknown') await queue.add('summary', { id }, { jobId });
    }
    for (let i = 0; i < 25 && !stopping; i++) {
      const row = await records.claimDue();
      if (!row) return;
      const jobId = row.matchId + '-' + row.deliverySeq;
      const id = String(row._id);
      const state = await queue.getJobState(jobId);
      if (state === 'failed') await (await queue.getJob(jobId))?.remove();
      if (state === 'unknown' || state === 'failed') await queue.add('generate', { id }, { jobId });
    }
  }
  function wake() {
    if (active || stopping || !connection.isReady) return;
    active = reconcile().catch(() => logger.warn('Commentary enqueue deferred'))
      .finally(() => { active = undefined; });
  }
  const timer = setInterval(wake, 30000);
  deliveryEvents.on('committed', wake);
  wake();
  return {
    async stop() {
      stopping = true;
      clearInterval(timer);
      deliveryEvents.off('committed', wake);
      await active;
      await worker.close();
      await queue.close();
      if (connection.isOpen) connection.destroy();
    },
  };
}
