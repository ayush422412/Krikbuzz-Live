import { createHash } from 'node:crypto';
import { nextBall } from '../scoring/overs.ts';
import type { DeliveryInput } from '../scoring/validation.ts';
import type { InningsData } from '../models/Innings.ts';

// Fixed playing XIs keep player identities stable across restarts.
const players = {
  teamA: ['Arjun Shah', 'Kabir Sen', 'Ravi Iyer', 'Veer Das', 'Neel Patel', 'Dev Rao',
    'Aman Mehta', 'Ishan Roy', 'Nikhil Jain', 'Rohan Gill', 'Adil Khan'],
  teamB: ['Liam Reed', 'Sam Ward', 'Noah Brooks', 'Evan Holt', 'Max Clarke', 'Adam Hart',
    'Ben Walsh', 'Owen Shaw', 'Ryan Wood', 'James Dale', 'Alex Bell'],
};

type Side = InningsData['battingTeam'];
type Lineup = Record<Side, string[]> & { bowlers?: Record<Side, string[]> };

export function lineup(match: Record<Side, { players?: { name: string; role: string }[] | null }>): Lineup {
  function names(side: Side) {
    const selected = match[side].players?.map(p => p.name) ?? [];
    const taken = new Set(selected.map(name => name.toLowerCase()));
    return [...selected, ...players[side].filter(name => !taken.has(name.toLowerCase()))].slice(0, 11);
  }
  function bowlers(side: Side) {
    const squad = match[side].players ?? [];
    const preferred = squad.filter(p => p.role === 'bowler' || p.role === 'all-rounder');
    return [...new Set([...preferred.map(p => p.name), ...squad.map(p => p.name).reverse(),
      ...names(side).reverse()])].slice(0, 5);
  }
  return { teamA: names('teamA'), teamB: names('teamB'), bowlers: { teamA: bowlers('teamA'), teamB: bowlers('teamB') } };
}

export function openingPair(side: InningsData['battingTeam'], xi = players) {
  const [striker, nonStriker] = xi[side];
  return { striker, nonStriker };
}

interface Context extends Pick<InningsData, 'battingTeam' | 'bowlingTeam' | 'legalBalls' |
  'totalRuns' | 'totalWickets' | 'scoringState'> {
  matchId: string;
  inningsId: string;
  sequence: number;
  freeHit: boolean;
}

// A retried tick draws the same outcome from its persisted match position.
export function generateDelivery(context: Context, xi: Lineup = players): DeliveryInput {
  const { matchId, inningsId, sequence, scoringState: state, legalBalls, totalWickets } = context;
  const draw = createHash('sha256').update(`${matchId}:${inningsId}:${sequence}`).digest();
  const roll = draw.readUInt32BE(0) / 2 ** 32;
  const used = new Set([...(state?.dismissedBatters ?? []), state?.striker, state?.nonStriker]);
  const available = xi[context.battingTeam].filter(name => !used.has(name));
  const striker = state?.striker ?? available.shift();
  const nonStriker = state?.nonStriker ?? available.shift();
  if (!striker || !nonStriker) throw new Error('Missing active batters.');

  const { over } = nextBall(legalBalls);
  const slot = (over - 1) % 5;
  const bowler = xi.bowlers?.[context.bowlingTeam][slot] ?? xi[context.bowlingTeam][10 - slot];
  const base = { matchId, inningsId, striker, nonStriker, bowler, batRuns: 0 };
  const needed = state?.target ? state.target - context.totalRuns : Infinity;

  if (roll < 0.30) return base;
  if (roll < 0.63) return { ...base, batRuns: 1 };
  if (roll < 0.71) return { ...base, batRuns: Math.min(2, needed) };
  if (roll < 0.72) return { ...base, batRuns: Math.min(3, needed) };
  if (roll < 0.85) return { ...base, batRuns: 4 };
  if (roll < 0.91) return { ...base, batRuns: 6 };
  if (roll < 0.94) return { ...base, extras: { wides: 1 } };
  if (roll < 0.95) return { ...base, extras: { noBalls: 1 }, batRuns: needed > 1 ? draw[4] % 2 : 0 };
  if (roll < 0.96) return { ...base, extras: { byes: 1 } };
  if (roll < 0.97) return { ...base, extras: { legByes: 1 } };

  const types = ['CAUGHT', 'CAUGHT', 'CAUGHT', 'BOWLED', 'BOWLED', 'LBW', 'STUMPED', 'RUN_OUT'] as const;
  const dismissalType = types[draw[5] % types.length];
  if (context.freeHit && dismissalType !== 'RUN_OUT') return base;
  const runOut = dismissalType === 'RUN_OUT';
  return {
    ...base, wicket: true, dismissalType,
    dismissedPlayer: runOut && draw[6] < 128 ? nonStriker : striker,
    crossedOnRunOut: runOut && draw[7] < 128,
    newBatter: totalWickets < 9 ? available[0] : undefined,
  };
}
