import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import { transaction } from '../repositories/deliveryRepository.ts';
import { liveDemo, pruneDemoHistory } from './demo.ts';
import { logger } from '../utils/logger.ts';
import { claimDueMatch, deferTick, nextDelay, releaseOwnership, scheduleMatch, scheduler } from './coordination.ts';
import type { LiveServer } from '../sockets/index.ts';
import { demoConfig, type DemoConfig } from './demoConfig.ts';
import { trackViewers } from './viewers.ts';
import { runTick } from './tick.ts';

async function prepareDemo(config: DemoConfig) {
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
  await transaction(async session => {
    const id = await liveDemo(session);
    await scheduleMatch(id, config, session);
  });
  await pruneDemoHistory();
}

export function startSimulator(io?: LiveServer, config = demoConfig()) {
  const owner = randomUUID();
  const viewers = io && !config.always ? trackViewers(io, owner, config.idleMs) : undefined;
  const controller = new AbortController();
  const { signal } = controller;
  let sleeping: AbortController | undefined;
  let notified = false;
  function wake() {
    notified = true;
    sleeping?.abort();
  }
  scheduler.on('wake', wake);

  async function loop() {
    let nextDemoCheck = 0;
    let retryMs = 250;
    while (!signal.aborted) {
      notified = false;
      let waitMs = 0;
      try {
        if (Date.now() >= nextDemoCheck) {
          await prepareDemo(config);
          viewers?.refresh();
          // Recover if the worker that finished a match stopped before rollover.
          nextDemoCheck = Date.now() + 60000;
        }
        if (signal.aborted) break;
        const lease = await claimDueMatch(undefined, owner);
        if (signal.aborted) break;
        if (lease) {
          try {
            if (await runTick(lease, config) === 'completed') {
              nextDemoCheck = 0;
              logger.info({ matchId: lease._id }, 'Match simulation finished');
            }
          } catch (error) {
            // Keep a bad match from monopolizing the worker.
            await deferTick(lease);
            logger.warn({ matchId: lease._id, type: error instanceof Error ? error.name : 'Unknown' },
              'Simulation tick deferred');
          }
        }
        if (nextDemoCheck !== 0) waitMs = await nextDelay(owner);
        retryMs = 250;
      } catch (error) {
        logger.warn({ type: error instanceof Error ? error.name : 'Unknown', retryMs },
          'Simulator will retry from committed state');
        waitMs = retryMs;
        retryMs = Math.min(5000, retryMs * 2);
      }
      if (!waitMs || notified || signal.aborted) continue;
      sleeping = new AbortController();
      await delay(waitMs, undefined, { signal: sleeping.signal }).catch(error => {
        if (error.name !== 'AbortError') throw error;
      });
      sleeping = undefined;
    }
  }

  const done = loop().finally(async () => {
    scheduler.off('wake', wake);
    await viewers?.stop();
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
      wake();
      return done;
    },
  };
}
