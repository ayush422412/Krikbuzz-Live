import type { InningsData } from '../models/Innings.ts';

export const dismissals = [
  'BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET',
  'HIT_BALL_TWICE', 'OBSTRUCTING_THE_FIELD', 'TIMED_OUT', 'RETIRED_OUT',
] as const;

export type Extras = InningsData['extras'];

export interface InningsState extends Pick<InningsData, 'totalRuns' | 'totalWickets' | 'legalBalls'> {
  matchId: string;
  inningsId: string;
  extras: Extras;
}
