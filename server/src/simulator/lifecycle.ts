import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import { ensureDemoMatch } from '../services/matchService.ts';
import { logger } from '../utils/logger.ts';
import { claimDueMatch, deferTick, releaseOwnership, scheduleMatch } from './coordination.ts';
import { runTick } from './tick.ts';

async function prepareDemo() {
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
  const demo = await Match.findOne({ publicId: 'demo' }).select('status').lean() ?? await ensureDemoMatch({
    title: 'Mumbai Mariners vs Delhi Falcons',
    teamA: { name: 'Mumbai Mariners', code: 'MUM' },
    teamB: { name: 'Delhi Falcons', code: 'DEL' },
    format: 'T20', venue: 'Mumbai', startTime: new Date().toISOString(),
  });
  if (demo.status !== 'COMPLETED') await scheduleMatch(demo._id);
}

export function startSimulator() {
  const owner = randomUUID();
  const controller = new AbortController();
  const { signal } = controller;

  async function loop() {
    let prepared = false;
    let retryMs = 250;
    while (!signal.aborted) {
      let waitMs = 200;
      try {
        if (!prepared) {
          await prepareDemo();
          prepared = true;
        }
        if (signal.aborted) break;
        const lease = await claimDueMatch(undefined, owner);
        if (signal.aborted) break;
        if (lease) {
          try {
            if (await runTick(lease) === 'completed') {
              logger.info({ matchId: lease._id }, 'Match simulation finished');
            }
          } catch (error) {
            // Keep a bad match from monopolizing the worker.
            await deferTick(lease);
            logger.warn({ matchId: lease._id, type: error instanceof Error ? error.name : 'Unknown' },
              'Simulation tick deferred');
          }
          waitMs = 0;
        }
        retryMs = 250;
      } catch (error) {
        logger.warn({ type: error instanceof Error ? error.name : 'Unknown', retryMs },
          'Simulator will retry from committed state');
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
