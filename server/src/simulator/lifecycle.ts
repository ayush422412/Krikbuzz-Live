import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Types } from 'mongoose';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import { ensureDemoMatch } from '../services/matchService.ts';
import { logger } from '../utils/logger.ts';
import { claimDueMatch, deliveryIntervalMs, releaseOwnership, scheduleMatch } from './coordination.ts';
import { runTick } from './tick.ts';

async function prepareDemo() {
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
  const demo = await Match.findOne({ publicId: 'demo' }).select('status').lean() ?? await ensureDemoMatch({
    title: 'Mumbai Mariners vs Delhi Falcons',
    teamA: { name: 'Mumbai Mariners', code: 'MUM' },
    teamB: { name: 'Delhi Falcons', code: 'DEL' },
    format: 'T20', venue: 'Mumbai', startTime: new Date().toISOString(),
  });
  if (demo.status === 'COMPLETED') return null;
  await scheduleMatch(demo._id);
  return demo._id;
}

export function startSimulator() {
  const owner = randomUUID();
  const controller = new AbortController();
  const { signal } = controller;

  async function loop() {
    let matchId: Types.ObjectId | null = null;
    let retryMs = 250;
    let ownsLease = false;
    while (!signal.aborted) {
      let waitMs = 200;
      try {
        matchId ??= await prepareDemo();
        if (!matchId || signal.aborted) break;
        const lease = await claimDueMatch(matchId, owner);
        if (signal.aborted) break;
        if (lease) {
          if (!ownsLease) logger.info('Demo simulator acquired ownership');
          ownsLease = true;
          if (await runTick(lease) === 'completed') {
            logger.info('Demo match completed');
            break;
          }
          waitMs = deliveryIntervalMs;
        } else {
          ownsLease = false;
          if (!(await Match.exists({ _id: matchId, status: { $ne: 'COMPLETED' } }))) break;
        }
        retryMs = 250;
      } catch (error) {
        logger.warn({ type: error instanceof Error ? error.name : 'Unknown', retryMs },
          'Demo simulator will retry from committed state');
        ownsLease = false;
        waitMs = retryMs;
        retryMs = Math.min(5000, retryMs * 2);
      }
      await delay(waitMs, undefined, { signal }).catch(error => {
        if (!signal.aborted) throw error;
      });
    }
  }

  const done = loop().finally(async () => {
    try {
      await releaseOwnership(owner);
    } catch {
      logger.warn('Simulator lease could not be released and will expire');
    }
  });
  return {
    done,
    stop() {
      controller.abort();
      return done;
    },
  };
}
