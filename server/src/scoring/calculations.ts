import type { Extras } from './types.ts';

export function deliveryTotal(runs: number, extras: Extras) {
  return runs + extras.wides + extras.noBalls + extras.byes + extras.legByes + extras.penaltyRuns;
}

export function isLegalDelivery(extras: Extras) {
  return extras.wides === 0 && extras.noBalls === 0;
}
