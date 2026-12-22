import { z } from 'zod';
import { creditsBowler, deliveryTotal, isLegalDelivery, runningRuns } from './calculations.ts';
import { dismissals } from './types.ts';

const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid MongoDB ID.').toLowerCase();
const player = z.string().trim().min(1);
const count = z.int().nonnegative();
const extra = count.default(0);

// Keyed counts allow combined extras, such as a no-ball with leg-byes.
const extras = z.strictObject({
  wides: extra, noBalls: extra, byes: extra, legByes: extra, penaltyRuns: extra,
});

export const inningsStateSchema = z.object({
  matchId: id, inningsId: id, totalRuns: count, totalWickets: count.max(10),
  legalBalls: count, extras,
  status: z.enum(['UPCOMING', 'IN_PROGRESS', 'COMPLETED']).optional(),
  format: z.enum(['T20', 'ODI', 'TEST']).optional(),
  maxOvers: z.int().positive().max(Math.floor(Number.MAX_SAFE_INTEGER / 6)).optional(),
  target: z.int().positive().optional(),
  striker: player.nullish(),
  nonStriker: player.nullish(),
  dismissedBatters: z.array(player).max(10).default([]),
});

export const deliveryInputSchema = z.strictObject({
  matchId: id,
  inningsId: id,
  striker: player,
  nonStriker: player,
  bowler: player,
  batRuns: count,
  extras: extras.prefault({}),
  wicket: z.boolean().default(false),
  dismissalType: z.enum(dismissals).optional(),
  dismissedPlayer: player.optional(),
  newBatter: player.optional(),
  crossedOnRunOut: z.boolean().default(false),
  isLegalDelivery: z.boolean().optional(),
}).superRefine((input, ctx) => {
  const { striker, nonStriker, bowler, batRuns, extras, wicket, dismissalType, dismissedPlayer } = input;
  const { wides, noBalls, byes, legByes } = extras;
  function reject(field: keyof typeof input, message: string) {
    ctx.addIssue({ code: 'custom', path: [field], message });
  }
  if (new Set([striker, nonStriker, bowler]).size !== 3) {
    reject('striker', 'Each player must be distinct.');
  }
  if ((wides && noBalls) || [batRuns, wides, byes, legByes].filter(Boolean).length > 1) {
    reject('extras', 'Conflicting run types on one delivery.');
  }
  if (noBalls > 1) reject('extras', 'Record only the automatic no-ball run under noBalls.');
  if (extras.penaltyRuns % 5 !== 0) reject('extras', 'Penalty awards must be in units of five runs.');
  if (input.crossedOnRunOut && dismissalType !== 'RUN_OUT') {
    reject('crossedOnRunOut', 'Crossing on an unfinished run applies only to a run-out.');
  }
  if (input.newBatter && (!wicket || [striker, nonStriker, bowler].includes(input.newBatter))) {
    reject('newBatter', 'A replacement must be a different batter entering after a wicket.');
  }
  if (!Number.isSafeInteger(deliveryTotal(batRuns, extras))) reject('batRuns', 'Run total is too large.');
  if (input.isLegalDelivery !== undefined && input.isLegalDelivery !== isLegalDelivery(extras)) {
    reject('isLegalDelivery', 'Wides and no-balls are illegal deliveries.');
  }
  if (!wicket && (dismissalType || dismissedPlayer)) reject('wicket', 'Dismissal details require a wicket.');
  if (wicket) {
    if (!dismissalType) reject('dismissalType', 'Specify the dismissal type.');
    if (dismissedPlayer !== striker && dismissedPlayer !== nonStriker) {
      reject('dismissedPlayer', 'Identify the dismissed batter.');
    }
    if (dismissalType === 'TIMED_OUT' || dismissalType === 'RETIRED_OUT') {
      reject('dismissalType', 'This dismissal occurs outside a delivery.');
    }
    if (creditsBowler(dismissalType) || dismissalType === 'HIT_BALL_TWICE') {
      if (dismissedPlayer !== striker) reject('dismissedPlayer', 'This dismissal applies only to the striker.');
      if (runningRuns(batRuns, extras)) reject('extras', 'Completed runs cannot accompany this dismissal.');
    }
    if (noBalls && !['RUN_OUT', 'OBSTRUCTING_THE_FIELD', 'HIT_BALL_TWICE'].includes(dismissalType ?? '')) {
      reject('dismissalType', 'Invalid dismissal on a no-ball.');
    }
    if (wides && !['RUN_OUT', 'OBSTRUCTING_THE_FIELD', 'STUMPED', 'HIT_WICKET'].includes(dismissalType ?? '')) {
      reject('dismissalType', 'Invalid dismissal on a wide.');
    }
  }
});

export type DeliveryInput = z.input<typeof deliveryInputSchema>;
export type ValidatedDelivery = z.output<typeof deliveryInputSchema>;
