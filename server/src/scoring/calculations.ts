import type { Dismissal, Extras } from './types.ts';

export function deliveryTotal(runs: number, extras: Extras) {
  return runs + extras.wides + extras.noBalls + extras.byes + extras.legByes + extras.penaltyRuns;
}

export function isLegalDelivery(extras: Extras) {
  return extras.wides === 0 && extras.noBalls === 0;
}

// A wide includes one automatic run. No-ball and penalty awards never swap ends.
export function runningRuns(batRuns: number, extras: Extras) {
  return batRuns + extras.byes + extras.legByes + Math.max(0, extras.wides - 1);
}

const bowlerDismissals = new Set<Dismissal>(['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET']);

export function creditsBowler(type?: Dismissal) {
  return type !== undefined && bowlerDismissals.has(type);
}
