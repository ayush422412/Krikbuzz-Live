import { z } from 'zod';
import { structuredAI } from './structuredAI.ts';
import type { deliveryFacts } from '../repositories/commentaryRepository.ts';

type Facts = NonNullable<Awaited<ReturnType<typeof deliveryFacts>>>;

const labels = {
  wides: 'wide', noBalls: 'no-ball', byes: 'bye', legByes: 'leg-bye', penaltyRuns: 'penalty run',
} as const;

// Build a vocabulary for this delivery only. Player names never enter the
// prompt. Four or six bat runs alone cannot establish how the runs were made.
function phrases({ ball }: Facts) {
  const extras = (Object.keys(labels) as (keyof typeof labels)[])
    .filter(key => ball.extras[key] > 0)
    .map(key => ball.extras[key] + ' ' + labels[key] + (ball.extras[key] === 1 ? '' : 's'));
  const runs = ball.runs + (ball.runs === 1 ? ' run' : ' runs');
  const total = ball.totalRuns + (ball.totalRuns === 1 ? ' run' : ' runs');
  const scoring = extras.length
    ? [total + ' added', [ball.runs ? runs + ' off the bat' : '', ...extras].filter(Boolean).join(', ')]
    : ball.runs ? [runs + ' off the bat', runs + ' for {batter}'] : ['no run', 'nothing added'];
  if (ball.wicket) {
    if (!ball.dismissalType || !ball.dismissedPlayer) throw new Error('Missing dismissal');
    const dismissal = ball.dismissalType.toLowerCase().replaceAll('_', ' ');
    return ['{out} is out (' + dismissal + ')', 'wicket! {out}, ' + dismissal]
      .map(line => line + (ball.totalRuns ? ', ' + scoring[0] : ''));
  }
  return scoring;
}

export async function generateCommentary(facts: Facts) {
  const { ball, innings, battingTeam, bowlingTeam } = facts;
  const leads = ['{bowler} to {batter}', 'Over ' + ball.over + ', ball ' + ball.ballInOver, '{bowler} bowls'];
  const outcomes = phrases(facts);
  const answer = await structuredAI({
    name: 'ball_call', model: process.env.OPENAI_COMMENTARY_MODEL,
    instructions: 'Compose a concise live cricket call. Combine a lead and outcome. Prefer specific extras and avoid repeating names. Keep placeholders intact.',
    input: {
      innings, battingTeam, bowlingTeam, over: ball.over, ballInOver: ball.ballInOver,
      batRuns: ball.runs, extras: ball.extras, totalRuns: ball.totalRuns,
      wicket: ball.wicket, dismissal: ball.dismissalType, legal: ball.isLegalDelivery,
    },
    schema: {
      type: 'object', additionalProperties: false, required: ['lead', 'outcome'],
      properties: { lead: { type: 'string', enum: leads }, outcome: { type: 'string', enum: outcomes } },
    },
  });
  const line = z.strictObject({ lead: z.enum(leads), outcome: z.enum(outcomes) }).parse(answer);
  const names: Record<string, string> = { batter: ball.batsman, bowler: ball.bowler, out: ball.dismissedPlayer ?? '' };
  const text = (line.lead + ' — ' + line.outcome + '.').replace(/\{(batter|bowler|out)\}/g, (_, role) => names[role]);
  return z.string().min(1).max(320).regex(/^[^\p{Cc}]+$/u).parse(text);
}
