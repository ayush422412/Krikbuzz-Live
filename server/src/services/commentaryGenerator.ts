import { z } from 'zod';
import { structuredAI, CreditUnavailable } from './structuredAI.ts';
import type { deliveryFacts } from '../repositories/commentaryRepository.ts';
import { logger } from '../utils/logger.ts';

type Facts = NonNullable<Awaited<ReturnType<typeof deliveryFacts>>>;

const labels = {
  wides: 'wide', noBalls: 'no-ball', byes: 'bye', legByes: 'leg-bye', penaltyRuns: 'penalty run',
} as const;
let unavailableUntil = 0;

function factualFallback({ ball }: Facts) {
  const extras = (Object.keys(labels) as (keyof typeof labels)[])
    .filter(key => ball.extras[key] > 0)
    .map(key => `${ball.extras[key]} ${labels[key]}${ball.extras[key] === 1 ? '' : 's'}`);
  if (ball.wicket) return `Wicket by ${ball.bowler}.`;
  const score = ball.runs ? `${ball.runs} run${ball.runs === 1 ? '' : 's'} by ${ball.batsman}` : '';
  const extraText = extras.map(extra => `${extra} by ${ball.bowler}`);
  return `${[score, ...extraText].filter(Boolean).join(', ') || `Dot ball by ${ball.bowler}`}.`;
}

function providerFailure(error: unknown) {
  if (error instanceof CreditUnavailable) return 'quota';
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return 'timeout';
  if (error instanceof Error) {
    const status = /^Gemini API request failed \(HTTP \d{3}(?: [A-Z_]+)?\)$/.exec(error.message);
    if (status) return status[0];
  }
  return 'provider_error';
}

function phrases({ ball }: Facts) {
  const extras = (Object.keys(labels) as (keyof typeof labels)[])
    .filter(key => ball.extras[key] > 0)
    .map(key => `${ball.extras[key]} ${labels[key]}${ball.extras[key] === 1 ? '' : 's'}`);
  const runs = `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
  if (ball.wicket) return ['Wicket by {bowler}'];
  return [
    ...(ball.runs ? [`${runs} by {batter}`] : []),
    ...extras.map(extra => `${extra} by {bowler}`),
    ...(!ball.runs && !extras.length ? ['Dot ball by {bowler}'] : []),
  ];
}

export async function generateCommentary(facts: Facts) {
  if (Date.now() < unavailableUntil || !process.env.GEMINI_API_KEY?.trim()) return factualFallback(facts);
  const { ball, innings } = facts;
  const outcomes = phrases(facts);
  try {
    const answer = await structuredAI({
      name: 'ball_call', provider: 'gemini', model: process.env.GEMINI_COMMENTARY_MODEL || process.env.GEMINI_SUMMARY_MODEL,
      instructions: 'Choose the supplied short commentary for this delivery. Use only the supplied delivery facts. Preserve placeholders exactly.',
      input: {
        innings, over: ball.over, ballInOver: ball.ballInOver,
        batRuns: ball.runs, extras: ball.extras, totalRuns: ball.totalRuns,
        wicket: ball.wicket, dismissal: ball.dismissalType, legal: ball.isLegalDelivery,
      },
      schema: {
        type: 'object', additionalProperties: false, required: ['commentary'],
        properties: { commentary: { type: 'string', enum: outcomes } },
      },
    });
    const line = z.strictObject({ commentary: z.enum(outcomes) }).parse(answer);
    const names: Record<string, string> = { batter: ball.batsman, bowler: ball.bowler };
    return z.string().min(1).max(140).regex(/^[^\p{Cc}]+$/u)
      .parse(line.commentary.replace(/\{(batter|bowler)\}/g, (_, role) => names[role]) + '.');
  } catch (error) {
    const reason = providerFailure(error);
    unavailableUntil = Date.now() + (reason === 'quota' ? 300_000 : 60_000);
    logger.warn({ reason }, 'Using factual spoken-commentary fallback');
    return factualFallback(facts);
  }
}
