import type { InningsData } from '../models/Innings.ts';
import type { MatchData } from '../models/Match.ts';

export const dismissals = [
  'BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET',
  'HIT_BALL_TWICE', 'OBSTRUCTING_THE_FIELD', 'TIMED_OUT', 'RETIRED_OUT',
] as const;

export type Extras = InningsData['extras'];
export type Dismissal = typeof dismissals[number];

export interface InningsState extends Pick<InningsData, 'totalRuns' | 'totalWickets' | 'legalBalls'> {
  matchId: string;
  inningsId: string;
  extras: Extras;
  status?: InningsData['status'];
  format?: MatchData['format'];
  maxOvers?: number;
  target?: number;
  striker?: string | null;
  nonStriker?: string | null;
  dismissedBatters?: string[];
}
