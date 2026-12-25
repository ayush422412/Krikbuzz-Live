import { z } from 'zod';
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
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('Commentary unavailable');
  const { ball, innings, battingTeam, bowlingTeam } = facts;
  const leads = ['{bowler} to {batter}', 'Over ' + ball.over + ', ball ' + ball.ballInOver, '{bowler} bowls'];
  const outcomes = phrases(facts);
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_COMMENTARY_MODEL || 'gpt-4.1-mini',
      store: false, max_completion_tokens: 150,
      messages: [
        { role: 'system', content: 'Compose a concise live cricket call. Combine a lead and outcome. Prefer specific extras and avoid repeating names. Keep placeholders intact.' },
        { role: 'user', content: JSON.stringify({
          innings, battingTeam, bowlingTeam, over: ball.over, ballInOver: ball.ballInOver,
          batRuns: ball.runs, extras: ball.extras, totalRuns: ball.totalRuns,
          wicket: ball.wicket, dismissal: ball.dismissalType, legal: ball.isLegalDelivery,
        }) },
      ],
      response_format: { type: 'json_schema', json_schema: {
        name: 'ball_call', strict: true, schema: {
          type: 'object', additionalProperties: false, required: ['lead', 'outcome'],
          properties: { lead: { type: 'string', enum: leads }, outcome: { type: 'string', enum: outcomes } },
        },
      } },
    }),
  });
  if (!response.ok) throw new Error('Commentary request failed');
  const answer = z.object({ choices: z.tuple([z.object({
    finish_reason: z.literal('stop'), message: z.object({ content: z.string(), refusal: z.null().optional() }),
  })]) }).parse(await response.json());
  const line = z.strictObject({ lead: z.enum(leads), outcome: z.enum(outcomes) })
    .parse(JSON.parse(answer.choices[0].message.content));
  const names: Record<string, string> = { batter: ball.batsman, bowler: ball.bowler, out: ball.dismissedPlayer ?? '' };
  const text = (line.lead + ' — ' + line.outcome + '.').replace(/\{(batter|bowler|out)\}/g, (_, role) => names[role]);
  return z.string().min(1).max(320).regex(/^[^\p{Cc}]+$/u).parse(text);
}
